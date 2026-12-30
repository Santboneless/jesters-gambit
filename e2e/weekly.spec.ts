// The weekly challenge (D-137): one game a week with odd rules, from the daily deal's panel to the text for the group chat.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from '@playwright/test';
import { chooseBotMove, createRng, currentPlayerId, gameWinner, getPlayerView } from '@wizard/game-engine';
import { YOU, daysBefore, nextStep, withGame, yourMove } from '../apps/web/src/daily.ts';
import type { Daily } from '../apps/web/src/daily.ts';
import { MIXES, mixOf, mixTitle, newWeekly } from '../apps/web/src/weekly.ts';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { SKIP, installSpeed, setSpeed } from './speed.ts';

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
const open: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await server.stop();
});

/** The Monday of the next week with these rules. */
const weekWith = (name: string): string => MIXES.map((_, i) => daysBefore('2026-12-21', -7 * i)).find((w) => mixOf(w).name === name)!;
/** That many days into a week, in the evening. */
function evening(monday: string, day: number): Date {
  const [y, m, d] = daysBefore(monday, -day).split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d, 21, 0);
}

async function openPage(browser: Browser, date: Date, opts: BrowserContextOptions = {}, look = 'medieval'): Promise<Page> {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', ...opts });
  open.push(ctx);
  await ctx.addInitScript((look) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    localStorage.setItem('jg-look', look);
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
  }, look);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(date); // only the date: timers go on
  await installSpeed(page, SKIP);
  return page;
}
const panel = (page: Page) => page.getByRole('region', { name: /^Weekly challenge/ });
/** The one button that starts it, beside those that show the odd rules as an example (D-158). */
const go = (page: Page) => page.getByRole('dialog', { name: 'Weekly challenge' }).getByRole('button', { name: "Let's play" });
const rules = (page: Page) => page.getByRole('dialog', { name: 'Weekly challenge' });
const text = (page: Page) => page.locator('.daily-text');
const weeks = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('jg-weekly') ?? '{}') as Record<string, { moves: (string | number)[]; result?: { points: number } }>);

/** Plays inside the page until a round begins, or to the end: a side bet and a changed bid wherever there is one to make. */
async function autoplay(page: Page, untilRound = 99) {
  await page.evaluate((stopAt) => {
    const w = window as unknown as { __auto?: number };
    clearInterval(w.__auto);
    w.__auto = window.setInterval(() => {
      if (Number(document.querySelector('.round')?.textContent?.match(/Round (\d+)/)?.[1] ?? 0) >= stopAt) return clearInterval(w.__auto);
      const pick = (sel: string) => [...document.querySelectorAll<HTMLButtonElement>(sel)].find((b) => !b.disabled);
      const next = pick('.next-round-btn') ?? pick('.coin-calls button');
      if (next) return next.click();
      const bet = document.querySelector('.side-bet .num') ? null : pick('.side-bet .sb-btn:nth-child(2)');
      if (bet) return bet.click();
      const tricks = document.querySelector('.side-bet .num.on') ? null : pick('.side-bet .num');
      (tricks || pick('.prompt button.bid') || pick('.prompt .sb-row .num') || pick('.prompt .sb-row .sb-btn') || pick('.cardbtn.legal'))?.click();
    }, 200);
  }, untilRound);
}

