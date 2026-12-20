import type { CodingTestCase } from '../types/curriculum';
import type { PythonRunReport } from '../types/state';
import type {
  PythonWorkerInboundMessage,
  PythonWorkerOutboundMessage,
} from './pythonRunner';

const PYODIDE_VERSION = 'v0.27.5';
const PYODIDE_INDEX_URL = `https://cdn.jsdelivr.net/pyodide/${PYODIDE_VERSION}/full/`;
const PYODIDE_MODULE_URL = `${PYODIDE_INDEX_URL}pyodide.mjs`;

interface PyodideGlobalsLike {
  set: (name: string, value: unknown) => void;
  delete: (name: string) => void;
}

interface PyodideLike {
  globals: PyodideGlobalsLike;
  runPython: (code: string) => unknown;
  runPythonAsync: (code: string) => Promise<unknown>;
}

interface PyodideModuleLike {
  loadPyodide: (options: { indexURL: string }) => Promise<PyodideLike>;
}

const PYTHON_HARNESS_SOURCE = `
import builtins
import contextlib
import io
import json
import traceback

_MAX_STDOUT_CHARS = 20000


def _truncate_stdout(text):
    if len(text) <= _MAX_STDOUT_CHARS:
        return text
    return text[:_MAX_STDOUT_CHARS] + "\\n... [stdout truncated]"


def _find_frame_line(exc, filename):
    tb = exc.__traceback__
    last_line = None
    while tb is not None:
        if tb.tb_frame.f_code.co_filename == filename:
            last_line = tb.tb_lineno
        tb = tb.tb_next
    return last_line


def _format_runtime_error(exc, filename="<solution>"):
    lineno = _find_frame_line(exc, filename)
    exc_name = type(exc).__name__
    detail = str(exc).strip()
    location = f" on line {lineno}" if lineno is not None else ""
    if detail:
        return f"{exc_name}{location}: {detail}"
    return f"{exc_name}{location}"


def _emerence_run_tests(code, tests_json):
    tests = json.loads(tests_json)
    stdout_buf = io.StringIO()

    try:
        compiled_solution = compile(code, "<solution>", "exec")
    except SyntaxError as exc:
        lineno = exc.lineno
        col = exc.offset
        msg = exc.msg or "invalid syntax"
        loc = f" on line {lineno}" if lineno is not None else ""
        if lineno is not None and col is not None:
            loc = f" on line {lineno}, col {col}"
        error_message = f"SyntaxError{loc}: {msg}"
        return json.dumps({
            "status": "syntax_error",
            "passedCount": 0,
            "totalCount": len(tests),
            "results": [],
            "stdout": "",
            "errorMessage": error_message,
            "durationMs": 0,
        })

    # Fresh isolated dict namespace per run
    run_ns = {"__builtins__": builtins.__dict__, "__name__": "__main__"}

    try:
        with contextlib.redirect_stdout(stdout_buf):
            exec(compiled_solution, run_ns)
    except BaseException as exc:
        return json.dumps({
            "status": "runtime_error",
            "passedCount": 0,
            "totalCount": len(tests),
            "results": [],
            "stdout": _truncate_stdout(stdout_buf.getvalue()),
            "errorMessage": _format_runtime_error(exc, "<solution>"),
            "durationMs": 0,
        })

    results = []
    passed_count = 0

    for test in tests:
        name = str(test.get("name", "Test"))
        description = str(test.get("description", ""))
        hidden = bool(test.get("hidden", False))
        hint = str(test.get("hint", ""))
        assert_code = str(test.get("assertCode", ""))
        test_filename = f"<test:{name}>"

        # Shallow copy of the fresh run namespace so tests cannot pollute one another
        test_ns = dict(run_ns)
        try:
            compiled_test = compile(assert_code, test_filename, "exec")
            with contextlib.redirect_stdout(stdout_buf):
                exec(compiled_test, test_ns)
            passed_count += 1
            results.append({
                "name": name,
                "description": description,
                "hidden": hidden,
                "passed": True,
                "hint": hint,
            })
        except AssertionError as exc:
            detail = str(exc).strip()
            if not detail:
                if hidden:
                    detail = "Hidden edge-case assertion failed."
                else:
                    lineno = _find_frame_line(exc, test_filename)
                    lines = assert_code.splitlines()
                    if lineno is not None and 1 <= lineno <= len(lines):
                        detail = f"Assertion failed: {lines[lineno - 1].strip()}"
                    else:
                        detail = "Assertion failed."
            results.append({
                "name": name,
                "description": description,
                "hidden": hidden,
                "passed": False,
                "error": detail,
                "hint": hint,
            })
        except BaseException as exc:
            sol_line = _find_frame_line(exc, "<solution>")
            if sol_line is not None:
                err_text = _format_runtime_error(exc, "<solution>")
            else:
                exc_name = type(exc).__name__
                msg = str(exc).strip()
                err_text = f"{exc_name}: {msg}" if msg else exc_name
            results.append({
                "name": name,
                "description": description,
                "hidden": hidden,
                "passed": False,
                "error": err_text,
                "hint": hint,
            })

    return json.dumps({
        "status": "ok",
        "passedCount": passed_count,
        "totalCount": len(tests),
        "results": results,
        "stdout": _truncate_stdout(stdout_buf.getvalue()),
        "durationMs": 0,
    })
`;

