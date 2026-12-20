import type { CodingTestCase } from '../types/curriculum';
import type { PythonRunReport } from '../types/state';

export type PythonEnginePhase = 'idle' | 'loading' | 'ready' | 'error';

export interface PythonEngineStatus {
  phase: PythonEnginePhase;
  message: string;
}

export type PythonWorkerInboundMessage =
  | { type: 'init' }
  | {
      type: 'run';
      runId: string;
      code: string;
      tests: CodingTestCase[];
    };

export type PythonWorkerOutboundMessage =
  | {
      type: 'status';
      phase: Exclude<PythonEnginePhase, 'idle'>;
      message: string;
    }
  | {
      type: 'result';
      runId: string;
      report: PythonRunReport;
    };

export interface WorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<PythonWorkerOutboundMessage>) => void,
  ): void;
  addEventListener(
    type: 'error',
    listener: (event: ErrorEvent | Event) => void,
  ): void;
  removeEventListener?(
    type: 'message',
    listener: (event: MessageEvent<PythonWorkerOutboundMessage>) => void,
  ): void;
  removeEventListener?(
    type: 'error',
    listener: (event: ErrorEvent | Event) => void,
  ): void;
}

export type WorkerFactory = () => WorkerLike;

export interface PythonRunnerOptions {
  workerFactory?: WorkerFactory;
  initTimeoutMs?: number;
}

const TIMEOUT_ERROR_MESSAGE =
  'Execution timed out after 5 seconds (possible infinite loop). Your code draft is safely preserved.';

const DEFAULT_INIT_TIMEOUT_MS = 60_000;

interface ActiveRun {
  runId: string;
  totalCount: number;
  startMs: number;
  timerId: ReturnType<typeof setTimeout> | null;
  resolve: (report: PythonRunReport) => void;
}

function defaultWorkerFactory(): WorkerLike {
  return new Worker(new URL('./pythonWorker.ts', import.meta.url), {
    type: 'module',
  }) as unknown as WorkerLike;
}

export class PythonRunner {
  private readonly workerFactory: WorkerFactory;
  private readonly initTimeoutMs: number;
  private worker: WorkerLike | null = null;
  private status: PythonEngineStatus = {
    phase: 'idle',
    message: 'Python 3.12 runtime idle',
  };
  private readonly statusListeners = new Set<(status: PythonEngineStatus) => void>();
  private readyResolvers: Array<(ready: boolean) => void> = [];
  private activeRun: ActiveRun | null = null;
  private runQueue: Promise<void> = Promise.resolve();
  private runCounter = 0;
  private disposed = false;

  private workerMessageListener:
    | ((event: MessageEvent<PythonWorkerOutboundMessage>) => void)
    | null = null;
  private workerErrorListener: ((event: ErrorEvent | Event) => void) | null = null;

  constructor(optionsOrFactory?: PythonRunnerOptions | WorkerFactory) {
    if (typeof optionsOrFactory === 'function') {
      this.workerFactory = optionsOrFactory;
      this.initTimeoutMs = DEFAULT_INIT_TIMEOUT_MS;
    } else {
      this.workerFactory = optionsOrFactory?.workerFactory ?? defaultWorkerFactory;
      this.initTimeoutMs =
        optionsOrFactory?.initTimeoutMs ?? DEFAULT_INIT_TIMEOUT_MS;
    }
  }

  getStatus(): PythonEngineStatus {
    return this.status;
  }

