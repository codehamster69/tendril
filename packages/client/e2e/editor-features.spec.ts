import { test, expect, type Page } from '@playwright/test';
import { ready, press } from './game.ts';

async function sandbox(page: Page): Promise<void> {
  await page.goto('/?mode=sandbox');
  await ready(page);
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'paused');
}
const setSource = (page: Page, source: string) => page.evaluate((s) => window.tendril!.editor.setSource(s), source);

test('tick column shows what each line spent, with the costliest line marked', async ({ page }) => {
  await sandbox(page);
  await setSource(page, 'repeat forever:\n    till\n    wait 50\n    move east\n');
  await page.locator('#speed').evaluate((el: HTMLSelectElement) => { el.value = '16'; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await press(page, '#btn-run');
  const hot = page.locator('#editor .cm-tick-gutter .cm-tick-hot');
  await expect(hot).toHaveCount(1);
  await expect(hot).toHaveText(/^\d+$/);
  expect(Number(await hot.textContent())).toBeGreaterThanOrEqual(50);
  await expect(hot).toHaveAttribute('title', /\d+% of all bot ticks/);
  await press(page, '#btn-pause');
  // Editing a line clears its number.
  await page.evaluate(() => window.tendril!.editor.setSource('repeat forever:\n    till\n    wait 51\n    move east\n'));
  await expect(page.locator('#editor .cm-tick-gutter .cm-tick-hot')).toHaveCount(0);
});

test('an unknown name shows its message under the line with a Fix button', async ({ page }) => {
  await sandbox(page);
  await setSource(page, 'repeat forever:\n    till\n    plant carot\n');
  await press(page, '#btn-run');
  const msg = page.locator('#editor .cm-err-line');
  await expect(msg).toContainText("I don't know what `carot` means");
  await msg.locator('.cm-fix-btn').click();
  expect(await page.evaluate(() => window.tendril!.editor.getSource())).toBe('repeat forever:\n    till\n    plant carrot\n');
  await expect(msg).toHaveCount(0);
});

test('editor settings: theme, tick column and tab width persist across a reload', async ({ page }) => {
  await sandbox(page);
  await page.locator('.editor-footer > .ed-settings-btn').click();
  await page.selectOption('#ed-theme', 'field');
  await page.selectOption('#ed-tab', '2');
  await page.uncheck('#ed-ticks');
  await expect(page.locator('#editor')).toHaveAttribute('data-theme', 'field');
  await expect(page.locator('#editor .cm-tick-gutter')).toHaveCount(0);
  await page.reload();
  await ready(page);
  await expect(page.locator('#editor')).toHaveAttribute('data-theme', 'field');
  await expect(page.locator('#editor .cm-tick-gutter')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('tendril.editor.v1'))).toBe('{"theme":"field","tabWidth":2,"tickColumn":false}');
});

test('blocks fold and Ctrl+D adds the next match as another cursor', async ({ page }) => {
  await sandbox(page);
  await setSource(page, 'repeat forever:\n    till\n    wait 5\nmove east\n');
  await page.locator('#editor .cm-foldGutter .cm-gutterElement').nth(1).click();
  await expect(page.locator('#editor .cm-foldPlaceholder')).toHaveCount(1);
  await setSource(page, 'carrot a\ncarrot b\n');
  await page.locator('#editor .cm-content').click();
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('Shift+Control+ArrowRight');
  await page.keyboard.press('Control+d');
  await page.keyboard.type('wheat');
  expect(await page.evaluate(() => window.tendril!.editor.getSource())).toBe('wheat a\nwheat b\n');
});

test('completion hides crops you have not researched, and shows the signature while typing a call', async ({ page }) => {
  await sandbox(page);
  const type = async (text: string) => { await page.evaluate((s) => window.tendril!.editor.setSource(s), ''); await page.locator('#editor .cm-content').focus(); await page.keyboard.type(text); };
  await page.evaluate(() => window.tendril!.editor.setUnlocks(1)); // carrot only
  await type('plant ');
  await page.keyboard.press('Control+Space');
  const options = page.locator('.cm-tooltip-autocomplete li');
  await expect(options.first()).toBeVisible();
  await expect(page.locator('.cm-tooltip-autocomplete li', { hasText: /^carrot/ })).toHaveCount(1);
  await expect(page.locator('.cm-tooltip-autocomplete li', { hasText: /^pumpkin/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  // `unlock` is where a locked name is the point.
  await type('unlock ');
  await page.keyboard.press('Control+Space');
  await expect(page.locator('.cm-tooltip-autocomplete li', { hasText: /^pumpkin/ })).toHaveCount(1);
  await page.keyboard.press('Escape');
  await type('sell carrot, ');
  const help = page.locator('.cm-sprout-sighelp');
  await expect(help).toContainText('sell item, units');
  await expect(help.locator('strong')).toHaveText('units');
  await type('x = 3');
  await expect(help).toHaveCount(0);
});

test('See full program shows the plain code behind tend rules, and only when rules are used', async ({ page }) => {
  await sandbox(page);
  const button = page.locator('#btn-full-program');
  await setSource(page, 'move east\ntill\n');
  await expect(button).toBeHidden();
  await setSource(page, 'tend every tile:\n    when ripe: harvest\n    when empty: plant carrot\n');
  await expect(button).toBeVisible();
  await button.click();
  const code = page.locator('.pk-dialog pre');
  await expect(code).toContainText('go_to');
  await expect(code).toContainText('harvest');
  await page.locator('.pk-dialog').getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('.pk-dialog')).toHaveCount(0);
});

test('lesson 1 starts from a tend program', async ({ page }) => {
  await page.goto('/?mode=campaign&lesson=lesson-1');
  await ready(page);
  const source = await page.evaluate(() => window.tendril!.editor.getSource());
  expect(source).toContain('tend every tile:');
  await expect(page.locator('#btn-full-program')).toBeVisible();
});

test('trace: a selected bot says why, a tile lists its events, a hovered line outlines its tiles', async ({ page }) => {
  await sandbox(page);
  await setSource(page, 'repeat forever:\n    move east\n    till\n    plant carrot\n    move west\n    wait 20\n');
  await page.locator('#speed').evaluate((el: HTMLSelectElement) => { el.value = '16'; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await press(page, '#btn-run');
  await expect(page.locator('#hud-tick')).not.toHaveText('0');
  await page.waitForTimeout(1500);
  await press(page, '#btn-pause');
  await page.getByRole('tab', { name: /inspector/i }).first().click();
  await page.evaluate(() => window.tendril!.view.selectBot(0));
  const bot = page.locator('#trace-bot');
  await expect(bot).toContainText('Why is Bot 0 doing that?');
  await expect(bot).toContainText(/Line \d+ `/);
  // Hovering the "till" line number outlines the tiles it worked.
  await page.locator('#editor .cm-lineNumbers .cm-gutterElement', { hasText: /^3$/ }).hover();
  await expect.poll(() => page.locator('canvas[data-outlined]').first().getAttribute('data-outlined')).not.toBe('0');
  // A tile lists its last events.
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('tendril:tile', { detail: { x: 1, y: 0 } })));
  await expect(page.locator('#trace-tile')).toContainText('Last events at (1, 0)');
  await expect(page.locator('#trace-tile li').first()).toContainText(/line \d/);
});

test('mark and draw_path draw on the farm; an idle bot says why', async ({ page }) => {
  await sandbox(page);
  await setSource(page, 'repeat 3 times:\n    mark 1, 0, "hello"\n    route = [barn, {x: 1, y: 0}]\n    draw_path route\n    wait 10\nmove east\n');
  await page.locator('#speed').evaluate((el: HTMLSelectElement) => { el.value = '16'; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await press(page, '#btn-run');
  const layer = page.locator('.ml-layer');
  await expect(layer).toHaveAttribute('data-marks', '1');
  await expect(layer).toHaveAttribute('data-paths', '1');
  await expect(layer.locator('.ml-label')).toHaveText('hello');
  await expect(layer.locator('polyline')).toHaveCount(1);
  await page.waitForTimeout(500);
  await press(page, '#btn-pause');
  await page.getByRole('tab', { name: /^bots/i }).first().click();
  await expect(page.locator('#bots-panel')).toContainText('idle · its program ended');
});
