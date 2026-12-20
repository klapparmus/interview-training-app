import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CodingTestCase } from '../types/curriculum';
import type { PythonRunReport } from '../types/state';
import {
  PythonRunner,
  type PythonEngineStatus,
  type PythonWorkerInboundMessage,
  type PythonWorkerOutboundMessage,
  type WorkerLike,
} from './pythonRunner';

class MockPythonWorker implements WorkerLike {
  public readonly postedMessages: PythonWorkerInboundMessage[] = [];
  public terminated = false;

  private readonly messageListeners = new Set<
    (event: MessageEvent<PythonWorkerOutboundMessage>) => void
  >();
  private readonly errorListeners = new Set<
    (event: ErrorEvent | Event) => void
  >();
  private readonly behavior: (
    msg: PythonWorkerInboundMessage,
    worker: MockPythonWorker,
  ) => void;

  constructor(
    behavior: (
      msg: PythonWorkerInboundMessage,
      worker: MockPythonWorker,
    ) => void,
  ) {
    this.behavior = behavior;
  }

  postMessage(message: unknown): void {
    const typed = message as PythonWorkerInboundMessage;
    this.postedMessages.push(typed);
    this.behavior(typed, this);
  }

  terminate(): void {
    this.terminated = true;
  }

  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<PythonWorkerOutboundMessage>) => void,
  ): void;
  addEventListener(
    type: 'error',
    listener: (event: ErrorEvent | Event) => void,
  ): void;
  addEventListener(
    type: 'message' | 'error',
    listener:
      | ((event: MessageEvent<PythonWorkerOutboundMessage>) => void)
      | ((event: ErrorEvent | Event) => void),
  ): void {
    if (type === 'message') {
      this.messageListeners.add(
        listener as (event: MessageEvent<PythonWorkerOutboundMessage>) => void,
      );
    } else {
      this.errorListeners.add(listener as (event: ErrorEvent | Event) => void);
    }
  }

  removeEventListener(
    type: 'message',
    listener: (event: MessageEvent<PythonWorkerOutboundMessage>) => void,
  ): void;
  removeEventListener(
    type: 'error',
    listener: (event: ErrorEvent | Event) => void,
  ): void;
  removeEventListener(
    type: 'message' | 'error',
    listener:
      | ((event: MessageEvent<PythonWorkerOutboundMessage>) => void)
      | ((event: ErrorEvent | Event) => void),
  ): void {
    if (type === 'message') {
      this.messageListeners.delete(
        listener as (event: MessageEvent<PythonWorkerOutboundMessage>) => void,
      );
    } else {
      this.errorListeners.delete(listener as (event: ErrorEvent | Event) => void);
    }
  }

  emitMessage(data: PythonWorkerOutboundMessage): void {
    const event = { data } as MessageEvent<PythonWorkerOutboundMessage>;
    for (const listener of this.messageListeners) {
      listener(event);
    }
  }

  emitError(message: string): void {
    const event = { message } as ErrorEvent;
    for (const listener of this.errorListeners) {
      listener(event);
    }
  }
}

const SAMPLE_TESTS: CodingTestCase[] = [
  {
    name: 'Basic addition',
    description: 'Returns sum of two ints',
    assertCode: 'assert add(2, 3) == 5',
    hint: 'Return a + b',
  },
  {
    name: 'Negative values',
    description: 'Handles negative inputs',
    hidden: true,
    assertCode: 'assert add(-4, 1) == -3',
    hint: 'Avoid abs()',
  },
];

