import type { PythonRunReport } from '../types/state';

export interface CorrectionItem {
  id: string;
  category: 'structure' | 'logic' | 'edge_case' | 'performance' | 'polish';
  title: string;
  explanation: string;
  yourSnippet?: string;
  suggestedFix?: string;
}

export interface CorrectionReport {
  verdict: 'solid' | 'needs_corrections' | 'incomplete';
  headline: string;
  summary: string;
  passedCount: number;
  totalCount: number;
  corrections: CorrectionItem[];
  strengths: string[];
}

function normalizeCode(code: string): string {
  return code.replace(/\r\n/g, '\n').trim();
}

function getLine(code: string, lineNumber: number): string | undefined {
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  if (lineNumber < 1 || lineNumber > lines.length) return undefined;
  return lines[lineNumber - 1];
}

function extractLineNumber(errorMessage: string | undefined): number | null {
  if (!errorMessage) return null;
  const m = errorMessage.match(/line\s+(\d+)/i);
  if (!m) return null;
  const parsed = Number.parseInt(m[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function looksUnfinishedStub(userCode: string, starterCode: string): boolean {
  const normUser = normalizeCode(userCode);
  const normStarter = normalizeCode(starterCode);
  if (!normUser || normUser === normStarter) return true;
  if (/raise\s+NotImplementedError/.test(normUser)) return true;
  const meaningfulLines = normUser
    .split('\n')
    .map((l) => l.trim())
    .filter(
      (l) =>
        l.length > 0 &&
        !l.startsWith('#') &&
        !l.startsWith('from ') &&
        !l.startsWith('import ') &&
        !l.startsWith('class ') &&
        !l.startsWith('def ') &&
        l !== 'pass' &&
        l !== '...',
    );
  return meaningfulLines.length === 0;
}

function findUnclosedDelimiter(
  line: string,
): { open: '(' | '[' | '{'; close: ')' | ']' | '}' } | null {
  const stack: Array<'(' | '[' | '{'> = [];
  let inQuote: '"' | "'" | null = null;
  let escaped = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuote) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === inQuote) {
        inQuote = null;
      }
      continue;
    }
    if (ch === '#') break;
    if (ch === '"' || ch === "'") {
      inQuote = ch;
      continue;
    }
    if (ch === '(' || ch === '[' || ch === '{') {
      stack.push(ch);
    } else if (ch === ')' && stack[stack.length - 1] === '(') {
      stack.pop();
    } else if (ch === ']' && stack[stack.length - 1] === '[') {
      stack.pop();
    } else if (ch === '}' && stack[stack.length - 1] === '{') {
      stack.pop();
    }
  }

  const lastOpen = stack[stack.length - 1];
  if (!lastOpen) return null;
  const close = lastOpen === '(' ? ')' : lastOpen === '[' ? ']' : '}';
  return { open: lastOpen, close };
}

