import { describe, expect, it, vi } from 'vitest';
import type { SystemDesignProblem } from '../types/curriculum';
import type { ChatTurn, PythonRunReport } from '../types/state';
import {
  GEMINI_MODEL_OPTIONS,
  askGeminiCodeCritique,
  askGeminiDesignTurn,
  buildCopyableCodeCritiquePrompt,
  buildCopyableDesignCritiquePrompt,
  callGeminiText,
  geminiEndpointFor,
  redactApiKey,
} from './geminiClient';

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const sampleDesignProblem: SystemDesignProblem = {
  id: 'design-d1',
  day: 1,
  title: 'Model Access API Gateway & Safety Pre-Filter',
  difficulty: 'Staff+',
  sourceTag: 'Anthropic Safeguards',
  bookAnchor: 'Alex Xu Vol. 1 Ch. 4',
  prompt: 'Design a low-latency model gateway with safety pre-filtering.',
  contextNotes: ['100k RPS peak', 'p99 pre-filter budget <= 25ms'],
  stages: [
    {
      stage: 'scope',
      label: 'Scope & Math',
      interviewerOpening: 'Clarify scope and peak QPS.',
      expectedSignals: [
        {
          keywords: ['qps', 'latency'],
          concept: 'QPS & latency math',
          probeIfMissed: 'What is your p99 latency budget?',
        },
      ],
      constraintTwist: 'Traffic spikes 5x during a coordinated abuse event.',
      quickChips: [
        { label: 'QPS', template: '100k RPS peak' },
        { label: 'Latency', template: 'p99 <= 25ms' },
        { label: 'Fail-closed', template: 'High-risk routes fail closed' },
      ],
    },
    {
      stage: 'high_level',
      label: 'High-Level & Python APIs',
      interviewerOpening: 'Sketch components and Python API contracts.',
      expectedSignals: [
        {
          keywords: ['gateway', 'classifier'],
          concept: 'Gateway & classifier split',
          probeIfMissed: 'How do you decouple sync vs async classifiers?',
        },
      ],
      constraintTwist: 'Classifier cluster degrades.',
      quickChips: [
        { label: 'Gateway', template: 'Edge proxy -> policy router -> classifier' },
        { label: 'Schema', template: 'Dataclass request/decision envelope' },
        { label: 'Audit', template: 'Async Kafka audit trail' },
      ],
    },
    {
      stage: 'deep_dive',
      label: 'Deep Dive & Constraint Pivots',
      interviewerOpening: 'Walk through failure modes.',
      expectedSignals: [
        {
          keywords: ['circuit', 'fallback'],
          concept: 'Circuit breaker & fallback',
          probeIfMissed: 'What happens if the GPU classifier times out?',
        },
      ],
      constraintTwist: 'A new jailbreak wave doubles token length.',
      quickChips: [
        { label: 'Circuit', template: 'Fail-closed on CBRN, shadow on low risk' },
        { label: 'Cache', template: 'Hash-based decision cache' },
        { label: 'Batching', template: 'Dynamic micro-batching' },
      ],
    },
    {
      stage: 'wrap_up',
      label: 'Wrap-Up',
      interviewerOpening: 'Summarize monitoring and rollout.',
      expectedSignals: [
        {
          keywords: ['canary', 'metrics'],
          concept: 'Canary rollout & SLOs',
          probeIfMissed: 'Which SLOs page on-call?',
        },
      ],
      constraintTwist: 'Audit retention 1 year.',
      quickChips: [
        { label: 'Canary', template: 'Shadow mode -> 1% -> 100%' },
        { label: 'SLOs', template: 'FPR, FNR, p99 latency' },
        { label: 'Kill switch', template: 'Instant rule rollback' },
      ],
    },
  ],
  rubric: [
    { id: 'r1', label: 'Latency budget & QPS math', keywords: ['latency', 'qps'], weightNote: 'High' },
    { id: 'r2', label: 'Fail-closed vs fail-open policy', keywords: ['fail-closed', 'fallback'], weightNote: 'High' },
  ],
  perfectAnswer: {
    step1ScopeAndMath: ['100k RPS peak, 25ms p99 pre-filter budget'],
    step2HighLevelSummary: 'Edge proxy routes to tiered rule engine + GPU classifier.',
    architecture: {
      nodes: [
        { id: 'edge', label: 'Edge Gateway', tier: 'edge' },
        { id: 'filter', label: 'Safety Pre-Filter', tier: 'core' },
      ],
      edges: [{ from: 'edge', to: 'filter', label: 'gRPC' }],
    },
    pythonApiAndSchema: 'from dataclasses import dataclass\n\n@dataclass\nclass Decision:\n    allowed: bool\n',
    step3DeepDiveTradeoffs: ['Fail-closed for high-risk tiers'],
    step4WrapUpMindMap: ['Track p99, FPR, FNR'],
  },
  similarDrills: [],
};

