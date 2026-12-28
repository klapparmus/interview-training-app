import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';

const WEEK1_DATA = JSON.parse(
  fs.readFileSync(
    path.resolve(process.cwd(), 'src/data/week1.json'),
    'utf8',
  ),
) as Array<{ coding: { perfectSolution: { pythonCode: string } } }>;
const DAY1_PERFECT_PYTHON = WEEK1_DATA[0].coding.perfectSolution.pythonCode;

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

async function expectFitsViewportStrictly(
  page: Page,
  locators: Array<{ label: string; locator: Locator }>,
): Promise<void> {
  const { scrollWidth, innerWidth, scrollHeight, innerHeight } =
    await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
    }));

  expect(
    scrollWidth,
    `Horizontal overflow (scrollWidth=${scrollWidth}, innerWidth=${innerWidth})`,
  ).toBeLessThanOrEqual(innerWidth + 1);
  expect(
    scrollHeight,
    `Vertical overflow on locked coding screen (scrollHeight=${scrollHeight}, innerHeight=${innerHeight})`,
  ).toBeLessThanOrEqual(innerHeight + 2);

  for (const { label, locator } of locators) {
    await expect(locator, `${label} should be visible`).toBeVisible();
    const box = await locator.boundingBox();
    expect(box, `${label} should have a bounding box`).not.toBeNull();
    expect(box!.y, `${label} top should be >= 0`).toBeGreaterThanOrEqual(-1);
    expect(
      box!.y + box!.height,
      `${label} bottom (${box!.y + box!.height}) should fit inside viewport height (${innerHeight})`,
    ).toBeLessThanOrEqual(innerHeight + 2);
    expect(
      box!.x + box!.width,
      `${label} right (${box!.x + box!.width}) should fit inside viewport width (${innerWidth})`,
    ).toBeLessThanOrEqual(innerWidth + 2);
  }
}