function explainSyntaxSlip(
  userCode: string,
  errorMessage: string,
  perfectCode: string,
): CorrectionItem {
  const lineNo = extractLineNumber(errorMessage);
  const rawLine = lineNo ? getLine(userCode, lineNo) : undefined;
  const trimmed = rawLine?.trim() ?? '';
  const lowerErr = errorMessage.toLowerCase();
  const isBlockHeader = /^(def|class|if|elif|else|for|while|try|except|finally|with)\b/.test(
    trimmed,
  );
  const unclosedOnLine = rawLine ? findUnclosedDelimiter(rawLine) : null;

  // 1. Unclosed parenthesis / bracket / brace (MUST run before missing-colon check!)
  if (
    unclosedOnLine !== null ||
    lowerErr.includes('was never closed') ||
    lowerErr.includes('unexpected eof') ||
    lowerErr.includes('unmatched')
  ) {
    const openChar =
      unclosedOnLine?.open ??
      (lowerErr.includes("'('")
        ? '('
        : lowerErr.includes("'['")
          ? '['
          : lowerErr.includes("'{'")
            ? '{'
            : '(');
    const closeChar = openChar === '(' ? ')' : openChar === '[' ? ']' : '}';
    const rawTrimmedEnd = rawLine?.trimEnd() ?? '';
    const hadTrailingColon = rawTrimmedEnd.endsWith(':');
    const baseWithoutColon = hadTrailingColon
      ? rawTrimmedEnd.slice(0, -1).trimEnd()
      : rawTrimmedEnd;
    const needsColon = isBlockHeader || hadTrailingColon;
    const alsoMissingColon = isBlockHeader && !hadTrailingColon;

    const title = lineNo
      ? alsoMissingColon
        ? `Close the open '${openChar}' and add ':' on line ${lineNo}`
        : hadTrailingColon
          ? `Close the open '${openChar}' before ':' on line ${lineNo}`
          : `Close the open '${openChar}' on line ${lineNo}`
      : `Close an unclosed '${openChar}' bracket`;

    const explanation = alsoMissingColon
      ? `Every opening '${openChar}' needs a matching '${closeChar}', and Python block headers end with ':'. Close the '${closeChar}' first, then add ':' at the end.`
      : `Every opening '${openChar}' needs a matching '${closeChar}' before Python can read the rest of your function. Tip: use the () / [] / {} quick-keys above the keyboard so pairs stay balanced automatically.`;

    return {
      id: 'fix-unclosed-bracket',
      category: 'structure',
      title,
      explanation,
      yourSnippet: rawLine ? `Line ${lineNo}: ${rawLine}` : undefined,
      suggestedFix: rawLine
        ? `${baseWithoutColon}${closeChar}${needsColon ? ':' : ''}`
        : undefined,
    };
  }

  // 2. Missing colon after block header (only when delimiters on this line are balanced)
  if (
    lowerErr.includes("expected ':'") ||
    (isBlockHeader && !trimmed.endsWith(':'))
  ) {
    return {
      id: 'fix-missing-colon',
      category: 'structure',
      title: lineNo
        ? `Add a colon ':' at the end of line ${lineNo}`
        : "Add a missing colon ':' at the end of your block header",
      explanation:
        'Python requires a colon at the end of every def, class, if, for, or while header before the indented block starts.',
      yourSnippet: rawLine ? `Line ${lineNo}: ${rawLine}` : undefined,
      suggestedFix: rawLine ? `${rawLine.trimEnd()}:` : undefined,
    };
  }

  // 3. Indentation issue
  if (
    lowerErr.includes('indentationerror') ||
    lowerErr.includes('expected an indented block') ||
    lowerErr.includes('unexpected indent') ||
    lowerErr.includes('unindent does not match')
  ) {
    return {
      id: 'fix-indentation',
      category: 'structure',
      title: lineNo
        ? `Align the indentation on line ${lineNo} to 4 spaces`
        : 'Align indentation consistently to 4 spaces',
      explanation:
        'Python uses indentation to group statements inside functions, loops, and branches. Keep every nested block indented by exactly 4 spaces using the Tab / Ded quick-keys.',
      yourSnippet: rawLine ? `Line ${lineNo}: ${rawLine}` : undefined,
      suggestedFix: rawLine ? `    ${rawLine.trimStart()}` : undefined,
    };
  }

  // 4. Assignment '=' instead of equality '==' inside condition
  if (
    lowerErr.includes('cannot assign') ||
    lowerErr.includes("maybe you meant '=='") ||
    (/^(if|elif|while)\b/.test(trimmed) && /[^=!<>]=[^=]/.test(trimmed))
  ) {
    return {
      id: 'fix-equality-operator',
      category: 'structure',
      title: lineNo
        ? `Use '==' instead of '=' for comparison on line ${lineNo}`
        : "Use '==' instead of '=' when comparing values",
      explanation:
        "In Python, '=' assigns a variable while '==' checks equality inside an if/while condition.",
      yourSnippet: rawLine ? `Line ${lineNo}: ${rawLine}` : undefined,
      suggestedFix: rawLine
        ? rawLine.replace(/([^=!<>])=([^=])/, '$1==$2')
        : undefined,
    };
  }

  // 5. General Python structure slip — give calm, helpful correction
  const perfectSignature = perfectCode
    .split('\n')
    .find((l) => /^\s*(class|def)\s+/.test(l))
    ?.trim();
  return {
    id: 'fix-python-structure',
    category: 'structure',
    title: lineNo
      ? `Tidy up the Python phrasing on line ${lineNo}`
      : 'Tidy up a small Python phrasing slip before checking logic',
    explanation:
      'Python paused while reading this line (often a missing colon, quote, comma, or mismatched bracket). Compare the line below with the Perfect Solution to spot the exact fix.',
    yourSnippet: rawLine ? `Line ${lineNo}: ${rawLine}` : undefined,
    suggestedFix: perfectSignature
      ? `Reference shape: ${perfectSignature}`
      : undefined,
  };
}

