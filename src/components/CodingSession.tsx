import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Copy,
  FileText,
  FlaskConical,
  Lightbulb,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { CodingDrill, CodingProblem } from '../types/curriculum';
import type {
  AppSettings,
  CodingProgress,
  DrillCodingProgress,
  PythonRunReport,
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
  pauseTimer,
  resumeTimer,
  startTimer,
} from '../storage/progressStore';
import { useWallClockTimer } from '../hooks/useWallClockTimer';
import { PythonEditor } from './PythonEditor';
import { DataStructureTraceView } from './DataStructureTraceView';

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

type MobileTab = 'prompt' | 'code' | 'tests';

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

const RunReportPanel: React.FC<{
  report: PythonRunReport | undefined;
  isRunning: boolean;
  onSwitchToCode?: () => void;
}> = ({ report, isRunning, onSwitchToCode }) => {
  if (isRunning) {
    return (
      <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Loader2
          size={18}
          color="var(--accent)"
          aria-hidden="true"
          style={{ animation: 'spin 1s linear infinite' }}
        />
        <div>
          <div style={{ fontWeight: 700, fontSize: 14.5 }}>
            Running Python 3.12 test suite…
          </div>
          <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
            Protected by a 5-second infinite-loop watchdog.
          </div>
        </div>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="card-subtle" style={{ padding: 20 }}>
        <div style={{ fontWeight: 700, fontSize: 14.5, marginBottom: 4 }}>
          No test runs yet
        </div>
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-secondary)' }}>
          Tap <strong>Run Python Tests</strong> to execute your solution locally inside
          CPython 3.12 WebAssembly and inspect visible + hidden test diagnostics.
        </p>
      </div>
    );
  }

  const allPassed =
    report.status === 'ok' &&
    report.totalCount > 0 &&
    report.passedCount === report.totalCount;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Summary Header */}
      <div
        className="card"
        style={{
          padding: '16px 18px',
          borderColor:
            report.status === 'timeout' ||
            report.status === 'syntax_error' ||
            report.status === 'runtime_error'
              ? 'var(--coral-border)'
              : allPassed
                ? 'var(--sage-border)'
                : 'var(--border)',
          backgroundColor:
            report.status === 'timeout'
              ? 'var(--coral-soft)'
              : allPassed
                ? 'var(--sage-soft)'
                : 'var(--surface)',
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {allPassed ? (
              <CheckCircle2 size={18} color="var(--sage)" aria-hidden="true" />
            ) : report.status === 'timeout' ? (
              <AlertTriangle size={18} color="var(--coral)" aria-hidden="true" />
            ) : (
              <XCircle size={18} color="var(--coral)" aria-hidden="true" />
            )}
            <strong style={{ fontSize: 15 }}>
              {report.status === 'timeout'
                ? '5-Second Execution Timeout'
                : report.status === 'syntax_error'
                  ? 'Python Syntax Error'
                  : report.status === 'runtime_error'
                    ? 'Python Runtime Error'
                    : `${report.passedCount} / ${report.totalCount} Tests Passed`}
            </strong>
          </div>
          <span className="badge badge-neutral font-mono">{report.durationMs} ms</span>
        </div>

        {report.errorMessage && (
          <pre
            className="example-pre"
            style={{
              marginTop: 12,
              backgroundColor: '#FFFFFF',
              borderColor: 'var(--coral-border)',
              color: 'var(--coral)',
              fontSize: 13,
            }}
          >
            {report.errorMessage}
          </pre>
        )}

        {onSwitchToCode && (
          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onSwitchToCode}
              style={{ fontSize: 13 }}
            >
              <Code2 size={15} aria-hidden="true" />
              <span>Edit Python Code</span>
            </button>
          </div>
        )}
      </div>

      {/* Individual Test Results */}
      {report.results.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {report.results.map((res, idx) => (
            <div
              key={`${res.name}-${idx}`}
              className="card"
              style={{
                padding: '14px 16px',
                borderColor: res.passed ? 'var(--sage-border)' : 'var(--coral-border)',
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
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {res.passed ? (
                    <CheckCircle2 size={16} color="var(--sage)" aria-hidden="true" />
                  ) : (
                    <XCircle size={16} color="var(--coral)" aria-hidden="true" />
                  )}
                  <span style={{ fontWeight: 700, fontSize: 14 }}>{res.name}</span>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {res.hidden && <span className="badge badge-neutral">Hidden</span>}
                  <span
                    className={`badge ${res.passed ? 'badge-sage' : 'badge-coral'}`}
                  >
                    {res.passed ? 'Passed' : 'Failed'}
                  </span>
                </div>
              </div>

              {res.description && (
                <p
                  style={{
                    margin: '6px 0 0',
                    fontSize: 13,
                    color: 'var(--ink-secondary)',
                  }}
                >
                  {res.description}
                </p>
              )}

              {!res.passed && res.error && (
                <pre
                  className="example-pre"
                  style={{
                    marginTop: 8,
                    padding: '10px 12px',
                    fontSize: 12.5,
                    color: 'var(--coral)',
                    backgroundColor: 'var(--coral-soft)',
                    borderColor: 'var(--coral-border)',
                  }}
                >
                  {res.error}
                </pre>
              )}

              {!res.passed && res.hint && (
                <div
                  style={{
                    marginTop: 8,
                    padding: '9px 12px',
                    borderRadius: 10,
                    backgroundColor: 'var(--amber-soft)',
                    fontSize: 13,
                    color: 'var(--ink)',
                  }}
                >
                  <strong>Hint:</strong> {res.hint}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Captured Stdout */}
      {report.stdout.trim() && (
        <div className="card" style={{ padding: '14px 16px' }}>
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
              color: 'var(--ink-muted)',
              marginBottom: 8,
            }}
          >
            Captured stdout
          </div>
          <pre className="code-pre" style={{ fontSize: 12.5 }}>
            {report.stdout}
          </pre>
        </div>
      )}
    </div>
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
  const [isRunningTests, setIsRunningTests] = useState(false);
  const [confirmResetStarter, setConfirmResetStarter] = useState(false);

  // Solution phase states
  const [activeTraceLine, setActiveTraceLine] = useState<number | null>(
    problem.perfectSolution.traceSteps[0]?.highlightLine ?? null,
  );
  const [copiedSolution, setCopiedSolution] = useState(false);
  const [copiedCritiquePrompt, setCopiedCritiquePrompt] = useState(false);
  const [isAskingGemini, setIsAskingGemini] = useState(false);
  const [geminiError, setGeminiError] = useState<string | null>(null);

  // Drill workspace states
  const [activeDrillId, setActiveDrillId] = useState<string | null>(
    problem.similarDrills[0]?.id ?? null,
  );
  const [runningDrillId, setRunningDrillId] = useState<string | null>(null);

  // Subscribe to Python runner engine status
  useEffect(() => {
    const runner = getPythonRunner();
    return runner.subscribeStatus(setEngineStatus);
  }, []);

  // Warm up Pyodide non-blockingly once entering sprint or solution (for drills)
  useEffect(() => {
    if (progress.phase === 'sprint' || progress.phase === 'solution') {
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
    setActiveDrillId(problem.similarDrills[0]?.id ?? null);
    setGeminiError(null);
  }, [problem.id, problem.perfectSolution.traceSteps, problem.similarDrills]);

  const handleFinishSprint = useCallback(() => {
    const now = Date.now();
    onUpdateProgress((prev) => ({
      ...prev,
      phase: 'solution',
      timer: pauseTimer(prev.timer, now),
      completedAtMs: prev.completedAtMs ?? now,
    }));
  }, [onUpdateProgress]);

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
      code: prev.code || problem.starterCode,
      timer: startTimer(prev.timer, now),
    }));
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

  const handleRunTests = async (): Promise<void> => {
    if (isRunningTests) return;
    setIsRunningTests(true);
    try {
      const report = await getPythonRunner().runTests(
        progress.code,
        problem.tests,
        5000,
      );
      onUpdateProgress((prev) => ({
        ...prev,
        lastRun: report,
      }));
      setMobileTab('tests');
    } finally {
      setIsRunningTests(false);
    }
  };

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

  const getDrillState = useCallback(
    (drill: CodingDrill): DrillCodingProgress =>
      drillProgressMap[drill.id] ?? {
        code: drill.starterCode,
        revealed: false,
        completed: false,
      },
    [drillProgressMap],
  );

  const handleRunDrillTests = async (drill: CodingDrill): Promise<void> => {
    if (runningDrillId) return;
    setRunningDrillId(drill.id);
    const currentDrill = getDrillState(drill);
    try {
      const report = await getPythonRunner().runTests(
        currentDrill.code,
        drill.tests,
        5000,
      );
      const passedAll =
        report.status === 'ok' &&
        report.totalCount > 0 &&
        report.passedCount === report.totalCount;
      onUpdateDrillProgress(drill.id, (prev) => ({
        ...prev,
        lastRun: report,
        completed: prev.completed || passedAll,
      }));
    } finally {
      setRunningDrillId(null);
    }
  };

  const activeDrill = useMemo(
    () => problem.similarDrills.find((d) => d.id === activeDrillId) ?? null,
    [problem.similarDrills, activeDrillId],
  );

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
          <article className="card" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                <span className="badge badge-terracotta">{problem.difficulty}</span>
                <span className="badge badge-neutral">{problem.sourceTag}</span>
                <span className="badge badge-neutral">{problem.bookAnchor}</span>
                <span className="badge badge-neutral">DS: {problem.dsLabel}</span>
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
              {problem.prompt}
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
                    <li key={idx}>{c}</li>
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
                Zero spoilers until you submit or the 30-minute timer completes.
              </p>
            </div>
          </article>
        </main>
      </div>
    );
  }

  // =========================================================================
  // PHASE 2: 30-MIN FOCUS MODE (Sprint)
  // =========================================================================
  if (progress.phase === 'sprint') {
    const testBadge = progress.lastRun
      ? `${progress.lastRun.passedCount}/${progress.lastRun.totalCount}`
      : null;

    return (
      <div>
        <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>

        {/* Sticky Sprint Top Bar */}
        <header className="sticky-topbar">
          <div className="sticky-topbar-inner">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={onBack}
                aria-label="Back to dashboard"
                style={{ padding: '0 10px' }}
              >
                <ArrowLeft size={18} aria-hidden="true" />
              </button>
              <span
                style={{
                  fontWeight: 700,
                  fontSize: 14,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                Day {problem.day} Coding
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '0 10px',
                  minHeight: 44,
                  borderRadius: 10,
                  backgroundColor:
                    timerSnapshot.remainingMs <= 5 * 60 * 1000
                      ? 'var(--coral-soft)'
                      : 'var(--surface)',
                  border:
                    timerSnapshot.remainingMs <= 5 * 60 * 1000
                      ? '1px solid var(--coral-border)'
                      : '1px solid var(--border-strong)',
                }}
              >
                <Clock
                  size={15}
                  color={
                    timerSnapshot.remainingMs <= 5 * 60 * 1000
                      ? 'var(--coral)'
                      : 'var(--ink-secondary)'
                  }
                  aria-hidden="true"
                />
                <span
                  data-testid="timer-display"
                  className="tabular-timer"
                  style={{
                    fontSize: 14.5,
                    fontWeight: 700,
                    color:
                      timerSnapshot.remainingMs <= 5 * 60 * 1000
                        ? 'var(--coral)'
                        : 'var(--ink)',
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
                    background: 'var(--bg-subtle)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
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
                data-testid="submit-coding-early"
                onClick={handleFinishSprint}
                style={{ padding: '0 13px', fontSize: 13.5 }}
              >
                Submit Early
              </button>
            </div>
          </div>
        </header>

        <main className="app-shell-wide">
          {/* Non-blocking Pyodide Warmup Banner */}
          {engineStatus.phase === 'loading' && (
            <div
              role="status"
              style={{
                marginBottom: 14,
                padding: '10px 14px',
                borderRadius: 12,
                backgroundColor: 'var(--surface)',
                border: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                fontSize: 13,
                color: 'var(--ink-secondary)',
              }}
            >
              <Loader2
                size={15}
                color="var(--accent)"
                aria-hidden="true"
                style={{ animation: 'spin 1s linear infinite', flexShrink: 0 }}
              />
              <span>
                Loading Python 3.12 engine in the background… you can read and code
                right away.
              </span>
            </div>
          )}

          {engineStatus.phase === 'error' && (
            <div
              role="alert"
              style={{
                marginBottom: 14,
                padding: '10px 14px',
                borderRadius: 12,
                backgroundColor: 'var(--coral-soft)',
                border: '1px solid var(--coral-border)',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                fontSize: 13,
                color: 'var(--coral)',
              }}
            >
              <span>{engineStatus.message}</span>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void getPythonRunner().warmup()}
                style={{ minHeight: 44, fontSize: 13 }}
              >
                Retry Python Runtime
              </button>
            </div>
          )}

          <div className="sprint-split">
            {/* LEFT COLUMN (Prompt + Examples + Collapsible Hints) */}
            <div
              className={mobileTab !== 'prompt' ? 'mobile-panel-hidden' : undefined}
              style={{
                flexDirection: 'column',
                gap: 16,
                display: mobileTab === 'prompt' ? 'flex' : undefined,
              }}
            >
              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                    <span className="badge badge-terracotta">{problem.difficulty}</span>
                    <span className="badge badge-neutral">{problem.dsLabel}</span>
                  </div>
                  <h1 className="font-display" style={{ fontSize: 20, lineHeight: 1.35 }}>
                    {problem.title}
                  </h1>
                </div>

                <div style={{ fontSize: 14.5, lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>
                  {problem.prompt}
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
                        <li key={idx}>{c}</li>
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
              </section>

              {/* Collapsible Hints Drawer (No spoilers!) */}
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
                          <strong>Hint {i + 1}:</strong> {hint}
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
            </div>

            {/* RIGHT COLUMN (Editor + Quick Keys + Run CTA + Test Output) */}
            <div
              className={mobileTab === 'prompt' ? 'mobile-panel-hidden' : undefined}
              style={{
                flexDirection: 'column',
                gap: 16,
                display: mobileTab !== 'prompt' ? 'flex' : undefined,
                minWidth: 0,
              }}
            >
              {/* Code Panel */}
              <div
                className={mobileTab !== 'code' ? 'mobile-panel-hidden' : undefined}
                style={{
                  flexDirection: 'column',
                  gap: 12,
                  display: mobileTab === 'code' ? 'flex' : undefined,
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-secondary)' }}>
                    Python 3 Scratchpad
                  </span>
                  {!confirmResetStarter ? (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => setConfirmResetStarter(true)}
                      style={{ minHeight: 44, fontSize: 13, padding: '0 10px' }}
                    >
                      <RotateCcw size={14} aria-hidden="true" />
                      <span>Reset Starter</span>
                    </button>
                  ) : (
                    <div style={{ display: 'inline-flex', gap: 6 }}>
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
                        style={{ minHeight: 44, fontSize: 13, padding: '0 10px' }}
                      >
                        Confirm Reset
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => setConfirmResetStarter(false)}
                        style={{ minHeight: 44, fontSize: 13, padding: '0 10px' }}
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
                  minHeight={280}
                />

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-lg"
                    data-testid="run-python-tests"
                    onClick={() => void handleRunTests()}
                    disabled={isRunningTests}
                    style={{ flex: '1 1 200px' }}
                  >
                    {isRunningTests ? (
                      <>
                        <Loader2
                          size={17}
                          aria-hidden="true"
                          style={{ animation: 'spin 1s linear infinite' }}
                        />
                        <span>Running Python…</span>
                      </>
                    ) : (
                      <>
                        <Play size={17} aria-hidden="true" />
                        <span>Run Python Tests</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Tests Output Panel */}
              <div
                className={mobileTab !== 'tests' ? 'mobile-panel-hidden' : undefined}
                style={{
                  flexDirection: 'column',
                  gap: 12,
                  display: mobileTab === 'tests' ? 'flex' : undefined,
                  minWidth: 0,
                }}
              >
                <RunReportPanel
                  report={progress.lastRun}
                  isRunning={isRunningTests}
                  onSwitchToCode={
                    mobileTab === 'tests' ? () => setMobileTab('code') : undefined
                  }
                />
              </div>
            </div>
          </div>
        </main>

        {/* Mobile Bottom 3-Tab Bar (<960px) */}
        <nav className="mobile-tabbar" aria-label="Coding sprint sections">
          <button
            type="button"
            className={`mobile-tab-btn ${mobileTab === 'prompt' ? 'is-active' : ''}`}
            onClick={() => setMobileTab('prompt')}
          >
            <FileText size={16} aria-hidden="true" />
            <span>Prompt</span>
          </button>
          <button
            type="button"
            className={`mobile-tab-btn ${mobileTab === 'code' ? 'is-active' : ''}`}
            onClick={() => setMobileTab('code')}
          >
            <Code2 size={16} aria-hidden="true" />
            <span>Code</span>
          </button>
          <button
            type="button"
            className={`mobile-tab-btn ${mobileTab === 'tests' ? 'is-active' : ''}`}
            onClick={() => setMobileTab('tests')}
          >
            <FlaskConical size={16} aria-hidden="true" />
            <span>Tests{testBadge ? ` (${testBadge})` : ''}</span>
          </button>
        </nav>
      </div>
    );
  }

  // =========================================================================
  // PHASE 3: PERFECT SOLUTION + VISUAL DS TRACE + 3 SIMILAR DRILLS
  // =========================================================================
  const lastRunSummary = progress.lastRun
    ? `${progress.lastRun.passedCount}/${progress.lastRun.totalCount} Tests Passed`
    : 'Session Completed';

  return (
    <div>
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>

      <header className="sticky-topbar">
        <div className="sticky-topbar-inner" style={{ maxWidth: 960 }}>
          <button type="button" className="btn btn-ghost" onClick={onBack}>
            <ArrowLeft size={17} aria-hidden="true" />
            <span>Dashboard</span>
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="badge badge-sage">{lastRunSummary}</span>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                onUpdateProgress((prev) => ({ ...prev, phase: 'sprint' }))
              }
              style={{ fontSize: 13, padding: '0 12px' }}
            >
              Back to Scratchpad
            </button>
          </div>
        </div>
      </header>

      <main className="app-shell" style={{ maxWidth: 960 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
              <span className="badge badge-terracotta">
                Day {problem.day} • Perfect Solution
              </span>
              <span className="badge badge-neutral">{problem.bookAnchor}</span>
            </div>
            <h1 className="font-display" style={{ fontSize: 'clamp(21px, 4.5vw, 27px)' }}>
              {problem.title}
            </h1>
          </div>

          {/* 1. Step-by-Step Visual Data Structure Trace (synced to Python line!) */}
          <DataStructureTraceView
            primitive={problem.dsPrimitive}
            title={problem.perfectSolution.traceTitle}
            dsLabel={problem.dsLabel}
            steps={problem.perfectSolution.traceSteps}
            onStepChange={(_idx, step) => {
              setActiveTraceLine(step.highlightLine ?? null);
            }}
          />

          {/* 2. Read-only Perfect Python Solution with Active Trace Line Highlight */}
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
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
              showQuickKeys={false}
              highlightLine={activeTraceLine}
              minHeight={200}
              ariaLabel="Python 3 perfect solution"
            />
          </section>

          {/* 3. Concise CTCI Summary Card */}
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <h2 className="font-display" style={{ fontSize: 18 }}>
              CTCI Pattern Breakdown
            </h2>

            <div>
              <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--accent)', marginBottom: 4 }}>
                Core Insight
              </div>
              <p style={{ margin: 0, fontSize: 15, lineHeight: 1.65 }}>
                {problem.perfectSolution.insight}
              </p>
            </div>

            <div>
              <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--ink-muted)', marginBottom: 4 }}>
                Brute-Force → Optimal
              </div>
              <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.65, color: 'var(--ink-secondary)' }}>
                {problem.perfectSolution.bruteForceVsOptimal}
              </p>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
              <div className="card-subtle" style={{ padding: '12px 14px' }}>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)', fontWeight: 600 }}>
                  Time Complexity
                </div>
                <div className="font-mono" style={{ fontSize: 14, fontWeight: 700, marginTop: 4 }}>
                  {problem.perfectSolution.timeComplexity}
                </div>
              </div>
              <div className="card-subtle" style={{ padding: '12px 14px' }}>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)', fontWeight: 600 }}>
                  Space Complexity
                </div>
                <div className="font-mono" style={{ fontSize: 14, fontWeight: 700, marginTop: 4 }}>
                  {problem.perfectSolution.spaceComplexity}
                </div>
              </div>
            </div>

            {problem.perfectSolution.pitfalls.length > 0 && (
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--coral)', marginBottom: 6 }}>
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
                    <li key={idx}>{p}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* 4. AI Code Feedback Box */}
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={17} color="var(--accent)" aria-hidden="true" />
              <h2 className="font-display" style={{ fontSize: 17.5 }}>
                Staff+ Code Critique
              </h2>
            </div>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-secondary)' }}>
              {settings.geminiApiKey.trim()
                ? 'Request an instant Gemini Staff+ critique on your Python code and test report, or copy the prompt for Claude/ChatGPT.'
                : 'Copy a ready-to-paste Staff+ critique prompt (with your code and test report) into any AI assistant, or add a Gemini key in Settings.'}
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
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
                        size={16}
                        aria-hidden="true"
                        style={{ animation: 'spin 1s linear infinite' }}
                      />
                      <span>Asking Gemini…</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={16} aria-hidden="true" />
                      <span>Ask Gemini Code Critique</span>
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

          {/* 5. Reinforce This Pattern: 3 Similar Python Drills */}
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
                Deliberate Practice
              </span>
              <h2 className="font-display" style={{ fontSize: 19, marginTop: 2 }}>
                Reinforce This Pattern: {problem.similarDrills.length} Similar Python Drills
              </h2>
            </div>

            {/* Drill Selector Cards */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: 10,
              }}
            >
              {problem.similarDrills.map((drill, idx) => {
                const state = getDrillState(drill);
                const selected = drill.id === activeDrill?.id;

                return (
                  <button
                    key={drill.id}
                    type="button"
                    onClick={() => setActiveDrillId(drill.id)}
                    style={{
                      minHeight: 74,
                      padding: '12px 14px',
                      borderRadius: 12,
                      textAlign: 'left',
                      cursor: 'pointer',
                      border: selected
                        ? '1.5px solid var(--accent)'
                        : '1px solid var(--border)',
                      backgroundColor: selected
                        ? 'var(--accent-soft)'
                        : 'var(--surface-tint)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                      }}
                    >
                      <span className="font-mono" style={{ fontSize: 11.5, fontWeight: 700, color: selected ? 'var(--accent)' : 'var(--ink-muted)' }}>
                        Drill {idx + 1} • {drill.difficulty}
                      </span>
                      {state.completed && (
                        <CheckCircle2 size={15} color="var(--sage)" aria-label="Mastered" />
                      )}
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--ink)' }}>
                      {drill.title}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Drill Untimed Scratchpad */}
            {activeDrill && (() => {
              const drillState = getDrillState(activeDrill);
              const isDrillRunning = runningDrillId === activeDrill.id;

              return (
                <div
                  className="card-subtle"
                  style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: 18 }}
                >
                  <div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                      <span className="badge badge-terracotta">{activeDrill.difficulty}</span>
                      <span className="badge badge-neutral">Twist: {activeDrill.twist}</span>
                      {drillState.completed && (
                        <span className="badge badge-sage">Mastered</span>
                      )}
                    </div>
                    <h3 className="font-display" style={{ fontSize: 17 }}>
                      {activeDrill.title}
                    </h3>
                    <p style={{ margin: '8px 0 0', fontSize: 14.5, whiteSpace: 'pre-wrap' }}>
                      {activeDrill.prompt}
                    </p>
                  </div>

                  <pre className="example-pre" style={{ fontSize: 13 }}>
                    {activeDrill.examples}
                  </pre>

                  <PythonEditor
                    value={drillState.code}
                    onChange={(nextCode) =>
                      onUpdateDrillProgress(activeDrill.id, (prev) => ({
                        ...prev,
                        code: nextCode,
                      }))
                    }
                    minHeight={220}
                    ariaLabel={`Python 3 drill scratchpad: ${activeDrill.title}`}
                  />

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => void handleRunDrillTests(activeDrill)}
                      disabled={isDrillRunning}
                    >
                      {isDrillRunning ? (
                        <>
                          <Loader2
                            size={16}
                            aria-hidden="true"
                            style={{ animation: 'spin 1s linear infinite' }}
                          />
                          <span>Running Drill…</span>
                        </>
                      ) : (
                        <>
                          <Play size={16} aria-hidden="true" />
                          <span>Run Drill Tests</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() =>
                        onUpdateDrillProgress(activeDrill.id, (prev) => ({
                          ...prev,
                          revealed: !prev.revealed,
                          completed: prev.completed || !prev.revealed,
                        }))
                      }
                    >
                      {drillState.revealed ? 'Hide Drill Answer' : 'Reveal Drill Answer'}
                    </button>
                  </div>

                  {drillState.lastRun && (
                    <RunReportPanel report={drillState.lastRun} isRunning={isDrillRunning} />
                  )}

                  {drillState.revealed && (
                    <div
                      className="card"
                      style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 16 }}
                    >
                      <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--sage)' }}>
                        Drill Reference Solution
                      </div>
                      <p style={{ margin: 0, fontSize: 14 }}>
                        <strong>Insight:</strong> {activeDrill.perfectSolution.insight}
                      </p>
                      <div className="font-mono" style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
                        Complexity: {activeDrill.perfectSolution.complexity}
                      </div>
                      <PythonEditor
                        value={activeDrill.perfectSolution.pythonCode}
                        readOnly
                        showQuickKeys={false}
                        minHeight={160}
                        ariaLabel={`Drill reference solution: ${activeDrill.title}`}
                      />
                      {activeDrill.perfectSolution.pitfalls.length > 0 && (
                        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                          {activeDrill.perfectSolution.pitfalls.map((p, idx) => (
                            <li key={idx}>{p}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          </section>
        </div>
      </main>
    </div>
  );
};

export default CodingSession;
