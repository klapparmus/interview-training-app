import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AppSettings, PersistedProgressState } from '../types/state';
import { GEMINI_MODEL_OPTIONS } from '../engine/geminiClient';
import {
  exportProgressJson,
  importProgressJson,
  toLocalDateString,
} from '../storage/progressStore';

export interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => void;
  progress: PersistedProgressState;
  onImportProgress: (next: PersistedProgressState) => void;
  onResetProgress: () => void;
  canInstallApp?: boolean;
  onInstallApp?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onSaveSettings,
  progress,
  onImportProgress,
  onResetProgress,
  canInstallApp = false,
  onInstallApp,
}) => {
  const [apiKeyDraft, setApiKeyDraft] = useState(settings.geminiApiKey);
  const [modelDraft, setModelDraft] = useState(settings.geminiModel);
  const [showKey, setShowKey] = useState(false);
  const [keyStatus, setKeyStatus] = useState<string | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setApiKeyDraft(settings.geminiApiKey);
    setModelDraft(settings.geminiModel);
    setShowKey(false);
    setKeyStatus(null);
    setBackupFeedback(null);
    setConfirmReset(false);
  }, [isOpen, settings.geminiApiKey, settings.geminiModel]);

  useEffect(() => {
    if (!isOpen) return;
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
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
  }, [isOpen, onClose]);

  if (!isOpen) return null;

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
              Settings & Backup
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--ink-muted)' }}>
              100% local-first — works offline without any account or API key.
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
          {/* Section 1: Google Gemini AI */}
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
              Stored only on your device in localStorage, sent directly to Google
              Gemini API, and never included in Progress JSON exports. Leave blank to
              use the curated offline Staff+ interviewer.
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

          {/* Section 2: Progress Backup */}
          <div className="card" style={{ padding: 18 }}>
            <h3 style={{ fontSize: 15.5, fontWeight: 700, marginBottom: 6 }}>
              Progress Backup (Phone ↔ Laptop)
            </h3>
            <p
              style={{
                margin: '0 0 14px',
                fontSize: 13,
                color: 'var(--ink-secondary)',
              }}
            >
              Move your 30-day progress, code drafts, and streaks between devices
              using a portable JSON file. API keys are never exported.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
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

            {backupFeedback && (
              <div
                role="status"
                style={{
                  marginTop: 12,
                  padding: '10px 12px',
                  borderRadius: 10,
                  fontSize: 13,
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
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
                  <CheckCircle2 size={16} aria-hidden="true" />
                ) : (
                  <AlertTriangle size={16} aria-hidden="true" />
                )}
                <span>{backupFeedback.text}</span>
              </div>
            )}
          </div>

          {/* Section 3: Install on Phone Home Screen */}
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

          {/* Section 4: Danger Zone */}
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
                  Reset all 30-day progress? Export a backup first.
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
