import { useEffect, useState } from 'react';

/**
 * Tracks the active visual viewport height (shrinks cleanly when the Android or iOS
 * software keyboard opens) and keeps `--app-vvh` synced on the document root so
 * full-screen mobile coding pads fit without vertical page overflow.
 */
export function useVisualViewportHeight(enabled: boolean): number | null {
  const [viewportHeight, setViewportHeight] = useState<number | null>(() => {
    if (typeof window === 'undefined') return null;
    return Math.round(window.visualViewport?.height ?? window.innerHeight);
  });

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      if (typeof document !== 'undefined') {
        document.documentElement.style.removeProperty('--app-vvh');
      }
      return;
    }

    const update = () => {
      const h = Math.round(window.visualViewport?.height ?? window.innerHeight);
      if (h > 0) {
        setViewportHeight(h);
        document.documentElement.style.setProperty('--app-vvh', `${h}px`);
      }
    };

    update();

    const vv = window.visualViewport;
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);

    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      document.documentElement.style.removeProperty('--app-vvh');
    };
  }, [enabled]);

  return viewportHeight;
}