test('from the panel with the keyboard, over a reload to the end: it counts once, and a missed week is no matter', async ({ browser }) => {
  const monday = weekWith('side bets and the double-edged sword');
  const page = await openPage(browser, evening(monday, 3));
  await page.goto(`${server.url}/#solo`);
  await expect(panel(page)).toContainText('This week: Side bets and the double-edged sword.');
  const weekly = panel(page).getByRole('button').last(); // (the one before it shows the odd rules as an example, D-158)
  await expect(weekly).toHaveText("Play this week's");
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Start the story' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: "Play today's deal" })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(weekly).toBeFocused();
  await page.keyboard.press('Enter');

  // First the odd rules. The bots wait until they are read.
  await expect(rules(page)).toContainText('Side bets');
  await expect(rules(page)).toContainText('Double-edged sword');
  await expect(go(page)).toBeFocused();
  await page.waitForTimeout(300); // more than ten bids' time for a bot
  await expect(page.locator('.seats')).not.toContainText(/bid \d/i);
  await page.keyboard.press('Enter');
  await expect(rules(page)).toBeHidden();
  await expect(page.locator('.round')).toContainText('/ 5');
  await expect(page.locator('.topbar')).toContainText('Weekly');

  // A reload in the middle: the same cards, and no rules to read again. On the solo page it says that it goes on.
  await autoplay(page, 3);
  await expect(page.locator('.round')).toContainText('Round 3', { timeout: 60_000 });
  await expect(page.locator('.prompt h2')).toContainText('Your turn', { timeout: 30_000 });
  const hand = () => page.getByRole('region', { name: 'Your hand' }).getByRole('button').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')!.replace(/ \(.*/, '')));
  const cards = await hand();
  await page.goto(`${server.url}/#solo`);
  await page.reload();
  await panel(page).getByRole('button', { name: 'Weekly: go on' }).click();
  await expect(page.locator('.round')).toContainText('Round 3');
  await expect.poll(hand).toEqual(cards);
  await expect(rules(page)).toBeHidden();

  await autoplay(page);
  await expect(text(page)).toHaveText(/^Jester's Gambit, \d+ .*to \d+ \w+\sSide bets and the double-edged sword\s-?\d+ points?, (1st|2nd|3rd|4th) of 4\s[✅❌]{5} \d of 5 bids$/u, { timeout: 90_000 });
  const sent = (await text(page).textContent())!;
  const { moves, result } = (await weeks(page))[monday]!;
  expect(sent).toContain(`${result!.points} point`);
  expect(moves.some((m) => /^\d+ bot\d \d+$/.test(String(m))), 'a bid with a side bet').toBe(true);
  expect(moves.some((m) => /^(bot\d -?\d+|-)$/.test(String(m))), 'an answer to the sword').toBe(true);

  // Afterwards only for fun, and the daily deal and its days in a row know nothing of it.
  const before = await weeks(page);
  await page.getByRole('button', { name: 'Play again without a score' }).click();
  await expect(page.locator('.topbar')).toContainText('No score');
  await autoplay(page, 2);
  await expect(page.locator('.round')).toContainText('Round 2', { timeout: 60_000 });
  expect(await weeks(page)).toEqual(before);
  expect(await page.evaluate(() => [localStorage.getItem('jg-daily-4'), localStorage.getItem('jg-daily-played')])).toEqual([null, null]);
  await page.goto(`${server.url}/#solo`);
  await expect(weekly).toHaveAccessibleName(new RegExp(`^Week: ${result!.points} points?, \\d of 5 bids$`));
  await expect(page.getByRole('button', { name: "Play today's deal" })).toBeVisible();
  await weekly.click();
  await expect(text(page)).toHaveText(sent);

  // Two weeks later: a new one, and not a word about the week without.
  await page.clock.setFixedTime(evening(monday, 14));
  await page.goto(`${server.url}/#solo`);
  await page.reload();
  await expect(panel(page)).toContainText(`This week: ${mixTitle(mixOf(daysBefore(monday, -14)))}.`);
  await expect(weekly).toHaveText("Play this week's");
  await expect(panel(page)).not.toContainText(/last|miss|row/i);
});

test('Sunday midnight in the middle of a game: it is finished first, then the new week with its own rules', async ({ browser }) => {
  const monday = weekWith('absolute chaos');
  const page = await openPage(browser, evening(monday, 6));
  await page.goto(`${server.url}/#weekly`);
  await go(page).click();
  await autoplay(page, 5);
  await expect(page.locator('.round')).toContainText('Round 5', { timeout: 60_000 });
  await page.clock.setFixedTime(evening(monday, 7));
  await page.goto(`${server.url}/#solo`);
  await page.reload();
  await expect(panel(page)).toContainText('Last week, still open: Absolute chaos.');
  await panel(page).getByRole('button', { name: 'Weekly: go on' }).click();
  await autoplay(page);
  await expect(text(page)).toContainText('Absolute chaos', { timeout: 60_000 });
  await page.getByRole('button', { name: "This week's challenge" }).click();
  await expect(rules(page)).toContainText('Big deck');
  await go(page).click();
  await expect(page.locator('.round')).toContainText('Round 1');
});

/** A week that a good player wins, up to the last card that is yours, as it is saved. */
function oneCardLeft(): { monday: string; saved: string } {
  for (let i = 0; i < 50; i++) {
    const monday = daysBefore('2026-12-21', -7 * i);
    let d = newWeekly(monday, 'You');
    let before: Daily = d;
    while (d.game.phase !== 'gameOver') {
      if (currentPlayerId(d.game) !== YOU) { d = nextStep(d)!; continue; }
      const r = yourMove(d, chooseBotMove(getPlayerView(d.game, YOU), 'hard', { rng: createRng(d.steps) })!);
      if (!r.ok) throw new Error(r.error.message);
      before = d;
      d = r.daily;
    }
    if (gameWinner(d.game) === YOU && !d.game.duel) return { monday, saved: JSON.stringify(withGame({}, before)) };
  }
  throw new Error('no such week');
}

test('a week that was won is counted, once, and no achievement asks for it (D-199)', async ({ browser }) => {
  const { monday, saved } = oneCardLeft();
  const page = await openPage(browser, evening(monday, 2));
  await page.addInitScript((game) => { if (!localStorage.getItem('jg-weekly')) localStorage.setItem('jg-weekly', game); }, saved);
  await page.goto(`${server.url}/#weekly`);
  await page.locator('.cardbtn.legal').click();
  const news = page.locator('.new-achievements');
  // What any game can bring, this one brings too.
  await expect(news).toContainText(/The crown fits|more, on the page/, { timeout: 30_000 });
  const have = () => page.evaluate(() => (JSON.parse(localStorage.getItem('jg-achievements')!) as { have: Record<string, string> }).have);
  expect((await have())['win']).toBe(`weekly-${monday}:you`);
  expect(Object.keys(await have())).not.toContain('odd');
  await page.reload();
  expect((await have())['win']).toBe(`weekly-${monday}:you`);
});

test('a page that stays open over midnight names the new deal and the new week, and so do last week\'s results (#33)', async ({ browser }) => {
  const monday = weekWith('half-blind bidding and side bets');
  const page = await openPage(browser, evening(monday, 6));
  await page.goto(`${server.url}/#solo`);
  const day = page.locator('.daily-date');
  const sunday = (await day.textContent())!;
  await expect(panel(page)).toContainText('This week: Half-blind bidding and side bets.');
  // The clock alone: nobody touches the page.
  await page.clock.setFixedTime(evening(monday, 7));
  await expect(panel(page)).toContainText('This week: Absolute chaos.', { timeout: 10_000 });
  await expect(day).not.toHaveText(sunday);
  // The button is called what is written on it, and more.
  await expect(panel(page).getByRole('button', { name: /^Play/ })).toHaveAccessibleName("Play this week's challenge: absolute chaos");
  await expect(panel(page).getByRole('button', { name: /^Play/ })).toHaveText("Play this week's");
  // Coming back to the tab is enough; nobody waits for the next look at the clock.
  await setSpeed(page, 1);
  await page.clock.setFixedTime(evening(monday, 14));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(panel(page)).toContainText('This week: Big deck.', { timeout: 3000 });

  // The results of a game that was finished on Sunday.
  const { monday: won, saved } = oneCardLeft();
  const late = await openPage(browser, evening(won, 6));
  await late.addInitScript((game) => { if (!localStorage.getItem('jg-weekly')) localStorage.setItem('jg-weekly', game); }, saved);
  await late.goto(`${server.url}/#weekly`);
  await late.locator('.cardbtn.legal').click();
  await expect(late.getByRole('button', { name: 'Back to Solo' })).toBeVisible({ timeout: 30_000 });
  const next = late.getByRole('button', { name: "This week's challenge" });
  await expect(next).toHaveCount(0);
  await late.clock.setFixedTime(evening(won, 7));
  await next.click();
  await expect(rules(late)).toBeVisible();
});

for (const look of ['medieval', 'clockwork']) {
  test(`with a finger on phones, and in low windows: panel, rules and button are in reach (${look})`, look === 'medieval' ? { tag: '@quick' } : {}, async ({ browser }) => {
    const longest = weekWith('six colours and the double-edged sword');
    for (const [width, height] of [[320, 568], [390, 844], [667, 331], [844, 390]] as const) {
      const page = await openPage(browser, evening(longest, 0), { viewport: { width, height }, hasTouch: true }, look);
      await page.goto(`${server.url}/#solo`);
      const weekly = page.getByRole('button', { name: /^Play this week's challenge/ });
      await weekly.scrollIntoViewIfNeeded();
      const box = (await weekly.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.height).toBeCloseTo((await page.getByRole('button', { name: 'Set up a game' }).boundingBox())!.height, 0); // as big as the others
      await weekly.tap();
      const start = rules(page).getByRole('button', { name: "Let's play" });
      await expect(start).toBeInViewport({ ratio: 1 });
      expect(await rules(page).evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
      // The last of the rules isn't hidden behind the button.
      const last = rules(page).getByRole('listitem').last();
      await last.scrollIntoViewIfNeeded();
      await rules(page).evaluate((d) => d.scrollTo(0, d.scrollHeight));
      expect((await last.boundingBox())!.y + (await last.boundingBox())!.height).toBeLessThanOrEqual((await start.boundingBox())!.y);
      await start.tap();
      await expect(rules(page)).toBeHidden();
      if (width > height) {
        await expect(page.locator('.prompt h2')).toContainText('Your turn', { timeout: 30_000 });
        await page.locator('button.bid').first().tap();
        await expect(page.locator('.seat.me .seat-stats')).not.toContainText('bidding');
      }
      await page.context().close();
      open.pop();
    }
  });
}

/** A week that has come to your bid in the last round, as it is saved. */
function lastBid(monday: string): string {
  let d = newWeekly(monday, 'You');
  while (d.game.round < 5 || currentPlayerId(d.game) !== YOU) {
    if (currentPlayerId(d.game) !== YOU) { d = nextStep(d)!; continue; }
    const r = yourMove(d, chooseBotMove(getPlayerView(d.game, YOU), 'easy', { rng: createRng(d.steps) })!);
    if (!r.ok) throw new Error(r.error.message);
    d = r.daily;
  }
  return JSON.stringify(withGame({}, d));
}

test('the last round on a small phone: eight bids in one line, and what the others bid stays in sight', async ({ browser }) => {
  const monday = weekWith('big deck');
  for (const look of ['medieval', 'clockwork']) {
    const page = await openPage(browser, evening(monday, 1), { viewport: { width: 667, height: 331 }, hasTouch: true }, look);
    await page.addInitScript((game) => localStorage.setItem('jg-weekly', game), lastBid(monday));
    await page.goto(`${server.url}/#weekly`);
    await expect(page.locator('.round')).toContainText('Round 5');
    const bids = page.locator('.prompt button.bid');
    await expect(bids).toHaveCount(8);
    expect(new Set(await bids.evaluateAll((all) => all.map((b) => Math.round(b.getBoundingClientRect().top)))).size, 'lines of bids').toBe(1);
    expect(await page.locator('.seat:not(.me) .seat-stats').evaluateAll((all) => all.filter((e) => {
      const r = e.getBoundingClientRect();
      return document.elementFromPoint(r.left + 8, r.top + r.height / 2)?.closest('.actionbar');
    }).map((e) => e.textContent)), 'under the question').toEqual([]);
  }
});
