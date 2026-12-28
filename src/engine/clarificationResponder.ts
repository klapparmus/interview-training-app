import type { CodingProblem, SystemDesignProblem } from '../types/curriculum';
import type { AppSettings } from '../types/state';
import { callGeminiText } from './geminiClient';

export interface ClarificationAnswerResult {
  answer: string;
  source: 'curated' | 'gemini';
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'what', 'when', 'where',
  'how', 'can', 'could', 'should', 'would', 'will', 'are', 'was', 'were', 'have',
  'has', 'had', 'does', 'did', 'into', 'about', 'there', 'their', 'they', 'them',
  'your', 'you', 'our', 'need', 'needs', 'want', 'just', 'only', 'also', 'more',
  'less', 'very', 'some', 'any', 'all', 'each', 'every', 'here', 'problem',
  'question', 'clarify', 'please', 'tell', 'know', 'assume', 'assuming',
]);

function extractWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);
}

function extractStarterSignatures(starterCode: string): string[] {
  return starterCode
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^(class |def )/.test(line))
    .slice(0, 6);
}

function scoreOverlap(questionWords: Set<string>, candidate: string): number {
  if (questionWords.size === 0) return 0;
  const candWords = extractWords(candidate);
  let hits = 0;
  for (const w of candWords) {
    if (questionWords.has(w)) {
      hits += 2;
    } else if (
      w.length >= 4 &&
      Array.from(questionWords).some(
        (qw) => qw.length >= 4 && (w.startsWith(qw.slice(0, 4)) || qw.startsWith(w.slice(0, 4))),
      )
    ) {
      hits += 1;
    }
  }
  return hits;
}

export function buildCodingQuickQuestions(problem: CodingProblem): string[] {
  const isClassBased = /^\s*class\s+/m.test(problem.starterCode);
  return [
    'What edge cases or empty inputs should I handle?',
    'What input size and speed limits should I target?',
    isClassBased
      ? 'What should methods return on missing or invalid inputs?'
      : 'What exact input types and return format are expected?',
  ];
}

export function buildDesignQuickQuestions(_problem: SystemDesignProblem): string[] {
  return [
    'What should happen if a core check or database slows down?',
    'Do we need multi-region support or one region first?',
    'What needs to be stored long-term vs. kept briefly in memory?',
  ];
}

const CODING_SPOILER_RE =
  /\b(solution|model answer|perfect (answer|solution)|optimal (approach|algorithm|solution|way)|best (approach|algorithm|data structure)|write (the )?(python )?(code|solution|function|class)|give me (the )?(answer|solution|code)|show (me )?(the )?(answer|solution|code|approach)|solve (this|it)|how (do i|should i|to) (solve|implement|code|build)|what (algorithm|data structure|approach)|which (algorithm|data structure|approach)|pseudocode|implement (this|it) for me)\b/i;

const DESIGN_SPOILER_RE =
  /\b(distractors?|traps?|reference (architecture|diagram|design|answer|solution)|model (answer|architecture|design)|perfect (answer|architecture|design)|whiteboard (blocks?|boxes?|components?|options?|pieces?|answers?)|wrong (blocks?|boxes?|options?|components?|choices?|picks?)|right (blocks?|boxes?|options?|components?|choices?|picks?)|which (blocks?|boxes?|components?|options?|pieces?) (are|should|to|do i)|what (blocks?|boxes?|components?|options?|pieces?) should i|should i (pick|choose|skip|avoid|remove|leave out|include)|tell me (the )?(design|architecture|diagram|answer|solution)|give me (the )?(answer|solution|architecture|diagram)|show (me )?(the )?(answer|solution|architecture|diagram)|what is the (answer|solution|architecture|diagram|design)|how (do i|should i|to) design (this|it))\b/i;

