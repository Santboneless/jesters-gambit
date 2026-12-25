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
/** The other button there is the weekly challenge (weekly.spec.ts). */
const dealButton = (page: Page) => panel(page).getByRole('button').first();
async function start(page: Page) {
  await page.goto(`${server.url}/#solo`);
  await dealButton(page).click();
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
/** Christmas Eve's game as it is saved when round 4 has been dealt, so that a test doesn't have to play the first three. `done`: to its end. */
function almostDone(done = false): string {
  let d = newDaily('2026-12-24', 'You');
  while (done ? d.game.phase !== 'gameOver' : d.game.round < 4) {
    const v = getPlayerView(d.game, YOU);
    const next = nextStep(d);
    if (next) { d = next; continue; }
    const r = yourMove(d, v.phase === 'bidding' ? { type: 'bid', bid: 0 } : v.phase === 'duel' ? { type: 'duelGuess', guess: 1 } : { type: 'play', cardId: v.legalCardIds[0]! });
    if (!r.ok) throw new Error(r.error.message);
    d = r.daily;
  }
  return JSON.stringify(withGame({}, d));
}
/** Days that were played before, as they were saved when there was no streak yet (D-130). */
const earlier = (...days: number[]) => Object.fromEntries(days.map((d) => [`2026-12-${d}`, { moves: [0], steps: 9, result: { points: 20, hits: 1, rounds: 4 } }]));
/** Leaves out what Windows adds to the end of a line on its clipboard. */
const clipboard = (page: Page) => page.evaluate(async () => (await navigator.clipboard.readText()).replaceAll('\r', ''));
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

test('it counts once: the text to copy with the days in a row, and a second game without a score', async ({ browser }) => {
  // Only Chromium lets a test read the real clipboard; in the others a pretended one takes its place (below).
  const real = browser.browserType().name() === 'chromium';
  const page = await openPage(browser, CHRISTMAS_EVE, real ? { permissions: ['clipboard-read', 'clipboard-write'] } : {});
  await page.goto(`${server.url}/#solo`);
  // Christmas Eve is the third day in a row; before a day that was missed there was only one.
  await page.evaluate((games) => localStorage.setItem('jg-daily-4', games), JSON.stringify({ ...earlier(20, 22, 23), ...JSON.parse(almostDone()) }));
  await page.reload();
  await expect(panel(page)).toContainText('2 days in a row. Your longest streak so far.');
  await start(page);
  await expect(page.locator('.round')).toContainText('Round 4');
  await autoplay(page);
  const shown = page.locator('.daily-text');
  await expect(shown).toHaveText(/^Jester's Gambit, 24 Dec\s-?\d+ points?, (1st|2nd|3rd|4th) of 4\s[✅❌]{4} \d of 4 bids\s3 days in a row$/u, { timeout: 60_000 });
  const text = (await shown.textContent())!;
  expect(text.split('\n')).toHaveLength(4);
  const [, points, hits] = text.match(/^(-?\d+) point[^]*(\d) of 4 bids/m)!;
  expect(text.match(/✅/gu) ?? []).toHaveLength(Number(hits));
  await expect(page.locator('.summary tbody tr').filter({ hasText: 'You' })).toContainText(points!);
  if (!real) {
    await page.evaluate(() => {
      let copied = '';
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => { copied = t; }, readText: async () => copied } });
    });
  }
  // The first button that the arrows reach.
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Copy result' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Copied!' })).toBeVisible();
  expect(await clipboard(page)).toBe(text);

  // Blocked clipboard: the text to copy by hand, already selected.
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('blocked')); });
  await page.getByRole('button', { name: /Copy result|Copied!/ }).click();
  const box = page.getByRole('textbox', { name: 'Your result' });
  await expect(box).toHaveValue(text);
  await expect(box).toBeFocused();
  expect(await box.evaluate((el: HTMLTextAreaElement) => el.selectionEnd - el.selectionStart)).toBe(text.length);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Done' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();

  // On the solo page: today's result on the button. It opens the result again, also after a reload.
  const before = await savedDays(page);
  expect(await counted(page)).toEqual([1, 4]);
  await page.getByRole('button', { name: 'Back to Solo' }).click();
  await expect(dealButton(page)).toHaveAccessibleName(new RegExp(`^Today: ${points} points?, ${hits} of 4 bids$`));
  await expect(dealButton(page)).toHaveText(new RegExp(`^Today: ${points} points?$`));
  await expect(panel(page)).toContainText('3 days in a row. Your longest streak so far.');
  await page.reload();
  await dealButton(page).click();
  await expect(shown).toHaveText(text);

  // Again: the same cards, but it says that it doesn't count, and nothing is written down.
  await page.getByRole('button', { name: 'Play again without a score' }).click();
  await expect(page.locator('.round')).toContainText('Round 1');
  await expect(page.locator('.topbar')).toContainText('No score');
  await yourTurn(page);
  await autoplay(page, 2);
  await expect(page.locator('.round')).toContainText('Round 2', { timeout: 60_000 });
  expect(await savedDays(page)).toEqual(before);
  await page.reload();
  await expect(shown).toHaveText(text);
  expect(await counted(page)).toEqual([1, 4]); // in your statistics it is one game as well

  // The next day there is a new one.
  await page.clock.setFixedTime(NEXT_DAY);
  await page.goto(`${server.url}/#solo`);
  await expect(panel(page)).toContainText('25 Dec');
  await expect(panel(page).getByRole('button', { name: "Play today's deal" })).toBeVisible();
  await expect(panel(page)).toContainText('3 days in a row');

  // A day without it: no reproach, only the longest streak.
  await page.clock.setFixedTime(new Date(2026, 11, 26, 9, 0));
  await page.reload();
  await expect(panel(page)).toContainText('26 Dec');
  await expect(panel(page)).toContainText('Longest streak: 3 days.');
  await expect(panel(page)).not.toContainText('in a row');
});