  subscribeStatus(cb: (status: PythonEngineStatus) => void): () => void {
    this.statusListeners.add(cb);
    cb(this.status);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  warmup(): Promise<void> {
    if (this.disposed) {
      return Promise.resolve();
    }
    this.ensureWorker();
    if (this.status.phase === 'ready' || this.status.phase === 'error') {
      return Promise.resolve();
    }
    return this.waitForReady().then(() => undefined);
  }

  runTests(
    code: string,
    tests: CodingTestCase[],
    timeoutMs = 5000,
  ): Promise<PythonRunReport> {
    if (this.disposed) {
      return Promise.resolve({
        status: 'runtime_error',
        passedCount: 0,
        totalCount: tests.length,
        results: [],
        stdout: '',
        errorMessage: 'Python runner has been disposed.',
        durationMs: 0,
      });
    }

    const execute = (): Promise<PythonRunReport> =>
      this.executeSingleRun(code, tests, timeoutMs);

    const next = this.runQueue.then(execute, execute);
    this.runQueue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  dispose(): void {
    this.disposed = true;
    this.clearActiveRunWithError('Python runner disposed.');
    this.flushReadyResolvers(false);
    this.teardownWorker();
    this.setStatus({
      phase: 'idle',
      message: 'Python 3.12 runtime stopped',
    });
    this.statusListeners.clear();
  }

  private setStatus(next: PythonEngineStatus): void {
    if (
      this.status.phase === next.phase &&
      this.status.message === next.message
    ) {
      return;
    }
    this.status = next;
    for (const listener of this.statusListeners) {
      listener(this.status);
    }
  }

  private ensureWorker(): WorkerLike {
    if (this.worker && this.status.phase !== 'error') {
      return this.worker;
    }
    this.teardownWorker();
    return this.spawnWorker();
  }

  private spawnWorker(): WorkerLike {
    const worker = this.workerFactory();
    this.worker = worker;

    const onMessage = (event: MessageEvent<PythonWorkerOutboundMessage>): void => {
      if (this.worker !== worker) return;
      this.handleWorkerMessage(event.data);
    };

    const onError = (event: ErrorEvent | Event): void => {
      if (this.worker !== worker) return;
      const detail =
        'message' in event && typeof event.message === 'string' && event.message
          ? event.message
          : 'Unexpected Python worker error.';
      this.handleWorkerError(detail);
    };

    this.workerMessageListener = onMessage;
    this.workerErrorListener = onError;
    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);

    this.setStatus({
      phase: 'loading',
      message: 'Loading CPython 3.12 WebAssembly runtime...',
    });
    const initMsg: PythonWorkerInboundMessage = { type: 'init' };
    worker.postMessage(initMsg);
    return worker;
  }

  private teardownWorker(): void {
    if (!this.worker) return;
    const oldWorker = this.worker;
    const oldMsgListener = this.workerMessageListener;
    const oldErrListener = this.workerErrorListener;
    this.worker = null;
    this.workerMessageListener = null;
    this.workerErrorListener = null;
    try {
      if (oldMsgListener) {
        oldWorker.removeEventListener?.('message', oldMsgListener);
      }
      if (oldErrListener) {
        oldWorker.removeEventListener?.('error', oldErrListener);
      }
    } catch {
      // Ignore cleanup errors on mocked workers
    }
    try {
      oldWorker.terminate();
    } catch {
      // Ignore terminate errors
    }
  }

  private flushReadyResolvers(ready: boolean): void {
    if (this.readyResolvers.length === 0) return;
    const resolvers = this.readyResolvers;
    this.readyResolvers = [];
    for (const resolve of resolvers) {
      resolve(ready);
    }
  }

  private waitForReady(): Promise<boolean> {
    if (this.status.phase === 'ready') {
      return Promise.resolve(true);
    }
    if (this.status.phase === 'error' || this.disposed) {
      return Promise.resolve(false);
    }

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const onReady = (ready: boolean): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(ready);
      };

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.readyResolvers = this.readyResolvers.filter((r) => r !== onReady);
        this.setStatus({
          phase: 'error',
          message: 'Timed out while loading the Python 3.12 runtime.',
        });
        resolve(false);
      }, this.initTimeoutMs);

      this.readyResolvers.push(onReady);
    });
  }

  private async executeSingleRun(
    code: string,
    tests: CodingTestCase[],
    timeoutMs: number,
  ): Promise<PythonRunReport> {
    if (this.disposed) {
      return {
        status: 'runtime_error',
        passedCount: 0,
        totalCount: tests.length,
        results: [],
        stdout: '',
        errorMessage: 'Python runner has been disposed.',
        durationMs: 0,
      };
    }

    this.ensureWorker();

    if (this.status.phase !== 'ready') {
      const ready = await this.waitForReady();
      if (!ready || !this.worker || this.disposed) {
        return {
          status: 'runtime_error',
          passedCount: 0,
          totalCount: tests.length,
          results: [],
          stdout: '',
          errorMessage:
            this.status.message || 'Python 3.12 runtime failed to initialize.',
          durationMs: 0,
        };
      }
    }

    const activeWorker = this.worker;
    if (!activeWorker) {
      return {
        status: 'runtime_error',
        passedCount: 0,
        totalCount: tests.length,
        results: [],
        stdout: '',
        errorMessage: 'Python worker is unavailable.',
        durationMs: 0,
      };
    }

    this.runCounter += 1;
    const runId = `run-${this.runCounter}`;
    const startMs = Date.now();

    return new Promise<PythonRunReport>((resolve) => {
      const timerId = setTimeout(() => {
        if (!this.activeRun || this.activeRun.runId !== runId) return;
        const durationMs = Math.max(0, Date.now() - startMs);
        const pending = this.activeRun;
        this.activeRun = null;

        // Kill runaway worker (e.g. while True:) and immediately spawn a clean replacement
        this.flushReadyResolvers(false);
        this.teardownWorker();
        if (!this.disposed) {
          this.spawnWorker();
        }

        pending.resolve({
          status: 'timeout',
          errorMessage: TIMEOUT_ERROR_MESSAGE,
          passedCount: 0,
          totalCount: pending.totalCount,
          results: [],
          stdout: '',
          durationMs,
        });
      }, timeoutMs);

      this.activeRun = {
        runId,
        totalCount: tests.length,
        startMs,
        timerId,
        resolve,
      };

      const runMsg: PythonWorkerInboundMessage = {
        type: 'run',
        runId,
        code,
        tests,
      };
      activeWorker.postMessage(runMsg);
    });
  }

  private handleWorkerMessage(msg: PythonWorkerOutboundMessage): void {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'status') {
      this.setStatus({
        phase: msg.phase,
        message: msg.message,
      });
      if (msg.phase === 'ready') {
        this.flushReadyResolvers(true);
      } else if (msg.phase === 'error') {
        this.flushReadyResolvers(false);
        this.clearActiveRunWithError(msg.message);
      }
      return;
    }

    if (msg.type === 'result') {
      if (!this.activeRun || this.activeRun.runId !== msg.runId) {
        return;
      }
      const pending = this.activeRun;
      this.activeRun = null;
      if (pending.timerId !== null) {
        clearTimeout(pending.timerId);
      }
      pending.resolve(msg.report);
    }
  }

  private handleWorkerError(detail: string): void {
    this.setStatus({
      phase: 'error',
      message: detail,
    });
    this.flushReadyResolvers(false);
    this.clearActiveRunWithError(detail);
  }

  private clearActiveRunWithError(errorMessage: string): void {
    if (!this.activeRun) return;
    const pending = this.activeRun;
    this.activeRun = null;
    if (pending.timerId !== null) {
      clearTimeout(pending.timerId);
    }
    pending.resolve({
      status: 'runtime_error',
      passedCount: 0,
      totalCount: pending.totalCount,
      results: [],
      stdout: '',
      errorMessage,
      durationMs: Math.max(0, Date.now() - pending.startMs),
    });
  }
}

let singletonRunner: PythonRunner | null = null;

export function getPythonRunner(): PythonRunner {
  if (!singletonRunner) {
    singletonRunner = new PythonRunner();
  }
  return singletonRunner;
}