async function replaceCodeMirrorText(page: Page, nextText: string): Promise<void> {
  const cmContent = page.getByTestId('python-editor').locator('.cm-content');
  await cmContent.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.insertText(nextText);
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
  test('Test 1 — Android Install App Button (Fallback Guide + Native beforeinstallprompt)', async ({
    page,
  }, testInfo) => {
    const isMobileProject = testInfo.project.name.startsWith('mobile');
    const { pageErrors, consoleErrors } = attachRuntimeErrorCollectors(page);

    await page.goto('/');
    const installBtn = page.getByTestId('install-pwa-btn');
    await expect(installBtn).toBeVisible();
    const box = await installBtn.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(44);

    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    // 1. Before native beforeinstallprompt fires -> opens clean Android/iOS install guide modal
    await installBtn.click();
    const installModal = page.getByTestId('install-app-modal');
    await expect(installModal).toBeVisible();
    await expect(installModal.getByText(/Install app/i).first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(installModal).toBeHidden();

    // 2. When Android Chrome fires beforeinstallprompt -> tapping Install App invokes native prompt
    await page.evaluate(() => {
      const evt = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
        prompt: () => Promise<void>;
        userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
      };
      (window as unknown as { __nativeInstallPromptCalled?: boolean }).__nativeInstallPromptCalled =
        false;
      evt.prompt = async () => {
        (
          window as unknown as { __nativeInstallPromptCalled?: boolean }
        ).__nativeInstallPromptCalled = true;
      };
      evt.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });
      window.dispatchEvent(evt);
    });

    await installBtn.click();
    const promptCalled = await page.evaluate(
      () =>
        (window as unknown as { __nativeInstallPromptCalled?: boolean })
          .__nativeInstallPromptCalled === true,
    );
    expect(promptCalled).toBe(true);
    await expect(page.getByText('Interview Coach installed!')).toBeVisible();

    // 3. Once appinstalled fires, Install App banner hides automatically
    await page.evaluate(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    await expect(installBtn).toHaveCount(0);

    expect(pageErrors, `Unexpected page errors: ${pageErrors.join('; ')}`).toEqual([]);
    expect(
      consoleErrors,
      `Unexpected console errors: ${consoleErrors.join('; ')}`,
    ).toEqual([]);
  });

  test('Test 2 — Full Coding Exercise E2E Cycle (Viewport-Fit Pad, Check -> Plain-English Corrections, Guided Follow-Up Drills, Persistence, Settings Export)', async ({
    page,
  }, testInfo) => {
    const isMobileProject = testInfo.project.name.startsWith('mobile');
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
    await expect(page.locator('body')).not.toContainText(
      /plain[- ]english|simple[- ]english|not brand names|zero jargon/i,
    );

    // Ask a clarifying question on the coding problem before starting timer (spoiler-free!)
    // Regression #22: quick-clarify pills must fit inside their button boxes with zero clipping or overlap
    const codingPills = page.locator('button[data-testid^="coding-question-quick-clarify-"]');
    const pillBoxes: Array<{ x: number; y: number; width: number; height: number }> = [];
    for (let i = 0; i < (await codingPills.count()); i += 1) {
      const pill = codingPills.nth(i);
      const okFit = await pill.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
      expect(okFit, `Coding quick-clarify pill ${i} text must not overflow its box`).toBe(true);
      const b = await pill.boundingBox();
      expect(b).not.toBeNull();
      expect(b!.height).toBeGreaterThanOrEqual(44);
      for (const prev of pillBoxes) {
        const overlaps = !(
          b!.x + b!.width <= prev.x + 1 ||
          prev.x + prev.width <= b!.x + 1 ||
          b!.y + b!.height <= prev.y + 1 ||
          prev.y + prev.height <= b!.y + 1
        );
        expect(overlaps, `Coding quick-clarify pills must not collide`).toBe(false);
      }
      pillBoxes.push(b!);
    }

    await page
      .getByTestId('coding-question-clarify-input')
      .fill('What input size and speed limits should I target?');
    await page.getByTestId('coding-question-clarify-ask-btn').click();
    const codingClarifyLog = page.getByTestId('coding-question-clarify-log');
    await expect(codingClarifyLog).toBeVisible();
    await expect(codingClarifyLog).toContainText('Interviewer:');
    await expect(codingClarifyLog).not.toContainText('class InMemoryKVStore');

    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    // 3. Start 30-Min Coding Sprint -> Phase 2 Viewport-Fit Coding Pad
    await startSprintBtn.click();
    const timerDisplay = page.getByTestId('timer-display');
    await expect(timerDisplay).toBeVisible();
    await expect(timerDisplay).toHaveText(/^(30:00|29:[45]\d)$/);

    // Regression #21: Hints button in Sprint Prompt pane must NEVER be crushed to 2px height & must open cleanly
    if (isMobileProject) {
      await page.getByTestId('sprint-tab-prompt').click();
    }
    const hintsBtn = page.getByRole('button', { name: /Need a Nudge\?/i });
    await hintsBtn.scrollIntoViewIfNeeded();
    await expect(hintsBtn).toBeVisible();
    const hintsBox = await hintsBtn.boundingBox();
    expect(hintsBox).not.toBeNull();
    expect(hintsBox!.height, 'Hints button must not be crushed in flex column (#21)').toBeGreaterThanOrEqual(44);
    await hintsBtn.click();
    await expect(page.getByText('Hint 1:')).toBeVisible();
    if (isMobileProject) {
      await page.getByTestId('sprint-tab-code').click();
    }

    const editor = page.getByTestId('python-editor');
    const toolbar = page.getByTestId('quick-key-toolbar');
    const checkBtn = page.getByTestId('check-code-btn');

    // Verify coding pad, Quick-Key Toolbar, and Check button fit 100% inside the screen!
    await expectFitsViewportStrictly(page, [
      { label: 'Check button', locator: checkBtn },
      { label: 'Python editor', locator: editor },
      { label: 'Quick-Key Toolbar', locator: toolbar },
    ]);

    // 4. Tap QuickKeyToolbar keys (: and ()) + long wrapped comment, verify zero overflow
    await toolbar.locator('button[data-quick-key=":"]').click();
    await toolbar.locator('button[data-quick-key="()"]').click();
    await expect(editor.locator('.cm-content')).toContainText(':()');

    // Type intentional Python syntax slip + long line to verify:
    // (a) pad still fits screen cleanly, (b) Check explains correction calmly without raw "Python Syntax Error"
    await replaceCodeMirrorText(
      page,
      `# ${'long_identifier_name_'.repeat(6)}\ndef broken_fn(x\n    return x\n`,
    );

    await expectFitsViewportStrictly(page, [
      { label: 'Check button (after long line)', locator: checkBtn },
      { label: 'Python editor (after long line)', locator: editor },
      { label: 'Quick-Key Toolbar (after long line)', locator: toolbar },
    ]);

    // 5. Tap Check -> Phase 3 Calm Corrections & Explanations (NEVER raw "Python Syntax Error")
    await checkBtn.click();
    const correctionsPanel = page.getByTestId('corrections-panel');
    await expect(correctionsPanel).toBeVisible({ timeout: 55_000 });
    await expect(correctionsPanel).toContainText(/Close the open '\('/i);
    await expect(correctionsPanel).toContainText('def broken_fn(x):');
    await expect(page.getByText('Python Syntax Error')).toHaveCount(0);

    // Visual DS Trace + Python 3 Perfect Solution visible & synced
    await expect(
      page.getByRole('heading', { name: 'Python 3 Perfect Solution' }),
    ).toBeVisible();
    const traceSection = page.getByTestId('data-structure-trace');
    await expect(traceSection).toBeVisible();
    await expect(traceSection.locator('svg').first()).toBeVisible();

    const stepCounter = page.getByTestId('trace-step-counter');
    await expect(stepCounter).toHaveText(/^Step 1 of [2-9]\d*$/);
    await page.getByRole('button', { name: 'Next step' }).click();
    await expect(stepCounter).toHaveText(/^Step 2 of [2-9]\d*$/);
    await page.getByRole('button', { name: 'Previous step' }).click();
    await expect(stepCounter).toHaveText(/^Step 1 of [2-9]\d*$/);

    // Zero-key fallback Copy Correction Prompt must always be present
    await expect(
      page.getByRole('button', { name: 'Copy Correction Prompt' }),
    ).toBeVisible();

    // 6. Verify Perfect Solution code is visible, then Edit & Re-Check with the clean passing solution -> All checks passed!
    await expect(
      page.getByLabel('Python 3 perfect solution'),
    ).toContainText('class InMemoryKVStore');

    await page.getByRole('button', { name: 'Edit & Re-Check Code' }).click();
    await expect(checkBtn).toBeVisible();
    await replaceCodeMirrorText(page, DAY1_PERFECT_PYTHON);
    await checkBtn.click();

    await expect(correctionsPanel).toBeVisible({ timeout: 30_000 });
    await expect(correctionsPanel).toContainText(/All \d+ of \d+ checks passed/i);

    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    // 7. Tap Start Follow-Up Drills -> Phase 4 Guided Follow-Up 1 -> Viewport-Fit Pad -> Check -> Next Follow-Up 2
    const startFollowUpsBtn = page.getByTestId('start-followups-btn');
    await expect(startFollowUpsBtn).toBeVisible();
    await startFollowUpsBtn.click();

    // Verify Twist badge wraps cleanly inside mobile viewport (Issue #8 regression)
    const twistBadge = page.locator('.badge-wrap', { hasText: /Twist:/i }).first();
    await expect(twistBadge).toBeVisible();
    const twistBox = await twistBadge.boundingBox();
    const vpWidth = await page.evaluate(() => window.innerWidth);
    expect(twistBox).not.toBeNull();
    expect(twistBox!.x + twistBox!.width).toBeLessThanOrEqual(vpWidth + 1);

    if (isMobileProject) {
      const writeCodeBtn = page.getByTestId('write-followup-code-btn');
      await expect(writeCodeBtn).toBeVisible();
      await writeCodeBtn.click();
    }

    const drillCheckBtn = page.getByTestId('check-drill-btn');
    await expectFitsViewportStrictly(page, [
      { label: 'Follow-Up Check button', locator: drillCheckBtn },
      { label: 'Follow-Up Python editor', locator: page.getByTestId('python-editor') },
      { label: 'Follow-Up Quick-Key Toolbar', locator: page.getByTestId('quick-key-toolbar') },
    ]);

    // Tap Check on Follow-Up 1 -> plain-English corrections (accurate follow-up copy!) + Perfect Follow-Up Solution
    await drillCheckBtn.click();
    const drillCorrections = page.getByTestId('drill-corrections-panel');
    await expect(drillCorrections).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Python Syntax Error')).toHaveCount(0);
    await expect(drillCorrections).not.toContainText(/data structure drawing|jump into the follow-up drills/i);
    await expect(
      page.getByRole('heading', { name: 'Perfect Follow-Up Solution (Python 3)' }),
    ).toBeVisible();

    const nextFollowUpBtn = page.getByTestId('next-followup-btn');
    await expect(nextFollowUpBtn).toBeVisible();
    await nextFollowUpBtn.click();
    await expect(page.getByText(/Follow-Up 2 of 3/i).first()).toBeVisible();

    // 8. Return to Solution -> Dashboard & reload -> verify localStorage persistence & honest 0/150 mastered count on stub drill
    await page.getByRole('button', { name: /Solution/i }).first().click();
    await page.getByRole('button', { name: 'Dashboard' }).click();
    await expect(page.getByText('1/60')).toBeVisible();
    await expect(page.getByText('0/150')).toBeVisible();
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

    // 9. Open Settings modal -> verify Gemini controls, secret-excluding JSON Export, Escape close
    await page.getByTestId('open-settings-btn').click();
    const modal = page.getByTestId('settings-modal');
    await expect(modal).toBeVisible();

    const apiKeyInput = modal.locator('#gemini-api-key-input');
    const modelSelect = modal.locator('#gemini-model-select');
    await expect(apiKeyInput).toBeVisible();
    await expect(modelSelect).toBeVisible();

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

    await modal.getByRole('button', { name: 'Clear Key' }).click();
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();

    expect(pageErrors, `Unexpected page errors: ${pageErrors.join('; ')}`).toEqual([]);
    expect(
      consoleErrors,
      `Unexpected console errors: ${consoleErrors.join('; ')}`,
    ).toEqual([]);
  });

  test('Test 3 — Full Guided System Design Studio E2E Cycle (Clarify Q&A, Tap-to-Build Live Whiteboard, Staff+ Probes, Step-by-Step Reference Architecture & Diff)', async ({
    page,
  }, testInfo) => {
    const isMobileProject = testInfo.project.name.startsWith('mobile');
    const { pageErrors, consoleErrors } = attachRuntimeErrorCollectors(page);

    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'The Interview Training App' }),
    ).toBeVisible();
    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    await page.getByTestId('open-design-cta').click();

    // Phase 1: Question First (zero spoilers, zero meta-English notes)
    const startDesignBtn = page.getByTestId('start-design-sprint');
    await expect(startDesignBtn).toBeVisible();
    await expect(page.getByTestId('design-rubric')).toHaveCount(0);
    await expect(page.getByTestId('progressive-architecture')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(
      /plain[- ]english|simple[- ]english|not brand names|zero jargon/i,
    );
    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    // Enter Guided Design Studio -> Step 1: Clarify & Scope
    await startDesignBtn.click();
    const timerDisplay = page.getByTestId('design-timer-display');
    await expect(timerDisplay).toBeVisible();
    await expect(timerDisplay).toHaveText(/^(30:00|29:[45]\d)$/);

    // Persistent Design Question must remain visible after starting exercise!
    const questionReminder = page.getByTestId('design-question-reminder');
    await expect(questionReminder).toBeVisible();
    await expect(page.getByTestId('design-question-prompt')).toBeVisible();
    await page.getByTestId('toggle-design-question-btn').click();
    await expect(page.getByTestId('design-question-prompt')).toHaveCount(0);
    await page.getByTestId('toggle-design-question-btn').click();
    await expect(page.getByTestId('design-question-prompt')).toBeVisible();

    // Tap suggested clarifying questions AND ask a custom clarifying question
    await page.getByTestId('clarify-question-0').click();
    await expect(page.getByTestId('clarify-answer-0')).toBeVisible();
    await page.getByTestId('clarify-question-1').click();
    await expect(page.getByTestId('clarify-answer-1')).toBeVisible();
    await page.getByTestId('clarify-question-2').click();
    await expect(page.getByTestId('clarify-answer-2')).toBeVisible();

    await page
      .getByTestId('design-step1-clarify-input')
      .fill('What happens if a core safety check slows down?');
    await page.getByTestId('design-step1-clarify-ask-btn').click();
    const designClarifyLog = page.getByTestId('design-step1-clarify-log');
    await expect(designClarifyLog).toBeVisible();
    await expect(designClarifyLog).toContainText('Interviewer:');

    const scopeBox = page.getByTestId('design-scope-textarea');
    await expect(scopeBox).toBeVisible();
    const scopeRect = await scopeBox.boundingBox();
    expect(scopeRect).not.toBeNull();
    expect(scopeRect!.height).toBeGreaterThanOrEqual(110);
    if (isMobileProject) {
      const vpWidth = await page.evaluate(() => window.innerWidth);
      expect(scopeRect!.width).toBeGreaterThanOrEqual(vpWidth * 0.8);
    }

    await scopeBox.fill(
      'Peak 120k RPS with strict 25ms p99 latency budget. High-risk safety policies fail closed while low-risk routes fail open with async audit.',
    );
    await page.getByTestId('check-scope-btn').click();
    await expect(page.getByTestId('scope-feedback-panel')).toBeVisible();
    const gotoWbBtn = page.getByTestId('goto-whiteboard-btn');
    await expect(gotoWbBtn).toBeVisible();
    expect(
      await gotoWbBtn.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      'goto-whiteboard-btn label must not overflow its button box',
    ).toBe(true);
    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    // Step 2: Interactive Whiteboard — Question stays visible + explicit choose guide + right & wrong discussion
    await gotoWbBtn.click();
    await expect(page.getByTestId('design-question-reminder')).toBeVisible();
    await expect(page.getByTestId('design-question-prompt')).toBeVisible();
    await expect(page.getByTestId('live-whiteboard-empty')).toBeVisible();
    await expect(page.getByTestId('whiteboard-choose-guide')).toContainText(
      /Pick selectively|should not be chosen/i,
    );
    await expect(page.locator('body')).not.toContainText(
      /plain[- ]english|simple[- ]english|not brand names|zero jargon/i,
    );

    const palette = page.getByTestId('component-palette');
    const distractorBtns = palette.locator('button[data-testid^="palette-btn-distractor_"]');
    const refBtns = palette.locator(
      'button[data-testid^="palette-btn-"]:not([data-testid^="palette-btn-distractor_"])',
    );
    expect(await distractorBtns.count()).toBe(3);
    expect(await refBtns.count()).toBeGreaterThanOrEqual(4);

    // Choose 3 right pieces + 2 wrong pieces so we verify BOTH right & wrong discussion + smart skip!
    await refBtns.nth(0).click();
    await refBtns.nth(1).click();
    await refBtns.nth(2).click();
    await distractorBtns.nth(0).click();
    await distractorBtns.nth(1).click();

    const liveBoard = page.getByTestId('live-whiteboard-diagram');
    await expect(liveBoard).toBeVisible();
    expect(await liveBoard.locator('[data-arch-node]').count()).toBeGreaterThanOrEqual(5);
    expect(await liveBoard.locator('svg path').count()).toBeGreaterThan(0);

    // Verify generous expandable Flow explanation textarea
    const flowTextarea = page.getByTestId('design-flow-textarea');
    const flowRect = await flowTextarea.boundingBox();
    expect(flowRect).not.toBeNull();
    expect(flowRect!.height).toBeGreaterThanOrEqual(110);

    await page.getByTestId('toggle-expand-composer').click();
    const expandedRect = await flowTextarea.boundingBox();
    expect(expandedRect).not.toBeNull();
    expect(expandedRect!.height).toBeGreaterThanOrEqual(220);
    await page.getByTestId('toggle-expand-composer').click();

    await flowTextarea.fill(
      'Entry Guard -> Safety Scorer -> Background Audit Queue. Define Python @dataclass SafetyDecision with policy_version and audit trace.',
    );
    await page.getByTestId('check-architecture-btn').click();
    await expect(page.getByTestId('architecture-critique-panel')).toBeVisible();
    await expect(page.getByTestId('critique-right-selections')).toBeVisible();
    await expect(page.getByTestId('critique-wrong-selections')).toBeVisible();
    await expect(page.getByTestId('critique-skipped-traps')).toBeVisible();

    // Remove 1 wrong choice via 1-tap Remove button (keep the 2nd wrong choice to verify Phase 3 diff too)
    const removeWrongBtns = page.locator('button[data-testid^="remove-wrong-"]');
    expect(await removeWrongBtns.count()).toBe(2);
    await removeWrongBtns.first().click();
    expect(await removeWrongBtns.count()).toBe(1);

    const gotoDdBtn = page.getByTestId('goto-deep-dive-btn');
    await expect(gotoDdBtn).toBeVisible();
    expect(
      await gotoDdBtn.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      'goto-deep-dive-btn label must not overflow its button box',
    ).toBe(true);
    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    // Step 3: Failure Modes & Trade-Off Deep Dives — Question stays visible & zero meta-English notes
    await gotoDdBtn.click();
    await expect(page.getByTestId('design-question-reminder')).toBeVisible();
    await expect(page.getByTestId('design-question-prompt')).toBeVisible();
    await expect(page.locator('body')).not.toContainText(
      /plain[- ]english|simple[- ]english|not brand names|zero jargon/i,
    );

    // Verify zero mid-word ellipsis truncation across all 6 strategy options
    const allProbeOptTexts = await page
      .locator('button[data-testid^="probe-"][data-strong]')
      .allInnerTexts();
    expect(allProbeOptTexts).toHaveLength(6);
    for (const txt of allProbeOptTexts) {
      expect(txt.trim().endsWith('…'), `Truncated probe option: ${txt}`).toBe(false);
    }

    await page.locator('[data-testid^="probe-0-opt-"][data-strong="true"]').first().click();
    await page.getByTestId('probe-defense-0').fill(
      'Keying the decision cache by policy_version adds a brief cold-cache miss trade-off on rollouts, mitigated by shadow pre-warming.',
    );
    await page.getByTestId('check-probe-0').click();
    await expect(page.getByTestId('probe-feedback-0')).toBeVisible();

    await page.locator('[data-testid^="probe-1-opt-"][data-strong="true"]').first().click();
    await page.getByTestId('probe-defense-1').fill(
      'Overlapping 2k-token chunking adds ~15% redundant GPU compute trade-off, mitigated by bounded micro-batching and early abort.',
    );
    await page.getByTestId('check-probe-1').click();
    await expect(page.getByTestId('probe-feedback-1')).toBeVisible();

    const finishBtn = page.getByTestId('finish-design-studio-btn');
    expect(
      await finishBtn.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      'finish-design-studio-btn label must not overflow its button box',
    ).toBe(true);

    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    // Phase 3: Step-by-Step Progressive Reference Architecture + Whiteboard Diff + Python APIs + Drills
    await finishBtn.click();
    await expect(page.getByTestId('design-solution-question-reminder')).toBeVisible();
    await expect(page.getByTestId('diff-wrong-selections')).toBeVisible();
    await expect(page.locator('body')).not.toContainText(
      /plain[- ]english|simple[- ]english|not brand names|zero jargon/i,
    );

    const progArch = page.getByTestId('progressive-architecture');
    await expect(progArch).toBeVisible();
    const archCounter = page.getByTestId('arch-step-counter');
    await expect(archCounter).toHaveText(/^Step 1 of [2-9]$/);
    const step1Nodes = await progArch.locator('[data-arch-node]').count();
    await page.getByRole('button', { name: 'Next architecture layer' }).click();
    await expect(archCounter).toHaveText(/^Step 2 of [2-9]$/);
    const step2Nodes = await progArch.locator('[data-arch-node]').count();
    expect(step2Nodes).toBeGreaterThan(step1Nodes);

    // Step to final full layer and verify ZERO truncated SVG text, readable font scale, and ZERO badge-box collisions
    const nextLayerBtn = page.getByRole('button', { name: 'Next architecture layer' });
    while (await nextLayerBtn.isEnabled()) {
      await nextLayerBtn.click();
    }
    const diagSvg = progArch.getByTestId('architecture-diagram').locator('svg').first();
    const diagAudit = await diagSvg.evaluate((svg) => {
      const texts = Array.from(svg.querySelectorAll('text')).map((t) => t.textContent ?? '');
      const truncated = texts.filter((t) => t.includes('…'));
      const nodeRects = Array.from(svg.querySelectorAll('[data-arch-node] > rect')).map((r) =>
        r.getBoundingClientRect(),
      );
      const badgeRects = Array.from(svg.querySelectorAll('[data-arch-edge-badge]')).map((g) =>
        g.getBoundingClientRect(),
      );
      let collisions = 0;
      for (const b of badgeRects) {
        for (const n of nodeRects) {
          const overlaps = !(
            b.right <= n.left + 1 ||
            n.right <= b.left + 1 ||
            b.bottom <= n.top + 1 ||
            n.bottom <= b.top + 1
          );
          if (overlaps) collisions += 1;
        }
      }
      const vb = svg.viewBox.baseVal;
      const svgRect = svg.getBoundingClientRect();
      const scale = vb && vb.width > 0 ? svgRect.width / vb.width : 1;
      const nodeFontSizes = Array.from(svg.querySelectorAll('[data-arch-node] text')).map((t) => {
        const fs = parseFloat(t.getAttribute('font-size') || '12');
        return fs * scale;
      });
      const minRenderedFontPx = nodeFontSizes.length ? Math.min(...nodeFontSizes) : 0;
      return { truncated, collisions, minRenderedFontPx, nodeCount: nodeRects.length, badgeCount: badgeRects.length };
    });
    expect(diagAudit.nodeCount).toBeGreaterThanOrEqual(4);
    expect(diagAudit.truncated, `Truncated SVG labels: ${diagAudit.truncated.join(', ')}`).toEqual([]);
    expect(diagAudit.collisions, 'Edge step badges must never collide with node boxes').toBe(0);
    expect(diagAudit.minRenderedFontPx).toBeGreaterThanOrEqual(8.5);
    await expect(progArch.getByTestId('arch-flow-legend')).toBeVisible();

    const diffCard = page.getByTestId('whiteboard-diff-card');
    await expect(diffCard).toBeVisible();
    await expect(page.getByTestId('candidate-final-whiteboard')).toBeVisible();

    const rubric = page.getByTestId('design-rubric');
    await expect(rubric).toBeVisible();
    await expect(rubric.getByText(/Criteria Hit/)).toBeVisible();
    expect(await rubric.locator('input[type="checkbox"]').count()).toBeGreaterThan(0);

    await expect(
      page.getByLabel('Reference Python API and data schema'),
    ).toBeVisible();

    await expect(
      page.getByRole('heading', {
        name: /Reinforce This Pattern: 2 Similar Design Drills/i,
      }),
    ).toBeVisible();

    const designTwistBadge = page.locator('.badge-wrap', { hasText: /Twist:/i }).first();
    await expect(designTwistBadge).toBeVisible();
    const dtBox = await designTwistBadge.boundingBox();
    const innerW = await page.evaluate(() => window.innerWidth);
    expect(dtBox).not.toBeNull();
    expect(dtBox!.x + dtBox!.width).toBeLessThanOrEqual(innerW + 1);

    await page.getByRole('button', { name: 'Reveal Drill Answer' }).first().click();
    await expect(page.getByText('Drill Reference Answer').first()).toBeVisible();
    await expect(page.getByText('Key Trade-Offs:').first()).toBeVisible();

    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    expect(pageErrors, `Unexpected page errors: ${pageErrors.join('; ')}`).toEqual([]);
    expect(
      consoleErrors,
      `Unexpected console errors: ${consoleErrors.join('; ')}`,
    ).toEqual([]);
  });

  test('Test 4 — Progress Durability & Recovery (Quick Restore Days 1-4, IndexedDB Recovery After localStorage Clear, #sync= Transfer & Backup Code)', async ({
    page,
  }, testInfo) => {
    const isMobileProject = testInfo.project.name.startsWith('mobile');
    const { pageErrors, consoleErrors } = attachRuntimeErrorCollectors(page);

    await page.goto('/');
    await expect(page.getByText('Day 1 of 30')).toBeVisible();
    await expect(page.getByText('0/60')).toBeVisible();

    // 1. Dashboard shows calm "Restore Progress" shortcut when 0 sessions are done
    const restoreBtn = page.getByTestId('dashboard-restore-progress-btn');
    await expect(restoreBtn).toBeVisible();
    await restoreBtn.click();

    const modal = page.getByTestId('settings-modal');
    await expect(modal).toBeVisible();
    await expect(modal.getByTestId('restore-days-section')).toBeVisible();

    // Mark Days 1-4 complete -> advances cleanly to Day 5 of 30 (8/60 core sessions, 4-day streak)
    await modal.getByTestId('restore-through-day-select').selectOption('4');
    await modal.getByTestId('mark-days-done-btn').click();
    await expect(modal.getByTestId('restore-days-feedback')).toContainText(
      /Marked Days 1–4 complete and moved you to Day 5/i,
    );

    // Grab backup code for transfer & paste tests (verifying secret non-leakage too!)
    const secretSentinel = 'AIzaSyNEVER_LEAK_IN_BACKUP_CODE_777';
    await modal.locator('#gemini-api-key-input').fill(secretSentinel);
    await modal.getByRole('button', { name: 'Save Settings' }).click();

    // Verify individual day picker opens cleanly and shows Day 4 Coding/Design checked
    await modal.getByTestId('toggle-individual-days-btn').click();
    await expect(modal.getByTestId('toggle-day-4-coding')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(modal.getByTestId('toggle-day-5-coding')).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    // Close modal -> verify Dashboard updated and "Restore Progress" row hides automatically
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    await expect(page.getByText('Day 5 of 30')).toBeVisible();
    await expect(page.getByText('8/60')).toBeVisible();
    await expect(page.getByText('4-day')).toBeVisible();
    await expect(page.getByTestId('dashboard-restore-progress-btn')).toHaveCount(0);

    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    // 2. Real IndexedDB Durability Proof: wipe localStorage completely & reload -> auto-recovers Days 1-4!
    await page.waitForTimeout(250);
    await page.evaluate(() => {
      window.localStorage.removeItem('interview_coach_state_v1');
    });
    await page.reload();
    await expect(page.getByText('Day 5 of 30')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('8/60')).toBeVisible();
    await expect(page.getByText('4-day')).toBeVisible();

    // Verify localStorage was healed automatically from IndexedDB
    const healedRaw = await page.evaluate(() =>
      window.localStorage.getItem('interview_coach_state_v1'),
    );
    expect(healedRaw).toBeTruthy();
    expect(healedRaw!).toContain('"activeDay":5');

    // Construct an IC1: transfer token directly from healed progress to test #sync= URL transfer & Paste Code
    const backupCode = await page.evaluate(() => {
      const raw = window.localStorage.getItem('interview_coach_state_v1')!;
      const payload = {
        app: 'interview-coach',
        schemaVersion: 1,
        exportedAtIso: new Date().toISOString(),
        progress: JSON.parse(raw),
      };
      const bytes = new TextEncoder().encode(JSON.stringify(payload));
      let bin = '';
      for (const b of bytes) bin += String.fromCharCode(b);
      return (
        'IC1:' +
        btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
      );
    });
    expect(backupCode).not.toContain(secretSentinel);

    // 3. Explicit Reset clears BOTH localStorage and IndexedDB cleanly
    await page.getByTestId('open-settings-btn').click();
    await modal.getByRole('button', { name: 'Reset All 30-Day Progress' }).click();
    await modal.getByRole('button', { name: 'Yes, Reset Progress' }).click();
    await page.waitForTimeout(250);
    await page.reload();
    await expect(page.getByText('Day 1 of 30')).toBeVisible();
    await expect(page.getByText('0/60')).toBeVisible();

    // 4. Cross-Origin #sync=IC1:... URL Transfer: auto-restores & strips hash from URL
    await page.goto(`/#sync=${backupCode}`);
    await expect(page.getByText('Day 5 of 30')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('8/60', { exact: true })).toBeVisible();
    await expect(page.getByText(/Progress moved over \(8\/60 done\)/i)).toBeVisible();
    const hashAfterSync = await page.evaluate(() => window.location.hash);
    expect(hashAfterSync).toBe('');

    // 5. Paste Backup Code in Settings Modal restores cleanly after reset
    await page.getByTestId('open-settings-btn').click();
    await modal.getByRole('button', { name: 'Reset All 30-Day Progress' }).click();
    await modal.getByRole('button', { name: 'Yes, Reset Progress' }).click();
    await expect(modal.getByTestId('restore-days-section')).toContainText('0/60 done');

    await modal.getByTestId('paste-progress-code-input').fill(backupCode);
    await modal.getByTestId('apply-progress-code-btn').click();
    await expect(modal.getByTestId('backup-feedback')).toContainText(
      /Progress restored & merged \(8\/60 core sessions, Day 5\)/i,
    );
    await page.keyboard.press('Escape');
    await expect(page.getByText('Day 5 of 30')).toBeVisible();
    await expect(page.getByText('8/60', { exact: true })).toBeVisible();

    expect(pageErrors, `Unexpected page errors: ${pageErrors.join('; ')}`).toEqual([]);
    expect(
      consoleErrors,
      `Unexpected console errors: ${consoleErrors.join('; ')}`,
    ).toEqual([]);
  });
});

