import React, { useEffect, useId, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import type {
  TraceBit,
  TraceEdge,
  TraceEntry,
  TraceItem,
  TraceMatrix,
  TraceNode,
  TracePrimitive,
  TraceStep,
} from '../types/curriculum';

export interface DataStructureTraceViewProps {
  primitive: TracePrimitive;
  title?: string;
  dsLabel?: string;
  steps: TraceStep[];
  initialStep?: number;
  autoPlayIntervalMs?: number;
  onStepChange?: (stepIndex: number, step: TraceStep) => void;
  className?: string;
}

type Tone = 'neutral' | 'active' | 'success' | 'evicted';

interface TonePalette {
  fill: string;
  stroke: string;
  strokeWidth: number;
  strokeDasharray?: string;
  text: string;
  subText: string;
  badgeBg: string;
  badgeText: string;
}

const PALETTE: Record<Tone, TonePalette> = {
  neutral: {
    fill: '#FFFFFF',
    stroke: '#DDD7CB',
    strokeWidth: 1.5,
    text: '#1A1917',
    subText: '#6B665E',
    badgeBg: '#EFECE5',
    badgeText: '#4A463F',
  },
  active: {
    fill: '#FDF1EC',
    stroke: '#C85A32',
    strokeWidth: 2.2,
    text: '#1A1917',
    subText: '#9B4222',
    badgeBg: '#C85A32',
    badgeText: '#FFFFFF',
  },
  success: {
    fill: '#EDF7F2',
    stroke: '#2E7D5B',
    strokeWidth: 2,
    text: '#1A1917',
    subText: '#236146',
    badgeBg: '#2E7D5B',
    badgeText: '#FFFFFF',
  },
  evicted: {
    fill: '#FCEEEB',
    stroke: '#C94A38',
    strokeWidth: 2,
    strokeDasharray: '5 3',
    text: '#8F2E20',
    subText: '#A83B2C',
    badgeBg: '#C94A38',
    badgeText: '#FFFFFF',
  },
};

const FONT_SANS = "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif";
const FONT_MONO = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace";
const FONT_SERIF = "'Libre Baskerville', Georgia, serif";

const PRIMITIVE_LABELS: Record<TracePrimitive, string> = {
  hash_map: 'Hash Map',
  linked_list_map: 'Hash Map + Doubly-Linked List',
  stack_queue: 'Stack / Queue',
  tree_trie: 'Tree / Trie',
  heap_array: 'Heap / Indexed Array',
  graph_dag: 'Graph / DAG',
  matrix_dp: '2D Matrix / DP Table',
  bit_array: 'Bit Array / Bloom Filter',
};

function getTone(id: string, step: TraceStep): Tone {
  if (step.evictedIds?.includes(id)) return 'evicted';
  if (step.successIds?.includes(id)) return 'success';
  if (step.activeIds?.includes(id)) return 'active';
  return 'neutral';
}

function getBadgeStyle(tag: string, tone: Tone): { bg: string; text: string } {
  const upper = tag.toUpperCase();
  if (upper.includes('EVICT') || upper.includes('DROP') || tone === 'evicted') {
    return { bg: '#C94A38', text: '#FFFFFF' };
  }
  if (
    upper.includes('OK') ||
    upper.includes('HIT') ||
    upper.includes('MATCH') ||
    upper.includes('DONE') ||
    tone === 'success'
  ) {
    return { bg: '#2E7D5B', text: '#FFFFFF' };
  }
  if (
    upper.includes('HEAD') ||
    upper.includes('TOP') ||
    upper.includes('FRONT') ||
    upper.includes('SWAP') ||
    upper.includes('ROOT') ||
    upper.includes('ACTIVE') ||
    tone === 'active'
  ) {
    return { bg: '#C85A32', text: '#FFFFFF' };
  }
  return { bg: '#1A1917', text: '#FAF9F6' };
}

function truncate(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, Math.max(1, maxLen - 1))}…`;
}

function clipSegmentToBox(
  cx: number,
  cy: number,
  tx: number,
  ty: number,
  halfW: number,
  halfH: number,
): { x: number; y: number } {
  const dx = tx - cx;
  const dy = ty - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const scaleX = dx !== 0 ? halfW / Math.abs(dx) : Number.POSITIVE_INFINITY;
  const scaleY = dy !== 0 ? halfH / Math.abs(dy) : Number.POSITIVE_INFINITY;
  const t = Math.min(scaleX, scaleY, 1);
  return { x: cx + dx * t, y: cy + dy * t };
}

interface PositionedNode {
  node: TraceNode;
  x: number;
  y: number;
  w: number;
  h: number;
}

function layoutTreeOrGraphNodes(
  nodes: TraceNode[],
  edges: TraceEdge[],
  mode: 'tree' | 'graph',
): { positioned: PositionedNode[]; width: number; height: number } {
  if (nodes.length === 0) {
    return { positioned: [], width: 420, height: 140 };
  }

  const nodeW = mode === 'tree' ? 108 : 118;
  const nodeH = mode === 'tree' ? 50 : 54;
  const colGap = mode === 'tree' ? 132 : 156;
  const rowGap = mode === 'tree' ? 96 : 108;
  const padX = 86;
  const padY = 58;

  const hasExplicitCoords = nodes.some(
    (n) => typeof n.row === 'number' || typeof n.col === 'number',
  );

  if (hasExplicitCoords) {
    const rows = nodes.map((n, idx) => n.row ?? Math.floor(idx / 3));
    const cols = nodes.map((n, idx) => n.col ?? idx % 3);
    const minRow = Math.min(...rows);
    const maxRow = Math.max(...rows);
    const minCol = Math.min(...cols);
    const maxCol = Math.max(...cols);

    const spanW = (maxCol - minCol) * colGap;
    const width = Math.max(460, padX * 2 + spanW);
    const startX = (width - spanW) / 2;
    const height = Math.max(190, padY * 2 + (maxRow - minRow) * rowGap + 20);

    const positioned = nodes.map((node, idx) => ({
      node,
      x: startX + (cols[idx] - minCol) * colGap,
      y: padY + (rows[idx] - minRow) * rowGap,
      w: nodeW,
      h: nodeH,
    }));

    return { positioned, width, height };
  }

  // Automatic topological / BFS level layout
  const nodeIds = new Set(nodes.map((n) => n.id));
  const incoming = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  for (const n of nodes) {
    incoming.set(n.id, 0);
    outgoing.set(n.id, []);
  }
  for (const e of edges) {
    if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) continue;
    outgoing.get(e.from)!.push(e.to);
    incoming.set(e.to, (incoming.get(e.to) ?? 0) + 1);
  }

  const levelOf = new Map<string, number>();
  const roots = nodes.filter((n) => (incoming.get(n.id) ?? 0) === 0);
  const queue: string[] = (roots.length > 0 ? roots : [nodes[0]]).map((n) => n.id);
  for (const id of queue) {
    levelOf.set(id, 0);
  }

  let head = 0;
  while (head < queue.length) {
    const curr = queue[head++];
    const currLevel = levelOf.get(curr) ?? 0;
    for (const nxt of outgoing.get(curr) ?? []) {
      if (!levelOf.has(nxt)) {
        levelOf.set(nxt, currLevel + 1);
        queue.push(nxt);
      }
    }
  }

  // Assign any disconnected or cyclic nodes
  let maxAssigned = 0;
  for (const lvl of levelOf.values()) {
    if (lvl > maxAssigned) maxAssigned = lvl;
  }
  for (const n of nodes) {
    if (!levelOf.has(n.id)) {
      levelOf.set(n.id, maxAssigned + 1);
    }
  }

  const layers = new Map<number, TraceNode[]>();
  for (const n of nodes) {
    const lvl = levelOf.get(n.id) ?? 0;
    const arr = layers.get(lvl) ?? [];
    arr.push(n);
    layers.set(lvl, arr);
  }

  const sortedLevels = Array.from(layers.keys()).sort((a, b) => a - b);
  const maxLayerWidth = Math.max(
    1,
    ...sortedLevels.map((lvl) => layers.get(lvl)!.length),
  );
  const width = Math.max(460, padX * 2 + (maxLayerWidth - 1) * colGap);
  const height = Math.max(190, padY * 2 + (sortedLevels.length - 1) * rowGap + 20);

  const positioned: PositionedNode[] = [];
  sortedLevels.forEach((lvl, rowIdx) => {
    const rowNodes = layers.get(lvl)!;
    const rowSpan = (rowNodes.length - 1) * colGap;
    const startX = (width - rowSpan) / 2;
    const y = padY + rowIdx * rowGap;
    rowNodes.forEach((node, idx) => {
      positioned.push({
        node,
        x: startX + idx * colGap,
        y,
        w: nodeW,
        h: nodeH,
      });
    });
  });

  return { positioned, width, height };
}

function renderEmptyCanvas(message: string): React.ReactElement {
  return (
    <svg
      viewBox="0 0 460 110"
      role="img"
      aria-label={message}
      style={{ width: '100%', maxWidth: 520, height: 'auto', display: 'block', margin: '0 auto' }}
    >
      <rect
        x={20}
        y={20}
        width={420}
        height={70}
        rx={12}
        fill="#FFFFFF"
        stroke="#DDD7CB"
        strokeWidth={1.5}
        strokeDasharray="6 4"
      />
      <text
        x={230}
        y={60}
        textAnchor="middle"
        fill="#7A756D"
        fontSize={13}
        fontFamily={FONT_MONO}
      >
        {message}
      </text>
    </svg>
  );
}

function renderHashMapSvg(step: TraceStep): React.ReactElement {
  const entries: TraceEntry[] = step.entries ?? [];
  if (entries.length === 0) {
    return renderEmptyCanvas('{ }  Empty hash map');
  }

  const cols = Math.min(3, Math.max(1, entries.length));
  const rows = Math.ceil(entries.length / cols);
  const cardW = 192;
  const cardH = 84;
  const gapX = 16;
  const gapY = 16;
  const padX = 20;
  const padY = 20;

  const gridW = cols * cardW + (cols - 1) * gapX;
  const width = Math.max(440, padX * 2 + gridW);
  const offsetX = (width - gridW) / 2;
  const height = padY * 2 + rows * cardH + (rows - 1) * gapY;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Hash map visualization: ${step.title}`}
      data-primitive="hash_map"
      style={{ width: '100%', maxWidth: Math.max(width, 540), height: 'auto', display: 'block', margin: '0 auto' }}
    >
      {entries.map((entry, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x = offsetX + col * (cardW + gapX);
        const y = padY + row * (cardH + gapY);
        const tone = getTone(entry.id, step);
        const colors = PALETTE[tone];

        return (
          <g key={entry.id} data-trace-id={entry.id}>
            <title>{`${entry.key} -> ${entry.value}${entry.meta ? ` (${entry.meta})` : ''}`}</title>
            <rect
              x={x}
              y={y}
              width={cardW}
              height={cardH}
              rx={12}
              fill={colors.fill}
              stroke={colors.stroke}
              strokeWidth={colors.strokeWidth}
              strokeDasharray={colors.strokeDasharray}
            />
            <line
              x1={x + 12}
              y1={y + 34}
              x2={x + cardW - 12}
              y2={y + 34}
              stroke={tone === 'neutral' ? '#ECE7DD' : colors.stroke}
              strokeOpacity={tone === 'neutral' ? 1 : 0.3}
              strokeWidth={1}
            />
            <text
              x={x + 14}
              y={y + 22}
              fill={colors.text}
              fontSize={12.5}
              fontWeight={700}
              fontFamily={FONT_MONO}
            >
              {truncate(entry.key, entry.meta ? 12 : 20)}
            </text>
            {entry.meta && (
              <g>
                <rect
                  x={x + cardW - 76}
                  y={y + 8}
                  width={66}
                  height={20}
                  rx={10}
                  fill={colors.badgeBg}
                />
                <text
                  x={x + cardW - 43}
                  y={y + 21.5}
                  textAnchor="middle"
                  fill={colors.badgeText}
                  fontSize={10}
                  fontWeight={600}
                  fontFamily={FONT_MONO}
                >
                  {truncate(entry.meta, 9)}
                </text>
              </g>
            )}
            <text
              x={x + 14}
              y={y + 62}
              fill={colors.subText}
              fontSize={13}
              fontWeight={600}
              fontFamily={FONT_MONO}
            >
              {truncate(entry.value, 22)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function renderLinkedListMapSvg(
  step: TraceStep,
  markerPrefix: string,
): React.ReactElement {
  const entries: TraceEntry[] = step.entries ?? [];
  const nodes: TraceNode[] = step.nodes ?? [];
  const edges: TraceEdge[] = step.edges ?? [];

  if (entries.length === 0 && nodes.length === 0) {
    return renderEmptyCanvas('Empty hash map + linked list');
  }

  const entryW = 114;
  const entryH = 52;
  const entryGap = 16;
  const nodeW = 126;
  const nodeH = 66;
  const nodeGap = 38;
  const padX = 28;

  const entriesRowW =
    entries.length > 0 ? entries.length * entryW + (entries.length - 1) * entryGap : 0;
  const nodesRowW =
    nodes.length > 0 ? nodes.length * nodeW + (nodes.length - 1) * nodeGap : 0;
  const width = Math.max(500, padX * 2 + Math.max(entriesRowW, nodesRowW));

  const entryY = 34;
  const nodeY = entries.length > 0 ? 172 : 52;
  const height = nodeY + nodeH + 28;

  const entryStartX = (width - entriesRowW) / 2;
  const nodeStartX = (width - nodesRowW) / 2;

  const entryPos = new Map<string, { x: number; y: number }>();
  entries.forEach((e, idx) => {
    entryPos.set(e.id, {
      x: entryStartX + idx * (entryW + entryGap) + entryW / 2,
      y: entryY + entryH / 2,
    });
  });

  const nodePos = new Map<string, { x: number; y: number; node: TraceNode }>();
  nodes.forEach((n, idx) => {
    nodePos.set(n.id, {
      x: nodeStartX + idx * (nodeW + nodeGap) + nodeW / 2,
      y: nodeY + nodeH / 2,
      node: n,
    });
  });

  // Determine map -> node pointers
  const pointerLinks: Array<{ fromId: string; toId: string; tone: Tone }> = [];
  for (const e of edges) {
    if (entryPos.has(e.from) && nodePos.has(e.to)) {
      pointerLinks.push({
        fromId: e.from,
        toId: e.to,
        tone: getTone(e.from, step),
      });
    }
  }
  if (pointerLinks.length === 0) {
    for (const entry of entries) {
      const target =
        nodes.find((n) => n.id === entry.value) ??
        nodes.find((n) => n.id === entry.id) ??
        nodes.find((n) => n.label === entry.key || n.label === entry.value) ??
        nodes.find((n) => n.label.startsWith(`${entry.key}:`));
      if (target) {
        pointerLinks.push({
          fromId: entry.id,
          toId: target.id,
          tone: getTone(entry.id, step),
        });
      }
    }
  }

  // Determine DLL horizontal edges between nodes
  const dllEdges: TraceEdge[] = edges.filter(
    (e) => nodePos.has(e.from) && nodePos.has(e.to),
  );
  if (dllEdges.length === 0 && nodes.length > 1) {
    for (let i = 0; i < nodes.length - 1; i += 1) {
      dllEdges.push({
        from: nodes[i].id,
        to: nodes[i + 1].id,
        bidirectional: true,
      });
    }
  }

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Hash map and linked list visualization: ${step.title}`}
      data-primitive="linked_list_map"
      style={{ width: '100%', maxWidth: Math.max(width, 600), height: 'auto', display: 'block', margin: '0 auto' }}
    >
      <defs>
        <marker
          id={`${markerPrefix}-arrow`}
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="6.5"
          markerHeight="6.5"
          orient="auto-start-reverse"
        >
          <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="#7D766B" />
        </marker>
        <marker
          id={`${markerPrefix}-arrow-active`}
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="6.5"
          markerHeight="6.5"
          orient="auto-start-reverse"
        >
          <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="#C85A32" />
        </marker>
      </defs>

      {entries.length > 0 && (
        <text
          x={padX}
          y={20}
          fill="#878177"
          fontSize={10.5}
          fontWeight={700}
          letterSpacing="0.08em"
          fontFamily={FONT_SANS}
        >
          HASH MAP INDEX
        </text>
      )}

      {nodes.length > 0 && (
        <text
          x={padX}
          y={nodeY - 30}
          fill="#878177"
          fontSize={10.5}
          fontWeight={700}
          letterSpacing="0.08em"
          fontFamily={FONT_SANS}
        >
          DOUBLY-LINKED LIST
        </text>
      )}

      {/* Hash map -> DLL node pointer curves */}
      {pointerLinks.map((link) => {
        const from = entryPos.get(link.fromId);
        const to = nodePos.get(link.toId);
        if (!from || !to) return null;
        const x1 = from.x;
        const y1 = entryY + entryH;
        const x2 = to.x;
        const y2 = nodeY - (to.node.tag ? 20 : 4);
        const midY = (y1 + y2) / 2;
        const isActive = link.tone === 'active';
        return (
          <path
            key={`ptr-${link.fromId}-${link.toId}`}
            d={`M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`}
            fill="none"
            stroke={isActive ? '#C85A32' : '#B8B1A5'}
            strokeWidth={isActive ? 1.8 : 1.3}
            strokeDasharray="4 3"
            markerEnd={`url(#${markerPrefix}-${isActive ? 'arrow-active' : 'arrow'})`}
          />
        );
      })}

      {/* Hash map slots */}
      {entries.map((entry, idx) => {
        const x = entryStartX + idx * (entryW + entryGap);
        const tone = getTone(entry.id, step);
        const colors = PALETTE[tone];
        return (
          <g key={entry.id} data-trace-id={entry.id}>
            <title>{`${entry.key} -> ${entry.value}`}</title>
            <rect
              x={x}
              y={entryY}
              width={entryW}
              height={entryH}
              rx={10}
              fill={colors.fill}
              stroke={colors.stroke}
              strokeWidth={colors.strokeWidth}
              strokeDasharray={colors.strokeDasharray}
            />
            <text
              x={x + entryW / 2}
              y={entryY + 21}
              textAnchor="middle"
              fill={colors.text}
              fontSize={12}
              fontWeight={700}
              fontFamily={FONT_MONO}
            >
              {truncate(entry.key, 12)}
            </text>
            <text
              x={x + entryW / 2}
              y={entryY + 40}
              textAnchor="middle"
              fill={colors.subText}
              fontSize={10.5}
              fontFamily={FONT_MONO}
            >
              {truncate(entry.meta ? `${entry.value} · ${entry.meta}` : `→ ${entry.value}`, 14)}
            </text>
          </g>
        );
      })}

      {/* Doubly-linked list horizontal arrows */}
      {dllEdges.map((edge, idx) => {
        const from = nodePos.get(edge.from);
        const to = nodePos.get(edge.to);
        if (!from || !to) return null;
        const leftToRight = from.x <= to.x;
        const x1 = leftToRight ? from.x + nodeW / 2 + 2 : from.x - nodeW / 2 - 2;
        const x2 = leftToRight ? to.x - nodeW / 2 - 2 : to.x + nodeW / 2 + 2;
        const y = nodeY + nodeH / 2;
        return (
          <g key={`dll-${edge.from}-${edge.to}-${idx}`}>
            <line
              x1={x1}
              y1={y}
              x2={x2}
              y2={y}
              stroke="#7D766B"
              strokeWidth={1.7}
              markerEnd={`url(#${markerPrefix}-arrow)`}
              markerStart={edge.bidirectional ? `url(#${markerPrefix}-arrow)` : undefined}
            />
            {edge.label && (
              <text
                x={(x1 + x2) / 2}
                y={y - 9}
                textAnchor="middle"
                fill="#6B665E"
                fontSize={8.5}
                fontFamily={FONT_MONO}
              >
                {edge.bidirectional && edge.label === 'next/prev' ? '⇄' : truncate(edge.label, 6)}
              </text>
            )}
          </g>
        );
      })}

      {/* Doubly-linked list nodes */}
      {nodes.map((node, idx) => {
        const x = nodeStartX + idx * (nodeW + nodeGap);
        const tone = getTone(node.id, step);
        const colors = PALETTE[tone];
        const badge = node.tag ? getBadgeStyle(node.tag, tone) : null;
        return (
          <g key={node.id} data-trace-id={node.id}>
            <title>{`${node.label}${node.sub ? ` (${node.sub})` : ''}${node.tag ? ` [${node.tag}]` : ''}`}</title>
            {node.tag && badge && (
              <g>
                <rect
                  x={x + nodeW / 2 - 34}
                  y={nodeY - 22}
                  width={68}
                  height={18}
                  rx={9}
                  fill={badge.bg}
                />
                <text
                  x={x + nodeW / 2}
                  y={nodeY - 9.5}
                  textAnchor="middle"
                  fill={badge.text}
                  fontSize={9.5}
                  fontWeight={700}
                  letterSpacing="0.04em"
                  fontFamily={FONT_SANS}
                >
                  {truncate(node.tag.toUpperCase(), 9)}
                </text>
              </g>
            )}
            <rect
              x={x}
              y={nodeY}
              width={nodeW}
              height={nodeH}
              rx={12}
              fill={colors.fill}
              stroke={colors.stroke}
              strokeWidth={colors.strokeWidth}
              strokeDasharray={colors.strokeDasharray}
            />
            <text
              x={x + nodeW / 2}
              y={node.sub ? nodeY + 29 : nodeY + 38}
              textAnchor="middle"
              fill={colors.text}
              fontSize={13}
              fontWeight={700}
              fontFamily={FONT_MONO}
            >
              {truncate(node.label, 14)}
            </text>
            {node.sub && (
              <text
                x={x + nodeW / 2}
                y={nodeY + 49}
                textAnchor="middle"
                fill={colors.subText}
                fontSize={11}
                fontFamily={FONT_MONO}
              >
                {truncate(node.sub, 16)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function renderStackQueueSvg(
  step: TraceStep,
  markerPrefix: string,
): React.ReactElement {
  const items: TraceItem[] =
    step.items ??
    (step.nodes ?? []).map((n) => ({
      id: n.id,
      label: n.label,
      sub: n.sub,
      pointer: n.tag,
    }));

  if (items.length === 0) {
    return renderEmptyCanvas('[ ]  Empty stack / queue');
  }

  const cellW = 94;
  const cellH = 62;
  const gap = 10;
  const padX = 28;
  const topZone = 52;
  const framePad = 10;

  const stripW = items.length * cellW + (items.length - 1) * gap;
  const width = Math.max(460, padX * 2 + stripW + framePad * 2);
  const startX = (width - stripW) / 2;
  const height = topZone + cellH + 46;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Stack or queue visualization: ${step.title}`}
      data-primitive="stack_queue"
      style={{ width: '100%', maxWidth: Math.max(width, 560), height: 'auto', display: 'block', margin: '0 auto' }}
    >
      <defs>
        <marker
          id={`${markerPrefix}-ptr`}
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto"
        >
          <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="#C85A32" />
        </marker>
      </defs>

      {/* Outer container tray */}
      <rect
        x={startX - framePad}
        y={topZone - framePad}
        width={stripW + framePad * 2}
        height={cellH + framePad * 2}
        rx={14}
        fill="#F4F1EA"
        stroke="#DFD9CC"
        strokeWidth={1.5}
      />

      {items.map((item, idx) => {
        const x = startX + idx * (cellW + gap);
        const cx = x + cellW / 2;
        const tone = getTone(item.id, step);
        const colors = PALETTE[tone];
        const badge = item.pointer ? getBadgeStyle(item.pointer, tone) : null;

        return (
          <g key={item.id} data-trace-id={item.id}>
            <title>{`${item.label}${item.sub ? ` (${item.sub})` : ''}${item.pointer ? ` [${item.pointer}]` : ''}`}</title>
            {item.pointer && badge && (
              <g>
                <rect
                  x={cx - 34}
                  y={6}
                  width={68}
                  height={20}
                  rx={10}
                  fill={badge.bg}
                />
                <text
                  x={cx}
                  y={19.5}
                  textAnchor="middle"
                  fill={badge.text}
                  fontSize={10}
                  fontWeight={700}
                  letterSpacing="0.04em"
                  fontFamily={FONT_SANS}
                >
                  {truncate(item.pointer.toUpperCase(), 9)}
                </text>
                <line
                  x1={cx}
                  y1={27}
                  x2={cx}
                  y2={topZone - 3}
                  stroke="#C85A32"
                  strokeWidth={1.6}
                  markerEnd={`url(#${markerPrefix}-ptr)`}
                />
              </g>
            )}

            <rect
              x={x}
              y={topZone}
              width={cellW}
              height={cellH}
              rx={10}
              fill={colors.fill}
              stroke={colors.stroke}
              strokeWidth={colors.strokeWidth}
              strokeDasharray={colors.strokeDasharray}
            />
            <text
              x={cx}
              y={item.sub ? topZone + 27 : topZone + 36}
              textAnchor="middle"
              fill={colors.text}
              fontSize={13}
              fontWeight={700}
              fontFamily={FONT_MONO}
            >
              {truncate(item.label, 11)}
            </text>
            {item.sub && (
              <text
                x={cx}
                y={topZone + 47}
                textAnchor="middle"
                fill={colors.subText}
                fontSize={10.5}
                fontFamily={FONT_MONO}
              >
                {truncate(item.sub, 12)}
              </text>
            )}
            <text
              x={cx}
              y={topZone + cellH + 26}
              textAnchor="middle"
              fill="#8A8479"
              fontSize={11}
              fontFamily={FONT_MONO}
            >
              {idx}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function renderHeapArraySvg(
  step: TraceStep,
  markerPrefix: string,
): React.ReactElement {
  const items: TraceItem[] =
    step.items ??
    (step.nodes ?? []).map((n) => ({
      id: n.id,
      label: n.label,
      sub: n.sub,
      pointer: n.tag,
    }));

  if (items.length === 0) {
    return renderEmptyCanvas('[ ]  Empty array / heap');
  }

  const edges = step.edges ?? [];
  const cellW = 82;
  const cellH = 60;
  const gap = 4;
  const padX = 24;
  const topZone = 54;
  const hasArcs = edges.length > 0;

  const totalStripW = items.length * cellW + (items.length - 1) * gap;
  const width = Math.max(460, padX * 2 + totalStripW);
  const startX = (width - totalStripW) / 2;
  const height = topZone + cellH + (hasArcs ? 72 : 38);

  const centerById = new Map<string, number>();
  items.forEach((item, idx) => {
    centerById.set(item.id, startX + idx * (cellW + gap) + cellW / 2);
  });

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Heap or indexed array visualization: ${step.title}`}
      data-primitive="heap_array"
      style={{ width: '100%', maxWidth: Math.max(width, 580), height: 'auto', display: 'block', margin: '0 auto' }}
    >
      <defs>
        <marker
          id={`${markerPrefix}-heap-ptr`}
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="#C85A32" />
        </marker>
      </defs>

      {items.map((item, idx) => {
        const x = startX + idx * (cellW + gap);
        const cx = x + cellW / 2;
        const tone = getTone(item.id, step);
        const colors = PALETTE[tone];
        const badge = item.pointer ? getBadgeStyle(item.pointer, tone) : null;

        return (
          <g key={item.id} data-trace-id={item.id}>
            <title>{`[${idx}] ${item.label}${item.sub ? ` (${item.sub})` : ''}${item.pointer ? ` ← ${item.pointer}` : ''}`}</title>
            {item.pointer && badge && (
              <g>
                <rect
                  x={cx - 34}
                  y={6}
                  width={68}
                  height={21}
                  rx={10.5}
                  fill={badge.bg}
                />
                <text
                  x={cx}
                  y={20}
                  textAnchor="middle"
                  fill={badge.text}
                  fontSize={10.5}
                  fontWeight={700}
                  fontFamily={FONT_MONO}
                >
                  {truncate(item.pointer, 9)}
                </text>
                <line
                  x1={cx}
                  y1={28}
                  x2={cx}
                  y2={topZone - 3}
                  stroke="#C85A32"
                  strokeWidth={1.6}
                  markerEnd={`url(#${markerPrefix}-heap-ptr)`}
                />
              </g>
            )}

            <rect
              x={x}
              y={topZone}
              width={cellW}
              height={cellH}
              rx={8}
              fill={colors.fill}
              stroke={colors.stroke}
              strokeWidth={colors.strokeWidth}
              strokeDasharray={colors.strokeDasharray}
            />
            <text
              x={cx}
              y={item.sub ? topZone + 26 : topZone + 35}
              textAnchor="middle"
              fill={colors.text}
              fontSize={13.5}
              fontWeight={700}
              fontFamily={FONT_MONO}
            >
              {truncate(item.label, 9)}
            </text>
            {item.sub && (
              <text
                x={cx}
                y={topZone + 46}
                textAnchor="middle"
                fill={colors.subText}
                fontSize={10.5}
                fontFamily={FONT_MONO}
              >
                {truncate(item.sub, 10)}
              </text>
            )}
            <text
              x={cx}
              y={topZone + cellH + 20}
              textAnchor="middle"
              fill="#8A8479"
              fontSize={11}
              fontFamily={FONT_MONO}
            >
              [{idx}]
            </text>
          </g>
        );
      })}

      {/* Optional swap / parent-child curved arcs */}
      {edges.map((edge, idx) => {
        const x1 = centerById.get(edge.from);
        const x2 = centerById.get(edge.to);
        if (x1 == null || x2 == null) return null;
        const baseY = topZone + cellH + 28;
        const ctrlY = baseY + 34;
        const midX = (x1 + x2) / 2;
        return (
          <g key={`arc-${edge.from}-${edge.to}-${idx}`}>
            <path
              d={`M ${x1} ${baseY} Q ${midX} ${ctrlY}, ${x2} ${baseY}`}
              fill="none"
              stroke="#C85A32"
              strokeWidth={1.7}
              markerEnd={`url(#${markerPrefix}-heap-ptr)`}
              markerStart={edge.bidirectional ? `url(#${markerPrefix}-heap-ptr)` : undefined}
            />
            {edge.label && (
              <text
                x={midX}
                y={ctrlY + 2}
                textAnchor="middle"
                fill="#C85A32"
                fontSize={10.5}
                fontWeight={600}
                fontFamily={FONT_MONO}
              >
                {edge.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function renderNodeEdgeSvg(
  step: TraceStep,
  primitive: 'tree_trie' | 'graph_dag',
  markerPrefix: string,
): React.ReactElement {
  const nodes = step.nodes ?? [];
  const edges = step.edges ?? [];
  if (nodes.length === 0) {
    return renderEmptyCanvas(
      primitive === 'tree_trie' ? 'Empty tree / trie' : 'Empty graph / DAG',
    );
  }

  const mode = primitive === 'tree_trie' ? 'tree' : 'graph';
  const { positioned, width, height } = layoutTreeOrGraphNodes(nodes, edges, mode);
  const posMap = new Map(positioned.map((p) => [p.node.id, p]));

  const edgeKeySet = new Set(edges.map((e) => `${e.from}->${e.to}`));

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`${PRIMITIVE_LABELS[primitive]} visualization: ${step.title}`}
      data-primitive={primitive}
      style={{ width: '100%', maxWidth: Math.max(width, 580), height: 'auto', display: 'block', margin: '0 auto' }}
    >
      <defs>
        <marker
          id={`${markerPrefix}-edge`}
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="6.5"
          markerHeight="6.5"
          orient="auto-start-reverse"
        >
          <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="#7D766B" />
        </marker>
        <marker
          id={`${markerPrefix}-edge-active`}
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="6.5"
          markerHeight="6.5"
          orient="auto-start-reverse"
        >
          <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="#C85A32" />
        </marker>
      </defs>

      {/* Edges first so nodes layer crisply on top */}
      {edges.map((edge, idx) => {
        const from = posMap.get(edge.from);
        const to = posMap.get(edge.to);
        if (!from || !to) return null;

        const startPt = clipSegmentToBox(
          from.x,
          from.y,
          to.x,
          to.y,
          from.w / 2 + 2,
          from.h / 2 + 2,
        );
        const endPt = clipSegmentToBox(
          to.x,
          to.y,
          from.x,
          from.y,
          to.w / 2 + 4,
          to.h / 2 + 4,
        );

        const isActiveEdge =
          getTone(edge.from, step) === 'active' && getTone(edge.to, step) === 'active';
        const hasOpposite =
          !edge.bidirectional && edgeKeySet.has(`${edge.to}->${edge.from}`);

        const dx = endPt.x - startPt.x;
        const dy = endPt.y - startPt.y;
        const len = Math.hypot(dx, dy) || 1;
        const curveOffset = hasOpposite ? 18 : 0;
        const midX = (startPt.x + endPt.x) / 2 - (dy / len) * curveOffset;
        const midY = (startPt.y + endPt.y) / 2 + (dx / len) * curveOffset;

        const markerId = `${markerPrefix}-${isActiveEdge ? 'edge-active' : 'edge'}`;

        return (
          <g key={`edge-${edge.from}-${edge.to}-${idx}`}>
            {hasOpposite ? (
              <path
                d={`M ${startPt.x} ${startPt.y} Q ${midX} ${midY}, ${endPt.x} ${endPt.y}`}
                fill="none"
                stroke={isActiveEdge ? '#C85A32' : '#968F84'}
                strokeWidth={isActiveEdge ? 2 : 1.5}
                markerEnd={`url(#${markerId})`}
              />
            ) : (
              <line
                x1={startPt.x}
                y1={startPt.y}
                x2={endPt.x}
                y2={endPt.y}
                stroke={isActiveEdge ? '#C85A32' : '#968F84'}
                strokeWidth={isActiveEdge ? 2 : 1.5}
                markerEnd={primitive === 'graph_dag' || edge.bidirectional ? `url(#${markerId})` : undefined}
                markerStart={edge.bidirectional ? `url(#${markerId})` : undefined}
              />
            )}
            {edge.label && (
              <g>
                <rect
                  x={midX - Math.max(18, edge.label.length * 4.5 + 10)}
                  y={midY - 10}
                  width={Math.max(36, edge.label.length * 9 + 20)}
                  height={20}
                  rx={10}
                  fill="#FAF9F6"
                  stroke="#E2DDD2"
                  strokeWidth={1}
                />
                <text
                  x={midX}
                  y={midY + 4}
                  textAnchor="middle"
                  fill={isActiveEdge ? '#C85A32' : '#4A463F'}
                  fontSize={10.5}
                  fontWeight={600}
                  fontFamily={FONT_MONO}
                >
                  {truncate(edge.label, 12)}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Nodes */}
      {positioned.map(({ node, x, y, w, h }) => {
        const tone = getTone(node.id, step);
        const colors = PALETTE[tone];
        const badge = node.tag ? getBadgeStyle(node.tag, tone) : null;
        const left = x - w / 2;
        const top = y - h / 2;

        return (
          <g key={node.id} data-trace-id={node.id}>
            <title>{`${node.label}${node.sub ? ` (${node.sub})` : ''}${node.tag ? ` [${node.tag}]` : ''}`}</title>
            {node.tag && badge && (
              <g>
                <rect
                  x={x - 32}
                  y={top - 21}
                  width={64}
                  height={17}
                  rx={8.5}
                  fill={badge.bg}
                />
                <text
                  x={x}
                  y={top - 9.5}
                  textAnchor="middle"
                  fill={badge.text}
                  fontSize={9}
                  fontWeight={700}
                  letterSpacing="0.04em"
                  fontFamily={FONT_SANS}
                >
                  {truncate(node.tag.toUpperCase(), 9)}
                </text>
              </g>
            )}
            <rect
              x={left}
              y={top}
              width={w}
              height={h}
              rx={primitive === 'tree_trie' ? 22 : 14}
              fill={colors.fill}
              stroke={colors.stroke}
              strokeWidth={colors.strokeWidth}
              strokeDasharray={colors.strokeDasharray}
            />
            <text
              x={x}
              y={node.sub ? y - 3 : y + 5}
              textAnchor="middle"
              fill={colors.text}
              fontSize={13}
              fontWeight={700}
              fontFamily={FONT_MONO}
            >
              {truncate(node.label, 12)}
            </text>
            {node.sub && (
              <text
                x={x}
                y={y + 15}
                textAnchor="middle"
                fill={colors.subText}
                fontSize={10.5}
                fontFamily={FONT_MONO}
              >
                {truncate(node.sub, 14)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function renderMatrixDpSvg(step: TraceStep): React.ReactElement {
  const matrix: TraceMatrix | undefined = step.matrix;
  if (!matrix || matrix.cells.length === 0) {
    return renderEmptyCanvas('Empty 2D matrix / DP table');
  }

  const rowCount = matrix.cells.length;
  const colCount = Math.max(
    matrix.colLabels.length,
    ...matrix.cells.map((r) => r.length),
  );
  const cellW = 62;
  const cellH = 44;
  const gap = 5;
  const rowHeaderW = 64;
  const colHeaderH = 34;
  const pad = 18;

  const gridW = colCount * cellW + Math.max(0, colCount - 1) * gap;
  const gridH = rowCount * cellH + Math.max(0, rowCount - 1) * gap;
  const width = Math.max(380, pad * 2 + rowHeaderW + gridW);
  const height = pad * 2 + colHeaderH + gridH;
  const startX = (width - (rowHeaderW + gridW)) / 2 + rowHeaderW;
  const startY = pad + colHeaderH;

  const [activeR, activeC] = matrix.activeCell ?? [-1, -1];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`2D Matrix DP visualization: ${step.title}`}
      data-primitive="matrix_dp"
      style={{ width: '100%', maxWidth: Math.max(width, 520), height: 'auto', display: 'block', margin: '0 auto' }}
    >
      {/* Column headers */}
      {Array.from({ length: colCount }).map((_, c) => {
        const label = matrix.colLabels[c] ?? String(c);
        const cx = startX + c * (cellW + gap) + cellW / 2;
        const isActiveCol = c === activeC;
        return (
          <text
            key={`col-${c}`}
            x={cx}
            y={startY - 12}
            textAnchor="middle"
            fill={isActiveCol ? '#C85A32' : '#7A756D'}
            fontSize={11.5}
            fontWeight={isActiveCol ? 700 : 600}
            fontFamily={FONT_MONO}
          >
            {truncate(label, 7)}
          </text>
        );
      })}

      {/* Rows & cells */}
      {matrix.cells.map((rowVals, r) => {
        const rowLabel = matrix.rowLabels[r] ?? String(r);
        const y = startY + r * (cellH + gap);
        const isActiveRow = r === activeR;

        return (
          <g key={`row-${r}`}>
            <text
              x={startX - 14}
              y={y + cellH / 2 + 4}
              textAnchor="end"
              fill={isActiveRow ? '#C85A32' : '#7A756D'}
              fontSize={11.5}
              fontWeight={isActiveRow ? 700 : 600}
              fontFamily={FONT_MONO}
            >
              {truncate(rowLabel, 7)}
            </text>

            {Array.from({ length: colCount }).map((_, c) => {
              const val = rowVals[c] ?? '';
              const x = startX + c * (cellW + gap);
              const coordKey = `${r},${c}`;
              const altKey = `cell-${r}-${c}`;
              let tone: Tone = 'neutral';
              if (step.evictedIds?.includes(coordKey) || step.evictedIds?.includes(altKey)) {
                tone = 'evicted';
              } else if (
                step.successIds?.includes(coordKey) ||
                step.successIds?.includes(altKey)
              ) {
                tone = 'success';
              } else if (
                (r === activeR && c === activeC) ||
                step.activeIds?.includes(coordKey) ||
                step.activeIds?.includes(altKey)
              ) {
                tone = 'active';
              }
              const colors = PALETTE[tone];

              return (
                <g key={`cell-${r}-${c}`} data-cell={`${r},${c}`}>
                  <title>{`[${rowLabel}, ${matrix.colLabels[c] ?? c}] = ${String(val)}`}</title>
                  <rect
                    x={x}
                    y={y}
                    width={cellW}
                    height={cellH}
                    rx={8}
                    fill={colors.fill}
                    stroke={colors.stroke}
                    strokeWidth={colors.strokeWidth}
                    strokeDasharray={colors.strokeDasharray}
                  />
                  <text
                    x={x + cellW / 2}
                    y={y + cellH / 2 + 5}
                    textAnchor="middle"
                    fill={tone === 'active' ? '#C85A32' : colors.text}
                    fontSize={13.5}
                    fontWeight={tone === 'neutral' ? 600 : 700}
                    fontFamily={FONT_MONO}
                  >
                    {truncate(String(val), 7)}
                  </text>
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

function renderBitArraySvg(step: TraceStep): React.ReactElement {
  const bits: TraceBit[] = step.bits ?? [];
  if (bits.length === 0) {
    return renderEmptyCanvas('0000  Empty bit array');
  }

  const maxPerRow = 12;
  const cols = Math.min(maxPerRow, bits.length);
  const rows = Math.ceil(bits.length / maxPerRow);
  const slotW = 46;
  const slotH = 50;
  const gapX = 8;
  const rowStride = 104;
  const padX = 22;
  const padTop = 36;

  const stripW = cols * slotW + (cols - 1) * gapX;
  const width = Math.max(440, padX * 2 + stripW);
  const height = padTop + rows * rowStride + 8;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Bit array visualization: ${step.title}`}
      data-primitive="bit_array"
      style={{ width: '100%', maxWidth: Math.max(width, 580), height: 'auto', display: 'block', margin: '0 auto' }}
    >
      {bits.map((bit, idx) => {
        const row = Math.floor(idx / maxPerRow);
        const col = idx % maxPerRow;
        const rowCount = Math.min(maxPerRow, bits.length - row * maxPerRow);
        const rowW = rowCount * slotW + (rowCount - 1) * gapX;
        const rowStartX = (width - rowW) / 2;

        const x = rowStartX + col * (slotW + gapX);
        const y = padTop + row * rowStride;
        const cx = x + slotW / 2;

        const idCandidates = [
          String(bit.index),
          `bit-${bit.index}`,
          ...(bit.label ? [bit.label] : []),
        ];

        let tone: Tone = 'neutral';
        if (idCandidates.some((k) => step.evictedIds?.includes(k))) {
          tone = 'evicted';
        } else if (idCandidates.some((k) => step.successIds?.includes(k))) {
          tone = 'success';
        } else if (idCandidates.some((k) => step.activeIds?.includes(k))) {
          tone = 'active';
        }

        const colors = PALETTE[tone];
        const slotFill =
          tone !== 'neutral'
            ? colors.fill
            : bit.value === 1
              ? '#F3EFE6'
              : '#FFFFFF';

        return (
          <g key={`bit-${bit.index}`} data-bit-index={bit.index}>
            <title>{`Bit [${bit.index}] = ${bit.value}${bit.label ? ` (${bit.label})` : ''}`}</title>
            {bit.label && (
              <g>
                <rect
                  x={cx - 21}
                  y={y - 28}
                  width={42}
                  height={18}
                  rx={9}
                  fill={tone === 'neutral' ? '#C85A32' : colors.badgeBg}
                />
                <text
                  x={cx}
                  y={y - 15.5}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize={9.5}
                  fontWeight={700}
                  fontFamily={FONT_MONO}
                >
                  {truncate(bit.label, 5)}
                </text>
                <line
                  x1={cx}
                  y1={y - 10}
                  x2={cx}
                  y2={y - 2}
                  stroke={tone === 'neutral' ? '#C85A32' : colors.stroke}
                  strokeWidth={1.5}
                />
              </g>
            )}

            <rect
              x={x}
              y={y}
              width={slotW}
              height={slotH}
              rx={10}
              fill={slotFill}
              stroke={colors.stroke}
              strokeWidth={colors.strokeWidth}
              strokeDasharray={colors.strokeDasharray}
            />
            <text
              x={cx}
              y={y + 31}
              textAnchor="middle"
              fill={
                tone === 'active'
                  ? '#C85A32'
                  : tone === 'success'
                    ? '#2E7D5B'
                    : tone === 'evicted'
                      ? '#C94A38'
                      : bit.value === 1
                        ? '#1A1917'
                        : '#9A948A'
              }
              fontSize={17}
              fontWeight={700}
              fontFamily={FONT_MONO}
            >
              {bit.value}
            </text>
            <text
              x={cx}
              y={y + slotH + 17}
              textAnchor="middle"
              fill="#8A8479"
              fontSize={10.5}
              fontFamily={FONT_MONO}
            >
              {bit.index}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const CONTROL_BTN_BASE: React.CSSProperties = {
  minHeight: 44,
  minWidth: 44,
  padding: '0 14px',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  borderRadius: 10,
  border: '1px solid #DFD9CC',
  backgroundColor: '#FFFFFF',
  color: '#1A1917',
  fontFamily: FONT_SANS,
  fontSize: 13.5,
  fontWeight: 600,
  cursor: 'pointer',
  userSelect: 'none',
  transition: 'background-color 120ms ease, border-color 120ms ease',
};

export const DataStructureTraceView: React.FC<DataStructureTraceViewProps> = ({
  primitive,
  title,
  dsLabel,
  steps,
  initialStep = 0,
  autoPlayIntervalMs = 1800,
  onStepChange,
  className,
}) => {
  const rawId = useId();
  const markerPrefix = useMemo(() => `ds-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`, [rawId]);

  const totalSteps = steps?.length ?? 0;
  const clampedInitial =
    totalSteps > 0 ? Math.min(Math.max(0, initialStep), totalSteps - 1) : 0;

  const [stepIndex, setStepIndex] = useState<number>(clampedInitial);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  // Reset cleanly when switching problems / trace steps
  useEffect(() => {
    const nextIdx =
      steps && steps.length > 0
        ? Math.min(Math.max(0, initialStep), steps.length - 1)
        : 0;
    setStepIndex(nextIdx);
    setIsPlaying(false);
  }, [steps, initialStep]);

  const safeIndex = totalSteps > 0 ? Math.min(stepIndex, totalSteps - 1) : 0;
  const currentStep = totalSteps > 0 ? steps[safeIndex] : undefined;

  // Notify parent whenever active step changes so it can highlight matching Python line
  useEffect(() => {
    if (currentStep) {
      onStepChange?.(safeIndex, currentStep);
    }
  }, [safeIndex, currentStep, onStepChange]);

  // Auto-play progression
  useEffect(() => {
    if (!isPlaying || totalSteps <= 1) return;

    const timer = setInterval(() => {
      setStepIndex((prev) => {
        if (prev >= totalSteps - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, autoPlayIntervalMs);

    return () => {
      clearInterval(timer);
    };
  }, [isPlaying, totalSteps, autoPlayIntervalMs]);

  if (!currentStep) {
    return (
      <section
        data-testid="trace-empty"
        className={className}
        style={{
          backgroundColor: '#FAF9F6',
          border: '1px solid #E6E2D8',
          borderRadius: 16,
          padding: 20,
          color: '#5C574F',
          fontFamily: FONT_SANS,
        }}
      >
        <div style={{ fontWeight: 700, color: '#1A1917', marginBottom: 6 }}>
          {title || dsLabel || PRIMITIVE_LABELS[primitive]}
        </div>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>
          No trace steps available for this walkthrough yet.
        </p>
      </section>
    );
  }

  const isFirst = safeIndex === 0;
  const isLast = safeIndex === totalSteps - 1;

  const handlePrev = (): void => {
    setIsPlaying(false);
    setStepIndex((prev) => Math.max(0, prev - 1));
  };

  const handleNext = (): void => {
    setIsPlaying(false);
    setStepIndex((prev) => Math.min(totalSteps - 1, prev + 1));
  };

  const handleTogglePlay = (): void => {
    if (totalSteps <= 1) return;
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (isLast) {
      setStepIndex(0);
    }
    setIsPlaying(true);
  };

  let diagramElement: React.ReactElement;
  switch (primitive) {
    case 'hash_map':
      diagramElement = renderHashMapSvg(currentStep);
      break;
    case 'linked_list_map':
      diagramElement = renderLinkedListMapSvg(currentStep, markerPrefix);
      break;
    case 'stack_queue':
      diagramElement = renderStackQueueSvg(currentStep, markerPrefix);
      break;
    case 'tree_trie':
      diagramElement = renderNodeEdgeSvg(currentStep, 'tree_trie', markerPrefix);
      break;
    case 'heap_array':
      diagramElement = renderHeapArraySvg(currentStep, markerPrefix);
      break;
    case 'graph_dag':
      diagramElement = renderNodeEdgeSvg(currentStep, 'graph_dag', markerPrefix);
      break;
    case 'matrix_dp':
      diagramElement = renderMatrixDpSvg(currentStep);
      break;
    case 'bit_array':
      diagramElement = renderBitArraySvg(currentStep);
      break;
  }

  return (
    <section
      data-testid="data-structure-trace"
      data-primitive={primitive}
      aria-label={title || dsLabel || `${PRIMITIVE_LABELS[primitive]} trace`}
      className={className}
      style={{
        width: '100%',
        maxWidth: '100%',
        minWidth: 0,
        boxSizing: 'border-box',
        backgroundColor: '#FAF9F6',
        border: '1px solid #E6E2D8',
        borderRadius: 16,
        padding: '18px 16px',
        fontFamily: FONT_SANS,
        color: '#1A1917',
      }}
    >
      {/* Header row */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          marginBottom: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span
            style={{
              display: 'inline-block',
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.07em',
              textTransform: 'uppercase',
              color: '#C85A32',
              backgroundColor: '#FDF1EC',
              border: '1px solid rgba(200, 90, 50, 0.25)',
              padding: '3px 9px',
              borderRadius: 999,
            }}
          >
            {dsLabel || PRIMITIVE_LABELS[primitive]}
          </span>
          {title && (
            <span style={{ fontSize: 14, fontWeight: 700, color: '#1A1917' }}>
              {title}
            </span>
          )}
        </div>

        {currentStep.highlightLine != null && (
          <span
            style={{
              fontFamily: FONT_MONO,
              fontSize: 11.5,
              fontWeight: 600,
              color: '#6B665E',
              backgroundColor: '#FFFFFF',
              border: '1px solid #E6E2D8',
              padding: '3px 9px',
              borderRadius: 999,
            }}
          >
            Line {currentStep.highlightLine}
          </span>
        )}
      </div>

      {/* SVG Canvas */}
      <div
        style={{
          width: '100%',
          maxWidth: '100%',
          overflowX: 'auto',
          WebkitOverflowScrolling: 'touch',
          backgroundColor: '#FFFFFF',
          border: '1px solid #EAE5DC',
          borderRadius: 14,
          padding: '14px 10px',
          boxSizing: 'border-box',
        }}
      >
        {diagramElement}
      </div>

      {/* Color legend */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 14,
          marginTop: 10,
          fontSize: 11.5,
          color: '#6B665E',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span
            style={{
              width: 9,
              height: 9,
              borderRadius: 999,
              backgroundColor: '#C85A32',
              display: 'inline-block',
            }}
          />
          Active
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span
            style={{
              width: 9,
              height: 9,
              borderRadius: 999,
              backgroundColor: '#2E7D5B',
              display: 'inline-block',
            }}
          />
          Matched / Saved
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span
            style={{
              width: 9,
              height: 9,
              borderRadius: 999,
              backgroundColor: '#C94A38',
              display: 'inline-block',
            }}
          />
          Evicted / Removed
        </span>
      </div>

      {/* Step title & plain-English caption */}
      <div
        style={{
          marginTop: 14,
          padding: '12px 14px',
          backgroundColor: '#FFFFFF',
          border: '1px solid #EAE5DC',
          borderRadius: 12,
        }}
      >
        <div
          data-testid="trace-step-title"
          style={{
            fontFamily: FONT_SERIF,
            fontSize: 15,
            fontWeight: 700,
            color: '#1A1917',
            lineHeight: 1.4,
            marginBottom: 4,
          }}
        >
          {currentStep.title}
        </div>
        <p
          data-testid="trace-step-caption"
          style={{
            margin: 0,
            fontSize: 14,
            lineHeight: 1.6,
            color: '#4A4742',
          }}
        >
          {currentStep.caption}
        </p>
      </div>

      {/* Stepper controls (>=44px touch targets) */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          marginTop: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            onClick={handlePrev}
            disabled={isFirst}
            aria-label="Previous step"
            className="min-h-[44px] min-w-[44px]"
            style={{
              ...CONTROL_BTN_BASE,
              opacity: isFirst ? 0.45 : 1,
              cursor: isFirst ? 'not-allowed' : 'pointer',
            }}
          >
            <ChevronLeft size={16} aria-hidden="true" />
            <span>Prev</span>
          </button>

          <button
            type="button"
            onClick={handleNext}
            disabled={isLast}
            aria-label="Next step"
            className="min-h-[44px] min-w-[44px]"
            style={{
              ...CONTROL_BTN_BASE,
              opacity: isLast ? 0.45 : 1,
              cursor: isLast ? 'not-allowed' : 'pointer',
            }}
          >
            <span>Next</span>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>

        <div
          data-testid="trace-step-counter"
          style={{
            fontFamily: FONT_MONO,
            fontSize: 13,
            fontWeight: 600,
            color: '#5C574F',
          }}
        >
          Step {safeIndex + 1} of {totalSteps}
        </div>

        <button
          type="button"
          onClick={handleTogglePlay}
          disabled={totalSteps <= 1}
          aria-label={isPlaying ? 'Pause trace' : 'Play trace'}
          className="min-h-[44px] min-w-[44px]"
          style={{
            ...CONTROL_BTN_BASE,
            backgroundColor: isPlaying ? '#C85A32' : '#1A1917',
            borderColor: isPlaying ? '#C85A32' : '#1A1917',
            color: '#FAF9F6',
            opacity: totalSteps <= 1 ? 0.45 : 1,
            cursor: totalSteps <= 1 ? 'not-allowed' : 'pointer',
          }}
        >
          {isPlaying ? (
            <>
              <Pause size={15} aria-hidden="true" />
              <span>Pause</span>
            </>
          ) : (
            <>
              <Play size={15} aria-hidden="true" />
              <span>Play</span>
            </>
          )}
        </button>
      </div>
    </section>
  );
};

export default DataStructureTraceView;