function explainRuntimeIssue(
  userCode: string,
  errorMessage: string,
): CorrectionItem {
  const lineNo = extractLineNumber(errorMessage);
  const rawLine = lineNo ? getLine(userCode, lineNo) : undefined;

  const nameMatch = errorMessage.match(/NameError:\s*name\s+'([^']+)'\s+is not defined/i);
  if (nameMatch) {
    return {
      id: 'fix-name-error',
      category: 'logic',
      title: `Initialize or import '${nameMatch[1]}' before using it`,
      explanation: `Your code references '${nameMatch[1]}', which wasn't defined in scope yet. Check for a typo in the variable/helper name or add the needed standard-library import at the top.`,
      yourSnippet: rawLine ? `Line ${lineNo}: ${rawLine}` : undefined,
    };
  }

  const attrMatch = errorMessage.match(/AttributeError:\s*(.+)/i);
  if (attrMatch) {
    return {
      id: 'fix-attribute-error',
      category: 'logic',
      title: 'Check the method or attribute name on your object',
      explanation: `${attrMatch[1].trim()}. Make sure you guard against None values before accessing attributes and double-check the exact method names required by the prompt.`,
      yourSnippet: rawLine ? `Line ${lineNo}: ${rawLine}` : undefined,
    };
  }

  const keyMatch = errorMessage.match(/KeyError:\s*(.+)/i);
  if (keyMatch) {
    return {
      id: 'fix-key-error',
      category: 'edge_case',
      title: `Handle missing dictionary key (${keyMatch[1].trim()}) safely`,
      explanation:
        "Use `dict.get(key)` or check `if key not in ...` before indexing so lookups on absent or expired keys return the expected fallback instead of raising.",
      yourSnippet: rawLine ? `Line ${lineNo}: ${rawLine}` : undefined,
    };
  }

  const idxMatch = errorMessage.match(/IndexError:\s*(.+)/i);
  if (idxMatch) {
    return {
      id: 'fix-index-error',
      category: 'edge_case',
      title: 'Guard list/array boundaries before indexing',
      explanation:
        'Check empty inputs and off-by-one loop bounds (`< len(arr)` rather than `<= len(arr)`) before accessing elements by index.',
      yourSnippet: rawLine ? `Line ${lineNo}: ${rawLine}` : undefined,
    };
  }

  const typeMatch = errorMessage.match(/TypeError:\s*(.+)/i);
  if (typeMatch) {
    return {
      id: 'fix-type-error',
      category: 'logic',
      title: 'Match function arguments and return types cleanly',
      explanation: `${typeMatch[1].trim()}. Verify parameter order, default values, and that helper methods return the expected Python type (not None).`,
      yourSnippet: rawLine ? `Line ${lineNo}: ${rawLine}` : undefined,
    };
  }

  return {
    id: 'fix-runtime-general',
    category: 'logic',
    title: lineNo
      ? `Review the step on line ${lineNo}`
      : 'Review an unexpected runtime edge case',
    explanation:
      errorMessage.replace(/^RuntimeError[^:]*:\s*/i, '').trim() ||
      'An edge case raised an exception while running your solution. Compare your control flow against the Perfect Solution below.',
    yourSnippet: rawLine ? `Line ${lineNo}: ${rawLine}` : undefined,
  };
}

function cleanAssertionSummary(rawError: string | undefined): string {
  if (!rawError) return 'Output differed from the expected contract.';
  const cleaned = rawError
    .replace(/^AssertionError:\s*/i, '')
    .replace(/^Exception:\s*/i, '')
    .trim();
  if (!cleaned) return 'The returned value did not match the expected result for this scenario.';
  if (/NotImplementedError/i.test(cleaned)) {
    return 'This method still raises NotImplementedError — implement the body before re-checking.';
  }
  return cleaned;
}

