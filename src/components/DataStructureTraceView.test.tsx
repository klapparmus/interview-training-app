import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ArchDiagram, TracePrimitive, TraceStep } from '../types/curriculum';
import { DataStructureTraceView } from './DataStructureTraceView';
import { ArchitectureDiagramView } from './ArchitectureDiagramView';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const PRIMITIVE_FIXTURES: Record<TracePrimitive, { step: TraceStep; expectedText: string }> = {
  hash_map: {
    step: {
      title: 'Insert key with TTL',
      caption: 'Stores token count and expiry metadata in O(1).',
      activeIds: ['k1'],
      entries: [
        { id: 'k1', key: 'user:42', value: 'tokens=8', meta: 'TTL 12s' },
        { id: 'k2', key: 'user:99', value: 'tokens=2', meta: 'v3' },
      ],
    },
    expectedText: 'TTL 12s',
  },
  linked_list_map: {
    step: {
      title: 'Evict LRU tail',
      caption: 'Hash map points directly into DLL nodes; tail is evicted in O(1).',
      activeIds: ['n1'],
      evictedIds: ['n2'],
      entries: [
        { id: 'e1', key: 'A', value: 'n1' },
        { id: 'e2', key: 'B', value: 'n2' },
      ],
      nodes: [
        { id: 'n1', label: 'A:10', sub: 'recent', tag: 'HEAD' },
        { id: 'n2', label: 'B:20', sub: 'stale', tag: 'EVICT' },
      ],
    },
    expectedText: 'EVICT',
  },
  stack_queue: {
    step: {
      title: 'Monotonic deque window',
      caption: 'Maintains decreasing candidates from front to back.',
      activeIds: ['s1'],
      items: [
        { id: 's1', label: '9', sub: 'idx=1', pointer: 'FRONT' },
        { id: 's2', label: '5', sub: 'idx=3', pointer: 'BACK' },
      ],
    },
    expectedText: 'FRONT',
  },
  tree_trie: {
    step: {
      title: 'Insert prefix "cat"',
      caption: 'Walks root -> c -> a -> t and marks terminal node.',
      activeIds: ['t2'],
      successIds: ['t3'],
      nodes: [
        { id: 't0', label: 'ROOT', row: 0, col: 1 },
        { id: 't1', label: 'c', row: 1, col: 0 },
        { id: 't2', label: 'ca', row: 2, col: 0 },
        { id: 't3', label: 'cat', tag: 'END', row: 3, col: 0 },
      ],
      edges: [
        { from: 't0', to: 't1', label: 'c' },
        { from: 't1', to: 't2', label: 'a' },
        { from: 't2', to: 't3', label: 't' },
      ],
    },
    expectedText: 'ROOT',
  },
  heap_array: {
    step: {
      title: 'Binary search midpoint',
      caption: 'Compares middle element against target and halves search window.',
      activeIds: ['i1'],
      items: [
        { id: 'i0', label: '2', pointer: 'lo' },
        { id: 'i1', label: '7', pointer: 'mid' },
        { id: 'i2', label: '15', pointer: 'hi' },
      ],
    },
    expectedText: 'mid',
  },
  graph_dag: {
    step: {
      title: 'Topological sort frontier',
      caption: 'Processes zero-indegree job A before unlocking job B.',
      activeIds: ['g1'],
      successIds: ['g0'],
      nodes: [
        { id: 'g0', label: 'Ingest', sub: 'indeg=0', tag: 'DONE', row: 0, col: 0 },
        { id: 'g1', label: 'Score', sub: 'indeg=1', tag: 'ACTIVE', row: 0, col: 1 },
      ],
      edges: [{ from: 'g0', to: 'g1', label: 'depends' }],
    },
    expectedText: 'depends',
  },
  matrix_dp: {
    step: {
      title: 'Compute dp[1][2]',
      caption: 'Minimum edit distance transitions from diagonal and neighbors.',
      matrix: {
        rowLabels: ['""', 'a'],
        colLabels: ['""', 'a', 'b'],
        cells: [
          [0, 1, 2],
          [1, 0, 1],
        ],
        activeCell: [1, 2],
      },
    },
    expectedText: 'Compute dp[1][2]',
  },
  bit_array: {
    step: {
      title: 'Bloom filter probe',
      caption: 'Checks hashed bit positions 1 and 4.',
      activeIds: ['1', '4'],
      bits: [
        { index: 0, value: 0 },
        { index: 1, value: 1, label: 'h1' },
        { index: 2, value: 0 },
        { index: 3, value: 0 },
        { index: 4, value: 1, label: 'h2' },
      ],
    },
    expectedText: 'h1',
  },
};

