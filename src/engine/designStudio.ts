import type {
  ArchDiagram,
  ArchDiagramEdge,
  ArchDiagramNode,
  SystemDesignProblem,
} from '../types/curriculum';
import type { ChatTurn } from '../types/state';
import { CURATED_DESIGN_PROBES } from '../data/designStudioProbes';
import { extractCandidateArchitecture } from './liveDiagramBuilder';

type Tier = ArchDiagramNode['tier'];

export interface ClarifyingQuestionItem {
  id: string;
  category: string;
  question: string;
  answer: string;
}

export interface ScopeCheckFeedback {
  verdict: 'solid' | 'sharpen';
  headline: string;
  hitConcepts: string[];
  missingProbes: Array<{ concept: string; probe: string }>;
  mathAnchor: string[];
}

export interface PaletteComponent {
  id: string;
  label: string;
  sub: string;
  tier: Tier;
  isReference: boolean;
  whyRight?: string;
  tradeoffWarning?: string;
}

export interface ArchitectureSelectionReview {
  id: string;
  label: string;
  reason: string;
}

export interface ArchitectureCritique {
  coveragePct: number;
  headline: string;
  matchedLabels: string[];
  rightSelections: ArchitectureSelectionReview[];
  wrongSelections: ArchitectureSelectionReview[];
  skippedTraps: ArchitectureSelectionReview[];
  missingTierWarnings: string[];
  coachingNudges: string[];
  distractorWarnings: Array<{ label: string; reason: string }>;
}

export interface ProbeOption {
  id: string;
  label: string;
  isStrong: boolean;
  explanation: string;
}

export interface StaffProbeItem {
  id: string;
  badge: string;
  title: string;
  scenario: string;
  prompt: string;
  options: ProbeOption[];
  expectedKeywords: string[];
  staffPrinciple: string;
  tradeoffBullets: string[];
}

export interface ProbeFeedback {
  verdict: 'strong' | 'needs_sharpening';
  headline: string;
  choiceFeedback: string;
  defenseHighlights: string[];
  staffTakeaway: string;
  tradeoffBullets: string[];
}

export interface ProgressiveArchStep {
  stepNumber: number;
  totalSteps: number;
  title: string;
  whyThisLayer: string;
  addedTierLabel: string;
  diagram: ArchDiagram;
  highlightNodeIds: string[];
}

export interface WhiteboardDiff {
  nailed: ArchDiagramNode[];
  missed: ArchDiagramNode[];
  extra: ArchDiagramNode[];
  coveragePct: number;
}

