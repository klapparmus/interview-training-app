import type {
  AppSettings,
  CodingProgress,
  DesignProgress,
  DrillCodingProgress,
  DrillDesignProgress,
  ExportPayload,
  PersistedProgressState,
  SessionPhase,
  WallClockTimer,
} from '../types/state';
import {
  clearProgressBackupInIdb,
  readProgressBackupFromIdb,
  requestPersistentDeviceStorage,
  writeProgressBackupToIdb,
} from './durableBackup';

export { requestPersistentDeviceStorage };

export const PROGRESS_STORAGE_KEY = 'interview_coach_state_v1';
export const SETTINGS_STORAGE_KEY = 'interview_coach_settings_v1';
export const DEFAULT_DURATION_MS = 30 * 60 * 1000;
export const TRANSFER_TOKEN_PREFIX = 'IC1:';
export const SYNC_HASH_PREFIX = '#sync=';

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

export function hasAnyProgress(state: PersistedProgressState): boolean {
  if (state.activeDates.length > 0) return true;
  for (const entry of Object.values(state.coding)) {
    if (
      entry.completedAtMs ||
      entry.phase !== 'question' ||
      entry.lastRun ||
      entry.aiCritique ||
      (entry.clarifications && entry.clarifications.length > 0)
    ) {
      return true;
    }
  }
  for (const entry of Object.values(state.design)) {
    if (
      entry.completedAtMs ||
      entry.phase !== 'question' ||
      (entry.transcript && entry.transcript.length > 0) ||
      (entry.askedClarifierIds && entry.askedClarifierIds.length > 0) ||
      (entry.customClarifications && entry.customClarifications.length > 0) ||
      (entry.selectedPaletteIds && entry.selectedPaletteIds.length > 0) ||
      Boolean(entry.scopeDraft?.trim()) ||
      Boolean(entry.customFlowNotes?.trim()) ||
      Boolean(entry.aiCritique)
    ) {
      return true;
    }
  }
  for (const drill of Object.values(state.codingDrills)) {
    if (drill.completed || drill.checked || drill.revealed) return true;
  }
  for (const drill of Object.values(state.designDrills)) {
    if (drill.completed || drill.revealed || Boolean(drill.notes?.trim())) {
      return true;
    }
  }
  return false;
}

