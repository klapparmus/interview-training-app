import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Copy,
  FileText,
  Lightbulb,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { CodingDrill, CodingProblem } from '../types/curriculum';
import type {
  AppSettings,
  CodingProgress,
  DrillCodingProgress,
} from '../types/state';
import {
  getPythonRunner,
  type PythonEngineStatus,
} from '../engine/pythonRunner';
import {
  askGeminiCodeCritique,
  buildCopyableCodeCritiquePrompt,
  redactApiKey,
} from '../engine/geminiClient';
import {
  buildCorrectionReport,
  type CorrectionItem,
  type CorrectionReport,
} from '../engine/correctionExplainer';
import {
  askCodingClarification,
  buildCodingQuickQuestions,
} from '../engine/clarificationResponder';
import {
  pauseTimer,
  resumeTimer,
  startTimer,
} from '../storage/progressStore';
import { useWallClockTimer } from '../hooks/useWallClockTimer';
import { useVisualViewportHeight } from '../hooks/useVisualViewportHeight';
import { ClarifyQuestionBox } from './ClarifyQuestionBox';
import { PythonEditor } from './PythonEditor';
import { DataStructureTraceView } from './DataStructureTraceView';
import { RichInlineText } from './RichInlineText';

export interface CodingSessionProps {
  problem: CodingProblem;
  progress: CodingProgress;
  drillProgressMap: Record<string, DrillCodingProgress>;
  settings: AppSettings;
  onUpdateProgress: (updater: (prev: CodingProgress) => CodingProgress) => void;
  onUpdateDrillProgress: (
    drillId: string,
    updater: (prev: DrillCodingProgress) => DrillCodingProgress,
  ) => void;
  onBack: () => void;
}

type MobileTab = 'prompt' | 'code';

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy fallback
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

const CATEGORY_META: Record<
  CorrectionItem['category'],
  { label: string; badgeClass: string }
> = {
  structure: { label: 'Python Structure', badgeClass: 'badge-terracotta' },
  logic: { label: 'Logic Fix', badgeClass: 'badge-terracotta' },
  edge_case: { label: 'Edge Case', badgeClass: 'badge-neutral' },
  performance: { label: 'Complexity', badgeClass: 'badge-neutral' },
  polish: { label: 'Staff+ Polish', badgeClass: 'badge-sage' },
};

const CorrectionsPanel: React.FC<{
  report: CorrectionReport;
  testId?: string;
  onEditCode?: () => void;
  editLabel?: string;
  extraActions?: React.ReactNode;
  children?: React.ReactNode;
}> = ({
  report,
  testId = 'corrections-panel',
  onEditCode,
  editLabel = 'Edit & Re-Check Code',
  extraActions,
  children,
}) => {
  const isSolid = report.verdict === 'solid';
  const isIncomplete = report.verdict === 'incomplete';

  const borderColor = isSolid
    ? 'var(--sage-border)'
    : isIncomplete
      ? 'var(--border-strong)'
      : 'var(--accent-border)';

  const headerBg = isSolid
    ? 'var(--sage-soft)'
    : isIncomplete
      ? 'var(--surface-tint)'
      : 'var(--accent-soft)';

  return (
    <section
      data-testid={testId}
      className="card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        borderColor,
      }}
    >
      {/* Calm Verdict Header */}
      <div
        style={{
          padding: '14px 16px',
          borderRadius: 12,
          backgroundColor: headerBg,
          border: `1px solid ${borderColor}`,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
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
          <span
            className={`badge ${
              isSolid
                ? 'badge-sage'
                : isIncomplete
                  ? 'badge-neutral'
                  : 'badge-terracotta'
            }`}
          >
            {isSolid ? (
              <CheckCircle2 size={13} aria-hidden="true" />
            ) : (
              <Lightbulb size={13} aria-hidden="true" />
            )}
            <span>
              {isSolid
                ? 'All Checks Passed'
                : isIncomplete
                  ? 'Step-by-Step Guide'
                  : 'Corrections & Explanations'}
            </span>
          </span>

          {report.totalCount > 0 && (
            <span className="badge badge-neutral font-mono">
              {report.passedCount}/{report.totalCount} checks
            </span>
          )}
        </div>

        <h2
          className="font-display"
          style={{ fontSize: 18, lineHeight: 1.35, marginTop: 2 }}
        >
          {report.headline}
        </h2>
        <p
          style={{
            margin: 0,
            fontSize: 14,
            lineHeight: 1.6,
            color: 'var(--ink-secondary)',
          }}
        >
          {report.summary}
        </p>
      </div>

      {/* Plain-English Numbered Corrections */}
      {report.corrections.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {report.corrections.map((item, idx) => {
            const meta = CATEGORY_META[item.category];
            return (
              <div
                key={item.id}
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
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--ink)' }}>
                    {idx + 1}. {item.title}
                  </div>
                  <span className={`badge ${meta.badgeClass}`}>{meta.label}</span>
                </div>

                <p
                  style={{
                    margin: 0,
                    fontSize: 14,
                    lineHeight: 1.6,
                    color: 'var(--ink-secondary)',
                  }}
                >
                  <RichInlineText text={item.explanation} />
                </p>

                {(item.yourSnippet || item.suggestedFix) && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      marginTop: 2,
                    }}
                  >
                    {item.yourSnippet && (
                      <div
                        style={{
                          padding: '8px 12px',
                          borderRadius: 10,
                          backgroundColor: '#FFFFFF',
                          border: '1px solid var(--border-strong)',
                          fontFamily: 'var(--font-mono)',
                          fontSize: 12.5,
                          color: 'var(--ink-secondary)',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                        }}
                      >
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            color: 'var(--ink-muted)',
                            display: 'block',
                            marginBottom: 2,
                          }}
                        >
                          What you wrote
                        </span>
                        {item.yourSnippet}
                      </div>
                    )}
                    {item.suggestedFix && (
                      <div
                        style={{
                          padding: '8px 12px',
                          borderRadius: 10,
                          backgroundColor: 'var(--sage-soft)',
                          border: '1px solid var(--sage-border)',
                          fontFamily: 'var(--font-mono)',
                          fontSize: 12.5,
                          color: 'var(--ink)',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                        }}
                      >
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            color: 'var(--sage)',
                            display: 'block',
                            marginBottom: 2,
                          }}
                        >
                          Suggested correction
                        </span>
                        {item.suggestedFix}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* What Worked Well */}
      {report.strengths.length > 0 && (
        <div
          style={{
            padding: '12px 14px',
            borderRadius: 12,
            backgroundColor: 'var(--sage-soft)',
            border: '1px solid var(--sage-border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <div
            style={{
              fontSize: 11.5,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
              color: 'var(--sage)',
            }}
          >
            What Worked Well
          </div>
          {report.strengths.map((strength, idx) => (
            <div
              key={idx}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 7,
                fontSize: 13.5,
                color: 'var(--ink)',
              }}
            >
              <Check
                size={15}
                color="var(--sage)"
                aria-hidden="true"
                style={{ marginTop: 3, flexShrink: 0 }}
              />
              <span>{strength}</span>
            </div>
          ))}
        </div>
      )}

      {/* Action Row */}
      {(onEditCode || extraActions) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          {onEditCode && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onEditCode}
            >
              <Code2 size={15} aria-hidden="true" />
              <span>{editLabel}</span>
            </button>
          )}
          {extraActions}
        </div>
      )}

      {children}
    </section>
  );
};