function normalizeToken(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function textMatchesKeywords(rawText: string, keywords: string[]): boolean {
  const lower = rawText.toLowerCase();
  const normalized = normalizeToken(rawText);
  return keywords.some((kw) => {
    const k = kw.trim().toLowerCase();
    if (!k) return false;
    if (lower.includes(k)) return true;
    const kn = normalizeToken(k);
    return kn.length > 0 && normalized.includes(kn);
  });
}

function deterministicShift<T>(items: T[], seed: number): T[] {
  if (items.length <= 1) return [...items];
  const offset = Math.abs(seed) % items.length;
  return [...items.slice(offset), ...items.slice(0, offset)];
}

/**
 * Step 1: Converts each day's contextNotes into realistic Staff+ clarifying
 * questions the candidate actively asks before drawing architecture boxes.
 */
export function buildClarifyingQuestions(
  problem: SystemDesignProblem,
): ClarifyingQuestionItem[] {
  const notes = problem.contextNotes ?? [];
  const usedCategories = new Set<string>();

  return notes.map((note, idx) => {
    const lower = note.toLowerCase();
    let category = 'Key Requirement';
    let question = 'What main real-world rule or limit should shape our design?';

    if (
      /(qps|rps|requests\/sec|peak|traffic|throughput|events\/sec|billion|million|users|daily|volume|scale|per second)/.test(
        lower,
      ) &&
      !usedCategories.has('Traffic & Size')
    ) {
      category = 'Traffic & Size';
      question = 'How busy does this get at peak, and how much data do we need to handle?';
    } else if (
      /(latency|p99|p95|ms|sla|budget|real-time|seconds|fresh|fast|speed|slowest)/.test(lower) &&
      !usedCategories.has('Speed & Freshness')
    ) {
      category = 'Speed & Freshness';
      question = 'How fast must a response come back, even for the slowest 1% of requests?';
    } else if (
      /(fail|policy|safety|audit|privacy|personal|consistency|durab|region|tenant|abuse|security|compliance|eval|block|allow)/.test(
        lower,
      ) &&
      !usedCategories.has('Safety & Failure Rules')
    ) {
      category = 'Safety & Failure Rules';
      question =
        'If a safety check breaks or runs slow, should we block or allow—and what must we log?';
    }

    usedCategories.add(category);
    return {
      id: `clarify-${problem.id}-${idx}`,
      category,
      question,
      answer: note,
    };
  });
}

/**
 * Step 1 Check: Grades the candidate's concise scope & back-of-the-envelope summary
 * against Stage 1 expected signals and surfaces the reference numbers in plain English.
 */
export function evaluateScopeDraft(
  problem: SystemDesignProblem,
  scopeDraft: string,
  askedCount: number,
): ScopeCheckFeedback {
  const scopeStage = problem.stages[0];
  const signals = scopeStage?.expectedSignals ?? [];

  const hitConcepts: string[] = [];
  const missingProbes: Array<{ concept: string; probe: string }> = [];

  for (const sig of signals) {
    if (textMatchesKeywords(scopeDraft, sig.keywords)) {
      hitConcepts.push(sig.concept);
    } else {
      missingProbes.push({ concept: sig.concept, probe: sig.probeIfMissed });
    }
  }

  const hasNumbers = /\d/.test(scopeDraft);
  const solid =
    missingProbes.length === 0 ||
    (hitConcepts.length >= 1 && askedCount >= 2 && hasNumbers);

  let headline = 'Good start — sharpen these key numbers and rules';
  if (solid && missingProbes.length === 0) {
    headline = 'Clear goals & numbers — ready to sketch your diagram';
  } else if (!scopeDraft.trim()) {
    headline = 'Compare the reference goals and sizing math below';
  }

  return {
    verdict: solid ? 'solid' : 'sharpen',
    headline,
    hitConcepts,
    missingProbes,
    mathAnchor: problem.perfectAnswer.step1ScopeAndMath.slice(0, 3),
  };
}

const DISTRACTOR_POOL: readonly PaletteComponent[] = [
  {
    id: 'distractor_sticky_lb',
    label: 'Server-Pinned Sessions',
    sub: 'Keeps user state on 1 server',
    tier: 'edge',
    isReference: false,
    tradeoffWarning:
      'Pinning each user to one server’s local memory overloads busy machines during spikes and wipes progress if that server restarts. Keep app servers stateless and share fast state in a shared memory cache instead.',
  },
  {
    id: 'distractor_client_safety',
    label: 'Client-Side Safety Check',
    sub: 'Runs safety rules on user device',
    tier: 'edge',
    isReference: false,
    tradeoffWarning:
      'Running safety checks on a user’s phone or browser lets attackers skip or tamper with them. Always enforce safety and access rules on servers you control.',
  },
  {
    id: 'distractor_direct_db',
    label: 'Direct App → Database',
    sub: 'Skip entry guard & cache',
    tier: 'core',
    isReference: false,
    tradeoffWarning:
      'Letting user apps talk straight to storage skips login checks, rate limits, and safety rules—any traffic spike or bad actor can overwhelm or bypass your system.',
  },
  {
    id: 'distractor_sync_audit',
    label: 'Blocking Audit Writer',
    sub: 'Waits for log write before replying',
    tier: 'core',
    isReference: false,
    tradeoffWarning:
      'Making every live user wait until audit logs finish saving slows down replies and means a logging hiccup stalls your whole service. Send logs through a background queue instead.',
  },
  {
    id: 'distractor_cron_poll',
    label: 'Hourly Database Scanner',
    sub: 'Re-scans whole table hourly',
    tier: 'async',
    isReference: false,
    tradeoffWarning:
      'Scanning the main database every hour adds up to an hour of delay and slows down live users with heavy reads. A background event queue hands off new work right away without loading the main database.',
  },
  {
    id: 'distractor_unbounded_retry',
    label: 'Instant Retry Loop',
    sub: 'Retries failed calls non-stop',
    tier: 'async',
    isReference: false,
    tradeoffWarning:
      'Retrying failed calls immediately with no backoff or cutoff multiplies traffic 5–10x during a slowdown, turning a small hiccup into a full outage.',
  },
  {
    id: 'distractor_single_sql',
    label: 'One Shared Database',
    sub: 'All live + history writes',
    tier: 'store',
    isReference: false,
    tradeoffWarning:
      'Pushing fast counters, user records, and massive audit history into a single database creates one big write bottleneck—slow log writes end up slowing down live requests.',
  },
  {
    id: 'distractor_global_lock',
    label: 'Global Table Lock',
    sub: 'Locks whole table per write',
    tier: 'store',
    isReference: false,
    tradeoffWarning:
      'Locking a shared table on every write forces parallel requests to wait in single file, collapsing speed as soon as traffic climbs.',
  },
];

export function buildWhyComponentFits(node: ArchDiagramNode): string {
  const role = (node.sub || 'Essential part of this design').trim();
  switch (node.tier) {
    case 'edge':
      return `${role} — protects the front door so bursty or unsafe traffic is filtered before hitting core workers.`;
    case 'core':
      return `${role} — handles core decision work on the main request path.`;
    case 'store':
      return `${role} — keeps lookups fast or stores important state safely without overloading live workers.`;
    case 'async':
      return `${role} — runs off the main request path so users never wait on slower background work.`;
  }
}

/**
 * Step 2 Palette: Builds a curated component tray containing the problem's real
 * building blocks plus 3 tempting options that should not be chosen (spread across
 * distinct tiers), ordered deterministically so the user actively chooses.
 */
export function buildComponentPalette(
  problem: SystemDesignProblem,
): PaletteComponent[] {
  const refNodes = problem.perfectAnswer.architecture.nodes ?? [];
  const refItems: PaletteComponent[] = refNodes.map((n) => ({
    id: n.id,
    label: n.label,
    sub: n.sub ?? 'Core component',
    tier: n.tier,
    isReference: true,
    whyRight: buildWhyComponentFits(n),
  }));

  const existingLabels = new Set(refItems.map((i) => normalizeToken(i.label)));
  const tiers: Tier[] = ['edge', 'core', 'async', 'store'];
  const rotatedTiers = deterministicShift(tiers, problem.day);
  const distractors: PaletteComponent[] = [];

  for (const tier of rotatedTiers) {
    if (distractors.length >= 3) break;
    const candidates = DISTRACTOR_POOL.filter(
      (d) => d.tier === tier && !existingLabels.has(normalizeToken(d.label)),
    );
    if (candidates.length === 0) continue;
    const pickIndex =
      (Math.floor(problem.day / 4) + problem.day + tier.length) %
      candidates.length;
    distractors.push(candidates[pickIndex]);
  }

  const combined = [...refItems, ...distractors];
  const out: PaletteComponent[] = [];

  for (const tier of tiers) {
    const bucket = combined.filter((item) => item.tier === tier);
    out.push(...deterministicShift(bucket, problem.day + tier.length));
  }

  return out;
}

function dedupeEdges(
  edges: ArchDiagramEdge[],
  validIds: Set<string>,
): ArchDiagramEdge[] {
  const seen = new Set<string>();
  const out: ArchDiagramEdge[] = [];
  for (const edge of edges) {
    if (!validIds.has(edge.from) || !validIds.has(edge.to) || edge.from === edge.to) {
      continue;
    }
    const key = `${edge.from}->${edge.to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(edge);
  }
  return out;
}

/**
 * Step 2 Live Whiteboard: Combines tapped palette components + any components
 * or `A -> B` arrows written in customFlowNotes into a clean auto-wired SVG diagram.
 */
export function buildStudioWhiteboard(
  problem: SystemDesignProblem,
  selectedIds: string[],
  customFlowNotes: string,
): ArchDiagram {
  const palette = buildComponentPalette(problem);
  const paletteById = new Map(palette.map((p) => [p.id, p]));
  const nodeMap = new Map<string, ArchDiagramNode>();

  for (const id of selectedIds) {
    const item = paletteById.get(id);
    if (!item) continue;
    nodeMap.set(item.id, {
      id: item.id,
      label: item.label,
      sub: item.sub,
      tier: item.tier,
    });
  }

  // Also extract any components or explicit A -> B chains from the candidate's flow notes
  let parsedEdges: ArchDiagramEdge[] = [];
  if (customFlowNotes.trim()) {
    const syntheticTranscript: ChatTurn[] = [
      {
        id: 'notes',
        role: 'candidate',
        stage: 'high_level',
        text: customFlowNotes,
        timestampMs: 0,
      },
    ];
    const fromNotes = extractCandidateArchitecture(syntheticTranscript);
    const existingLabelNorms = new Set(
      Array.from(nodeMap.values()).map((n) => normalizeToken(n.label)),
    );
    const idRemap = new Map<string, string>();

    for (const node of fromNotes.nodes) {
      const norm = normalizeToken(node.label);
      // Avoid duplicating an already-tapped node with a near-identical label
      const matchExisting = Array.from(nodeMap.values()).find(
        (existing) =>
          normalizeToken(existing.label) === norm ||
          (norm.length >= 4 &&
            (normalizeToken(existing.label).includes(norm) ||
              norm.includes(normalizeToken(existing.label)))),
      );
      if (matchExisting) {
        idRemap.set(node.id, matchExisting.id);
      } else if (!existingLabelNorms.has(norm) && nodeMap.size < 12) {
        nodeMap.set(node.id, node);
        existingLabelNorms.add(norm);
        idRemap.set(node.id, node.id);
      }
    }

    parsedEdges = fromNotes.edges.map((e) => ({
      from: idRemap.get(e.from) ?? e.from,
      to: idRemap.get(e.to) ?? e.to,
      label: e.label,
    }));
  }

  const nodes = Array.from(nodeMap.values());
  if (nodes.length === 0) {
    return { nodes: [], edges: [] };
  }

  const validIds = new Set(nodes.map((n) => n.id));
  const edges: ArchDiagramEdge[] = [];

  // 1. Preserve exact reference edges whenever the candidate placed both endpoints
  for (const refEdge of problem.perfectAnswer.architecture.edges) {
    if (validIds.has(refEdge.from) && validIds.has(refEdge.to)) {
      edges.push(refEdge);
    }
  }

  // 2. Include explicit edges parsed from flow notes
  edges.push(...parsedEdges);

  // 3. Auto-connect any placed components that aren't wired yet across clean tiers
  const edgeNodes = nodes.filter((n) => n.tier === 'edge');
  const coreNodes = nodes.filter((n) => n.tier === 'core');
  const asyncNodes = nodes.filter((n) => n.tier === 'async');
  const storeNodes = nodes.filter((n) => n.tier === 'store');

  const connectedPairs = new Set(edges.map((e) => `${e.from}->${e.to}`));
  const hasIncoming = (id: string) => edges.some((e) => e.to === id);
  const hasOutgoing = (id: string) => edges.some((e) => e.from === id);

  const link = (from: string, to: string, label: string) => {
    const key = `${from}->${to}`;
    if (from !== to && !connectedPairs.has(key)) {
      edges.push({ from, to, label });
      connectedPairs.add(key);
    }
  };

  for (let i = 0; i < edgeNodes.length - 1; i += 1) {
    if (!hasOutgoing(edgeNodes[i].id) || !hasIncoming(edgeNodes[i + 1].id)) {
      link(edgeNodes[i].id, edgeNodes[i + 1].id, 'request');
    }
  }

  const edgeTail = edgeNodes[edgeNodes.length - 1];
  if (edgeTail && coreNodes.length > 0) {
    for (const c of coreNodes) {
      if (!hasIncoming(c.id)) {
        link(edgeTail.id, c.id, 'direct call');
      }
    }
  } else if (edgeTail && coreNodes.length === 0 && asyncNodes.length > 0) {
    link(edgeTail.id, asyncNodes[0].id, 'queue event');
  } else if (edgeTail && coreNodes.length === 0 && storeNodes.length > 0) {
    link(edgeTail.id, storeNodes[0].id, 'read / save');
  }

  const primaryCore = coreNodes[0];
  if (primaryCore) {
    for (const a of asyncNodes) {
      if (!hasIncoming(a.id)) {
        link(primaryCore.id, a.id, 'in background');
      }
    }
  }

  const primaryAsync = asyncNodes[asyncNodes.length - 1];
  for (const s of storeNodes) {
    if (!hasIncoming(s.id)) {
      if (primaryAsync && /(analytics|audit|archive|file|log|metric|history)/i.test(`${s.label} ${s.sub ?? ''}`)) {
        link(primaryAsync.id, s.id, 'save');
      } else if (primaryCore) {
        link(primaryCore.id, s.id, 'read / save');
      } else if (primaryAsync) {
        link(primaryAsync.id, s.id, 'save');
      }
    }
  }

  return {
    nodes,
    edges: dedupeEdges(edges, validIds),
  };
}

/**
 * Step 2 Check: Critiques the candidate's ACTUAL whiteboard SVG without spoiling
 * the full reference answer — pointing out nailed pieces, missing tiers, and anti-patterns.
 */
export function critiqueStudioArchitecture(
  problem: SystemDesignProblem,
  selectedIds: string[],
  whiteboard: ArchDiagram,
  customFlowNotes: string,
): ArchitectureCritique {
  const palette = buildComponentPalette(problem);
  const paletteById = new Map(palette.map((p) => [p.id, p]));
  const selectedSet = new Set(selectedIds);
  const refNodes = problem.perfectAnswer.architecture.nodes;

  const placedIds = new Set(whiteboard.nodes.map((n) => n.id));
  const placedNorms = whiteboard.nodes.map((n) => normalizeToken(n.label));

  const matchedNodes = refNodes.filter((refNode) => {
    if (placedIds.has(refNode.id)) return true;
    const refNorm = normalizeToken(refNode.label);
    return placedNorms.some(
      (pn) => pn === refNorm || (pn.length >= 4 && (pn.includes(refNorm) || refNorm.includes(pn))),
    );
  });

  const rightSelections: ArchitectureSelectionReview[] = matchedNodes.map(
    (node) => ({
      id: node.id,
      label: node.label,
      reason: buildWhyComponentFits(node),
    }),
  );

  const wrongSelections: ArchitectureSelectionReview[] = [];
  const distractorWarnings: Array<{ label: string; reason: string }> = [];
  for (const id of selectedIds) {
    const item = paletteById.get(id);
    if (item && !item.isReference && item.tradeoffWarning) {
      wrongSelections.push({
        id: item.id,
        label: item.label,
        reason: item.tradeoffWarning,
      });
      distractorWarnings.push({
        label: item.label,
        reason: item.tradeoffWarning,
      });
    }
  }

  const skippedTraps: ArchitectureSelectionReview[] = palette
    .filter((item) => !item.isReference && !selectedSet.has(item.id) && item.tradeoffWarning)
    .map((item) => ({
      id: item.id,
      label: item.label,
      reason: item.tradeoffWarning!,
    }));

  const tierNames: Record<Tier, string> = {
    edge: 'Front Door & Limits',
    core: 'Core Work',
    async: 'Background Pipelines',
    store: 'Memory & Storage',
  };
  const tierHints: Record<Tier, string> = {
    edge: 'Add a front-door guard (login check, rate limiter, or fast pre-filter) so bad or sudden traffic bursts never hit expensive workers directly.',
    core: 'Add the core workers that run the main checks, scoring, or routing decisions.',
    async: 'Add a background queue or pipeline so audit logging and slow follow-up jobs happen off the main path and never slow down users.',
    store: 'Add fast memory caching or durable storage so repeated lookups stay quick and important history is saved safely.',
  };

  const refTiers = new Set(refNodes.map((n) => n.tier));
  const placedTiers = new Set(
    whiteboard.nodes
      .filter((n) => {
        const item = paletteById.get(n.id);
        return !item || item.isReference;
      })
      .map((n) => n.tier),
  );
  const missingTierWarnings: string[] = [];

  for (const tier of ['edge', 'core', 'async', 'store'] as const) {
    if (refTiers.has(tier) && !placedTiers.has(tier)) {
      missingTierWarnings.push(`Missing ${tierNames[tier]}: ${tierHints[tier]}`);
    }
  }

  const highLevelStage = problem.stages[1];
  const combinedCorpus = `${whiteboard.nodes.map((n) => `${n.label} ${n.sub ?? ''}`).join(' ')} ${customFlowNotes}`;
  const coachingNudges: string[] = [];
  for (const sig of highLevelStage?.expectedSignals ?? []) {
    if (!textMatchesKeywords(combinedCorpus, sig.keywords)) {
      coachingNudges.push(sig.probeIfMissed);
    }
  }

  const coveragePct =
    refNodes.length > 0
      ? Math.round((matchedNodes.length / refNodes.length) * 100)
      : 0;

  let headline = `Good start (${rightSelections.length}/${refNodes.length} right choices) — check what is still missing`;
  if (whiteboard.nodes.length === 0) {
    headline = 'Choose the components this system needs above, then check your choices';
  } else if (wrongSelections.length > 0 && rightSelections.length > 0) {
    headline = `${rightSelections.length} right choice${rightSelections.length > 1 ? 's' : ''}, ${wrongSelections.length} to reconsider`;
  } else if (wrongSelections.length > 0) {
    headline = `Watch out — ${wrongSelections.length} choice${wrongSelections.length > 1 ? 's' : ''} should not be used here`;
  } else if (coveragePct >= 75 && missingTierWarnings.length === 0) {
    headline = `Strong choices (${rightSelections.length}/${refNodes.length} key pieces and 0 wrong picks)`;
  }

  return {
    coveragePct,
    headline,
    matchedLabels: matchedNodes.map((n) => n.label),
    rightSelections,
    wrongSelections,
    skippedTraps,
    missingTierWarnings,
    coachingNudges: coachingNudges.slice(0, 2),
    distractorWarnings,
  };
}

const SEMANTIC_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'how', 'you', 'your',
  'when', 'what', 'into', 'over', 'under', 'more', 'less', 'also', 'only',
  'just', 'one', 'two', 'new', 'all', 'not', 'can', 'are', 'will', 'does',
  'must', 'without', 'during', 'within', 'across', 'while', 'each', 'every',
  'about', 'avoid', 'handle', 'prevent', 'keep', 'make', 'use', 'using',
  'used', 'system', 'design', 'model', 'data', 'service', 'services',
  'between', 'before', 'after', 'than', 'then', 'their', 'they', 'them',
  'there', 'these', 'those', 'would', 'should', 'could', 'being', 'have',
  'has', 'had', 'been', 'were', 'was', 'but', 'its', 'per', 'via', 'both',
  'same', 'other', 'most', 'first', 'high', 'low', 'fast', 'slow', 'single',
  'full', 'real', 'time', 'work', 'path', 'step', 'need', 'needs', 'ensure',
  'ensures', 'lets', 'runs', 'running', 'instead', 'rather', 'through',
  'against', 'above', 'below', 'any', 'event', 'events', 'request',
  'requests', 'traffic', 'safety', 'check', 'checks', 'enforcement',
  'worker', 'workers', 'query', 'queries', 'gate', 'gates', 'tier', 'tiers',
  'layer', 'layers', 'policy', 'policies', 'author', 'authoring', 'eval',
  'evals', 'prompt', 'prompts', 'score', 'scores', 'scoring', 'rule', 'rules',
  'version', 'versions', 'checkpoint', 'checkpoints', 'api', 'plane', 'pool',
]);

function stemWord(word: string): string {
  if (word.startsWith('async')) return 'async';
  return word
    .replace(/ies$/, 'y')
    .replace(/ing$/, '')
    .replace(/tion$/, 't')
    .replace(/ed$/, '')
    .replace(/es$/, '')
    .replace(/s$/, '');
}

function extractSemanticTokens(text: string): Set<string> {
  const words = (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const out = new Set<string>();
  for (const w of words) {
    if (w.length < 3 || SEMANTIC_STOPWORDS.has(w)) continue;
    out.add(stemWord(w));
  }
  return out;
}

/**
 * Step 3: Returns 2 bespoke, semantically aligned Anthropic Staff+ Failure-Mode &
 * Trade-Off Probes for each day (Days 1–30) with domain-tailored distractors and zero truncation.
 */
export function buildStaffProbes(problem: SystemDesignProblem): StaffProbeItem[] {
  const curated = CURATED_DESIGN_PROBES[problem.day];
  const rawTradeoffs = problem.perfectAnswer.step3DeepDiveTradeoffs ?? [];
  const wrapUp = problem.perfectAnswer.step4WrapUpMindMap ?? [];

  if (curated) {
    return curated.map((entry, idx) => {
      const options = deterministicShift<ProbeOption>(
        [
          {
            id: entry.strong.id,
            label: entry.strong.label,
            isStrong: true,
            explanation: entry.strong.explanation,
          },
          {
            id: entry.distractors[0].id,
            label: entry.distractors[0].label,
            isStrong: false,
            explanation: entry.distractors[0].explanation,
          },
          {
            id: entry.distractors[1].id,
            label: entry.distractors[1].label,
            isStrong: false,
            explanation: entry.distractors[1].explanation,
          },
        ],
        problem.day + idx,
      );

      return {
        id: `${idx === 0 ? 'probe-mechanism' : 'probe-pivot'}-${problem.id}`,
        badge: entry.badge,
        title: entry.title,
        scenario: entry.scenario,
        prompt: entry.prompt,
        options,
        expectedKeywords: entry.expectedKeywords,
        staffPrinciple: entry.staffPrinciple,
        tradeoffBullets:
          idx === 0
            ? rawTradeoffs.slice(0, 2)
            : rawTradeoffs.slice(1).length > 0
              ? rawTradeoffs.slice(1)
              : wrapUp.slice(0, 2),
      };
    });
  }

  // Defensive fallback for any custom problem outside Days 1–30
  const fallbackA =
    rawTradeoffs[0] ??
    problem.perfectAnswer.step2HighLevelSummary ??
    'Decouple stateless request processing from durable storage with explicit versioned contracts.';
  const fallbackB =
    rawTradeoffs[1] ??
    wrapUp[0] ??
    'Isolate hot tenants with per-org quotas, shed non-critical load via circuit breakers, and preserve fail-closed safety invariants.';

  return [
    {
      id: `probe-mechanism-${problem.id}`,
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: `Core Trade-Off for ${problem.title}`,
      scenario:
        problem.stages[2]?.interviewerOpening ||
        `Walk through the primary data-plane bottleneck for ${problem.title}.`,
      prompt: `Which Staff+ strategy best handles the primary architectural trade-off in ${problem.title}?`,
      options: deterministicShift<ProbeOption>(
        [
          {
            id: 'opt-strong',
            label: fallbackA,
            isStrong: true,
            explanation:
              'Staff+ choice: balances latency, correctness, and clean decoupling with explicit operational bounds.',
          },
          {
            id: 'opt-sync-mono',
            label:
              'Run every validation check, database write, and audit log synchronously inside one API handler so the deployment stays monolithic.',
            isStrong: false,
            explanation:
              'Fails under production load: synchronous coupling ties tail latency and availability directly to your slowest downstream store.',
          },
          {
            id: 'opt-untyped',
            label:
              'Skip explicit version keys and idempotency tokens, letting callers retry raw payloads whenever a downstream worker times out.',
            isStrong: false,
            explanation:
              'Causes silent duplicate writes, policy drift during rollouts, and unreproducible safety audit trails.',
          },
        ],
        problem.day,
      ),
      expectedKeywords: Array.from(extractSemanticTokens(fallbackA)),
      staffPrinciple: fallbackA,
      tradeoffBullets: rawTradeoffs.slice(0, 2),
    },
    {
      id: `probe-pivot-${problem.id}`,
      badge: 'Deep Dive 2 • Failure Mode & Hardening',
      title: `Failure Modes for ${problem.title}`,
      scenario:
        problem.stages[2]?.constraintTwist ||
        `Stress-test failure modes and production hardening for ${problem.title}.`,
      prompt: `Which Staff+ safeguard best protects ${problem.title} under production stress?`,
      options: deterministicShift<ProbeOption>(
        [
          {
            id: 'opt-strong',
            label: fallbackB,
            isStrong: true,
            explanation:
              'Staff+ choice: degrades gracefully under stress while preserving safety invariants and healthy tenants.',
          },
          {
            id: 'opt-fail-open-all',
            label:
              'Turn off safety checks and per-user rate limits everywhere whenever response times run twice as slow as normal so uptime stays near 100%.',
            isStrong: false,
            explanation:
              'Dangerous for safety systems: attackers can deliberately trigger traffic spikes to bypass high-severity safety rules.',
          },
          {
            id: 'opt-unbounded-retry',
            label:
              'Retry failed downstream calls synchronously in a tight loop with no circuit breaker or load shedding until worker capacity recovers.',
            isStrong: false,
            explanation:
              'Triggers a retry storm that amplifies load 5-10x and turns a partial degradation into a full service outage.',
          },
        ],
        problem.day + 1,
      ),
      expectedKeywords: Array.from(extractSemanticTokens(fallbackB)),
      staffPrinciple: fallbackB,
      tradeoffBullets:
        rawTradeoffs.slice(1).length > 0 ? rawTradeoffs.slice(1) : wrapUp.slice(0, 2),
    },
  ];
}

export function evaluateProbeDefense(
  probe: StaffProbeItem,
  chosenOptionId: string | undefined,
  defenseText: string,
): ProbeFeedback {
  const chosenOption = probe.options.find((o) => o.id === chosenOptionId);
  const choseStrong = Boolean(chosenOption?.isStrong);
  const hitKeywords = probe.expectedKeywords.filter((kw) =>
    textMatchesKeywords(defenseText, [kw]),
  );
  const uniqueHits = Array.from(new Set(hitKeywords)).slice(0, 4);

  const defenseHighlights: string[] = [];
  if (uniqueHits.length > 0) {
    defenseHighlights.push(
      `Nice — your explanation covered key ideas: ${uniqueHits.join(', ')}.`,
    );
  }
  if (/trade[- ]?off|downside|cost|mitigat|fallback|budget|alert|risk|limit|slow/i.test(defenseText)) {
    defenseHighlights.push(
      'Great habit — you named the downside you accept and how to keep it safe.',
    );
  }

  const isStrong = choseStrong && (defenseText.trim().length >= 20 || uniqueHits.length >= 1);

  return {
    verdict: isStrong ? 'strong' : 'needs_sharpening',
    headline: choseStrong
      ? 'Right call — compare your reasoning with the takeaway below'
      : chosenOption
        ? 'That choice creates a real risk — here is why the safer design wins'
        : 'Review what works best and why below',
    choiceFeedback:
      chosenOption?.explanation ??
      'Pick one approach above and explain what downside you accept and how you protect against it.',
    defenseHighlights,
    staffTakeaway: probe.staffPrinciple,
    tradeoffBullets: probe.tradeoffBullets,
  };
}

const PROGRESSIVE_TIER_HINTS: Record<Tier, readonly string[]> = {
  edge: [
    'edge', 'front', 'door', 'gateway', 'entry', 'login', 'auth', 'rate', 'quota',
    'limit', 'client', 'proxy', 'holdback', 'buffer', 'workbench', 'blind', 'ui',
    'diff', 'kill-switch', 'guard', 'regional', 'shield',
  ],
  core: [
    'coordinator', 'orchestrat', 'router', 'engine', 'classifier', 'scorer',
    'filter', 'planner', 'compute', 'inference', 'worker', 'decision', 'model',
  ],
  store: [
    'cache', 'memory', 'store', 'storage', 'database', 'db', 'index', 'vault',
    'packfile', 'bundle', 'replica', 'ledger', 'state', 'metadata', 'snapshot',
    'archive', 'history', 'scoreboard', 'log', 'registry', 'file',
  ],
  async: [
    'background', 'async', 'queue', 'stream', 'audit', 'shadow', 'failed',
    'retry', 'batch', 'replay', 'pipeline', 'crawl', 'scrubber', 'grader',
    'probe', 'counter', 'monitor', 'downsample',
  ],
};

function formatAddedNodesSummary(nodes: ArchDiagramNode[]): string {
  return nodes
    .map((n) => (n.sub ? `${n.label} (${n.sub})` : n.label))
    .join(', ');
}

function buildNodeGroundedLayerWhy(
  problem: SystemDesignProblem,
  tier: Tier,
  addedNodes: ArchDiagramNode[],
  allNodes: ArchDiagramNode[],
  usedBullets: Set<string>,
): string {
  const nodeList = formatAddedNodesSummary(addedNodes);

  if (tier === 'core' && problem.perfectAnswer.step2HighLevelSummary) {
    return `Adds ${nodeList}. ${problem.perfectAnswer.step2HighLevelSummary}`;
  }

  const nodeCorpus = addedNodes.map((n) => `${n.label} ${n.sub ?? ''}`).join(' ');
  const nodeTokens = extractSemanticTokens(nodeCorpus);
  const otherNodesCorpus = allNodes
    .filter((n) => n.tier !== tier)
    .map((n) => `${n.label} ${n.sub ?? ''}`)
    .join(' ');
  const otherNodeTokens = extractSemanticTokens(otherNodesCorpus);

  const tierHintTokens = new Set(PROGRESSIVE_TIER_HINTS[tier].map(stemWord));
  const conflictingTierHints = new Set<string>();
  for (const otherTier of ['edge', 'core', 'store', 'async'] as const) {
    if (otherTier === tier) continue;
    for (const h of PROGRESSIVE_TIER_HINTS[otherTier]) {
      const s = stemWord(h);
      if (!tierHintTokens.has(s)) conflictingTierHints.add(s);
    }
  }

  const candidateBullets = [
    ...(problem.perfectAnswer.step1ScopeAndMath ?? []),
    ...(problem.perfectAnswer.step3DeepDiveTradeoffs ?? []),
    ...(problem.perfectAnswer.step4WrapUpMindMap ?? []),
  ];

  let bestBullet = '';
  let bestScore = 0;

  for (const bullet of candidateBullets) {
    if (usedBullets.has(bullet)) continue;
    const bt = extractSemanticTokens(bullet);

    let uniqueNodeHits = 0;
    let sharedNodeHits = 0;
    let otherOnlyNodeHits = 0;
    for (const tok of nodeTokens) {
      if (bt.has(tok)) {
        if (otherNodeTokens.has(tok)) {
          sharedNodeHits += 1;
        } else {
          uniqueNodeHits += 1;
        }
      }
    }
    for (const tok of otherNodeTokens) {
      if (bt.has(tok) && !nodeTokens.has(tok)) {
        otherOnlyNodeHits += 1;
      }
    }

    let tierHits = 0;
    let conflictHits = 0;
    for (const hint of tierHintTokens) {
      if (bt.has(hint)) tierHits += 1;
    }
    for (const ch of conflictingTierHints) {
      if (bt.has(ch) && !nodeTokens.has(ch)) conflictHits += 1;
    }

    // Reject bullets that primarily describe another tier's distinct nodes
    if (uniqueNodeHits === 0) continue;
    if (otherOnlyNodeHits > uniqueNodeHits + sharedNodeHits) continue;
    if (conflictHits > tierHits + uniqueNodeHits) continue;

    const score = uniqueNodeHits * 5 + sharedNodeHits * 2 + tierHits - otherOnlyNodeHits * 3 - conflictHits;
    if (score > bestScore) {
      bestScore = score;
      bestBullet = bullet;
    }
  }

  if (bestBullet && bestScore >= 5) {
    usedBullets.add(bestBullet);
    return `Adds ${nodeList}. ${bestBullet}`;
  }

  const tierFallbacks: Record<Tier, string> = {
    edge: `Adds ${nodeList} at the front door to check who is calling, cap sudden traffic bursts, and stop obvious misuse before it reaches expensive workers.`,
    core: `Adds ${nodeList} to handle the main decision work and pass clean, structured Python records between steps.`,
    store: `Adds ${nodeList} to keep frequent lookups fast in memory and save important history safely without bogging down live workers.`,
    async: `Adds ${nodeList} to move slow logging, retries, and heavy checks into the background so users never wait on them.`,
  };

  return tierFallbacks[tier];
}

/**
 * Phase 3 Progressive Reference Walkthrough: Builds the Reference Architecture
 * layer-by-layer (Front Door -> +Core -> +Storage -> +Background) with plain-English
 * explanations grounded in the exact components added at each step.
 */
export function buildProgressiveReferenceSteps(
  problem: SystemDesignProblem,
): ProgressiveArchStep[] {
  const ref = problem.perfectAnswer.architecture;
  const order: Array<{
    tier: Tier;
    title: string;
    tierLabel: string;
  }> = [
    {
      tier: 'edge',
      title: 'Step 1: Front Door & Traffic Guards',
      tierLabel: 'Front Door & Limits',
    },
    {
      tier: 'core',
      title: 'Step 2: Core Decision Work',
      tierLabel: 'Core Work',
    },
    {
      tier: 'store',
      title: 'Step 3: Fast Memory & Durable Storage',
      tierLabel: 'Memory & Storage',
    },
    {
      tier: 'async',
      title: 'Step 4: Background Pipelines & Safety Nets',
      tierLabel: 'Background Pipelines',
    },
  ];

  const activeStages = order.filter((entry) =>
    ref.nodes.some((n) => n.tier === entry.tier),
  );
  const totalSteps = activeStages.length;
  const cumulativeNodes: ArchDiagramNode[] = [];
  const steps: ProgressiveArchStep[] = [];
  const usedBullets = new Set<string>();

  activeStages.forEach((stage, idx) => {
    const addedNodes = ref.nodes.filter((n) => n.tier === stage.tier);
    cumulativeNodes.push(...addedNodes);
    const visibleIds = new Set(cumulativeNodes.map((n) => n.id));
    const visibleEdges = ref.edges.filter(
      (e) => visibleIds.has(e.from) && visibleIds.has(e.to),
    );

    steps.push({
      stepNumber: idx + 1,
      totalSteps,
      title: stage.title.replace(/^Step \d+:/, `Step ${idx + 1}:`),
      whyThisLayer: buildNodeGroundedLayerWhy(
        problem,
        stage.tier,
        addedNodes,
        ref.nodes,
        usedBullets,
      ),
      addedTierLabel: stage.tierLabel,
      diagram: {
        nodes: [...cumulativeNodes],
        edges: visibleEdges,
      },
      highlightNodeIds: addedNodes.map((n) => n.id),
    });
  });

  return steps;
}

export function diffWhiteboardVsReference(
  candidate: ArchDiagram,
  reference: ArchDiagram,
): WhiteboardDiff {
  const candIds = new Set(candidate.nodes.map((n) => n.id));
  const candNorms = candidate.nodes.map((n) => normalizeToken(n.label));

  const isMatched = (refNode: ArchDiagramNode) => {
    if (candIds.has(refNode.id)) return true;
    const refNorm = normalizeToken(refNode.label);
    return candNorms.some(
      (cn) => cn === refNorm || (cn.length >= 4 && (cn.includes(refNorm) || refNorm.includes(cn))),
    );
  };

  const nailed = reference.nodes.filter(isMatched);
  const missed = reference.nodes.filter((n) => !isMatched(n));

  const refIds = new Set(reference.nodes.map((n) => n.id));
  const refNorms = reference.nodes.map((n) => normalizeToken(n.label));
  const extra = candidate.nodes.filter((cand) => {
    if (refIds.has(cand.id)) return false;
    const cn = normalizeToken(cand.label);
    return !refNorms.some(
      (rn) => rn === cn || (cn.length >= 4 && (cn.includes(rn) || rn.includes(cn))),
    );
  });

  const coveragePct =
    reference.nodes.length > 0
      ? Math.round((nailed.length / reference.nodes.length) * 100)
      : 0;

  return { nailed, missed, extra, coveragePct };
}
