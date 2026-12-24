import { describe, expect, it } from 'vitest';
import week1Data from '../data/week1.json';
import week2Data from '../data/week2.json';
import week3Data from '../data/week3.json';
import week4Data from '../data/week4.json';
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

const allDays: DayModule[] = [
  ...(week1Data as unknown as DayModule[]),
  ...(week2Data as unknown as DayModule[]),
  ...(week3Data as unknown as DayModule[]),
  ...(week4Data as unknown as DayModule[]),
];
const day1Design = allDays[0].design;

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

  it('generates 2 semantically aligned Staff+ probes on Day 1 without mid-word truncation', () => {
    const probes = buildStaffProbes(day1Design);
    expect(probes).toHaveLength(2);
    expect(probes[0].options).toHaveLength(3);
    expect(probes[1].options.filter((o) => o.isStrong)).toHaveLength(1);

    // Day 1 Probe 2 must match the 100k-token padding attack to overlapping chunking!
    expect(probes[1].scenario).toMatch(/100k-token/i);
    const strongPivotOpt = probes[1].options.find((o) => o.isStrong)!;
    expect(strongPivotOpt.label).toMatch(/2k-token windows/i);
    expect(strongPivotOpt.label).not.toMatch(/…$/);

    // Day 1 Probe 1 must align its title and question with cache poisoning protection!
    expect(probes[0].title).toMatch(/cache poisoning/i);
    expect(probes[0].prompt).toMatch(/decision cache.*stale ALLOW/i);
    const strongMechOpt = probes[0].options.find((o) => o.isStrong)!;
    expect(strongMechOpt.label).toMatch(/policy_version/i);
    expect(strongMechOpt.label).not.toMatch(/…$/);

    const feedback = evaluateProbeDefense(
      probes[1],
      strongPivotOpt.id,
      'Overlapping 2k-token chunking adds ~15% compute trade-off, mitigated by bounding batch concurrency and short-circuiting on high-confidence blocks.',
    );
    expect(feedback.verdict).toBe('strong');

    const trapOpt = probes[1].options.find((o) => !o.isStrong)!;
    const trapFeedback = evaluateProbeDefense(probes[1], trapOpt.id, 'just fail open');
    expect(trapFeedback.verdict).toBe('needs_sharpening');
  });

  it('guarantees curated bespoke probes, zero truncation, and unique distractors across all 30 days', () => {
    expect(allDays).toHaveLength(30);
    for (const day of allDays) {
      const probes = buildStaffProbes(day.design);
      expect(probes).toHaveLength(2);

      // Every single option label across Probe 0 and Probe 1 must be distinct (zero duplicate distractors)
      const allLabels = probes.flatMap((p) => p.options.map((o) => o.label));
      expect(new Set(allLabels).size, `Day ${day.day} has duplicate probe options`).toBe(6);

      for (const probe of probes) {
        expect(probe.options).toHaveLength(3);
        const strongOpts = probe.options.filter((o) => o.isStrong);
        expect(strongOpts).toHaveLength(1);

        for (const opt of probe.options) {
          expect(opt.label.trim().endsWith('…'), `Day ${day.day} truncated: ${opt.label}`).toBe(false);
          expect(opt.label.trim().endsWith('...'), `Day ${day.day} ellipsis: ${opt.label}`).toBe(false);
          expect(opt.label.length).toBeGreaterThanOrEqual(45);
        }
      }
    }

    // Issue #13 specific regressions: Days 2, 10, 15, 25
    const day2Probes = buildStaffProbes(allDays[1].design);
    expect(day2Probes[0].prompt).toMatch(/100KB|metadata/i);
    expect(day2Probes[0].prompt).not.toMatch(/500GB/i);
    expect(day2Probes[0].options.find((o) => o.isStrong)!.label).toMatch(/packfile/i);
    expect(day2Probes[1].options.find((o) => o.isStrong)!.label).toMatch(/KMS/i);

    const day10Probes = buildStaffProbes(allDays[9].design);
    expect(day10Probes[0].prompt).toMatch(/100k|prefill|TPOT/i);
    expect(day10Probes[0].options.find((o) => o.isStrong)!.label).toMatch(/Disaggregate|Prefill/i);

    const day15Probes = buildStaffProbes(allDays[14].design);
    expect(day15Probes[0].prompt).toMatch(/rubric/i);
    expect(day15Probes[1].prompt).toMatch(/blind/i);
    for (const opt of day15Probes[1].options) {
      expect(opt.label).not.toMatch(/SQL database|IAM credentials/i);
    }

    const day25Probes = buildStaffProbes(allDays[24].design);
    expect(day25Probes[0].prompt).toMatch(/GPU cost|score every generated token/i);
    expect(day25Probes[0].prompt).not.toMatch(/API key or SSN/i);
  });

  it('grounds every progressive reference architecture layer narration in the exact added nodes across all 30 days', () => {
    const day1Steps = buildProgressiveReferenceSteps(day1Design);
    expect(day1Steps).toHaveLength(4);
    expect(day1Steps[0].diagram.nodes.length).toBeLessThan(
      day1Steps[day1Steps.length - 1].diagram.nodes.length,
    );
    expect(day1Steps[day1Steps.length - 1].diagram.nodes.length).toBe(
      day1Design.perfectAnswer.architecture.nodes.length,
    );

    // Day 1 Step 3 (Storage & State) adds Decision Cache and MUST explain caching, not chunking
    expect(day1Steps[2].addedTierLabel).toBe('Storage & State');
    expect(day1Steps[2].whyThisLayer).toContain('Decision Cache');
    expect(day1Steps[2].whyThisLayer).toMatch(/cache/i);
    expect(day1Steps[2].whyThisLayer).not.toMatch(/overlapping chunking/i);

    // Day 1 Step 4 (Async & Streaming) adds Audit & Shadow Bus and MUST NOT explain Decision Cache poisoning
    expect(day1Steps[3].addedTierLabel).toBe('Async & Streaming');
    expect(day1Steps[3].whyThisLayer).toContain('Audit & Shadow Bus');
    expect(day1Steps[3].whyThisLayer).not.toMatch(/cache poisoning/i);

    // Issue #13 Day 15 Step 1 (Authoring Workbench UI) must NOT bleed Rollout Cache narration
    const day15Steps = buildProgressiveReferenceSteps(allDays[14].design);
    expect(day15Steps[0].addedTierLabel).toBe('Edge & Ingress');
    expect(day15Steps[0].whyThisLayer).toContain('Authoring Workbench UI');
    expect(day15Steps[0].whyThisLayer).not.toMatch(/rollout caching/i);

    // Every step across all 30 days must explicitly name every added node in that layer
    for (const day of allDays) {
      const steps = buildProgressiveReferenceSteps(day.design);
      expect(steps.length).toBeGreaterThanOrEqual(3);
      for (const step of steps) {
        expect(step.highlightNodeIds.length).toBeGreaterThan(0);
        const addedNodes = day.design.perfectAnswer.architecture.nodes.filter((n) =>
          step.highlightNodeIds.includes(n.id),
        );
        for (const node of addedNodes) {
          expect(
            step.whyThisLayer,
            `Day ${day.day} ${step.addedTierLabel} should mention added node ${node.label}`,
          ).toContain(node.label);
        }
      }
    }
  });
});