describe('PythonRunner', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('tracks lifecycle status transitions and runs passing & failing tests', async () => {
    const statuses: PythonEngineStatus[] = [];

    const runner = new PythonRunner({
      workerFactory: () =>
        new MockPythonWorker((msg, worker) => {
          if (msg.type === 'init') {
            queueMicrotask(() => {
              worker.emitMessage({
                type: 'status',
                phase: 'ready',
                message: 'Python 3.12 ready',
              });
            });
            return;
          }

          if (msg.type === 'run') {
            const report: PythonRunReport = msg.code.includes('return a + b')
              ? {
                  status: 'ok',
                  passedCount: 2,
                  totalCount: msg.tests.length,
                  results: msg.tests.map((t) => ({
                    name: t.name,
                    description: t.description,
                    hidden: Boolean(t.hidden),
                    passed: true,
                    hint: t.hint,
                  })),
                  stdout: 'debug: ok\n',
                  durationMs: 12,
                }
              : {
                  status: 'ok',
                  passedCount: 1,
                  totalCount: msg.tests.length,
                  results: [
                    {
                      name: msg.tests[0].name,
                      description: msg.tests[0].description,
                      hidden: false,
                      passed: true,
                      hint: msg.tests[0].hint,
                    },
                    {
                      name: msg.tests[1].name,
                      description: msg.tests[1].description,
                      hidden: true,
                      passed: false,
                      error: 'Hidden edge-case assertion failed.',
                      hint: msg.tests[1].hint,
                    },
                  ],
                  stdout: '',
                  durationMs: 9,
                };

            queueMicrotask(() => {
              worker.emitMessage({ type: 'result', runId: msg.runId, report });
            });
          }
        }),
    });

    const unsubscribe = runner.subscribeStatus((status) => {
      statuses.push(status);
    });

    expect(statuses[0].phase).toBe('idle');

    await runner.warmup();
    expect(statuses.map((s) => s.phase)).toEqual(['idle', 'loading', 'ready']);

    const passReport = await runner.runTests(
      'def add(a, b):\n    print("debug: ok")\n    return a + b\n',
      SAMPLE_TESTS,
    );
    expect(passReport.status).toBe('ok');
    expect(passReport.passedCount).toBe(2);
    expect(passReport.totalCount).toBe(2);
    expect(passReport.stdout).toBe('debug: ok\n');

    const partialFailReport = await runner.runTests(
      'def add(a, b):\n    return abs(a) + abs(b)\n',
      SAMPLE_TESTS,
    );
    expect(partialFailReport.status).toBe('ok');
    expect(partialFailReport.passedCount).toBe(1);
    expect(partialFailReport.results[1].passed).toBe(false);
    expect(partialFailReport.results[1].hidden).toBe(true);
    expect(partialFailReport.results[1].hint).toBe('Avoid abs()');

    unsubscribe();
    runner.dispose();
  });

  it('surfaces syntax errors with exact line number and message', async () => {
    const runner = new PythonRunner(() =>
      new MockPythonWorker((msg, worker) => {
        if (msg.type === 'init') {
          worker.emitMessage({
            type: 'status',
            phase: 'ready',
            message: 'Python 3.12 ready',
          });
          return;
        }
        if (msg.type === 'run') {
          worker.emitMessage({
            type: 'result',
            runId: msg.runId,
            report: {
              status: 'syntax_error',
              passedCount: 0,
              totalCount: msg.tests.length,
              results: [],
              stdout: '',
              errorMessage: "SyntaxError on line 1, col 14: expected ':'",
              durationMs: 2,
            },
          });
        }
      }),
    );

    const report = await runner.runTests('def add(a, b)\n    return a + b', SAMPLE_TESTS);
    expect(report.status).toBe('syntax_error');
    expect(report.passedCount).toBe(0);
    expect(report.totalCount).toBe(2);
    expect(report.errorMessage).toContain('line 1');
    expect(report.errorMessage).toContain("expected ':'");

    runner.dispose();
  });

  it('terminates hung worker after 5s watchdog timeout and respawns a clean worker for the next run', async () => {
    vi.useFakeTimers();

    const spawnedWorkers: MockPythonWorker[] = [];

    const runner = new PythonRunner({
      workerFactory: () => {
        const worker = new MockPythonWorker((msg, w) => {
          if (msg.type === 'init') {
            w.emitMessage({
              type: 'status',
              phase: 'ready',
              message: 'Python 3.12 ready',
            });
            return;
          }
          if (msg.type === 'run') {
            if (msg.code.includes('while True')) {
              // Simulate infinite loop: never reply!
              return;
            }
            w.emitMessage({
              type: 'result',
              runId: msg.runId,
              report: {
                status: 'ok',
                passedCount: msg.tests.length,
                totalCount: msg.tests.length,
                results: msg.tests.map((t) => ({
                  name: t.name,
                  description: t.description,
                  hidden: Boolean(t.hidden),
                  passed: true,
                  hint: t.hint,
                })),
                stdout: 'recovered\n',
                durationMs: 4,
              },
            });
          }
        });
        spawnedWorkers.push(worker);
        return worker;
      },
    });

    const hungRunPromise = runner.runTests(
      'while True:\n    pass\n',
      SAMPLE_TESTS,
      5000,
    );

    // Advance right past the 5-second watchdog
    await vi.advanceTimersByTimeAsync(5000);
    const timeoutReport = await hungRunPromise;

    expect(timeoutReport.status).toBe('timeout');
    expect(timeoutReport.errorMessage).toBe(
      'Execution timed out after 5 seconds (possible infinite loop). Your code draft is safely preserved.',
    );
    expect(timeoutReport.passedCount).toBe(0);
    expect(timeoutReport.totalCount).toBe(SAMPLE_TESTS.length);
    expect(timeoutReport.results).toEqual([]);
    expect(timeoutReport.stdout).toBe('');

    // First worker must be killed and a second fresh worker immediately spawned
    expect(spawnedWorkers.length).toBe(2);
    expect(spawnedWorkers[0].terminated).toBe(true);
    expect(spawnedWorkers[1].terminated).toBe(false);

    // Next run succeeds cleanly on the newly respawned worker
    const nextReport = await runner.runTests(
      'def add(a, b):\n    return a + b\n',
      SAMPLE_TESTS,
    );
    expect(nextReport.status).toBe('ok');
    expect(nextReport.passedCount).toBe(2);
    expect(nextReport.stdout).toBe('recovered\n');

    runner.dispose();
    expect(spawnedWorkers[1].terminated).toBe(true);
  });
});
