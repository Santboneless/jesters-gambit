// Your own statistics (NEW-11, D-110): what a real game leaves on the page, with reloads, a second tab and a server crash.
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from '@playwright/test';
import type { Stats } from '@wizard/game-engine';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { installSpeed } from './speed.ts';

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
const open: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await server.stop();
});

/** A browser profile without sound and animations that has seen the title page. */
async function profile(browser: Browser, opts: BrowserContextOptions = {}): Promise<BrowserContext> {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', ...opts });
  open.push(ctx);
  await ctx.addInitScript(() => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
  });
  return ctx;
}

/** Plays this page's turns until the page is loaded again: the lowest bid, the first card, the first number in a dice duel. */
const autoplay = (page: Page) => page.evaluate(() => {
  window.setInterval(() => {
    const pick = (sel: string) => [...document.querySelectorAll<HTMLButtonElement>(sel)].find((b) => !b.disabled);
    (pick('.duel-picks button') ?? pick('.prompt button.bid') ?? pick('.cardbtn.legal') ?? pick('.suit-btn'))?.click();
  }, 200);
});
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('jg-stats') ?? 'null') as Stats | null);
const roundsIn = async (page: Page, against: 'bots' | 'people' | 'bosses') => ((await saved(page))?.[against].bids ?? []).reduce((n, b) => n + b[1], 0);
const tile = (page: Page, name: string) => page.locator('.stats-tiles > div').filter({ has: page.getByText(name, { exact: true }) }).locator('b');
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('statistics of online games: every round once, with reloads, a second tab, a crash and a second game', async ({ browser }) => {
  test.setTimeout(240_000);
  const ctx = await profile(browser);
  const ana = await ctx.newPage();
  await ana.goto(server.url);
  await ana.getByPlaceholder('e.g. Sam').fill('Ana');
  await ana.getByRole('button', { name: 'Create room' }).click();
  for (const n of [2, 3]) {
    await ana.getByRole('button', { name: 'Add medium bot' }).click();
    await expect(ana.getByRole('heading', { name: `Players (${n})` })).toBeVisible();
  }
  await ana.getByText('Additional game modes and options').click();
  await ana.getByRole('textbox', { name: /^Rounds/ }).fill('2');
  await ana.getByRole('textbox', { name: /^Rounds/ }).press('Enter');
  const start = async () => {
    await ana.getByRole('button', { name: "I'm ready" }).click();
    await ana.getByRole('button', { name: 'Start game with 3 players' }).click();
    await expect(ana.getByText('Round 1 / 2')).toBeVisible();
  };
  await start();
  // The same seat in a second tab: both see every round end.
  const tab = await ctx.newPage();
  await tab.goto(server.url);
  await expect(tab.getByText('Round 1 / 2')).toBeVisible();

  await autoplay(ana);
  await expect.poll(() => roundsIn(ana, 'bots'), { timeout: 30_000 }).toBe(1);
  // In the middle of the game: a reload, then a crash of the server.
  await ana.reload();
  await expect(ana.locator('.round')).toContainText('/ 2');
  await ana.waitForTimeout(1000); // the rooms file is written ~0.3 s after a change
  await server.crash();
  // A bot gets far ahead: a tie would end in a dice duel, and that takes as many rolls as it takes, now and then over a minute.
  const file = JSON.parse(readFileSync(server.roomsFile, 'utf8')) as { rooms: { seats: { id: string; bot: unknown }[]; game: { scores: Record<string, number> } }[] };
  const { seats, game } = file.rooms[0]!;
  game.scores[seats.find((s) => s.bot)!.id]! += 1000;
  writeFileSync(server.roomsFile, JSON.stringify(file));
  await expect(ana.getByText('Connection lost, reconnecting…')).toBeVisible();
  await server.restart();
  await expect(ana.getByText('Connection lost, reconnecting…')).toBeHidden({ timeout: 30_000 });
  expect(await roundsIn(ana, 'bots')).toBe(1);
  expect((await saved(ana))!.bots.games).toBe(0);

  await expect(ana.getByText('Round 2 / 2')).toBeVisible({ timeout: 30_000 });
  await autoplay(ana);
  await expect.poll(async () => (await saved(ana))!.bots.games, { timeout: 60_000 }).toBe(1);
  // The end of a game, seen again.
  await ana.reload();
  await expect(ana.getByRole('button', { name: 'Back to lobby' })).toBeVisible({ timeout: 30_000 });
  const first = (await saved(ana))!;
  expect([first.bots.games, await roundsIn(ana, 'bots'), first.counted.length]).toEqual([1, 2, 1]);

  // The next game in the same room is another game. It is left early: its round stays, the game doesn't count.
  await ana.getByRole('button', { name: 'Back to lobby' }).click();
  await start();
  await autoplay(ana);
  await expect.poll(() => roundsIn(ana, 'bots'), { timeout: 30_000 }).toBe(3);
  await tab.goto(`${server.url}/#stats`);
  await expect(tile(tab, 'Games')).toHaveText('1');
  expect((await saved(ana))!.counted).toHaveLength(2);
});

