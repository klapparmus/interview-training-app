import { describe, expect, it, vi } from 'vitest';
import type { SystemDesignProblem } from '../types/curriculum';
import type { AppSettings, ChatTurn } from '../types/state';
import {
  evaluateRubricFromTranscript,
  generateOfflineInterviewerReply,
  runDesignTurn,
} from './designInterviewer';

const mockProblem: SystemDesignProblem = {
  id: 'design-d4',
  day: 4,
  title: 'Safeguards Evaluation & Release-Gating Platform',
  difficulty: 'Staff+',
  sourceTag: 'Anthropic Safeguards Evals',
  bookAnchor: 'Alex Xu Vol. 2 Ch. 2',
  prompt: 'Design an automated safeguards evaluation and release-gating platform.',
  contextNotes: ['500 candidate checkpoints/week', 'Hard ASL release gate'],
  stages: [
    {
      stage: 'scope',
      label: 'Scope & Math',
      interviewerOpening: 'How do you size throughput and latency for release gates?',
      expectedSignals: [
        {
          keywords: ['qps', 'throughput', 'tokens'],
          concept: 'eval throughput sizing',
          probeIfMissed: 'Walk me through token throughput and GPU-hours per release gate.',
        },
        {
          keywords: ['reproducibility', 'determinism', 'seed'],
          concept: 'deterministic reproducibility',
          probeIfMissed: 'How do you guarantee a gating eval run is reproducible weeks later?',
        },
      ],
      constraintTwist: 'A high-severity eval must complete in under 20 minutes before launch.',
      quickChips: [
        { label: 'Sizing', template: '500 checkpoints/wk, 10k prompts each' },
        { label: 'Determinism', template: 'Pinned dataset hash + seed + container digest' },
        { label: 'SLA', template: '20-minute critical gate SLA' },
      ],
    },
    {
      stage: 'high_level',
      label: 'High-Level & Python APIs',
      interviewerOpening: 'Sketch the core components and Python job submission schema.',
      expectedSignals: [
        {
          keywords: ['queue', 'orchestrator', 'worker'],
          concept: 'queue-backed eval orchestrator',
          probeIfMissed: 'How does the orchestrator fan out prompt shards to workers?',
        },
        {
          keywords: ['dataclass', 'schema', 'immutable'],
          concept: 'immutable Python run schema',
          probeIfMissed: 'What fields belong in your Python EvalRun and GateVerdict dataclasses?',
        },
      ],
      constraintTwist: 'Policy teams add custom Python graders daily.',
      quickChips: [
        { label: 'Orchestrator', template: 'API -> Queue -> Sharded Workers -> Grader' },
        { label: 'Schema', template: 'Dataclass EvalRun with immutable artifact URI' },
        { label: 'Sandbox', template: 'Isolated container per grader' },
      ],
    },
    {
      stage: 'deep_dive',
      label: 'Deep Dive & Constraint Pivots',
      interviewerOpening: 'Dive into grader calibration, flakiness, and isolation.',
      expectedSignals: [
        {
          keywords: ['calibration', 'kappa', 'human'],
          concept: 'LLM grader calibration',
          probeIfMissed: 'How do you catch silent LLM-as-a-judge drift before blocking a release?',
        },
        {
          keywords: ['idempotent', 'retry', 'checkpoint'],
          concept: 'idempotent shard retries',
          probeIfMissed: 'What happens when spot GPUs preempt half your eval shard?',
        },
      ],
      constraintTwist: 'An automated red-team eval suite suddenly spikes 10x in prompt length.',
      quickChips: [
        { label: 'Calibration', template: 'Gold human set with Cohen kappa >= 0.85' },
        { label: 'Retries', template: 'Idempotent shard keys + checkpoint resume' },
        { label: 'Contamination', template: 'Holdout encrypted vault' },
      ],
    },
    {
      stage: 'wrap_up',
      label: 'Wrap-Up',
      interviewerOpening: 'What observability and launch-gate guardrails close this out?',
      expectedSignals: [
        {
          keywords: ['audit', 'lineage', 'alert'],
          concept: 'audit lineage & regression alerts',
          probeIfMissed: 'What audit trail do RSP sign-off reviewers need?',
        },
      ],
      constraintTwist: 'External auditors inspect signed launch verdicts.',
      quickChips: [
        { label: 'Audit', template: 'Signed immutable verdict + dataset lineage' },
        { label: 'Alerts', template: 'Alert on grader disagreement & CI regression' },
        { label: 'Rollout', template: 'Shadow gate before hard block' },
      ],
    },
  ],
  rubric: [
    { id: 'rubric-sizing', label: 'Token throughput & SLA math', keywords: ['throughput', 'tokens', 'qps'], weightNote: 'High' },
    { id: 'rubric-repro', label: 'Immutable dataset & seed reproducibility', keywords: ['reproducibility', 'determinism', 'seed', 'immutable'], weightNote: 'High' },
    { id: 'rubric-orch', label: 'Sharded orchestrator & queue', keywords: ['queue', 'orchestrator', 'worker'], weightNote: 'Medium' },
    { id: 'rubric-cal', label: 'Grader calibration against humans', keywords: ['calibration', 'kappa', 'human'], weightNote: 'Critical' },
    { id: 'rubric-retry', label: 'Preemption-safe idempotent retries', keywords: ['idempotent', 'retry', 'checkpoint'], weightNote: 'High' },
    { id: 'rubric-audit', label: 'Signed audit lineage', keywords: ['audit', 'lineage'], weightNote: 'High' },
  ],
  perfectAnswer: {
    step1ScopeAndMath: ['500 checkpoints/wk, 20 min SLA'],
    step2HighLevelSummary: 'Queue-backed sharded eval harness with immutable lineage.',
    architecture: {
      nodes: [
        { id: 'api', label: 'Eval API', tier: 'edge' },
        { id: 'orch', label: 'Orchestrator', tier: 'core' },
      ],
      edges: [{ from: 'api', to: 'orch', label: 'submit' }],
    },
    pythonApiAndSchema: 'from dataclasses import dataclass\n\n@dataclass\nclass GateVerdict:\n    passed: bool\n',
    step3DeepDiveTradeoffs: ['Calibration vs latency'],
    step4WrapUpMindMap: ['Immutable signed verdicts'],
  },
  similarDrills: [],
};