test("a phone's own window for sharing, and what happens when it is closed or fails", async ({ browser }) => {
  const page = await openPage(browser, CHRISTMAS_EVE, { viewport: { width: 844, height: 390 }, hasTouch: true });
  // A phone (on its side, as at every table: D-141) with a pretended window: neither Playwright's browsers nor a test can press anything in a real one.
  await page.addInitScript((game) => {
    localStorage.setItem('jg-daily-4', game);
    const w = window as unknown as { shared: ShareData[]; copied: string[]; answer: string };
    Object.assign(w, { shared: [], copied: [], answer: '' });
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q) => (q === '(hover: none) and (pointer: coarse)' ? { matches: true } as MediaQueryList : real(q));
    Object.defineProperty(navigator, 'share', { value: async (data: ShareData) => {
      if (w.answer) throw new DOMException('no', w.answer);
      w.shared.push(data);
    } });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => { w.copied.push(t); } } });
  }, almostDone(true));
  await page.goto(`${server.url}/#daily`);
  const button = page.locator('.daily-send');
  await expect(button).toHaveText('Share result');
  const text = await page.locator('.daily-text').textContent();
  expect(text).not.toContain('in a row'); // the first day
  const seen = () => page.evaluate(() => { const { shared, copied } = window as unknown as { shared: ShareData[]; copied: string[] }; return { shared, copied }; });
  const answer = (name: string) => page.evaluate((n) => { (window as unknown as { answer: string }).answer = n; }, name);
  await button.tap();
  await expect.poll(seen).toEqual({ shared: [{ text }], copied: [] });

  // Closed without sending it: nothing else happens. Not possible after all: copied.
  await answer('AbortError');
  await button.tap();
  await answer('NotAllowedError');
  await button.tap();
  await expect(button).toHaveText('Copied!');
  expect(await seen()).toEqual({ shared: [{ text }], copied: [text] });
  await expect(page.getByRole('dialog')).toHaveCount(0);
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
