import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type DevicePlatform = 'android' | 'ios' | 'desktop';

export interface PwaInstallState {
  isInstalled: boolean;
  hasNativePrompt: boolean;
  platform: DevicePlatform;
  isInAppBrowser: boolean;
  triggerInstall: () => Promise<'accepted' | 'dismissed' | 'fallback'>;
}

function detectPlatform(ua: string): DevicePlatform {
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
  return 'desktop';
}

function detectInAppBrowser(ua: string): boolean {
  return /(FBAN|FBAV|Instagram|Line\/|MicroMessenger|Twitter|LinkedInApp|; wv\))/i.test(ua);
}

function checkStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaMatch =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone =
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return mediaMatch || iosStandalone;
}

export function usePwaInstall(): PwaInstallState {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => checkStandalone());

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const platform = detectPlatform(ua);
  const isInAppBrowser = detectInAppBrowser(ua);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsInstalled(checkStandalone());

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setIsInstalled(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const triggerInstall = useCallback(async (): Promise<
    'accepted' | 'dismissed' | 'fallback'
  > => {
    if (!deferredPrompt) {
      return 'fallback';
    }
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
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
    triggerInstall,
  };
}