describe('geminiClient', () => {
  it('exposes clean GEMINI_MODEL_OPTIONS', () => {
    expect(GEMINI_MODEL_OPTIONS).toEqual([
      'gemini-2.5-flash',
      'gemini-2.5-pro',
      'gemini-2.0-flash',
    ]);
  });

  it('sends x-goog-api-key header to the exact v1beta endpoint', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      makeJsonResponse({
        candidates: [{ content: { parts: [{ text: 'Looks sharp and O(1) amortized.' }] } }],
      }),
    );

    const result = await callGeminiText(
      'AIzaSecretKey1234567890',
      'gemini-2.5-flash',
      'System prompt',
      'User prompt',
      mockFetch,
    );

    expect(result).toEqual({
      text: 'Looks sharp and O(1) amortized.',
      model: 'gemini-2.5-flash',
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    );
    expect(url).toBe(geminiEndpointFor('gemini-2.5-flash'));
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({
      'Content-Type': 'application/json',
      'x-goog-api-key': 'AIzaSecretKey1234567890',
    });
  });

  it('falls back cleanly on HTTP 404 through deduplicated fallback chain', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(makeJsonResponse({ error: { message: 'Model not found' } }, 404))
      .mockResolvedValueOnce(makeJsonResponse({ error: { message: 'Still 404' } }, 404))
      .mockResolvedValueOnce(
        makeJsonResponse({
          candidates: [{ content: { parts: [{ text: 'Fallback succeeded' }] } }],
        }),
      );

    const res = await callGeminiText(
      'AIzaFallbackTestKey99999',
      'gemini-custom-preview',
      'Sys',
      'User',
      mockFetch,
    );

    expect(res).toEqual({ text: 'Fallback succeeded', model: 'gemini-2.0-flash' });
    expect(mockFetch.mock.calls.map((c) => c[0])).toEqual([
      geminiEndpointFor('gemini-custom-preview'),
      geminiEndpointFor('gemini-2.5-flash'),
      geminiEndpointFor('gemini-2.0-flash'),
    ]);
  });

  it('redacts API keys from both HTTP errors and thrown network errors', async () => {
    const secret = 'AIzaSuperSecret9876543210';

    const httpErrFetch = vi.fn<typeof fetch>().mockImplementation(async () =>
      makeJsonResponse(
        { error: { message: `Invalid key ${secret} on ?key=${secret}` } },
        401,
      ),
    );
    await expect(
      callGeminiText(secret, 'gemini-2.5-flash', 'Sys', 'Prompt', httpErrFetch),
    ).rejects.toThrow(/\[REDACTED\]/);
    await expect(
      callGeminiText(secret, 'gemini-2.5-flash', 'Sys', 'Prompt', httpErrFetch),
    ).rejects.not.toThrow(secret);

    const netErrFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error(`Fetch failed with token ${secret}`));
    await expect(
      callGeminiText(secret, 'gemini-2.5-flash', 'Sys', 'Prompt', netErrFetch),
    ).rejects.not.toThrow(secret);

    expect(redactApiKey(`leaked ${secret} and AIzaAnotherKey123456`, secret)).toBe(
      'leaked [REDACTED] and [REDACTED]',
    );
  });

  it('builds copyable code and design critique prompts and calls Gemini wrappers', async () => {
    const report: PythonRunReport = {
      status: 'ok',
      passedCount: 3,
      totalCount: 4,
      durationMs: 18,
      stdout: 'debug line',
      results: [
        {
          name: 'test_edge',
          description: 'Handles empty prefix',
          hidden: true,
          passed: false,
          error: 'AssertionError: expected []',
          hint: 'Return sorted keys on empty prefix',
        },
      ],
    };

    const codePrompt = buildCopyableCodeCritiquePrompt(
      'KV Store',
      'Implement set/get/scan.',
      'class KVStore:\n    pass',
      report,
    );
    expect(codePrompt).toContain('## Problem: KV Store');
    expect(codePrompt).toContain('3/4 passed');
    expect(codePrompt).toContain('test_edge [hidden]');

    const transcript: ChatTurn[] = [
      {
        id: 't1',
        role: 'interviewer',
        stage: 'scope',
        text: 'Clarify scope.',
        timestampMs: 1000,
      },
      {
        id: 't2',
        role: 'candidate',
        stage: 'scope',
        text: '100k RPS and 25ms p99 latency.',
        timestampMs: 2000,
      },
    ];
    const designPrompt = buildCopyableDesignCritiquePrompt(sampleDesignProblem, transcript);
    expect(designPrompt).toContain('Model Access API Gateway & Safety Pre-Filter');
    expect(designPrompt).toContain('Latency budget & QPS math');
    expect(designPrompt).toContain('100k RPS and 25ms p99 latency.');

    const mockFetch = vi.fn<typeof fetch>().mockImplementation(async () =>
      makeJsonResponse({
        candidates: [{ content: { parts: [{ text: 'Critique output' }] } }],
      }),
    );

    const critiqueRes = await askGeminiCodeCritique(
      'AIzaTestKey1111111111',
      'gemini-2.5-flash',
      'KV Store',
      'Prompt',
      'x = 1',
      report,
      mockFetch,
    );
    expect(critiqueRes.text).toBe('Critique output');

    const designRes = await askGeminiDesignTurn(
      'AIzaTestKey1111111111',
      'gemini-2.5-pro',
      sampleDesignProblem,
      0,
      transcript,
      'We fail closed on high-risk categories.',
      mockFetch,
    );
    expect(designRes.text).toBe('Critique output');
    expect(designRes.model).toBe('gemini-2.5-pro');
  });
});