function normalizeForLeakCheck(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function mentionsReferenceNode(
  text: string,
  problem: SystemDesignProblem,
): boolean {
  const normText = normalizeForLeakCheck(text);
  if (!normText) return false;
  const refNodes = problem.perfectAnswer.architecture.nodes ?? [];
  return refNodes.some((node) => {
    const normLabel = normalizeForLeakCheck(node.label);
    return normLabel.length >= 5 && normText.includes(normLabel);
  });
}

export function answerCodingClarificationOffline(
  problem: CodingProblem,
  rawQuestion: string,
): string {
  const question = rawQuestion.trim();
  if (!question) {
    return 'Ask about edge cases, input limits, tie-breaking, or expected return values.';
  }

  // Strict spoiler guard — never reveal algorithm, data structure trick, or code solution
  if (CODING_SPOILER_RE.test(question)) {
    return 'I can clarify inputs, constraints, and edge cases, while keeping the algorithm choice up to you. If you want a nudge while coding, open the Hints panel.';
  }

  const lower = question.toLowerCase();
  const qWords = new Set(extractWords(question));
  const constraints = problem.constraints ?? [];
  const promptSentences = splitSentences(problem.prompt);
  const publicTests = (problem.tests ?? [])
    .filter((t) => !t.hidden)
    .map((t) => t.description)
    .filter(Boolean);
  const signatures = extractStarterSignatures(problem.starterCode);

  // 1. Concurrency / threading
  if (/\b(thread|concurren|lock|parallel|async|race|mutex|multi-thread)\b/i.test(lower)) {
    const mentioned = [...constraints, ...promptSentences].find((s) =>
      /\b(thread|concurren|lock|parallel|async|atomic)\b/i.test(s),
    );
    if (mentioned) {
      return `Good question — here is what applies: ${mentioned}`;
    }
    return 'Good question — assume single-threaded, in-memory execution for this round unless the prompt explicitly asks for locking. Focus on clean correctness and meeting the stated limits.';
  }

  // 2. Scale / complexity / limits / memory
  if (
    /\b(complexit|big o|o\(|time|space|memory|scale|large|max|limit|constraint|performance|fast|slow|size|how many|how big|bound)\b/i.test(
      lower,
    )
  ) {
    if (constraints.length > 0) {
      return `Design for these constraints: ${constraints.join(' • ')}. Aim for an approach that stays fast at the upper end of those bounds.`;
    }
  }

  // 3. Signature / input / output format
  if (
    /\b(signature|return|output|input|format|type|method|class|function|parameter|argument|example)\b/i.test(
      lower,
    )
  ) {
    const matchedFacts = [...promptSentences, ...constraints, ...publicTests]
      .map((text) => ({ text, score: scoreOverlap(qWords, text) }))
      .filter((item) => item.score >= 2)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2)
      .map((item) => item.text);

    const parts: string[] = [];
    if (signatures.length > 0) {
      parts.push(`Stick to the starter signature: \`${signatures.slice(0, 3).join('; ')}\`.`);
    }
    if (matchedFacts.length > 0) {
      parts.push(matchedFacts.join(' '));
    } else if (publicTests.length > 0) {
      parts.push(`Public cases check: ${publicTests.slice(0, 2).join('; ')}.`);
    }
    if (parts.length > 0) {
      return parts.join(' ');
    }
  }

  // 4. Edge cases / empty / missing / invalid / duplicates / ties / ordering
  if (
    /\b(empty|none|null|missing|invalid|edge|duplicate|tie|order|sort|negative|zero|same|already|exist|not found|boundary|corner)\b/i.test(
      lower,
    )
  ) {
    const matched = [...constraints, ...promptSentences, ...publicTests]
      .map((text) => ({ text, score: scoreOverlap(qWords, text) }))
      .filter((item) => item.score >= 2)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2)
      .map((item) => item.text);

    if (matched.length > 0) {
      return `${matched.join(' ')} For any edge case not restricted there, handle empty or missing inputs cleanly without raising unexpected errors.`;
    }
    const baseConstraints =
      constraints.length > 0
        ? `Keep these bounds in mind: ${constraints.slice(0, 2).join(' • ')}. `
        : '';
    return `${baseConstraints}Handle empty inputs, missing keys, and boundary values cleanly without crashing — follow the return types shown in the Python examples.`;
  }

  // 5. General semantic match across prompt + constraints + public test descriptions
  const ranked = [
    ...constraints.map((text) => ({ text, score: scoreOverlap(qWords, text) + 1 })),
    ...promptSentences.map((text) => ({ text, score: scoreOverlap(qWords, text) })),
    ...publicTests.map((text) => ({ text, score: scoreOverlap(qWords, text) })),
  ]
    .filter((item) => item.score >= 2)
    .sort((a, b) => b.score - a.score);

  const uniqueTop: string[] = [];
  for (const item of ranked) {
    if (!uniqueTop.includes(item.text)) {
      uniqueTop.push(item.text);
    }
    if (uniqueTop.length >= 2) break;
  }

  if (uniqueTop.length > 0) {
    return uniqueTop.join(' ');
  }

  // 6. Helpful open-ended interviewer ruling
  if (constraints.length > 0) {
    return `Good clarifying question. Stay within these stated rules: ${constraints.slice(0, 2).join(' • ')}. If something is not restricted there, pick the cleanest assumption, state it briefly, and keep your code safe on boundary inputs.`;
  }
  return 'Good clarifying question. State your assumption briefly, keep inputs and return types aligned with the Python examples, and handle boundary cases cleanly.';
}

