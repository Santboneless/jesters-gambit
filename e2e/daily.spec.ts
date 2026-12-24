// The daily deal (D-109): the same cards for everybody on the same date, a game that can be left, and a score that counts once.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from '@playwright/test';
import { getPlayerView } from '@wizard/game-engine';
import { YOU, newDaily, nextStep, withGame, yourMove } from '../apps/web/src/daily.ts';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { installSpeed } from './speed.ts';

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
/** Closed after each test: pages left open keep playing and slow down the tests after them. */
const open: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await server.stop();
});

const CHRISTMAS_EVE = new Date(2026, 11, 24, 21, 0);
const NEXT_DAY = new Date(2026, 11, 25, 0, 5);

/** A browser profile of its own, past the title page, silent, without animations, in fast time (speed.ts) and on the given date. */
async function openPage(browser: Browser, date: Date, opts: BrowserContextOptions = {}): Promise<Page> {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', ...opts });
  open.push(ctx);
  await ctx.addInitScript(() => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
  });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(date); // only the date: timers go on
  await installSpeed(page, 6);
  return page;
}
const panel = (page: Page) => page.getByRole('region', { name: /^Daily deal/ });
async function start(page: Page) {
  await page.goto(`${server.url}/#solo`);
  await panel(page).getByRole('button').click();
  await expect(page.locator('.round')).toContainText('/ 4');
}

/** Plays your turns inside the page (the lowest bid, the first card allowed) until the given round, or to the end of the game. */
async function autoplay(page: Page, untilRound = 99) {
  await page.evaluate((stopAt) => {
    const w = window as unknown as { __auto?: number };
    clearInterval(w.__auto);
    w.__auto = window.setInterval(() => {
      const round = Number(document.querySelector('.round')?.textContent?.match(/Round (\d+)/)?.[1] ?? 0);
      if (round >= stopAt) return clearInterval(w.__auto);
      const pick = (sel: string) => [...document.querySelectorAll<HTMLButtonElement>(sel)].find((b) => !b.disabled);
      (pick('.next-round-btn') ?? pick('.duel-picks button') ?? pick('.prompt button.bid') ?? pick('.cardbtn.legal'))?.click();
    }, 200);
  }, untilRound);
}
/** Christmas Eve's game as it is saved when round 4 has been dealt, so that a test doesn't have to play the first three. */
function almostDone(): string {
  let d = newDaily('2026-12-24', 'You');
  while (d.game.round < 4) {
    const v = getPlayerView(d.game, YOU);
    const next = nextStep(d);
    if (next) { d = next; continue; }
    const r = yourMove(d, v.phase === 'bidding' ? { type: 'bid', bid: 0 } : { type: 'play', cardId: v.legalCardIds[0]! });
    if (!r.ok) throw new Error(r.error.message);
    d = r.daily;
  }
  return JSON.stringify(withGame({}, d));
}
const yourTurn = (page: Page) => expect(page.locator('.prompt h2')).toContainText('Your turn', { timeout: 30_000 });
/** Everything on the table that another player would have to see as well: seats, bids, scores, trump and your cards. */
const tableOf = async (page: Page) => ({
  seats: await page.locator('.seats [data-seat]').evaluateAll((els) => els.map((el) => `${el.getAttribute('data-seat')}: ${el.textContent}`)),
  trump: await page.locator('.trump-spot').textContent(),
  hand: await page.getByRole('region', { name: 'Your hand' }).getByRole('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label'))),
});
/** The same, once nothing moves any more: the points under the names count up. */
async function settled(page: Page) {
  let last = await tableOf(page);
  await expect.poll(async () => {
    const before = JSON.stringify(last);
    last = await tableOf(page);
    return JSON.stringify(last) === before;
  }, { intervals: [400] }).toBe(true);
  return last;
}
const savedDays = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('jg-daily-4') ?? '{}') as Record<string, { moves: unknown[]; result?: { points: number } }>);

