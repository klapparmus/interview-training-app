import { describe, expect, it } from 'vitest';
import week1Data from '../data/week1.json';
import type { DayModule } from '../types/curriculum';
import {
  buildClarifyingQuestions,
  buildComponentPalette,
  buildProgressiveReferenceSteps,
  buildStaffProbes,
  buildStudioWhiteboard,
  critiqueStudioArchitecture,
  diffWhiteboardVsReference,
  evaluateProbeDefense,
  evaluateScopeDraft,
} from './designStudio';

const day1Design = (week1Data as unknown as DayModule[])[0].design;

describe('designStudio engine', () => {
  it('turns context notes into interactive Staff+ clarifying questions', () => {
    const qs = buildClarifyingQuestions(day1Design);
    expect(qs).toHaveLength(day1Design.contextNotes.length);
    expect(qs[0].question.length).toBeGreaterThan(15);
    expect(qs[0].answer).toBe(day1Design.contextNotes[0]);
  });

  it('grades scope drafts against Stage 1 signals and surfaces reference math', () => {
    const solid = evaluateScopeDraft(
      day1Design,
      'Peak 120k RPS with 25ms p99 budget. High-risk policies fail closed while low-risk routes fail open.',
      3,
    );
    expect(solid.verdict).toBe('solid');
    expect(solid.hitConcepts.length).toBeGreaterThanOrEqual(2);
    expect(solid.mathAnchor.length).toBeGreaterThan(0);

    const weak = evaluateScopeDraft(day1Design, '', 0);
    expect(weak.verdict).toBe('sharpen');
    expect(weak.missingProbes.length).toBeGreaterThan(0);
  });

  it('builds a curated component palette with reference blocks + trade-off distractors and critiques diagrams accurately', () => {
    const palette = buildComponentPalette(day1Design);
    const refItems = palette.filter((p) => p.isReference);
    const distractors = palette.filter((p) => !p.isReference);
    expect(refItems.length).toBe(day1Design.perfectAnswer.architecture.nodes.length);
    expect(distractors.length).toBe(3);

    // Select a distractor + 2 reference nodes -> should warn about the distractor AND missing tiers
    const selected = [refItems[0].id, refItems[1].id, distractors[0].id];
    const board = buildStudioWhiteboard(day1Design, selected, 'API Gateway -> Redis');
    expect(board.nodes.length).toBeGreaterThanOrEqual(3);
    expect(board.edges.length).toBeGreaterThanOrEqual(2);

    const critique = critiqueStudioArchitecture(day1Design, selected, board, '');
    expect(critique.distractorWarnings).toHaveLength(1);
    expect(critique.matchedLabels.length).toBeGreaterThanOrEqual(2);

    // Select all reference nodes -> high coverage, zero distractor warnings
    const allRefIds = refItems.map((r) => r.id);
    const fullBoard = buildStudioWhiteboard(day1Design, allRefIds, '');
    const strongCritique = critiqueStudioArchitecture(
      day1Design,
      allRefIds,
      fullBoard,
      'dataclass decision policy_version audit classifier rule gateway',
    );
    expect(strongCritique.coveragePct).toBe(100);
    expect(strongCritique.distractorWarnings).toHaveLength(0);
    expect(strongCritique.missingTierWarnings).toHaveLength(0);

    const diff = diffWhiteboardVsReference(
      fullBoard,
      day1Design.perfectAnswer.architecture,
    );
    expect(diff.missed).toHaveLength(0);
    expect(diff.coveragePct).toBe(100);
  });

  it('generates 2 Anthropic Staff+ failure-mode probes and grades strategy + defense', () => {
    const probes = buildStaffProbes(day1Design);
    expect(probes).toHaveLength(2);
    expect(probes[0].options).toHaveLength(3);
    expect(probes[1].options.filter((o) => o.isStrong)).toHaveLength(1);

    const strongOpt = probes[1].options.find((o) => o.isStrong)!;
    const feedback = evaluateProbeDefense(
      probes[1],
      strongOpt.id,
      'We accept minor throttling on noisy tenants via per-org quotas and circuit breakers to protect global p99 SLA.',
    );
    expect(feedback.verdict).toBe('strong');

    const trapOpt = probes[1].options.find((o) => !o.isStrong)!;
    const trapFeedback = evaluateProbeDefense(probes[1], trapOpt.id, 'just fail open');
    expect(trapFeedback.verdict).toBe('needs_sharpening');
  });

  it('builds 4 progressive visual reference steps adding one architectural tier per step', () => {
    const steps = buildProgressiveReferenceSteps(day1Design);
    expect(steps.length).toBeGreaterThanOrEqual(3);
    expect(steps[0].diagram.nodes.length).toBeLessThan(
      steps[steps.length - 1].diagram.nodes.length,
    );
    expect(steps[steps.length - 1].diagram.nodes.length).toBe(
      day1Design.perfectAnswer.architecture.nodes.length,
    );
    for (const step of steps) {
      expect(step.highlightNodeIds.length).toBeGreaterThan(0);
      expect(step.whyThisLayer.length).toBeGreaterThan(10);
    }
  });
});
