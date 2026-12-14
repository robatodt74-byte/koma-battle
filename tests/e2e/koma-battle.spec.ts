import { expect, type Page, test } from '@playwright/test';

function trackRuntimeErrors(page: Page): {
  consoleErrors: string[];
  pageErrors: string[];
} {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  return { consoleErrors, pageErrors };
}

test.describe('風車ベーゴマバトル E2E', () => {
  test('setup interactions, presets, mode switch, settings persistence, and URL share', async ({
    page,
  }) => {
    const errors = trackRuntimeErrors(page);

    await page.goto('/');
    await expect(page.getByTestId('setup-screen')).toBeVisible();

    // Verify no horizontal overflow
    const hasOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    );
    expect(hasOverflow).toBe(false);

    // Pick emoji via palette into P1 slot 0
    await page.getByTestId('slot-input-0-0').click();
    await page.getByTestId('picker-tab-arms').click();
    await page
      .getByTestId('emoji-picker')
      .locator('button[data-emoji="⚔️"]')
      .click();
    await expect(page.getByTestId('slot-input-0-0')).toHaveValue('⚔️');

    // Clear slot 0 -> visually cleared (''), then restore via preset (uniform ring badge appears)
    await page.getByTestId('slot-clear-0-0').click();
    await expect(page.getByTestId('slot-input-0-0')).toHaveValue('');

    await page.getByTestId('preset-0-flame').click();
    await expect(page.getByTestId('slot-input-0-0')).toHaveValue('🔥');
    await expect(page.getByTestId('uniform-badge-0')).toBeVisible();

    // Direct input on P1 slot 1
    const slot1 = page.getByTestId('slot-input-0-1');
    await slot1.fill('⚡🔥');
    await slot1.blur();
    await expect(slot1).toHaveValue('⚡');

    // Mode & difficulty switching
    await page.getByTestId('mode-2p').click();
    await expect(page.getByTestId('player-card-1')).toContainText('PLAYER 2');
    await page.getByTestId('mode-cpu').click();
    await expect(page.getByTestId('player-card-1')).toContainText('CPU');
    await page.getByTestId('diff-hard').click();
    await expect(page.getByTestId('diff-hard')).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Randomize P2
    await page.getByTestId('random-1').click();

    // Open settings, toggle options, verify persistence after reload
    await page.getByTestId('settings-btn').click();
    await expect(page.getByTestId('settings-dialog')).toBeVisible();
    await page.getByTestId('setting-reduced-motion').click();
    await expect(page.locator('html')).toHaveAttribute(
      'data-reduced-motion',
      'true',
    );
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('settings-dialog')).toHaveCount(0);

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute(
      'data-reduced-motion',
      'true',
    );

    // URL share hash loading with multi-codepoint ZWJ/skin-tone/flag emojis
    const p1Hash = ['👨‍👩‍👧', '👍🏽', '🇯🇵', '⚔️', '😁']
      .map(encodeURIComponent)
      .join(',');
    const p2Hash = ['🔥', '🔥', '🔥', '🔥', '😈']
      .map(encodeURIComponent)
      .join(',');
    await page.goto(`/#p1=${p1Hash}&p2=${p2Hash}`);
    await expect(page.getByTestId('slot-input-0-0')).toHaveValue('👨‍👩‍👧');
    await expect(page.getByTestId('slot-input-0-1')).toHaveValue('👍🏽');
    await expect(page.getByTestId('slot-input-0-2')).toHaveValue('🇯🇵');

    // Invalid URL hash falls back safely without errors
    await page.goto('/#p1=bad&p2=');
    await expect(page.getByTestId('setup-screen')).toBeVisible();
    await expect(page.getByTestId('slot-input-0-0')).toBeVisible();

    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test('full flow: setup -> battle -> result -> rematch -> browser back', async ({
    page,
  }) => {
    const errors = trackRuntimeErrors(page);

    await page.goto('/');
    await page.getByTestId('diff-easy').click();
    await page.getByTestId('start-battle').click();

    await expect(page.getByTestId('battle-screen')).toBeVisible();
    await expect(page.getByTestId('battle-canvas')).toBeVisible();

    // Trigger shoot gauge
    const launchBtn = page.getByTestId('launch-trigger');
    await expect(launchBtn).toBeVisible();
    await launchBtn.click();

    // Pause and resume during battle
    const pauseBtn = page.getByTestId('battle-pause');
    await pauseBtn.click();
    await expect(pauseBtn).toHaveAttribute('aria-pressed', 'true');
    await pauseBtn.click();
    await expect(pauseBtn).toHaveAttribute('aria-pressed', 'false');

    // Wait for match to finish naturally and transition to result screen
    await expect(page.getByTestId('result-screen')).toBeVisible({
      timeout: 45_000,
    });
    await expect(page.getByTestId('result-headline')).toBeVisible();

    // Rematch flow
    await page.getByTestId('rematch-btn').click();
    await expect(page.getByTestId('battle-screen')).toBeVisible();
    await expect(page.getByTestId('launch-trigger')).toBeVisible();

    // Browser back returns cleanly to setup and tears down active battle
    await page.goBack();
    await expect(page.getByTestId('setup-screen')).toBeVisible();
    await expect(page.getByTestId('battle-screen')).toHaveCount(0);

    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });
});
