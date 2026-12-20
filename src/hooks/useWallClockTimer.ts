import { useEffect, useRef, useState } from 'react';
import type { WallClockTimer } from '../types/state';
import { computeRemainingMs, formatCountdown } from '../storage/progressStore';

export interface WallClockTimerSnapshot {
  remainingMs: number;
  formatted: string;
  isExpired: boolean;
  isPaused: boolean;
}

export function useWallClockTimer(
  timer: WallClockTimer,
  isRunning: boolean,
  onExpire?: () => void,
): WallClockTimerSnapshot {
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    computeRemainingMs(timer, Date.now()),
  );
  const onExpireRef = useRef(onExpire);
  const expiredFiredRef = useRef<boolean>(false);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  // Reset one-shot expiry guard when a fresh session starts or duration resets
  useEffect(() => {
    const current = computeRemainingMs(timer, Date.now());
    setRemainingMs(current);
    if (current > 0) {
      expiredFiredRef.current = false;
    }
  }, [timer.startedAtMs, timer.pausedAtMs, timer.pausedTotalMs, timer.durationMs]);

  useEffect(() => {
    const sync = (): void => {
      const next = computeRemainingMs(timer, Date.now());
      setRemainingMs(next);
      if (isRunning && timer.startedAtMs !== null && timer.pausedAtMs === null) {
        if (next <= 0 && !expiredFiredRef.current) {
          expiredFiredRef.current = true;
          onExpireRef.current?.();
        }
      }
    };

    sync();

    if (!isRunning || timer.startedAtMs === null || timer.pausedAtMs !== null) {
      return;
    }

    const intervalId = window.setInterval(sync, 500);
    const handleVisibility = (): void => {
      sync();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleVisibility);
    };
  }, [
    isRunning,
    timer.startedAtMs,
    timer.pausedAtMs,
    timer.pausedTotalMs,
    timer.durationMs,
  ]);

  return {
    remainingMs,
    formatted: formatCountdown(remainingMs),
    isExpired: remainingMs <= 0 && timer.startedAtMs !== null,
    isPaused: timer.pausedAtMs !== null,
  };
}