export const CodingSession: React.FC<CodingSessionProps> = ({
  problem,
  progress,
  drillProgressMap,
  settings,
  onUpdateProgress,
  onUpdateDrillProgress,
  onBack,
}) => {
  const [mobileTab, setMobileTab] = useState<MobileTab>('code');
  const [hintsOpen, setHintsOpen] = useState(false);
  const [revealedHintCount, setRevealedHintCount] = useState(1);
  const [engineStatus, setEngineStatus] = useState<PythonEngineStatus>(() =>
    getPythonRunner().getStatus(),
  );
  const [isCheckingCode, setIsCheckingCode] = useState(false);
  const [confirmResetStarter, setConfirmResetStarter] = useState(false);

  // Solution phase states
  const [activeTraceLine, setActiveTraceLine] = useState<number | null>(
    problem.perfectSolution.traceSteps[0]?.highlightLine ?? null,
  );
  const [copiedSolution, setCopiedSolution] = useState(false);
  const [copiedCritiquePrompt, setCopiedCritiquePrompt] = useState(false);
  const [isAskingGemini, setIsAskingGemini] = useState(false);
  const [geminiError, setGeminiError] = useState<string | null>(null);

  // Guided Follow-Up Drills phase states
  const [activeDrillIndex, setActiveDrillIndex] = useState(0);
  const [drillMobileTab, setDrillMobileTab] = useState<MobileTab>('prompt');
  const [editingDrillId, setEditingDrillId] = useState<string | null>(null);
  const [checkingDrillId, setCheckingDrillId] = useState<string | null>(null);
  const [confirmResetDrill, setConfirmResetDrill] = useState(false);
  const [copiedDrillSolutionId, setCopiedDrillSolutionId] = useState<string | null>(
    null,
  );

  // Guard so timer expiry checks once cleanly
  const isCheckingRef = useRef(false);

  const getDrillState = useCallback(
    (drill: CodingDrill): DrillCodingProgress =>
      drillProgressMap[drill.id] ?? {
        code: drill.starterCode,
        revealed: false,
        completed: false,
        checked: false,
      },
    [drillProgressMap],
  );

  const activeDrill: CodingDrill | null =
    problem.similarDrills[activeDrillIndex] ?? problem.similarDrills[0] ?? null;

  const isFollowUpWriteMode =
    progress.phase === 'followups' &&
    activeDrill !== null &&
    (!getDrillState(activeDrill).checked || editingDrillId === activeDrill.id);

  // Lock viewport height dynamically to fit Android/iOS screens & soft keyboards
  useVisualViewportHeight(progress.phase === 'sprint' || isFollowUpWriteMode);

  // Subscribe to Python runner engine status
  useEffect(() => {
    const runner = getPythonRunner();
    return runner.subscribeStatus(setEngineStatus);
  }, []);

  // Warm up Pyodide non-blockingly once entering sprint, solution, or followups
  useEffect(() => {
    if (progress.phase !== 'question') {
      void getPythonRunner().warmup();
    }
  }, [progress.phase]);

  // Reset UI states cleanly when switching to a different day/problem
  useEffect(() => {
    setMobileTab('code');
    setHintsOpen(false);
    setRevealedHintCount(1);
    setConfirmResetStarter(false);
    setActiveTraceLine(
      problem.perfectSolution.traceSteps[0]?.highlightLine ?? null,
    );
    setActiveDrillIndex(0);
    setDrillMobileTab('prompt');
    setEditingDrillId(null);
    setConfirmResetDrill(false);
    setGeminiError(null);
  }, [problem.id, problem.perfectSolution.traceSteps]);

  const handleCheckSprint = useCallback(async (): Promise<void> => {
    if (isCheckingRef.current) return;
    isCheckingRef.current = true;
    setIsCheckingCode(true);
    const now = Date.now();
    try {
      let report = undefined;
      try {
        report = await getPythonRunner().runTests(
          progress.code,
          problem.tests,
          5000,
        );
      } catch {
        // Offline or worker unavailable — fall back gracefully to comparison mode
        report = undefined;
      }

      onUpdateProgress((prev) => ({
        ...prev,
        lastRun: report,
        phase: 'solution',
        timer: pauseTimer(prev.timer, now),
        completedAtMs: prev.completedAtMs ?? now,
      }));
      window.scrollTo?.({ top: 0 });
    } finally {
      isCheckingRef.current = false;
      setIsCheckingCode(false);
    }
  }, [onUpdateProgress, problem.tests, progress.code]);

  const handleTimerExpire = useCallback(() => {
    void handleCheckSprint();
  }, [handleCheckSprint]);

  const timerSnapshot = useWallClockTimer(
    progress.timer,
    progress.phase === 'sprint',
    handleTimerExpire,
  );

  const handleStartSprint = (): void => {
    const now = Date.now();
    onUpdateProgress((prev) => ({
      ...prev,
      phase: 'sprint',
      code: prev.code || problem.starterCode,
      timer: startTimer(prev.timer, now),
    }));
    setMobileTab('code');
    void getPythonRunner().warmup();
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

  const codingQuickQuestions = useMemo(
    () => buildCodingQuickQuestions(problem),
    [problem],
  );
  const codingClarifications = progress.clarifications ?? [];

  const handleAskClarification = useCallback(
    async (question: string): Promise<void> => {
      const res = await askCodingClarification(problem, question, settings);
      const now = Date.now();
      onUpdateProgress((prev) => ({
        ...prev,
        clarifications: [
          ...(prev.clarifications ?? []),
          {
            id: `cq-${now}-${Math.random().toString(36).slice(2, 6)}`,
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

  const handleAskGeminiCritique = async (): Promise<void> => {
    if (!settings.geminiApiKey.trim() || isAskingGemini) return;
    setIsAskingGemini(true);
    setGeminiError(null);
    try {
      const result = await askGeminiCodeCritique(
        settings.geminiApiKey,
        settings.geminiModel,
        problem.title,
        problem.prompt,
        progress.code,
        progress.lastRun,
      );
      onUpdateProgress((prev) => ({
        ...prev,
        aiCritique: result.text,
      }));
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Unable to reach Gemini API.';
      setGeminiError(redactApiKey(raw, settings.geminiApiKey));
    } finally {
      setIsAskingGemini(false);
    }
  };

  const handleCopyCritiquePrompt = async (): Promise<void> => {
    const text = buildCopyableCodeCritiquePrompt(
      problem.title,
      problem.prompt,
      progress.code,
      progress.lastRun,
    );
    const ok = await copyText(text);
    if (ok) {
      setCopiedCritiquePrompt(true);
      window.setTimeout(() => setCopiedCritiquePrompt(false), 2000);
    }
  };

  const handleCopyPerfectPython = async (): Promise<void> => {
    const ok = await copyText(problem.perfectSolution.pythonCode);
    if (ok) {
      setCopiedSolution(true);
      window.setTimeout(() => setCopiedSolution(false), 2000);
    }
  };

  const handleStartFollowUps = (): void => {
    const firstPendingIdx = problem.similarDrills.findIndex(
      (d) => !getDrillState(d).checked,
    );
    setActiveDrillIndex(firstPendingIdx >= 0 ? firstPendingIdx : 0);
    setEditingDrillId(null);
    setDrillMobileTab('prompt');
    setConfirmResetDrill(false);
    onUpdateProgress((prev) => ({
      ...prev,
      phase: 'followups',
    }));
    window.scrollTo?.({ top: 0 });
  };

  const handleCheckDrill = async (drill: CodingDrill): Promise<void> => {
    if (checkingDrillId) return;
    setCheckingDrillId(drill.id);
    const currentDrill = getDrillState(drill);
    try {
      let report = undefined;
      try {
        report = await getPythonRunner().runTests(
          currentDrill.code,
          drill.tests,
          5000,
        );
      } catch {
        report = undefined;
      }

      const passedAll = Boolean(
        report &&
          report.status === 'ok' &&
          report.totalCount > 0 &&
          report.passedCount === report.totalCount,
      );

      onUpdateDrillProgress(drill.id, (prev) => ({
        ...prev,
        lastRun: report,
        checked: true,
        revealed: true,
        completed: prev.completed || passedAll,
      }));
      setEditingDrillId(null);
      window.scrollTo?.({ top: 0 });
    } finally {
      setCheckingDrillId(null);
    }
  };

  const mainCorrectionReport = useMemo(
    () =>
      buildCorrectionReport({
        problemTitle: problem.title,
        starterCode: problem.starterCode,
        perfectCode: problem.perfectSolution.pythonCode,
        pitfalls: problem.perfectSolution.pitfalls,
        insight: problem.perfectSolution.insight,
        userCode: progress.code,
        runReport: progress.lastRun,
      }),
    [problem, progress.code, progress.lastRun],
  );

  const completedDrillsCount = useMemo(
    () =>
      problem.similarDrills.filter((d) => {
        const st = getDrillState(d);
        return Boolean(st.checked || st.completed);
      }).length,
    [problem.similarDrills, getDrillState],
  );

  const engineHintLabel =
    engineStatus.phase === 'ready'
      ? 'Python 3 ready'
      : engineStatus.phase === 'error'
        ? 'Offline compare'
        : 'Warming Python…';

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
            <span className="badge badge-terracotta">Day {problem.day} • Coding</span>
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
                <span className="badge badge-neutral badge-wrap">DS: {problem.dsLabel}</span>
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

            {problem.constraints.length > 0 && (
              <div>
                <h2
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: 'var(--ink-muted)',
                    marginBottom: 8,
                  }}
                >
                  Constraints
                </h2>
                <ul
                  style={{
                    margin: 0,
                    paddingLeft: 20,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    color: 'var(--ink-secondary)',
                    fontSize: 14.5,
                  }}
                >
                  {problem.constraints.map((c, idx) => (
                    <li key={idx}>
                      <RichInlineText text={c} />
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div>
              <h2
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  color: 'var(--ink-muted)',
                  marginBottom: 8,
                }}
              >
                Python I/O Examples
              </h2>
              <pre className="example-pre">{problem.examples}</pre>
            </div>

            <ClarifyQuestionBox
              title="Ask a Clarifying Question"
              subtitle="Ask about edge cases, limits, or expected inputs before starting your timer."
              placeholder="Ask about edge cases, input size, or return values…"
              quickQuestions={codingQuickQuestions}
              history={codingClarifications}
              onAsk={handleAskClarification}
              testIdPrefix="coding-question"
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
                data-testid="start-coding-sprint"
                onClick={handleStartSprint}
                style={{ minHeight: 52, fontSize: 15.5 }}
              >
                <Play size={18} aria-hidden="true" />
                <span>Start 30-Min Coding Sprint</span>
              </button>
              <p
                style={{
                  margin: 0,
                  textAlign: 'center',
                  fontSize: 13,
                  color: 'var(--ink-muted)',
                }}
              >
                Write freely without syntax nagging, then tap <strong>Check</strong>{' '}
                to review corrections, the Perfect Solution, and follow-up drills.
              </p>
            </div>
          </article>
        </main>
      </div>
    );
  }

  // =========================================================================
  // PHASE 2: 30-MIN FOCUS MODE (Viewport-Fit Mobile Coding Pad + Check CTA)
  // =========================================================================
  if (progress.phase === 'sprint') {
    const isLowTime = timerSnapshot.remainingMs <= 5 * 60 * 1000;

    return (
      <div className="coding-viewport-shell">
        <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>

        {/* Compact Single-Row Sprint Top Bar */}
        <header
          style={{
            flexShrink: 0,
            backgroundColor: 'rgba(250, 249, 246, 0.96)',
            borderBottom: '1px solid var(--border)',
            padding: 'max(6px, env(safe-area-inset-top)) 10px 6px',
          }}
        >
          <div
            className="sticky-topbar-inner"
            style={{ gap: 6 }}
          >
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
                Day {problem.day}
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
                  data-testid="timer-display"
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
                data-testid="check-code-btn"
                onClick={() => void handleCheckSprint()}
                disabled={isCheckingCode}
                style={{ padding: '0 14px', fontSize: 14, minWidth: 78 }}
              >
                {isCheckingCode ? (
                  <>
                    <Loader2
                      size={15}
                      aria-hidden="true"
                      style={{ animation: 'spin 1s linear infinite' }}
                    />
                    <span>Checking…</span>
                  </>
                ) : (
                  <>
                    <Check size={16} aria-hidden="true" />
                    <span>Check</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Viewport-Locked Main Area */}
        <main className="coding-viewport-main">
          <div className="sprint-split">
            {/* LEFT PANE: Prompt + Examples + Hints (scrolls internally) */}
            <div
              className={`sprint-prompt-pane ${
                mobileTab !== 'prompt' ? 'mobile-panel-hidden' : ''
              }`}
            >
              <section
                className="card"
                style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: 18 }}
              >
                <div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                    <span className="badge badge-terracotta">{problem.difficulty}</span>
                    <span className="badge badge-neutral">{problem.dsLabel}</span>
                  </div>
                  <h1 className="font-display" style={{ fontSize: 19, lineHeight: 1.35 }}>
                    {problem.title}
                  </h1>
                </div>

                <div style={{ fontSize: 14.5, lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>
                  <RichInlineText text={problem.prompt} />
                </div>

                {problem.constraints.length > 0 && (
                  <div>
                    <h2
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.07em',
                        color: 'var(--ink-muted)',
                        marginBottom: 6,
                      }}
                    >
                      Constraints
                    </h2>
                    <ul
                      style={{
                        margin: 0,
                        paddingLeft: 18,
                        fontSize: 13.5,
                        color: 'var(--ink-secondary)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      {problem.constraints.map((c, idx) => (
                        <li key={idx}>
                          <RichInlineText text={c} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div>
                  <h2
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.07em',
                      color: 'var(--ink-muted)',
                      marginBottom: 6,
                    }}
                  >
                    Examples
                  </h2>
                  <pre className="example-pre" style={{ fontSize: 13 }}>
                    {problem.examples}
                  </pre>
                </div>

                <button
                  type="button"
                  className="btn btn-primary btn-full mobile-only-btn"
                  onClick={() => setMobileTab('code')}
                >
                  <Code2 size={16} aria-hidden="true" />
                  <span>Back to Coding Pad</span>
                </button>
              </section>

              {/* Collapsible Hints Drawer */}
              {problem.hints.length > 0 && (
                <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  <button
                    type="button"
                    aria-expanded={hintsOpen}
                    onClick={() => setHintsOpen((prev) => !prev)}
                    style={{
                      width: '100%',
                      minHeight: 50,
                      padding: '12px 18px',
                      border: 'none',
                      background: 'transparent',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                      fontWeight: 700,
                      fontSize: 14,
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Lightbulb size={16} color="var(--accent)" aria-hidden="true" />
                      <span>Need a Nudge? ({problem.hints.length} Hints)</span>
                    </span>
                    {hintsOpen ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
                  </button>
                  {hintsOpen && (
                    <div
                      style={{
                        borderTop: '1px solid var(--border)',
                        padding: '14px 18px 18px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}
                    >
                      {problem.hints.slice(0, revealedHintCount).map((hint, i) => (
                        <div
                          key={i}
                          style={{
                            padding: '10px 12px',
                            borderRadius: 10,
                            backgroundColor: 'var(--amber-soft)',
                            fontSize: 13.5,
                            color: 'var(--ink)',
                          }}
                        >
                          <strong>Hint {i + 1}:</strong> <RichInlineText text={hint} />
                        </div>
                      ))}
                      {revealedHintCount < problem.hints.length && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() =>
                            setRevealedHintCount((c) =>
                              Math.min(problem.hints.length, c + 1),
                            )
                          }
                          style={{ alignSelf: 'flex-start', fontSize: 13 }}
                        >
                          Show Next Hint ({revealedHintCount}/{problem.hints.length})
                        </button>
                      )}
                    </div>
                  )}
                </section>
              )}

              <ClarifyQuestionBox
                title="Ask a Clarifying Question"
                placeholder="Ask about edge cases, input size, or return values…"
                quickQuestions={codingQuickQuestions}
                history={codingClarifications}
                onAsk={handleAskClarification}
                testIdPrefix="coding-sprint"
                compact
              />
            </div>

            {/* RIGHT PANE: Full-Height Mobile-Fit Python Scratchpad */}
            <div
              className={`sprint-code-pane ${
                mobileTab !== 'code' ? 'mobile-panel-hidden' : ''
              }`}
            >
              <div
                style={{
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  minHeight: 44,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: 'var(--ink-secondary)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Python 3
                  </span>
                  <span
                    style={{
                      fontSize: 12,
                      color: 'var(--ink-muted)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    • {engineHintLabel}
                  </span>
                </div>

                {!confirmResetStarter ? (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setConfirmResetStarter(true)}
                    style={{ minHeight: 44, fontSize: 12.5, padding: '0 10px', flexShrink: 0 }}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                ) : (
                  <div style={{ display: 'inline-flex', gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={() => {
                        onUpdateProgress((prev) => ({
                          ...prev,
                          code: problem.starterCode,
                        }));
                        setConfirmResetStarter(false);
                      }}
                      style={{ minHeight: 44, fontSize: 12.5, padding: '0 10px' }}
                    >
                      Reset?
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => setConfirmResetStarter(false)}
                      style={{ minHeight: 44, fontSize: 12.5, padding: '0 8px' }}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>

              <PythonEditor
                value={progress.code}
                onChange={(nextCode) =>
                  onUpdateProgress((prev) => ({ ...prev, code: nextCode }))
                }
                fillHeight
                lineWrap
                ariaLabel={`Python 3 coding pad: ${problem.title}`}
              />
            </div>
          </div>
        </main>

        {/* In-Flow 2-Tab Mobile Switcher (Zero Overlap, Fits Screen 100%) */}
        <nav className="mobile-tabbar-inline" aria-label="Coding sprint sections">
          <button
            type="button"
            data-testid="sprint-tab-prompt"
            className={`mobile-tab-btn ${mobileTab === 'prompt' ? 'is-active' : ''}`}
            onClick={() => setMobileTab('prompt')}
          >
            <FileText size={16} aria-hidden="true" />
            <span>Prompt</span>
          </button>
          <button
            type="button"
            data-testid="sprint-tab-code"
            className={`mobile-tab-btn ${mobileTab === 'code' ? 'is-active' : ''}`}
            onClick={() => setMobileTab('code')}
          >
            <Code2 size={16} aria-hidden="true" />
            <span>Code</span>
          </button>
        </nav>
      </div>
    );
  }

  // =========================================================================
  // PHASE 4: GUIDED FOLLOW-UP DRILLS (1 -> 2 -> 3 with Viewport-Fit Pad & Check)
  // =========================================================================
  if (progress.phase === 'followups' && activeDrill) {
    const drillState = getDrillState(activeDrill);
    const totalDrills = problem.similarDrills.length;
    const isCheckingThisDrill = checkingDrillId === activeDrill.id;
    const isWritingDrill = !drillState.checked || editingDrillId === activeDrill.id;

    const drillCorrectionReport = buildCorrectionReport({
      problemTitle: activeDrill.title,
      starterCode: activeDrill.starterCode,
      perfectCode: activeDrill.perfectSolution.pythonCode,
      pitfalls: activeDrill.perfectSolution.pitfalls,
      insight: activeDrill.perfectSolution.insight,
      userCode: drillState.code,
      runReport: drillState.lastRun,
      context: 'followup',
    });

    const handleSelectDrill = (idx: number) => {
      setActiveDrillIndex(idx);
      setEditingDrillId(null);
      setConfirmResetDrill(false);
      setDrillMobileTab('prompt');
      window.scrollTo?.({ top: 0 });
    };

    const handleCopyDrillPython = async () => {
      const ok = await copyText(activeDrill.perfectSolution.pythonCode);
      if (ok) {
        setCopiedDrillSolutionId(activeDrill.id);
        window.setTimeout(() => setCopiedDrillSolutionId(null), 2000);
      }
    };

    const stepperStrip = (
      <div
        role="tablist"
        aria-label="Follow-up drill steps"
        style={{
          flexShrink: 0,
          width: '100%',
          maxWidth: isWritingDrill ? 1220 : 860,
          margin: '0 auto',
          padding: isWritingDrill ? '6px 10px 2px' : '0',
          display: 'grid',
          gridTemplateColumns: `repeat(${totalDrills}, minmax(0, 1fr))`,
          gap: 8,
        }}
      >
        {problem.similarDrills.map((drill, idx) => {
          const st = getDrillState(drill);
          const selected = idx === activeDrillIndex;
          return (
            <button
              key={drill.id}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-label={`Follow-up ${idx + 1} of ${totalDrills}: ${drill.title}`}
              onClick={() => handleSelectDrill(idx)}
              style={{
                minHeight: 44,
                padding: '6px 8px',
                borderRadius: 10,
                border: selected
                  ? '1.5px solid var(--accent)'
                  : '1px solid var(--border)',
                backgroundColor: selected
                  ? 'var(--accent-soft)'
                  : st.completed
                    ? 'var(--sage-soft)'
                    : st.checked
                      ? 'var(--surface-tint)'
                      : 'var(--surface)',
                color: selected
                  ? 'var(--accent)'
                  : st.completed
                    ? 'var(--sage)'
                    : 'var(--ink-secondary)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <span>Follow-Up {idx + 1}</span>
              {st.completed && <CheckCircle2 size={14} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    );

    if (isWritingDrill) {
      return (
        <div className="coding-viewport-shell">
          <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>

          {/* Compact Top Bar */}
          <header
            style={{
              flexShrink: 0,
              backgroundColor: 'rgba(250, 249, 246, 0.96)',
              borderBottom: '1px solid var(--border)',
              padding: 'max(6px, env(safe-area-inset-top)) 10px 6px',
            }}
          >
            <div className="sticky-topbar-inner" style={{ gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    onUpdateProgress((prev) => ({ ...prev, phase: 'solution' }))
                  }
                  aria-label="Back to solution review"
                  style={{ padding: '0 8px' }}
                >
                  <ArrowLeft size={17} aria-hidden="true" />
                  <span>Solution</span>
                </button>
                <span
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: 'var(--ink-muted)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {activeDrillIndex + 1}/{totalDrills}
                </span>
              </div>

              <button
                type="button"
                className="btn btn-primary"
                data-testid="check-drill-btn"
                onClick={() => void handleCheckDrill(activeDrill)}
                disabled={isCheckingThisDrill}
                style={{ padding: '0 16px', fontSize: 14, minWidth: 86, flexShrink: 0 }}
              >
                {isCheckingThisDrill ? (
                  <>
                    <Loader2
                      size={15}
                      aria-hidden="true"
                      style={{ animation: 'spin 1s linear infinite' }}
                    />
                    <span>Checking…</span>
                  </>
                ) : (
                  <>
                    <Check size={16} aria-hidden="true" />
                    <span>Check</span>
                  </>
                )}
              </button>
            </div>
          </header>

          {stepperStrip}

          <main className="coding-viewport-main">
            <div className="sprint-split">
              {/* Follow-Up Prompt Pane */}
              <div
                className={`sprint-prompt-pane ${
                  drillMobileTab !== 'prompt' ? 'mobile-panel-hidden' : ''
                }`}
              >
                <section
                  className="card"
                  style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: 18 }}
                >
                  <div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                      <span className="badge badge-terracotta">
                        Follow-Up {activeDrillIndex + 1} of {totalDrills}
                      </span>
                      <span className="badge badge-neutral">{activeDrill.difficulty}</span>
                      <span className="badge badge-neutral badge-wrap">
                        <span>
                          <strong>Twist:</strong> <RichInlineText text={activeDrill.twist} />
                        </span>
                      </span>
                    </div>
                    <h1 className="font-display" style={{ fontSize: 19, lineHeight: 1.35 }}>
                      {activeDrill.title}
                    </h1>
                  </div>

                  <div style={{ fontSize: 14.5, lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>
                    <RichInlineText text={activeDrill.prompt} />
                  </div>

                  <div>
                    <h2
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.07em',
                        color: 'var(--ink-muted)',
                        marginBottom: 6,
                      }}
                    >
                      Examples
                    </h2>
                    <pre className="example-pre" style={{ fontSize: 13 }}>
                      {activeDrill.examples}
                    </pre>
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary btn-lg btn-full mobile-only-btn"
                    data-testid="write-followup-code-btn"
                    onClick={() => setDrillMobileTab('code')}
                  >
                    <Code2 size={16} aria-hidden="true" />
                    <span>Write Python Code</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </section>
              </div>

              {/* Follow-Up Viewport-Fit Coding Pad */}
              <div
                className={`sprint-code-pane ${
                  drillMobileTab !== 'code' ? 'mobile-panel-hidden' : ''
                }`}
              >
                <div
                  style={{
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    minHeight: 44,
                  }}
                >
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: 'var(--ink-secondary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    Python 3 • {activeDrill.title}
                  </span>

                  {!confirmResetDrill ? (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => setConfirmResetDrill(true)}
                      style={{ minHeight: 44, fontSize: 12.5, padding: '0 10px', flexShrink: 0 }}
                    >
                      <RotateCcw size={14} aria-hidden="true" />
                      <span>Reset</span>
                    </button>
                  ) : (
                    <div style={{ display: 'inline-flex', gap: 6, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="btn btn-danger"
                        onClick={() => {
                          onUpdateDrillProgress(activeDrill.id, (prev) => ({
                            ...prev,
                            code: activeDrill.starterCode,
                          }));
                          setConfirmResetDrill(false);
                        }}
                        style={{ minHeight: 44, fontSize: 12.5, padding: '0 10px' }}
                      >
                        Reset?
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => setConfirmResetDrill(false)}
                        style={{ minHeight: 44, fontSize: 12.5, padding: '0 8px' }}
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>

                <PythonEditor
                  value={drillState.code}
                  onChange={(nextCode) =>
                    onUpdateDrillProgress(activeDrill.id, (prev) => ({
                      ...prev,
                      code: nextCode,
                    }))
                  }
                  fillHeight
                  lineWrap
                  ariaLabel={`Follow-up Python 3 coding pad: ${activeDrill.title}`}
                />
              </div>
            </div>
          </main>

          <nav className="mobile-tabbar-inline" aria-label="Follow-up drill sections">
            <button
              type="button"
              data-testid="followup-tab-prompt"
              className={`mobile-tab-btn ${drillMobileTab === 'prompt' ? 'is-active' : ''}`}
              onClick={() => setDrillMobileTab('prompt')}
            >
              <FileText size={16} aria-hidden="true" />
              <span>Prompt</span>
            </button>
            <button
              type="button"
              data-testid="followup-tab-code"
              className={`mobile-tab-btn ${drillMobileTab === 'code' ? 'is-active' : ''}`}
              onClick={() => setDrillMobileTab('code')}
            >
              <Code2 size={16} aria-hidden="true" />
              <span>Code</span>
            </button>
          </nav>
        </div>
      );
    }

    // Checked / Review Mode for Follow-Up Drill
    const hasNextDrill = activeDrillIndex + 1 < totalDrills;

    return (
      <div>
        <header className="sticky-topbar">
          <div className="sticky-topbar-inner" style={{ maxWidth: 860, gap: 8 }}>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() =>
                onUpdateProgress((prev) => ({ ...prev, phase: 'solution' }))
              }
              style={{ padding: '0 10px' }}
            >
              <ArrowLeft size={17} aria-hidden="true" />
              <span>Solution</span>
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
              <span className="badge badge-terracotta">
                Follow-Up {activeDrillIndex + 1}/{totalDrills}
              </span>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setEditingDrillId(activeDrill.id);
                  setDrillMobileTab('code');
                }}
                style={{ fontSize: 13, padding: '0 12px' }}
              >
                Edit Code
              </button>
            </div>
          </div>
        </header>

        <main className="app-shell" style={{ maxWidth: 860 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {stepperStrip}

            <div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                <span className="badge badge-neutral">{activeDrill.difficulty}</span>
                <span className="badge badge-neutral badge-wrap">
                  <span>
                    <strong>Twist:</strong> <RichInlineText text={activeDrill.twist} />
                  </span>
                </span>
              </div>
              <h1 className="font-display" style={{ fontSize: 'clamp(20px, 4.5vw, 25px)' }}>
                {activeDrill.title}
              </h1>
            </div>

            {/* Plain-English Corrections for this Follow-Up */}
            <CorrectionsPanel
              report={drillCorrectionReport}
              testId="drill-corrections-panel"
              onEditCode={() => {
                setEditingDrillId(activeDrill.id);
                setDrillMobileTab('code');
              }}
              editLabel="Edit & Re-Check Follow-Up"
            />

            {/* Guided Next Follow-Up / Finish CTA */}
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
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: 'var(--accent)',
                  }}
                >
                  {hasNextDrill ? 'Keep Building Muscle Memory' : 'Day Complete'}
                </div>
                <div style={{ fontSize: 15, fontWeight: 700, marginTop: 2 }}>
                  {hasNextDrill
                    ? `Up next: Follow-Up ${activeDrillIndex + 2} — ${problem.similarDrills[activeDrillIndex + 1].title}`
                    : `You stepped through all ${totalDrills} follow-up drills for Day ${problem.day}!`}
                </div>
              </div>

              {hasNextDrill ? (
                <button
                  type="button"
                  className="btn btn-primary btn-lg btn-full"
                  data-testid="next-followup-btn"
                  onClick={() => handleSelectDrill(activeDrillIndex + 1)}
                >
                  <span>
                    Next Follow-Up ({activeDrillIndex + 2} of {totalDrills})
                  </span>
                  <ArrowRight size={17} aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-lg btn-full"
                  data-testid="finish-coding-day-btn"
                  onClick={onBack}
                >
                  <CheckCircle2 size={18} aria-hidden="true" />
                  <span>Finish Day {problem.day} Coding</span>
                </button>
              )}
            </section>

            {/* Concise Drill Reference Solution */}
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
                  gap: 10,
                }}
              >
                <div>
                  <h2 className="font-display" style={{ fontSize: 18 }}>
                    Perfect Follow-Up Solution (Python 3)
                  </h2>
                  <div
                    className="font-mono"
                    style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}
                  >
                    {activeDrill.perfectSolution.complexity}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void handleCopyDrillPython()}
                >
                  {copiedDrillSolutionId === activeDrill.id ? (
                    <>
                      <Check size={16} color="var(--sage)" aria-hidden="true" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy size={16} aria-hidden="true" />
                      <span>Copy Python</span>
                    </>
                  )}
                </button>
              </div>

              <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.65 }}>
                <strong>Key Insight:</strong>{' '}
                <RichInlineText text={activeDrill.perfectSolution.insight} />
              </p>

              <PythonEditor
                value={activeDrill.perfectSolution.pythonCode}
                readOnly
                lineWrap
                showQuickKeys={false}
                minHeight={160}
                ariaLabel={`Follow-up perfect solution: ${activeDrill.title}`}
              />

              {activeDrill.perfectSolution.pitfalls.length > 0 && (
                <div>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.07em',
                      color: 'var(--coral)',
                      marginBottom: 6,
                    }}
                  >
                    Watch-Out Pitfalls
                  </div>
                  <ul
                    style={{
                      margin: 0,
                      paddingLeft: 18,
                      fontSize: 14,
                      color: 'var(--ink-secondary)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 5,
                    }}
                  >
                    {activeDrill.perfectSolution.pitfalls.map((p, idx) => (
                      <li key={idx}>
                        <RichInlineText text={p} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </div>
        </main>
      </div>
    );
  }

  // =========================================================================
  // PHASE 3: CORRECTIONS & EXPLANATIONS + PERFECT SOLUTION + START FOLLOW-UPS
  // =========================================================================
  const statusPillText =
    mainCorrectionReport.verdict === 'solid'
      ? `${mainCorrectionReport.passedCount}/${mainCorrectionReport.totalCount} Passed`
      : 'Checked';

  const followUpCtaCard = (isPrimaryInstance: boolean) => (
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
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <span
          style={{
            fontSize: 11.5,
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.07em',
            color: 'var(--accent)',
          }}
        >
          Lock In The Pattern
        </span>
        <span className="badge badge-neutral font-mono">
          {completedDrillsCount}/{problem.similarDrills.length} Follow-Ups Done
        </span>
      </div>

      <div>
        <h2 className="font-display" style={{ fontSize: 18, lineHeight: 1.35 }}>
          Practice {problem.similarDrills.length} Similar Python Follow-Ups
        </h2>
        <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--ink-secondary)' }}>
          Work through {problem.similarDrills.length} related interview twists one by one
          with the same mobile coding pad and instant Check corrections so the pattern settles.
        </p>
      </div>

      <button
        type="button"
        className="btn btn-primary btn-lg btn-full"
        data-testid={isPrimaryInstance ? 'start-followups-btn' : 'start-followups-btn-bottom'}
        onClick={handleStartFollowUps}
      >
        <span>
          {completedDrillsCount > 0 && completedDrillsCount < problem.similarDrills.length
            ? `Continue Follow-Up Drills (${completedDrillsCount}/${problem.similarDrills.length})`
            : `Start Follow-Up Drills (${problem.similarDrills.length} Similar Problems)`}
        </span>
        <ArrowRight size={17} aria-hidden="true" />
      </button>
    </section>
  );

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
            <span
              className={`badge ${
                mainCorrectionReport.verdict === 'solid'
                  ? 'badge-sage'
                  : 'badge-terracotta'
              }`}
            >
              {statusPillText}
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setMobileTab('code');
                onUpdateProgress((prev) => ({ ...prev, phase: 'sprint' }));
              }}
              style={{ fontSize: 13, padding: '0 12px' }}
            >
              Edit Code
            </button>
          </div>
        </div>
      </header>

      <main className="app-shell" style={{ maxWidth: 960 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
              <span className="badge badge-terracotta">
                Day {problem.day} • Review & Corrections
              </span>
              <span className="badge badge-neutral badge-wrap">{problem.bookAnchor}</span>
            </div>
            <h1 className="font-display" style={{ fontSize: 'clamp(21px, 4.5vw, 27px)' }}>
              {problem.title}
            </h1>
          </div>

          {/* 1. Calm Plain-English Corrections & Explanations */}
          <CorrectionsPanel
            report={mainCorrectionReport}
            testId="corrections-panel"
            onEditCode={() => {
              setMobileTab('code');
              onUpdateProgress((prev) => ({
                ...prev,
                phase: 'sprint',
                code: prev.code || problem.starterCode,
              }));
            }}
            editLabel="Edit & Re-Check Code"
            extraActions={
              <>
                {settings.geminiApiKey.trim() && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void handleAskGeminiCritique()}
                    disabled={isAskingGemini}
                  >
                    {isAskingGemini ? (
                      <>
                        <Loader2
                          size={15}
                          aria-hidden="true"
                          style={{ animation: 'spin 1s linear infinite' }}
                        />
                        <span>Explaining…</span>
                      </>
                    ) : (
                      <>
                        <Sparkles size={15} aria-hidden="true" />
                        <span>Explain More with Gemini</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void handleCopyCritiquePrompt()}
                >
                  {copiedCritiquePrompt ? (
                    <>
                      <Check size={15} color="var(--sage)" aria-hidden="true" />
                      <span>Prompt Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy size={15} aria-hidden="true" />
                      <span>Copy Correction Prompt</span>
                    </>
                  )}
                </button>
              </>
            }
          >
            {!settings.geminiApiKey.trim() && (
              <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-muted)' }}>
                Tip: Copy the correction prompt into Google Gemini (or add a Gemini API key
                in Settings for instant line-by-line explanations right here).
              </p>
            )}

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
                <div
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: 'var(--accent)',
                    marginBottom: 6,
                  }}
                >
                  Google Gemini Explanation
                </div>
                {progress.aiCritique}
              </div>
            )}
          </CorrectionsPanel>

          {/* 2. Prominent Start Follow-Up Drills CTA */}
          {followUpCtaCard(true)}

          {/* 3. Step-by-Step Visual Data Structure Trace (synced to Python line!) */}
          <DataStructureTraceView
            primitive={problem.dsPrimitive}
            title={problem.perfectSolution.traceTitle}
            dsLabel={problem.dsLabel}
            steps={problem.perfectSolution.traceSteps}
            onStepChange={(_idx, step) => {
              setActiveTraceLine(step.highlightLine ?? null);
            }}
          />

          {/* 4. Read-only Perfect Python Solution with Active Trace Line Highlight */}
          <section
            className="card"
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div>
                <h2 className="font-display" style={{ fontSize: 18 }}>
                  Python 3 Perfect Solution
                </h2>
                <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--ink-muted)' }}>
                  Stepping through the trace above highlights the exact matching line below.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void handleCopyPerfectPython()}
              >
                {copiedSolution ? (
                  <>
                    <Check size={16} color="var(--sage)" aria-hidden="true" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy size={16} aria-hidden="true" />
                    <span>Copy Python</span>
                  </>
                )}
              </button>
            </div>

            <PythonEditor
              value={problem.perfectSolution.pythonCode}
              readOnly
              lineWrap
              showQuickKeys={false}
              highlightLine={activeTraceLine}
              minHeight={200}
              ariaLabel="Python 3 perfect solution"
            />
          </section>

          {/* 5. Concise CTCI Summary Card */}
          <section
            className="card"
            style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
          >
            <h2 className="font-display" style={{ fontSize: 18 }}>
              CTCI Pattern Breakdown
            </h2>

            <div>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  color: 'var(--accent)',
                  marginBottom: 4,
                }}
              >
                Core Insight
              </div>
              <p style={{ margin: 0, fontSize: 15, lineHeight: 1.65 }}>
                <RichInlineText text={problem.perfectSolution.insight} />
              </p>
            </div>

            <div>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  color: 'var(--ink-muted)',
                  marginBottom: 4,
                }}
              >
                Brute-Force → Optimal
              </div>
              <p
                style={{
                  margin: 0,
                  fontSize: 14.5,
                  lineHeight: 1.65,
                  color: 'var(--ink-secondary)',
                }}
              >
                <RichInlineText text={problem.perfectSolution.bruteForceVsOptimal} />
              </p>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: 12,
              }}
            >
              <div className="card-subtle" style={{ padding: '12px 14px' }}>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)', fontWeight: 600 }}>
                  Time Complexity
                </div>
                <div
                  className="font-mono"
                  style={{ fontSize: 14, fontWeight: 700, marginTop: 4 }}
                >
                  {problem.perfectSolution.timeComplexity}
                </div>
              </div>
              <div className="card-subtle" style={{ padding: '12px 14px' }}>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)', fontWeight: 600 }}>
                  Space Complexity
                </div>
                <div
                  className="font-mono"
                  style={{ fontSize: 14, fontWeight: 700, marginTop: 4 }}
                >
                  {problem.perfectSolution.spaceComplexity}
                </div>
              </div>
            </div>

            {problem.perfectSolution.pitfalls.length > 0 && (
              <div>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: 'var(--coral)',
                    marginBottom: 6,
                  }}
                >
                  Watch-Out Pitfalls
                </div>
                <ul
                  style={{
                    margin: 0,
                    paddingLeft: 20,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    fontSize: 14,
                    color: 'var(--ink-secondary)',
                  }}
                >
                  {problem.perfectSolution.pitfalls.map((p, idx) => (
                    <li key={idx}>
                      <RichInlineText text={p} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Bottom Follow-Up CTA so user flows right into Follow-Ups after studying */}
          {followUpCtaCard(false)}
        </div>
      </main>
    </div>
  );
};

export default CodingSession;
