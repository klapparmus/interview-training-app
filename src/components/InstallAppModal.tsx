import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, Smartphone, X } from 'lucide-react';
import type { DevicePlatform } from '../hooks/usePwaInstall';

export interface InstallAppModalProps {
  open: boolean;
  platform: DevicePlatform;
  isInAppBrowser: boolean;
  onClose: () => void;
}

export const InstallAppModal: React.FC<InstallAppModalProps> = ({
  open,
  platform,
  isInAppBrowser,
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

  const currentUrl =
    typeof window !== 'undefined'
      ? window.location.href
      : 'https://klapparmus.github.io/interview-training-app/';

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard?.writeText(currentUrl);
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

        <div className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 14.5 }}>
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
                Tap <strong>Add</strong> — Interview Coach opens full-screen without
                browser bars.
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
                Open this page in <strong>Google Chrome</strong> on Android.
              </li>
              <li>
                Tap the <strong>⋮</strong> menu in the top-right corner of Chrome.
              </li>
              <li>
                Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>)
                and confirm <strong>Install</strong>.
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
