import type {
  AppSettings,
  ExportPayload,
  PersistedProgressState,
  WallClockTimer,
} from '../types/state';

export const PROGRESS_STORAGE_KEY = 'interview_coach_state_v1';
export const SETTINGS_STORAGE_KEY = 'interview_coach_settings_v1';
export const DEFAULT_DURATION_MS = 30 * 60 * 1000;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const DEFAULT_SETTINGS: AppSettings = {
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampDay(day: unknown): number {
  if (typeof day !== 'number' || !Number.isFinite(day)) return 1;
  return Math.min(30, Math.max(1, Math.trunc(day)));
}

export function toLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDateKeyToUtcDay(dateStr: string): number | null {
  if (!DATE_PATTERN.test(dateStr)) return null;
  const [yStr, mStr, dStr] = dateStr.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const utcMs = Date.UTC(y, m - 1, d);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  return Math.floor(utcMs / 86_400_000);
}

function utcDayToDateKey(utcDay: number): string {
  const date = new Date(utcDay * 86_400_000);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createTimer(durationMs = DEFAULT_DURATION_MS): WallClockTimer {
  return {
    startedAtMs: null,
    pausedAtMs: null,
    pausedTotalMs: 0,
    durationMs: Math.max(0, durationMs),
  };
}

export function computeRemainingMs(
  timer: WallClockTimer,
  nowMs: number = Date.now(),
): number {
  if (timer.startedAtMs === null) {
    return Math.max(0, timer.durationMs);
  }
  const effectiveNow = timer.pausedAtMs !== null ? timer.pausedAtMs : nowMs;
  const elapsedMs = Math.max(
    0,
    effectiveNow - timer.startedAtMs - timer.pausedTotalMs,
  );
  return Math.max(0, timer.durationMs - elapsedMs);
}

export function startTimer(
  timer: WallClockTimer,
  nowMs: number = Date.now(),
): WallClockTimer {
  if (timer.startedAtMs === null) {
    return {
      ...timer,
      startedAtMs: nowMs,
      pausedAtMs: null,
      pausedTotalMs: 0,
    };
  }
  if (timer.pausedAtMs !== null) {
    return resumeTimer(timer, nowMs);
  }
  return timer;
}

export function pauseTimer(
  timer: WallClockTimer,
  nowMs: number = Date.now(),
): WallClockTimer {
  if (timer.startedAtMs === null || timer.pausedAtMs !== null) {
    return timer;
  }
  return {
    ...timer,
    pausedAtMs: nowMs,
  };
}

export function resumeTimer(
  timer: WallClockTimer,
  nowMs: number = Date.now(),
): WallClockTimer {
  if (timer.startedAtMs === null) {
    return startTimer(timer, nowMs);
  }
  if (timer.pausedAtMs === null) {
    return timer;
  }
  const pausedDelta = Math.max(0, nowMs - timer.pausedAtMs);
  return {
    ...timer,
    pausedAtMs: null,
    pausedTotalMs: timer.pausedTotalMs + pausedDelta,
  };
}

export function formatCountdown(ms: number): string {
  const safeMs = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const totalSeconds = Math.ceil(safeMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function createEmptyProgress(): PersistedProgressState {
  return {
    schemaVersion: 1,
    activeDay: 1,
    coding: {},
    codingDrills: {},
    design: {},
    designDrills: {},
    activeDates: [],
    updatedAtMs: Date.now(),
  };
}

function normalizeActiveDates(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && parseDateKeyToUtcDay(item) !== null) {
      unique.add(item);
    }
  }
  return Array.from(unique).sort();
}

function sanitizeProgressObject(
  raw: Record<string, unknown>,
): PersistedProgressState {
  return {
    schemaVersion: 1,
    activeDay: clampDay(raw.activeDay),
    coding: isPlainObject(raw.coding)
      ? ({ ...raw.coding } as PersistedProgressState['coding'])
      : {},
    codingDrills: isPlainObject(raw.codingDrills)
      ? ({ ...raw.codingDrills } as PersistedProgressState['codingDrills'])
      : {},
    design: isPlainObject(raw.design)
      ? ({ ...raw.design } as PersistedProgressState['design'])
      : {},
    designDrills: isPlainObject(raw.designDrills)
      ? ({ ...raw.designDrills } as PersistedProgressState['designDrills'])
      : {},
    activeDates: normalizeActiveDates(raw.activeDates),
    updatedAtMs:
      typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs)
        ? raw.updatedAtMs
        : Date.now(),
  };
}

export function loadProgress(): PersistedProgressState {
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return createEmptyProgress();
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed) || parsed.schemaVersion !== 1) {
      return createEmptyProgress();
    }
    return sanitizeProgressObject(parsed);
  } catch {
    return createEmptyProgress();
  }
}

export function saveProgress(state: PersistedProgressState): void {
  try {
    const sanitized = sanitizeProgressObject({
      ...state,
      updatedAtMs: Date.now(),
    });
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Storage quota or private browsing restriction — fail softly
  }
}

