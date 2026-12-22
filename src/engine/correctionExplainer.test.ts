import { describe, expect, it } from 'vitest';
import { buildCorrectionReport } from './correctionExplainer';
import type { PythonRunReport } from '../types/state';

const STARTER = 'class Store:\n    def get(self, key: str):\n        pass\n';
const PERFECT =
  'class Store:\n    def __init__(self) -> None:\n        self.data = {}\n    def get(self, key: str):\n        return self.data.get(key)\n';

describe('buildCorrectionReport', () => {
  it('explains a missing colon in plain English without raw syntax error framing', () => {
    const userCode = 'class Store:\n    def get(self, key)\n        return None\n';
    const runReport: PythonRunReport = {
      status: 'syntax_error',
      passedCount: 0,
      totalCount: 4,
      results: [],
      stdout: '',
      errorMessage: "SyntaxError on line 2, col 23: expected ':'",
      durationMs: 12,
    };

    const report = buildCorrectionReport({
      problemTitle: 'In-Memory Store',
      starterCode: STARTER,
      perfectCode: PERFECT,
      pitfalls: ['Handle missing keys safely with dict.get.'],
      insight: 'Use a hash map for O(1) lookup.',
      userCode,
      runReport,
    });

    expect(report.verdict).toBe('needs_corrections');
    expect(report.headline).not.toMatch(/SyntaxError|Python Syntax Error/i);
    expect(report.corrections[0].title).toContain('colon');
    expect(report.corrections[0].suggestedFix).toContain('def get(self, key):');
  });

  it('explains an unclosed parenthesis before trailing colon with valid Python fix', () => {
    const userCode = 'def solve(items:\n    return len(items)\n';
    const runReport: PythonRunReport = {
      status: 'syntax_error',
      passedCount: 0,
      totalCount: 3,
      results: [],
      stdout: '',
      errorMessage: "SyntaxError on line 1, col 10: '(' was never closed",
      durationMs: 9,
    };

    const report = buildCorrectionReport({
      problemTitle: 'Solver',
      starterCode: 'def solve(items):\n    pass\n',
      perfectCode: 'def solve(items):\n    return len(items)\n',
      pitfalls: [],
      insight: 'Count items cleanly.',
      userCode,
      runReport,
    });

    expect(report.corrections[0].title).toContain("Close the open '('");
    expect(report.corrections[0].suggestedFix).toBe('def solve(items):');
  });

  it('fixes def broken(x (both unclosed paren and missing colon) into valid def broken(x):', () => {
    const userCode = 'def broken(x\n    return x\n';
    const runReport: PythonRunReport = {
      status: 'syntax_error',
      passedCount: 0,
      totalCount: 3,
      results: [],
      stdout: '',
      errorMessage: "SyntaxError on line 1, col 11: '(' was never closed",
      durationMs: 7,
    };

    const report = buildCorrectionReport({
      problemTitle: 'Store',
      starterCode: STARTER,
      perfectCode: PERFECT,
      pitfalls: [],
      insight: 'Keep keys in a dict.',
      userCode,
      runReport,
      context: 'followup',
    });

    expect(report.corrections[0].title).toContain("Close the open '('");
    expect(report.corrections[0].suggestedFix).toBe('def broken(x):');
    expect(report.summary).not.toMatch(/visual trace|follow-up drills/i);
  });

  it('uses accurate follow-up copy for starter stubs without mentioning data structure drawings', () => {
    const report = buildCorrectionReport({
      problemTitle: 'CAS Store',
      starterCode: STARTER,
      perfectCode: PERFECT,
      pitfalls: ['Validate expected version atomically.'],
      insight: 'Store (value, version) tuples.',
      userCode: STARTER,
      context: 'followup',
    });

    expect(report.verdict).toBe('incomplete');
    expect(report.summary).not.toMatch(/data structure drawing|jump into the follow-up drills/i);
    expect(report.summary).toContain('Perfect Follow-Up Solution');
  });

  it('turns failed edge-case tests into clear correction items with CTCI hints', () => {
    const runReport: PythonRunReport = {
      status: 'ok',
      passedCount: 2,
      totalCount: 3,
      results: [
        { name: 'basic', description: 'Basic put/get', hidden: false, passed: true, hint: '' },
        { name: 'update', description: 'Overwrite key', hidden: false, passed: true, hint: '' },
        {
          name: 'ttl_edge',
          description: 'Exact TTL boundary expiration',
          hidden: true,
          passed: false,
          error: 'AssertionError: expected None at exact expiry',
          hint: 'Expire keys when now >= expires_at, not strictly >.',
        },
      ],
      stdout: '',
      durationMs: 28,
    };

    const report = buildCorrectionReport({
      problemTitle: 'TTL Store',
      starterCode: STARTER,
      perfectCode: PERFECT,
      pitfalls: ['Watch exact boundary timestamps.'],
      insight: 'Store (value, expires_at).',
      userCode: 'class Store:\n    def get(self, key):\n        return 1\n',
      runReport,
    });

    expect(report.verdict).toBe('needs_corrections');
    expect(report.headline).toContain('1 correction');
    expect(report.corrections).toHaveLength(1);
    expect(report.corrections[0].title).toBe('Exact TTL boundary expiration');
    expect(report.corrections[0].explanation).toContain('now >= expires_at');
  });

  it('gives calm loop-termination correction on 5-second timeout', () => {
    const runReport: PythonRunReport = {
      status: 'timeout',
      passedCount: 0,
      totalCount: 4,
      results: [],
      stdout: '',
      errorMessage: 'Execution timed out after 5 seconds',
      durationMs: 5005,
    };

    const report = buildCorrectionReport({
      problemTitle: 'Crawler',
      starterCode: STARTER,
      perfectCode: PERFECT,
      pitfalls: ['Mark URLs visited before enqueueing.'],
      insight: 'BFS with visited set.',
      userCode: 'while True:\n    pass\n',
      runReport,
    });

    expect(report.verdict).toBe('needs_corrections');
    expect(report.headline).toContain('loop terminates');
    expect(report.corrections[0].category).toBe('performance');
  });

  it('celebrates cleanly when all checks pass', () => {
    const runReport: PythonRunReport = {
      status: 'ok',
      passedCount: 5,
      totalCount: 5,
      results: Array.from({ length: 5 }, (_, i) => ({
        name: `case_${i + 1}`,
        description: `Case ${i + 1}`,
        hidden: i >= 3,
        passed: true,
        hint: '',
      })),
      stdout: '',
      durationMs: 34,
    };

    const report = buildCorrectionReport({
      problemTitle: 'LRU Cache',
      starterCode: STARTER,
      perfectCode: PERFECT,
      pitfalls: ['Delete old node before inserting updated value.'],
      insight: 'Hash map + doubly-linked list.',
      userCode: PERFECT,
      runReport,
    });

    expect(report.verdict).toBe('solid');
    expect(report.headline).toContain('All 5 of 5 checks passed');
    expect(report.strengths[0]).toContain('Passed all 5');
  });
});
