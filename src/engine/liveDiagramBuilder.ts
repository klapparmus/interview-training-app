import type {
  ArchDiagram,
  ArchDiagramEdge,
  ArchDiagramNode,
} from '../types/curriculum';
import type { ChatTurn } from '../types/state';

type Tier = ArchDiagramNode['tier'];

interface ComponentSpec {
  id: string;
  label: string;
  sub: string;
  tier: Tier;
  order: number;
  patterns: RegExp[];
  preferredEdgeLabel?: string;
}

const COMPONENT_CATALOG: readonly ComponentSpec[] = [
  // FRONT DOOR & LIMITS
  {
    id: 'client',
    label: 'User App / Caller',
    sub: 'Sends requests in',
    tier: 'edge',
    order: 1,
    patterns: [/\b(clients?|mobile app|browser|sdk|callers?)\b/i],
  },
  {
    id: 'cdn',
    label: 'Regional Edge Cache',
    sub: 'Serves nearby users fast',
    tier: 'edge',
    order: 2,
    patterns: [/\b(cdn|cloudflare|edge pop|edge cache|regional cache)\b/i],
  },
  {
    id: 'load_balancer',
    label: 'Traffic Distributor',
    sub: 'Spreads load across servers',
    tier: 'edge',
    order: 3,
    patterns: [/\b(load balancers?|traffic distributor|envoy|nginx|alb|nlb|ingress proxy)\b/i],
  },
  {
    id: 'api_gateway',
    label: 'API Gateway',
    sub: 'Entry guard & login checks',
    tier: 'edge',
    order: 4,
    patterns: [/\b(api gateway|gateway|front[- ]door|entry guard|edge ingress|reverse proxy)\b/i],
  },
  {
    id: 'auth_service',
    label: 'Login & Usage Quotas',
    sub: 'Checks identity & limits',
    tier: 'edge',
    order: 5,
    patterns: [/\b(auth service|api key|oauth|jwt|tenant isolation|per[- ]org quota|usage quota)\b/i],
  },
  {
    id: 'rate_limiter',
    label: 'Rate Limiter',
    sub: 'Caps traffic spikes',
    tier: 'edge',
    order: 6,
    patterns: [/\b(rate limit(?:er|ing)?|token[- ]bucket|leaky bucket|sliding window|throttl(?:e|ing))\b/i],
  },
  {
    id: 'edge_prefilter',
    label: 'Fast Safety Pre-Filter',
    sub: 'Blocks known-bad inputs fast',
    tier: 'edge',
    order: 7,
    patterns: [/\b(pre[- ]?filter(?:ing)?|waf|regex filter|blocklist|bloom filter|abuse filter|deterministic (?:rule|safety|check)|fast rule)\b/i],
  },

  // CORE WORK
  {
    id: 'orchestrator',
    label: 'Job Coordinator',
    sub: 'Splits & tracks work',
    tier: 'core',
    order: 1,
    patterns: [/\b(orchestrator|control plane|coordinator|workflow engine|scheduler)\b/i],
  },
  {
    id: 'grpc_service',
    label: 'Core App Service',
    sub: 'Main request logic',
    tier: 'core',
    order: 2,
    patterns: [/\b(grpc|api server|backend service|inference service|app server|fastapi|rpc service|core service)\b/i],
  },
  {
    id: 'safety_classifier',
    label: 'Safety Classifier',
    sub: 'Scores harm & policy risk',
    tier: 'core',
    order: 3,
    patterns: [/\b(safety classifier|classifiers?|guardrail|moderation model|policy scorer|toxicity|harm detector|risk scorer)\b/i],
  },
  {
    id: 'llm_router',
    label: 'Model Router',
    sub: 'Sends work to AI models',
    tier: 'core',
    order: 4,
    patterns: [/\b(llm|model router|inference router|gpu cluster|model serving|serving pool|completion engine)\b/i],
  },
  {
    id: 'eval_runner',
    label: 'Evaluation Workers',
    sub: 'Runs isolated safety tests',
    tier: 'core',
    order: 5,
    patterns: [/\b(eval(?:uation)? runner|eval worker|worker pool|sandbox(?:ed)? worker|grader|scoring worker|red[- ]team runner)\b/i],
  },
  {
    id: 'policy_engine',
    label: 'Policy Engine',
    sub: 'Decides allow, block, fallback',
    tier: 'core',
    order: 6,
    patterns: [/\b(policy engine|policy verdict|decision engine|rule engine|fail[- ]closed|circuit breaker|fallback router)\b/i],
  },
  {
    id: 'search_retrieval',
    label: 'Search & Retrieval',
    sub: 'Finds matching past cases',
    tier: 'core',
    order: 7,
    patterns: [/\b(retrieval|rag|embedding service|semantic search|index service|ranker)\b/i],
  },
  {
    id: 'telemetry_collector',
    label: 'Health Monitor',
    sub: 'Tracks speed & error rates',
    tier: 'core',
    order: 8,
    patterns: [/\b(telemetry|observability|tracing|opentelemetry|metrics collector|health monitor)\b/i],
  },

  // BACKGROUND PIPELINES
  {
    id: 'kafka_bus',
    label: 'Background Event Queue',
    sub: 'Buffers logs off main path',
    tier: 'async',
    order: 1,
    patterns: [/\b(kafka|kinesis|pulsar|event bus|event stream|streaming bus|background queue)\b/i],
    preferredEdgeLabel: 'background event',
  },
  {
    id: 'task_queue',
    label: 'Background Job Queue',
    sub: 'Holds slow work safely',
    tier: 'async',
    order: 2,
    patterns: [/\b(sqs|rabbitmq|celery|task queue|message queue|job queue|work queue|pub\/?sub)\b/i],
    preferredEdgeLabel: 'queue work',
  },
  {
    id: 'stream_processor',
    label: 'Live Stream Counter',
    sub: 'Totals recent spikes fast',
    tier: 'async',
    order: 3,
    patterns: [/\b(flink|spark streaming|stream processor|stream counter|window aggregator|consumer group)\b/i],
    preferredEdgeLabel: 'process stream',
  },
  {
    id: 'async_audit',
    label: 'Background Audit Pipeline',
    sub: 'Records checks off main path',
    tier: 'async',
    order: 4,
    patterns: [/\b(audit pipeline|async(?:hronous)? (?:audit|logging|eval)|fan[- ]?out|shadow eval)\b/i],
    preferredEdgeLabel: 'background log',
  },
  {
    id: 'dlq_alerts',
    label: 'Failed-Job Queue & Alerts',
    sub: 'Quarantines bad jobs & pages',
    tier: 'async',
    order: 5,
    patterns: [/\b(dead[- ]letter|dlq|failed[- ]job|alerting|pagerduty|webhook dispatcher|incident alert)\b/i],
    preferredEdgeLabel: 'retry / alert',
  },

  // MEMORY & STORAGE
  {
    id: 'redis_cache',
    label: 'Fast Shared Cache',
    sub: 'Remembers recent checks',
    tier: 'store',
    order: 1,
    patterns: [/\b(redis|memcached|in[- ]memory cache|kv cache|cache layer|fast cache|shared cache|decision cache)\b/i],
    preferredEdgeLabel: 'fast lookup',
  },
  {
    id: 'postgres_db',
    label: 'Primary Database',
    sub: 'Durable structured records',
    tier: 'store',
    order: 2,
    patterns: [/\b(postgres(?:ql)?|mysql|spanner|relational db|sql database|metadata db|primary db|primary database)\b/i],
    preferredEdgeLabel: 'read / save',
  },
  {
    id: 'clickhouse_olap',
    label: 'Analytics Store',
    sub: 'Fast queries over history',
    tier: 'store',
    order: 3,
    patterns: [/\b(clickhouse|bigquery|snowflake|olap|analytics store|data warehouse)\b/i],
    preferredEdgeLabel: 'store history',
  },
  {
    id: 'object_store',
    label: 'Large File Storage',
    sub: 'Immutable files & models',
    tier: 'store',
    order: 4,
    patterns: [/\b(s3|gcs|blob storage|object store|file storage|parquet|cold storage)\b/i],
    preferredEdgeLabel: 'archive files',
  },
  {
    id: 'vector_db',
    label: 'Similarity Search Index',
    sub: 'Finds similar meanings fast',
    tier: 'store',
    order: 5,
    patterns: [/\b(vector db|vector store|similarity index|pinecone|pgvector|faiss|qdrant|milvus|ann index)\b/i],
    preferredEdgeLabel: 'similarity search',
  },
  {
    id: 'audit_log_store',
    label: 'Audit History Store',
    sub: 'Tamper-proof permanent log',
    tier: 'store',
    order: 6,
    patterns: [/\b(audit log(?:s)?|append[- ]only log|compliance log|immutable log)\b/i],
    preferredEdgeLabel: 'record log',
  },
  {
    id: 'policy_registry',
    label: 'Policy Version Store',
    sub: 'Tracks approved rule versions',
    tier: 'store',
    order: 7,
    patterns: [/\b(policy registry|config store|etcd|zookeeper|feature flag|rule registry|model registry)\b/i],
    preferredEdgeLabel: 'load rules',
  },
  {
    id: 'metrics_tsdb',
    label: 'Metrics Database',
    sub: 'Stores speed & block trends',
    tier: 'store',
    order: 8,
    patterns: [/\b(prometheus|datadog|grafana|tsdb|time[- ]series db|metrics database)\b/i],
    preferredEdgeLabel: 'save metrics',
  },
];