export function resetProgress(): PersistedProgressState {
  const empty = createEmptyProgress();
  saveProgress(empty);
  return empty;
}

export function markTodayActive(
  state: PersistedProgressState,
  dateStr?: string,
): PersistedProgressState {
  const today =
    dateStr && parseDateKeyToUtcDay(dateStr) !== null
      ? dateStr
      : toLocalDateString();

  if (state.activeDates.includes(today)) {
    return state;
  }

  const nextDates = Array.from(new Set([...state.activeDates, today])).sort();
  return {
    ...state,
    activeDates: nextDates,
    updatedAtMs: Date.now(),
  };
}

export function computeStreak(
  activeDates: string[],
  todayStr?: string,
): number {
  const todayKey =
    todayStr && parseDateKeyToUtcDay(todayStr) !== null
      ? todayStr
      : toLocalDateString();
  const todayUtcDay = parseDateKeyToUtcDay(todayKey);
  if (todayUtcDay === null) return 0;

  const validDays = new Set<string>();
  for (const d of activeDates) {
    if (parseDateKeyToUtcDay(d) !== null) {
      validDays.add(d);
    }
  }
  if (validDays.size === 0) return 0;

  let cursorDay: number;
  if (validDays.has(todayKey)) {
    cursorDay = todayUtcDay;
  } else if (validDays.has(utcDayToDateKey(todayUtcDay - 1))) {
    cursorDay = todayUtcDay - 1;
  } else {
    return 0;
  }

  let streak = 0;
  while (validDays.has(utcDayToDateKey(cursorDay))) {
    streak += 1;
    cursorDay -= 1;
  }
  return streak;
}

export function loadSettings(): AppSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return { ...DEFAULT_SETTINGS };
    const geminiApiKey =
      typeof parsed.geminiApiKey === 'string' ? parsed.geminiApiKey : '';
    const geminiModel =
      typeof parsed.geminiModel === 'string' && parsed.geminiModel.trim()
        ? parsed.geminiModel.trim()
        : DEFAULT_SETTINGS.geminiModel;
    return { geminiApiKey, geminiModel };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    const clean: AppSettings = {
      geminiApiKey: String(settings.geminiApiKey ?? '').trim(),
      geminiModel:
        String(settings.geminiModel ?? '').trim() || DEFAULT_SETTINGS.geminiModel,
    };
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Fail softly if storage unavailable
  }
}

export function exportProgressJson(progress: PersistedProgressState): string {
  // Explicitly whitelist progress fields so geminiApiKey/settings can NEVER leak
  const cleanProgress = sanitizeProgressObject(
    progress as unknown as Record<string, unknown>,
  );
  const payload: ExportPayload = {
    app: 'interview-coach',
    schemaVersion: 1,
    exportedAtIso: new Date().toISOString(),
    progress: cleanProgress,
  };
  return JSON.stringify(payload, null, 2);
}

export type ImportProgressResult =
  | { ok: true; progress: PersistedProgressState }
  | { ok: false; error: string };

export function importProgressJson(rawJson: string): ImportProgressResult {
  if (typeof rawJson !== 'string' || !rawJson.trim()) {
    return { ok: false, error: 'Backup file is empty.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      error: 'Invalid JSON file. Please choose an exported Interview Coach backup.',
    };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'Backup file must contain a JSON object.' };
  }

  if (parsed.app !== 'interview-coach') {
    return {
      ok: false,
      error: 'Unrecognized backup file (expected app "interview-coach").',
    };
  }

  if (parsed.schemaVersion !== 1) {
    return {
      ok: false,
      error: `Unsupported backup schema version (${String(parsed.schemaVersion)}).`,
    };
  }

  const prog = parsed.progress;
  if (!isPlainObject(prog)) {
    return { ok: false, error: 'Backup file is missing the progress object.' };
  }

  if (prog.schemaVersion !== 1) {
    return {
      ok: false,
      error: 'Backup progress has an invalid schemaVersion.',
    };
  }

  if (
    typeof prog.activeDay !== 'number' ||
    !Number.isInteger(prog.activeDay) ||
    prog.activeDay < 1 ||
    prog.activeDay > 30
  ) {
    return {
      ok: false,
      error: 'Backup progress has an invalid activeDay (must be 1–30).',
    };
  }

  if (
    !isPlainObject(prog.coding) ||
    !isPlainObject(prog.codingDrills) ||
    !isPlainObject(prog.design) ||
    !isPlainObject(prog.designDrills)
  ) {
    return {
      ok: false,
      error: 'Backup progress is missing required session records.',
    };
  }

  if (
    !Array.isArray(prog.activeDates) ||
    !prog.activeDates.every(
      (d) => typeof d === 'string' && parseDateKeyToUtcDay(d) !== null,
    )
  ) {
    return {
      ok: false,
      error: 'Backup progress contains invalid activeDates entries.',
    };
  }

  const sanitized = sanitizeProgressObject(prog);
  return { ok: true, progress: sanitized };
}
