import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Flame,
  HelpCircle,
  Layers,
  Lightbulb,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Pause,
  Play,
  Plus,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import type { DesignDrill, SystemDesignProblem } from '../types/curriculum';
import type {
  AppSettings,
  ChatTurn,
  DesignProgress,
  DesignStudioStep,
  DrillDesignProgress,
} from '../types/state';
import {
  askDesignClarification,
  buildDesignQuickQuestions,
} from '../engine/clarificationResponder';
import { evaluateRubricFromTranscript } from '../engine/designInterviewer';
import {
  buildClarifyingQuestions,
  buildComponentPalette,
  buildProgressiveReferenceSteps,
  buildStaffProbes,
  buildStudioWhiteboard,
  buildWhyComponentFits,
  critiqueStudioArchitecture,
  diffWhiteboardVsReference,
  evaluateProbeDefense,
  evaluateScopeDraft,
  type PaletteComponent,
} from '../engine/designStudio';
import {
  buildCopyableDesignCritiquePrompt,
  callGeminiText,
  redactApiKey,
} from '../engine/geminiClient';
import { pauseTimer, resumeTimer, startTimer } from '../storage/progressStore';
import { useWallClockTimer } from '../hooks/useWallClockTimer';
import { ArchitectureDiagramView } from './ArchitectureDiagramView';
import { ClarifyQuestionBox } from './ClarifyQuestionBox';
import { ProgressiveArchitectureView } from './ProgressiveArchitectureView';
import { PythonEditor } from './PythonEditor';
import { RichInlineText } from './RichInlineText';

export interface DesignSessionProps {
  problem: SystemDesignProblem;
  progress: DesignProgress;
  drillProgressMap: Record<string, DrillDesignProgress>;
  settings: AppSettings;
  onUpdateProgress: (updater: (prev: DesignProgress) => DesignProgress) => void;
  onUpdateDrillProgress: (
    drillId: string,
    updater: (prev: DrillDesignProgress) => DrillDesignProgress,
  ) => void;
  onBack: () => void;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    el.remove();
    return true;
  } catch {
    return false;
  }
}

const TIER_GROUP_LABELS: Record<PaletteComponent['tier'], string> = {
  edge: 'Front Door & Limits',
  core: 'Core Work',
  async: 'Background Pipelines',
  store: 'Memory & Storage',
};

const TIER_ORDER: readonly PaletteComponent['tier'][] = [
  'edge',
  'core',
  'async',
  'store',
];