function slugifyNodeId(label: string): string {
  const cleaned = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
  return cleaned || 'component';
}

function inferTierFromLabel(label: string): Tier {
  const lower = label.toLowerCase();
  if (/(client|mobile|browser|cdn|load balancer|gateway|ingress|edge|waf|rate limit|auth|proxy)/.test(lower)) {
    return 'edge';
  }
  if (/(kafka|queue|sqs|rabbit|stream|flink|pub|bus|async|webhook|dlq|pipeline|event)/.test(lower)) {
    return 'async';
  }
  if (/(redis|cache|postgres|mysql|sql|db|database|clickhouse|s3|blob|store|storage|vector|ledger|log|registry|prometheus|tsdb|etcd)/.test(lower)) {
    return 'store';
  }
  return 'core';
}

function matchCatalogSpec(fragment: string): ComponentSpec | null {
  for (const spec of COMPONENT_CATALOG) {
    if (spec.patterns.some((rx) => rx.test(fragment))) {
      return spec;
    }
  }
  return null;
}

function parseExplicitArrows(
  corpus: string,
  nodeMap: Map<string, ArchDiagramNode>,
): ArchDiagramEdge[] {
  const edges: ArchDiagramEdge[] = [];
  const lines = corpus.split(/\n+/);

  for (const rawLine of lines) {
    if (!/(->|→|=>)/.test(rawLine)) continue;
    const parts = rawLine
      .split(/\s*(?:->|→|=>)\s*/)
      .map((part) =>
        part
          .replace(/^[-*•\d.)\s]+/, '')
          .replace(/[.,;:!?]+$/, '')
          .trim(),
      )
      .filter((part) => part.length >= 2 && part.length <= 42);

    if (parts.length < 2) continue;

    const chainIds: string[] = [];
    for (const part of parts) {
      const matched = matchCatalogSpec(part);
      if (matched) {
        if (!nodeMap.has(matched.id)) {
          nodeMap.set(matched.id, {
            id: matched.id,
            label: matched.label,
            sub: matched.sub,
            tier: matched.tier,
          });
        }
        chainIds.push(matched.id);
      } else {
        // Keep short custom component phrases (<= 4 words)
        const words = part.split(/\s+/).filter(Boolean);
        if (words.length >= 1 && words.length <= 4) {
          const id = `custom_${slugifyNodeId(part)}`;
          if (!nodeMap.has(id)) {
            nodeMap.set(id, {
              id,
              label: part,
              sub: 'Candidate component',
              tier: inferTierFromLabel(part),
            });
          }
          chainIds.push(id);
        }
      }
    }

    for (let i = 0; i < chainIds.length - 1; i += 1) {
      const from = chainIds[i];
      const to = chainIds[i + 1];
      if (from !== to) {
        edges.push({ from, to, label: 'flow' });
      }
    }
  }

  return edges;
}

