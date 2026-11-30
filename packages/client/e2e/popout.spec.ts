import { test, expect, type Page } from '@playwright/test';
import { ready } from './game';

const KEY = 'tendril.workbench.layout';
/** The desktop app's bridge. Pop out is shown whenever the shell is there, so a browser test can stand it in. */
const asDesktop = async (page: Page): Promise<void> => { await page.addInitScript(() => { (window as unknown as { tendrilDesktop: object }).tendrilDesktop = {}; }); };
const groups = (page: Page): Promise<string[]> => page.evaluate(() => [...document.querySelectorAll('.dv-groupview')].map((g) => [...g.querySelectorAll('.wb-tab-title')].map((t) => t.textContent).join('+')));

test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1280, height: 800 }); });

test('a browser tab has no Pop out button', async ({ page }) => {
  await page.goto('/?mode=sandbox');
  await ready(page);
  await expect(page.locator('.wb-tab-pop')).toHaveCount(0);
});

test('Pop out moves Code to its own window, typing works there, a reload brings it back, closing docks it', async ({ page }) => {
  await asDesktop(page);
  await page.goto('/?mode=sandbox');
  await ready(page);
  await expect(page.locator('.wb-tab-pop')).not.toHaveCount(0);

  const [popup] = await Promise.all([page.waitForEvent('popup'), page.locator('.wb-tab[data-panel="code"] .wb-tab-pop').click()]);
  await popup.waitForLoadState();
  expect(new URL(popup.url()).pathname).toBe('/popout.html');
  await expect(popup.locator('.cm-content')).toBeVisible();
  expect((await groups(page)).some((g) => g.split('+').includes('Code'))).toBe(false);
  expect(await groups(page)).toContain('Farm');

  // The editor works in the other window: typed text lands in it and the page's own run controls still see it.
  await popup.locator('.cm-content').click();
  await popup.keyboard.press('Control+End');
  await popup.keyboard.type('\n# popped out');
  await expect(popup.locator('.cm-content')).toContainText('# popped out');
  // Ctrl+E (jump to the code) is wired in that window too, and does not throw.
  await popup.keyboard.press('Control+e');

  // Saved with the window's place.
  await expect.poll(async () => (await page.evaluate((k) => localStorage.getItem(k), KEY))?.includes('popoutGroups')).toBe(true);

  // Reload: the window comes back with the code in it, text intact.
  const [again] = await Promise.all([page.waitForEvent('popup'), page.reload()]);
  await again.waitForLoadState();
  await ready(page);
  await expect(again.locator('.cm-content')).toContainText('# popped out');
  expect((await groups(page)).some((g) => g.split('+').includes('Code'))).toBe(false);

  // Closing the window docks the code back.
  await again.close({ runBeforeUnload: true });
  await expect.poll(async () => (await groups(page)).some((g) => g.split('+').includes('Code'))).toBe(true);
  await expect(page.locator('.wb-body[data-panel="code"] .cm-content')).toContainText('# popped out');
  await expect.poll(async () => (await page.evaluate((k) => localStorage.getItem(k), KEY))?.includes('popoutGroups')).toBe(false);
});

test('any panel pops out and docks back into the same tab group', async ({ page }) => {
  await asDesktop(page);
  await page.goto('/?mode=sandbox');
  await ready(page);
  const before = await groups(page);
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.locator('.wb-tab[data-panel="bots"] .wb-tab-pop').click()]);
  await popup.waitForLoadState();
  await expect(popup.locator('.wb-body[data-panel="bots"]')).toBeVisible();
  await popup.close({ runBeforeUnload: true });
  await expect.poll(async () => (await groups(page)).join('|')).toContain('Bots');
  expect((await groups(page)).length).toBe(before.length);
});

const signedIn = (page: Page, account: { layout: string | null }, put: string[]): Promise<void> => Promise.all([
  page.addInitScript(() => localStorage.setItem('tendril.signedin', '1')),
  page.route('**/api/me/layout', async (route) => {
    if (route.request().method() === 'PUT') { put.push((route.request().postDataJSON() as { layout: string }).layout); await route.fulfill({ json: { layout: put.at(-1) } }); }
    else await route.fulfill({ json: account });
  }),
]).then(() => undefined);

test('signed in, a layout changed here goes to the account', async ({ page }) => {
  const put: string[] = [];
  await signedIn(page, { layout: null }, put);
  await page.goto('/?mode=sandbox');
  await ready(page);
  await page.click('#btn-layout');
  await page.getByRole('menuitem', { name: 'Code first' }).click();
  await expect.poll(() => put.length).toBeGreaterThan(0);
  const pushed = JSON.parse(put.at(-1)!) as { v: number; panels: string[]; at: number };
  expect(pushed.v).toBe(1);
  expect(pushed.panels).toContain('code');
  expect(pushed.at).toBeGreaterThan(0);
});

test('signed in on a second computer, the account layout is used when it is newer', async ({ page, browser }) => {
  // First computer: pick a preset and take what it saved.
  const first = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const one = await first.newPage();
  await one.goto('/?mode=sandbox');
  await ready(one);
  await one.click('#btn-layout');
  await one.getByRole('menuitem', { name: 'Code first' }).click();
  await expect.poll(async () => (await groups(one))[0]).toBe('Code+Settings');
  await expect.poll(() => one.evaluate((k) => localStorage.getItem(k), KEY)).not.toBeNull();
  const saved = JSON.parse((await one.evaluate((k) => localStorage.getItem(k), KEY))!) as { at: number };
  const stored = JSON.stringify({ ...saved, at: Date.now() + 60_000 });
  await first.close();

  // Second computer: nothing saved here, so the account copy is used.
  const put: string[] = [];
  await signedIn(page, { layout: stored }, put);
  await page.goto('/?mode=sandbox');
  await ready(page);
  await expect.poll(async () => (await groups(page))[0]).toBe('Code+Settings');
  expect(put).toEqual([]); // pulling does not push it straight back

  // A layout saved here later than the account's is the one that goes up.
  const old = JSON.stringify({ ...saved, at: 1 });
  const third = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p3 = await third.newPage();
  const put3: string[] = [];
  await signedIn(p3, { layout: old }, put3);
  await p3.addInitScript(([k, v]) => { if (!localStorage.getItem(k!)) localStorage.setItem(k!, v!); }, [KEY, JSON.stringify({ ...saved, at: Date.now() })]);
  await p3.goto('/?mode=sandbox');
  await ready(p3);
  await expect.poll(() => put3.length).toBeGreaterThan(0);
  expect((JSON.parse(put3[0]!) as { at: number }).at).toBeGreaterThan(1);
  await third.close();
});
