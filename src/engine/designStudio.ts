import type {
  ArchDiagram,
  ArchDiagramEdge,
  ArchDiagramNode,
  SystemDesignProblem,
} from '../types/curriculum';
import type { ChatTurn } from '../types/state';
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
  tradeoffWarning?: string;
}

export interface ArchitectureCritique {
  coveragePct: number;
  headline: string;
  matchedLabels: string[];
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
    let category = 'Operational Scope';
    let question = 'What key operational constraint should anchor our design?';

    if (
      /(qps|rps|requests\/sec|peak|traffic|throughput|events\/sec|billion|million|users|daily|volume|scale)/.test(
        lower,
      ) &&
      !usedCategories.has('Scale & Load')
    ) {
      category = 'Scale & Load';
      question = 'What peak traffic, QPS, and data volume must we size for?';
    } else if (
      /(latency|p99|p95|ms|sla|budget|real-time|seconds|fresh)/.test(lower) &&
      !usedCategories.has('Latency & SLA')
    ) {
      category = 'Latency & SLA';
      question = 'What latency budget (p99) and freshness SLA are required?';
    } else if (
      /(fail|policy|safety|audit|privacy|pii|consistency|durab|region|tenant|abuse|security|compliance|eval)/.test(
        lower,
      ) &&
      !usedCategories.has('Safety & Failure Policy')
    ) {
      category = 'Safety & Failure Policy';
      question =
        'What failure policy (fail-closed vs. fail-open), safety, or audit guarantees apply?';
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
 * against Stage 1 expected signals and surfaces the exact reference math.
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

  let headline = 'Good framing — tighten these Staff+ scope details';
  if (solid && missingProbes.length === 0) {
    headline = 'Strong scope & numbers — ready to build your architecture';
  } else if (!scopeDraft.trim()) {
    headline = 'Compare the reference scope & capacity math below';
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
    id: 'distractor_direct_db',
    label: 'Direct Client → DB',
    sub: 'Skip gateway & cache',
    tier: 'core',
    isReference: false,
    tradeoffWarning:
      'Exposing storage directly to clients bypasses auth, rate limiting, and safety enforcement — a Staff+ red flag.',
  },
  {
    id: 'distractor_sticky_lb',
    label: 'Sticky Session LB',
    sub: 'Stateful in-RAM pin',
    tier: 'edge',
    isReference: false,
    tradeoffWarning:
      'Sticky in-memory sessions cause hot-node imbalance during traffic spikes and lose state on pod restarts; prefer stateless routing + Redis.',
  },
  {
    id: 'distractor_cron_poll',
    label: 'Hourly Cron Poller',
    sub: 'Batch DB scan',
    tier: 'async',
    isReference: false,
    tradeoffWarning:
      'Polling the primary database on a cron timer adds stale lag and heavy table scans; event streaming (Kafka / queue) scales cleanly.',
  },
  {
    id: 'distractor_single_sql',
    label: 'Single Unsharded DB',
    sub: 'All hot & cold writes',
    tier: 'store',
    isReference: false,
    tradeoffWarning:
      'Pushing hot counters, metadata, and high-volume audit logs into one unsharded DB creates a single write bottleneck.',
  },
];

/**
 * Step 2 Palette: Builds a curated tap-to-build component tray containing the
 * problem's real architecture building blocks + 3 realistic trade-off distractors,
 * ordered deterministically within each tier so the candidate actively decides.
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
  }));

  const existingLabels = new Set(refItems.map((i) => normalizeToken(i.label)));
  const distractors = deterministicShift(
    DISTRACTOR_POOL.filter((d) => !existingLabels.has(normalizeToken(d.label))),
    problem.day,
  ).slice(0, 3);

  const combined = [...refItems, ...distractors];
  const tiers: Tier[] = ['edge', 'core', 'async', 'store'];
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
      link(edgeNodes[i].id, edgeNodes[i + 1].id, 'HTTPS');
    }
  }

  const edgeTail = edgeNodes[edgeNodes.length - 1];
  if (edgeTail && coreNodes.length > 0) {
    for (const c of coreNodes) {
      if (!hasIncoming(c.id)) {
        link(edgeTail.id, c.id, 'sync RPC');
      }
    }
  } else if (edgeTail && coreNodes.length === 0 && asyncNodes.length > 0) {
    link(edgeTail.id, asyncNodes[0].id, 'publish');
  } else if (edgeTail && coreNodes.length === 0 && storeNodes.length > 0) {
    link(edgeTail.id, storeNodes[0].id, 'read / write');
  }

  const primaryCore = coreNodes[0];
  if (primaryCore) {
    for (const a of asyncNodes) {
      if (!hasIncoming(a.id)) {
        link(primaryCore.id, a.id, 'async event');
      }
    }
  }

  const primaryAsync = asyncNodes[asyncNodes.length - 1];
  for (const s of storeNodes) {
    if (!hasIncoming(s.id)) {
      if (primaryAsync && /(olap|clickhouse|audit|archive|s3|log|metric)/i.test(`${s.label} ${s.sub ?? ''}`)) {
        link(primaryAsync.id, s.id, 'persist');
      } else if (primaryCore) {
        link(primaryCore.id, s.id, 'read / write');
      } else if (primaryAsync) {
        link(primaryAsync.id, s.id, 'sink');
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

  const distractorWarnings: Array<{ label: string; reason: string }> = [];
  for (const id of selectedIds) {
    const item = paletteById.get(id);
    if (item && !item.isReference && item.tradeoffWarning) {
      distractorWarnings.push({ label: item.label, reason: item.tradeoffWarning });
    }
  }

  const tierNames: Record<Tier, string> = {
    edge: 'Edge & Ingress',
    core: 'Core Services',
    async: 'Async & Streaming',
    store: 'Storage & State',
  };
  const tierHints: Record<Tier, string> = {
    edge: 'Add an Edge & Ingress guard (gateway, rate limiter, or pre-filter) so bad or bursty traffic never hits core compute directly.',
    core: 'Add the Core Service layer that owns business logic, scoring, or orchestration.',
    async: 'Add an Async & Streaming pipeline (queue / event bus) so audit logging, fan-out, or slow jobs stay off the hot latency path.',
    store: 'Add a Storage & State layer (cache, metadata DB, or OLAP store) for durable state and fast lookups.',
  };

  const refTiers = new Set(refNodes.map((n) => n.tier));
  const placedTiers = new Set(whiteboard.nodes.map((n) => n.tier));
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

  let headline = 'Good start — address these architecture gaps';
  if (whiteboard.nodes.length === 0) {
    headline = 'Tap 3–5 components above to sketch your architecture first';
  } else if (coveragePct >= 75 && distractorWarnings.length === 0 && missingTierWarnings.length === 0) {
    headline = `Solid architecture (${matchedNodes.length}/${refNodes.length} key components wired cleanly!)`;
  } else if (distractorWarnings.length > 0) {
    headline = `Watch out: ${distractorWarnings.length} choice${distractorWarnings.length > 1 ? 's' : ''} will bottleneck under Staff+ scale`;
  }

  return {
    coveragePct,
    headline,
    matchedLabels: matchedNodes.map((n) => n.label),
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
  'layer', 'layers',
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

interface ParsedTradeoff {
  topic: string;
  detail: string;
  full: string;
}

function parseTradeoff(raw: string): ParsedTradeoff {
  const cleaned = raw.trim();
  const colonIdx = cleaned.indexOf(': ');
  if (colonIdx >= 4 && colonIdx <= 76) {
    const topic = cleaned.slice(0, colonIdx).trim();
    const rest = cleaned.slice(colonIdx + 2).trim();
    const detail = /^[a-z]/.test(rest)
      ? `${rest[0].toUpperCase()}${rest.slice(1)}`
      : rest;
    return { topic, detail, full: cleaned };
  }
  const verbMatch = cleaned.match(
    /^([^.,;]+?)\s+(?:lets|prevents|eliminates|ensures|stops|cuts|keeps|allows|avoids)\b/i,
  );
  const topic = verbMatch
    ? verbMatch[1].trim()
    : cleaned.split(/[.,]/)[0].slice(0, 64).trim();
  return { topic, detail: cleaned, full: cleaned };
}

function lowerTopicStart(topic: string): string {
  const trimmed = topic.trim();
  if (!trimmed) return 'this trade-off';
  // Preserve acronyms, digits, or proper names like CRDT, CRP, HNSW, 3x, 1:1, Mercator
  if (/^[0-9]/.test(trimmed) || /^[A-Z]{2,}/.test(trimmed) || /^Mercator\b/.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed[0].toLowerCase()}${trimmed.slice(1)}`;
}

function scoreTextAgainstTradeoff(
  text: string,
  parsed: ParsedTradeoff,
): { score: number; topicHits: number; detailHits: number } {
  const textTokens = extractSemanticTokens(text);
  const topicTokens = extractSemanticTokens(parsed.topic);
  const detailTokens = extractSemanticTokens(parsed.detail);
  let topicHits = 0;
  let detailHits = 0;
  for (const t of topicTokens) {
    if (textTokens.has(t)) topicHits += 1;
  }
  for (const t of detailTokens) {
    if (textTokens.has(t) && !topicTokens.has(t)) detailHits += 1;
  }
  return {
    score: topicHits * 3 + detailHits,
    topicHits,
    detailHits,
  };
}

function pickProbeDistractors(
  corpus: string,
  isPivot: boolean,
): [
  { id: string; label: string; explanation: string },
  { id: string; label: string; explanation: string },
] {
  const lower = corpus.toLowerCase();

  if (/(cache|redis|poison|ttl|stale|invalidat)/.test(lower)) {
    return [
      {
        id: 'opt-flat-ttl',
        label:
          'Store raw decision entries in Redis on a flat 30-minute TTL without version keys and run manual full-cluster flushes after policy rollouts.',
        explanation:
          'Creates a dangerous stale-ALLOW window during rollouts and triggers a thundering herd against GPU workers on every manual cache flush.',
      },
      {
        id: 'opt-no-cache-sync',
        label:
          'Skip caching completely and execute every deterministic rule, model inference, and audit write synchronously inside one request handler.',
        explanation:
          'Wastes GPU capacity on repeated payloads and couples tail latency directly to downstream audit storage.',
      },
    ];
  }

  if (/(packfile|erasure|replic|metadata|s3|bucket|holdout|checkpoint|contamination)/.test(lower)) {
    return [
      {
        id: 'opt-flat-sql-store',
        label:
          'Store every artifact as an individual row in one primary SQL database with synchronous 3x cross-region writes on the hot request path.',
        explanation:
          'Explodes metadata index size at billion-object scale and turns cross-region storage latency into a global throughput bottleneck.',
      },
      {
        id: 'opt-shared-iam-bucket',
        label:
          'Grant training and evaluation workers shared read-write IAM credentials on one unified bucket to avoid cross-bucket isolation overhead.',
        explanation:
          'Breaks the structural train/eval contamination wall so an accidental training job can memorize holdout safety benchmarks.',
      },
    ];
  }

  if (/(grader|rubric|kappa|blind|anchor|canary|variance|calibration|judge|audit)/.test(lower)) {
    return [
      {
        id: 'opt-uncalibrated-promote',
        label:
          'Promote new LLM grader prompts directly into blocking release gates after a single uncalibrated sample run at default temperature.',
        explanation:
          'Silent prompt variance and unmeasured false negatives will either block safe launches or let regressions slip through unflagged.',
      },
      {
        id: 'opt-labeled-ab',
        label:
          'Expose checkpoint version names, model sizes, and historical pass rates inline during grading so reviewers can resolve edge cases faster.',
        explanation:
          'Introduces confirmation bias and unblinded preference drift, invalidating comparative safety measurements across checkpoints.',
      },
    ];
  }

  if (/(chunk|token|prefill|decode|truncat|window|stride|holdback|prefix)/.test(lower)) {
    return [
      {
        id: 'opt-truncate-front',
        label:
          'Truncate long prompts to the first 4k tokens and bypass deeper scoring whenever batch queue depth crosses 2x your p99 latency budget.',
        explanation:
          'Attackers can trivially pad benign text in front of harmful payloads or trigger load spikes to bypass safety classification.',
      },
      {
        id: 'opt-full-buffer-block',
        label:
          'Buffer the entire multi-thousand-token response in memory until generation finishes before running one synchronous post-check.',
        explanation:
          'Destroys streaming time-to-first-token (TTFT) and exhausts gateway memory under high concurrency.',
      },
    ];
  }

  if (/(partition|kafka|queue|broker|cardinality|metric|alert|velocity|flood|sybil|graph|pagination|offset)/.test(lower)) {
    return [
      {
        id: 'opt-shared-queue-retry',
        label:
          'Route critical safety events and bulk low-priority jobs through one shared queue with unbounded synchronous retries on downstream errors.',
        explanation:
          'Lets bulk backlogs starve urgent safety enforcement and amplifies partial outages into cascading retry storms.',
      },
      {
        id: 'opt-unbounded-scan',
        label:
          'Keep raw unbounded labels and deep offset scans on the primary index, then rely on an hourly batch cron job to prune hot keys.',
        explanation:
          'Blows up RAM cardinality and O(offset) scatter-gather costs long before an hourly cleanup job ever runs.',
      },
    ];
  }

  if (isPivot) {
    return [
      {
        id: 'opt-fail-open-all',
        label:
          'Fail open globally and bypass safety checks or tenant quotas whenever p99 latency exceeds 2x SLA so nominal uptime stays near 100%.',
        explanation:
          'Unacceptable for Anthropic Safeguards: attackers can intentionally induce load spikes to bypass high-severity safety invariants.',
      },
      {
        id: 'opt-unbounded-retry',
        label:
          'Retry failed downstream calls synchronously in a tight loop with no circuit breaker or load shedding until worker capacity recovers.',
        explanation:
          'Triggers a retry storm that amplifies load 5-10x and turns a partial degradation into a full service outage.',
      },
    ];
  }

  return [
    {
      id: 'opt-sync-mono',
      label:
        'Run every validation check, database write, and audit log synchronously inside one API handler so the deployment stays monolithic.',
      explanation:
        'Fails under production load: synchronous coupling ties tail latency and availability directly to your slowest downstream store.',
    },
    {
      id: 'opt-untyped',
      label:
        'Skip explicit version keys and idempotency tokens, letting callers retry raw payloads whenever a downstream worker times out.',
      explanation:
        'Causes silent duplicate writes, policy drift during rollouts, and unreproducible safety audit trails.',
    },
  ];
}

/**
 * Step 3: Builds 2 semantically aligned Anthropic Staff+ Failure-Mode & Trade-Off
 * Probes from each day's real curriculum with zero text truncation and balanced options.
 */
export function buildStaffProbes(problem: SystemDesignProblem): StaffProbeItem[] {
  const stage1 = problem.stages[0];
  const stage2 = problem.stages[1];
  const stage3 = problem.stages[2];
  const stage4 = problem.stages[3];
  const rawTradeoffs = problem.perfectAnswer.step3DeepDiveTradeoffs ?? [];
  const wrapUp = problem.perfectAnswer.step4WrapUpMindMap ?? [];

  const parsedTradeoffs = rawTradeoffs.map(parseTradeoff);
  const fallbackTradeoff = parseTradeoff(
    wrapUp[0] ??
      'Graceful degradation: isolate hot tenants with per-org quotas, shed non-critical load via circuit breakers, and preserve fail-closed safety invariants.',
  );

  // 1. Find the strongest Constraint Pivot <-> Trade-Off match for Deep Dive 2
  const candidateTwists = [
    stage3?.constraintTwist,
    stage4?.constraintTwist,
    stage2?.constraintTwist,
    stage1?.constraintTwist,
  ].filter((t): t is string => Boolean(t && t.trim()));

  let bestPivotMatch: {
    score: number;
    topicHits: number;
    detailHits: number;
    twist: string;
    tIdx: number;
  } = { score: 0, topicHits: 0, detailHits: 0, twist: '', tIdx: -1 };

  for (const twist of candidateTwists) {
    parsedTradeoffs.forEach((tr, tIdx) => {
      const res = scoreTextAgainstTradeoff(twist, tr);
      if (res.score > bestPivotMatch.score) {
        bestPivotMatch = { ...res, twist, tIdx };
      }
    });
  }

  const hasStrongPivotMatch =
    bestPivotMatch.tIdx >= 0 &&
    ((bestPivotMatch.topicHits >= 1 && bestPivotMatch.detailHits >= 2) ||
      bestPivotMatch.detailHits >= 3 ||
      (bestPivotMatch.topicHits >= 2 && bestPivotMatch.detailHits >= 1));

  const pivotTradeoffIdx = hasStrongPivotMatch
    ? bestPivotMatch.tIdx
    : parsedTradeoffs.length > 1
      ? 1
      : 0;
  const primaryTradeoffIdx =
    parsedTradeoffs.length > 1 ? (pivotTradeoffIdx === 0 ? 1 : 0) : 0;

  const primaryParsed = parsedTradeoffs[primaryTradeoffIdx] ?? fallbackTradeoff;
  const pivotParsed = parsedTradeoffs[pivotTradeoffIdx] ?? fallbackTradeoff;

  // 2. Build Probe 1 prompt directly grounded in primaryParsed (use stage probe ONLY if topic strongly matches)
  const allSignals = [
    ...(stage2?.expectedSignals ?? []),
    ...(stage3?.expectedSignals ?? []),
    ...(stage4?.expectedSignals ?? []),
  ];
  let matchedSignalPrompt: string | null = null;
  let bestSigTopicHits = 0;
  for (const sig of allSignals) {
    const res = scoreTextAgainstTradeoff(
      `${sig.concept} ${sig.probeIfMissed}`,
      primaryParsed,
    );
    if (res.topicHits >= 2 && res.topicHits > bestSigTopicHits) {
      bestSigTopicHits = res.topicHits;
      matchedSignalPrompt = sig.probeIfMissed;
    }
  }

  const primaryPrompt =
    matchedSignalPrompt ??
    (primaryParsed.topic.includes(' vs ')
      ? `Which Staff+ decision best resolves ${primaryParsed.topic} for ${problem.title}, and what operational downside do you accept?`
      : `Which Staff+ approach best addresses ${lowerTopicStart(primaryParsed.topic)} in ${problem.title} without sacrificing latency or correctness?`);

  const open2Score = scoreTextAgainstTradeoff(
    stage2?.interviewerOpening ?? '',
    primaryParsed,
  ).score;
  const open3Score = scoreTextAgainstTradeoff(
    stage3?.interviewerOpening ?? '',
    primaryParsed,
  ).score;
  const primaryScenario =
    (open3Score >= open2Score ? stage3?.interviewerOpening : stage2?.interviewerOpening) ||
    stage3?.interviewerOpening ||
    stage2?.interviewerOpening ||
    `Walk through the core bottleneck and data-plane trade-off for ${problem.title}.`;

  // 3. Build Probe 2 scenario & prompt directly grounded in pivotParsed
  const pivotScenario = hasStrongPivotMatch
    ? bestPivotMatch.twist
    : stage4?.interviewerOpening ||
      stage3?.interviewerOpening ||
      `Stress-test failure modes and production hardening for ${problem.title}.`;

  const pivotPrompt = hasStrongPivotMatch
    ? `Under this constraint pivot, which Staff+ strategy handles ${lowerTopicStart(pivotParsed.topic)} cleanly while protecting safety invariants and latency?`
    : pivotParsed.topic.includes(' vs ')
      ? `Which Staff+ trade-off best resolves ${pivotParsed.topic} under production stress, and how do you mitigate its downside?`
      : `Which Staff+ strategy best handles ${lowerTopicStart(pivotParsed.topic)} under production stress, and how do you mitigate its downside?`;

  const [p1DistA, p1DistB] = pickProbeDistractors(
    `${primaryParsed.full} ${primaryScenario}`,
    false,
  );
  const [p2DistA, p2DistB] = pickProbeDistractors(
    `${pivotParsed.full} ${pivotScenario}`,
    true,
  );

  const probe1Options = deterministicShift<ProbeOption>(
    [
      {
        id: 'opt-strong',
        label: primaryParsed.detail,
        isStrong: true,
        explanation:
          'Staff+ choice: balances latency, correctness, and clean decoupling with explicit operational bounds.',
      },
      {
        id: p1DistA.id,
        label: p1DistA.label,
        isStrong: false,
        explanation: p1DistA.explanation,
      },
      {
        id: p1DistB.id,
        label: p1DistB.label,
        isStrong: false,
        explanation: p1DistB.explanation,
      },
    ],
    problem.day,
  );

  const probe2Options = deterministicShift<ProbeOption>(
    [
      {
        id: 'opt-strong',
        label: pivotParsed.detail,
        isStrong: true,
        explanation:
          'Staff+ choice: degrades gracefully under stress while preserving safety invariants and healthy tenants.',
      },
      {
        id: p2DistA.id,
        label: p2DistA.label,
        isStrong: false,
        explanation: p2DistA.explanation,
      },
      {
        id: p2DistB.id,
        label: p2DistB.label,
        isStrong: false,
        explanation: p2DistB.explanation,
      },
    ],
    problem.day + 1,
  );

  const primaryKeywords = Array.from(
    new Set([
      ...extractSemanticTokens(primaryParsed.full),
      ...(stage2?.expectedSignals.flatMap((s) => s.keywords) ?? []),
      ...(stage3?.expectedSignals.flatMap((s) => s.keywords) ?? []),
    ]),
  );

  const pivotKeywords = Array.from(
    new Set([
      ...extractSemanticTokens(pivotParsed.full),
      ...(stage3?.expectedSignals.flatMap((s) => s.keywords) ?? []),
      ...(stage4?.expectedSignals.flatMap((s) => s.keywords) ?? []),
    ]),
  );

  return [
    {
      id: `probe-mechanism-${problem.id}`,
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: primaryParsed.topic,
      scenario: primaryScenario,
      prompt: primaryPrompt,
      options: probe1Options,
      expectedKeywords: primaryKeywords,
      staffPrinciple: primaryParsed.full,
      tradeoffBullets: rawTradeoffs.slice(0, 2),
    },
    {
      id: `probe-pivot-${problem.id}`,
      badge: hasStrongPivotMatch
        ? 'Deep Dive 2 • Anthropic Constraint Pivot'
        : 'Deep Dive 2 • Failure Mode & Hardening',
      title: pivotParsed.topic,
      scenario: pivotScenario,
      prompt: pivotPrompt,
      options: probe2Options,
      expectedKeywords: pivotKeywords,
      staffPrinciple: pivotParsed.full,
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
      `Your reasoning addressed key Staff+ signals: ${uniqueHits.join(', ')}.`,
    );
  }
  if (/trade[- ]?off|downside|cost|mitigat|fallback|budget|alert|slo/i.test(defenseText)) {
    defenseHighlights.push(
      'Nice Staff+ framing — you explicitly called out downsides or operational mitigation.',
    );
  }

  const isStrong = choseStrong && (defenseText.trim().length >= 20 || uniqueHits.length >= 1);

  return {
    verdict: isStrong ? 'strong' : 'needs_sharpening',
    headline: choseStrong
      ? 'Right Staff+ call — compare your defense with the trade-off model'
      : chosenOption
        ? 'That choice creates a production trap — here is the Staff+ alternative'
        : 'Review the Staff+ trade-off below',
    choiceFeedback:
      chosenOption?.explanation ??
      'Pick one strategy above and state the downside you accept plus how you mitigate it.',
    defenseHighlights,
    staffTakeaway: probe.staffPrinciple,
    tradeoffBullets: probe.tradeoffBullets,
  };
}

const PROGRESSIVE_TIER_HINTS: Record<Tier, readonly string[]> = {
  edge: [
    'edge', 'gateway', 'ingress', 'auth', 'rate', 'quota', 'limit', 'bucket',
    'cdn', 'client', 'proxy', 'tls', 'rps', 'qps', 'holdback', 'sse', 'workbench',
  ],
  core: [
    'orchestrat', 'router', 'engine', 'classifier', 'eval', 'scorer', 'filter',
    'planner', 'coordinator', 'compute', 'inference',
  ],
  store: [
    'cache', 'redis', 'store', 'storage', 'db', 'database', 'postgres',
    'clickhouse', 'olap', 's3', 'tsdb', 'index', 'vault', 'bucket', 'packfile',
    'erasure', 'replica', 'ledger', 'state', 'hnsw', 'zset', 'checkpoint',
    'metadata', 'snapshot', 'archive',
  ],
  async: [
    'async', 'kafka', 'queue', 'bus', 'stream', 'audit', 'shadow', 'dlq',
    'dead', 'backpressure', 'pubsub', 'batch', 'pool', 'rollout', 'grader',
    'downsampl', 'replay', 'webhook', 'pipeline', 'crawl', 'ingest', 'scrubber',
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
  usedBullets: Set<string>,
): string {
  const nodeList = formatAddedNodesSummary(addedNodes);

  if (tier === 'core' && problem.perfectAnswer.step2HighLevelSummary) {
    return `Adds ${nodeList}. ${problem.perfectAnswer.step2HighLevelSummary}`;
  }

  const nodeCorpus = addedNodes.map((n) => `${n.label} ${n.sub ?? ''}`).join(' ');
  const nodeTokens = extractSemanticTokens(nodeCorpus);
  const tierHintTokens = new Set(PROGRESSIVE_TIER_HINTS[tier].map(stemWord));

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
    let nodeHits = 0;
    let tierHits = 0;
    for (const tok of nodeTokens) {
      if (bt.has(tok)) nodeHits += 1;
    }
    for (const hint of tierHintTokens) {
      if (bt.has(hint)) tierHits += 1;
    }
    const score = nodeHits * 4 + tierHits;
    if (nodeHits >= 1 && score > bestScore) {
      bestScore = score;
      bestBullet = bullet;
    }
  }

  if (bestBullet && bestScore >= 5) {
    usedBullets.add(bestBullet);
    return `Adds ${nodeList}. ${bestBullet}`;
  }

  const tierFallbacks: Record<Tier, string> = {
    edge: `Adds ${nodeList} at the ingress boundary to authenticate traffic, absorb bursts, and enforce per-tenant limits before hitting core compute.`,
    core: `Adds ${nodeList} to execute the synchronous request path and typed Python contracts cleanly.`,
    store: `Adds ${nodeList} to serve hot state lookups and durable storage without turning stateless workers into stateful bottlenecks.`,
    async: `Adds ${nodeList} to decouple slow, bursty, or audit-heavy work off the synchronous hot path for low tail latency and resilience.`,
  };

  return tierFallbacks[tier];
}

/**
 * Phase 3 Progressive Reference Walkthrough: Builds the Reference Architecture
 * layer-by-layer (Edge -> +Core -> +Store -> +Async) with narration grounded in
 * the exact components added at each step.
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
      title: 'Step 1: Edge & Ingress Guardrails',
      tierLabel: 'Edge & Ingress',
    },
    {
      tier: 'core',
      title: 'Step 2: Core Processing & Decision Path',
      tierLabel: 'Core Services',
    },
    {
      tier: 'store',
      title: 'Step 3: Low-Latency State & Durable Storage',
      tierLabel: 'Storage & State',
    },
    {
      tier: 'async',
      title: 'Step 4: Async Decoupling & Production Hardening',
      tierLabel: 'Async & Streaming',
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
