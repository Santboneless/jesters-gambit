// The music goes along with the game (D-210): which layers play in which mood is tested in apps/web/test/bands.test.ts; here somebody
// walks through the game, and the music turns with him without ever stopping or starting again.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { BOSS_IDS } from '@wizard/game-engine';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { installSpeed } from './speed.ts';

let server: TestServer;
test.beforeEach(async ({}, info) => { server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex); });
const open: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close().catch(() => {})));
  await server.stop();
});
// Playwright's WebKit for Windows is built without Web Audio.
test.skip(({ browserName }) => browserName === 'webkit' && process.platform === 'win32');

type Music = { mood: string; at: number | null; layers: Record<string, { level: number; now: number }> };
const music = (page: Page) => page.evaluate(() => (window as unknown as { __jgAudio(): Music }).__jgAudio());
const mood = (page: Page, is: string) => expect.poll(async () => (await music(page)).mood, { timeout: 15_000 }).toBe(is);
const layers = async (page: Page) => Object.entries((await music(page)).layers).filter(([, l]) => l.level).map(([f]) => f.replace('music-', '')).sort();
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).first();

async function openPage(browser: Browser, path: string, speed = 1, saves: Record<string, unknown> = {}): Promise<Page> {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1366, height: 768 } });
  open.push(ctx);
  await ctx.addInitScript((saves) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: false, volume: 0.7, music: true, musicVolume: 0.6 }));
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
    for (const [k, v] of Object.entries(saves)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  }, saves);
  const page = await ctx.newPage();
  if (speed !== 1) await installSpeed(page, speed);
  await page.goto(`${server.url}/${path}`);
  return page;
}

test('from the menu to the story, to a boss and into the fight the same music goes on', async ({ browser }) => {
  const page = await openPage(browser, '', 1, { 'jg-story-anew': '1', 'jg-story-tale': { told: ['world:medieval', 'world:clockwork', 'begin', ...BOSS_IDS], due: [] } });
  await page.locator('h1').first().click();
  await expect.poll(() => layers(page)).toEqual(['bass', 'drums', 'keys', 'pad', 'tune']);
  const began = Date.now() / 1000 - (await music(page)).at!;
  // Written down all the way: the levels of what is heard, added up.
  await page.evaluate(() => { const w = window as unknown as { least: number; __jgAudio(): Music }; w.least = 9; setInterval(() => { w.least = Math.min(w.least, Object.values(w.__jgAudio().layers).reduce((n, l) => n + l.now, 0)); }, 50); });
  await page.waitForTimeout(1500); // the beginning has faded in
  await page.evaluate(() => { (window as unknown as { least: number }).least = 9; });
  await button(page, /^Story mode/).click();
  await mood(page, 'story');
  await expect.poll(() => layers(page)).toEqual(['keys', 'pad', 'story']);
  await button(page, /^Grik|^On to|^Meet/).click();
  await mood(page, 'boss-calm');
  await expect.poll(() => layers(page)).toEqual(['bass', 'boss', 'drums', 'keys', 'pad']);
  await button(page, 'Fight').click();
  await expect(page.locator('.battle-bar')).toBeVisible();
  await mood(page, 'boss-calm');
  // It is where it would be if nothing had happened, and there was never a hole in it.
  const now = Date.now() / 1000 - (await music(page)).at!;
  expect(Math.abs(now - began)).toBeLessThan(0.4);
  expect(await page.evaluate(() => (window as unknown as { least: number }).least)).toBeGreaterThan(0.5);
});

test('at a table the music follows the bids, the cards and the results', async ({ browser }) => {
  const page = await openPage(browser, '#free', 4);
  await button(page, /^Start: you vs/).click();
  await mood(page, 'table-calm');
  await page.locator('.prompt button.bid').first().click();
  await mood(page, 'table-play');
  await expect.poll(() => layers(page)).toContain('drums');
  await page.locator('.hand .cardbtn.legal').first().click();
  await mood(page, 'table-rest');
  await expect(page.locator('.next-round-btn')).toBeVisible();
  expect(await layers(page)).not.toContain('drums');
});

test('the Road between the fights has its own mix', async ({ browser }) => {
  const page = await openPage(browser, '', 1);
  await page.locator('h1').first().click();
  await page.goto(`${server.url}/#road`);
  await mood(page, 'road');
  await expect.poll(() => layers(page)).toEqual(['bass', 'drums', 'keys', 'pad', 'tick']);
});

test('effects and signals have volumes of their own, which are remembered; what is off does not push the music aside (D-212)', async ({ browser }) => {
  const page = await openPage(browser, '');
  type Groups = { music: number; effects: number; signals: number; settings: Record<string, unknown> };
  const now = () => page.evaluate(() => (window as unknown as { __jgAudio(): Groups }).__jgAudio());
  await page.locator('h1').first().click();
  // Who had a game before this had no such thing: everything is as loud as it was.
  await expect.poll(async () => { const a = await now(); return [a.effects, a.signals]; }).toEqual([1, 1]);
  await page.getByRole('button', { name: 'Sound and music settings' }).click();
  const panel = page.locator('.sound-panel');
  await expect(panel.getByRole('checkbox')).toHaveCount(4);
  await panel.getByLabel('Effects volume').fill('50');
  await expect.poll(async () => (await now()).effects).toBeCloseTo(0.25, 2);
  await panel.getByRole('checkbox', { name: 'Signals' }).uncheck();
  await expect.poll(async () => (await now()).signals).toBeCloseTo(0, 2);
  await expect(panel.getByLabel('Signals volume')).toBeDisabled();
  expect((await now()).effects).toBeCloseTo(0.25, 2);
  // In Settings the same four, with what was chosen here.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Sound' }).click();
  await expect(page.getByLabel('Effects volume')).toHaveValue('50');
  await expect(page.getByRole('checkbox', { name: 'Signals' })).not.toBeChecked();
  expect((await now()).settings).toMatchObject({ muted: false, effects: true, effectsVolume: 0.5, signals: false, signalsVolume: 1, musicVolume: 0.6 });
});

test('music that was switched off is not even loaded, and comes when it is switched on', async ({ browser }) => {
  const asked: string[] = [];
  const page = await openPage(browser, '', 1, { 'wizard.sound.v2': { muted: false, volume: 0.7, music: false, musicVolume: 0.6 } });
  page.on('request', (r) => { if (r.url().includes('/sounds/music-')) asked.push(r.url()); });
  await page.locator('h1').first().click();
  await expect.poll(async () => (await music(page)).mood).toBe('menu');
  await page.waitForTimeout(600);
  expect(asked).toEqual([]);
  await page.getByRole('button', { name: 'Sound and music settings' }).click();
  await page.locator('.sound-panel').getByRole('checkbox', { name: 'Music' }).check();
  await expect.poll(() => layers(page)).toEqual(['bass', 'drums', 'keys', 'pad', 'tune']);
});
