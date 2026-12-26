import React, { useId, useMemo } from 'react';
import type { ArchDiagram, ArchDiagramNode } from '../types/curriculum';

export interface ArchitectureDiagramViewProps {
  diagram: ArchDiagram;
  title?: string;
  caption?: string;
  highlightNodeIds?: string[];
  compact?: boolean;
  testId?: string;
  className?: string;
}

type TierKey = ArchDiagramNode['tier'];

interface TierTheme {
  label: string;
  bandFill: string;
  bandStroke: string;
  pillFill: string;
  pillStroke: string;
  accent: string;
}

const TIER_ORDER: readonly TierKey[] = ['edge', 'core', 'async', 'store'];

const TIER_THEMES: Record<TierKey, TierTheme> = {
  edge: {
    label: 'FRONT DOOR & LIMITS',
    bandFill: '#FDF6F2',
    bandStroke: '#F0D5C8',
    pillFill: '#FFFFFF',
    pillStroke: '#C85A32',
    accent: '#C85A32',
  },
  core: {
    label: 'CORE WORK',
    bandFill: '#F6F7F9',
    bandStroke: '#DCE1E8',
    pillFill: '#FFFFFF',
    pillStroke: '#3A4F66',
    accent: '#2C3E50',
  },
  async: {
    label: 'BACKGROUND PIPELINES',
    bandFill: '#FCF9EE',
    bandStroke: '#EBE0BD',
    pillFill: '#FFFFFF',
    pillStroke: '#B57614',
    accent: '#9C640E',
  },
  store: {
    label: 'MEMORY & STORAGE',
    bandFill: '#F1F9F5',
    bandStroke: '#CDE5D9',
    pillFill: '#FFFFFF',
    pillStroke: '#2E7D5B',
    accent: '#2E7D5B',
  },
};

const FONT_SANS = "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif";
const FONT_MONO = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace";

