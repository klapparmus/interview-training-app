import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __interviewCoachInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

export type DevicePlatform = 'android' | 'ios' | 'desktop';

export const DEDICATED_PWA_URL =
  'https://interview-coach.cathrineantal.workers.dev/';

export interface PwaInstallState {
  isInstalled: boolean;
  hasNativePrompt: boolean;
  platform: DevicePlatform;
  isInAppBrowser: boolean;
  isSharedGithubOrigin: boolean;
  triggerInstall: () => Promise<'accepted' | 'dismissed' | 'fallback'>;
}

function detectPlatform(ua: string): DevicePlatform {
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
  return 'desktop';
}

function detectInAppBrowser(ua: string): boolean {
  return /(FBAN|FBAV|Instagram|Line\/|MicroMessenger|Twitter|LinkedInApp|; wv\))/i.test(
    ua,
  );
}

function checkStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaMatch =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone =
    (window.navigator as unknown as { standalone?: boolean }).standalone ===
    true;
  return mediaMatch || iosStandalone;
}

function readEarlyCapturedPrompt(): BeforeInstallPromptEvent | null {
  if (typeof window === 'undefined') return null;
  return window.__interviewCoachInstallPrompt ?? null;
}

export function usePwaInstall(): PwaInstallState {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(() => readEarlyCapturedPrompt());
  const [isInstalled, setIsInstalled] = useState<boolean>(() =>
    checkStandalone(),
  );

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const platform = detectPlatform(ua);
  const isInAppBrowser = detectInAppBrowser(ua);
  const isSharedGithubOrigin =
    typeof window !== 'undefined' &&
    window.location.hostname.toLowerCase().endsWith('.github.io');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsInstalled(checkStandalone());

    const early = readEarlyCapturedPrompt();
    if (early) {
      setDeferredPrompt(early);
    }

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      window.__interviewCoachInstallPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const onEarlyReady = () => {
      const captured = readEarlyCapturedPrompt();
      if (captured) {
        setDeferredPrompt(captured);
      }
    };

    const onAppInstalled = () => {
      window.__interviewCoachInstallPrompt = null;
      setDeferredPrompt(null);
      setIsInstalled(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('interview-coach-install-ready', onEarlyReady);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('interview-coach-app-installed', onAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('interview-coach-install-ready', onEarlyReady);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener(
        'interview-coach-app-installed',
        onAppInstalled,
      );
    };
  }, []);

  const triggerInstall = useCallback(async (): Promise<
    'accepted' | 'dismissed' | 'fallback'
  > => {
    const activePrompt = deferredPrompt ?? readEarlyCapturedPrompt();
    if (!activePrompt) {
      return 'fallback';
    }
    try {
      await activePrompt.prompt();
      const choice = await activePrompt.userChoice;
      if (choice.outcome === 'accepted') {
        window.__interviewCoachInstallPrompt = null;
        setDeferredPrompt(null);
      }
      return choice.outcome;
    } catch {
      return 'fallback';
    }
  }, [deferredPrompt]);

  return {
    isInstalled,
    hasNativePrompt: deferredPrompt !== null,
    platform,
    isInAppBrowser,
    isSharedGithubOrigin,
    triggerInstall,
  };
}
