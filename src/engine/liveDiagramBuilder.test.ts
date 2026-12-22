import { describe, expect, it } from 'vitest';
import type { ChatTurn } from '../types/state';
import {
  buildCandidateDiagramUpdate,
  extractCandidateArchitecture,
  parseGeminiDiagramResponse,
} from './liveDiagramBuilder';

describe('liveDiagramBuilder', () => {
  it('extracts layered components and edges from prose candidate answers without leaking unmentioned services', () => {
    const transcript: ChatTurn[] = [
      {
        id: 't1',
        role: 'interviewer',
        stage: 'scope',
        text: 'How would you handle 50k QPS?',
        timestampMs: 1,
      },
      {
        id: 't2',
        role: 'candidate',
        stage: 'scope',
        text: 'I will put a token-bucket rate limiter and fast safety pre-filter at the edge backed by Redis counters, then call our safety classifier over gRPC and fan out audit logs via Kafka into ClickHouse.',
        timestampMs: 2,
      },
    ];

    const diagram = extractCandidateArchitecture(transcript);
    const ids = diagram.nodes.map((n) => n.id);

    expect(ids).toContain('rate_limiter');
    expect(ids).toContain('edge_prefilter');
    expect(ids).toContain('redis_cache');
    expect(ids).toContain('safety_classifier');
    expect(ids).toContain('kafka_bus');
    expect(ids).toContain('clickhouse_olap');
    // Unmentioned components should not appear
    expect(ids).not.toContain('vector_db');
    expect(diagram.edges.length).toBeGreaterThanOrEqual(4);
  });

  it('parses explicit A -> B arrow chains including custom service names', () => {
    const transcript: ChatTurn[] = [
      {
        id: 't1',
        role: 'candidate',
        stage: 'high_level',
        text: 'API Gateway -> Prompt Shield -> Policy Store',
        timestampMs: 1,
      },
    ];

    const diagram = extractCandidateArchitecture(transcript);
    expect(diagram.nodes.map((n) => n.label)).toEqual(
      expect.arrayContaining(['API Gateway', 'Prompt Shield', 'Policy Store']),
    );
    expect(diagram.edges.length).toBeGreaterThanOrEqual(2);
  });

  it('tracks newly added node IDs across turns for interviewer highlighting', () => {
    const turn1: ChatTurn[] = [
      {
        id: 'c1',
        role: 'candidate',
        stage: 'scope',
        text: 'Start with an API Gateway and Redis cache.',
        timestampMs: 1,
      },
    ];
    const first = buildCandidateDiagramUpdate(turn1);
    expect(first).not.toBeNull();
    expect(first!.newNodeIds).toEqual(expect.arrayContaining(['api_gateway', 'redis_cache']));

    const turn2: ChatTurn[] = [
      ...turn1,
      {
        id: 'c2',
        role: 'candidate',
        stage: 'high_level',
        text: 'Add Kafka for async audit logs into ClickHouse.',
        timestampMs: 2,
      },
    ];
    const second = buildCandidateDiagramUpdate(turn2, first!.diagram);
    expect(second).not.toBeNull();
    expect(second!.newNodeIds).toEqual(
      expect.arrayContaining(['kafka_bus', 'clickhouse_olap']),
    );
    expect(second!.newNodeIds).not.toContain('api_gateway');
    expect(second!.caption).toContain('Added');
  });

  it('parses and strips valid Gemini ```diagram JSON blocks cleanly', () => {
    const raw = `Nice layering — putting the pre-filter in front of GPU classifiers protects p99 latency. How will you handle Kafka backpressure?

\`\`\`diagram
{
  "nodes": [
    { "id": "gw", "label": "API Gateway", "sub": "50k QPS", "tier": "edge" },
    { "id": "clf", "label": "Safety Classifier", "sub": "gRPC", "tier": "core" }
  ],
  "edges": [
    { "from": "gw", "to": "clf", "label": "sync RPC" }
  ]
}
\`\`\``;

    const parsed = parseGeminiDiagramResponse(raw);
    expect(parsed.cleanReply).not.toContain('```diagram');
    expect(parsed.cleanReply).toContain('Kafka backpressure');
    expect(parsed.diagram?.nodes).toHaveLength(2);
    expect(parsed.diagram?.edges).toHaveLength(1);
  });
});
