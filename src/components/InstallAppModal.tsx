import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Smartphone,
  X,
} from 'lucide-react';
import {
  DEDICATED_PWA_URL,
  type DevicePlatform,
} from '../hooks/usePwaInstall';

export interface InstallAppModalProps {
  open: boolean;
  platform: DevicePlatform;
  isInAppBrowser: boolean;
  isSharedGithubOrigin?: boolean;
  hasSavedProgress?: boolean;
  transferUrl?: string;
  onClose: () => void;
}

export const InstallAppModal: React.FC<InstallAppModalProps> = ({
  open,
  platform,
  isInAppBrowser,
  isSharedGithubOrigin = false,
  hasSavedProgress = false,
  transferUrl,
  onClose,
}) => {
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const targetInstallUrl = isSharedGithubOrigin
    ? transferUrl || DEDICATED_PWA_URL
    : typeof window !== 'undefined'
      ? window.location.href
      : DEDICATED_PWA_URL;

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard?.writeText(targetInstallUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-modal-title"
        data-testid="install-app-modal"
        className="modal-panel"
        style={{ display: 'flex', flexDirection: 'column', gap: 18 }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              aria-hidden="true"
              style={{
                width: 38,
                height: 38,
                borderRadius: 11,
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Download size={19} />
            </div>
            <div>
              <h2
                id="install-modal-title"
                className="font-display"
                style={{ fontSize: 19, lineHeight: 1.25 }}
              >
                Install Interview Coach
              </h2>
              <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                Full-screen mobile app • Works offline
              </div>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-ghost"
            onClick={onClose}
            aria-label="Close install instructions"
            style={{ padding: '0 10px' }}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {isSharedGithubOrigin && (
          <div
            style={{
              padding: '14px 16px',
              borderRadius: 12,
              backgroundColor: 'var(--accent-soft)',
              border: '1px solid var(--accent-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              fontSize: 13.5,
              lineHeight: 1.55,
              color: 'var(--ink)',
            }}
          >
            <div>
              <strong>Why Android Chrome blocked install here:</strong> Android
              Chrome only lets you install one app per{' '}
              <code className="font-mono">github.io</code> domain (so if Yoga
              Coach is already installed on{' '}
              <code className="font-mono">klapparmus.github.io</code>, Chrome
              refuses a second app on the same domain).
            </div>
            {hasSavedProgress && (
              <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
                Your completed days and notes saved on this link will move over
                automatically when you tap below.
              </div>
            )}
            <a
              href={targetInstallUrl}
              className="btn btn-primary btn-full"
              data-testid="open-dedicated-install-link"
              style={{ textDecoration: 'none' }}
            >
              <ExternalLink size={16} aria-hidden="true" />
              <span>
                {hasSavedProgress
                  ? 'Move Progress & Open Installable App'
                  : 'Open Dedicated Installable Link'}
              </span>
            </a>
          </div>
        )}

        {isInAppBrowser && (
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 12,
              backgroundColor: 'var(--amber-soft)',
              border: '1px solid rgba(168, 107, 20, 0.25)',
              fontSize: 13.5,
              lineHeight: 1.55,
              color: 'var(--ink)',
            }}
          >
            <strong>Opened inside another app?</strong> In-app browsers hide the
            Install App prompt. Tap the menu and choose{' '}
            <strong>Open in Chrome</strong> (Android) or{' '}
            <strong>Open in Safari</strong> (iPhone), or copy the link below.
          </div>
        )}

        <div
          className="card-subtle"
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontWeight: 700,
              fontSize: 14.5,
            }}
          >
            <Smartphone size={16} color="var(--accent)" aria-hidden="true" />
            <span>
              {platform === 'ios'
                ? 'Install on iPhone / iPad (Safari)'
                : platform === 'android'
                  ? 'Install on Android (Chrome)'
                  : 'Install on Android, iPhone, or Desktop'}
            </span>
          </div>

          {platform === 'ios' ? (
            <ol
              style={{
                margin: 0,
                paddingLeft: 20,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                fontSize: 14,
                color: 'var(--ink-secondary)',
              }}
            >
              <li>
                Tap the <strong>Share</strong> icon at the bottom of Safari.
              </li>
              <li>
                Scroll down and tap <strong>Add to Home Screen</strong>.
              </li>
              <li>
                Tap <strong>Add</strong> — Interview Coach opens full-screen
                without browser bars.
              </li>
            </ol>
          ) : (
            <ol
              style={{
                margin: 0,
                paddingLeft: 20,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                fontSize: 14,
                color: 'var(--ink-secondary)',
              }}
            >
              <li>
                Open{' '}
                <strong style={{ wordBreak: 'break-all' }}>
                  interview-coach.cathrineantal.workers.dev
                </strong>{' '}
                in <strong>Google Chrome</strong> on Android.
              </li>
              <li>
                Tap <strong>Install App</strong> at the top of the page, or tap
                Chrome’s <strong>⋮</strong> menu → <strong>Install app</strong>.
              </li>
              <li>
                Confirm <strong>Install</strong> — it adds a standalone Android
                app icon to your home screen and works offline.
              </li>
            </ol>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void handleCopyUrl()}
            style={{ flex: '1 1 160px' }}
          >
            {copiedUrl ? (
              <>
                <Check size={16} color="var(--sage)" aria-hidden="true" />
                <span>Link Copied!</span>
              </>
            ) : (
              <>
                <Copy size={16} aria-hidden="true" />
                <span>Copy App Link</span>
              </>
            )}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onClose}
            style={{ flex: '1 1 120px' }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