export function countCompletedSessions(state: PersistedProgressState): {
  coding: number;
  design: number;
  total: number;
  drills: number;
} {
  const coding = Object.values(state.coding).filter((c) =>
    Boolean(c.completedAtMs),
  ).length;
  const design = Object.values(state.design).filter((d) =>
    Boolean(d.completedAtMs),
  ).length;
  const drills =
    Object.values(state.codingDrills).filter((d) => d.completed).length +
    Object.values(state.designDrills).filter((d) => d.completed).length;
  return { coding, design, total: coding + design, drills };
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

export function saveProgress(
  state: PersistedProgressState,
  options?: { allowEmptyBackup?: boolean },
): void {
  const sanitized = sanitizeProgressObject({
    ...state,
    updatedAtMs: Date.now(),
  });
  try {
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Storage quota or private browsing restriction — fail softly
  }

  // Mirror to IndexedDB so mobile browsers cannot silently wipe progress on localStorage eviction.
  // Never overwrite a populated IndexedDB backup with an empty state unless explicitly resetting.
  if (hasAnyProgress(sanitized)) {
    void writeProgressBackupToIdb(sanitized);
  } else if (options?.allowEmptyBackup) {
    void clearProgressBackupInIdb();
  }
}

export async function loadProgressFromDurableBackup(): Promise<PersistedProgressState | null> {
  try {
    const raw = await readProgressBackupFromIdb();
    if (!isPlainObject(raw) || raw.schemaVersion !== 1) {
      return null;
    }
    const sanitized = sanitizeProgressObject(raw);
    return hasAnyProgress(sanitized) ? sanitized : null;
  } catch {
    return null;
  }
}

export function resetProgress(): PersistedProgressState {
  const empty = createEmptyProgress();
  saveProgress(empty, { allowEmptyBackup: true });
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

const PHASE_RANK: Record<SessionPhase, number> = {
  question: 0,
  sprint: 1,
  solution: 2,
  followups: 3,
};

function designRichnessScore(entry: DesignProgress): number {
  return (
    (entry.completedAtMs ? 100 : 0) +
    (PHASE_RANK[entry.phase] ?? 0) * 10 +
    (entry.askedClarifierIds?.length ?? 0) +
    (entry.selectedPaletteIds?.length ?? 0) +
    Object.values(entry.probeChecked ?? {}).filter(Boolean).length * 2 +
    (entry.checkedRubricIds?.length ?? 0) +
    (entry.transcript?.length ?? 0) +
    (entry.scopeDraft?.trim() ? 2 : 0) +
    (entry.customFlowNotes?.trim() ? 2 : 0)
  );
}

function mergeCodingEntry(
  local: CodingProgress,
  incoming: CodingProgress,
  incomingIsNewer: boolean,
): CodingProgress {
  const localDone = Boolean(local.completedAtMs);
  const incomingDone = Boolean(incoming.completedAtMs);
  if (localDone !== incomingDone) {
    return incomingDone ? incoming : local;
  }
  if (localDone && incomingDone) {
    const localTs = local.completedAtMs ?? 0;
    const incomingTs = incoming.completedAtMs ?? 0;
    if (incomingTs !== localTs) {
      return incomingTs > localTs ? incoming : local;
    }
  }
  const localRank = PHASE_RANK[local.phase] ?? 0;
  const incomingRank = PHASE_RANK[incoming.phase] ?? 0;
  if (incomingRank !== localRank) {
    return incomingRank > localRank ? incoming : local;
  }
  if ((incoming.code?.length ?? 0) !== (local.code?.length ?? 0)) {
    return (incoming.code?.length ?? 0) > (local.code?.length ?? 0)
      ? incoming
      : local;
  }
  return incomingIsNewer ? incoming : local;
}

function mergeDesignEntry(
  local: DesignProgress,
  incoming: DesignProgress,
  incomingIsNewer: boolean,
): DesignProgress {
  const localDone = Boolean(local.completedAtMs);
  const incomingDone = Boolean(incoming.completedAtMs);
  if (localDone !== incomingDone) {
    return incomingDone ? incoming : local;
  }
  const localScore = designRichnessScore(local);
  const incomingScore = designRichnessScore(incoming);
  if (incomingScore !== localScore) {
    return incomingScore > localScore ? incoming : local;
  }
  if (localDone && incomingDone) {
    const localTs = local.completedAtMs ?? 0;
    const incomingTs = incoming.completedAtMs ?? 0;
    if (incomingTs !== localTs) {
      return incomingTs > localTs ? incoming : local;
    }
  }
  return incomingIsNewer ? incoming : local;
}

function mergeCodingDrillEntry(
  local: DrillCodingProgress,
  incoming: DrillCodingProgress,
  incomingIsNewer: boolean,
): DrillCodingProgress {
  const preferIncoming =
    (incoming.completed && !local.completed) ||
    (incoming.completed === local.completed &&
      Boolean(incoming.checked) &&
      !local.checked) ||
    (incoming.completed === local.completed &&
      Boolean(incoming.checked) === Boolean(local.checked) &&
      incomingIsNewer);

  const primary = preferIncoming ? incoming : local;
  return {
    ...primary,
    completed: local.completed || incoming.completed,
    checked: Boolean(local.checked || incoming.checked),
    revealed: local.revealed || incoming.revealed,
  };
}

function mergeDesignDrillEntry(
  local: DrillDesignProgress,
  incoming: DrillDesignProgress,
  incomingIsNewer: boolean,
): DrillDesignProgress {
  const notes =
    (incoming.notes?.length ?? 0) > (local.notes?.length ?? 0)
      ? incoming.notes
      : (local.notes?.length ?? 0) > (incoming.notes?.length ?? 0)
        ? local.notes
        : incomingIsNewer
          ? incoming.notes
          : local.notes;
  return {
    notes,
    completed: local.completed || incoming.completed,
    revealed: local.revealed || incoming.revealed,
  };
}

export function mergeProgressStates(
  local: PersistedProgressState,
  incoming: PersistedProgressState,
): PersistedProgressState {
  const localClean = sanitizeProgressObject(
    local as unknown as Record<string, unknown>,
  );
  const incomingClean = sanitizeProgressObject(
    incoming as unknown as Record<string, unknown>,
  );
  const incomingIsNewer = incomingClean.updatedAtMs >= localClean.updatedAtMs;

  const coding: Record<string, CodingProgress> = { ...localClean.coding };
  for (const [key, entry] of Object.entries(incomingClean.coding)) {
    const existing = coding[key];
    coding[key] = existing
      ? mergeCodingEntry(existing, entry, incomingIsNewer)
      : entry;
  }

  const design: Record<string, DesignProgress> = { ...localClean.design };
  for (const [key, entry] of Object.entries(incomingClean.design)) {
    const existing = design[key];
    design[key] = existing
      ? mergeDesignEntry(existing, entry, incomingIsNewer)
      : entry;
  }

  const codingDrills: Record<string, DrillCodingProgress> = {
    ...localClean.codingDrills,
  };
  for (const [key, entry] of Object.entries(incomingClean.codingDrills)) {
    const existing = codingDrills[key];
    codingDrills[key] = existing
      ? mergeCodingDrillEntry(existing, entry, incomingIsNewer)
      : entry;
  }

  const designDrills: Record<string, DrillDesignProgress> = {
    ...localClean.designDrills,
  };
  for (const [key, entry] of Object.entries(incomingClean.designDrills)) {
    const existing = designDrills[key];
    designDrills[key] = existing
      ? mergeDesignDrillEntry(existing, entry, incomingIsNewer)
      : entry;
  }

  const activeDates = Array.from(
    new Set([...localClean.activeDates, ...incomingClean.activeDates]),
  ).sort();

  const localHasWork = hasAnyProgress(localClean);
  const incomingHasWork = hasAnyProgress(incomingClean);
  const activeDay = !localHasWork
    ? incomingClean.activeDay
    : !incomingHasWork
      ? localClean.activeDay
      : clampDay(Math.max(localClean.activeDay, incomingClean.activeDay));

  return {
    schemaVersion: 1,
    activeDay,
    coding,
    codingDrills,
    design,
    designDrills,
    activeDates,
    updatedAtMs: Math.max(
      localClean.updatedAtMs,
      incomingClean.updatedAtMs,
      Date.now(),
    ),
  };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlToBytes(b64Url: string): Uint8Array {
  const normalized = b64Url.replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) {
    throw new Error('Invalid base64url characters');
  }
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function compactProgressForTransfer(
  progress: PersistedProgressState,
): PersistedProgressState {
  // Always whitelist progress fields first so geminiApiKey/settings can NEVER leak.
  const clean = sanitizeProgressObject(
    progress as unknown as Record<string, unknown>,
  );
  const compactDesign: Record<string, DesignProgress> = {};
  for (const [key, entry] of Object.entries(clean.design)) {
    const compactTranscript = Array.isArray(entry.transcript)
      ? entry.transcript.map((turn) => {
          const { diagram: _omitDiagram, ...rest } = turn;
          return rest;
        })
      : [];
    compactDesign[key] = {
      ...entry,
      transcript: compactTranscript,
    };
  }
  return {
    ...clean,
    design: compactDesign,
  };
}

export function encodeProgressTransferToken(
  progress: PersistedProgressState,
): string {
  const payload: ExportPayload = {
    app: 'interview-coach',
    schemaVersion: 1,
    exportedAtIso: new Date().toISOString(),
    progress: compactProgressForTransfer(progress),
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  return `${TRANSFER_TOKEN_PREFIX}${bytesToBase64Url(bytes)}`;
}

export function buildCrossOriginTransferUrl(
  progress: PersistedProgressState,
  targetBaseUrl: string,
): string {
  const cleanBase = targetBaseUrl.split('#')[0] ?? targetBaseUrl;
  const token = encodeProgressTransferToken(progress);
  return `${cleanBase}${SYNC_HASH_PREFIX}${token}`;
}

export function extractSyncHashToken(hashOrUrl: string): string | null {
  if (typeof hashOrUrl !== 'string') return null;
  const idx = hashOrUrl.indexOf(SYNC_HASH_PREFIX);
  if (idx === -1) return null;
  const after = hashOrUrl.slice(idx + SYNC_HASH_PREFIX.length).trim();
  const stopIdx = after.search(/[&\s]/);
  const rawToken = stopIdx === -1 ? after : after.slice(0, stopIdx);
  if (!rawToken) return null;
  try {
    return decodeURIComponent(rawToken).trim();
  } catch {
    return rawToken.trim();
  }
}

export function decodeProgressTransferToken(
  rawTokenOrUrl: string,
): ImportProgressResult {
  if (typeof rawTokenOrUrl !== 'string' || !rawTokenOrUrl.trim()) {
    return { ok: false, error: 'Backup code is empty.' };
  }

  let candidate = extractSyncHashToken(rawTokenOrUrl) ?? rawTokenOrUrl.trim();
  candidate = candidate.replace(/\s+/g, '');

  if (!candidate.startsWith(TRANSFER_TOKEN_PREFIX)) {
    return {
      ok: false,
      error:
        'Unrecognized backup code. Paste an Interview Coach backup code (starts with IC1:), transfer link, or exported JSON.',
    };
  }

  const encoded = candidate.slice(TRANSFER_TOKEN_PREFIX.length);
  if (!encoded) {
    return { ok: false, error: 'Backup code is incomplete.' };
  }

  try {
    const bytes = base64UrlToBytes(encoded);
    const json = new TextDecoder().decode(bytes);
    return importProgressJson(json);
  } catch {
    return {
      ok: false,
      error:
        'Could not read that backup code. Make sure you copied the full code from start to finish.',
    };
  }
}

export function importProgressFromText(rawText: string): ImportProgressResult {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { ok: false, error: 'Paste a backup code, transfer link, or backup JSON first.' };
  }
  const trimmed = rawText.trim();
  if (
    trimmed.includes(SYNC_HASH_PREFIX) ||
    trimmed.replace(/\s+/g, '').startsWith(TRANSFER_TOKEN_PREFIX)
  ) {
    return decodeProgressTransferToken(trimmed);
  }
  return importProgressJson(trimmed);
}

export function markDaysCompletedThrough(
  state: PersistedProgressState,
  throughDay: number,
  todayStr?: string,
): PersistedProgressState {
  const clampedThrough = clampDay(throughDay);
  const now = Date.now();
  const todayKey =
    todayStr && parseDateKeyToUtcDay(todayStr) !== null
      ? todayStr
      : toLocalDateString();
  const todayUtc = parseDateKeyToUtcDay(todayKey);

  const nextCoding: Record<string, CodingProgress> = { ...state.coding };
  const nextDesign: Record<string, DesignProgress> = { ...state.design };

  for (let d = 1; d <= clampedThrough; d += 1) {
    const key = `day-${d}`;
    const existingCoding = nextCoding[key];
    nextCoding[key] = existingCoding
      ? {
          ...existingCoding,
          phase:
            existingCoding.phase === 'followups' ? 'followups' : 'solution',
          completedAtMs: existingCoding.completedAtMs ?? now,
        }
      : {
          phase: 'solution',
          timer: createTimer(),
          code: '',
          completedAtMs: now,
        };

    const existingDesign = nextDesign[key];
    nextDesign[key] = existingDesign
      ? {
          ...existingDesign,
          phase: 'solution',
          completedAtMs: existingDesign.completedAtMs ?? now,
        }
      : {
          phase: 'solution',
          timer: createTimer(),
          currentStageIndex: 3,
          transcript: [],
          checkedRubricIds: [],
          completedAtMs: now,
        };
  }

  const dateSet = new Set<string>(state.activeDates);
  if (todayUtc !== null) {
    for (let offset = 0; offset < clampedThrough; offset += 1) {
      dateSet.add(utcDayToDateKey(todayUtc - offset));
    }
  }

  const nextDay = clampDay(Math.min(30, clampedThrough + 1));
  return {
    ...state,
    activeDay: Math.max(state.activeDay, nextDay),
    coding: nextCoding,
    design: nextDesign,
    activeDates: Array.from(dateSet).sort(),
    updatedAtMs: now,
  };
}

export function toggleDaySessionCompletion(
  state: PersistedProgressState,
  day: number,
  kind: 'coding' | 'design',
  todayStr?: string,
): PersistedProgressState {
  const clampedDay = clampDay(day);
  const key = `day-${clampedDay}`;
  const now = Date.now();

  if (kind === 'coding') {
    const existing = state.coding[key];
    const isDone = Boolean(existing?.completedAtMs);
    const nextCoding: Record<string, CodingProgress> = { ...state.coding };

    if (isDone && existing) {
      const { completedAtMs: _removed, ...rest } = existing;
      const hasDraft = Boolean(rest.code?.trim()) || Boolean(rest.lastRun);
      nextCoding[key] = {
        ...rest,
        phase: hasDraft ? rest.phase : 'question',
      };
      return {
        ...state,
        coding: nextCoding,
        updatedAtMs: now,
      };
    }

    nextCoding[key] = existing
      ? {
          ...existing,
          phase: existing.phase === 'followups' ? 'followups' : 'solution',
          completedAtMs: now,
        }
      : {
          phase: 'solution',
          timer: createTimer(),
          code: '',
          completedAtMs: now,
        };

    return markTodayActive(
      {
        ...state,
        coding: nextCoding,
        updatedAtMs: now,
      },
      todayStr,
    );
  }

  const existing = state.design[key];
  const isDone = Boolean(existing?.completedAtMs);
  const nextDesign: Record<string, DesignProgress> = { ...state.design };

  if (isDone && existing) {
    const { completedAtMs: _removed, ...rest } = existing;
    const hasDraft =
      (rest.transcript?.length ?? 0) > 0 ||
      Boolean(rest.scopeDraft?.trim()) ||
      Boolean(rest.customFlowNotes?.trim()) ||
      (rest.selectedPaletteIds?.length ?? 0) > 0;
    nextDesign[key] = {
      ...rest,
      phase: hasDraft ? rest.phase : 'question',
    };
    return {
      ...state,
      design: nextDesign,
      updatedAtMs: now,
    };
  }

  nextDesign[key] = existing
    ? {
        ...existing,
        phase: 'solution',
        completedAtMs: now,
      }
    : {
        phase: 'solution',
        timer: createTimer(),
        currentStageIndex: 3,
        transcript: [],
        checkedRubricIds: [],
        completedAtMs: now,
      };

  return markTodayActive(
    {
      ...state,
      design: nextDesign,
      updatedAtMs: now,
    },
    todayStr,
  );
}

