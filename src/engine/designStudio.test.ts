import { describe, expect, it } from 'vitest';
import week1Data from '../data/week1.json';
import week2Data from '../data/week2.json';
import week3Data from '../data/week3.json';
import week4Data from '../data/week4.json';
import { DAY_SUMMARIES } from '../data/summaries';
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
    expect(critique.wrongSelections).toHaveLength(1);
    expect(critique.wrongSelections[0].id).toBe(distractors[0].id);
    expect(critique.rightSelections.length).toBeGreaterThanOrEqual(2);
    expect(critique.rightSelections[0].reason.length).toBeGreaterThan(20);
    expect(critique.skippedTraps).toHaveLength(2);
    expect(critique.matchedLabels.length).toBeGreaterThanOrEqual(2);

    // Every day across all 30 days must have 3 distractors from 3 distinct tiers and whyRight on all ref blocks
    for (const day of allDays) {
      const dayPalette = buildComponentPalette(day.design);
      const dayDistractors = dayPalette.filter((p) => !p.isReference);
      const dayRefs = dayPalette.filter((p) => p.isReference);
      expect(dayDistractors).toHaveLength(3);
      expect(new Set(dayDistractors.map((d) => d.tier)).size).toBe(3);
      for (const ref of dayRefs) {
        expect((ref.whyRight ?? '').length).toBeGreaterThan(15);
      }
    }

    // Select all reference nodes -> high coverage, zero wrong selections, all 3 traps smartly skipped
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
    expect(strongCritique.wrongSelections).toHaveLength(0);
    expect(strongCritique.skippedTraps).toHaveLength(3);
    expect(strongCritique.missingTierWarnings).toHaveLength(0);

    const diff = diffWhiteboardVsReference(
      fullBoard,
      day1Design.perfectAnswer.architecture,
    );
    expect(diff.missed).toHaveLength(0);
    expect(diff.coveragePct).toBe(100);
  });

  it('generates 2 semantically aligned plain-English probes on Day 1 without mid-word truncation', () => {
    const probes = buildStaffProbes(day1Design);
    expect(probes).toHaveLength(2);
    expect(probes[0].options).toHaveLength(3);
    expect(probes[1].options.filter((o) => o.isStrong)).toHaveLength(1);

    // Day 1 Probe 2 must match the 100,000-word padding attack to overlapping windows!
    expect(probes[1].scenario).toMatch(/100,000-word/i);
    const strongPivotOpt = probes[1].options.find((o) => o.isStrong)!;
    expect(strongPivotOpt.label).toMatch(/overlapping windows/i);
    expect(strongPivotOpt.label).not.toMatch(/…$/);

    // Day 1 Probe 1 must align its title and question with fresh cached decisions!
    expect(probes[0].title).toMatch(/cached decisions/i);
    expect(probes[0].prompt).toMatch(/shared cache.*outdated/i);
    const strongMechOpt = probes[0].options.find((o) => o.isStrong)!;
    expect(strongMechOpt.label).toMatch(/rule version.*fingerprint/i);
    expect(strongMechOpt.label).not.toMatch(/…$/);

    const feedback = evaluateProbeDefense(
      probes[1],
      strongPivotOpt.id,
      'Splitting into overlapping windows adds a small extra compute trade-off, mitigated by running slices in parallel and stopping early on a clear block.',
    );
    expect(feedback.verdict).toBe('strong');

    const trapOpt = probes[1].options.find((o) => !o.isStrong)!;
    const trapFeedback = evaluateProbeDefense(probes[1], trapOpt.id, 'skip scanning');
    expect(trapFeedback.verdict).toBe('needs_sharpening');
  });

  it('guarantees curated bespoke probes, zero truncation, zero vendor jargon, and unique distractors across all 30 days', () => {
    expect(allDays).toHaveLength(30);
    const forbiddenVendorOrJargon =
      /\b(Redis|Kafka|PostgreSQL|Postgres|ClickHouse|Flink|Spark|Firecracker|Docker|QEMU|Nitro|Kubernetes|Prometheus|Iceberg|RocksDB|Yjs|GraphFrames|Spanner|gVisor|S3|AWS|Google Maps|Cloudflare|Envoy|Nginx|KMS|HSM|IAM|mTLS|gRPC|HNSW|Roaring|DiskANN|Aho-Corasick|mSPRT|CUPED|Winsorization|Mercator|Contraction Hierarchies|Braess|Louvain|SimHash|MinHash|Count-Min|Gorilla|LSM|eBPF|seccomp|cgroup|virtio-rng|overlayfs|PCR0|WORM|Anycast|GeoDNS|BGP|RDMA|NVLink|ZSET|Lua|Trie|Viterbi|HMM|ASOF|IPS|RRF|BM25|QPS|RPS|p99|TPOT|TTFT|HBM|SLA|SLO|CDC|DLQ|ISR|KRaft|Raft|CRDT|OT|RBAC|CSP|JWT|SSE|LoRA|CRL|ASL|AISI|FNR|FPR|ECE|SRM|DRR|QoS|FLUSHALL|ZREMRANGEBYSCORE)\b/g;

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

        const probeProse = [
          probe.title,
          probe.scenario,
          probe.prompt,
          probe.staffPrinciple,
          ...probe.options.flatMap((o) => [o.label, o.explanation]),
        ].join(' ');
        expect(
          probeProse.match(forbiddenVendorOrJargon) ?? [],
          `Day ${day.day} probe still contains vendor/jargon`,
        ).toEqual([]);

        for (const opt of probe.options) {
          expect(opt.label.trim().endsWith('…'), `Day ${day.day} truncated: ${opt.label}`).toBe(false);
          expect(opt.label.trim().endsWith('...'), `Day ${day.day} ellipsis: ${opt.label}`).toBe(false);
          expect(opt.label.length).toBeGreaterThanOrEqual(45);
        }
      }

      // Check design curriculum human-facing prose (excluding IDs & Python code) has 0 forbidden products/jargon
      const designProse = [
        day.design.title,
        day.design.prompt,
        ...day.design.contextNotes,
        ...day.design.perfectAnswer.step1ScopeAndMath,
        day.design.perfectAnswer.step2HighLevelSummary,
        ...day.design.perfectAnswer.step3DeepDiveTradeoffs,
        ...day.design.perfectAnswer.step4WrapUpMindMap,
        ...day.design.perfectAnswer.architecture.nodes.flatMap((n) => [n.label, n.sub ?? '']),
        ...day.design.perfectAnswer.architecture.edges.map((e) => e.label ?? ''),
        ...day.design.similarDrills.flatMap((dr) => [
          dr.title,
          dr.twist,
          dr.prompt,
          dr.interviewerPrompt,
          ...dr.rubricChecks,
          dr.perfectAnswer.summary,
          ...dr.perfectAnswer.qpsMath,
          ...dr.perfectAnswer.keyTradeoffs,
        ]),
      ].join(' ');
      expect(
        designProse.match(forbiddenVendorOrJargon) ?? [],
        `Day ${day.day} design prose still contains vendor/jargon`,
      ).toEqual([]);

      // Dashboard/Roadmap summary index must stay 100% synced with plain-English design titles & bookAnchors
      const summary = DAY_SUMMARIES[day.day - 1];
      expect(summary.designTitle, `Day ${day.day} summaries.ts designTitle out of sync`).toBe(
        day.design.title,
      );
      expect(summary.bookAnchor, `Day ${day.day} summaries.ts bookAnchor out of sync`).toBe(
        day.design.bookAnchor,
      );
      expect(
        `${summary.designTitle} ${summary.bookAnchor}`.match(forbiddenVendorOrJargon) ?? [],
        `Day ${day.day} summaries.ts still contains vendor/jargon`,
      ).toEqual([]);
    }

    // Issue #13 specific regressions in plain English: Days 2, 10, 15, 25
    const day2Probes = buildStaffProbes(allDays[1].design);
    expect(day2Probes[0].prompt).toMatch(/tiny test files|catalog database/i);
    expect(day2Probes[0].prompt).not.toMatch(/500GB/i);
    expect(day2Probes[0].options.find((o) => o.isStrong)!.label).toMatch(/64 MB archive packs/i);
    expect(day2Probes[1].options.find((o) => o.isStrong)!.label).toMatch(/encryption keys/i);

    const day10Probes = buildStaffProbes(allDays[9].design);
    expect(day10Probes[0].prompt).toMatch(/100,000-word|streaming/i);
    expect(day10Probes[0].options.find((o) => o.isStrong)!.label).toMatch(/Separate prompt-reading GPUs/i);

    const day15Probes = buildStaffProbes(allDays[14].design);
    expect(day15Probes[0].prompt).toMatch(/rubric/i);
    expect(day15Probes[1].prompt).toMatch(/side-by-side/i);
    for (const opt of day15Probes[1].options) {
      expect(opt.label).not.toMatch(/SQL database|IAM credentials/i);
    }

    const day25Probes = buildStaffProbes(allDays[24].design);
    expect(day25Probes[0].prompt).toMatch(/low cost|generated word/i);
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

    // Day 1 Step 3 (Memory & Storage) adds Shared Decision Cache and MUST explain caching, not overlapping windows
    expect(day1Steps[2].addedTierLabel).toBe('Memory & Storage');
    expect(day1Steps[2].whyThisLayer).toContain('Shared Decision Cache');
    expect(day1Steps[2].whyThisLayer).toMatch(/cache/i);
    expect(day1Steps[2].whyThisLayer).not.toMatch(/overlapping/i);

    // Day 1 Step 4 (Background Pipelines) adds Background Audit Queue and MUST NOT explain cache poisoning
    expect(day1Steps[3].addedTierLabel).toBe('Background Pipelines');
    expect(day1Steps[3].whyThisLayer).toContain('Background Audit Queue');
    expect(day1Steps[3].whyThisLayer).not.toMatch(/cache poisoning/i);

    // Issue #13 Day 15 Step 1 (Authoring Workbench UI) must NOT bleed Rollout Cache narration
    const day15Steps = buildProgressiveReferenceSteps(allDays[14].design);
    expect(day15Steps[0].addedTierLabel).toBe('Front Door & Limits');
    expect(day15Steps[0].whyThisLayer).toContain('Authoring Workbench UI');
    expect(day15Steps[0].whyThisLayer).not.toMatch(/rollout caching|saved answer cache/i);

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