function truncate(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, Math.max(1, maxLen - 1))}…`;
}

interface PositionedArchNode {
  node: ArchDiagramNode;
  tierIndex: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
}

export const ArchitectureDiagramView: React.FC<ArchitectureDiagramViewProps> = ({
  diagram,
  title,
  caption,
  highlightNodeIds,
  compact = false,
  testId = 'architecture-diagram',
  className,
}) => {
  const rawId = useId();
  const markerPrefix = useMemo(() => `arch-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`, [rawId]);
  const highlightSet = useMemo(
    () => new Set(highlightNodeIds ?? []),
    [highlightNodeIds],
  );

  const nodes = diagram?.nodes ?? [];
  const edges = diagram?.edges ?? [];

  if (nodes.length === 0) {
    return (
      <section
        data-testid="architecture-diagram-empty"
        className={className}
        style={{
          backgroundColor: '#FAF9F6',
          border: '1px solid #E6E2D8',
          borderRadius: 16,
          padding: 20,
          color: '#6B665E',
          fontFamily: FONT_SANS,
          fontSize: 14,
        }}
      >
        No architecture components defined for this diagram.
      </section>
    );
  }

  const activeTiers = TIER_ORDER.filter((tier) =>
    nodes.some((n) => n.tier === tier),
  );

  const pillW = 162;
  const pillH = 56;
  const pillGapX = 24;
  const tierBandH = 96;
  const tierGapY = 38;
  const padX = 28;
  const padY = 20;

  const maxTierCount = Math.max(
    1,
    ...activeTiers.map((tier) => nodes.filter((n) => n.tier === tier).length),
  );
  const contentW = maxTierCount * pillW + (maxTierCount - 1) * pillGapX;
  const width = Math.max(540, padX * 2 + contentW + 32);
  const height =
    padY * 2 +
    activeTiers.length * tierBandH +
    Math.max(0, activeTiers.length - 1) * tierGapY;

  const positionedNodes: PositionedArchNode[] = [];
  const bandRects: Array<{ tier: TierKey; y: number; h: number }> = [];

  activeTiers.forEach((tier, tierIdx) => {
    const tierNodes = nodes.filter((n) => n.tier === tier);
    const bandY = padY + tierIdx * (tierBandH + tierGapY);
    bandRects.push({ tier, y: bandY, h: tierBandH });

    const rowW = tierNodes.length * pillW + (tierNodes.length - 1) * pillGapX;
    const startX = (width - rowW) / 2;
    const cy = bandY + 56;

    tierNodes.forEach((node, idx) => {
      positionedNodes.push({
        node,
        tierIndex: tierIdx,
        cx: startX + idx * (pillW + pillGapX) + pillW / 2,
        cy,
        w: pillW,
        h: pillH,
      });
    });
  });

  const posById = new Map(positionedNodes.map((p) => [p.node.id, p]));

  return (
    <section
      data-testid={testId}
      aria-label={title || 'System architecture diagram'}
      className={className}
      style={{
        width: '100%',
        maxWidth: '100%',
        minWidth: 0,
        boxSizing: 'border-box',
        backgroundColor: '#FAF9F6',
        border: '1px solid #E6E2D8',
        borderRadius: compact ? 14 : 16,
        padding: compact ? '12px 10px' : '16px 14px',
        fontFamily: FONT_SANS,
      }}
    >
      {(title || caption) && (
        <div style={{ marginBottom: compact ? 8 : 12, paddingLeft: 4 }}>
          {title && (
            <div
              style={{
                fontSize: compact ? 12.5 : 13.5,
                fontWeight: 700,
                color: '#1A1917',
              }}
            >
              {title}
            </div>
          )}
          {caption && (
            <div
              style={{
                fontSize: 12,
                color: '#6B665E',
                marginTop: 2,
                lineHeight: 1.4,
              }}
            >
              {caption}
            </div>
          )}
        </div>
      )}

      <div
        style={{
          width: '100%',
          maxWidth: '100%',
          overflowX: 'auto',
          WebkitOverflowScrolling: 'touch',
          backgroundColor: '#FFFFFF',
          border: '1px solid #EAE5DC',
          borderRadius: compact ? 12 : 14,
          padding: compact ? '8px 6px' : '10px 8px',
          boxSizing: 'border-box',
        }}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={title || 'Layered system architecture diagram'}
          style={{
            width: '100%',
            maxWidth: Math.max(width, 640),
            height: 'auto',
            display: 'block',
            margin: '0 auto',
          }}
        >
          <defs>
            <marker
              id={`${markerPrefix}-arrow`}
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6.5"
              markerHeight="6.5"
              orient="auto"
            >
              <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="#6D675E" />
            </marker>
          </defs>

          {/* Tier swimlanes */}
          {bandRects.map(({ tier, y, h }) => {
            const theme = TIER_THEMES[tier];
            return (
              <g key={`tier-${tier}`} data-tier={tier}>
                <rect
                  x={14}
                  y={y}
                  width={width - 28}
                  height={h}
                  rx={14}
                  fill={theme.bandFill}
                  stroke={theme.bandStroke}
                  strokeWidth={1.2}
                />
                <text
                  x={28}
                  y={y + 18}
                  fill={theme.accent}
                  fontSize={10}
                  fontWeight={700}
                  letterSpacing="0.08em"
                  fontFamily={FONT_SANS}
                >
                  {theme.label}
                </text>
              </g>
            );
          })}

          {/* Directional flow edges */}
          {edges.map((edge, idx) => {
            const from = posById.get(edge.from);
            const to = posById.get(edge.to);
            if (!from || !to) return null;

            let pathD: string;
            let labelX: number;
            let labelY: number;

            if (from.tierIndex === to.tierIndex) {
              // Same-tier horizontal flow
              const leftToRight = from.cx <= to.cx;
              const x1 = leftToRight ? from.cx + from.w / 2 + 2 : from.cx - from.w / 2 - 2;
              const x2 = leftToRight ? to.cx - to.w / 2 - 4 : to.cx + to.w / 2 + 4;
              const y = from.cy;
              const span = Math.abs(to.cx - from.cx);
              if (span > pillW + pillGapX + 20) {
                const arcY = y - 42;
                pathD = `M ${x1} ${y - 6} Q ${(x1 + x2) / 2} ${arcY}, ${x2} ${y - 6}`;
                labelX = (x1 + x2) / 2;
                labelY = arcY + 12;
              } else {
                pathD = `M ${x1} ${y} L ${x2} ${y}`;
                labelX = (x1 + x2) / 2;
                labelY = y - 12;
              }
            } else {
              const goingDown = from.tierIndex < to.tierIndex;
              const x1 = from.cx;
              const y1 = goingDown ? from.cy + from.h / 2 + 1 : from.cy - from.h / 2 - 1;
              const x2 = to.cx;
              const y2 = goingDown ? to.cy - to.h / 2 - 4 : to.cy + to.h / 2 + 4;
              const midY = (y1 + y2) / 2;
              pathD = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
              labelX = (x1 + x2) / 2;
              labelY = midY;
            }

            const labelWidth = edge.label
              ? Math.max(46, Math.min(148, edge.label.length * 6.4 + 18))
              : 0;

            return (
              <g key={`arch-edge-${edge.from}-${edge.to}-${idx}`}>
                <path
                  d={pathD}
                  fill="none"
                  stroke="#6D675E"
                  strokeWidth={1.6}
                  markerEnd={`url(#${markerPrefix}-arrow)`}
                />
                {edge.label && (
                  <g>
                    <rect
                      x={labelX - labelWidth / 2}
                      y={labelY - 10}
                      width={labelWidth}
                      height={20}
                      rx={10}
                      fill="#FFFFFF"
                      stroke="#E2DDD2"
                      strokeWidth={1}
                    />
                    <text
                      x={labelX}
                      y={labelY + 3.5}
                      textAnchor="middle"
                      fill="#4A463F"
                      fontSize={10}
                      fontWeight={600}
                      fontFamily={FONT_MONO}
                    >
                      {truncate(edge.label, 20)}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Component pills */}
          {positionedNodes.map(({ node, cx, cy, w, h }) => {
            const theme = TIER_THEMES[node.tier];
            const isHighlighted = highlightSet.has(node.id);
            const x = cx - w / 2;
            const y = cy - h / 2;

            return (
              <g key={node.id} data-arch-node={node.id} data-highlighted={isHighlighted ? 'true' : undefined}>
                <title>{`${node.label}${node.sub ? ` — ${node.sub}` : ''} (${node.tier})`}</title>
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  rx={14}
                  fill={isHighlighted ? '#FDF1EC' : theme.pillFill}
                  stroke={isHighlighted ? '#C85A32' : theme.pillStroke}
                  strokeWidth={isHighlighted ? 2.4 : 1.8}
                />
                {isHighlighted && (
                  <g>
                    <rect
                      x={x + w - 38}
                      y={y - 9}
                      width={34}
                      height={16}
                      rx={8}
                      fill="#C85A32"
                    />
                    <text
                      x={x + w - 21}
                      y={y + 2.5}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize={8.5}
                      fontWeight={700}
                      fontFamily={FONT_SANS}
                    >
                      NEW
                    </text>
                  </g>
                )}
                <text
                  x={cx}
                  y={node.sub ? cy - 4 : cy + 4}
                  textAnchor="middle"
                  fill="#1A1917"
                  fontSize={12.5}
                  fontWeight={700}
                  fontFamily={FONT_SANS}
                >
                  {truncate(node.label, 20)}
                </text>
                {node.sub && (
                  <text
                    x={cx}
                    y={cy + 15}
                    textAnchor="middle"
                    fill="#6B665E"
                    fontSize={10.5}
                    fontFamily={FONT_MONO}
                  >
                    {truncate(node.sub, 22)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
};

export default ArchitectureDiagramView;
