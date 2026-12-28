import type { ArchDiagram, DesignStageKey } from './curriculum';

export type SessionPhase = 'question' | 'sprint' | 'solution' | 'followups';

export interface WallClockTimer {
  startedAtMs: number | null;
  pausedAtMs: number | null;
  pausedTotalMs: number;
  durationMs: number; // default 30 * 60 * 1000 = 1_800_000
}

export interface TestCaseResult {
  name: string;
  description: string;
  hidden: boolean;
  passed: boolean;
  actual?: string;
  error?: string;
  hint: string;
}

export interface PythonRunReport {
  status: 'ok' | 'syntax_error' | 'runtime_error' | 'timeout';
  passedCount: number;
  totalCount: number;
  results: TestCaseResult[];
  stdout: string;
  errorMessage?: string;
  durationMs: number;
}

export interface ChatTurn {
  id: string;
  role: 'interviewer' | 'candidate';
  stage: DesignStageKey;
  text: string;
  timestampMs: number;
  source?: 'curated' | 'gemini';
  diagram?: ArchDiagram;
  diagramCaption?: string;
  newNodeIds?: string[];
}

export interface ClarificationQA {
  id: string;
  question: string;
  answer: string;
  timestampMs: number;
  source?: 'curated' | 'gemini';
}

export interface CodingProgress {
  phase: SessionPhase;
  timer: WallClockTimer;
  code: string;
  lastRun?: PythonRunReport;
  aiCritique?: string;
  clarifications?: ClarificationQA[];
  completedAtMs?: number;
}

export interface DrillCodingProgress {
  code: string;
  lastRun?: PythonRunReport;
  checked?: boolean;
  revealed: boolean;
  completed: boolean;
}

export type DesignStudioStep = 'clarify' | 'whiteboard' | 'deep_dive';

export interface DesignProgress {
  phase: SessionPhase;
  timer: WallClockTimer;
  currentStageIndex: number; // 0..3
  transcript: ChatTurn[];
  checkedRubricIds: string[];
  aiCritique?: string;
  completedAtMs?: number;
  studioStep?: DesignStudioStep;
  askedClarifierIds?: string[];
  customClarifications?: ClarificationQA[];
  scopeDraft?: string;
  scopeChecked?: boolean;
  selectedPaletteIds?: string[];
  customFlowNotes?: string;
  architectureChecked?: boolean;
  probeAnswers?: Record<string, string>;
  probeChoices?: Record<string, string>;
  probeChecked?: Record<string, boolean>;
}

export interface DrillDesignProgress {
  notes: string;
  revealed: boolean;
  completed: boolean;
}

export interface AppSettings {
  geminiApiKey: string;
  geminiModel: string;
}

export interface PersistedProgressState {
  schemaVersion: 1;
  activeDay: number;
  coding: Record<string, CodingProgress>;
  codingDrills: Record<string, DrillCodingProgress>;
  design: Record<string, DesignProgress>;
  designDrills: Record<string, DrillDesignProgress>;
  activeDates: string[]; // YYYY-MM-DD strings for streak tracking
  updatedAtMs: number;
}

export interface ExportPayload {
  app: 'interview-coach';
  schemaVersion: 1;
  exportedAtIso: string;
  progress: PersistedProgressState;
}
