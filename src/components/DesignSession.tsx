import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Play,
  Send,
  Sparkles,
} from 'lucide-react';
import type { DesignDrill, SystemDesignProblem } from '../types/curriculum';
import type {
  AppSettings,
  ChatTurn,
  DesignProgress,
  DrillDesignProgress,
} from '../types/state';
import {
  evaluateRubricFromTranscript,
  runDesignTurn,
} from '../engine/designInterviewer';
import {
  buildCopyableDesignCritiquePrompt,
  callGeminiText,
  redactApiKey,
} from '../engine/geminiClient';
import { pauseTimer, resumeTimer, startTimer } from '../storage/progressStore';
import { useWallClockTimer } from '../hooks/useWallClockTimer';
import { ArchitectureDiagramView } from './ArchitectureDiagramView';
import { PythonEditor } from './PythonEditor';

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

const STAGE_SHORT_LABELS = [
  '1. Scope & Math',
  '2. High-Level & Python APIs',
  '3. Deep Dive',
  '4. Wrap-Up',
];

export const DesignSession: React.FC<DesignSessionProps> = ({
  problem,
  progress,
  drillProgressMap,
  settings,
  onUpdateProgress,
  onUpdateDrillProgress,
  onBack,
}) => {
  const [replyDraft, setReplyDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [copiedSchema, setCopiedSchema] = useState(false);
  const [copiedCritique, setCopiedCritique] = useState(false);
  const [isAskingGemini, setIsAskingGemini] = useState(false);
  const [geminiError, setGeminiError] = useState<string | null>(null);
  const [drillChecks, setDrillChecks] = useState<Record<string, boolean>>({});

  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);

  useEffect(() => {
    setReplyDraft('');
    setGeminiError(null);
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
      setIsListening(false);
    };
  }, [problem.id]);

  // Smooth scroll transcript to newest turn
  useEffect(() => {
    if (progress.phase === 'sprint') {
      transcriptEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
    }
  }, [progress.transcript.length, progress.phase]);

  const handleFinishSprint = useCallback(() => {
    const now = Date.now();
    onUpdateProgress((prev) => {
      const autoRubric = evaluateRubricFromTranscript(problem, prev.transcript);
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
  }, [onUpdateProgress, problem]);

  const timerSnapshot = useWallClockTimer(
    progress.timer,
    progress.phase === 'sprint',
    handleFinishSprint,
  );

  const handleStartSprint = (): void => {
    const now = Date.now();
    const stage1 = problem.stages[0];
    onUpdateProgress((prev) => {
      const seededTranscript: ChatTurn[] =
        prev.transcript.length > 0
          ? prev.transcript
          : [
              {
                id: `turn-opening-${now}`,
                role: 'interviewer',
                stage: stage1.stage,
                text: stage1.interviewerOpening,
                timestampMs: now,
                source: 'curated',
              },
            ];
      return {
        ...prev,
        phase: 'sprint',
        timer: startTimer(prev.timer, now),
        transcript: seededTranscript,
      };
    });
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

  const clampedStageIdx = Math.max(
    0,
    Math.min(progress.currentStageIndex, problem.stages.length - 1),
  );
  const currentStage = problem.stages[clampedStageIdx];

  const handleInsertChip = (template: string): void => {
    setReplyDraft((prev) => {
      const prefix = prev.trim().length > 0 ? `${prev.trimEnd()}\n` : '';
      return `${prefix}${template}`;
    });
    textareaRef.current?.focus();
  };

  const handleToggleVoice = (): void => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      setIsListening(false);
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.lang = 'en-US';
      recognition.interimResults = false;
      recognition.continuous = false;
      recognition.onresult = (event) => {
        const spoken = event.results?.[0]?.[0]?.transcript?.trim();
        if (spoken) {
          setReplyDraft((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
        }
      };
      recognition.onerror = () => {
        setIsListening(false);
      };
      recognition.onend = () => {
        setIsListening(false);
      };
      recognitionRef.current = recognition;
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleSendReply = async (): Promise<void> => {
    const trimmed = replyDraft.trim();
    if (!trimmed || isSending) return;

    setIsSending(true);
    setReplyDraft('');

    const now = Date.now();
    const candidateTurn: ChatTurn = {
      id: `candidate-${now}`,
      role: 'candidate',
      stage: currentStage.stage,
      text: trimmed,
      timestampMs: now,
    };

    const transcriptWithCandidate = [...progress.transcript, candidateTurn];

    onUpdateProgress((prev) => ({
      ...prev,
      transcript: [...prev.transcript, candidateTurn],
    }));

    try {
      const result = await runDesignTurn(
        problem,
        clampedStageIdx,
        transcriptWithCandidate,
        trimmed,
        settings,
      );

      const nextStage =
        problem.stages[
          Math.max(0, Math.min(result.nextStageIndex, problem.stages.length - 1))
        ];

      const interviewerTurn: ChatTurn = {
        id: `interviewer-${Date.now()}`,
        role: 'interviewer',
        stage: nextStage.stage,
        text: result.reply,
        timestampMs: Date.now(),
        source: result.source,
      };

      onUpdateProgress((prev) => ({
        ...prev,
        currentStageIndex: result.nextStageIndex,
        transcript: [...prev.transcript, interviewerTurn],
        checkedRubricIds: Array.from(
          new Set([...prev.checkedRubricIds, ...result.rubric.hitIds]),
        ),
      }));
    } finally {
      setIsSending(false);
    }
  };

  const handleAskGeminiDesignCritique = async (): Promise<void> => {
    if (!settings.geminiApiKey.trim() || isAskingGemini) return;
    setIsAskingGemini(true);
    setGeminiError(null);
    try {
      const systemInstruction =
        'You are a pragmatic Anthropic Staff+ Safeguards & Evals System Design interviewer grading a mock design interview. Be crisp, direct, and actionable (under 240 words). Use clear bullets covering strengths, top Staff+ gaps, and one concrete improvement.';
      const userPrompt = buildCopyableDesignCritiquePrompt(
        problem,
        progress.transcript,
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
    const ok = await copyText(
      buildCopyableDesignCritiquePrompt(problem, progress.transcript),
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
                <span className="badge badge-neutral">{problem.sourceTag}</span>
                <span className="badge badge-neutral">{problem.bookAnchor}</span>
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

            {problem.contextNotes.length > 0 && (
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
                  Baseline Scale & Context
                </h2>
                <ul
                  style={{
                    margin: 0,
                    paddingLeft: 20,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    fontSize: 14.5,
                    color: 'var(--ink-secondary)',
                  }}
                >
                  {problem.contextNotes.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              </div>
            )}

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
                <span>Start 30-Min Design Sprint</span>
              </button>
              <p
                style={{
                  margin: 0,
                  textAlign: 'center',
                  fontSize: 13,
                  color: 'var(--ink-muted)',
                }}
              >
                Interactive 4-stage Alex Xu interview • works 100% offline or with live
                Gemini.
              </p>
            </div>
          </article>
        </main>
      </div>
    );
  }

  // =========================================================================
  // PHASE 2: 30-MIN CONVERSATIONAL STAFF+ INTERVIEW
  // =========================================================================
  if (progress.phase === 'sprint') {
    return (
      <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
        <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>

        {/* Sticky Top Bar */}
        <header className="sticky-topbar">
          <div className="sticky-topbar-inner" style={{ maxWidth: 820 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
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
                Day {problem.day} Design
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
                  data-testid="design-timer-display"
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
                data-testid="submit-design-early"
                onClick={handleFinishSprint}
                style={{ padding: '0 12px', fontSize: 13 }}
              >
                End & See Answer
              </button>
            </div>
          </div>
        </header>

        {/* Clean 4-Dot Alex Xu Stage Progress Bar */}
        <div
          style={{
            borderBottom: '1px solid var(--border)',
            backgroundColor: 'var(--surface)',
            padding: '10px 16px',
          }}
        >
          <div
            style={{
              maxWidth: 820,
              margin: '0 auto',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              overflowX: 'auto',
            }}
            aria-label="Alex Xu 4-stage interview progress"
          >
            {problem.stages.map((st, idx) => {
              const isCurrent = idx === clampedStageIdx;
              const isPast = idx < clampedStageIdx;
              return (
                <div
                  key={st.stage}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 10px',
                    borderRadius: 999,
                    flexShrink: 0,
                    fontSize: 12,
                    fontWeight: isCurrent ? 700 : 600,
                    backgroundColor: isCurrent
                      ? 'var(--accent-soft)'
                      : isPast
                        ? 'var(--sage-soft)'
                        : 'var(--bg-subtle)',
                    color: isCurrent
                      ? 'var(--accent)'
                      : isPast
                        ? 'var(--sage)'
                        : 'var(--ink-muted)',
                    border: isCurrent
                      ? '1px solid var(--accent-border)'
                      : '1px solid transparent',
                  }}
                >
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      backgroundColor: isCurrent
                        ? 'var(--accent)'
                        : isPast
                          ? 'var(--sage)'
                          : '#C5BFB4',
                    }}
                  />
                  <span>{STAGE_SHORT_LABELS[idx] ?? st.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Chat Transcript */}
        <main className="design-sprint-shell">
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              paddingBottom: 24,
              flex: 1,
            }}
          >
            {progress.transcript.map((turn) => {
              const isInterviewer = turn.role === 'interviewer';
              return (
                <div
                  key={turn.id}
                  className={`chat-bubble ${
                    isInterviewer
                      ? 'chat-bubble-interviewer'
                      : 'chat-bubble-candidate'
                  }`}
                >
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      marginBottom: 6,
                      fontSize: 11.5,
                      fontWeight: 700,
                      color: isInterviewer ? 'var(--accent)' : 'var(--ink-muted)',
                    }}
                  >
                    <span>
                      {isInterviewer ? 'Interviewer (Staff+ Safeguards)' : 'You (Candidate)'}
                    </span>
                    {isInterviewer && turn.source && (
                      <span
                        className="badge badge-neutral"
                        style={{ padding: '2px 8px', fontSize: 10.5 }}
                      >
                        {turn.source === 'gemini' ? 'Live Gemini' : 'Curated Staff+'}
                      </span>
                    )}
                  </div>
                  <div>{turn.text}</div>
                </div>
              );
            })}

            {isSending && (
              <div
                className="chat-bubble chat-bubble-interviewer"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}
              >
                <Loader2
                  size={15}
                  color="var(--accent)"
                  aria-hidden="true"
                  style={{ animation: 'spin 1s linear infinite' }}
                />
                <span style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                  Interviewer is weighing your trade-offs…
                </span>
              </div>
            )}

            <div ref={transcriptEndRef} />
          </div>
        </main>

        {/* Sticky Bottom Composer */}
        <div className="design-composer-wrap">
          <div className="design-composer-inner">
            {/* Stage Quick Chips */}
            {currentStage.quickChips.length > 0 && (
              <div className="scroll-strip" style={{ padding: '2px 0' }}>
                {currentStage.quickChips.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => handleInsertChip(chip.template)}
                    style={{
                      minHeight: 44,
                      padding: '0 13px',
                      fontSize: 12.5,
                      borderRadius: 999,
                      flexShrink: 0,
                    }}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
              <textarea
                ref={textareaRef}
                className="field-textarea"
                rows={2}
                value={replyDraft}
                onChange={(e) => setReplyDraft(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void handleSendReply();
                  }
                }}
                placeholder={`Reply to ${currentStage.label}… (Ctrl/⌘+Enter to send)`}
                aria-label="Your system design interview response"
                style={{ flex: 1, minHeight: 52, maxHeight: 160 }}
              />

              {speechSupported && (
                <button
                  type="button"
                  className={`btn ${isListening ? 'btn-danger' : 'btn-secondary'}`}
                  onClick={handleToggleVoice}
                  aria-label={isListening ? 'Stop voice dictation' : 'Start voice dictation'}
                  style={{ padding: 0, width: 48, height: 48, flexShrink: 0 }}
                >
                  {isListening ? <MicOff size={18} /> : <Mic size={18} />}
                </button>
              )}

              <button
                type="button"
                className="btn btn-primary"
                data-testid="send-design-reply"
                disabled={!replyDraft.trim() || isSending}
                onClick={() => void handleSendReply()}
                style={{ minHeight: 48, padding: '0 16px', flexShrink: 0 }}
              >
                <Send size={16} aria-hidden="true" />
                <span>Send</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // PHASE 3: PERFECT ANSWER + RUBRIC SCORECARD + 2 SIMILAR DESIGN DRILLS
  // =========================================================================
  const autoRubric = evaluateRubricFromTranscript(problem, progress.transcript);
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
        <div className="sticky-topbar-inner" style={{ maxWidth: 960 }}>
          <button type="button" className="btn btn-ghost" onClick={onBack}>
            <ArrowLeft size={17} aria-hidden="true" />
            <span>Dashboard</span>
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="badge badge-sage">
              {hitCount}/{problem.rubric.length} Rubric Hit
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                onUpdateProgress((prev) => ({ ...prev, phase: 'sprint' }))
              }
              style={{ fontSize: 13, padding: '0 12px' }}
            >
              Back to Interview
            </button>
          </div>
        </div>
      </header>

      <main className="app-shell" style={{ maxWidth: 960 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
              <span className="badge badge-terracotta">
                Day {problem.day} • Staff+ Design Debrief
              </span>
              <span className="badge badge-neutral">{problem.bookAnchor}</span>
            </div>
            <h1 className="font-display" style={{ fontSize: 'clamp(21px, 4.5vw, 27px)' }}>
              {problem.title}
            </h1>
          </div>

          {/* 1. Staff+ Rubric Scorecard */}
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
                  Auto-scored from your transcript ({autoRubric.score}/{autoRubric.total} detected) — tap any row to self-adjust.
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

          {/* 2. Architecture Flow Diagram */}
          <ArchitectureDiagramView
            diagram={problem.perfectAnswer.architecture}
            title={`Reference Architecture — ${problem.title}`}
          />

          {/* 3. Alex Xu Vol. 2 4-Step Perfect Answer */}
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <h2 className="font-display" style={{ fontSize: 19 }}>
              Alex Xu Vol. 2 — 4-Step Perfect Answer
            </h2>

            <div>
              <h3 style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--accent)', marginBottom: 8 }}>
                Step 1 • Scope & Back-of-the-Envelope Math
              </h3>
              <ul style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14.5 }}>
                {problem.perfectAnswer.step1ScopeAndMath.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>

            <div>
              <h3 style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--accent)', marginBottom: 8 }}>
                Step 2 • High-Level Architecture & Python 3 APIs / Schema
              </h3>
              <p style={{ margin: '0 0 12px', fontSize: 14.5, lineHeight: 1.65 }}>
                {problem.perfectAnswer.step2HighLevelSummary}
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
                showQuickKeys={false}
                minHeight={180}
                ariaLabel="Reference Python API and data schema"
              />
            </div>

            <div>
              <h3 style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--accent)', marginBottom: 8 }}>
                Step 3 • Deep-Dive Trade-Offs
              </h3>
              <ul style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14.5 }}>
                {problem.perfectAnswer.step3DeepDiveTradeoffs.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>

            <div>
              <h3 style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--accent)', marginBottom: 8 }}>
                Step 4 • Wrap-Up Mind-Map
              </h3>
              <ul style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14.5 }}>
                {problem.perfectAnswer.step4WrapUpMindMap.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>
          </section>

          {/* 4. AI Design Critique Box */}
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

          {/* 5. Reinforce This Pattern: 2 Similar Design Drills */}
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
                      <span className="badge badge-neutral">Twist: {drill.twist}</span>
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
                  <p style={{ margin: 0, fontSize: 14.5 }}>{drill.prompt}</p>

                  <div
                    style={{
                      padding: '10px 14px',
                      borderRadius: 10,
                      backgroundColor: '#f6f2ea',
                      border: '1px solid #e6dfd2',
                      fontSize: 13.5,
                    }}
                  >
                    <strong>Interviewer Follow-Up:</strong> {drill.interviewerPrompt}
                  </div>

                  <div>
                    <label
                      htmlFor={`drill-notes-${drill.id}`}
                      style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--ink-secondary)', marginBottom: 6 }}
                    >
                      Your Scratchpad Notes (QPS Math, APIs, Trade-offs)
                    </label>
                    <textarea
                      id={`drill-notes-${drill.id}`}
                      className="field-textarea"
                      rows={3}
                      value={state.notes}
                      onChange={(e) =>
                        onUpdateDrillProgress(drill.id, (prev) => ({
                          ...prev,
                          notes: e.target.value,
                        }))
                      }
                      placeholder="Jot down your back-of-the-envelope numbers, schema, and failure modes…"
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
                      <p style={{ margin: 0, fontSize: 14 }}>{drill.perfectAnswer.summary}</p>
                      <div>
                        <strong style={{ fontSize: 13 }}>QPS & Capacity Math:</strong>
                        <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 13.5 }}>
                          {drill.perfectAnswer.qpsMath.map((m, mIdx) => (
                            <li key={mIdx}>{m}</li>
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
                            <li key={tIdx}>{t}</li>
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