describe('designInterviewer', () => {
  it('scores rubric accurately from candidate turns only (case-insensitive)', () => {
    const transcript: ChatTurn[] = [
      {
        id: 'i1',
        role: 'interviewer',
        stage: 'scope',
        text: 'Mention calibration and audit lineage.',
        timestampMs: 1,
      },
      {
        id: 'c1',
        role: 'candidate',
        stage: 'scope',
        text: 'We size TOKENS throughput and pin a deterministic SEED for reproducibility.',
        timestampMs: 2,
      },
      {
        id: 'c2',
        role: 'candidate',
        stage: 'high_level',
        text: 'An orchestrator pushes shards to a queue consumed by workers.',
        timestampMs: 3,
      },
    ];

    const result = evaluateRubricFromTranscript(mockProblem, transcript);
    expect(result.hitIds).toEqual(['rubric-sizing', 'rubric-repro', 'rubric-orch']);
    expect(result.missedIds).toEqual(['rubric-cal', 'rubric-retry', 'rubric-audit']);
    expect(result.score).toBe(3);
    expect(result.total).toBe(6);
  });

  it('probes missed signals on turn 1 and never loops past 2 turns in a stage', () => {
    // Stage 0, Turn 1: hits throughput, misses reproducibility
    const turn1 = generateOfflineInterviewerReply(
      mockProblem,
      0,
      [],
      'Peak eval throughput is 50M tokens per gate.',
    );
    expect(turn1.nextStageIndex).toBe(0);
    expect(turn1.probedGap).toBe('deterministic reproducibility');
    expect(turn1.reply).toContain('eval throughput sizing');
    expect(turn1.reply).toContain('reproducible weeks later');

    // Stage 0, Turn 2: even if still missing a signal, advances cleanly to Stage 1
    const priorTranscript: ChatTurn[] = [
      {
        id: 'c1',
        role: 'candidate',
        stage: 'scope',
        text: 'Peak eval throughput is 50M tokens per gate.',
        timestampMs: 1,
      },
    ];
    const turn2 = generateOfflineInterviewerReply(
      mockProblem,
      0,
      priorTranscript,
      'We will keep latency under 20 minutes with horizontal scaling.',
    );
    expect(turn2.nextStageIndex).toBe(1);
    expect(turn2.reply).toContain('Stage 2 — High-Level & Python APIs');
  });

  it('injects constraintTwist during Deep Dive probe and wraps up on Stage 4', () => {
    const deepDiveProbe = generateOfflineInterviewerReply(
      mockProblem,
      2,
      [],
      'We run calibration against a gold human set with Cohen kappa.',
    );
    expect(deepDiveProbe.nextStageIndex).toBe(2);
    expect(deepDiveProbe.probedGap).toBe('idempotent shard retries');
    expect(deepDiveProbe.reply).toContain('Constraint pivot:');
    expect(deepDiveProbe.reply).toContain('spikes 10x in prompt length');

    const wrapUp = generateOfflineInterviewerReply(
      mockProblem,
      3,
      [],
      'Every release gate writes signed audit lineage and triggers regression alerts.',
    );
    expect(wrapUp.nextStageIndex).toBe(3);
    expect(wrapUp.reply).toContain('End & See Answer');
  });

  it('uses live Gemini when API key is configured and falls back gracefully on failure', async () => {
    const settingsWithKey: AppSettings = {
      geminiApiKey: 'AIzaLiveDesignKey1234567',
      geminiModel: 'gemini-2.5-flash',
    };

    const liveFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: 'Great sizing. How do you pin container digests?' }] } },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const liveResult = await runDesignTurn(
      mockProblem,
      0,
      [],
      'We estimate 50M tokens throughput with deterministic seed pinning.',
      settingsWithKey,
      liveFetch,
    );
    expect(liveResult.source).toBe('gemini');
    expect(liveResult.model).toBe('gemini-2.5-flash');
    expect(liveResult.nextStageIndex).toBe(1);
    expect(liveResult.rubric.score).toBe(2);

    const failingFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error('Network down for AIzaLiveDesignKey1234567'));

    const fallbackResult = await runDesignTurn(
      mockProblem,
      0,
      [],
      'We estimate 50M tokens throughput.',
      settingsWithKey,
      failingFetch,
    );
    expect(fallbackResult.source).toBe('curated');
    expect(fallbackResult.reply).toContain('curated offline mode');
    expect(fallbackResult.probedGap).toBe('deterministic reproducibility');
    expect(fallbackResult.fallbackReason).not.toContain('AIzaLiveDesignKey1234567');
  });

  it('handles already-appended candidate turn accurately and loads real 30-day curriculum', async () => {
    const { DAY_SUMMARIES, loadDayModule, loadWeek } = await import('../data/index');
    expect(DAY_SUMMARIES).toHaveLength(30);

    const w1 = await loadWeek(1);
    expect(w1).toHaveLength(7);

    const day1 = await loadDayModule(1);
    const day30 = await loadDayModule(30);
    expect(day1.coding.title).toBe('In-Memory KV Store: Basic CRUD & Prefix Scan');
    expect(day30.design.title).toBe('Unified Safeguards Evaluation & Enforcement Platform');

    // Simulate DesignSession passing transcript with candidateTurn already appended on turn 1
    const msg = 'Peak is 120k RPS with 25ms p99 latency budget.';
    const transcriptWithCandidate: ChatTurn[] = [
      {
        id: 'candidate-1',
        role: 'candidate',
        stage: 'scope',
        text: msg,
        timestampMs: 100,
      },
    ];
    const reply = generateOfflineInterviewerReply(
      day1.design,
      0,
      transcriptWithCandidate,
      msg,
    );
    // Should still probe missed signal (fail-closed policy) on turn 1 rather than double-counting turn 1 as turn 2
    expect(reply.nextStageIndex).toBe(0);
    expect(reply.probedGap).toBeTruthy();
  });
});
