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
  // EDGE & INGRESS
  {
    id: 'client',
    label: 'Client / SDK',
    sub: 'App & API callers',
    tier: 'edge',
    order: 1,
    patterns: [/\b(clients?|mobile app|browser|sdk|callers?)\b/i],
  },
  {
    id: 'cdn',
    label: 'CDN / Edge POP',
    sub: 'Static & geo edge',
    tier: 'edge',
    order: 2,
    patterns: [/\b(cdn|cloudflare|edge pop|edge cache)\b/i],
  },
  {
    id: 'load_balancer',
    label: 'Load Balancer',
    sub: 'L7 TLS & routing',
    tier: 'edge',
    order: 3,
    patterns: [/\b(load balancers?|envoy|nginx|alb|nlb|ingress proxy)\b/i],
  },
  {
    id: 'api_gateway',
    label: 'API Gateway',
    sub: 'Ingress & auth',
    tier: 'edge',
    order: 4,
    patterns: [/\b(api gateway|gateway|edge ingress|reverse proxy)\b/i],
  },
  {
    id: 'auth_service',
    label: 'Auth & Quotas',
    sub: 'API keys & tenant',
    tier: 'edge',
    order: 5,
    patterns: [/\b(auth service|api key|oauth|jwt|tenant isolation|per[- ]org quota)\b/i],
  },
  {
    id: 'rate_limiter',
    label: 'Rate Limiter',
    sub: 'Token bucket',
    tier: 'edge',
    order: 6,
    patterns: [/\b(rate limit(?:er|ing)?|token[- ]bucket|leaky bucket|sliding window|throttl(?:e|ing))\b/i],
  },
  {
    id: 'edge_prefilter',
    label: 'Safety Pre-Filter',
    sub: 'Fast deterministic rules',
    tier: 'edge',
    order: 7,
    patterns: [/\b(pre[- ]?filter(?:ing)?|waf|regex filter|blocklist|bloom filter|abuse filter|deterministic (?:rule|safety|check))\b/i],
  },

  // CORE SERVICES
  {
    id: 'orchestrator',
    label: 'Eval Orchestrator',
    sub: 'Routing & control',
    tier: 'core',
    order: 1,
    patterns: [/\b(orchestrator|control plane|coordinator|workflow engine|scheduler)\b/i],
  },
  {
    id: 'grpc_service',
    label: 'Core API Service',
    sub: 'gRPC / Python RPC',
    tier: 'core',
    order: 2,
    patterns: [/\b(grpc|api server|backend service|inference service|app server|fastapi|rpc service)\b/i],
  },
  {
    id: 'safety_classifier',
    label: 'Safety Classifier',
    sub: 'ML / policy scoring',
    tier: 'core',
    order: 3,
    patterns: [/\b(safety classifier|classifiers?|guardrail|moderation model|policy scorer|toxicity|harm detector|risk scorer)\b/i],
  },
  {
    id: 'llm_router',
    label: 'Model Router',
    sub: 'LLM inference pool',
    tier: 'core',
    order: 4,
    patterns: [/\b(llm|model router|inference router|gpu cluster|model serving|serving pool|completion engine)\b/i],
  },
  {
    id: 'eval_runner',
    label: 'Eval Runner',
    sub: 'Sandboxed workers',
    tier: 'core',
    order: 5,
    patterns: [/\b(eval(?:uation)? runner|eval worker|worker pool|sandbox(?:ed)? worker|grader|scoring worker|red[- ]team runner)\b/i],
  },
  {
    id: 'policy_engine',
    label: 'Policy Engine',
    sub: 'Verdict & fallback',
    tier: 'core',
    order: 6,
    patterns: [/\b(policy engine|policy verdict|decision engine|rule engine|fail[- ]closed|circuit breaker|fallback router)\b/i],
  },
  {
    id: 'search_retrieval',
    label: 'Retrieval Service',
    sub: 'Embeddings & RAG',
    tier: 'core',
    order: 7,
    patterns: [/\b(retrieval|rag|embedding service|semantic search|index service|ranker)\b/i],
  },
  {
    id: 'telemetry_collector',
    label: 'Telemetry Service',
    sub: 'Tracing & metrics',
    tier: 'core',
    order: 8,
    patterns: [/\b(telemetry|observability|tracing|opentelemetry|metrics collector)\b/i],
  },

  // ASYNC & STREAMING
  {
    id: 'kafka_bus',
    label: 'Kafka Event Bus',
    sub: 'Partitioned stream',
    tier: 'async',
    order: 1,
    patterns: [/\b(kafka|kinesis|pulsar|event bus|event stream|streaming bus)\b/i],
    preferredEdgeLabel: 'async event',
  },
  {
    id: 'task_queue',
    label: 'Task Queue',
    sub: 'SQS / Celery / MQ',
    tier: 'async',
    order: 2,
    patterns: [/\b(sqs|rabbitmq|celery|task queue|message queue|job queue|work queue|pub\/?sub)\b/i],
    preferredEdgeLabel: 'enqueue',
  },
  {
    id: 'stream_processor',
    label: 'Stream Processor',
    sub: 'Flink / aggregation',
    tier: 'async',
    order: 3,
    patterns: [/\b(flink|spark streaming|stream processor|window aggregator|consumer group)\b/i],
    preferredEdgeLabel: 'consume',
  },
  {
    id: 'async_audit',
    label: 'Async Audit Pipeline',
    sub: 'Non-blocking logs',
    tier: 'async',
    order: 4,
    patterns: [/\b(audit pipeline|async(?:hronous)? (?:audit|logging|eval)|fan[- ]?out|shadow eval)\b/i],
    preferredEdgeLabel: 'async fan-out',
  },
  {
    id: 'dlq_alerts',
    label: 'DLQ & Alerts',
    sub: 'Retries & paging',
    tier: 'async',
    order: 5,
    patterns: [/\b(dead[- ]letter|dlq|alerting|pagerduty|webhook dispatcher|incident alert)\b/i],
    preferredEdgeLabel: 'retry / alert',
  },

  // STORAGE & STATE
  {
    id: 'redis_cache',
    label: 'Redis Cache',
    sub: 'Low-latency state',
    tier: 'store',
    order: 1,
    patterns: [/\b(redis|memcached|in[- ]memory cache|kv cache|cache layer)\b/i],
    preferredEdgeLabel: 'cache / quota',
  },
  {
    id: 'postgres_db',
    label: 'PostgreSQL',
    sub: 'ACID metadata',
    tier: 'store',
    order: 2,
    patterns: [/\b(postgres(?:ql)?|mysql|spanner|relational db|sql database|metadata db|primary db)\b/i],
    preferredEdgeLabel: 'read / write',
  },
  {
    id: 'clickhouse_olap',
    label: 'ClickHouse OLAP',
    sub: 'Analytics & audit',
    tier: 'store',
    order: 3,
    patterns: [/\b(clickhouse|bigquery|snowflake|olap|analytics store|data warehouse)\b/i],
    preferredEdgeLabel: 'ingest',
  },
  {
    id: 'object_store',
    label: 'Object Store (S3)',
    sub: 'Artifacts & dumps',
    tier: 'store',
    order: 4,
    patterns: [/\b(s3|gcs|blob storage|object store|parquet|cold storage)\b/i],
    preferredEdgeLabel: 'archive',
  },
  {
    id: 'vector_db',
    label: 'Vector DB',
    sub: 'ANN embeddings',
    tier: 'store',
    order: 5,
    patterns: [/\b(vector db|vector store|pinecone|pgvector|faiss|qdrant|milvus|ann index)\b/i],
    preferredEdgeLabel: 'vector query',
  },
  {
    id: 'audit_log_store',
    label: 'Audit Log Store',
    sub: 'Append-only ledger',
    tier: 'store',
    order: 6,
    patterns: [/\b(audit log(?:s)?|append[- ]only log|compliance log|immutable log)\b/i],
    preferredEdgeLabel: 'append',
  },
  {
    id: 'policy_registry',
    label: 'Policy Registry',
    sub: 'Versioned configs',
    tier: 'store',
    order: 7,
    patterns: [/\b(policy registry|config store|etcd|zookeeper|feature flag|rule registry|model registry)\b/i],
    preferredEdgeLabel: 'load rules',
  },
  {
    id: 'metrics_tsdb',
    label: 'Metrics TSDB',
    sub: 'Prometheus / SLOs',
    tier: 'store',
    order: 8,
    patterns: [/\b(prometheus|datadog|grafana|tsdb|time[- ]series db)\b/i],
    preferredEdgeLabel: 'emit metrics',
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
