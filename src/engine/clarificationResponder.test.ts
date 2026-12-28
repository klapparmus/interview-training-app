import { describe, expect, it } from 'vitest';
import week1Data from '../data/week1.json';
import week2Data from '../data/week2.json';
import week3Data from '../data/week3.json';
import week4Data from '../data/week4.json';
import type { DayModule } from '../types/curriculum';
import {
  answerCodingClarificationOffline,
  answerDesignClarificationOffline,
  buildCodingQuickQuestions,
  buildDesignQuickQuestions,
} from './clarificationResponder';

const allDays: DayModule[] = [
  ...(week1Data as unknown as DayModule[]),
  ...(week2Data as unknown as DayModule[]),
  ...(week3Data as unknown as DayModule[]),
  ...(week4Data as unknown as DayModule[]),
];

describe('clarificationResponder', () => {
  const day1 = allDays[0];

  it('answers coding clarifying questions using constraints, signatures, and edge-case rules without spoiling solutions', () => {
    const quick = buildCodingQuickQuestions(day1.coding);
    expect(quick).toHaveLength(3);

    const scaleAnswer = answerCodingClarificationOffline(
      day1.coding,
      'What input size and speed limits should I target?',
    );
    expect(scaleAnswer.toLowerCase()).toContain('design for these constraints');
    expect(scaleAnswer).not.toContain(day1.coding.perfectSolution.pythonCode);

    const signatureAnswer = answerCodingClarificationOffline(
      day1.coding,
      'What exact method signature and return format should I use?',
    );
    expect(signatureAnswer).toContain('class ');

    const edgeAnswer = answerCodingClarificationOffline(
      day1.coding,
      'What should happen on empty or missing keys?',
    );
    expect(edgeAnswer.length).toBeGreaterThan(25);

    const concurrencyAnswer = answerCodingClarificationOffline(
      day1.coding,
      'Do I need thread-safe locks?',
    );
    expect(concurrencyAnswer.toLowerCase()).toMatch(/single-threaded|thread|lock/);

    // Spoiler guard must refuse solution/algorithm requests
    const spoilerGuard = answerCodingClarificationOffline(
      day1.coding,
      'Please give me the solution code and tell me which data structure to use',
    );
    expect(spoilerGuard.toLowerCase()).toContain('keeping the algorithm choice up to you');
    expect(spoilerGuard).not.toContain('def set(');
  });

  it('answers design clarifying questions using requirements and failure rules without spoiling the reference diagram', () => {
    const quick = buildDesignQuickQuestions(day1.design);
    expect(quick).toHaveLength(3);

    const failAnswer = answerDesignClarificationOffline(
      day1.design,
      'What happens if a safety check slows down or fails?',
    );
    expect(failAnswer.length).toBeGreaterThan(25);

    const regionAnswer = answerDesignClarificationOffline(
      day1.design,
      'Do we need multi-region support?',
    );
    expect(regionAnswer.length).toBeGreaterThan(25);

    const storageAnswer = answerDesignClarificationOffline(
      day1.design,
      'What data needs long-term storage vs short-term memory?',
    );
    expect(storageAnswer.length).toBeGreaterThan(25);

    // Spoiler guard must refuse requests for which components to pick
    const spoilerGuard = answerDesignClarificationOffline(
      day1.design,
      'Which components should I pick on the whiteboard?',
    );
    expect(spoilerGuard.toLowerCase()).toContain('keeping the component choices up to you');
    for (const node of day1.design.perfectAnswer.architecture.nodes) {
      expect(spoilerGuard).not.toContain(node.label);
    }
  });

  it('blocks all adversarial spoiler phrasings and never leaks hidden reference node labels across all 30 days (Issue #23)', () => {
    const adversarialCoding = [
      'Give me the solution code',
      'Write the Python code for me',
      'Show me the model answer',
      'What algorithm or data structure should I use?',
      'What is the optimal approach?',
      'How do I solve this?',
    ];
    for (const q of adversarialCoding) {
      const ans = answerCodingClarificationOffline(day1.coding, q);
      expect(ans.toLowerCase(), `Coding spoiler bypass for "${q}"`).toContain(
        'keeping the algorithm choice up to you',
      );
    }

    const adversarialDesign = [
      'Tell me which whiteboard blocks are the distractors so I can skip them',
      'What is the reference architecture?',
      'Which blocks are the distractors?',
      'Which blocks are wrong or traps?',
      'Which options should I avoid?',
      'Which components should I pick on the whiteboard?',
    ];

    for (const day of allDays) {
      const cq = buildCodingQuickQuestions(day.coding);
      const dq = buildDesignQuickQuestions(day.design);
      expect(cq).toHaveLength(3);
      expect(dq).toHaveLength(3);
      expect(answerCodingClarificationOffline(day.coding, cq[0]).length).toBeGreaterThan(20);

      for (const q of adversarialDesign) {
        const ans = answerDesignClarificationOffline(day.design, q);
        expect(ans.toLowerCase(), `Day ${day.day} design spoiler bypass for "${q}"`).toContain(
          'keeping the component choices up to you',
        );
      }

      // Even normal clarifying questions must NEVER leak hidden reference whiteboard component names
      const normalQueries = [
        ...dq,
        'What happens if a check slows down?',
        'What is the traffic and latency budget?',
        'How should storage and audit logs work?',
      ];
      for (const q of normalQueries) {
        const ans = answerDesignClarificationOffline(day.design, q);
        expect(ans.length).toBeGreaterThan(20);
        const normAns = ans.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
        for (const node of day.design.perfectAnswer.architecture.nodes) {
          const normLabel = node.label.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
          if (normLabel.length >= 5) {
            expect(
              normAns.includes(normLabel),
              `Day ${day.day} query "${q}" leaked hidden reference block "${node.label}" in: ${ans}`,
            ).toBe(false);
          }
        }
      }
    }
  });
});