export function buildCorrectionReport(params: {
  problemTitle: string;
  starterCode: string;
  perfectCode: string;
  pitfalls: string[];
  insight: string;
  userCode: string;
  runReport?: PythonRunReport;
  context?: 'main' | 'followup';
}): CorrectionReport {
  const {
    starterCode,
    perfectCode,
    pitfalls,
    insight,
    userCode,
    runReport,
    context = 'main',
  } = params;

  const isFollowUp = context === 'followup';
  const isStub = looksUnfinishedStub(userCode, starterCode);
  const totalCount = runReport?.totalCount ?? 0;
  const passedCount = runReport?.passedCount ?? 0;

  // Case 1: User checked before writing an implementation
  if (isStub && (!runReport || passedCount === 0)) {
    const corrections: CorrectionItem[] = [
      {
        id: 'stub-start',
        category: 'logic',
        title: 'Fill in the core method bodies',
        explanation: `Your scratchpad still contains the starter template. Core approach to implement: ${insight}`,
      },
      ...pitfalls.slice(0, 2).map((pitfall, idx) => ({
        id: `stub-pitfall-${idx}`,
        category: 'edge_case' as const,
        title: `Key detail to handle (#${idx + 1})`,
        explanation: pitfall,
      })),
    ];

    return {
      verdict: 'incomplete',
      headline: 'Here is how to build the solution step by step',
      summary: isFollowUp
        ? 'Study the Perfect Follow-Up Solution below, then tap Edit & Re-Check Follow-Up to try it yourself or move on to the next twist.'
        : 'Walk through the step-by-step data structure drawing and Perfect Solution below, then jump into the follow-up drills to practice writing it from scratch.',
      passedCount: 0,
      totalCount,
      corrections,
      strengths: ['You reviewed the prompt and constraints cleanly before inspecting the solution.'],
    };
  }

  // Case 2: No runReport available (e.g., offline without cached Pyodide yet)
  if (!runReport) {
    return {
      verdict: 'needs_corrections',
      headline: isFollowUp
        ? 'Compare your draft against the Perfect Follow-Up Solution'
        : 'Compare your draft against the Perfect Solution',
      summary: isFollowUp
        ? 'Local Python checks were unavailable on this run. Review the key pitfalls below alongside the Perfect Follow-Up Solution.'
        : 'Local Python checks were unavailable on this run. Review the key pitfalls below alongside the Perfect Solution, then lock it in with follow-up drills.',
      passedCount: 0,
      totalCount: 0,
      corrections: pitfalls.slice(0, 3).map((p, idx) => ({
        id: `offline-check-${idx}`,
        category: 'edge_case',
        title: `Self-check #${idx + 1}`,
        explanation: p,
      })),
      strengths: ['Your draft is safely saved on your device.'],
    };
  }

  // Case 3: Infinite loop / 5-second timeout safeguard
  if (runReport.status === 'timeout') {
    return {
      verdict: 'needs_corrections',
      headline: 'Correction needed: make sure your loop terminates',
      summary: isFollowUp
        ? 'Your code ran past the 5-second limit (usually a loop pointer that never advances or missing base case). Fix the termination step below and re-check.'
        : 'Your code ran past the 5-second limit (usually a loop pointer that never advances or missing base case). Fix the termination step below, then practice the follow-up drills.',
      passedCount: 0,
      totalCount,
      corrections: [
        {
          id: 'fix-loop-termination',
          category: 'performance',
          title: 'Ensure every loop or recursion reaches a base case',
          explanation:
            'Verify that your `while` condition shrinks the remaining work on every iteration (e.g., advancing pointers, popping from the queue, or marking visited nodes before enqueuing).',
        },
        ...(pitfalls[0]
          ? [
              {
                id: 'timeout-pitfall',
                category: 'edge_case' as const,
                title: 'Watch-out invariant',
                explanation: pitfalls[0],
              },
            ]
          : []),
      ],
      strengths: ['Your code draft stayed safely preserved while the timeout guard stopped the loop.'],
    };
  }

  // Case 4: Friendly syntax correction (NEVER show raw "Python Syntax Error" alarm)
  if (runReport.status === 'syntax_error') {
    const syntaxCorrection = explainSyntaxSlip(
      userCode,
      runReport.errorMessage ?? '',
      perfectCode,
    );
    const extraPitfall: CorrectionItem[] = pitfalls[0]
      ? [
          {
            id: 'syntax-next-step',
            category: 'edge_case',
            title: 'Once that line is tidied up, watch this edge case',
            explanation: pitfalls[0],
          },
        ]
      : [];

    return {
      verdict: 'needs_corrections',
      headline: '1 small Python fix needed — here is the exact correction',
      summary: isFollowUp
        ? 'No worries about typing syntax on a phone screen. Here is the exact line to adjust and why, followed by the Perfect Follow-Up Solution.'
        : 'No worries about typing syntax on a phone screen. Here is the exact line to adjust and why, followed by the full Perfect Solution and visual trace.',
      passedCount: 0,
      totalCount,
      corrections: [syntaxCorrection, ...extraPitfall],
      strengths: ['You wrote out your approach in Python before checking — fixing small phrasing slips takes seconds.'],
    };
  }

  // Case 5: Friendly runtime correction
  if (runReport.status === 'runtime_error') {
    const runtimeCorrection = explainRuntimeIssue(
      userCode,
      runReport.errorMessage ?? '',
    );
    return {
      verdict: 'needs_corrections',
      headline: '1 logic adjustment needed — here is what to fix',
      summary: isFollowUp
        ? 'Your Python structure parsed cleanly, and hit a runtime edge case during evaluation. Review the correction below and compare with the Perfect Follow-Up Solution.'
        : 'Your Python structure parsed cleanly, and hit a runtime edge case during evaluation. Review the correction below and compare with the Perfect Solution.',
      passedCount: 0,
      totalCount,
      corrections: [
        runtimeCorrection,
        ...(pitfalls[0]
          ? [
              {
                id: 'runtime-pitfall',
                category: 'edge_case' as const,
                title: 'Related interview pitfall',
                explanation: pitfalls[0],
              },
            ]
          : []),
      ],
      strengths: ['Your Python syntax parsed cleanly with zero structural slips.'],
    };
  }

  // Case 6: Ran all test cases cleanly!
  const failed = runReport.results.filter((r) => !r.passed);
  const passed = runReport.results.filter((r) => r.passed);

  if (failed.length === 0 && totalCount > 0) {
    return {
      verdict: 'solid',
      headline: `All ${passedCount} of ${totalCount} checks passed — solid solution!`,
      summary: isFollowUp
        ? 'Your Python implementation handled every edge case on this follow-up twist. Move on to the next follow-up whenever you are ready.'
        : 'Your Python implementation handled every visible and hidden edge case. Skim the visual trace & complexity notes below, then start the follow-up drills to cement the pattern.',
      passedCount,
      totalCount,
      corrections: pitfalls.slice(0, 2).map((pitfall, idx) => ({
        id: `polish-${idx}`,
        category: 'polish',
        title: `Staff+ polish check #${idx + 1}`,
        explanation: pitfall,
      })),
      strengths: isFollowUp
        ? [`Passed all ${passedCount} behavioral and boundary checks in ${runReport.durationMs} ms.`]
        : [
            `Passed all ${passedCount} behavioral and boundary checks in ${runReport.durationMs} ms.`,
            'Ready to reinforce the pattern across the 3 similar follow-up problems.',
          ],
    };
  }

  const corrections: CorrectionItem[] = failed.map((res, idx) => ({
    id: `failed-case-${idx}`,
    category: res.hidden ? 'edge_case' : 'logic',
    title: res.description || res.name,
    explanation: `${cleanAssertionSummary(res.error)}${res.hint ? ` How to fix: ${res.hint}` : ''}`,
  }));

  const strengths: string[] = [];
  if (passed.length > 0) {
    strengths.push(
      `Passed ${passed.length} of ${totalCount} checks (${passed.map((p) => p.name).slice(0, 2).join(', ')}${passed.length > 2 ? ', …' : ''}).`,
    );
  } else {
    strengths.push('Your Python code compiled and ran cleanly without crashing.');
  }

  return {
    verdict: 'needs_corrections',
    headline: `${failed.length} ${failed.length === 1 ? 'correction' : 'corrections'} to make your solution airtight`,
    summary:
      passed.length > 0
        ? `You already nailed ${passed.length}/${totalCount} scenarios. Here is exactly what to adjust for the remaining ${failed.length} edge ${failed.length === 1 ? 'case' : 'cases'}:`
        : isFollowUp
          ? 'Your code ran cleanly — review the concrete corrections below and compare with the Perfect Follow-Up Solution.'
          : 'Your code ran cleanly — review the concrete corrections below and compare with the Perfect Solution, then cement the pattern with follow-up drills.',
    passedCount,
    totalCount,
    corrections,
    strengths,
  };
}
