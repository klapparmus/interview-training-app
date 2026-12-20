import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    scrollWidth,
    `Expected no horizontal overflow (scrollWidth=${scrollWidth}, innerWidth=${innerWidth})`,
  ).toBeLessThanOrEqual(innerWidth + 1);
}

function attachRuntimeErrorCollectors(page: Page): {
  pageErrors: string[];
  consoleErrors: string[];
} {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  return { pageErrors, consoleErrors };
}

test.describe('Full-Cycle E2E Interview Walkthrough', () => {
  test('Test 1 — Full Coding Exercise E2E Cycle (3-Phase UX, Quick-Keys, Pyodide, Visual DS Trace, Drills, Persistence, Settings Export)', async ({
    page,
  }, testInfo) => {
    const isMobileProject = testInfo.project.name === 'mobile-375';
    const { pageErrors, consoleErrors } = attachRuntimeErrorCollectors(page);

    // 1. Open Dashboard (zero login wall, clean mobile fit, >=44px primary CTA)
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'The Interview Training App' }),
    ).toBeVisible();
    await expect(page.getByText('Day 1 of 30')).toBeVisible();
    await expect(page.getByText(/sign in|log in/i)).toHaveCount(0);

    const codingCta = page.getByTestId('open-coding-cta');
    await expect(codingCta).toBeVisible();
    const ctaBox = await codingCta.boundingBox();
    expect(ctaBox).not.toBeNull();
    expect(ctaBox!.height).toBeGreaterThanOrEqual(44);

    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    // 2. Click Day 1 Coding -> Phase 1 Question First (zero spoilers)
    await codingCta.click();
    const startSprintBtn = page.getByTestId('start-coding-sprint');
    await expect(startSprintBtn).toBeVisible();
    await expect(page.getByTestId('data-structure-trace')).toHaveCount(0);
    await expect(page.getByText('Python 3 Perfect Solution')).toHaveCount(0);

    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    // 3. Start 30-Min Coding Sprint -> Phase 2 Focus Mode
    await startSprintBtn.click();
    const timerDisplay = page.getByTestId('timer-display');
    await expect(timerDisplay).toBeVisible();
    await expect(timerDisplay).toHaveText(/^(30:00|29:[45]\d)$/);

    if (isMobileProject) {
      const codeTab = page
        .getByRole('navigation', { name: 'Coding sprint sections' })
        .getByRole('button', { name: /^Code$/i });
      if (await codeTab.isVisible()) {
        await codeTab.click();
      }
    }

    const editor = page.getByTestId('python-editor');
    await expect(editor).toBeVisible();

    // 4. Tap QuickKeyToolbar keys (: and ()) and verify insertion without horizontal overflow
    const toolbar = page.getByTestId('quick-key-toolbar');
    await expect(toolbar).toBeVisible();
    await toolbar.locator('button[data-quick-key=":"]').click();
    await toolbar.locator('button[data-quick-key="()"]').click();
    await expect(editor.locator('.cm-content')).toContainText(':()');

    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    // Restore clean incomplete starter code before running the real Pyodide test suite
    await page.getByRole('button', { name: 'Reset Starter' }).click();
    await page.getByRole('button', { name: 'Confirm Reset' }).click();

    // 5. Run starter/incomplete Python code via real Pyodide Web Worker (handles initial CDN warmup up to 45s)
    const runBtn = page.getByTestId('run-python-tests');
    await expect(runBtn).toBeVisible();
    await runBtn.click();

    const testFeedback = page
      .getByText(
        /\d+ \/ \d+ Tests Passed|Python Runtime Error|Python Syntax Error|5-Second Execution Timeout/,
      )
      .first();
    await expect(testFeedback).toBeVisible({ timeout: 50_000 });

    // Confirm real fail/diff feedback is displayed for incomplete starter code
    await expect(
      page.getByText(/Failed|Python Runtime Error|Python Syntax Error|Hint:/i).first(),
    ).toBeVisible();

    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    // 6. Submit Early -> Phase 3 Perfect Solution + Step-by-Step Visual DS Trace + 3 Drills
    await page.getByTestId('submit-coding-early').click();
    await expect(
      page.getByRole('heading', { name: 'Python 3 Perfect Solution' }),
    ).toBeVisible();

    // Step-by-step Data Structure Trace SVG & Prev/Next controls
    const traceSection = page.getByTestId('data-structure-trace');
    await expect(traceSection).toBeVisible();
    await expect(traceSection.locator('svg').first()).toBeVisible();

    const stepCounter = page.getByTestId('trace-step-counter');
    await expect(stepCounter).toHaveText(/^Step 1 of [2-9]\d*$/);
    await page.getByRole('button', { name: 'Next step' }).click();
    await expect(stepCounter).toHaveText(/^Step 2 of [2-9]\d*$/);
    await page.getByRole('button', { name: 'Previous step' }).click();
    await expect(stepCounter).toHaveText(/^Step 1 of [2-9]\d*$/);

    // Zero-key fallback Copy Critique Prompt must always be present
    await expect(
      page.getByRole('button', { name: 'Copy Critique Prompt' }),
    ).toBeVisible();

    // 3 Similar Python Drills unlock & Drill 1 opens with scratchpad + Reveal Drill Answer
    await expect(
      page.getByRole('heading', {
        name: /Reinforce This Pattern: 3 Similar Python Drills/i,
      }),
    ).toBeVisible();
    await page.getByRole('button', { name: /Drill 1/i }).click();
    await expect(
      page.locator('[aria-label^="Python 3 drill scratchpad:"]').first(),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Reveal Drill Answer' }).click();
    await expect(page.getByText('Drill Reference Solution')).toBeVisible();

    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    // 7. Return to Dashboard & reload -> verify localStorage persistence
    await page.getByRole('button', { name: 'Dashboard' }).click();
    await expect(page.getByText('1/60')).toBeVisible();
    await expect(page.getByText('1/150')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Review Coding Session' }),
    ).toBeVisible();

    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'The Interview Training App' }),
    ).toBeVisible();
    await expect(page.getByText('1/60')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Review Coding Session' }),
    ).toBeVisible();

    // 8. Open Settings modal -> verify Gemini controls, secret-excluding JSON Export, Escape close
    await page.getByTestId('open-settings-btn').click();
    const modal = page.getByTestId('settings-modal');
    await expect(modal).toBeVisible();

    const apiKeyInput = modal.locator('#gemini-api-key-input');
    const modelSelect = modal.locator('#gemini-model-select');
    await expect(apiKeyInput).toBeVisible();
    await expect(modelSelect).toBeVisible();

    // Save a dummy key locally to verify Export strictly strips/excludes secrets
    const secretSentinel = 'AIzaSyE2E_DO_NOT_EXPORT_SECRET_KEY_12345';
    await apiKeyInput.fill(secretSentinel);
    await modal.getByRole('button', { name: 'Save Settings' }).click();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      modal.getByRole('button', { name: 'Export Progress JSON' }).click(),
    ]);
    const downloadedPath = await download.path();
    expect(downloadedPath).toBeTruthy();

    const exportedRaw = fs.readFileSync(downloadedPath!, 'utf8');
    expect(exportedRaw).not.toContain(secretSentinel);
    expect(exportedRaw).not.toContain('geminiApiKey');
    const exportedJson = JSON.parse(exportedRaw) as {
      app: string;
      schemaVersion: number;
      progress: { activeDay: number };
    };
    expect(exportedJson.app).toBe('interview-coach');
    expect(exportedJson.schemaVersion).toBe(1);

    // Clean up saved dummy key and close modal with Escape
    await modal.getByRole('button', { name: 'Clear Key' }).click();
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();

    expect(pageErrors, `Unexpected page errors: ${pageErrors.join('; ')}`).toEqual([]);
    expect(
      consoleErrors,
      `Unexpected console errors: ${consoleErrors.join('; ')}`,
    ).toEqual([]);
  });

  test('Test 2 — Full Conversational System Design Exercise E2E Cycle (3-Phase UX, 4-Stage Chat, Rubric, Architecture SVG, 2 Drills)', async ({
    page,
  }, testInfo) => {
    const isMobileProject = testInfo.project.name === 'mobile-375';
    const { pageErrors, consoleErrors } = attachRuntimeErrorCollectors(page);

    // 1. Open Dashboard & launch Day 1 System Design
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'The Interview Training App' }),
    ).toBeVisible();
    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    await page.getByTestId('open-design-cta').click();

    // Phase 1: Question First (zero spoilers)
    const startDesignBtn = page.getByTestId('start-design-sprint');
    await expect(startDesignBtn).toBeVisible();
    await expect(page.getByTestId('design-rubric')).toHaveCount(0);
    await expect(page.getByTestId('architecture-diagram')).toHaveCount(0);
    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    // 2. Start 30-Min Design Sprint -> Phase 2 Conversational Interview
    await startDesignBtn.click();
    const timerDisplay = page.getByTestId('design-timer-display');
    await expect(timerDisplay).toBeVisible();
    await expect(timerDisplay).toHaveText(/^(30:00|29:[45]\d)$/);

    const interviewerBubbles = page.locator('.chat-bubble-interviewer');
    const candidateBubbles = page.locator('.chat-bubble-candidate');
    await expect(interviewerBubbles).toHaveCount(1);
    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    // 3. Tap a quick-starter chip, type an architectural reply covering QPS/latency/safety pre-filtering, and send
    const composer = page.locator('.design-composer-wrap');
    const firstQuickChip = composer.locator('.scroll-strip button').first();
    await expect(firstQuickChip).toBeVisible();
    await firstQuickChip.click();

    const textarea = page.getByLabel('Your system design interview response');
    const seededText = await textarea.inputValue();
    expect(seededText.trim().length).toBeGreaterThan(0);

    await textarea.fill(
      `${seededText}\nTarget 50k QPS peak with p99 latency < 40ms. I would run fast deterministic safety pre-filtering and token-bucket rate limiting at the edge before invoking heavyweight classifiers, using Redis counters and fail-closed defaults for high-risk traffic.`,
    );
    await page.getByTestId('send-design-reply').click();

    await expect(candidateBubbles).toHaveCount(1);
    await expect(interviewerBubbles).toHaveCount(2);

    // 4. Send a second architectural turn to verify multi-stage progression
    await textarea.fill(
      'For high-level APIs and schema, I would define Python @dataclass contracts for EvalRequest and PolicyVerdict, route synchronous low-latency safety checks through gRPC workers, fan out audit logs asynchronously via Kafka into Postgres/ClickHouse, and isolate noisy tenants with per-org quotas and circuit breakers.',
    );
    await page.getByTestId('send-design-reply').click();

    await expect(candidateBubbles).toHaveCount(2);
    await expect(interviewerBubbles).toHaveCount(3);
    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    // 5. End & See Answer -> Phase 3 Perfect Answer + Rubric + Architecture SVG + 2 Drills
    await page.getByTestId('submit-design-early').click();

    const rubric = page.getByTestId('design-rubric');
    await expect(rubric).toBeVisible();
    await expect(rubric.getByText(/Criteria Hit/)).toBeVisible();
    expect(await rubric.locator('input[type="checkbox"]').count()).toBeGreaterThan(0);

    const archDiagram = page.getByTestId('architecture-diagram');
    await expect(archDiagram).toBeVisible();
    await expect(archDiagram.locator('svg')).toBeVisible();
    expect(await archDiagram.locator('[data-arch-node]').count()).toBeGreaterThan(0);
    expect(await archDiagram.locator('svg path').count()).toBeGreaterThan(0);

    // Python 3 @dataclass / API schema block visible
    await expect(
      page.getByLabel('Reference Python API and data schema'),
    ).toBeVisible();

    // 2 Similar Design Drills unlock & Drill 1 reveals Python schema + trade-offs
    await expect(
      page.getByRole('heading', {
        name: /Reinforce This Pattern: 2 Similar Design Drills/i,
      }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Reveal Drill Answer' }).first().click();
    await expect(page.getByText('Drill Reference Answer').first()).toBeVisible();
    await expect(page.getByText('Key Trade-Offs:').first()).toBeVisible();

    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    // 6. Zero uncaught runtime or console errors
    expect(pageErrors, `Unexpected page errors: ${pageErrors.join('; ')}`).toEqual([]);
    expect(
      consoleErrors,
      `Unexpected console errors: ${consoleErrors.join('; ')}`,
    ).toEqual([]);
  });
});