export function answerDesignClarificationOffline(
  problem: SystemDesignProblem,
  rawQuestion: string,
): string {
  const question = rawQuestion.trim();
  if (!question) {
    return 'Ask about traffic size, speed targets, failure rules, privacy, or multi-region needs.';
  }

  // Strict spoiler guard — never reveal reference architecture, component list, or distractor answers
  if (DESIGN_SPOILER_RE.test(question)) {
    return 'I can clarify requirements, traffic, speed targets, and failure rules, while keeping the component choices up to you. Pick your best blocks on the whiteboard and tap Check My Choices to review them together.';
  }

  const lower = question.toLowerCase();
  const qWords = new Set(extractWords(question));
  // Filter out any candidate lines that mention exact hidden whiteboard reference component names
  const safeNotes = (problem.contextNotes ?? []).filter(
    (line) => !mentionsReferenceNode(line, problem),
  );
  const safeScopeMath = (problem.perfectAnswer.step1ScopeAndMath ?? []).filter(
    (line) => !mentionsReferenceNode(line, problem),
  );
  const safePromptSentences = splitSentences(problem.prompt).filter(
    (line) => !mentionsReferenceNode(line, problem),
  );
  const candidates = [...safeNotes, ...safeScopeMath, ...safePromptSentences];

  // Topic-targeted matching first
  const topicMatchers: Array<{ re: RegExp; factRe: RegExp; fallback: string }> = [
    {
      re: /\b(fail|down|slow|timeout|outage|break|error|degrade|block|allow|fallback|unavailable)\b/i,
      factRe: /\b(fail|block|allow|fallback|safety|outage|slow|timeout|high-risk|strict|degrade|audit)\b/i,
      fallback:
        'High-risk safety checks should fail closed (block or hold until verified), while low-risk non-critical work like logging or analytics should never block live users.',
    },
    {
      re: /\b(region|global|geo|multi-region|worldwide|country|countries|location|availability)\b/i,
      factRe: /\b(region|global|multi-region|replica|edge|failover|availability|uptime|zone)\b/i,
      fallback:
        'Start with regional traffic handling close to users so latency stays low, and keep shared rules or metadata replicated across regions for resilience.',
    },
    {
      re: /\b(store|storage|retain|retention|history|audit|log|memory|cache|long-term|short-term|database|ttl|expire)\b/i,
      factRe: /\b(store|storage|retain|retention|history|audit|log|memory|cache|day|month|year|tb|gb|pb|archive)\b/i,
      fallback:
        'Keep hot lookup state briefly in fast memory for live requests, and write full audit history or long-term records separately in durable archive storage off the live path.',
    },
    {
      re: /\b(traffic|scale|peak|volume|users|requests|events|per second|size|load|burst|spike|throughput)\b/i,
      factRe: /\b(peak|traffic|requests|events|per second|million|billion|users|volume|burst|spike|daily|kb|mb|gb|tb)\b/i,
      fallback:
        'Plan for sudden 5–10x traffic spikes above average load, with per-user or per-organization limits protecting core workers.',
    },
    {
      re: /\b(fast|speed|latency|ms|millisecond|second|real-time|fresh|delay|wait)\b/i,
      factRe: /\b(ms|millisecond|second|real-time|fresh|latency|budget|delay|fast|slowest)\b/i,
      fallback:
        'Keep the live user path fast and predictable — push anything heavy or slow (like deep audit logging or batch analytics) off the main request path.',
    },
    {
      re: /\b(privacy|pii|personal|encrypt|security|auth|permission|tenant|multi-tenant|abuse|attack)\b/i,
      factRe: /\b(privacy|personal|encrypt|security|auth|permission|tenant|abuse|attack|secret|isolated|redact)\b/i,
      fallback:
        'Keep tenant data strictly isolated, authenticate every request at the front door, and avoid storing sensitive raw personal data in unencrypted logs.',
    },
  ];

  for (const topic of topicMatchers) {
    if (topic.re.test(lower)) {
      const hits = candidates
        .filter((c) => topic.factRe.test(c))
        .map((text) => ({ text, score: scoreOverlap(qWords, text) + 2 }))
        .sort((a, b) => b.score - a.score);
      if (hits.length > 0) {
        const picked = Array.from(new Set(hits.map((h) => h.text))).slice(0, 2);
        return picked.join(' ');
      }
      return topic.fallback;
    }
  }

  // General semantic overlap across non-leaking requirements notes & Step 1 math
  const ranked = candidates
    .map((text) => ({ text, score: scoreOverlap(qWords, text) }))
    .filter((item) => item.score >= 2)
    .sort((a, b) => b.score - a.score);

  const uniqueTop: string[] = [];
  for (const item of ranked) {
    if (!uniqueTop.includes(item.text)) {
      uniqueTop.push(item.text);
    }
    if (uniqueTop.length >= 2) break;
  }

  if (uniqueTop.length > 0) {
    return uniqueTop.join(' ');
  }

  if (safeNotes.length > 0) {
    return `Good clarifying question. Here are the main constraints to design around: ${safeNotes.slice(0, 2).join(' ')} For anything not fixed there, state a clear assumption and explain the trade-off.`;
  }
  return 'Good clarifying question. State a reasonable assumption for that requirement, keep it consistent across your diagram, and call out any trade-off it introduces.';
}