describe('DataStructureTraceView', () => {
  it.each(Object.keys(PRIMITIVE_FIXTURES) as TracePrimitive[])(
    'renders %s primitive cleanly with SVG visualization',
    (primitive) => {
      const fixture = PRIMITIVE_FIXTURES[primitive];
      const { container } = render(
        <DataStructureTraceView
          primitive={primitive}
          title={`Trace: ${primitive}`}
          steps={[fixture.step]}
        />,
      );

      expect(screen.getByTestId('data-structure-trace')).toHaveAttribute(
        'data-primitive',
        primitive,
      );
      expect(
        container.querySelector(`svg[data-primitive="${primitive}"]`),
      ).toBeInTheDocument();
      expect(screen.getAllByText(fixture.expectedText).length).toBeGreaterThan(0);
      expect(screen.getByTestId('trace-step-caption')).toHaveTextContent(
        fixture.step.caption,
      );
    },
  );

  it('supports Prev / Next stepping, updates counter, and fires onStepChange', () => {
    const steps: TraceStep[] = [
      {
        title: 'Step One',
        caption: 'First step caption',
        highlightLine: 4,
        entries: [{ id: 'a', key: 'a', value: '1' }],
      },
      {
        title: 'Step Two',
        caption: 'Second step caption',
        highlightLine: 9,
        entries: [{ id: 'a', key: 'a', value: '2' }],
      },
      {
        title: 'Step Three',
        caption: 'Third step caption',
        highlightLine: 14,
        entries: [{ id: 'a', key: 'a', value: '3' }],
      },
    ];
    const onStepChange = vi.fn();

    render(
      <DataStructureTraceView
        primitive="hash_map"
        steps={steps}
        onStepChange={onStepChange}
      />,
    );

    const prevBtn = screen.getByRole('button', { name: 'Previous step' });
    const nextBtn = screen.getByRole('button', { name: 'Next step' });

    expect(screen.getByTestId('trace-step-counter')).toHaveTextContent('Step 1 of 3');
    expect(prevBtn).toBeDisabled();
    expect(nextBtn).toBeEnabled();
    expect(onStepChange).toHaveBeenLastCalledWith(0, steps[0]);

    // Step forward
    fireEvent.click(nextBtn);
    expect(screen.getByTestId('trace-step-counter')).toHaveTextContent('Step 2 of 3');
    expect(screen.getByTestId('trace-step-title')).toHaveTextContent('Step Two');
    expect(onStepChange).toHaveBeenLastCalledWith(1, steps[1]);
    expect(prevBtn).toBeEnabled();

    // Step to last
    fireEvent.click(nextBtn);
    expect(screen.getByTestId('trace-step-counter')).toHaveTextContent('Step 3 of 3');
    expect(nextBtn).toBeDisabled();
    expect(onStepChange).toHaveBeenLastCalledWith(2, steps[2]);

    // Step backward
    fireEvent.click(prevBtn);
    expect(screen.getByTestId('trace-step-counter')).toHaveTextContent('Step 2 of 3');
    expect(onStepChange).toHaveBeenLastCalledWith(1, steps[1]);
  });

  it('auto-advances when Play is clicked and stops on Pause or at the final step', () => {
    vi.useFakeTimers();

    const steps: TraceStep[] = [
      { title: 'Init', caption: 'Start', items: [{ id: '1', label: '1' }] },
      { title: 'Push', caption: 'Middle', items: [{ id: '1', label: '1' }, { id: '2', label: '2' }] },
      { title: 'Done', caption: 'End', items: [{ id: '2', label: '2' }] },
    ];

    render(
      <DataStructureTraceView
        primitive="stack_queue"
        steps={steps}
        autoPlayIntervalMs={1000}
      />,
    );

    const playBtn = screen.getByRole('button', { name: 'Play trace' });
    fireEvent.click(playBtn);

    expect(screen.getByRole('button', { name: 'Pause trace' })).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByTestId('trace-step-counter')).toHaveTextContent('Step 2 of 3');

    // Pause mid-way
    fireEvent.click(screen.getByRole('button', { name: 'Pause trace' }));
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByTestId('trace-step-counter')).toHaveTextContent('Step 2 of 3');

    // Resume and let it finish
    fireEvent.click(screen.getByRole('button', { name: 'Play trace' }));
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByTestId('trace-step-counter')).toHaveTextContent('Step 3 of 3');
    expect(screen.getByRole('button', { name: 'Play trace' })).toBeInTheDocument();
  });

  it('renders a graceful empty fallback when steps is empty', () => {
    render(
      <DataStructureTraceView
        primitive="hash_map"
        title="Empty Trace"
        steps={[]}
      />,
    );

    expect(screen.getByTestId('trace-empty')).toBeInTheDocument();
    expect(
      screen.getByText(/No trace steps available/i),
    ).toBeInTheDocument();
  });

  it('renders ArchitectureDiagramView across all 4 tiers with labeled arrows', () => {
    const diagram: ArchDiagram = {
      nodes: [
        { id: 'gw', label: 'API Gateway', sub: 'TLS + Auth', tier: 'edge' },
        { id: 'eval', label: 'Eval Router', sub: 'Python FastAPI', tier: 'core' },
        { id: 'bus', label: 'Kafka Queue', sub: 'Async scoring', tier: 'async' },
        { id: 'db', label: 'Postgres', sub: 'Verdicts', tier: 'store' },
      ],
      edges: [
        { from: 'gw', to: 'eval', label: 'gRPC' },
        { from: 'eval', to: 'bus', label: 'enqueue' },
        { from: 'bus', to: 'db', label: 'persist' },
      ],
    };

    const { container } = render(
      <ArchitectureDiagramView
        diagram={diagram}
        title="Safeguards Evaluation Pipeline"
      />,
    );

    expect(screen.getByTestId('architecture-diagram')).toBeInTheDocument();
    expect(screen.getByTestId('arch-flow-legend')).toBeInTheDocument();
    expect(screen.getAllByText('API Gateway').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Eval Router').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Kafka Queue').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Postgres').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('gRPC')).toBeInTheDocument();
    expect(container.querySelector('[data-tier="edge"]')).toBeInTheDocument();
    expect(container.querySelector('[data-tier="core"]')).toBeInTheDocument();
    expect(container.querySelector('[data-tier="async"]')).toBeInTheDocument();
    expect(container.querySelector('[data-tier="store"]')).toBeInTheDocument();
    // Zero ellipsis truncation inside SVG text nodes
    const svgTexts = Array.from(container.querySelectorAll('svg text')).map(
      (el) => el.textContent ?? '',
    );
    expect(svgTexts.some((t) => t.includes('…'))).toBe(false);
  });
});