test('two people get the same deal and the same bots on the same date, and it goes on after a reload', async ({ browser }) => {
  const ana = await openPage(browser, CHRISTMAS_EVE);
  const ben = await openPage(browser, new Date(2026, 11, 24, 7, 30), { viewport: { width: 390, height: 844 } });
  const eve = await openPage(browser, NEXT_DAY);
  for (const p of [ben, eve]) await start(p);
  // Ana gets there with the arrows. (The very first one still scrolls the page, see keys.ts.)
  await ana.goto(`${server.url}/#solo`);
  await expect(panel(ana)).toBeVisible();
  for (let i = 0; i < 2; i++) await ana.keyboard.press('ArrowDown');
  await expect(ana.getByRole('button', { name: 'Start the story' })).toBeFocused();
  await ana.keyboard.press('ArrowRight');
  await ana.keyboard.press('ArrowDown');
  await expect(panel(ana).getByRole('button', { name: "Play today's deal" })).toBeFocused();
  await ana.keyboard.press('Enter');
  for (const p of [ana, ben, eve]) await yourTurn(p);
  const first = await tableOf(ana);
  expect(first.hand).toHaveLength(4); // this day's rounds have 4, 6, 3 and 8 cards (D-122)
  expect((await tableOf(ben)).hand).toEqual(first.hand);
  expect((await tableOf(eve)).seats).not.toEqual(first.seats);

  // With the same moves they still sit at the same table two rounds later. (Phones write some of it differently.)
  await ben.setViewportSize({ width: 1280, height: 720 });
  for (const p of [ana, ben]) await autoplay(p, 3);
  for (const p of [ana, ben]) await expect(p.locator('.round')).toContainText('Round 3', { timeout: 60_000 });
  for (const p of [ana, ben]) await yourTurn(p);
  const third = await settled(ana);
  expect(third.hand).toHaveLength(3);
  await expect.poll(() => tableOf(ben)).toEqual(third);

  // A reload changes nothing, and neither does leaving: no second look at the cards.
  await ana.reload();
  await yourTurn(ana);
  await expect.poll(() => tableOf(ana)).toEqual(third);
  await ana.keyboard.press('q');
  await expect(ana.getByRole('dialog')).toContainText('Your game is kept');
  await ana.getByRole('button', { name: 'Leave' }).click();
  await ana.goto(`${server.url}/#solo`);
  await panel(ana).getByRole('button', { name: 'Go on playing' }).click();
  await yourTurn(ana);
  await expect.poll(() => tableOf(ana)).toEqual(third);
});

/** What the day has added to your statistics (D-110): games and bids against bots. */
const counted = (page: Page) => page.evaluate(() => {
  const { bots } = JSON.parse(localStorage.getItem('jg-stats')!) as { bots: { games: number; bids: [number, number][] } };
  return [bots.games, bots.bids.reduce((n, b) => n + b[1], 0)];
});