export async function askCodingClarification(
  problem: CodingProblem,
  question: string,
  settings: AppSettings,
): Promise<ClarificationAnswerResult> {
  const offline = answerCodingClarificationOffline(problem, question);
  const apiKey = settings.geminiApiKey.trim();
  if (!apiKey || CODING_SPOILER_RE.test(question.trim())) {
    return { answer: offline, source: 'curated' };
  }

  try {
    const publicTests = (problem.tests ?? [])
      .filter((t) => !t.hidden)
      .map((t) => `- ${t.description}`)
      .join('\n');
    const systemInstruction =
      'You are a technical interviewer answering a candidate’s clarifying question during a Python coding interview. Reply in 2–4 short, clear sentences using ONLY the problem statement, constraints, starter signature, and public examples. NEVER reveal the algorithm, data structure trick, hidden tests, or solution code.';
    const userPrompt = [
      `Problem: ${problem.title}`,
      `Prompt: ${problem.prompt}`,
      `Constraints: ${(problem.constraints ?? []).join(' | ')}`,
      `Starter Code:\n${problem.starterCode}`,
      `Public Examples:\n${problem.examples}`,
      publicTests ? `Public Checks:\n${publicTests}` : '',
      `Candidate Question: ${question}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const res = await callGeminiText(
      apiKey,
      settings.geminiModel,
      systemInstruction,
      userPrompt,
    );
    return { answer: res.text.trim() || offline, source: 'gemini' };
  } catch {
    return { answer: offline, source: 'curated' };
  }
}

export async function askDesignClarification(
  problem: SystemDesignProblem,
  question: string,
  settings: AppSettings,
): Promise<ClarificationAnswerResult> {
  const offline = answerDesignClarificationOffline(problem, question);
  const apiKey = settings.geminiApiKey.trim();
  if (!apiKey || DESIGN_SPOILER_RE.test(question.trim())) {
    return { answer: offline, source: 'curated' };
  }

  try {
    const safeNotes = (problem.contextNotes ?? []).filter(
      (line) => !mentionsReferenceNode(line, problem),
    );
    const safeScopeMath = (problem.perfectAnswer.step1ScopeAndMath ?? []).filter(
      (line) => !mentionsReferenceNode(line, problem),
    );
    const systemInstruction =
      'You are a senior interviewer answering a candidate’s clarifying question during a system design interview. Reply in 2–4 short, direct sentences using ONLY the problem scope, traffic/speed/safety rules, and practical interview assumptions. Focus on what the system needs to do and why — NEVER reveal the reference architecture diagram or list of components to pick.';
    const userPrompt = [
      `Problem: ${problem.title}`,
      `Prompt: ${problem.prompt}`,
      `Requirements & Constraints:\n${safeNotes.join('\n')}`,
      `Sizing & Rules:\n${safeScopeMath.join('\n')}`,
      `Candidate Question: ${question}`,
    ].join('\n\n');

    const res = await callGeminiText(
      apiKey,
      settings.geminiModel,
      systemInstruction,
      userPrompt,
    );
    const text = res.text.trim();
    if (!text || mentionsReferenceNode(text, problem)) {
      return { answer: offline, source: 'curated' };
    }
    return { answer: text, source: 'gemini' };
  } catch {
    return { answer: offline, source: 'curated' };
  }
}
