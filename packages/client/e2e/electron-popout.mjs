// Desktop pop-out check: pop Code out into its own window in the real Electron shell, type in it, close and reopen the app,
// see the window come back, and dock it by closing it. Run after `vite build`: `node e2e/electron-popout.mjs`
// (headless hosts: `xvfb-run -a node e2e/electron-popout.mjs`).
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron, expect as playwrightExpect } from '@playwright/test';

const expect = playwrightExpect.configure({ timeout: 30_000 });
const clientDir = fileURLToPath(new URL('../', import.meta.url));
const releaseDir = process.env.POPOUT_TMP ?? path.join(clientDir, 'release');
await mkdir(releaseDir, { recursive: true });
const profile = await mkdtemp(path.join(releaseDir, 'electron-popout-'));
const shots = process.env.POPOUT_SHOTS;
const env = { ...process.env, TENDRIL_ELECTRON_SMOKE: '1', TENDRIL_ELECTRON_SMOKE_USER_DATA: profile };
delete env.TENDRIL_API_ORIGIN; delete env.VITE_DEV_URL; delete env.ELECTRON_RUN_AS_NODE;
const root = process.env.POPOUT_NO_SANDBOX === '1'; // containers without the setuid sandbox helper (never set on a player's machine)
const graphics = process.platform === 'darwin' ? [] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

const launch = () => _electron.launch({ args: [path.join(clientDir, 'electron', 'main.cjs'), ...graphics, ...(root ? ['--no-sandbox'] : [])], chromiumSandbox: !root, artifactsDir: profile, env });
const groups = (page) => page.evaluate(() => [...document.querySelectorAll('.dv-groupview')].map((g) => [...g.querySelectorAll('.wb-tab-title')].map((t) => t.textContent).join('+')));
async function ready(page) {
  await expect(page.locator('#splash')).toHaveCount(0, { timeout: 90_000 });
  const card = page.locator('#start-card');
  if (await card.count() && await card.isVisible()) { await page.keyboard.press('Escape'); await expect(card).toBeHidden(); }
}
const errors = [];
const watch = (page) => { page.on('pageerror', (e) => errors.push(e.message)); };

try {
  // ---- first run: pop Code out
  let app = await launch();
  let page = await app.firstWindow();
  watch(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await ready(page);
  assert.equal(await page.evaluate(() => location.protocol), 'app:');
  await expect(page.locator('.wb-tab[data-panel="code"] .wb-tab-pop')).toHaveCount(1);
  const [pop] = await Promise.all([app.waitForEvent('window'), page.locator('.wb-tab[data-panel="code"] .wb-tab-pop').click()]);
  watch(pop);
  await pop.waitForLoadState();
  assert.equal(pop.url(), 'app://tendril/popout.html');
  await expect(pop.locator('.cm-content')).toBeVisible();
  assert.equal((await groups(page)).some((g) => g.split('+').includes('Code')), false);
  // The popped-out window is sandboxed and has no desktop bridge.
  assert.equal(await pop.evaluate(() => typeof window.tendrilDesktop), 'undefined');
  await pop.locator('.cm-content').click();
  await pop.keyboard.press('Control+End');
  await pop.keyboard.type('\n# popped out in electron');
  await expect(pop.locator('.cm-content')).toContainText('# popped out in electron');
  await page.waitForTimeout(500);
  if (shots) { await page.screenshot({ path: path.join(shots, 'electron-main-with-code-out.png') }); await pop.screenshot({ path: path.join(shots, 'electron-popout-window.png') }); }
  // Run controls in the main window still run the program that is being edited in the other one.
  await page.locator('#tp-play').click();
  await page.waitForTimeout(800);
  // Close the way a person does: the main window's close button. Its pop-outs close with it.
  await page.close({ runBeforeUnload: true });
  await app.waitForEvent('close').catch(() => {});

  // ---- second run: the window comes back
  app = await launch();
  page = await app.firstWindow();
  watch(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await ready(page);
  await expect.poll(() => app.windows().length).toBe(2);
  const back = app.windows().find((w) => w !== page);
  watch(back);
  await back.waitForLoadState();
  assert.equal(back.url(), 'app://tendril/popout.html');
  await expect(back.locator('.cm-content')).toContainText('# popped out in electron');
  assert.equal((await groups(page)).some((g) => g.split('+').includes('Code')), false);
  if (shots) { await page.screenshot({ path: path.join(shots, 'electron-restored-main.png') }); await back.screenshot({ path: path.join(shots, 'electron-restored-popout.png') }); }

  // ---- closing the window docks it back
  await back.close({ runBeforeUnload: true });
  await expect.poll(async () => (await groups(page)).some((g) => g.split('+').includes('Code'))).toBe(true);
  await expect(page.locator('.wb-body[data-panel="code"] .cm-content')).toContainText('# popped out in electron');
  await page.close({ runBeforeUnload: true });
  await app.waitForEvent('close').catch(() => {});

  const real = errors.filter((e) => !/WebGL|GPU/.test(e));
  assert.deepEqual(real, [], `renderer errors: ${real.join(' | ')}`);
  console.log('electron pop-out: ok');
} finally {
  await rm(profile, { recursive: true, force: true });
}