test('it counts once: the result to copy, and a second game without a score', async ({ browser }) => {
  // Only Chromium lets a test read the real clipboard; in the others a pretended one takes its place (below).
  const real = browser.browserType().name() === 'chromium';
  const page = await openPage(browser, CHRISTMAS_EVE, real ? { permissions: ['clipboard-read', 'clipboard-write'] } : {});
  await page.goto(`${server.url}/#solo`);
  await page.evaluate((game) => localStorage.setItem('jg-daily-4', game), almostDone());
  await page.reload();
  await start(page);
  await expect(page.locator('.round')).toContainText('Round 4');
  await autoplay(page);
  const line = page.locator('.daily-line');
  await expect(line).toHaveText(/^Jester's Gambit, 24 Dec: -?\d+ points?, \d of 4 bids$/, { timeout: 60_000 });
  const text = (await line.textContent())!;
  const points = Number(text.match(/: (-?\d+)/)![1]);
  await expect(page.locator('.summary tbody tr').filter({ hasText: 'You' })).toContainText(String(points));
  if (!real) {
    await page.evaluate(() => {
      let copied = '';
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => { copied = t; }, readText: async () => copied } });
    });
  }
  await page.getByRole('button', { name: 'Copy result' }).click();
  await expect(page.getByRole('button', { name: 'Copied!' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);

  // Blocked clipboard: the line to copy by hand.
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('blocked')); });
  await page.getByRole('button', { name: /Copy result|Copied!/ }).click();
  await expect(page.getByRole('textbox', { name: 'Your result' })).toHaveValue(text);
  await page.getByRole('button', { name: 'Done' }).click();

  // On the solo page: today's result on the button. It opens the result again, also after a reload.
  const before = await savedDays(page);
  expect(await counted(page)).toEqual([1, 4]);
  await page.getByRole('button', { name: 'Back to Solo' }).click();
  await expect(panel(page).getByRole('button')).toHaveText(`Today: ${text.split(': ')[1]}`);
  await page.reload();
  await panel(page).getByRole('button').click();
  await expect(line).toHaveText(text);

  // Again: the same cards, but it says that it doesn't count, and nothing is written down.
  await page.getByRole('button', { name: 'Play again without a score' }).click();
  await expect(page.locator('.round')).toContainText('Round 1');
  await expect(page.locator('.topbar')).toContainText('No score');
  await yourTurn(page);
  await autoplay(page, 2);
  await expect(page.locator('.round')).toContainText('Round 2', { timeout: 60_000 });
  expect(await savedDays(page)).toEqual(before);
  await page.reload();
  await expect(line).toHaveText(text);
  expect(await counted(page)).toEqual([1, 4]); // in your statistics it is one game as well

  // The next day there is a new one.
  await page.clock.setFixedTime(NEXT_DAY);
  await page.goto(`${server.url}/#solo`);
  await expect(panel(page)).toContainText('25 Dec');
  await expect(panel(page).getByRole('button', { name: "Play today's deal" })).toBeVisible();
});

test('midnight, a second window and damaged data', async ({ browser }) => {
  const page = await openPage(browser, CHRISTMAS_EVE);
  await start(page);
  await yourTurn(page);
  // The same game in a second window, left behind by the first.
  const other = await page.context().newPage(); // the date is the same for all windows of a profile
  await installSpeed(other, 6);
  await other.goto(`${server.url}/#daily`);
  await yourTurn(other);
  await autoplay(page, 2);
  await expect(page.locator('.round')).toContainText('Round 2', { timeout: 60_000 });
  await yourTurn(page);
  await other.locator('.prompt button.bid:enabled').first().click();
  await expect(other.locator('.round')).toContainText('Round 2');
  await expect.poll(() => tableOf(other)).toEqual(await settled(page));
  await other.close();

  // After midnight the game that was begun keeps its date.
  const cards = await settled(page);
  await page.clock.setFixedTime(NEXT_DAY);
  await page.reload();
  await yourTurn(page);
  await expect.poll(() => tableOf(page)).toEqual(cards);
  await page.goto(`${server.url}/#solo`);
  await expect(panel(page)).toContainText('24 Dec');

  // What can't be read is as if it had never been there.
  await page.evaluate(() => localStorage.setItem('jg-daily-4', '{"2026-12-24":{"moves":[0,'));
  await page.reload();
  await expect(panel(page)).toContainText('25 Dec');
  await panel(page).getByRole('button', { name: "Play today's deal" }).click();
  await yourTurn(page);

  // A move that isn't possible any more (the bots play differently after an update, say): on from the last one that is.
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const days = JSON.parse(almostDone()) as Record<string, { moves: unknown[] }>;
  days['2026-12-24']!.moves[6] = 'no such card';
  await page.clock.setFixedTime(CHRISTMAS_EVE);
  await page.evaluate((all) => localStorage.setItem('jg-daily-4', all), JSON.stringify(days));
  await page.reload();
  await yourTurn(page);
  await expect.poll(async () => (await savedDays(page))['2026-12-24']!.moves.length).toBe(6);
  expect(errors).toEqual([]);
});
