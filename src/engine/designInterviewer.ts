import type { ArchDiagram, SystemDesignProblem } from '../types/curriculum';
import type { AppSettings, ChatTurn } from '../types/state';
import { askGeminiDesignTurn, redactApiKey } from './geminiClient';
import {
  buildCandidateDiagramUpdate,
  parseGeminiDiagramResponse,
} from './liveDiagramBuilder';

export interface RubricEvaluation {
  hitIds: string[];
  missedIds: string[];
  score: number;
  total: number;
}

export interface OfflineInterviewerReply {
  reply: string;
  nextStageIndex: number;
  probedGap?: string;
}

export interface DesignTurnResult {
  reply: string;
  nextStageIndex: number;
  source: 'curated' | 'gemini';
  model?: string;
  probedGap?: string;
  fallbackReason?: string;
  rubric: RubricEvaluation;
  diagram?: ArchDiagram;
  diagramCaption?: string;
  newNodeIds?: string[];
}

function normalizeForMatch(text: string): string {
  return text.toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function textMatchesKeywords(rawText: string, keywords: string[]): boolean {
  const lower = rawText.toLowerCase();
  const normalized = normalizeForMatch(rawText);
  return keywords.some((kw) => {
    const kwLower = kw.trim().toLowerCase();
    if (!kwLower) return false;
    if (lower.includes(kwLower)) return true;
    const kwNorm = normalizeForMatch(kwLower);
    return kwNorm.length > 0 && normalized.includes(kwNorm);
  });
}

export function evaluateRubricFromTranscript(
  problem: SystemDesignProblem,
  transcript: ChatTurn[],
): RubricEvaluation {
  const candidateCorpus = transcript
    .filter((turn) => turn.role === 'candidate')
    .map((turn) => turn.text)
    .join('\n');

  const hitIds: string[] = [];
  const missedIds: string[] = [];

  for (const item of problem.rubric) {
    if (candidateCorpus && textMatchesKeywords(candidateCorpus, item.keywords)) {
      hitIds.push(item.id);
    } else {
      missedIds.push(item.id);
    }
  }

  return {
    hitIds,
    missedIds,
    score: hitIds.length,
    total: problem.rubric.length,
  };
}

function buildStageCandidateTexts(
  stageKey: string,
  transcript: ChatTurn[],
  candidateMessage: string,
): { texts: string[]; fullTranscript: ChatTurn[] } {
  const trimmed = candidateMessage.trim();
  const stageTurns = transcript.filter(
    (turn) => turn.role === 'candidate' && turn.stage === stageKey,
  );
  const lastTurn = transcript[transcript.length - 1];
  const alreadyIncluded = Boolean(
    lastTurn &&
      lastTurn.role === 'candidate' &&
      lastTurn.stage === stageKey &&
      lastTurn.text.trim() === trimmed,
  );

  if (alreadyIncluded) {
    return {
      texts: stageTurns.map((t) => t.text),
      fullTranscript: transcript,
    };
  }

  const syntheticTurn: ChatTurn = {
    id: `candidate-${transcript.length + 1}`,
    role: 'candidate',
    stage: stageKey as ChatTurn['stage'],
    text: candidateMessage,
    timestampMs: Date.now(),
  };

  return {
    texts: [...stageTurns.map((t) => t.text), candidateMessage],
    fullTranscript: [...transcript, syntheticTurn],
  };
}

export function generateOfflineInterviewerReply(
  problem: SystemDesignProblem,
  stageIndex: number,
  transcript: ChatTurn[],
  candidateMessage: string,
): OfflineInterviewerReply {
  const clampedIndex = Math.max(0, Math.min(stageIndex, problem.stages.length - 1));
  const stage = problem.stages[clampedIndex];

  const { texts: stageCandidateTexts, fullTranscript } = buildStageCandidateTexts(
    stage.stage,
    transcript,
    candidateMessage,
  );

  const turnsInStage = stageCandidateTexts.length;
  const combinedStageText = stageCandidateTexts.join('\n');

  const matchedSignals = stage.expectedSignals.filter((sig) =>
    textMatchesKeywords(combinedStageText, sig.keywords),
  );
  const missedSignals = stage.expectedSignals.filter(
    (sig) => !textMatchesKeywords(combinedStageText, sig.keywords),
  );

  const ackLine =
    matchedSignals.length > 0
      ? `Good call addressing ${matchedSignals.map((s) => s.concept).join(' and ')}.`
      : `Thanks for walking through your initial thinking on ${stage.label.toLowerCase()}.`;

  // Probe a missed signal on the first attempt in this stage
  if (missedSignals.length > 0 && turnsInStage < 2) {
    const gap = missedSignals[0];
    const parts: string[] = [ackLine, gap.probeIfMissed];
    if (stage.stage === 'deep_dive' && stage.constraintTwist.trim()) {
      parts.push(`Constraint pivot: ${stage.constraintTwist}`);
    }
    return {
      reply: parts.join('\n\n'),
      nextStageIndex: clampedIndex,
      probedGap: gap.concept,
    };
  }

  // Advance to next Alex Xu stage if not yet at Wrap-Up
  if (clampedIndex < problem.stages.length - 1) {
    const nextStageIndex = clampedIndex + 1;
    const nextStage = problem.stages[nextStageIndex];
    const parts: string[] = [];

    if (missedSignals.length === 0) {
      parts.push(
        matchedSignals.length > 0
          ? `Solid coverage on ${matchedSignals.map((s) => s.concept).join(', ')}.`
          : `Good coverage on ${stage.label}.`,
      );
      if (stage.stage === 'deep_dive' && turnsInStage < 2 && stage.constraintTwist.trim()) {
        parts.push(`Keep one twist in mind as we wrap up: ${stage.constraintTwist}`);
      }
    } else {
      parts.push(
        `${ackLine} In the interest of time (keep ${missedSignals[0].concept} on your checklist for the debrief), let's move forward.`,
      );
    }

    parts.push(`Let's move to Stage ${nextStageIndex + 1} — ${nextStage.label}: ${nextStage.interviewerOpening}`);

    return {
      reply: parts.join('\n\n'),
      nextStageIndex,
    };
  }

  // Stage 4 (Wrap-Up) completion
  const rubric = evaluateRubricFromTranscript(problem, fullTranscript);
  const missedLabels = problem.rubric
    .filter((item) => rubric.missedIds.includes(item.id))
    .slice(0, 2)
    .map((item) => item.label);

  const closingLines: string[] = [
    `${ackLine} That wraps up our 4-stage design walkthrough (${rubric.score}/${rubric.total} rubric signals detected so far).`,
  ];

  if (missedLabels.length > 0) {
    closingLines.push(
      `Areas to compare closely in the reference debrief: ${missedLabels.join('; ')}.`,
    );
  }

  closingLines.push(
    'Tap "End & See Answer" whenever you are ready to compare against the full Alex Xu 4-step architecture, Python API/schema, and Staff+ rubric.',
  );

  return {
    reply: closingLines.join('\n\n'),
    nextStageIndex: clampedIndex,
  };
}

export async function runDesignTurn(
  problem: SystemDesignProblem,
  stageIndex: number,
  transcript: ChatTurn[],
  candidateMessage: string,
  settings: AppSettings,
  fetchImpl: typeof fetch = fetch,
): Promise<DesignTurnResult> {
  const clampedIndex = Math.max(0, Math.min(stageIndex, problem.stages.length - 1));
  const stage = problem.stages[clampedIndex];
  const { fullTranscript } = buildStageCandidateTexts(stage.stage, transcript, candidateMessage);

  // Locate previous interviewer whiteboard snapshot (if any) to highlight newly added components
  let previousDiagram: ArchDiagram | undefined;
  for (let i = transcript.length - 1; i >= 0; i -= 1) {
    if (transcript[i].role === 'interviewer' && transcript[i].diagram?.nodes.length) {
      previousDiagram = transcript[i].diagram;
      break;
    }
  }

  const liveUpdate = buildCandidateDiagramUpdate(fullTranscript, previousDiagram);

  const offline = generateOfflineInterviewerReply(
    problem,
    clampedIndex,
    transcript,
    candidateMessage,
  );
  const rubric = evaluateRubricFromTranscript(problem, fullTranscript);

  const whiteboardNote =
    liveUpdate && liveUpdate.newNodeLabels.length > 0
      ? `\n\nWhiteboard updated: I sketched how your ${liveUpdate.diagram.nodes.length} components connect below (added ${liveUpdate.newNodeLabels.slice(0, 3).join(', ')}${liveUpdate.newNodeLabels.length > 3 ? ` +${liveUpdate.newNodeLabels.length - 3} more` : ''}).`
      : '';

  const apiKey = String(settings?.geminiApiKey ?? '').trim();
  if (!apiKey) {
    return {
      reply: `${offline.reply}${whiteboardNote}`,
      nextStageIndex: offline.nextStageIndex,
      source: 'curated',
      probedGap: offline.probedGap,
      rubric,
      diagram: liveUpdate?.diagram,
      diagramCaption: liveUpdate?.caption,
      newNodeIds: liveUpdate?.newNodeIds,
    };
  }

  try {
    const model = String(settings?.geminiModel ?? '').trim() || 'gemini-2.5-flash';
    const live = await askGeminiDesignTurn(
      apiKey,
      model,
      problem,
      clampedIndex,
      transcript,
      candidateMessage,
      fetchImpl,
    );
    const parsed = parseGeminiDiagramResponse(live.text);
    const chosenDiagram = parsed.diagram ?? liveUpdate?.diagram;
    const prevIds = new Set((previousDiagram?.nodes ?? []).map((n) => n.id));
    const chosenNewIds = chosenDiagram
      ? chosenDiagram.nodes.filter((n) => !prevIds.has(n.id)).map((n) => n.id)
      : undefined;
    const chosenCaption = parsed.diagram
      ? `Live Gemini whiteboard • ${parsed.diagram.nodes.length} components, ${parsed.diagram.edges.length} connections`
      : liveUpdate?.caption;

    return {
      reply: parsed.cleanReply || live.text,
      nextStageIndex: offline.nextStageIndex,
      source: 'gemini',
      model: live.model,
      probedGap: offline.probedGap,
      rubric,
      diagram: chosenDiagram,
      diagramCaption: chosenCaption,
      newNodeIds: chosenNewIds,
    };
  } catch (err) {
    const rawReason = err instanceof Error ? err.message : String(err ?? 'Unknown error');
    const safeReason = redactApiKey(rawReason, apiKey);
    return {
      reply: `(Live Gemini interviewer unavailable — continuing seamlessly in curated offline mode.)\n\n${offline.reply}${whiteboardNote}`,
      nextStageIndex: offline.nextStageIndex,
      source: 'curated',
      probedGap: offline.probedGap,
      fallbackReason: safeReason,
      rubric,
      diagram: liveUpdate?.diagram,
      diagramCaption: liveUpdate?.caption,
      newNodeIds: liveUpdate?.newNodeIds,
    };
  }
}