const workerScope = self as unknown as DedicatedWorkerGlobalScope;

let pyodideInstance: PyodideLike | null = null;
let pyodideLoadPromise: Promise<PyodideLike> | null = null;

function post(message: PythonWorkerOutboundMessage): void {
  workerScope.postMessage(message);
}

async function ensurePyodide(): Promise<PyodideLike> {
  if (pyodideInstance) {
    return pyodideInstance;
  }
  if (pyodideLoadPromise) {
    return pyodideLoadPromise;
  }

  post({
    type: 'status',
    phase: 'loading',
    message: 'Loading CPython 3.12 WebAssembly runtime...',
  });

  pyodideLoadPromise = (async () => {
    try {
      const mod = (await import(
        /* @vite-ignore */ PYODIDE_MODULE_URL
      )) as PyodideModuleLike;
      const pyodide = await mod.loadPyodide({ indexURL: PYODIDE_INDEX_URL });
      pyodide.runPython(PYTHON_HARNESS_SOURCE);
      pyodideInstance = pyodide;
      post({
        type: 'status',
        phase: 'ready',
        message: 'Python 3.12 ready',
      });
      return pyodide;
    } catch (err) {
      pyodideLoadPromise = null;
      const detail =
        err instanceof Error ? err.message : 'Unable to initialize Pyodide runtime.';
      post({
        type: 'status',
        phase: 'error',
        message: `Python runtime failed to load: ${detail}`,
      });
      throw err;
    }
  })();

  return pyodideLoadPromise;
}

async function executeRun(
  runId: string,
  code: string,
  tests: CodingTestCase[],
): Promise<void> {
  const startMs = performance.now();
  let pyodide: PyodideLike;

  try {
    pyodide = await ensurePyodide();
  } catch (err) {
    const detail =
      err instanceof Error ? err.message : 'Python 3.12 runtime is unavailable.';
    const report: PythonRunReport = {
      status: 'runtime_error',
      passedCount: 0,
      totalCount: tests.length,
      results: [],
      stdout: '',
      errorMessage: `Python runtime failed to load: ${detail}`,
      durationMs: Math.max(0, Math.round(performance.now() - startMs)),
    };
    post({ type: 'result', runId, report });
    return;
  }

  const execStartMs = performance.now();
  try {
    pyodide.globals.set('__emerence_code__', code);
    pyodide.globals.set('__emerence_tests_json__', JSON.stringify(tests));
    const rawJson = String(
      pyodide.runPython(
        '_emerence_run_tests(__emerence_code__, __emerence_tests_json__)',
      ),
    );
    const parsed = JSON.parse(rawJson) as PythonRunReport;
    parsed.durationMs = Math.max(0, Math.round(performance.now() - execStartMs));
    post({ type: 'result', runId, report: parsed });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    const report: PythonRunReport = {
      status: 'runtime_error',
      passedCount: 0,
      totalCount: tests.length,
      results: [],
      stdout: '',
      errorMessage: `Python execution error: ${detail}`,
      durationMs: Math.max(0, Math.round(performance.now() - execStartMs)),
    };
    post({ type: 'result', runId, report });
  } finally {
    try {
      pyodide.globals.delete('__emerence_code__');
      pyodide.globals.delete('__emerence_tests_json__');
    } catch {
      // Ignore cleanup errors if globals were not set
    }
  }
}

workerScope.addEventListener(
  'message',
  (event: MessageEvent<PythonWorkerInboundMessage>) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'init') {
      void ensurePyodide().catch(() => {
        // Error status has already been posted to the main thread
      });
      return;
    }

    if (msg.type === 'run') {
      void executeRun(msg.runId, msg.code, msg.tests);
    }
  },
);
