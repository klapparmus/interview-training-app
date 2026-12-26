import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ArchDiagram, ArchDiagramEdge, ArchDiagramNode } from '../types/curriculum';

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

/**
 * Wraps text at word boundaries without ever truncating with an ellipsis.
 */
function wrapTextLines(text: string, maxChars: number): string[] {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (`${current} ${word}`.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function rectsOverlap(a: RectBox, b: RectBox, pad = 2): boolean {
  return !(
    a.x + a.w + pad <= b.x ||
    b.x + b.w + pad <= a.x ||
    a.y + a.h + pad <= b.y ||
    b.y + b.h + pad <= a.y
  );
}

interface PositionedNode {
  node: ArchDiagramNode;
  tierIndex: number;
  rowIndex: number;
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  titleLines: string[];
  subLines: string[];
}

interface RoutedEdge {
  edge: ArchDiagramEdge;
  stepNumber: number;
  fromLabel: string;
  toLabel: string;
  pathD: string;
  badgeX: number;
  badgeY: number;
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
  const markerPrefix = useMemo(
    () => `arch-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`,
    [rawId],
  );
  const highlightSet = useMemo(
    () => new Set(highlightNodeIds ?? []),
    [highlightNodeIds],
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isNarrow, setIsNarrow] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 600 : false,
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateMode = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setIsNarrow(w < 500);
      } else if (typeof window !== 'undefined') {
        setIsNarrow(window.innerWidth < 600);
      }
    };

    updateMode();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateMode);
      ro.observe(el);
      return () => ro.disconnect();
    }

    window.addEventListener('resize', updateMode);
    return () => window.removeEventListener('resize', updateMode);
  }, []);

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

  // =========================================================================
  // RESPONSIVE LAYOUT:
  // - Mobile / Narrow (<500px): 320px viewBox, 1 spacious wrapped box per row,
  //   dedicated right-hand arrow channel so arrows & badges NEVER collide with
  //   boxes and text renders crisp (~11-12.5px real CSS size on 360px phones).
  // - Desktop (>=500px): Wide horizontal swimlanes with wrapped boxes and
  //   collision-checked numbered flow badges.
  // =========================================================================
  const positionedNodes: PositionedNode[] = [];
  const bandRects: Array<{ tier: TierKey; x: number; y: number; w: number; h: number }> = [];
  let svgWidth: number;
  let svgHeight: number;

  if (isNarrow) {
    svgWidth = 320;
    const boxX = 16;
    const boxW = 228;
    const bandX = 8;
    const bandW = 244;
    const tierHeaderH = 26;
    const intraTierGapY = 26;
    const tierGapY = 28;
    const padTop = 12;
    const padBottom = 14;

    let cursorY = padTop;
    let globalRow = 0;

    activeTiers.forEach((tier, tierIdx) => {
      const tierNodes = nodes.filter((n) => n.tier === tier);
      const bandTop = cursorY;
      let innerY = bandTop + tierHeaderH;

      tierNodes.forEach((node, idx) => {
        const titleLines = wrapTextLines(node.label, 21);
        const subLines = node.sub ? wrapTextLines(node.sub, 26) : [];
        const titleBlockH = titleLines.length * 17;
        const subBlockH = subLines.length > 0 ? 5 + subLines.length * 15 : 0;
        const boxH = Math.max(56, 20 + titleBlockH + subBlockH);

        positionedNodes.push({
          node,
          tierIndex: tierIdx,
          rowIndex: globalRow,
          x: boxX,
          y: innerY,
          w: boxW,
          h: boxH,
          cx: boxX + boxW / 2,
          cy: innerY + boxH / 2,
          titleLines,
          subLines,
        });

        innerY += boxH;
        globalRow += 1;
        if (idx < tierNodes.length - 1) {
          innerY += intraTierGapY;
        }
      });

      const bandH = innerY - bandTop + 12;
      bandRects.push({ tier, x: bandX, y: bandTop, w: bandW, h: bandH });
      cursorY = bandTop + bandH + tierGapY;
    });

    svgHeight = Math.max(120, cursorY - tierGapY + padBottom);
  } else {
    const pillW = 210;
    const pillGapX = 36;
    const tierGapY = 44;
    const padX = 24;
    const padY = 18;
    const tierHeaderH = 28;

    const maxTierCount = Math.max(
      1,
      ...activeTiers.map((tier) => nodes.filter((n) => n.tier === tier).length),
    );
    const contentW = maxTierCount * pillW + (maxTierCount - 1) * pillGapX;
    svgWidth = Math.max(580, padX * 2 + contentW + 56);

    let cursorY = padY;
    activeTiers.forEach((tier, tierIdx) => {
      const tierNodes = nodes.filter((n) => n.tier === tier);
      const wrappedSpecs = tierNodes.map((node) => {
        const titleLines = wrapTextLines(node.label, 22);
        const subLines = node.sub ? wrapTextLines(node.sub, 27) : [];
        const titleBlockH = titleLines.length * 16;
        const subBlockH = subLines.length > 0 ? 5 + subLines.length * 14 : 0;
        const h = Math.max(56, 18 + titleBlockH + subBlockH);
        return { node, titleLines, subLines, h };
      });
      const rowMaxH = Math.max(...wrappedSpecs.map((s) => s.h));
      const bandTop = cursorY;
      const bandH = tierHeaderH + rowMaxH + 14;
      bandRects.push({
        tier,
        x: 14,
        y: bandTop,
        w: svgWidth - 28,
        h: bandH,
      });

      const rowW = tierNodes.length * pillW + (tierNodes.length - 1) * pillGapX;
      const startX = (svgWidth - rowW) / 2;

      wrappedSpecs.forEach((spec, idx) => {
        const x = startX + idx * (pillW + pillGapX);
        const y = bandTop + tierHeaderH + (rowMaxH - spec.h) / 2;
        positionedNodes.push({
          node: spec.node,
          tierIndex: tierIdx,
          rowIndex: tierIdx,
          x,
          y,
          w: pillW,
          h: spec.h,
          cx: x + pillW / 2,
          cy: y + spec.h / 2,
          titleLines: spec.titleLines,
          subLines: spec.subLines,
        });
      });

      cursorY = bandTop + bandH + tierGapY;
    });

    svgHeight = Math.max(140, cursorY - tierGapY + padY);
  }

  const posById = new Map(positionedNodes.map((p) => [p.node.id, p]));
  const nodeObstacles: RectBox[] = positionedNodes.map((p) => ({
    x: p.x,
    y: p.y,
    w: p.w,
    h: p.h,
  }));
  const placedBadges: RectBox[] = [];
  const badgeR = isNarrow ? 9.5 : 10;

  const placeSafeBadge = (
    preferredX: number,
    preferredY: number,
    fallbackCandidates: Array<[number, number]>,
  ): { x: number; y: number } => {
    const candidates: Array<[number, number]> = [
      [preferredX, preferredY],
      ...fallbackCandidates,
    ];
    for (const [cx, cy] of candidates) {
      const clampedX = Math.max(badgeR + 3, Math.min(svgWidth - badgeR - 3, cx));
      const clampedY = Math.max(badgeR + 3, Math.min(svgHeight - badgeR - 3, cy));
      const box: RectBox = {
        x: clampedX - badgeR,
        y: clampedY - badgeR,
        w: badgeR * 2,
        h: badgeR * 2,
      };
      const hitsNode = nodeObstacles.some((obs) => rectsOverlap(box, obs, 2));
      const hitsBadge = placedBadges.some((b) => rectsOverlap(box, b, 2));
      if (!hitsNode && !hitsBadge) {
        placedBadges.push(box);
        return { x: clampedX, y: clampedY };
      }
    }
    // Last-resort scan in the open right gutter so no badge EVER intersects a node
    const gutterX = svgWidth - badgeR - 4;
    for (let y = badgeR + 6; y < svgHeight - badgeR - 4; y += badgeR * 2 + 4) {
      const box: RectBox = {
        x: gutterX - badgeR,
        y: y - badgeR,
        w: badgeR * 2,
        h: badgeR * 2,
      };
      const hitsNode = nodeObstacles.some((obs) => rectsOverlap(box, obs, 1));
      const hitsBadge = placedBadges.some((b) => rectsOverlap(box, b, 1));
      if (!hitsNode && !hitsBadge) {
        placedBadges.push(box);
        return { x: gutterX, y };
      }
    }
    const fallback = { x: gutterX, y: Math.max(badgeR + 4, Math.min(svgHeight - badgeR - 4, preferredY)) };
    placedBadges.push({ x: fallback.x - badgeR, y: fallback.y - badgeR, w: badgeR * 2, h: badgeR * 2 });
    return fallback;
  };

  // Route every edge cleanly & assign sequential step numbers
  const routedEdges: RoutedEdge[] = [];
  let gutterChannelIdx = 0;

  edges.forEach((edge) => {
    const from = posById.get(edge.from);
    const to = posById.get(edge.to);
    if (!from || !to) return;

    const stepNumber = routedEdges.length + 1;
    let pathD: string;
    let badgePos: { x: number; y: number };

    if (isNarrow) {
      const isDirectNextRow = to.rowIndex === from.rowIndex + 1;
      if (isDirectNextRow) {
        // Straight clean vertical arrow in open gap between consecutive boxes
        const x = from.cx;
        const y1 = from.y + from.h + 1;
        const y2 = to.y - 4;
        const midY = (y1 + y2) / 2;
        pathD = `M ${x} ${y1} L ${x} ${y2}`;
        badgePos = placeSafeBadge(x, midY, [
          [x - 28, midY],
          [x + 28, midY],
          [from.x + from.w + 22, midY],
        ]);
      } else {
        // Dedicated right-hand gutter channel — NEVER crosses over any box!
        const laneX = 266 + (gutterChannelIdx % 4) * 12;
        gutterChannelIdx += 1;
        const goingDown = to.cy >= from.cy;
        const portShift = ((gutterChannelIdx % 3) - 1) * 8;
        const startX = from.x + from.w + 1;
        const startY = Math.max(from.y + 12, Math.min(from.y + from.h - 12, from.cy + portShift));
        const endX = to.x + to.w + 5;
        const endY = Math.max(to.y + 12, Math.min(to.y + to.h - 12, to.cy - portShift));
        const r = 8;
        const dySign = goingDown ? 1 : -1;

        pathD = [
          `M ${startX} ${startY}`,
          `L ${laneX - r} ${startY}`,
          `Q ${laneX} ${startY} ${laneX} ${startY + dySign * r}`,
          `L ${laneX} ${endY - dySign * r}`,
          `Q ${laneX} ${endY} ${laneX - r} ${endY}`,
          `L ${endX} ${endY}`,
        ].join(' ');

        const midY = (startY + endY) / 2;
        badgePos = placeSafeBadge(laneX, midY, [
          [laneX, midY - 22],
          [laneX, midY + 22],
          [laneX, startY + dySign * 22],
          [laneX, endY - dySign * 22],
          [294, midY],
          [306, midY],
        ]);
      }
    } else {
      // Desktop multi-column routing
      if (from.tierIndex === to.tierIndex) {
        const leftToRight = from.cx <= to.cx;
        const x1 = leftToRight ? from.x + from.w + 1 : from.x - 1;
        const x2 = leftToRight ? to.x - 5 : to.x + to.w + 5;
        const y = from.cy;
        const span = Math.abs(to.cx - from.cx);
        if (span > from.w + 50) {
          const arcY = Math.min(from.y, to.y) - 22;
          pathD = `M ${x1} ${y - 6} Q ${(x1 + x2) / 2} ${arcY}, ${x2} ${y - 6}`;
          badgePos = placeSafeBadge((x1 + x2) / 2, arcY + 4, [
            [(x1 + x2) / 2 - 24, arcY + 4],
            [(x1 + x2) / 2 + 24, arcY + 4],
          ]);
        } else {
          pathD = `M ${x1} ${y} L ${x2} ${y}`;
          const midX = (x1 + x2) / 2;
          badgePos = placeSafeBadge(midX, y, [
            [midX, y - 18],
            [midX, y + 18],
          ]);
        }
      } else {
        const goingDown = from.tierIndex < to.tierIndex;
        const tierSpan = Math.abs(to.tierIndex - from.tierIndex);
        if (tierSpan > 1) {
          // Cross-tier jump routes around the outer right margin so it NEVER passes under middle boxes
          const laneX = svgWidth - 20 - (gutterChannelIdx % 3) * 14;
          gutterChannelIdx += 1;
          const startX = from.x + from.w + 1;
          const startY = from.cy;
          const endX = to.x + to.w + 5;
          const endY = to.cy;
          const r = 10;
          const dySign = goingDown ? 1 : -1;
          pathD = [
            `M ${startX} ${startY}`,
            `L ${laneX - r} ${startY}`,
            `Q ${laneX} ${startY} ${laneX} ${startY + dySign * r}`,
            `L ${laneX} ${endY - dySign * r}`,
            `Q ${laneX} ${endY} ${laneX - r} ${endY}`,
            `L ${endX} ${endY}`,
          ].join(' ');
          const midY = (startY + endY) / 2;
          badgePos = placeSafeBadge(laneX, midY, [
            [laneX, midY - 24],
            [laneX, midY + 24],
          ]);
        } else {
          const x1 = from.cx;
          const y1 = goingDown ? from.y + from.h + 1 : from.y - 1;
          const x2 = to.cx;
          const y2 = goingDown ? to.y - 5 : to.y + to.h + 5;
          const midY = (y1 + y2) / 2;
          pathD = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
          const midX = (x1 + x2) / 2;
          badgePos = placeSafeBadge(midX, midY, [
            [midX - 26, midY],
            [midX + 26, midY],
            [x1, midY],
            [x2, midY],
          ]);
        }
      }
    }

    routedEdges.push({
      edge,
      stepNumber,
      fromLabel: from.node.label,
      toLabel: to.node.label,
      pathD,
      badgeX: badgePos.x,
      badgeY: badgePos.y,
    });
  });

  const labeledFlows = routedEdges.filter((r) => Boolean(r.edge.label));

  return (
    <section
      ref={containerRef}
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
        borderRadius: compact ? 12 : 14,
        padding: isNarrow ? '10px 6px' : compact ? '12px 10px' : '14px 12px',
        fontFamily: FONT_SANS,
      }}
    >
      {(title || caption) && (
        <div style={{ marginBottom: compact ? 8 : 10, padding: '0 4px' }}>
          {title && (
            <div
              style={{
                fontSize: compact ? 13 : 14,
                fontWeight: 700,
                color: '#1A1917',
                lineHeight: 1.35,
              }}
            >
              {title}
            </div>
          )}
          {caption && (
            <div
              style={{
                fontSize: 12.5,
                color: '#6B665E',
                marginTop: 2,
                lineHeight: 1.45,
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
          backgroundColor: '#FFFFFF',
          border: '1px solid #EAE5DC',
          borderRadius: compact ? 10 : 12,
          padding: isNarrow ? '6px 2px' : '10px 8px',
          boxSizing: 'border-box',
        }}
      >
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          role="img"
          aria-label={title || 'Layered system architecture diagram'}
          style={{
            width: '100%',
            maxWidth: isNarrow ? 420 : Math.max(svgWidth, 720),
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
          {bandRects.map(({ tier, x, y, w, h }) => {
            const theme = TIER_THEMES[tier];
            return (
              <g key={`tier-${tier}`} data-tier={tier}>
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  rx={12}
                  fill={theme.bandFill}
                  stroke={theme.bandStroke}
                  strokeWidth={1.2}
                />
                <text
                  x={x + 12}
                  y={y + 17}
                  fill={theme.accent}
                  fontSize={11}
                  fontWeight={700}
                  letterSpacing="0.06em"
                  fontFamily={FONT_SANS}
                >
                  {theme.label}
                </text>
              </g>
            );
          })}

          {/* Directional flow lines */}
          {routedEdges.map((item, idx) => (
            <g key={`arch-edge-${item.edge.from}-${item.edge.to}-${idx}`}>
              <path
                d={item.pathD}
                fill="none"
                stroke="#6D675E"
                strokeWidth={1.6}
                markerEnd={`url(#${markerPrefix}-arrow)`}
              />
            </g>
          ))}

          {/* Component boxes (full wrapped text — zero ellipsis truncation) */}
          {positionedNodes.map(({ node, x, y, w, h, cx, titleLines, subLines }) => {
            const theme = TIER_THEMES[node.tier];
            const isHighlighted = highlightSet.has(node.id);
            const titleLineH = 17;
            const subLineH = 15;
            const totalTextH =
              titleLines.length * titleLineH +
              (subLines.length > 0 ? 4 + subLines.length * subLineH : 0);
            const startTextY = y + (h - totalTextH) / 2 + 13;

            return (
              <g
                key={node.id}
                data-arch-node={node.id}
                data-highlighted={isHighlighted ? 'true' : undefined}
              >
                <title>
                  {`${node.label}${node.sub ? ` — ${node.sub}` : ''} (${node.tier})`}
                </title>
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  rx={12}
                  fill={isHighlighted ? '#FDF1EC' : theme.pillFill}
                  stroke={isHighlighted ? '#C85A32' : theme.pillStroke}
                  strokeWidth={isHighlighted ? 2.2 : 1.7}
                />
                {isHighlighted && (
                  <g>
                    <rect
                      x={x + w - 40}
                      y={y - 9}
                      width={36}
                      height={17}
                      rx={8.5}
                      fill="#C85A32"
                    />
                    <text
                      x={x + w - 22}
                      y={y + 3}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize={10}
                      fontWeight={700}
                      fontFamily={FONT_SANS}
                    >
                      NEW
                    </text>
                  </g>
                )}
                <text
                  x={cx}
                  y={startTextY}
                  textAnchor="middle"
                  fill="#1A1917"
                  fontSize={13.2}
                  fontWeight={700}
                  fontFamily={FONT_SANS}
                >
                  {titleLines.map((line, lIdx) => (
                    <tspan key={lIdx} x={cx} dy={lIdx === 0 ? 0 : titleLineH}>
                      {line}
                    </tspan>
                  ))}
                </text>
                {subLines.length > 0 && (
                  <text
                    x={cx}
                    y={startTextY + (titleLines.length - 1) * titleLineH + 17}
                    textAnchor="middle"
                    fill="#5E5A53"
                    fontSize={11.4}
                    fontWeight={500}
                    fontFamily={FONT_SANS}
                  >
                    {subLines.map((line, sIdx) => (
                      <tspan key={sIdx} x={cx} dy={sIdx === 0 ? 0 : subLineH}>
                        {line}
                      </tspan>
                    ))}
                  </text>
                )}
              </g>
            );
          })}

          {/* Numbered flow step badges strictly outside every component box */}
          {routedEdges.map((item) => (
            <g
              key={`arch-badge-${item.stepNumber}`}
              data-arch-edge-badge={item.stepNumber}
            >
              <circle
                cx={item.badgeX}
                cy={item.badgeY}
                r={badgeR}
                fill="#FFFFFF"
                stroke="#C85A32"
                strokeWidth={1.5}
              />
              <text
                x={item.badgeX}
                y={item.badgeY + 3.8}
                textAnchor="middle"
                fill="#C85A32"
                fontSize={10.5}
                fontWeight={700}
                fontFamily={FONT_SANS}
              >
                {item.stepNumber}
              </text>
            </g>
          ))}
        </svg>
      </div>

      {/* Crisp plain-English flow legend — readable on any mobile screen, zero overlap */}
      {labeledFlows.length > 0 && (
        <div
          data-testid="arch-flow-legend"
          style={{
            marginTop: 10,
            padding: '10px 12px',
            borderRadius: 10,
            backgroundColor: '#FFFFFF',
            border: '1px solid #EAE5DC',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <div
            style={{
              fontSize: 11,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
              color: '#757068',
            }}
          >
            How the Pieces Connect
          </div>
          <ol
            style={{
              margin: 0,
              padding: 0,
              listStyle: 'none',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            {routedEdges.map((item) => (
              <li
                key={`legend-${item.stepNumber}`}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  fontSize: 12.5,
                  lineHeight: 1.45,
                  color: '#1A1917',
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    flexShrink: 0,
                    width: 20,
                    height: 20,
                    borderRadius: 999,
                    backgroundColor: '#FDF1EC',
                    border: '1px solid rgba(200, 90, 50, 0.35)',
                    color: '#C85A32',
                    fontSize: 11,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginTop: 1,
                  }}
                >
                  {item.stepNumber}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <strong>{item.fromLabel}</strong>
                  {' → '}
                  <strong>{item.toLabel}</strong>
                  {item.edge.label && (
                    <>
                      {': '}
                      <span style={{ color: '#4C4842' }}>{item.edge.label}</span>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
};

export default ArchitectureDiagramView;