test('statistics on a phone: a game against bots left early, start from zero asks first', async ({ browser }) => {
  const ctx = await profile(browser, { viewport: { width: 640, height: 320 }, hasTouch: true });
  const page = await ctx.newPage();
  await installSpeed(page, 6);
  await page.goto(server.url);
  await page.getByRole('button', { name: 'Statistics' }).click();
  await expect(page.getByText('Nothing here yet.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start from zero' })).toBeHidden();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('button', { name: 'Statistics' })).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);

  // Two rounds, then the page is loaded again: that game is gone, its rounds stay.
  await page.goto(`${server.url}/#free`);
  await page.getByRole('button', { name: /^Start: you vs/ }).click();
  await autoplay(page);
  await page.getByRole('button', { name: /^Next round/ }).click({ timeout: 30_000 });
  await expect.poll(() => roundsIn(page, 'bots'), { timeout: 30_000 }).toBe(2);
  await page.reload();
  await page.goto(`${server.url}/#stats`);
  await expect(tile(page, 'Games')).toHaveText('0');
  const { bots } = (await saved(page))!;
  const hits = bots.bids.reduce((n, b) => n + b[0], 0);
  expect(await roundsIn(page, 'bots')).toBe(2);
  await expect(tile(page, 'Bids come true')).toHaveText(`${hits * 50}%`);
  await expect(page.getByText(`${hits} of 2`)).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);

  await page.getByRole('button', { name: 'Start from zero' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  expect(await roundsIn(page, 'bots')).toBe(2);
  await page.getByRole('button', { name: 'Start from zero' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete my statistics' }).click();
  await expect(page.getByText('Nothing here yet.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Nothing here yet.')).toBeVisible();
});

test('statistics with the keyboard, after a boss battle and with damaged data', { tag: '@quick' }, async ({ browser }) => {
  const ctx = await profile(browser);
  const page = await ctx.newPage();
  await installSpeed(page, 6);
  await page.goto(server.url);
  await page.evaluate(() => localStorage.setItem('jg-stats', '{"bots":{"games":"many"'));
  await page.goto(`${server.url}/#story`);
  await page.locator('.boss-tile').first().click();
  await page.getByRole('button', { name: 'Fight', exact: true }).click();
  await expect(page.locator('.round')).toContainText('Round 1', { timeout: 30_000 });
  await autoplay(page);
  await expect.poll(async () => (await saved(page).catch(() => null))?.bosses.bids.length ?? 0, { timeout: 30_000 }).toBeGreaterThan(0);
  // A battle doesn't survive a reload; its round does.
  await page.reload();
  expect(await roundsIn(page, 'bosses')).toBe(1);
  expect((await saved(page))!.bosses.games).toBe(0);

  await page.goto(server.url);
  const focus = () => page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
  for (let i = 0; i < 20 && (await focus()) !== 'Statistics'; i++) await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('row', { name: /^Bosses 0 0/ })).toBeVisible();
  for (let i = 0; i < 10 && (await focus()) !== 'Start from zero'; i++) await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect.poll(focus).toBe('Cancel'); // Enter alone deletes nothing
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Nothing here yet.')).toBeVisible();
  await expect.poll(focus).toBe('Back');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Create room' })).toBeVisible();
});
