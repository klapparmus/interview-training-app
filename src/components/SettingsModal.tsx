import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  History,
  KeyRound,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { DaySummary } from '../types/curriculum';
import type { AppSettings, PersistedProgressState } from '../types/state';
import { GEMINI_MODEL_OPTIONS } from '../engine/geminiClient';
import {
  countCompletedSessions,
  encodeProgressTransferToken,
  exportProgressJson,
  importProgressFromText,
  importProgressJson,
  toLocalDateString,
} from '../storage/progressStore';

export interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  summaries: DaySummary[];
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => void;
  progress: PersistedProgressState;
  onImportProgress: (next: PersistedProgressState) => void;
  onMergeProgress: (incoming: PersistedProgressState) => void;
  onMarkDaysThrough: (throughDay: number) => void;
  onToggleDaySession: (day: number, kind: 'coding' | 'design') => void;
  onResetProgress: () => void;
  initialSection?: 'default' | 'restore';
  canInstallApp?: boolean;
  onInstallApp?: () => void;
}

async function copyTextSafe(text: string): Promise<boolean> {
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

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  summaries,
  settings,
  onSaveSettings,
  progress,
  onImportProgress,
  onMergeProgress,
  onMarkDaysThrough,
  onToggleDaySession,
  onResetProgress,
  initialSection = 'default',
  canInstallApp = false,
  onInstallApp,
}) => {
  const [apiKeyDraft, setApiKeyDraft] = useState(settings.geminiApiKey);
  const [modelDraft, setModelDraft] = useState(settings.geminiModel);
  const [showKey, setShowKey] = useState(false);
  const [keyStatus, setKeyStatus] = useState<string | null>(null);
  const [throughDay, setThroughDay] = useState<number>(1);
  const [showIndividualDays, setShowIndividualDays] = useState(false);
  const [restoreFeedback, setRestoreFeedback] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [pasteCodeDraft, setPasteCodeDraft] = useState('');
  const [backupFeedback, setBackupFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const restoreSectionRef = useRef<HTMLDivElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    setApiKeyDraft(settings.geminiApiKey);
    setModelDraft(settings.geminiModel);
    setShowKey(false);
    setKeyStatus(null);
    setThroughDay(Math.min(30, Math.max(1, progress.activeDay)));
    setShowIndividualDays(false);
    setRestoreFeedback(null);
    setCopiedCode(false);
    setPasteCodeDraft('');
    setBackupFeedback(null);
    setConfirmReset(false);
  }, [isOpen, settings.geminiApiKey, settings.geminiModel, progress.activeDay]);

  useEffect(() => {
    if (!isOpen) return;
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    if (initialSection === 'restore') {
      restoreSectionRef.current?.scrollIntoView?.({ block: 'start' });
    }
    closeButtonRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      restoreFocusRef.current?.focus?.();
    };
  }, [isOpen, initialSection, onClose]);

  if (!isOpen) return null;

  const counts = countCompletedSessions(progress);

  const handleMarkDaysDone = (): void => {
    onMarkDaysThrough(throughDay);
    const nextDay = Math.min(30, throughDay + 1);
    setRestoreFeedback(
      throughDay === 1
        ? 'Marked Day 1 complete and moved you to Day 2. Saved safely on this device.'
        : throughDay < 30
          ? `Marked Days 1–${throughDay} complete and moved you to Day ${nextDay}. Saved safely on this device.`
          : 'Marked all 30 days complete. Saved safely on this device.',
    );
  };

  const handleCopyProgressCode = async (): Promise<void> => {
    try {
      const code = encodeProgressTransferToken(progress);
      const ok = await copyTextSafe(code);
      if (ok) {
        setCopiedCode(true);
        setBackupFeedback({
          kind: 'success',
          text: 'Backup code copied! Paste it into Notes or into the app on another link or device. Your Gemini API key is never included.',
        });
        window.setTimeout(() => setCopiedCode(false), 2500);
      } else {
        setBackupFeedback({
          kind: 'error',
          text: 'Could not copy automatically. Use Export Progress JSON below instead.',
        });
      }
    } catch {
      setBackupFeedback({
        kind: 'error',
        text: 'Unable to create a backup code in this browser context.',
      });
    }
  };

  const handleApplyPastedCode = (): void => {
    const result = importProgressFromText(pasteCodeDraft);
    if (!result.ok) {
      setBackupFeedback({ kind: 'error', text: result.error });
      return;
    }
    onMergeProgress(result.progress);
    const importedCounts = countCompletedSessions(result.progress);
    setPasteCodeDraft('');
    setBackupFeedback({
      kind: 'success',
      text: `Progress restored & merged (${importedCounts.total}/60 core sessions, Day ${result.progress.activeDay}). Saved safely on this device.`,
    });
  };

  const handleSaveGemini = (e: React.FormEvent): void => {
    e.preventDefault();
    const cleaned: AppSettings = {
      geminiApiKey: apiKeyDraft.trim(),
      geminiModel: modelDraft || 'gemini-2.5-flash',
    };
    onSaveSettings(cleaned);
    setKeyStatus(
      cleaned.geminiApiKey
        ? 'Gemini settings saved on this device.'
        : 'Model preference saved (running in offline curated mode).',
    );
  };

  const handleClearKey = (): void => {
    setApiKeyDraft('');
    onSaveSettings({
      geminiApiKey: '',
      geminiModel: modelDraft || 'gemini-2.5-flash',
    });
    setKeyStatus('API key cleared from this device.');
  };

  const handleExport = (): void => {
    try {
      const json = exportProgressJson(progress);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `interview-coach-progress-${toLocalDateString()}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setBackupFeedback({
        kind: 'success',
        text: 'Backup exported (your Gemini API key was excluded for safety).',
      });
    } catch {
      setBackupFeedback({
        kind: 'error',
        text: 'Unable to export backup in this browser context.',
      });
    }
  };

  const handleImportFile = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const raw = await file.text();
      const result = importProgressJson(raw);
      if (!result.ok) {
        setBackupFeedback({ kind: 'error', text: result.error });
        return;
      }
      onImportProgress(result.progress);
      setBackupFeedback({
        kind: 'success',
        text: `Imported progress successfully (Day ${result.progress.activeDay}, ${result.progress.activeDates.length} active day(s)).`,
      });
    } catch {
      setBackupFeedback({
        kind: 'error',
        text: 'Could not read the selected file.',
      });
    }
  };

  const handleConfirmReset = (): void => {
    onResetProgress();
    setConfirmReset(false);
    setRestoreFeedback(null);
    setBackupFeedback({
      kind: 'success',
      text: 'All 30-day progress has been reset to Day 1.',
    });
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        data-testid="settings-modal"
        className="modal-panel"
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 18,
          }}
        >
          <div>
            <h2
              id="settings-modal-title"
              className="font-display"
              style={{ fontSize: 21, lineHeight: 1.3 }}
            >
              Settings &amp; Progress Recovery
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--ink-muted)' }}>
              100% private on your device — works offline without any account.
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="btn btn-ghost"
            aria-label="Close settings"
            onClick={onClose}
            style={{ padding: 0, width: 44, height: 44 }}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Section 1: Restore Completed Days */}
          <div
            ref={restoreSectionRef}
            data-testid="restore-days-section"
            className="card"
            style={{
              padding: 18,
              borderColor:
                initialSection === 'restore' ? 'var(--accent-border)' : undefined,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
                marginBottom: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <History size={17} color="var(--accent)" aria-hidden="true" />
                <h3 style={{ fontSize: 15.5, fontWeight: 700 }}>
                  Restore Completed Days
                </h3>
              </div>
              <span className="badge badge-neutral font-mono">
                {counts.total}/60 done
              </span>
            </div>

            <p
              style={{
                margin: '0 0 12px',
                fontSize: 13,
                lineHeight: 1.55,
                color: 'var(--ink-secondary)',
              }}
            >
              Switched web links, installed the app fresh, or changed phones?
              Quickly mark the days you already finished so you can pick up
              right where you left off.
            </p>

            <label
              htmlFor="restore-through-day-select"
              style={{
                display: 'block',
                fontSize: 12.5,
                fontWeight: 600,
                color: 'var(--ink-secondary)',
                marginBottom: 6,
              }}
            >
              Mark completed from Day 1 through:
            </label>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 10,
                alignItems: 'stretch',
              }}
            >
              <select
                id="restore-through-day-select"
                data-testid="restore-through-day-select"
                className="field-select"
                value={throughDay}
                onChange={(e) => setThroughDay(Number(e.target.value))}
                style={{ flex: '1 1 130px', minWidth: 120 }}
              >
                {Array.from({ length: 30 }, (_, idx) => idx + 1).map((day) => (
                  <option key={day} value={day}>
                    Day {day}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-primary"
                data-testid="mark-days-done-btn"
                onClick={handleMarkDaysDone}
                style={{ flex: '1 1 160px' }}
              >
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>
                  {throughDay === 1
                    ? 'Mark Day 1 Done'
                    : `Mark Days 1–${throughDay} Done`}
                </span>
              </button>
            </div>

            {restoreFeedback && (
              <div
                role="status"
                data-testid="restore-days-feedback"
                style={{
                  marginTop: 12,
                  padding: '10px 12px',
                  borderRadius: 10,
                  fontSize: 13,
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  backgroundColor: 'var(--sage-soft)',
                  color: 'var(--sage)',
                }}
              >
                <CheckCircle2
                  size={16}
                  aria-hidden="true"
                  style={{ marginTop: 2, flexShrink: 0 }}
                />
                <span>{restoreFeedback}</span>
              </div>
            )}

            <div style={{ marginTop: 12 }}>
              <button
                type="button"
                className="btn btn-secondary btn-full"
                data-testid="toggle-individual-days-btn"
                aria-expanded={showIndividualDays}
                onClick={() => setShowIndividualDays((prev) => !prev)}
                style={{ justifyContent: 'space-between' }}
              >
                <span>Pick individual days (1–30)</span>
                {showIndividualDays ? (
                  <ChevronUp size={16} aria-hidden="true" />
                ) : (
                  <ChevronDown size={16} aria-hidden="true" />
                )}
              </button>
            </div>

            {showIndividualDays && (
              <div
                data-testid="individual-days-list"
                style={{
                  marginTop: 10,
                  maxHeight: 260,
                  overflowY: 'auto',
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 8,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  backgroundColor: 'var(--bg)',
                }}
              >
                {summaries.map((item) => {
                  const key = `day-${item.day}`;
                  const cDone = Boolean(progress.coding[key]?.completedAtMs);
                  const dDone = Boolean(progress.design[key]?.completedAtMs);
                  return (
                    <div
                      key={item.day}
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '8px 10px',
                        borderRadius: 10,
                        backgroundColor: 'var(--surface)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      <div
                        style={{
                          minWidth: 0,
                          flex: '1 1 130px',
                          fontSize: 13,
                          fontWeight: 600,
                          color: 'var(--ink)',
                        }}
                      >
                        Day {item.day}
                        <span
                          style={{
                            fontWeight: 400,
                            color: 'var(--ink-muted)',
                          }}
                        >
                          {' '}
                          • {item.theme}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                        <button
                          type="button"
                          data-testid={`toggle-day-${item.day}-coding`}
                          aria-pressed={cDone}
                          onClick={() => onToggleDaySession(item.day, 'coding')}
                          style={{
                            minHeight: 44,
                            padding: '0 10px',
                            borderRadius: 9,
                            border: cDone
                              ? '1px solid var(--sage-border)'
                              : '1px solid var(--border-strong)',
                            backgroundColor: cDone
                              ? 'var(--sage-soft)'
                              : 'var(--surface)',
                            color: cDone ? 'var(--sage)' : 'var(--ink-secondary)',
                            fontSize: 12.5,
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            cursor: 'pointer',
                          }}
                        >
                          {cDone && <Check size={13} aria-hidden="true" />}
                          <span>Coding</span>
                        </button>
                        <button
                          type="button"
                          data-testid={`toggle-day-${item.day}-design`}
                          aria-pressed={dDone}
                          onClick={() => onToggleDaySession(item.day, 'design')}
                          style={{
                            minHeight: 44,
                            padding: '0 10px',
                            borderRadius: 9,
                            border: dDone
                              ? '1px solid var(--sage-border)'
                              : '1px solid var(--border-strong)',
                            backgroundColor: dDone
                              ? 'var(--sage-soft)'
                              : 'var(--surface)',
                            color: dDone ? 'var(--sage)' : 'var(--ink-secondary)',
                            fontSize: 12.5,
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            cursor: 'pointer',
                          }}
                        >
                          {dDone && <Check size={13} aria-hidden="true" />}
                          <span>Design</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div
              style={{
                marginTop: 12,
                display: 'flex',
                alignItems: 'flex-start',
                gap: 7,
                fontSize: 12.5,
                color: 'var(--ink-muted)',
                lineHeight: 1.45,
              }}
            >
              <ShieldCheck
                size={15}
                color="var(--sage)"
                aria-hidden="true"
                style={{ marginTop: 2, flexShrink: 0 }}
              />
              <span>
                Your progress is saved automatically in two places on this
                device so it stays safe between visits.
              </span>
            </div>
          </div>

          {/* Section 2: Move & Back Up Progress */}
          <div
            className="card"
            data-testid="transfer-code-section"
            style={{ padding: 18 }}
          >
            <h3 style={{ fontSize: 15.5, fontWeight: 700, marginBottom: 6 }}>
              Move &amp; Back Up Progress (Phone ↔ Laptop)
            </h3>
            <p
              style={{
                margin: '0 0 12px',
                fontSize: 13,
                lineHeight: 1.55,
                color: 'var(--ink-secondary)',
              }}
            >
              Copy a backup code to carry your completed days, code drafts, and
              design notes across links, browsers, or devices — or use a JSON
              file. Your Gemini API key is never included.
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
              <button
                type="button"
                className="btn btn-primary"
                data-testid="copy-progress-code-btn"
                onClick={() => void handleCopyProgressCode()}
              >
                {copiedCode ? (
                  <>
                    <Check size={16} aria-hidden="true" />
                    <span>Backup Code Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy size={16} aria-hidden="true" />
                    <span>Copy Backup Code</span>
                  </>
                )}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleExport}
              >
                <Download size={16} aria-hidden="true" />
                <span>Export Progress JSON</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={16} aria-hidden="true" />
                <span>Import Progress JSON</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportFile}
                style={{ display: 'none' }}
                aria-label="Import progress JSON file"
              />
            </div>

            <label
              htmlFor="paste-progress-code-input"
              style={{
                display: 'block',
                fontSize: 12.5,
                fontWeight: 600,
                color: 'var(--ink-secondary)',
                marginBottom: 6,
              }}
            >
              Paste a backup code or transfer link to restore:
            </label>
            <textarea
              id="paste-progress-code-input"
              data-testid="paste-progress-code-input"
              className="field-input font-mono"
              rows={3}
              value={pasteCodeDraft}
              onChange={(e) => setPasteCodeDraft(e.target.value)}
              placeholder="Paste code starting with IC1:... or a transfer link"
              spellCheck={false}
              style={{
                fontSize: 12.5,
                lineHeight: 1.45,
                resize: 'vertical',
                marginBottom: 10,
              }}
            />
            <button
              type="button"
              className="btn btn-secondary"
              data-testid="apply-progress-code-btn"
              onClick={handleApplyPastedCode}
              disabled={!pasteCodeDraft.trim()}
            >
              <Upload size={16} aria-hidden="true" />
              <span>Restore from Code</span>
            </button>

            {backupFeedback && (
              <div
                role="status"
                data-testid="backup-feedback"
                style={{
                  marginTop: 12,
                  padding: '10px 12px',
                  borderRadius: 10,
                  fontSize: 13,
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  backgroundColor:
                    backupFeedback.kind === 'success'
                      ? 'var(--sage-soft)'
                      : 'var(--coral-soft)',
                  color:
                    backupFeedback.kind === 'success'
                      ? 'var(--sage)'
                      : 'var(--coral)',
                }}
              >
                {backupFeedback.kind === 'success' ? (
                  <CheckCircle2
                    size={16}
                    aria-hidden="true"
                    style={{ marginTop: 2, flexShrink: 0 }}
                  />
                ) : (
                  <AlertTriangle
                    size={16}
                    aria-hidden="true"
                    style={{ marginTop: 2, flexShrink: 0 }}
                  />
                )}
                <span>{backupFeedback.text}</span>
              </div>
            )}
          </div>

          {/* Section 3: Google Gemini AI */}
          <form className="card" onSubmit={handleSaveGemini} style={{ padding: 18 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginBottom: 8,
              }}
            >
              <KeyRound size={17} color="var(--accent)" aria-hidden="true" />
              <h3 style={{ fontSize: 15.5, fontWeight: 700 }}>
                Google Gemini AI (Optional)
              </h3>
            </div>
            <p
              style={{
                margin: '0 0 14px',
                fontSize: 13,
                lineHeight: 1.55,
                color: 'var(--ink-secondary)',
              }}
            >
              Stored only on your device, sent directly to the Google Gemini
              API, and never included in backups or transfer codes. Leave blank
              to use the built-in offline coach.
            </p>

            <label
              htmlFor="gemini-api-key-input"
              style={{
                display: 'block',
                fontSize: 12.5,
                fontWeight: 600,
                color: 'var(--ink-secondary)',
                marginBottom: 6,
              }}
            >
              Gemini API Key
            </label>
            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              <input
                id="gemini-api-key-input"
                type={showKey ? 'text' : 'password'}
                className="field-input font-mono"
                value={apiKeyDraft}
                onChange={(e) => setApiKeyDraft(e.target.value)}
                placeholder="AIza..."
                autoComplete="off"
                spellCheck={false}
                style={{ fontSize: 14 }}
              />
              <button
                type="button"
                className="btn btn-secondary"
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                onClick={() => setShowKey((prev) => !prev)}
                style={{ padding: '0 12px', flexShrink: 0 }}
              >
                {showKey ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>

            <label
              htmlFor="gemini-model-select"
              style={{
                display: 'block',
                fontSize: 12.5,
                fontWeight: 600,
                color: 'var(--ink-secondary)',
                marginBottom: 6,
              }}
            >
              Preferred Gemini Model
            </label>
            <select
              id="gemini-model-select"
              className="field-select"
              value={modelDraft}
              onChange={(e) => setModelDraft(e.target.value)}
              style={{ marginBottom: 14 }}
            >
              {GEMINI_MODEL_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button type="submit" className="btn btn-primary">
                Save Settings
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleClearKey}
                disabled={!apiKeyDraft && !settings.geminiApiKey}
              >
                Clear Key
              </button>
            </div>

            {keyStatus && (
              <p
                role="status"
                style={{
                  margin: '10px 0 0',
                  fontSize: 13,
                  color: 'var(--sage)',
                  fontWeight: 600,
                }}
              >
                {keyStatus}
              </p>
            )}
          </form>

          {/* Section 4: Install on Phone Home Screen */}
          <div className="card-subtle" style={{ padding: 16 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginBottom: 6,
              }}
            >
              <Smartphone size={16} color="var(--ink-secondary)" aria-hidden="true" />
              <h3 style={{ fontSize: 14.5, fontWeight: 700 }}>
                Install on Phone Home Screen
              </h3>
            </div>
            <p style={{ margin: '0 0 4px', fontSize: 13, color: 'var(--ink-secondary)' }}>
              <strong>iOS Safari:</strong> Tap <strong>Share</strong> →{' '}
              <strong>Add to Home Screen</strong> for a full-screen offline app.
            </p>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-secondary)' }}>
              <strong>Android Chrome:</strong> Tap <strong>Menu (⋮)</strong> →{' '}
              <strong>Install App</strong>.
            </p>
            {canInstallApp && onInstallApp && (
              <div style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    onClose();
                    onInstallApp();
                  }}
                >
                  <Download size={16} aria-hidden="true" />
                  <span>Install App</span>
                </button>
              </div>
            )}
          </div>

          {/* Section 5: Danger Zone */}
          <div
            className="card"
            style={{
              padding: 18,
              borderColor: 'var(--coral-border)',
              backgroundColor: '#fffdfc',
            }}
          >
            <h3
              style={{
                fontSize: 14.5,
                fontWeight: 700,
                color: 'var(--coral)',
                marginBottom: 8,
              }}
            >
              Danger Zone
            </h3>
            {!confirmReset ? (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => setConfirmReset(true)}
              >
                <Trash2 size={16} aria-hidden="true" />
                <span>Reset All 30-Day Progress</span>
              </button>
            ) : (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  padding: 12,
                  borderRadius: 10,
                  backgroundColor: 'var(--coral-soft)',
                }}
              >
                <p
                  style={{
                    margin: 0,
                    fontSize: 13.5,
                    fontWeight: 600,
                    color: 'var(--coral)',
                  }}
                >
                  Reset all 30-day progress? Copy a backup code or export a file
                  first.
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <button
                    type="button"
                    className="btn btn-danger-solid"
                    onClick={handleConfirmReset}
                  >
                    Yes, Reset Progress
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setConfirmReset(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SettingsModal;
