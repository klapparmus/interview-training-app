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

    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    // 3. Start 30-Min Coding Sprint -> Phase 2 Viewport-Fit Coding Pad
    await startSprintBtn.click();
    const timerDisplay = page.getByTestId('timer-display');
    await expect(timerDisplay).toBeVisible();
    await expect(timerDisplay).toHaveText(/^(30:00|29:[45]\d)$/);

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

  test('Test 3 — Full Conversational System Design Exercise E2E Cycle (3-Phase UX, 4-Stage Chat, Rubric, Architecture SVG, 2 Drills)', async ({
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

    const startDesignBtn = page.getByTestId('start-design-sprint');
    await expect(startDesignBtn).toBeVisible();
    await expect(page.getByTestId('design-rubric')).toHaveCount(0);
    await expect(page.getByTestId('architecture-diagram')).toHaveCount(0);
    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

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

    // Bigger full-width Design Answer Box (default >=110px tall, >=85% width on mobile, Expand Box >=220px tall)
    const textarea = page.getByTestId('design-answer-textarea');
    await expect(textarea).toBeVisible();
    const defaultBox = await textarea.boundingBox();
    expect(defaultBox).not.toBeNull();
    expect(defaultBox!.height).toBeGreaterThanOrEqual(110);
    if (isMobileProject) {
      const vpWidth = await page.evaluate(() => window.innerWidth);
      expect(defaultBox!.width).toBeGreaterThanOrEqual(vpWidth * 0.85);
    }

    const expandToggle = page.getByTestId('toggle-expand-composer');
    await expandToggle.click();
    const expandedBox = await textarea.boundingBox();
    expect(expandedBox).not.toBeNull();
    expect(expandedBox!.height).toBeGreaterThanOrEqual(220);
    await expandToggle.click();

    const composer = page.locator('.design-composer-wrap');
    const firstQuickChip = composer.locator('.scroll-strip button').first();
    await expect(firstQuickChip).toBeVisible();
    await firstQuickChip.click();

    const seededText = await textarea.inputValue();
    expect(seededText.trim().length).toBeGreaterThan(0);

    await textarea.fill(
      `${seededText}\nTarget 50k QPS peak with p99 latency < 40ms. I would run fast deterministic safety pre-filtering and token-bucket rate limiting at the edge before invoking heavyweight classifiers, using Redis counters and fail-closed defaults for high-risk traffic.`,
    );
    await page.getByTestId('send-design-reply').click();

    await expect(candidateBubbles).toHaveCount(1);
    await expect(interviewerBubbles).toHaveCount(2);

    // Live Interviewer Whiteboard Diagram drawn directly inside chat showing how candidate's components connect!
    const liveChatDiagram = page.getByTestId('interviewer-live-diagram').first();
    await expect(liveChatDiagram).toBeVisible();
    await expect(liveChatDiagram.locator('svg')).toBeVisible();
    expect(await liveChatDiagram.locator('[data-arch-node]').count()).toBeGreaterThanOrEqual(3);
    expect(await liveChatDiagram.locator('svg path').count()).toBeGreaterThan(0);

    await textarea.fill(
      'For high-level APIs and schema, I would define Python @dataclass contracts for EvalRequest and PolicyVerdict, route synchronous low-latency safety checks through gRPC workers, fan out audit logs asynchronously via Kafka into Postgres/ClickHouse, and isolate noisy tenants with per-org quotas and circuit breakers.',
    );
    await page.getByTestId('send-design-reply').click();

    await expect(candidateBubbles).toHaveCount(2);
    await expect(interviewerBubbles).toHaveCount(3);
    // Updated diagram highlights newly added components
    const latestChatDiagram = page.getByTestId('interviewer-live-diagram').last();
    await expect(latestChatDiagram).toBeVisible();
    expect(await latestChatDiagram.locator('[data-highlighted="true"]').count()).toBeGreaterThan(0);

    // Flip to dedicated Live Diagram tab & verify full-width whiteboard
    const whiteboardTab = page.getByTestId('design-view-whiteboard');
    await expect(whiteboardTab).toContainText(/Live Diagram \(\d+\)/);
    await whiteboardTab.click();
    const fullWhiteboard = page.getByTestId('live-whiteboard-diagram');
    await expect(fullWhiteboard).toBeVisible();
    expect(await fullWhiteboard.locator('[data-arch-node]').count()).toBeGreaterThanOrEqual(5);

    if (isMobileProject) {
      await expectNoHorizontalOverflow(page);
    }

    await page.getByTestId('submit-design-early').click();

    const rubric = page.getByTestId('design-rubric');
    await expect(rubric).toBeVisible();
    await expect(rubric.getByText(/Criteria Hit/)).toBeVisible();
    expect(await rubric.locator('input[type="checkbox"]').count()).toBeGreaterThan(0);

    // Candidate's live whiteboard + Reference Architecture both shown for comparison
    const candidateFinalBoard = page.getByTestId('candidate-final-whiteboard');
    await expect(candidateFinalBoard).toBeVisible();
    expect(await candidateFinalBoard.locator('[data-arch-node]').count()).toBeGreaterThanOrEqual(5);

    const archDiagram = page.getByTestId('architecture-diagram');
    await expect(archDiagram).toBeVisible();
    await expect(archDiagram.locator('svg')).toBeVisible();
    expect(await archDiagram.locator('[data-arch-node]').count()).toBeGreaterThan(0);
    expect(await archDiagram.locator('svg path').count()).toBeGreaterThan(0);

    await expect(
      page.getByLabel('Reference Python API and data schema'),
    ).toBeVisible();

    await expect(
      page.getByRole('heading', {
        name: /Reinforce This Pattern: 2 Similar Design Drills/i,
      }),
    ).toBeVisible();

    // Verify Design Drill Twist badge stays strictly inside mobile width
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
});