function buildStudioTranscript(
  problem: SystemDesignProblem,
  progress: DesignProgress,
): ChatTurn[] {
  const turns: ChatTurn[] = [...(progress.transcript ?? [])];
  const existingIds = new Set(turns.map((t) => t.id));
  const now = Date.now();

  const scopeText = (progress.scopeDraft ?? '').trim();
  if (scopeText && !existingIds.has('studio-scope')) {
    turns.push({
      id: 'studio-scope',
      role: 'candidate',
      stage: 'scope',
      text: scopeText,
      timestampMs: now,
    });
  }

  const palette = buildComponentPalette(problem);
  const selectedIds = progress.selectedPaletteIds ?? [];
  const selectedNames = palette
    .filter((p) => selectedIds.includes(p.id))
    .map((p) => `${p.label} (${p.sub})`)
    .join(', ');
  const flowText = (progress.customFlowNotes ?? '').trim();
  const archCombined = [
    selectedNames ? `Selected components: ${selectedNames}.` : '',
    flowText,
  ]
    .filter(Boolean)
    .join('\n');

  if (archCombined && !existingIds.has('studio-arch')) {
    turns.push({
      id: 'studio-arch',
      role: 'candidate',
      stage: 'high_level',
      text: archCombined,
      timestampMs: now,
    });
  }

  const probes = buildStaffProbes(problem);
  probes.forEach((probe, idx) => {
    const choiceId = progress.probeChoices?.[probe.id];
    const chosenOpt = probe.options.find((o) => o.id === choiceId);
    const defense = (progress.probeAnswers?.[probe.id] ?? '').trim();
    const combined = [
      chosenOpt ? `Chosen strategy: ${chosenOpt.label}` : '',
      defense ? `Defense: ${defense}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    if (combined && !existingIds.has(`studio-probe-${idx}`)) {
      turns.push({
        id: `studio-probe-${idx}`,
        role: 'candidate',
        stage: idx === 0 ? 'deep_dive' : 'wrap_up',
        text: combined,
        timestampMs: now,
      });
    }
  });

  return turns;
}

export const DesignSession: React.FC<DesignSessionProps> = ({
  problem,
  progress,
  drillProgressMap,
  settings,
  onUpdateProgress,
  onUpdateDrillProgress,
  onBack,
}) => {
  const [questionExpanded, setQuestionExpanded] = useState(true);
  const [showQuickClarifyDrawer, setShowQuickClarifyDrawer] = useState(false);
  const [flowExpanded, setFlowExpanded] = useState(false);
  const [listeningTarget, setListeningTarget] = useState<string | null>(null);
  const [copiedSchema, setCopiedSchema] = useState(false);
  const [copiedCritique, setCopiedCritique] = useState(false);
  const [isAskingGemini, setIsAskingGemini] = useState(false);
  const [isAskingDiagramGemini, setIsAskingDiagramGemini] = useState(false);
  const [diagramGeminiNote, setDiagramGeminiNote] = useState<string | null>(null);
  const [geminiError, setGeminiError] = useState<string | null>(null);
  const [drillChecks, setDrillChecks] = useState<Record<string, boolean>>({});

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);

  const clarifyingQuestions = useMemo(
    () => buildClarifyingQuestions(problem),
    [problem],
  );
  const designQuickQuestions = useMemo(
    () => buildDesignQuickQuestions(problem),
    [problem],
  );
  const palette = useMemo(() => buildComponentPalette(problem), [problem]);
  const paletteById = useMemo(
    () => new Map(palette.map((p) => [p.id, p])),
    [palette],
  );
  const staffProbes = useMemo(() => buildStaffProbes(problem), [problem]);
  const progressiveSteps = useMemo(
    () => buildProgressiveReferenceSteps(problem),
    [problem],
  );

  const studioStep: DesignStudioStep = progress.studioStep ?? 'clarify';
  const askedClarifierIds = progress.askedClarifierIds ?? [];
  const customClarifications = progress.customClarifications ?? [];
  const scopeDraft = progress.scopeDraft ?? '';
  const scopeChecked = Boolean(progress.scopeChecked);
  const selectedPaletteIds = progress.selectedPaletteIds ?? [];
  const customFlowNotes = progress.customFlowNotes ?? '';
  const architectureChecked = Boolean(progress.architectureChecked);
  const probeAnswers = progress.probeAnswers ?? {};
  const probeChoices = progress.probeChoices ?? {};
  const probeChecked = progress.probeChecked ?? {};

  const liveWhiteboard = useMemo(
    () => buildStudioWhiteboard(problem, selectedPaletteIds, customFlowNotes),
    [problem, selectedPaletteIds, customFlowNotes],
  );

  const scopeFeedback = useMemo(
    () => evaluateScopeDraft(problem, scopeDraft, askedClarifierIds.length),
    [problem, scopeDraft, askedClarifierIds.length],
  );

  const architectureCritique = useMemo(
    () =>
      critiqueStudioArchitecture(
        problem,
        selectedPaletteIds,
        liveWhiteboard,
        customFlowNotes,
      ),
    [problem, selectedPaletteIds, liveWhiteboard, customFlowNotes],
  );

  const whiteboardDiff = useMemo(
    () => diffWhiteboardVsReference(liveWhiteboard, problem.perfectAnswer.architecture),
    [liveWhiteboard, problem.perfectAnswer.architecture],
  );

  useEffect(() => {
    setQuestionExpanded(true);
    setShowQuickClarifyDrawer(false);
    setFlowExpanded(false);
    setGeminiError(null);
    setDiagramGeminiNote(null);
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
      setListeningTarget(null);
    };
  }, [problem.id]);

  const handleAskDesignClarification = useCallback(
    async (question: string): Promise<void> => {
      const res = await askDesignClarification(problem, question, settings);
      const now = Date.now();
      onUpdateProgress((prev) => ({
        ...prev,
        customClarifications: [
          ...(prev.customClarifications ?? []),
          {
            id: `dq-${now}-${Math.random().toString(36).slice(2, 6)}`,
            question,
            answer: res.answer,
            timestampMs: now,
            source: res.source,
          },
        ],
      }));
    },
    [onUpdateProgress, problem, settings],
  );

  const handleFinishSprint = useCallback(() => {
    const now = Date.now();
    onUpdateProgress((prev) => {
      const fullTranscript = buildStudioTranscript(problem, prev);
      const autoRubric = evaluateRubricFromTranscript(problem, fullTranscript);
      const mergedChecked = Array.from(
        new Set([...prev.checkedRubricIds, ...autoRubric.hitIds]),
      );
      return {
        ...prev,
        phase: 'solution',
        timer: pauseTimer(prev.timer, now),
        checkedRubricIds: mergedChecked,
        completedAtMs: prev.completedAtMs ?? now,
      };
    });
    window.scrollTo?.({ top: 0 });
  }, [onUpdateProgress, problem]);

  const timerSnapshot = useWallClockTimer(
    progress.timer,
    progress.phase === 'sprint',
    handleFinishSprint,
  );

  const handleStartSprint = (): void => {
    const now = Date.now();
    onUpdateProgress((prev) => ({
      ...prev,
      phase: 'sprint',
      studioStep: prev.studioStep ?? 'clarify',
      timer: startTimer(prev.timer, now),
    }));
    window.scrollTo?.({ top: 0 });
  };

  const handleTogglePause = (): void => {
    const now = Date.now();
    onUpdateProgress((prev) => ({
      ...prev,
      timer:
        prev.timer.pausedAtMs !== null
          ? resumeTimer(prev.timer, now)
          : pauseTimer(prev.timer, now),
    }));
  };

  const handleSetStudioStep = (next: DesignStudioStep): void => {
    onUpdateProgress((prev) => ({
      ...prev,
      studioStep: next,
    }));
    window.scrollTo?.({ top: 0 });
  };

  const handleToggleVoice = (
    targetId: string,
    onAppend: (spoken: string) => void,
  ): void => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    if (listeningTarget === targetId) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      setListeningTarget(null);
      return;
    }

    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore
    }

    try {
      const recognition = new Ctor();
      recognition.lang = 'en-US';
      recognition.interimResults = false;
      recognition.continuous = false;
      recognition.onresult = (event) => {
        const spoken = event.results?.[0]?.[0]?.transcript?.trim();
        if (spoken) {
          onAppend(spoken);
        }
      };
      recognition.onerror = () => setListeningTarget(null);
      recognition.onend = () => setListeningTarget(null);
      recognitionRef.current = recognition;
      setListeningTarget(targetId);
      recognition.start();
    } catch {
      setListeningTarget(null);
    }
  };

  const handleToggleClarifier = (id: string): void => {
    onUpdateProgress((prev) => {
      const existing = prev.askedClarifierIds ?? [];
      if (existing.includes(id)) return prev;
      return {
        ...prev,
        askedClarifierIds: [...existing, id],
      };
    });
  };

  const handleTogglePaletteComponent = (id: string): void => {
    onUpdateProgress((prev) => {
      const existing = prev.selectedPaletteIds ?? [];
      const next = existing.includes(id)
        ? existing.filter((item) => item !== id)
        : [...existing, id];
      return {
        ...prev,
        selectedPaletteIds: next,
      };
    });
  };

  const handleAskGeminiDiagramCritique = async (): Promise<void> => {
    if (!settings.geminiApiKey.trim() || isAskingDiagramGemini) return;
    setIsAskingDiagramGemini(true);
    setGeminiError(null);
    try {
      const nodesSummary = liveWhiteboard.nodes
        .map((n) => `${n.label} [${n.tier}]`)
        .join(', ');
      const edgesSummary = liveWhiteboard.edges
        .map((e) => `${e.from} -> ${e.to}${e.label ? ` (${e.label})` : ''}`)
        .join('; ');
      const systemInstruction =
        'You are a helpful senior system design coach critiquing a candidate\'s live diagram. Write in simple, plain English with zero jargon or vendor product names—explain what each part should do and why. Keep it under 150 words with 3 short bullets: what works well, the main missing piece or bottleneck, and one simple follow-up question.';
      const userPrompt = [
        `Problem: ${problem.title}`,
        `Prompt: ${problem.prompt}`,
        `Candidate whiteboard components: ${nodesSummary || '(none yet)'}`,
        `Candidate connections: ${edgesSummary || '(none yet)'}`,
        `Candidate wiring notes: ${customFlowNotes || '(none)'}`,
      ].join('\n');
      const res = await callGeminiText(
        settings.geminiApiKey,
        settings.geminiModel,
        systemInstruction,
        userPrompt,
      );
      setDiagramGeminiNote(res.text);
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Unable to reach Gemini API.';
      setGeminiError(redactApiKey(raw, settings.geminiApiKey));
    } finally {
      setIsAskingDiagramGemini(false);
    }
  };

  const handleAskGeminiDesignCritique = async (): Promise<void> => {
    if (!settings.geminiApiKey.trim() || isAskingGemini) return;
    setIsAskingGemini(true);
    setGeminiError(null);
    try {
      const fullTranscript = buildStudioTranscript(problem, progress);
      const systemInstruction =
        'You are a helpful senior system design coach grading a mock session. Use simple, plain English—focus on what each part should do and why, avoiding vendor product names and dense acronyms. Keep it under 200 words with clear bullets: strengths, top gaps, and one concrete improvement.';
      const userPrompt = buildCopyableDesignCritiquePrompt(
        problem,
        fullTranscript,
      );
      const res = await callGeminiText(
        settings.geminiApiKey,
        settings.geminiModel,
        systemInstruction,
        userPrompt,
      );
      onUpdateProgress((prev) => ({
        ...prev,
        aiCritique: res.text,
      }));
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Unable to reach Gemini API.';
      setGeminiError(redactApiKey(raw, settings.geminiApiKey));
    } finally {
      setIsAskingGemini(false);
    }
  };

  const handleCopyDesignCritiquePrompt = async (): Promise<void> => {
    const fullTranscript = buildStudioTranscript(problem, progress);
    const ok = await copyText(
      buildCopyableDesignCritiquePrompt(problem, fullTranscript),
    );
    if (ok) {
      setCopiedCritique(true);
      window.setTimeout(() => setCopiedCritique(false), 2000);
    }
  };

  const handleCopySchema = async (): Promise<void> => {
    const ok = await copyText(problem.perfectAnswer.pythonApiAndSchema);
    if (ok) {
      setCopiedSchema(true);
      window.setTimeout(() => setCopiedSchema(false), 2000);
    }
  };

  const getDrillState = (drill: DesignDrill): DrillDesignProgress =>
    drillProgressMap[drill.id] ?? {
      notes: '',
      revealed: false,
      completed: false,
    };

  // =========================================================================
  // PHASE 1: QUESTION FIRST (Zero Spoilers)
  // =========================================================================
  if (progress.phase === 'question') {
    return (
      <div>
        <header className="sticky-topbar">
          <div className="sticky-topbar-inner" style={{ maxWidth: 780 }}>
            <button type="button" className="btn btn-ghost" onClick={onBack}>
              <ArrowLeft size={17} aria-hidden="true" />
              <span>Dashboard</span>
            </button>
            <span className="badge badge-neutral">
              Day {problem.day} • System Design
            </span>
          </div>
        </header>

        <main className="app-shell-narrow">
          <article
            className="card"
            style={{ display: 'flex', flexDirection: 'column', gap: 20 }}
          >
            <div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                <span className="badge badge-terracotta">{problem.difficulty}</span>
                <span className="badge badge-neutral badge-wrap">{problem.sourceTag}</span>
                <span className="badge badge-neutral badge-wrap">{problem.bookAnchor}</span>
              </div>
              <h1
                className="font-display"
                style={{ fontSize: 'clamp(22px, 5vw, 28px)', lineHeight: 1.3 }}
              >
                {problem.title}
              </h1>
            </div>

            <div
              style={{
                fontSize: 15.5,
                lineHeight: 1.7,
                color: 'var(--ink)',
                whiteSpace: 'pre-wrap',
              }}
            >
              <RichInlineText text={problem.prompt} />
            </div>

            <div
              className="card-subtle"
              style={{
                padding: '14px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  color: 'var(--accent)',
                }}
              >
                How This 30-Min Design Studio Works
              </div>
              <ol
                style={{
                  margin: 0,
                  paddingLeft: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  fontSize: 13.5,
                  color: 'var(--ink-secondary)',
                }}
              >
                <li>
                  <strong>Clarify Goals (~4m):</strong> Ask questions to uncover traffic size,
                  speed targets, and failure rules before drawing anything.
                </li>
                <li>
                  <strong>Build Your Diagram (~10m):</strong> Choose the building blocks this
                  system needs, skip the ones that don’t fit, and check your choices.
                </li>
                <li>
                  <strong>Test Tough Trade-Offs (~10m):</strong> Defend real failure
                  scenarios and explain what trade-off you accept and why.
                </li>
                <li>
                  <strong>Step-by-Step Guide (~6m):</strong> Watch the reference system build up
                  one layer at a time, compare your diagram, and review the Python data shapes.
                </li>
              </ol>
            </div>

            <ClarifyQuestionBox
              title="Ask a Clarifying Question"
              subtitle="Ask about traffic, speed targets, failure rules, or assumptions before starting."
              placeholder="Ask about scale, latency, failure rules, or scope…"
              quickQuestions={designQuickQuestions}
              history={customClarifications}
              onAsk={handleAskDesignClarification}
              testIdPrefix="design-question"
              compact
            />

            <div
              style={{
                paddingTop: 12,
                borderTop: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <button
                type="button"
                className="btn btn-primary btn-lg btn-full"
                data-testid="start-design-sprint"
                onClick={handleStartSprint}
                style={{ minHeight: 52, fontSize: 15.5 }}
              >
                <Play size={18} aria-hidden="true" />
                <span>Start 30-Min Design Studio</span>
              </button>
              <p
                style={{
                  margin: 0,
                  textAlign: 'center',
                  fontSize: 13,
                  color: 'var(--ink-muted)',
                }}
              >
                Reference answers stay hidden until you check each step.
              </p>
            </div>
          </article>
        </main>
      </div>
    );
  }

  // =========================================================================
  // PHASE 2: 3-STEP GUIDED STAFF+ DESIGN STUDIO
  // =========================================================================
  if (progress.phase === 'sprint') {
    const isLowTime = timerSnapshot.remainingMs <= 5 * 60 * 1000;
    const allProbesChecked = staffProbes.every((p) => Boolean(probeChecked[p.id]));

    return (
      <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
        <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>

        {/* Compact Single-Row Top Bar */}
        <header
          className="sticky-topbar"
          style={{ padding: 'max(6px, env(safe-area-inset-top)) 10px 6px' }}
        >
          <div className="sticky-topbar-inner" style={{ maxWidth: 880, gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={onBack}
                aria-label="Back to dashboard"
                style={{ padding: 0, width: 44, minWidth: 44 }}
              >
                <ArrowLeft size={18} aria-hidden="true" />
              </button>
              <span
                style={{
                  fontWeight: 700,
                  fontSize: 13.5,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                Day {problem.day} Design
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '0 4px 0 8px',
                  minHeight: 44,
                  borderRadius: 10,
                  backgroundColor: isLowTime ? 'var(--coral-soft)' : 'var(--surface)',
                  border: isLowTime
                    ? '1px solid var(--coral-border)'
                    : '1px solid var(--border-strong)',
                }}
              >
                <Clock
                  size={14}
                  color={isLowTime ? 'var(--coral)' : 'var(--ink-secondary)'}
                  aria-hidden="true"
                />
                <span
                  data-testid="design-timer-display"
                  className="tabular-timer"
                  style={{
                    fontSize: 13.5,
                    fontWeight: 700,
                    color: isLowTime ? 'var(--coral)' : 'var(--ink)',
                  }}
                >
                  {timerSnapshot.formatted}
                </span>
                <button
                  type="button"
                  onClick={handleTogglePause}
                  aria-label={timerSnapshot.isPaused ? 'Resume timer' : 'Pause timer'}
                  style={{
                    minHeight: 44,
                    minWidth: 44,
                    border: 'none',
                    borderRadius: 8,
                    background: 'transparent',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    color: 'var(--ink-secondary)',
                  }}
                >
                  {timerSnapshot.isPaused ? (
                    <Play size={14} aria-hidden="true" />
                  ) : (
                    <Pause size={14} aria-hidden="true" />
                  )}
                </button>
              </div>

              <button
                type="button"
                className="btn btn-primary"
                data-testid="submit-design-early"
                onClick={handleFinishSprint}
                style={{ padding: '0 12px', fontSize: 13 }}
              >
                See Answer
              </button>
            </div>
          </div>
        </header>

        {/* Clean 3-Step Delivery Framework Stepper */}
        <div
          style={{
            borderBottom: '1px solid var(--border)',
            backgroundColor: 'var(--surface)',
            padding: '8px 12px',
          }}
        >
          <div
            role="tablist"
            aria-label="System design studio steps"
            style={{
              maxWidth: 880,
              margin: '0 auto',
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 6,
            }}
          >
            {(
              [
                { key: 'clarify', label: '1. Clarify', done: scopeChecked, testId: 'studio-step-clarify' },
                { key: 'whiteboard', label: '2. Whiteboard', done: architectureChecked, testId: 'studio-step-whiteboard' },
                { key: 'deep_dive', label: '3. Deep Dive', done: allProbesChecked, testId: 'studio-step-deep-dive' },
              ] as const
            ).map((step) => {
              const active = studioStep === step.key;
              return (
                <button
                  key={step.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={step.testId}
                  onClick={() => handleSetStudioStep(step.key)}
                  style={{
                    minHeight: 44,
                    padding: '6px 6px',
                    borderRadius: 10,
                    border: active
                      ? '1.5px solid var(--accent)'
                      : '1px solid var(--border)',
                    backgroundColor: active
                      ? 'var(--accent-soft)'
                      : step.done
                        ? 'var(--sage-soft)'
                        : 'var(--bg)',
                    color: active
                      ? 'var(--accent)'
                      : step.done
                        ? 'var(--sage)'
                        : 'var(--ink-secondary)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <span>{step.label}</span>
                  {step.done && <CheckCircle2 size={13} aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Step Content */}
        <main className="app-shell" style={{ maxWidth: 880 }}>
          {/* Persistent Design Question Card — always visible across Steps 1, 2, and 3 */}
          <section
            data-testid="design-question-reminder"
            className="card-subtle"
            style={{
              marginBottom: 16,
              padding: '12px 14px',
              borderColor: 'var(--border-strong)',
              backgroundColor: 'var(--surface)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: 'var(--accent)',
                  }}
                >
                  Design Question • Day {problem.day}
                </div>
                <div
                  className="font-display"
                  style={{
                    fontSize: 16,
                    fontWeight: 700,
                    color: 'var(--ink)',
                    lineHeight: 1.35,
                    marginTop: 2,
                  }}
                >
                  {problem.title}
                </div>
              </div>

              <button
                type="button"
                className="btn btn-ghost"
                data-testid="toggle-design-question-btn"
                aria-expanded={questionExpanded}
                onClick={() => setQuestionExpanded((prev) => !prev)}
                style={{
                  minHeight: 44,
                  padding: '0 10px',
                  fontSize: 12.5,
                  flexShrink: 0,
                }}
              >
                <span>{questionExpanded ? 'Hide' : 'Show'}</span>
                {questionExpanded ? (
                  <ChevronUp size={16} aria-hidden="true" />
                ) : (
                  <ChevronDown size={16} aria-hidden="true" />
                )}
              </button>
            </div>

            {questionExpanded && (
              <>
                <div
                  data-testid="design-question-prompt"
                  style={{
                    fontSize: 14,
                    lineHeight: 1.6,
                    color: 'var(--ink-secondary)',
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  <RichInlineText text={problem.prompt} />
                </div>

                {studioStep !== 'clarify' && (
                  <div>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      data-testid="question-card-ask-btn"
                      aria-expanded={showQuickClarifyDrawer}
                      onClick={() => setShowQuickClarifyDrawer((prev) => !prev)}
                      style={{ minHeight: 44, fontSize: 12.5, padding: '0 12px' }}
                    >
                      <HelpCircle size={15} aria-hidden="true" />
                      <span>
                        {showQuickClarifyDrawer
                          ? 'Hide Clarifying Questions'
                          : customClarifications.length > 0
                            ? `Ask a Clarifying Question (${customClarifications.length})`
                            : 'Ask a Clarifying Question'}
                      </span>
                    </button>

                    {showQuickClarifyDrawer && (
                      <div style={{ marginTop: 10 }}>
                        <ClarifyQuestionBox
                          title="Ask the Interviewer"
                          placeholder="Ask about scale, speed targets, failure rules, or edge cases…"
                          quickQuestions={designQuickQuestions}
                          history={customClarifications}
                          onAsk={handleAskDesignClarification}
                          testIdPrefix="design-inline"
                          compact
                        />
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </section>

          {/* =============================================================== */}
          {/* STEP 1: INTERACTIVE CLARIFYING Q&A + SCOPE & MATH CHECK         */}
          {/* =============================================================== */}
          {studioStep === 'clarify' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <section
                className="card"
                style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div>
                    <span
                      style={{
                        fontSize: 11.5,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.07em',
                        color: 'var(--accent)',
                      }}
                    >
                      Step 1 • Requirements &amp; Boundaries (~4 min)
                    </span>
                    <h1 className="font-display" style={{ fontSize: 19, marginTop: 2 }}>
                      Ask Before You Draw
                    </h1>
                  </div>
                  <span className="badge badge-neutral font-mono">
                    {askedClarifierIds.length}/{clarifyingQuestions.length} Asked
                  </span>
                </div>

                <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-secondary)' }}>
                  Good engineers ask about traffic, speed targets, and safety rules before
                  drawing a single box. Tap suggested questions or ask your own below:
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {clarifyingQuestions.map((item, idx) => {
                    const asked = askedClarifierIds.includes(item.id);
                    return (
                      <div
                        key={item.id}
                        style={{
                          borderRadius: 12,
                          border: asked
                            ? '1px solid var(--sage-border)'
                            : '1px solid var(--border-strong)',
                          backgroundColor: asked ? 'var(--sage-soft)' : 'var(--surface)',
                          overflow: 'hidden',
                        }}
                      >
                        <button
                          type="button"
                          data-testid={`clarify-question-${idx}`}
                          onClick={() => handleToggleClarifier(item.id)}
                          style={{
                            width: '100%',
                            minHeight: 50,
                            padding: '12px 14px',
                            border: 'none',
                            background: 'transparent',
                            textAlign: 'left',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'flex-start',
                            justifyContent: 'space-between',
                            gap: 10,
                          }}
                        >
                          <div style={{ flex: 1 }}>
                            <div
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                textTransform: 'uppercase',
                                letterSpacing: '0.06em',
                                color: asked ? 'var(--sage)' : 'var(--accent)',
                                marginBottom: 2,
                              }}
                            >
                              {item.category}
                            </div>
                            <div
                              style={{
                                fontSize: 14,
                                fontWeight: 600,
                                color: 'var(--ink)',
                                lineHeight: 1.45,
                              }}
                            >
                              “{item.question}”
                            </div>
                          </div>
                          <span
                            className={`badge ${asked ? 'badge-sage' : 'badge-terracotta'}`}
                            style={{ flexShrink: 0, marginTop: 2 }}
                          >
                            {asked ? 'Answered' : 'Ask'}
                          </span>
                        </button>

                        {asked && (
                          <div
                            data-testid={`clarify-answer-${idx}`}
                            style={{
                              borderTop: '1px solid var(--sage-border)',
                              padding: '10px 14px 12px',
                              backgroundColor: '#FFFFFF',
                              fontSize: 13.5,
                              lineHeight: 1.55,
                              color: 'var(--ink)',
                            }}
                          >
                            <strong style={{ color: 'var(--sage)' }}>Interviewer: </strong>
                            <RichInlineText text={item.answer} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <ClarifyQuestionBox
                  title="Ask Your Own Question"
                  placeholder="Ask anything else about scale, edge cases, failure rules, or scope…"
                  quickQuestions={designQuickQuestions}
                  history={customClarifications}
                  onAsk={handleAskDesignClarification}
                  testIdPrefix="design-step1"
                  compact
                />
              </section>

              {/* Scope & Capacity Sanity Check */}
              <section
                className="card"
                style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <div>
                  <h2 className="font-display" style={{ fontSize: 17.5 }}>
                    Lock Your Scope &amp; Key Numbers
                  </h2>
                  <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                    {problem.stages[0]?.interviewerOpening}
                  </p>
                </div>

                {problem.stages[0]?.quickChips?.length > 0 && (
                  <div className="scroll-strip" style={{ padding: '2px 0' }}>
                    {problem.stages[0].quickChips.map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        className="btn btn-secondary"
                        onClick={() =>
                          onUpdateProgress((prev) => ({
                            ...prev,
                            scopeDraft: prev.scopeDraft?.trim()
                              ? `${prev.scopeDraft.trimEnd()}\n${chip.template}`
                              : chip.template,
                          }))
                        }
                        style={{
                          minHeight: 44,
                          padding: '0 12px',
                          fontSize: 12.5,
                          borderRadius: 999,
                          flexShrink: 0,
                        }}
                      >
                        + {chip.label}
                      </button>
                    ))}
                  </div>
                )}

                <textarea
                  className="field-textarea"
                  data-testid="design-scope-textarea"
                  rows={4}
                  value={scopeDraft}
                  onChange={(e) =>
                    onUpdateProgress((prev) => ({
                      ...prev,
                      scopeDraft: e.target.value,
                    }))
                  }
                  placeholder="Summarize peak traffic, speed targets, and whether to block or allow when a check fails…"
                  aria-label="Your scope and capacity summary"
                  style={{ width: '100%', minHeight: 120, lineHeight: 1.55 }}
                />

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' }}>
                  {speechSupported && (
                    <button
                      type="button"
                      className={`btn ${listeningTarget === 'scope' ? 'btn-danger' : 'btn-secondary'}`}
                      onClick={() =>
                        handleToggleVoice('scope', (spoken) =>
                          onUpdateProgress((prev) => ({
                            ...prev,
                            scopeDraft: prev.scopeDraft?.trim()
                              ? `${prev.scopeDraft.trim()} ${spoken}`
                              : spoken,
                          })),
                        )
                      }
                    >
                      {listeningTarget === 'scope' ? (
                        <>
                          <MicOff size={16} aria-hidden="true" />
                          <span>Stop Dictation</span>
                        </>
                      ) : (
                        <>
                          <Mic size={16} aria-hidden="true" />
                          <span>Speak Answer</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    className="btn btn-primary"
                    data-testid="check-scope-btn"
                    onClick={() =>
                      onUpdateProgress((prev) => ({
                        ...prev,
                        scopeChecked: true,
                      }))
                    }
                    style={{ flex: '1 1 180px' }}
                  >
                    <Check size={16} aria-hidden="true" />
                    <span>Check Scope &amp; Math</span>
                  </button>
                </div>

                {scopeChecked && (
                  <div
                    data-testid="scope-feedback-panel"
                    className="card-subtle"
                    style={{
                      padding: 16,
                      borderColor:
                        scopeFeedback.verdict === 'solid'
                          ? 'var(--sage-border)'
                          : 'var(--accent-border)',
                      backgroundColor:
                        scopeFeedback.verdict === 'solid'
                          ? 'var(--sage-soft)'
                          : 'var(--accent-soft)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>
                      {scopeFeedback.headline}
                    </div>

                    {scopeFeedback.hitConcepts.length > 0 && (
                      <div style={{ fontSize: 13.5, color: 'var(--sage)', fontWeight: 600 }}>
                        ✓ Nailed: {scopeFeedback.hitConcepts.join(' • ')}
                      </div>
                    )}

                    {scopeFeedback.missingProbes.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--accent)' }}>
                          Interviewer Would Ask Next
                        </div>
                        {scopeFeedback.missingProbes.map((mp, idx) => (
                          <div
                            key={idx}
                            style={{
                              padding: '8px 12px',
                              borderRadius: 10,
                              backgroundColor: '#FFFFFF',
                              border: '1px solid var(--border)',
                              fontSize: 13.5,
                              color: 'var(--ink)',
                            }}
                          >
                            <strong>{mp.concept}:</strong> {mp.probe}
                          </div>
                        ))}
                      </div>
                    )}

                    <div>
                      <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--ink-muted)', marginBottom: 4 }}>
                        Reference Math Check
                      </div>
                      <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, color: 'var(--ink-secondary)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {scopeFeedback.mathAnchor.map((m, idx) => (
                          <li key={idx}>
                            <RichInlineText text={m} />
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      className="btn btn-primary btn-lg btn-full"
                      data-testid="goto-whiteboard-btn"
                      onClick={() => handleSetStudioStep('whiteboard')}
                    >
                      <span>Next: Build Whiteboard</span>
                      <ArrowRight size={17} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* =============================================================== */}
          {/* STEP 2: TAP-TO-BUILD LIVE WHITEBOARD + DIAGRAM CRITIQUE         */}
          {/* =============================================================== */}
          {studioStep === 'whiteboard' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              {/* Always-Visible Live Whiteboard Canvas */}
              {liveWhiteboard.nodes.length > 0 ? (
                <ArchitectureDiagramView
                  diagram={liveWhiteboard}
                  title={`Your Live Whiteboard (${liveWhiteboard.nodes.length} components, ${liveWhiteboard.edges.length} links)`}
                  caption="Tap components below to add or remove boxes — arrows connect automatically."
                  testId="live-whiteboard-diagram"
                />
              ) : (
                <section
                  data-testid="live-whiteboard-empty"
                  className="card"
                  style={{
                    borderStyle: 'dashed',
                    borderColor: 'var(--accent-border)',
                    backgroundColor: 'var(--surface-tint)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    textAlign: 'center',
                    padding: 22,
                  }}
                >
                  <div style={{ display: 'inline-flex', justifyContent: 'center', color: 'var(--accent)' }}>
                    <Layers size={22} aria-hidden="true" />
                  </div>
                  <h2 className="font-display" style={{ fontSize: 17.5 }}>
                    Your Architecture Whiteboard
                  </h2>
                  <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                    Choose only the building blocks this system needs below — skip options that
                    don’t fit.
                  </p>
                </section>
              )}

              {/* Curated Component Selection Palette */}
              <section
                data-testid="component-palette"
                className="card"
                style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div>
                    <span
                      style={{
                        fontSize: 11.5,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.07em',
                        color: 'var(--accent)',
                      }}
                    >
                      Step 2 • High-Level Architecture (~10 min)
                    </span>
                    <h2 className="font-display" style={{ fontSize: 18, marginTop: 2 }}>
                      Choose the Components Your System Needs
                    </h2>
                  </div>
                  <span className="badge badge-neutral font-mono">
                    {selectedPaletteIds.length} chosen
                  </span>
                </div>

                <div
                  data-testid="whiteboard-choose-guide"
                  className="card-subtle"
                  style={{
                    padding: '10px 12px',
                    fontSize: 13,
                    lineHeight: 1.5,
                    color: 'var(--ink-secondary)',
                    borderColor: 'var(--accent-border)',
                    backgroundColor: 'var(--accent-soft)',
                  }}
                >
                  <strong style={{ color: 'var(--ink)' }}>Pick selectively — don’t choose everything.</strong>{' '}
                  Some options below should not be chosen because they add bottlenecks, delays, or
                  safety gaps. Tap <strong>Check My Choices</strong> below to discuss what fits and
                  what doesn’t.
                </div>

                {TIER_ORDER.map((tier) => {
                  const items = palette.filter((p) => p.tier === tier);
                  if (items.length === 0) return null;
                  return (
                    <div key={tier} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          letterSpacing: '0.07em',
                          color: 'var(--ink-muted)',
                        }}
                      >
                        {TIER_GROUP_LABELS[tier]}
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {items.map((comp) => {
                          const selected = selectedPaletteIds.includes(comp.id);
                          const showRight = architectureChecked && selected && comp.isReference;
                          const showWrong = architectureChecked && selected && !comp.isReference;
                          return (
                            <button
                              key={comp.id}
                              type="button"
                              data-testid={`palette-btn-${comp.id}`}
                              aria-pressed={selected}
                              onClick={() => handleTogglePaletteComponent(comp.id)}
                              style={{
                                minHeight: 44,
                                maxWidth: '100%',
                                padding: '8px 12px',
                                borderRadius: 12,
                                border: showWrong
                                  ? '1.5px solid var(--coral-border)'
                                  : showRight
                                    ? '1.5px solid var(--sage-border)'
                                    : selected
                                      ? '1.5px solid var(--accent)'
                                      : '1px solid var(--border-strong)',
                                backgroundColor: showWrong
                                  ? 'var(--coral-soft)'
                                  : showRight
                                    ? 'var(--sage-soft)'
                                    : selected
                                      ? 'var(--accent-soft)'
                                      : 'var(--surface)',
                                color: showWrong
                                  ? 'var(--coral)'
                                  : showRight
                                    ? 'var(--sage)'
                                    : selected
                                      ? 'var(--accent)'
                                      : 'var(--ink)',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: 13,
                                fontWeight: 600,
                                textAlign: 'left',
                                cursor: 'pointer',
                                lineHeight: 1.3,
                              }}
                            >
                              {showWrong ? (
                                <AlertTriangle size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
                              ) : selected ? (
                                <Check size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
                              ) : (
                                <Plus size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
                              )}
                              <span>{comp.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </section>

              {/* Explain Wiring / Custom Flows + Check My Choices */}
              <section
                className="card"
                style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <div>
                  <h2 className="font-display" style={{ fontSize: 17 }}>
                    Explain How a Request Flows &amp; Why
                  </h2>
                  <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                    Walk through what each chosen box does and why it belongs here (typing{' '}
                    <code className="font-mono">A -&gt; B -&gt; C</code> also draws custom
                    boxes &amp; arrows on your whiteboard).
                  </p>
                </div>

                <textarea
                  className="field-textarea"
                  data-testid="design-flow-textarea"
                  rows={flowExpanded ? 9 : 4}
                  value={customFlowNotes}
                  onChange={(e) =>
                    onUpdateProgress((prev) => ({
                      ...prev,
                      customFlowNotes: e.target.value,
                    }))
                  }
                  placeholder="Describe step-by-step what each component does, why it is there, and the key Python data fields passed along…"
                  aria-label="Explain your architecture request flow"
                  style={{
                    width: '100%',
                    minHeight: flowExpanded ? 240 : 116,
                    lineHeight: 1.55,
                  }}
                />

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      data-testid="toggle-expand-composer"
                      onClick={() => setFlowExpanded((p) => !p)}
                      style={{ padding: '0 12px', fontSize: 13 }}
                    >
                      {flowExpanded ? (
                        <>
                          <Minimize2 size={15} aria-hidden="true" />
                          <span>Compact</span>
                        </>
                      ) : (
                        <>
                          <Maximize2 size={15} aria-hidden="true" />
                          <span>Expand Box</span>
                        </>
                      )}
                    </button>

                    {speechSupported && (
                      <button
                        type="button"
                        className={`btn ${listeningTarget === 'flow' ? 'btn-danger' : 'btn-secondary'}`}
                        onClick={() =>
                          handleToggleVoice('flow', (spoken) =>
                            onUpdateProgress((prev) => ({
                              ...prev,
                              customFlowNotes: prev.customFlowNotes?.trim()
                                ? `${prev.customFlowNotes.trim()} ${spoken}`
                                : spoken,
                            })),
                          )
                        }
                        aria-label={listeningTarget === 'flow' ? 'Stop voice dictation' : 'Start voice dictation'}
                        style={{ padding: 0, width: 44, minWidth: 44 }}
                      >
                        {listeningTarget === 'flow' ? <MicOff size={17} /> : <Mic size={17} />}
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary"
                    data-testid="check-architecture-btn"
                    onClick={() =>
                      onUpdateProgress((prev) => ({
                        ...prev,
                        architectureChecked: true,
                      }))
                    }
                    style={{ flex: '1 1 180px' }}
                  >
                    <Check size={16} aria-hidden="true" />
                    <span>Check My Choices</span>
                  </button>
                </div>

                {/* Live Interviewer Discussion of Right & Wrong Selections */}
                {architectureChecked && (
                  <div
                    data-testid="architecture-critique-panel"
                    className="card-subtle"
                    style={{
                      padding: 16,
                      borderColor:
                        architectureCritique.wrongSelections.length > 0
                          ? 'var(--coral-border)'
                          : architectureCritique.coveragePct >= 75 &&
                              architectureCritique.missingTierWarnings.length === 0
                            ? 'var(--sage-border)'
                            : 'var(--accent-border)',
                      backgroundColor:
                        architectureCritique.coveragePct >= 75 &&
                        architectureCritique.wrongSelections.length === 0 &&
                        architectureCritique.missingTierWarnings.length === 0
                          ? 'var(--sage-soft)'
                          : 'var(--surface-tint)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 14,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <strong style={{ fontSize: 15, color: 'var(--ink)' }}>
                        {architectureCritique.headline}
                      </strong>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        <span className="badge badge-sage font-mono">
                          {architectureCritique.rightSelections.length}/
                          {problem.perfectAnswer.architecture.nodes.length} right
                        </span>
                        {architectureCritique.wrongSelections.length > 0 && (
                          <span
                            className="badge font-mono"
                            style={{
                              backgroundColor: 'var(--coral-soft)',
                              color: 'var(--coral)',
                              border: '1px solid var(--coral-border)',
                            }}
                          >
                            {architectureCritique.wrongSelections.length} wrong
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Right Selections Discussion */}
                    {architectureCritique.rightSelections.length > 0 && (
                      <div
                        data-testid="critique-right-selections"
                        style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
                      >
                        <div
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            letterSpacing: '0.06em',
                            color: 'var(--sage)',
                          }}
                        >
                          Right Choices ({architectureCritique.rightSelections.length})
                        </div>
                        {architectureCritique.rightSelections.map((item) => (
                          <div
                            key={item.id}
                            style={{
                              padding: '9px 12px',
                              borderRadius: 10,
                              backgroundColor: 'var(--sage-soft)',
                              border: '1px solid var(--sage-border)',
                              fontSize: 13.5,
                              lineHeight: 1.5,
                              color: 'var(--ink)',
                              display: 'flex',
                              gap: 8,
                              alignItems: 'flex-start',
                            }}
                          >
                            <CheckCircle2
                              size={16}
                              color="var(--sage)"
                              aria-hidden="true"
                              style={{ flexShrink: 0, marginTop: 2 }}
                            />
                            <div>
                              <strong style={{ color: 'var(--sage)' }}>{item.label}:</strong>{' '}
                              {item.reason}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Wrong Selections Discussion + 1-Tap Remove */}
                    {architectureCritique.wrongSelections.length > 0 && (
                      <div
                        data-testid="critique-wrong-selections"
                        style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
                      >
                        <div
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            letterSpacing: '0.06em',
                            color: 'var(--coral)',
                          }}
                        >
                          Should Not Be Chosen ({architectureCritique.wrongSelections.length})
                        </div>
                        {architectureCritique.wrongSelections.map((w) => (
                          <div
                            key={w.id}
                            style={{
                              padding: '10px 12px',
                              borderRadius: 10,
                              backgroundColor: 'var(--coral-soft)',
                              border: '1px solid var(--coral-border)',
                              fontSize: 13.5,
                              lineHeight: 1.5,
                              color: 'var(--ink)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 8,
                            }}
                          >
                            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                              <AlertTriangle
                                size={16}
                                color="var(--coral)"
                                aria-hidden="true"
                                style={{ flexShrink: 0, marginTop: 2 }}
                              />
                              <div>
                                <strong style={{ color: 'var(--coral)' }}>
                                  {w.label} — skip this here:
                                </strong>{' '}
                                {w.reason}
                              </div>
                            </div>
                            <div>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                data-testid={`remove-wrong-${w.id}`}
                                onClick={() => handleTogglePaletteComponent(w.id)}
                                style={{
                                  minHeight: 44,
                                  fontSize: 12.5,
                                  padding: '0 12px',
                                }}
                              >
                                <X size={14} aria-hidden="true" />
                                <span>Remove from Whiteboard</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Missing Layers */}
                    {architectureCritique.missingTierWarnings.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            letterSpacing: '0.06em',
                            color: 'var(--accent)',
                          }}
                        >
                          Missing Layers to Consider
                        </div>
                        {architectureCritique.missingTierWarnings.map((msg, idx) => (
                          <div
                            key={idx}
                            style={{
                              padding: '9px 12px',
                              borderRadius: 10,
                              backgroundColor: '#FFFFFF',
                              border: '1px solid var(--border)',
                              fontSize: 13.5,
                              lineHeight: 1.5,
                            }}
                          >
                            <Lightbulb
                              size={14}
                              color="var(--accent)"
                              aria-hidden="true"
                              style={{ verticalAlign: 'middle', marginRight: 6 }}
                            />
                            {msg}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Smart Skips — Discuss why unchosen traps don't belong */}
                    {architectureCritique.skippedTraps.length > 0 && (
                      <div
                        data-testid="critique-skipped-traps"
                        style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
                      >
                        <div
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            letterSpacing: '0.06em',
                            color: 'var(--ink-muted)',
                          }}
                        >
                          Good Calls Leaving Out ({architectureCritique.skippedTraps.length})
                        </div>
                        {architectureCritique.skippedTraps.map((trap) => (
                          <div
                            key={trap.id}
                            style={{
                              padding: '8px 12px',
                              borderRadius: 10,
                              backgroundColor: '#FFFFFF',
                              border: '1px solid var(--border)',
                              fontSize: 13,
                              lineHeight: 1.5,
                              color: 'var(--ink-secondary)',
                            }}
                          >
                            <strong style={{ color: 'var(--ink)' }}>{trap.label}:</strong>{' '}
                            {trap.reason}
                          </div>
                        ))}
                      </div>
                    )}

                    {architectureCritique.coachingNudges.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--ink-muted)' }}>
                          Interviewer Questions on Your Diagram
                        </div>
                        {architectureCritique.coachingNudges.map((nudge, idx) => (
                          <div key={idx} style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                            • {nudge}
                          </div>
                        ))}
                      </div>
                    )}

                    {settings.geminiApiKey.trim() && (
                      <div>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => void handleAskGeminiDiagramCritique()}
                          disabled={isAskingDiagramGemini}
                        >
                          {isAskingDiagramGemini ? (
                            <>
                              <Loader2
                                size={15}
                                aria-hidden="true"
                                style={{ animation: 'spin 1s linear infinite' }}
                              />
                              <span>Gemini reviewing diagram…</span>
                            </>
                          ) : (
                            <>
                              <Sparkles size={15} aria-hidden="true" />
                              <span>Ask Gemini to Critique My Diagram</span>
                            </>
                          )}
                        </button>
                        {diagramGeminiNote && (
                          <div
                            style={{
                              marginTop: 10,
                              padding: 12,
                              borderRadius: 10,
                              backgroundColor: '#FFFFFF',
                              border: '1px solid var(--border)',
                              whiteSpace: 'pre-wrap',
                              fontSize: 13.5,
                              lineHeight: 1.6,
                            }}
                          >
                            {diagramGeminiNote}
                          </div>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      className="btn btn-primary btn-lg btn-full"
                      data-testid="goto-deep-dive-btn"
                      onClick={() => handleSetStudioStep('deep_dive')}
                    >
                      <span>Next: Trade-Off Deep Dives</span>
                      <ArrowRight size={17} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* =============================================================== */}
          {/* STEP 3: FAILURE MODES & CONSTRAINT PIVOTS                       */}
          {/* =============================================================== */}
          {studioStep === 'deep_dive' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <section className="card-subtle" style={{ padding: '14px 16px' }}>
                <div
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: 'var(--accent)',
                    marginBottom: 4,
                  }}
                >
                  Step 3 • Real-World Trade-Offs (~10 min)
                </div>
                <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-secondary)' }}>
                  Every design has a catch. For each scenario, pick the approach that solves
                  the core problem and explain:{' '}
                  <strong>What you choose → Why it works → What downside you accept → How you limit the risk</strong>.
                </p>
              </section>

              {staffProbes.map((probe, pIdx) => {
                const selectedOptId = probeChoices[probe.id];
                const defenseText = probeAnswers[probe.id] ?? '';
                const isChecked = Boolean(probeChecked[probe.id]);
                const feedback = evaluateProbeDefense(probe, selectedOptId, defenseText);

                return (
                  <section
                    key={probe.id}
                    className="card"
                    style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
                  >
                    <div>
                      <span className="badge badge-terracotta badge-wrap">
                        {pIdx === 1 ? (
                          <Flame size={13} aria-hidden="true" style={{ flexShrink: 0 }} />
                        ) : (
                          <ShieldAlert size={13} aria-hidden="true" style={{ flexShrink: 0 }} />
                        )}
                        <span>{probe.badge}</span>
                      </span>
                      <h2 className="font-display" style={{ fontSize: 18, marginTop: 8 }}>
                        {probe.title}
                      </h2>
                    </div>

                    <div
                      style={{
                        padding: '12px 14px',
                        borderRadius: 12,
                        backgroundColor: pIdx === 1 ? 'var(--amber-soft)' : 'var(--surface-tint)',
                        border:
                          pIdx === 1
                            ? '1px solid rgba(168, 107, 20, 0.25)'
                            : '1px solid var(--border)',
                        fontSize: 14,
                        lineHeight: 1.55,
                      }}
                    >
                      <strong>
                        {probe.badge.includes('Constraint Pivot')
                          ? 'Constraint Pivot: '
                          : 'Scenario: '}
                      </strong>
                      <RichInlineText text={probe.scenario} />
                    </div>

                    <p style={{ margin: 0, fontSize: 14.5, fontWeight: 600, color: 'var(--ink)' }}>
                      <HelpCircle
                        size={15}
                        color="var(--accent)"
                        aria-hidden="true"
                        style={{ verticalAlign: 'middle', marginRight: 6 }}
                      />
                      <RichInlineText text={probe.prompt} />
                    </p>

                    {/* 3 Strategy Option Cards */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {probe.options.map((opt, oIdx) => {
                        const chosen = selectedOptId === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            data-testid={`probe-${pIdx}-opt-${oIdx}`}
                            data-strong={opt.isStrong ? 'true' : 'false'}
                            aria-pressed={chosen}
                            onClick={() =>
                              onUpdateProgress((prev) => ({
                                ...prev,
                                probeChoices: {
                                  ...(prev.probeChoices ?? {}),
                                  [probe.id]: opt.id,
                                },
                              }))
                            }
                            style={{
                              width: '100%',
                              minHeight: 52,
                              padding: '12px 14px',
                              borderRadius: 12,
                              textAlign: 'left',
                              cursor: 'pointer',
                              border: chosen
                                ? '1.5px solid var(--accent)'
                                : '1px solid var(--border-strong)',
                              backgroundColor: chosen
                                ? 'var(--accent-soft)'
                                : 'var(--surface)',
                              fontSize: 13.5,
                              lineHeight: 1.5,
                              color: 'var(--ink)',
                              fontWeight: chosen ? 600 : 500,
                            }}
                          >
                            <RichInlineText text={opt.label} />
                          </button>
                        );
                      })}
                    </div>

                    {/* Spacious Trade-Off Defense Box */}
                    <div>
                      <label
                        htmlFor={`probe-defense-${probe.id}`}
                        style={{
                          display: 'block',
                          fontSize: 12.5,
                          fontWeight: 700,
                          color: 'var(--ink-secondary)',
                          marginBottom: 6,
                        }}
                      >
                        Defend Your Choice &amp; Downside Mitigation (2–3 lines)
                      </label>
                      <textarea
                        id={`probe-defense-${probe.id}`}
                        data-testid={`probe-defense-${pIdx}`}
                        className="field-textarea"
                        rows={4}
                        value={defenseText}
                        onChange={(e) =>
                          onUpdateProgress((prev) => ({
                            ...prev,
                            probeAnswers: {
                              ...(prev.probeAnswers ?? {}),
                              [probe.id]: e.target.value,
                            },
                          }))
                        }
                        placeholder="Given constraint X, I choose Y because… The downside is Z, which we mitigate via…"
                        style={{ width: '100%', minHeight: 112, lineHeight: 1.55 }}
                      />
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                      {speechSupported && (
                        <button
                          type="button"
                          className={`btn ${listeningTarget === probe.id ? 'btn-danger' : 'btn-secondary'}`}
                          onClick={() =>
                            handleToggleVoice(probe.id, (spoken) =>
                              onUpdateProgress((prev) => ({
                                ...prev,
                                probeAnswers: {
                                  ...(prev.probeAnswers ?? {}),
                                  [probe.id]: prev.probeAnswers?.[probe.id]?.trim()
                                    ? `${prev.probeAnswers[probe.id].trim()} ${spoken}`
                                    : spoken,
                                },
                              })),
                            )
                          }
                        >
                          {listeningTarget === probe.id ? (
                            <>
                              <MicOff size={15} aria-hidden="true" />
                              <span>Stop</span>
                            </>
                          ) : (
                            <>
                              <Mic size={15} aria-hidden="true" />
                              <span>Speak Defense</span>
                            </>
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        className="btn btn-primary"
                        data-testid={`check-probe-${pIdx}`}
                        onClick={() =>
                          onUpdateProgress((prev) => ({
                            ...prev,
                            probeChecked: {
                              ...(prev.probeChecked ?? {}),
                              [probe.id]: true,
                            },
                          }))
                        }
                        style={{ flex: '1 1 180px' }}
                      >
                        <Check size={16} aria-hidden="true" />
                        <span>Check Defense</span>
                      </button>
                    </div>

                    {isChecked && (
                      <div
                        data-testid={`probe-feedback-${pIdx}`}
                        className="card-subtle"
                        style={{
                          padding: 15,
                          borderColor:
                            feedback.verdict === 'strong'
                              ? 'var(--sage-border)'
                              : 'var(--accent-border)',
                          backgroundColor:
                            feedback.verdict === 'strong'
                              ? 'var(--sage-soft)'
                              : 'var(--accent-soft)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 10,
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--ink)' }}>
                          {feedback.headline}
                        </div>
                        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                          {feedback.choiceFeedback}
                        </p>
                        {feedback.defenseHighlights.map((h, hIdx) => (
                          <div key={hIdx} style={{ fontSize: 13.5, color: 'var(--sage)', fontWeight: 600 }}>
                            ✓ {h}
                          </div>
                        ))}
                        <div
                          style={{
                            padding: '10px 12px',
                            borderRadius: 10,
                            backgroundColor: '#FFFFFF',
                            border: '1px solid var(--border)',
                            fontSize: 13.5,
                            lineHeight: 1.55,
                          }}
                        >
                          <strong style={{ color: 'var(--accent)' }}>Why This Works Best: </strong>
                          <RichInlineText text={feedback.staffTakeaway} />
                        </div>
                      </div>
                    )}
                  </section>
                );
              })}

              {/* Finish & Compare Step-by-Step Reference Architecture */}
              <section
                className="card"
                style={{
                  borderColor: 'var(--accent-border)',
                  backgroundColor: 'var(--accent-soft)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div>
                  <h2 className="font-display" style={{ fontSize: 18 }}>
                    Ready for the Step-by-Step Debrief?
                  </h2>
                  <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--ink-secondary)' }}>
                    Walk through the reference design layer by layer, review your right and wrong
                    whiteboard choices, and inspect the Python data shapes.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-lg btn-full"
                  data-testid="finish-design-studio-btn"
                  onClick={handleFinishSprint}
                >
                  <span>Finish &amp; See Solution</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </button>
              </section>
            </div>
          )}
        </main>
      </div>
    );
  }

  // =========================================================================
  // PHASE 3: STEP-BY-STEP REFERENCE WALKTHROUGH + DIFF + PYTHON APIs + DRILLS
  // =========================================================================
  const fullTranscript = buildStudioTranscript(problem, progress);
  const autoRubric = evaluateRubricFromTranscript(problem, fullTranscript);
  const checkedSet = new Set(progress.checkedRubricIds);
  const hitCount = problem.rubric.filter((item) => checkedSet.has(item.id)).length;

  const toggleRubricItem = (id: string): void => {
    onUpdateProgress((prev) => {
      const exists = prev.checkedRubricIds.includes(id);
      const nextIds = exists
        ? prev.checkedRubricIds.filter((item) => item !== id)
        : [...prev.checkedRubricIds, id];
      return { ...prev, checkedRubricIds: nextIds };
    });
  };

  return (
    <div>
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>

      <header className="sticky-topbar">
        <div className="sticky-topbar-inner" style={{ maxWidth: 960, gap: 8 }}>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onBack}
            style={{ padding: '0 10px' }}
          >
            <ArrowLeft size={17} aria-hidden="true" />
            <span>Dashboard</span>
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <span className="badge badge-sage">
              {hitCount}/{problem.rubric.length} Hit
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                onUpdateProgress((prev) => ({ ...prev, phase: 'sprint' }))
              }
              style={{ fontSize: 13, padding: '0 12px' }}
            >
              Edit Studio
            </button>
          </div>
        </div>
      </header>

      <main className="app-shell" style={{ maxWidth: 960 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                <span className="badge badge-terracotta">
                  Day {problem.day} • Design Debrief
                </span>
                <span className="badge badge-neutral badge-wrap">{problem.bookAnchor}</span>
              </div>
              <h1 className="font-display" style={{ fontSize: 'clamp(21px, 4.5vw, 27px)' }}>
                {problem.title}
              </h1>
            </div>
            <div
              data-testid="design-solution-question-reminder"
              className="card-subtle"
              style={{
                padding: '12px 14px',
                fontSize: 14,
                lineHeight: 1.6,
                color: 'var(--ink-secondary)',
                whiteSpace: 'pre-wrap',
              }}
            >
              <RichInlineText text={problem.prompt} />
            </div>
          </div>

          {/* 1. Step-by-Step Reference Architecture Walkthrough */}
          <ProgressiveArchitectureView
            steps={progressiveSteps}
            problemTitle={problem.title}
          />

          {/* 2. Your Whiteboard vs. Reference Component Diff */}
          {liveWhiteboard.nodes.length > 0 && (
            <section
              data-testid="whiteboard-diff-card"
              className="card"
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <h2 className="font-display" style={{ fontSize: 18 }}>
                  Your Whiteboard vs. Reference
                </h2>
                <span className="badge badge-sage font-mono">
                  {whiteboardDiff.coveragePct}% Core Match
                </span>
              </div>

              <ArchitectureDiagramView
                diagram={liveWhiteboard}
                title="Your Built Whiteboard"
                testId="candidate-final-whiteboard"
              />

              {whiteboardDiff.nailed.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--sage)' }}>
                    Right Choices You Picked ({whiteboardDiff.nailed.length})
                  </div>
                  {whiteboardDiff.nailed.map((n) => (
                    <div
                      key={n.id}
                      style={{
                        padding: '9px 12px',
                        borderRadius: 10,
                        backgroundColor: 'var(--sage-soft)',
                        border: '1px solid var(--sage-border)',
                        fontSize: 13.5,
                        lineHeight: 1.5,
                      }}
                    >
                      <strong style={{ color: 'var(--sage)' }}>✓ {n.label}:</strong>{' '}
                      {buildWhyComponentFits(n)}
                    </div>
                  ))}
                </div>
              )}

              {whiteboardDiff.extra.length > 0 && (
                <div
                  data-testid="diff-wrong-selections"
                  style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
                >
                  <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--coral)' }}>
                    Choices That Don’t Belong Here ({whiteboardDiff.extra.length})
                  </div>
                  {whiteboardDiff.extra.map((n) => {
                    const paletteItem = paletteById.get(n.id);
                    const reason =
                      paletteItem?.tradeoffWarning ??
                      'Not needed for the core design — leaving out extra moving parts keeps the system simpler and easier to run reliably.';
                    return (
                      <div
                        key={n.id}
                        style={{
                          padding: '9px 12px',
                          borderRadius: 10,
                          backgroundColor: 'var(--coral-soft)',
                          border: '1px solid var(--coral-border)',
                          fontSize: 13.5,
                          lineHeight: 1.5,
                        }}
                      >
                        <strong style={{ color: 'var(--coral)' }}>{n.label}:</strong>{' '}
                        {reason}
                      </div>
                    );
                  })}
                </div>
              )}

              {whiteboardDiff.missed.length > 0 && (
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--accent)', marginBottom: 6 }}>
                    Components to Add Next Time ({whiteboardDiff.missed.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {whiteboardDiff.missed.map((n) => (
                      <div
                        key={n.id}
                        className="card-subtle"
                        style={{ padding: '9px 12px', fontSize: 13.5, lineHeight: 1.5 }}
                      >
                        <strong>{n.label}</strong>
                        {n.sub ? ` — ${n.sub}` : ''} ({TIER_GROUP_LABELS[n.tier]})
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* 3. Staff+ Rubric Scorecard */}
          <section
            className="card"
            data-testid="design-rubric"
            style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div>
                <h2 className="font-display" style={{ fontSize: 18 }}>
                  Staff+ Rubric Scorecard
                </h2>
                <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--ink-muted)' }}>
                  Auto-scored from your Studio answers ({autoRubric.score}/{autoRubric.total} detected) — tap any row to self-adjust.
                </p>
              </div>
              <span className="badge badge-sage font-mono" style={{ fontSize: 13 }}>
                {hitCount} / {problem.rubric.length} Criteria Hit
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {problem.rubric.map((item) => {
                const isHit = checkedSet.has(item.id);
                return (
                  <label
                    key={item.id}
                    style={{
                      minHeight: 48,
                      padding: '10px 14px',
                      borderRadius: 12,
                      border: isHit
                        ? '1px solid var(--sage-border)'
                        : '1px solid var(--border)',
                      backgroundColor: isHit ? 'var(--sage-soft)' : 'var(--surface-tint)',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 12,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isHit}
                      onChange={() => toggleRubricItem(item.id)}
                      style={{ width: 18, height: 18, marginTop: 3, accentColor: 'var(--sage)' }}
                    />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--ink)' }}>
                        {item.label}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 2 }}>
                        {item.weightNote}
                        {!isHit && (
                          <span style={{ color: 'var(--accent)', fontWeight: 600 }}>
                            {' '}• Missed Staff+ signal
                          </span>
                        )}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </section>

          {/* 4. 4-Step Reference Guide & Python Data Shapes */}
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <h2 className="font-display" style={{ fontSize: 19 }}>
              4-Step Reference Guide &amp; Python Data Shapes
            </h2>

            <div>
              <h3 style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--accent)', marginBottom: 8 }}>
                Step 1 • Goals, Scale &amp; Safety Rules
              </h3>
              <ul style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14.5 }}>
                {problem.perfectAnswer.step1ScopeAndMath.map((line, i) => (
                  <li key={i}>
                    <RichInlineText text={line} />
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--accent)', marginBottom: 8 }}>
                Step 2 • How the System Works End-to-End &amp; Python Shapes
              </h3>
              <p style={{ margin: '0 0 12px', fontSize: 14.5, lineHeight: 1.65 }}>
                <RichInlineText text={problem.perfectAnswer.step2HighLevelSummary} />
              </p>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void handleCopySchema()}
                  style={{ minHeight: 44, fontSize: 13 }}
                >
                  {copiedSchema ? (
                    <>
                      <Check size={15} color="var(--sage)" aria-hidden="true" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy size={15} aria-hidden="true" />
                      <span>Copy Python Schema</span>
                    </>
                  )}
                </button>
              </div>

              <PythonEditor
                value={problem.perfectAnswer.pythonApiAndSchema}
                readOnly
                lineWrap
                showQuickKeys={false}
                minHeight={180}
                ariaLabel="Reference Python API and data schema"
              />
            </div>

            <div>
              <h3 style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--accent)', marginBottom: 8 }}>
                Step 3 • Key Design Choices &amp; Why They Matter
              </h3>
              <ul style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14.5 }}>
                {problem.perfectAnswer.step3DeepDiveTradeoffs.map((line, i) => (
                  <li key={i}>
                    <RichInlineText text={line} />
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--accent)', marginBottom: 8 }}>
                Step 4 • Rollout, Monitoring &amp; Safety Nets
              </h3>
              <ul style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14.5 }}>
                {problem.perfectAnswer.step4WrapUpMindMap.map((line, i) => (
                  <li key={i}>
                    <RichInlineText text={line} />
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* 5. AI Design Critique Box (Google Gemini BYOK + Zero-Key Copy Prompt) */}
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={17} color="var(--accent)" aria-hidden="true" />
              <h2 className="font-display" style={{ fontSize: 17.5 }}>
                Staff+ Design Critique
              </h2>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {settings.geminiApiKey.trim() && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void handleAskGeminiDesignCritique()}
                  disabled={isAskingGemini}
                >
                  {isAskingGemini ? (
                    <>
                      <Loader2
                        size={16}
                        aria-hidden="true"
                        style={{ animation: 'spin 1s linear infinite' }}
                      />
                      <span>Asking Gemini…</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={16} aria-hidden="true" />
                      <span>Ask Gemini Design Critique</span>
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void handleCopyDesignCritiquePrompt()}
              >
                {copiedCritique ? (
                  <>
                    <Check size={16} color="var(--sage)" aria-hidden="true" />
                    <span>Prompt Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy size={16} aria-hidden="true" />
                    <span>Copy Critique Prompt</span>
                  </>
                )}
              </button>
            </div>

            {geminiError && (
              <div
                role="alert"
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  backgroundColor: 'var(--coral-soft)',
                  color: 'var(--coral)',
                  fontSize: 13,
                }}
              >
                {geminiError}
              </div>
            )}

            {progress.aiCritique && (
              <div
                className="card-subtle"
                style={{ whiteSpace: 'pre-wrap', fontSize: 14, lineHeight: 1.65 }}
              >
                {progress.aiCritique}
              </div>
            )}
          </section>

          {/* 6. Reinforce This Pattern: 2 Similar Design Drills */}
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  color: 'var(--accent)',
                }}
              >
                Pattern Transfer
              </span>
              <h2 className="font-display" style={{ fontSize: 19, marginTop: 2 }}>
                Reinforce This Pattern: {problem.similarDrills.length} Similar Design Drills
              </h2>
            </div>

            {problem.similarDrills.map((drill, idx) => {
              const state = getDrillState(drill);
              return (
                <div
                  key={drill.id}
                  className="card-subtle"
                  style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 18 }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      <span className="badge badge-terracotta">Drill {idx + 1}</span>
                      <span className="badge badge-neutral badge-wrap">
                        <span>
                          <strong>Twist:</strong> <RichInlineText text={drill.twist} />
                        </span>
                      </span>
                    </div>
                    {state.completed && (
                      <span className="badge badge-sage">
                        <CheckCircle2 size={13} aria-hidden="true" />
                        <span>Mastered</span>
                      </span>
                    )}
                  </div>

                  <h3 className="font-display" style={{ fontSize: 17 }}>
                    {drill.title}
                  </h3>
                  <p style={{ margin: 0, fontSize: 14.5 }}>
                    <RichInlineText text={drill.prompt} />
                  </p>

                  <div
                    style={{
                      padding: '10px 14px',
                      borderRadius: 10,
                      backgroundColor: '#f6f2ea',
                      border: '1px solid #e6dfd2',
                      fontSize: 13.5,
                    }}
                  >
                    <strong>Interviewer Follow-Up:</strong>{' '}
                    <RichInlineText text={drill.interviewerPrompt} />
                  </div>

                  <div>
                    <label
                      htmlFor={`drill-notes-${drill.id}`}
                      style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--ink-secondary)', marginBottom: 6 }}
                    >
                      Your Scratchpad Notes (Scale, Key Parts, Trade-Offs)
                    </label>
                    <textarea
                      id={`drill-notes-${drill.id}`}
                      className="field-textarea"
                      rows={5}
                      value={state.notes}
                      onChange={(e) =>
                        onUpdateDrillProgress(drill.id, (prev) => ({
                          ...prev,
                          notes: e.target.value,
                        }))
                      }
                      placeholder="Jot down what each part should do, key sizing numbers, and what happens if something breaks…"
                      style={{ minHeight: 132, lineHeight: 1.55 }}
                    />
                  </div>

                  {drill.rubricChecks.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                        Self-Check Checklist
                      </div>
                      {drill.rubricChecks.map((check, cIdx) => {
                        const key = `${drill.id}-${cIdx}`;
                        return (
                          <label
                            key={key}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 10,
                              minHeight: 44,
                              fontSize: 13.5,
                              cursor: 'pointer',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(drillChecks[key])}
                              onChange={() =>
                                setDrillChecks((prev) => ({
                                  ...prev,
                                  [key]: !prev[key],
                                }))
                              }
                              style={{ width: 17, height: 17, accentColor: 'var(--sage)' }}
                            />
                            <span>{check}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}

                  <div>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() =>
                        onUpdateDrillProgress(drill.id, (prev) => ({
                          ...prev,
                          revealed: !prev.revealed,
                          completed: prev.completed || !prev.revealed,
                        }))
                      }
                    >
                      {state.revealed ? 'Hide Drill Answer' : 'Reveal Drill Answer'}
                    </button>
                  </div>

                  {state.revealed && (
                    <div
                      className="card"
                      style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 16 }}
                    >
                      <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--sage)' }}>
                        Drill Reference Answer
                      </div>
                      <p style={{ margin: 0, fontSize: 14 }}>
                        <RichInlineText text={drill.perfectAnswer.summary} />
                      </p>
                      <div>
                        <strong style={{ fontSize: 13 }}>Scale &amp; Sizing Numbers:</strong>
                        <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 13.5 }}>
                          {drill.perfectAnswer.qpsMath.map((m, mIdx) => (
                            <li key={mIdx}>
                              <RichInlineText text={m} />
                            </li>
                          ))}
                        </ul>
                      </div>
                      <pre className="code-pre" style={{ fontSize: 12.5 }}>
                        {drill.perfectAnswer.pythonSchema}
                      </pre>
                      <div>
                        <strong style={{ fontSize: 13 }}>Key Trade-Offs:</strong>
                        <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 13.5 }}>
                          {drill.perfectAnswer.keyTradeoffs.map((t, tIdx) => (
                            <li key={tIdx}>
                              <RichInlineText text={t} />
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        </div>
      </main>
    </div>
  );
};

export default DesignSession;
