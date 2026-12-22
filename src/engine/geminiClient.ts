import type { SystemDesignProblem } from '../types/curriculum';
import type { ChatTurn, PythonRunReport } from '../types/state';

export const GEMINI_MODEL_OPTIONS = [
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-2.0-flash',
] as const;

export type GeminiModelOption = (typeof GEMINI_MODEL_OPTIONS)[number];

const DEFAULT_FALLBACK_MODELS: readonly string[] = [
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-2.5-pro',
];

export function geminiEndpointFor(model: string): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
}

export function redactApiKey(text: string, apiKey?: string): string {
  let out = String(text ?? '');
  const trimmed = String(apiKey ?? '').trim();
  if (trimmed) {
    out = out.split(trimmed).join('[REDACTED]');
  }
  if (apiKey && apiKey !== trimmed) {
    out = out.split(apiKey).join('[REDACTED]');
  }
  out = out.replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]');
  out = out.replace(/([?&]key=)[^&\s"']+/gi, '$1[REDACTED]');
  return out;
}

function buildModelChain(preferredModel?: string): string[] {
  const candidates = [
    String(preferredModel ?? '').trim() || 'gemini-2.5-flash',
    ...DEFAULT_FALLBACK_MODELS,
  ];
  const seen = new Set<string>();
  const chain: string[] = [];
  for (const model of candidates) {
    if (!model || seen.has(model)) continue;
    seen.add(model);
    chain.push(model);
  }
  return chain;
}

async function extractErrorDetail(res: Response, apiKey: string): Promise<string> {
  try {
    const raw = await res.text();
    if (!raw.trim()) return res.statusText || `HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(raw) as { error?: { message?: string } };
      const msg = parsed?.error?.message;
      if (typeof msg === 'string' && msg.trim()) {
        return redactApiKey(msg.trim(), apiKey);
      }
    } catch {
      // Plain text upstream error
    }
    return redactApiKey(raw.trim().slice(0, 300), apiKey);
  } catch {
    return res.statusText || `HTTP ${res.status}`;
  }
}

export async function callGeminiText(
  apiKey: string,
  preferredModel: string,
  systemInstruction: string,
  userPrompt: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ text: string; model: string }> {
  const trimmedKey = String(apiKey ?? '').trim();
  if (!trimmedKey) {
    throw new Error('Gemini API key is required.');
  }

  const models = buildModelChain(preferredModel);
  let lastResponse: Response | null = null;
  let usedModel = models[0];

  for (let i = 0; i < models.length; i += 1) {
    usedModel = models[i];
    let response: Response;
    try {
      response = await fetchImpl(geminiEndpointFor(usedModel), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': trimmedKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemInstruction }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: userPrompt }],
            },
          ],
          generationConfig: {
            temperature: 0.3,
          },
        }),
      });
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : String(err ?? 'Network error');
      const safeDetail = redactApiKey(rawMessage, trimmedKey);
      throw new Error(`Gemini request failed (${usedModel}): ${safeDetail}`);
    }

    lastResponse = response;
    if (response.ok || response.status !== 404 || i === models.length - 1) {
      break;
    }
  }

  if (!lastResponse) {
    throw new Error('Gemini request failed: no response received.');
  }

  if (!lastResponse.ok) {
    const detail = await extractErrorDetail(lastResponse, trimmedKey);
    throw new Error(`Gemini API error (${usedModel} HTTP ${lastResponse.status}): ${detail}`);
  }

  let data: {
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: string }>;
      };
    }>;
  };
  try {
    data = (await lastResponse.json()) as typeof data;
  } catch (err) {
    const rawMessage = err instanceof Error ? err.message : 'Invalid JSON response';
    throw new Error(
      `Gemini API returned unreadable JSON (${usedModel}): ${redactApiKey(rawMessage, trimmedKey)}`,
    );
  }

  const parts = data?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts)
    ? parts
        .map((part) => (typeof part?.text === 'string' ? part.text : ''))
        .join('')
        .trim()
    : '';

  if (!text) {
    throw new Error(`Gemini API returned an empty response (${usedModel}).`);
  }

  return { text, model: usedModel };
}

function formatTestReportForPrompt(testReport?: PythonRunReport): string {
  if (!testReport) {
    return 'No test run recorded yet.';
  }
  const lines: string[] = [
    `Status: ${testReport.status} (${testReport.passedCount}/${testReport.totalCount} passed in ${testReport.durationMs}ms)`,
  ];
  if (testReport.errorMessage) {
    lines.push(`Error: ${testReport.errorMessage}`);
  }
  const failed = testReport.results.filter((r) => !r.passed);
  if (failed.length > 0) {
    lines.push('Failed tests:');
    for (const item of failed) {
      lines.push(
        `- ${item.name}${item.hidden ? ' [hidden]' : ''}: ${item.description} -> ${item.error || item.actual || 'assertion failed'}`,
      );
    }
  }
  if (testReport.stdout.trim()) {
    lines.push(`Stdout:\n${testReport.stdout.trim().slice(0, 600)}`);
  }
  return lines.join('\n');
}

export function buildCopyableCodeCritiquePrompt(
  problemTitle: string,
  prompt: string,
  code: string,
  testReport?: PythonRunReport,
): string {
  return [
    'You are an Anthropic Staff+ Safeguards & Evals coach reviewing my Python 3 coding attempt.',
    'Do not dump raw compiler jargon. Instead, show and explain concrete corrections clearly in plain English:',
    '1. Exact corrections needed (what line or logic to change, why it matters, and the corrected Python lines).',
    '2. Missed edge cases or invariants.',
    '3. Time & space complexity vs. the optimal bound.',
    '4. One quick follow-up question to make sure the pattern settles.',
    '',
    `## Problem: ${problemTitle}`,
    prompt.trim(),
    '',
    '## My Python 3 Draft',
    '```python',
    code.trim() || '# (empty draft)',
    '```',
    '',
    '## Automated Check Summary',
    formatTestReportForPrompt(testReport),
  ].join('\n');
}

export async function askGeminiCodeCritique(
  apiKey: string,
  model: string,
  problemTitle: string,
  prompt: string,
  code: string,
  testReport?: PythonRunReport,
  fetchImpl: typeof fetch = fetch,
): Promise<{ text: string; model: string }> {
  const systemInstruction = [
    'You are a calm, pragmatic Anthropic Staff+ Software Engineer coaching a candidate on their Python 3 draft.',
    'Keep feedback crisp and friendly (under 220 words). Use short bullets.',
    'Show and explain concrete corrections in plain English (what to change, why, and the clean Python fix), avoid raw compiler jargon, note complexity, and end with one quick follow-up check.',
  ].join(' ');

  const userPrompt = buildCopyableCodeCritiquePrompt(problemTitle, prompt, code, testReport);
  return callGeminiText(apiKey, model, systemInstruction, userPrompt, fetchImpl);
}

function formatTranscriptForPrompt(transcript: ChatTurn[]): string {
  if (transcript.length === 0) {
    return '(No prior conversation turns yet.)';
  }
  return transcript
    .map((turn) => {
      const speaker = turn.role === 'interviewer' ? 'Interviewer' : 'Candidate';
      return `[${turn.stage}] ${speaker}: ${turn.text.trim()}`;
    })
    .join('\n');
}

export function buildCopyableDesignCritiquePrompt(
  problem: SystemDesignProblem,
  transcript: ChatTurn[],
): string {
  const rubricLines = problem.rubric
    .map((item) => `- ${item.label} (${item.weightNote})`)
    .join('\n');

  return [
    'You are an Anthropic Staff+ Safeguards Evals System Design interviewer grading my mock design interview using Alex Xu Vol. 2 (4-step framework: Scope & Math, High-Level & Python APIs, Deep Dive & Constraint Pivots, Wrap-Up).',
    'Score me honestly against the rubric below, highlight what was strong, point out the top 2–3 Staff+ gaps (failure modes, back-of-the-envelope math, Python data contracts, or safeguards calibration), and give one concrete rewrite for my weakest answer.',
    '',
    `## Design Problem: ${problem.title}`,
    problem.prompt.trim(),
    '',
    '## Context & Scale',
    ...problem.contextNotes.map((note) => `- ${note}`),
    '',
    '## Staff+ Rubric',
    rubricLines,
    '',
    '## Interview Transcript',
    formatTranscriptForPrompt(transcript),
  ].join('\n');
}

export async function askGeminiDesignTurn(
  apiKey: string,
  model: string,
  problem: SystemDesignProblem,
  stageIndex: number,
  transcript: ChatTurn[],
  userMessage: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ text: string; model: string }> {
  const clampedIndex = Math.max(0, Math.min(stageIndex, problem.stages.length - 1));
  const currentStage = problem.stages[clampedIndex];
  const nextStage = problem.stages[clampedIndex + 1];

  const systemInstruction = [
    'You are an Anthropic Staff+ Safeguards & Evals System Design interviewer conducting a realistic 30-minute Alex Xu Vol. 2 4-stage interview.',
    'Speak like a calm, sharp Staff+ engineer: concise (3–5 sentences max), zero fluff, zero lecturing.',
    'Acknowledge one specific sound point from the candidate, probe the sharpest missing detail or trade-off, and ask one direct follow-up question.',
    'Never dump the full reference solution during the live interview.',
    'Whenever the candidate mentions system components, services, queues, caches, or stores, append a fenced ```diagram block with valid JSON {"nodes":[{"id":"short_id","label":"Component","sub":"role","tier":"edge|core|async|store"}],"edges":[{"from":"id1","to":"id2","label":"flow"}]} showing ONLY how the candidate\'s mentioned components connect so far.',
  ].join(' ');

  const expectedList = currentStage.expectedSignals
    .map((sig) => `- ${sig.concept} (probe if missing: ${sig.probeIfMissed})`)
    .join('\n');

  const userPrompt = [
    `Problem: ${problem.title}`,
    `Prompt: ${problem.prompt}`,
    `Context: ${problem.contextNotes.join(' | ')}`,
    `Current Stage (${clampedIndex + 1}/${problem.stages.length}): ${currentStage.label} (${currentStage.stage})`,
    `Expected signals for this stage:\n${expectedList}`,
    `Constraint twist available for this stage: ${currentStage.constraintTwist}`,
    nextStage
      ? `Next stage if current stage signals are well covered: ${nextStage.label} — "${nextStage.interviewerOpening}"`
      : 'This is the final stage (Wrap-Up). If covered well, wrap up concisely and invite the candidate to tap "End & See Answer".',
    '',
    'Conversation so far:',
    formatTranscriptForPrompt(transcript),
    '',
    `Candidate's latest reply:\n${userMessage.trim()}`,
  ].join('\n');

  return callGeminiText(apiKey, model, systemInstruction, userPrompt, fetchImpl);
}
