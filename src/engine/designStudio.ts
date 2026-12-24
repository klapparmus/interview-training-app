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

/**
 * Step 3: Builds 2 realistic Anthropic Staff+ Failure-Mode & Trade-Off Probes
 * from each day's real curriculum (mechanism deep dive + constraint pivot).
 */
export function buildStaffProbes(problem: SystemDesignProblem): StaffProbeItem[] {
  const stage1 = problem.stages[0];
  const stage2 = problem.stages[1];
  const stage3 = problem.stages[2];
  const tradeoffs = problem.perfectAnswer.step3DeepDiveTradeoffs ?? [];
  const wrapUp = problem.perfectAnswer.step4WrapUpMindMap ?? [];

  const strongMechanism =
    tradeoffs[0] ??
    problem.perfectAnswer.step2HighLevelSummary;

  const strongPivot =
    tradeoffs[1] ??
    wrapUp[0] ??
    'Isolate hot tenants with per-org quotas, shed non-critical load via circuit breakers, and preserve fail-closed safety invariants.';

  const probe1Options = deterministicShift<ProbeOption>(
    [
      {
        id: 'opt-strong',
        label: strongMechanism.length > 140 ? `${strongMechanism.slice(0, 137)}…` : strongMechanism,
        isStrong: true,
        explanation:
          'Staff+ choice: balances latency, correctness, and clean decoupling with explicit bounds.',
      },
      {
        id: 'opt-sync-mono',
        label:
          'Run every check, DB write, and audit log synchronously inside one API handler so code stays simple.',
        isStrong: false,
        explanation:
          'Fails under load: synchronous coupling ties tail latency and availability directly to your slowest downstream store.',
      },
      {
        id: 'opt-untyped',
        label:
          'Skip explicit versioning and idempotency keys; let clients retry raw payloads on timeout.',
        isStrong: false,
        explanation:
          'Causes silent duplicate writes, policy drift during rollouts, and unreproducible safety audits.',
      },
    ],
    problem.day,
  );

  const probe2Options = deterministicShift<ProbeOption>(
    [
      {
        id: 'opt-strong',
        label: strongPivot.length > 140 ? `${strongPivot.slice(0, 137)}…` : strongPivot,
        isStrong: true,
        explanation:
          'Staff+ choice: degrades gracefully under stress while protecting safety invariants and healthy tenants.',
      },
      {
        id: 'opt-fail-open-all',
        label:
          'Fail open globally (bypass safety checks & quotas) whenever latency crosses 2× SLA so uptime stays 100%.',
        isStrong: false,
        explanation:
          'Unacceptable for Anthropic Safeguards: attackers can deliberately trigger load spikes to bypass high-severity safety checks.',
      },
      {
        id: 'opt-unbounded-retry',
        label:
          'Retry failed downstream calls in a tight loop with no circuit breaker until capacity catches up.',
        isStrong: false,
        explanation:
          'Triggers a retry storm that amplifies load 5–10× and turns a partial degradation into a total outage.',
      },
    ],
    problem.day + 1,
  );

  const pivotText =
    stage3?.constraintTwist ||
    stage1?.constraintTwist ||
    'A sudden 10× traffic burst degrades downstream workers while adversarial traffic probes edge cases.';

  return [
    {
      id: `probe-mechanism-${problem.id}`,
      badge: 'Deep Dive 1 • Core Bottleneck & Contract',
      title: stage2?.label || 'Data Flow, APIs & Hot-Path Trade-Off',
      scenario:
        stage2?.interviewerOpening ||
        'Walk through the critical hot path and contract between your services.',
      prompt:
        stage2?.expectedSignals[0]?.probeIfMissed ||
        'Which architectural approach handles this bottleneck best, and what downside do you accept?',
      options: probe1Options,
      expectedKeywords: [
        ...(stage2?.expectedSignals.flatMap((s) => s.keywords) ?? []),
        ...(stage3?.expectedSignals[0]?.keywords ?? []),
      ],
      staffPrinciple: strongMechanism,
      tradeoffBullets: tradeoffs.slice(0, 2),
    },
    {
      id: `probe-pivot-${problem.id}`,
      badge: 'Deep Dive 2 • Anthropic Constraint Pivot',
      title: 'Failure Modes, Safety & Graceful Degradation',
      scenario: pivotText,
      prompt:
        stage3?.expectedSignals[0]?.probeIfMissed ||
        'What breaks first under this pivot, and how do you protect safety invariants and healthy tenants?',
      options: probe2Options,
      expectedKeywords: [
        ...(stage3?.expectedSignals.flatMap((s) => s.keywords) ?? []),
        ...(problem.stages[3]?.expectedSignals.flatMap((s) => s.keywords) ?? []),
      ],
      staffPrinciple: strongPivot,
      tradeoffBullets: tradeoffs.slice(1).length > 0 ? tradeoffs.slice(1) : wrapUp.slice(0, 2),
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

/**
 * Phase 3 Progressive Reference Walkthrough: Builds the Reference Architecture
 * layer-by-layer (Edge -> +Core -> +Store -> +Async) so learners see WHY each
 * box and arrow exists instead of staring at a static wall of boxes.
 */
export function buildProgressiveReferenceSteps(
  problem: SystemDesignProblem,
): ProgressiveArchStep[] {
  const ref = problem.perfectAnswer.architecture;
  const order: Array<{
    tier: Tier;
    title: string;
    tierLabel: string;
    why: string;
  }> = [
    {
      tier: 'edge',
      title: 'Step 1: Edge & Ingress Guardrails',
      tierLabel: 'Edge & Ingress',
      why:
        problem.perfectAnswer.step1ScopeAndMath[0] ||
        'Start at the edge: authenticate callers, enforce per-tenant quotas, and reject obvious abuse before touching expensive compute.',
    },
    {
      tier: 'core',
      title: 'Step 2: Core Processing & Decision Path',
      tierLabel: 'Core Services',
      why:
        problem.perfectAnswer.step2HighLevelSummary ||
        'Wire the synchronous request flow through stateless core workers with typed Python contracts.',
    },
    {
      tier: 'store',
      title: 'Step 3: Low-Latency State & Durable Storage',
      tierLabel: 'Storage & State',
      why:
        problem.perfectAnswer.step3DeepDiveTradeoffs[0] ||
        'Separate hot low-latency state (caches/counters) from durable relational metadata and analytical stores.',
    },
    {
      tier: 'async',
      title: 'Step 4: Async Decoupling & Production Hardening',
      tierLabel: 'Async & Streaming',
      why:
        problem.perfectAnswer.step3DeepDiveTradeoffs[1] ||
        problem.perfectAnswer.step4WrapUpMindMap[0] ||
        'Move audit logging, retries, and heavy offline evaluations onto asynchronous streams so the hot path stays fast and resilient.',
    },
  ];

  const activeStages = order.filter((entry) =>
    ref.nodes.some((n) => n.tier === entry.tier),
  );
  const totalSteps = activeStages.length;
  const cumulativeNodes: ArchDiagramNode[] = [];
  const steps: ProgressiveArchStep[] = [];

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
      whyThisLayer: stage.why,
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