function dedupeEdges(edges: ArchDiagramEdge[], validIds: Set<string>): ArchDiagramEdge[] {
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
 * Extracts a layered architecture diagram strictly from what the candidate has
 * described so far (never leaking unmentioned components from the reference answer).
 */
export function extractCandidateArchitecture(transcript: ChatTurn[]): ArchDiagram {
  const candidateCorpus = transcript
    .filter((t) => t.role === 'candidate')
    .map((t) => t.text)
    .join('\n');

  if (!candidateCorpus.trim()) {
    return { nodes: [], edges: [] };
  }

  const nodeMap = new Map<string, ArchDiagramNode>();
  const orderMap = new Map<string, number>();

  // 1. Parse explicit A -> B chains first
  const explicitEdges = parseExplicitArrows(candidateCorpus, nodeMap);

  // 2. Match known Staff+ components mentioned anywhere in candidate turns
  for (const spec of COMPONENT_CATALOG) {
    if (spec.patterns.some((rx) => rx.test(candidateCorpus))) {
      if (!nodeMap.has(spec.id)) {
        nodeMap.set(spec.id, {
          id: spec.id,
          label: spec.label,
          sub: spec.sub,
          tier: spec.tier,
        });
      }
      orderMap.set(spec.id, spec.order);
    }
  }

  // Cap at 12 nodes so the SVG stays airy and legible on mobile screens
  const allNodes = Array.from(nodeMap.values());
  const sortTier = (tier: Tier) =>
    allNodes
      .filter((n) => n.tier === tier)
      .sort((a, b) => (orderMap.get(a.id) ?? 50) - (orderMap.get(b.id) ?? 50))
      .slice(0, 4);

  const edgeNodes = sortTier('edge');
  const coreNodes = sortTier('core');
  const asyncNodes = sortTier('async');
  const storeNodes = sortTier('store');

  const finalNodes = [...edgeNodes, ...coreNodes, ...asyncNodes, ...storeNodes];
  const validIds = new Set(finalNodes.map((n) => n.id));

  if (finalNodes.length === 0) {
    return { nodes: [], edges: [] };
  }

  const wiredEdges: ArchDiagramEdge[] = [...explicitEdges];
  const hasExplicitEdge = (from: string, to: string) =>
    wiredEdges.some((e) => e.from === from && e.to === to);

  // 3. Connect edge pipeline left-to-right (Client -> LB -> Gateway -> Rate Limiter -> Pre-Filter)
  for (let i = 0; i < edgeNodes.length - 1; i += 1) {
    const a = edgeNodes[i];
    const b = edgeNodes[i + 1];
    if (!hasExplicitEdge(a.id, b.id)) {
      const label =
        b.id === 'rate_limiter'
          ? 'quota check'
          : b.id === 'edge_prefilter'
            ? 'pre-filter'
            : 'HTTPS';
      wiredEdges.push({ from: a.id, to: b.id, label });
    }
  }

  // Edge -> Redis direct quota lookup if rate limiter + redis both exist
  if (validIds.has('rate_limiter') && validIds.has('redis_cache')) {
    wiredEdges.push({
      from: 'rate_limiter',
      to: 'redis_cache',
      label: 'counters',
    });
  }

  // 4. Connect Edge entry point -> Core services
  const edgeExit = edgeNodes[edgeNodes.length - 1];
  if (edgeExit && coreNodes.length > 0) {
    for (const coreNode of coreNodes.slice(0, 3)) {
      wiredEdges.push({
        from: edgeExit.id,
        to: coreNode.id,
        label: coreNode.id === 'grpc_service' ? 'gRPC' : 'sync RPC',
      });
    }
  } else if (edgeExit && coreNodes.length === 0 && asyncNodes.length > 0) {
    wiredEdges.push({
      from: edgeExit.id,
      to: asyncNodes[0].id,
      label: 'publish',
    });
  } else if (edgeExit && coreNodes.length === 0 && asyncNodes.length === 0 && storeNodes.length > 0) {
    for (const st of storeNodes.slice(0, 2)) {
      wiredEdges.push({ from: edgeExit.id, to: st.id, label: 'read / write' });
    }
  }

  // 5. Connect primary Core service -> Async pipelines
  const primaryCore = coreNodes[0];
  if (primaryCore && asyncNodes.length > 0) {
    for (const asyncNode of asyncNodes.slice(0, 3)) {
      const spec = COMPONENT_CATALOG.find((c) => c.id === asyncNode.id);
      wiredEdges.push({
        from: primaryCore.id,
        to: asyncNode.id,
        label: spec?.preferredEdgeLabel ?? 'async event',
      });
    }
  }

  // Chain async stream processor if Kafka/Queue + Stream Processor coexist
  if (validIds.has('kafka_bus') && validIds.has('stream_processor')) {
    wiredEdges.push({
      from: 'kafka_bus',
      to: 'stream_processor',
      label: 'consume',
    });
  }

  // 6. Connect Core & Async -> Storage & State cleanly
  const analyticsStores = new Set([
    'clickhouse_olap',
    'audit_log_store',
    'object_store',
    'metrics_tsdb',
  ]);
  const primaryAsync = asyncNodes[asyncNodes.length - 1];

  for (const storeNode of storeNodes) {
    const spec = COMPONENT_CATALOG.find((c) => c.id === storeNode.id);
    const label = spec?.preferredEdgeLabel ?? 'read / write';

    if (analyticsStores.has(storeNode.id) && primaryAsync) {
      wiredEdges.push({ from: primaryAsync.id, to: storeNode.id, label });
    } else if (primaryCore) {
      // Avoid redundant Redis edge if rate_limiter already connects to Redis and core has other stores
      if (
        storeNode.id === 'redis_cache' &&
        validIds.has('rate_limiter') &&
        storeNodes.length > 1
      ) {
        wiredEdges.push({ from: primaryCore.id, to: storeNode.id, label: 'cache' });
      } else {
        wiredEdges.push({ from: primaryCore.id, to: storeNode.id, label });
      }
    } else if (primaryAsync) {
      wiredEdges.push({ from: primaryAsync.id, to: storeNode.id, label });
    }
  }

  return {
    nodes: finalNodes,
    edges: dedupeEdges(wiredEdges, validIds),
  };
}

export interface LiveDiagramUpdate {
  diagram: ArchDiagram;
  newNodeIds: string[];
  newNodeLabels: string[];
  caption: string;
}

export function buildCandidateDiagramUpdate(
  fullTranscript: ChatTurn[],
  previousDiagram?: ArchDiagram,
): LiveDiagramUpdate | null {
  const diagram = extractCandidateArchitecture(fullTranscript);
  if (diagram.nodes.length === 0) {
    return null;
  }

  const prevIds = new Set((previousDiagram?.nodes ?? []).map((n) => n.id));
  const newlyAdded = diagram.nodes.filter((n) => !prevIds.has(n.id));
  const newNodeIds = newlyAdded.map((n) => n.id);
  const newNodeLabels = newlyAdded.map((n) => n.label);

  const caption =
    newNodeLabels.length > 0
      ? `Added ${newNodeLabels.slice(0, 3).join(', ')}${newNodeLabels.length > 3 ? ` +${newNodeLabels.length - 3} more` : ''} • ${diagram.nodes.length} components connected`
      : `Current sketch • ${diagram.nodes.length} components, ${diagram.edges.length} connections`;

  return {
    diagram,
    newNodeIds,
    newNodeLabels,
    caption,
  };
}

const VALID_TIERS = new Set<Tier>(['edge', 'core', 'async', 'store']);

/**
 * Safely parses an optional fenced ```diagram ... ``` JSON block emitted by
 * live Gemini, returning cleaned chat prose plus a validated ArchDiagram if present.
 */
export function parseGeminiDiagramResponse(rawText: string): {
  cleanReply: string;
  diagram: ArchDiagram | null;
} {
  const match = rawText.match(/```diagram\s*([\s\S]*?)```/i);
  if (!match) {
    return { cleanReply: rawText.trim(), diagram: null };
  }

  const cleanReply = rawText.replace(match[0], '').trim();
  try {
    const parsed = JSON.parse(match[1].trim()) as {
      nodes?: Array<{ id?: unknown; label?: unknown; sub?: unknown; tier?: unknown }>;
      edges?: Array<{ from?: unknown; to?: unknown; label?: unknown }>;
    };

    if (!Array.isArray(parsed?.nodes)) {
      return { cleanReply, diagram: null };
    }

    const nodes: ArchDiagramNode[] = [];
    const seenIds = new Set<string>();

    for (const raw of parsed.nodes.slice(0, 12)) {
      const id = typeof raw?.id === 'string' ? raw.id.trim() : '';
      const label = typeof raw?.label === 'string' ? raw.label.trim() : '';
      const tier = raw?.tier as Tier;
      if (!id || !label || !VALID_TIERS.has(tier) || seenIds.has(id)) continue;
      seenIds.add(id);
      nodes.push({
        id,
        label: label.slice(0, 28),
        sub: typeof raw?.sub === 'string' && raw.sub.trim() ? raw.sub.trim().slice(0, 28) : undefined,
        tier,
      });
    }

    if (nodes.length === 0) {
      return { cleanReply, diagram: null };
    }

    const rawEdges = Array.isArray(parsed.edges) ? parsed.edges : [];
    const edges: ArchDiagramEdge[] = [];
    for (const raw of rawEdges.slice(0, 20)) {
      const from = typeof raw?.from === 'string' ? raw.from.trim() : '';
      const to = typeof raw?.to === 'string' ? raw.to.trim() : '';
      if (!from || !to || !seenIds.has(from) || !seenIds.has(to) || from === to) continue;
      edges.push({
        from,
        to,
        label:
          typeof raw?.label === 'string' && raw.label.trim()
            ? raw.label.trim().slice(0, 22)
            : undefined,
      });
    }

    return {
      cleanReply,
      diagram: { nodes, edges: dedupeEdges(edges, seenIds) },
    };
  } catch {
    return { cleanReply, diagram: null };
  }
}
