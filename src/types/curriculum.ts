export type TracePrimitive =
  | 'hash_map'
  | 'linked_list_map'
  | 'stack_queue'
  | 'tree_trie'
  | 'heap_array'
  | 'graph_dag'
  | 'matrix_dp'
  | 'bit_array';

export interface TraceEntry {
  id: string;
  key: string;
  value: string;
  meta?: string;
}

export interface TraceNode {
  id: string;
  label: string;
  sub?: string;
  tag?: string;
  row?: number;
  col?: number;
}

export interface TraceEdge {
  from: string;
  to: string;
  label?: string;
  bidirectional?: boolean;
}

export interface TraceItem {
  id: string;
  label: string;
  sub?: string;
  pointer?: string;
}

export interface TraceMatrix {
  rowLabels: string[];
  colLabels: string[];
  cells: (string | number)[][];
  activeCell?: [number, number];
}

export interface TraceBit {
  index: number;
  value: 0 | 1;
  label?: string;
}

export interface TraceStep {
  title: string;
  caption: string;
  highlightLine?: number;
  activeIds?: string[];
  evictedIds?: string[];
  successIds?: string[];
  entries?: TraceEntry[];
  nodes?: TraceNode[];
  edges?: TraceEdge[];
  items?: TraceItem[];
  matrix?: TraceMatrix;
  bits?: TraceBit[];
}

export interface CodingTestCase {
  name: string;
  description: string;
  hidden?: boolean;
  assertCode: string;
  hint: string;
}

export interface CodingDrill {
  id: string;
  title: string;
  difficulty: 'Medium' | 'Hard';
  twist: string;
  prompt: string;
  examples: string;
  starterCode: string;
  tests: CodingTestCase[];
  perfectSolution: {
    insight: string;
    complexity: string;
    pitfalls: string[];
    pythonCode: string;
  };
}

export interface CodingProblem {
  id: string;
  day: number;
  title: string;
  difficulty: 'Medium' | 'Hard' | 'Staff+';
  sourceTag: string;
  bookAnchor: string;
  dsPrimitive: TracePrimitive;
  dsLabel: string;
  prompt: string;
  constraints: string[];
  examples: string;
  hints: string[];
  starterCode: string;
  tests: CodingTestCase[];
  perfectSolution: {
    insight: string;
    bruteForceVsOptimal: string;
    timeComplexity: string;
    spaceComplexity: string;
    pitfalls: string[];
    pythonCode: string;
    traceTitle: string;
    traceSteps: TraceStep[];
  };
  similarDrills: CodingDrill[];
}

export type DesignStageKey = 'scope' | 'high_level' | 'deep_dive' | 'wrap_up';

export interface DesignSignal {
  keywords: string[];
  concept: string;
  probeIfMissed: string;
}

export interface DesignQuickChip {
  label: string;
  template: string;
}

export interface DesignConversationStage {
  stage: DesignStageKey;
  label: string;
  interviewerOpening: string;
  expectedSignals: DesignSignal[];
  constraintTwist: string;
  quickChips: DesignQuickChip[];
}

export interface ArchDiagramNode {
  id: string;
  label: string;
  sub?: string;
  tier: 'edge' | 'core' | 'store' | 'async';
}

export interface ArchDiagramEdge {
  from: string;
  to: string;
  label?: string;
}

export interface ArchDiagram {
  nodes: ArchDiagramNode[];
  edges: ArchDiagramEdge[];
}

export interface DesignRubricItem {
  id: string;
  label: string;
  keywords: string[];
  weightNote: string;
}

export interface DesignDrill {
  id: string;
  title: string;
  twist: string;
  prompt: string;
  interviewerPrompt: string;
  rubricChecks: string[];
  perfectAnswer: {
    summary: string;
    qpsMath: string[];
    pythonSchema: string;
    keyTradeoffs: string[];
  };
}

export interface SystemDesignProblem {
  id: string;
  day: number;
  title: string;
  difficulty: 'Senior' | 'Staff+';
  sourceTag: string;
  bookAnchor: string;
  prompt: string;
  contextNotes: string[];
  stages: DesignConversationStage[];
  rubric: DesignRubricItem[];
  perfectAnswer: {
    step1ScopeAndMath: string[];
    step2HighLevelSummary: string;
    architecture: ArchDiagram;
    pythonApiAndSchema: string;
    step3DeepDiveTradeoffs: string[];
    step4WrapUpMindMap: string[];
  };
  similarDrills: DesignDrill[];
}

export interface DaySummary {
  day: number;
  week: 1 | 2 | 3 | 4;
  theme: string;
  codingTitle: string;
  codingDsLabel: string;
  designTitle: string;
  bookAnchor: string;
}

export interface DayModule {
  day: number;
  week: 1 | 2 | 3 | 4;
  theme: string;
  coding: CodingProblem;
  design: SystemDesignProblem;
}
