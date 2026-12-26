// The words that open under the mouse (tipstate.ts): from one thing to the next they stay, and only the first has an entrance.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { KEEPSAKES, keepsake, lifeWith } from '@wizard/game-engine';
import type { KeepsakeId } from '@wizard/game-engine';
import { NOTHING, startRun } from '../apps/web/src/road.ts';
import type { Saved } from '../apps/web/src/road.ts';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { installSpeed } from './speed.ts';

let server: TestServer;
let ctx: BrowserContext;
test.beforeEach(async ({}, info) => { server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex); });
test.afterEach(async () => { await ctx.close(); await server.stop(); });

async function open(browser: Browser, saved: Saved = NOTHING): Promise<Page> {
  ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await ctx.addInitScript((saved) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
    if (!localStorage.getItem('jg-road')) localStorage.setItem('jg-road', JSON.stringify(saved));
    const w = window as unknown as { entrances: number };
    w.entrances = 0;
    addEventListener('animationstart', (e) => { if ((e.target as Element).matches('.tip-pop')) w.entrances++; }, true);
  }, saved);
  const page = await ctx.newPage();
  await installSpeed(page, 0.5); // a tip has twice as long until it closes, so that a slow machine is in time for the next one
  await page.goto(`${server.url}/#road`);
  await page.mouse.move(5, 5); // so that the next move is one: a mouse at rest opens nothing (mouse.ts)
  return page;
}
const tip = (page: Page) => page.locator('.tip-pop');
const entrances = (page: Page) => page.evaluate(() => (window as unknown as { entrances: number }).entrances);
/** Slowly from the middle of one to the middle of the next, as a hand does it. Returns how many tips there were, frame by frame. */
async function slide(page: Page, from: string, to: string): Promise<number[]> {
  const middle = async (s: string) => { const b = (await page.locator(s).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const [a, b] = [await middle(from), await middle(to)];
  await page.evaluate(() => {
    const w = window as unknown as { tips: number[]; on: boolean };
    w.tips = [];
    w.on = true;
    const look = () => { w.tips.push(document.querySelectorAll('.tip-pop').length); if (w.on) requestAnimationFrame(look); };
    requestAnimationFrame(look);
  });
  await page.mouse.move(b.x, b.y, { steps: Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 8) });
  await page.waitForTimeout(600); // longer than a tip stays when the mouse has left it
  return page.evaluate(() => { const w = window as unknown as { tips: number[]; on: boolean }; w.on = false; return [...new Set(w.tips)]; });
}

test('from one keepsake to the next the words stay, with the mouse and with the keyboard; a click still pins them', async ({ browser }) => {
  const page = await open(browser);
  const nth = (n: number) => `.finds li:nth-child(${n}) button`;
  await page.locator(nth(3)).hover();
  await expect(tip(page)).toContainText(KEEPSAKES[2]!.name);
  expect(await slide(page, nth(3), nth(4))).toEqual([1]);
  await expect(tip(page)).toContainText(KEEPSAKES[3]!.name);
  // The one in the row below isn't hidden behind them.
  const below = await page.evaluate(() => { const [a, ...all] = [...document.querySelectorAll('.finds button')].slice(3).map((b) => b.getBoundingClientRect()); return 4 + all.findIndex((b) => b.top > a!.top && Math.abs(b.left - a!.left) < 30) + 1; });
  expect(await slide(page, nth(4), nth(below))).toEqual([1]);
  await expect(tip(page)).toContainText(KEEPSAKES[below - 1]!.name);
  expect(await entrances(page)).toBe(1);
  await page.mouse.move(5, 5);
  await expect(tip(page)).toHaveCount(0);

  // A click pins them: they stay when the mouse goes, until the next click elsewhere.
  await page.locator(nth(5)).click();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(600);
  await expect(tip(page)).toContainText(KEEPSAKES[4]!.name);
  // The keyboard takes them along.
  await page.keyboard.press('Tab');
  await expect(tip(page)).toHaveCount(1);
  await expect(tip(page)).toContainText(KEEPSAKES[5]!.name);
  expect(await entrances(page)).toBe(2);
  await page.mouse.click(5, 5);
  await expect(tip(page)).toHaveCount(0);
});

test('in a fight on the Road: what you carry, what you can use, and the trump card', async ({ browser }) => {
  const kit: KeepsakeId[] = ['paper', 'beads', 'thoughts', 'spyglass', 'sleeve'];
  const page = await open(browser, { ...NOTHING, run: { ...startRun(NOTHING, 1, 3, 'medium'), picked: 1, kit, life: lifeWith(kit) } });
  await page.getByRole('button', { name: 'Fight', exact: true }).click();
  await page.locator('.prompt button.bid:enabled').first().waitFor({ timeout: 60_000 });
  const words = async (id: KeepsakeId) => { await expect(tip(page)).toHaveCount(1); await expect(tip(page)).toContainText(keepsake(id).when.slice(0, 20)); };
  await page.locator('.keeps li:nth-child(1) button').hover();
  await words('paper');
  expect(await slide(page, '.keeps li:nth-child(1) button', '.keeps li:nth-child(2) button')).toEqual([1]);
  await words('beads');
  await page.mouse.move(683, 300);
  await expect(tip(page)).toHaveCount(0);
  // Second Thoughts can't be used while you bid; its words are there all the same.
  await expect(page.locator('.power[data-id="thoughts"]')).toBeDisabled();
  await page.locator('.with-tip:has([data-id="thoughts"])').hover();
  await words('thoughts');
  expect(await slide(page, '.power[data-id="thoughts"]', '.power[data-id="spyglass"]')).toEqual([1]);
  await words('spyglass');
  expect(await entrances(page)).toBe(2);
  // A click uses it, and nothing lies on its dialog.
  await page.locator('.power[data-id="spyglass"]').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(tip(page)).toHaveCount(0);
  await page.keyboard.press('Escape');

  await page.locator('.trump-chip').hover();
  await expect(page.locator('.trump-pop')).toBeVisible();
  await page.mouse.move(683, 300);
  await expect(page.locator('.trump-pop')).toBeHidden();
});
