import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_DURATION_MS,
  PROGRESS_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  computeRemainingMs,
  computeStreak,
  createEmptyProgress,
  createTimer,
  exportProgressJson,
  formatCountdown,
  importProgressJson,
  loadProgress,
  loadSettings,
  markTodayActive,
  pauseTimer,
  resetProgress,
  resumeTimer,
  saveProgress,
  saveSettings,
  startTimer,
} from './progressStore';

describe('progressStore', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('tracks wall-clock countdown accurately across pause, resume, phone-lock sleep, and expiry', () => {
    const t0 = 1_700_000_000_000;
    let timer = createTimer(DEFAULT_DURATION_MS);

    expect(computeRemainingMs(timer, t0)).toBe(1_800_000);
    expect(formatCountdown(computeRemainingMs(timer, t0))).toBe('30:00');

    // Start at t0
    timer = startTimer(timer, t0);
    // Simulate phone lock for 10 minutes (600s)
    expect(computeRemainingMs(timer, t0 + 600_000)).toBe(1_200_000);
    expect(formatCountdown(computeRemainingMs(timer, t0 + 600_000))).toBe('20:00');

    // Pause at 10 minutes elapsed
    timer = pauseTimer(timer, t0 + 600_000);
    // Stay paused for 25 minutes — remaining time must NOT drift
    expect(computeRemainingMs(timer, t0 + 2_100_000)).toBe(1_200_000);

    // Resume at +35 minutes wall-clock
    timer = resumeTimer(timer, t0 + 2_100_000);
    // 5 more minutes elapse -> 15 minutes left
    expect(computeRemainingMs(timer, t0 + 2_400_000)).toBe(900_000);
    expect(formatCountdown(900_000)).toBe('15:00');

    // Far past expiration -> clamped cleanly to 00:00
    expect(computeRemainingMs(timer, t0 + 9_999_000)).toBe(0);
    expect(formatCountdown(0)).toBe('00:00');
    expect(formatCountdown(-15_000)).toBe('00:00');
    expect(formatCountdown(65_000)).toBe('01:05');
    expect(formatCountdown(400)).toBe('00:01');
  });

  it('computes daily streaks accurately across consecutive days, yesterday carryover, and gaps', () => {
    expect(computeStreak([], '2026-12-20')).toBe(0);
    expect(computeStreak(['2026-12-20'], '2026-12-20')).toBe(1);
    expect(
      computeStreak(['2026-12-20', '2026-12-18', '2026-12-19'], '2026-12-20'),
    ).toBe(3);

    // Streak remains active before today's session if yesterday was active
    expect(
      computeStreak(['2026-12-18', '2026-12-19'], '2026-12-20'),
    ).toBe(2);

    // Missed yesterday resets streak to 0
    expect(
      computeStreak(['2026-12-17', '2026-12-18'], '2026-12-20'),
    ).toBe(0);

    // Gap stops count
    expect(
      computeStreak(
        ['2026-12-16', '2026-12-17', '2026-12-19', '2026-12-20', '2026-12-20'],
        '2026-12-20',
      ),
    ).toBe(2);

    let state = createEmptyProgress();
    state = markTodayActive(state, '2026-12-19');
    state = markTodayActive(state, '2026-12-20');
    state = markTodayActive(state, '2026-12-20'); // idempotent
    expect(state.activeDates).toEqual(['2026-12-19', '2026-12-20']);
    expect(computeStreak(state.activeDates, '2026-12-20')).toBe(2);
  });

  it('exports progress JSON strictly excluding geminiApiKey and settings', () => {
    const secretKey = 'AIzaSySUPER_SECRET_KEY_DO_NOT_EXPORT_12345';
    saveSettings({ geminiApiKey: secretKey, geminiModel: 'gemini-2.5-pro' });
    expect(loadSettings().geminiApiKey).toBe(secretKey);

    const progress = markTodayActive(
      {
        ...createEmptyProgress(),
        activeDay: 7,
      },
      '2026-12-20',
    );
    // Simulate accidental secret attachment to verify whitelist sanitization
    const polluted = {
      ...progress,
      geminiApiKey: secretKey,
      settings: { geminiApiKey: secretKey },
    } as unknown as typeof progress;

    const exported = exportProgressJson(polluted);
    expect(exported).not.toContain(secretKey);
    expect(exported).not.toContain('geminiApiKey');

    const parsed = JSON.parse(exported) as Record<string, unknown>;
    expect(parsed.app).toBe('interview-coach');
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.settings).toBeUndefined();
  });

  it('validates valid imports and rejects corrupted payloads without wiping stored progress', () => {
    const existing = markTodayActive(
      {
        ...createEmptyProgress(),
        activeDay: 12,
      },
      '2026-12-20',
    );
    saveProgress(existing);

    const exported = exportProgressJson(existing);
    const okResult = importProgressJson(exported);
    expect(okResult.ok).toBe(true);
    if (okResult.ok) {
      expect(okResult.progress.activeDay).toBe(12);
      expect(okResult.progress.activeDates).toEqual(['2026-12-20']);
    }

    // Corrupted inputs must fail gracefully and NEVER wipe localStorage
    const badInputs = [
      '',
      '{not valid json',
      JSON.stringify({ app: 'other-app', schemaVersion: 1, progress: existing }),
      JSON.stringify({ app: 'interview-coach', schemaVersion: 99, progress: existing }),
      JSON.stringify({
        app: 'interview-coach',
        schemaVersion: 1,
        progress: { ...existing, activeDay: 45 },
      }),
      JSON.stringify({
        app: 'interview-coach',
        schemaVersion: 1,
        progress: { ...existing, coding: [] },
      }),
      JSON.stringify({
        app: 'interview-coach',
        schemaVersion: 1,
        progress: { ...existing, activeDates: ['not-a-date'] },
      }),
    ];

    for (const raw of badInputs) {
      const res = importProgressJson(raw);
      expect(res.ok).toBe(false);
    }

    // Existing saved progress remains intact
    expect(loadProgress().activeDay).toBe(12);
    expect(window.localStorage.getItem(PROGRESS_STORAGE_KEY)).toBeTruthy();

    // Reset clears progress while leaving settings untouched
    saveSettings({ geminiApiKey: 'AIzaSyKEEP_ME_123456', geminiModel: 'gemini-2.5-flash' });
    const cleared = resetProgress();
    expect(cleared.activeDay).toBe(1);
    expect(cleared.activeDates).toEqual([]);
    expect(window.localStorage.getItem(SETTINGS_STORAGE_KEY)).toContain('AIzaSyKEEP_ME_123456');
  });
});
