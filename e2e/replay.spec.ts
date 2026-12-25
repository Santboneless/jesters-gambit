// The trick that decided a game, in one line with its results, and shown again (D-136). Which trick it is, is tested in
// packages/game-engine/test/turningpoint.test.ts; here the page has to say and show the same. SHOTS=<folder> keeps pictures,
// LOOK=clockwork takes the other theme.
import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, BrowserContextOptions, Locator, Page } from '@playwright/test';
import { getPlayerView, sortHand, turningPoint } from '@wizard/game-engine';
import type { PlayerView } from '@wizard/game-engine';
import { YOU, newDaily, nextStep, yourMove } from '../apps/web/src/daily.ts';
import { remember } from '../apps/web/src/decided.ts';
import type { Decided, Kept } from '../apps/web/src/decided.ts';
import { WINDOWS, unreachable } from './reach.ts';
import { installRectOf } from './rect.ts';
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

async function openPage(browser: Browser, speed: number, opts: BrowserContextOptions = {}): Promise<Page> {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1366, height: 768 }, ...opts });
  open.push(ctx);
  await installRectOf(ctx);
  await ctx.addInitScript((look) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    if (look) localStorage.setItem('jg-look', look);
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
  }, process.env['LOOK'] ?? '');
  const page = await ctx.newPage();
  await installSpeed(page, speed);
  return page;
}
/** Plays this page's turns: the lowest bid, the first card that is allowed. */
const autoplay = (page: Page) => page.evaluate(() => {
  window.setInterval(() => {
    const pick = (sel: string) => document.querySelector<HTMLButtonElement>(sel);
    (pick('.next-round-btn') ?? pick('.duel-picks button:enabled') ?? pick('.prompt button.bid:enabled') ?? pick('.cardbtn.legal') ?? pick('.suit-btn'))?.click();
  }, 200);
});
const told = (views: Iterable<PlayerView>): Decided | null => {
  const kept = new Map<number, Kept>();
  let last: PlayerView | null = null;
  for (const v of views) remember(kept, (last = v));
  const point = last && turningPoint(last, [...kept.values()]);
  return point && { point, kept: kept.get(point.round)! };
};
/** What `autoplay` makes of this day's deal: the bots play the same whenever the player does. */
function playedOut(day: number): Decided | null {
  let d = newDaily(`2026-12-${String(day).padStart(2, '0')}`, 'You');
  const views = [getPlayerView(d.game, YOU)];
  while (d.game.phase !== 'gameOver') {
    const v = views.at(-1)!;
    const next = nextStep(d);
    if (next) d = next;
    else {
      const r = yourMove(d, v.phase === 'bidding' ? { type: 'bid', bid: 0 } : { type: 'play', cardId: sortHand(v.hand).find((c) => v.legalCardIds.includes(c.id))!.id });
      if (!r.ok) throw new Error(r.error.message);
      d = r.daily;
    }
    views.push(getPlayerView(d.game, YOU));
  }
  return told(views);
}
/** A Jester breaks somebody's bid on the 28th; on the 6th nothing stands out. */
const [JESTER_DAY, DULL_DAY] = [28, 6];
async function playDay(page: Page, day: number) {
  await page.clock.setFixedTime(new Date(2026, 11, day, 21, 0));
  await page.goto(`${server.url}/#daily`);
  await autoplay(page);
  await expect(page.getByRole('region', { name: 'Game over' })).toBeVisible({ timeout: 60_000 });
}
const line = (page: Page) => page.locator('.deciding');
const watch = (page: Page) => line(page).getByRole('button', { name: 'Watch' });
const shown = (page: Page) => page.getByRole('dialog');
const nameIn = ({ kept }: Decided, id: string) => kept.view.players.find((p) => p.id === id)!.name;
const shot = async (page: Page, name: string) => {
  const dir = process.env['SHOTS'];
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: `${dir}/${process.env['LOOK'] || 'medieval'}-${name}.png` });
};

test('the daily deal, by keyboard: a Jester broke a bid; the trick is shown card by card, again, and closed', async ({ browser }) => {
  const what = playedOut(JESTER_DAY)!;
  const { point } = what;
  expect([point.how, point.card?.kind]).toEqual(['breaks', 'jester']);
  const words = `${nameIn(what, point.by!)}'s ${process.env['LOOK'] === 'clockwork' ? '' : 'Jester '}`;
  const page = await openPage(browser, SKIP);
  await playDay(page, JESTER_DAY);
  await expect(line(page)).toContainText(`Round ${point.round}, ${words}`);
  await expect(line(page)).toContainText(`breaks ${nameIn(what, point.bidder)}'s bid`);

  await watch(page).focus();
  await setSpeed(page, 4);
  await page.evaluate(() => {
    const came: string[] = [];
    Object.assign(window, { __came: came });
    new MutationObserver(() => {
      const now = [...document.querySelectorAll<HTMLElement>('.replay .trick figure')].map((f) => f.dataset.card).join();
      if (now && now !== came.at(-1)) came.push(now);
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.keyboard.press('Enter');
  const cards = shown(page).locator('.trick figure');
  await expect(shown(page)).toHaveAccessibleName(new RegExp(`breaks ${nameIn(what, point.bidder)}'s bid`));
  // The table as it stood: this round, and the bids of then.
  await expect(shown(page).locator('.round')).toHaveText(`Round ${point.round} / 4`);
  const trick = what.kept.tricks[point.trick]!;
  for (const p of what.kept.view.players) await expect(shown(page).locator(`[data-seat="${p.id}"] .pips .sr-only`)).toContainText(`bid ${p.bid}, won`);
  await expect(cards).toHaveCount(trick.cards.length);
  // One after the other, as they were played.
  expect(await page.evaluate(() => (window as unknown as { __came: string[] }).__came)).toEqual(trick.cards.map((_, n) => trick.cards.slice(0, n + 1).map((c) => c.card.id).join()));
  const end = `Otherwise ${nameIn(what, point.instead)} would have won.`;
  await expect(shown(page)).toContainText(end);
  await expect(shown(page).locator('.trick figure.won')).toHaveAttribute('data-by', trick.winner);
  await expect(shown(page).locator('.hand')).not.toContainText('Your hand');
  // It stays there, and nothing of the table's own is offered.
  await page.waitForTimeout(1500);
  await expect(cards).toHaveCount(trick.cards.length);
  await expect(shown(page).locator('.hand').getByRole('button')).toHaveText(['Again', 'Close']);

  await expect(shown(page).getByRole('button', { name: 'Again' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(cards).toHaveCount(1);
  await expect(shown(page)).not.toContainText(end);
  await expect(shown(page).getByRole('button', { name: 'Again' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(shown(page).getByRole('button', { name: 'Close' })).toBeFocused();
  await expect(shown(page)).toContainText(end);
  await page.keyboard.press('Enter');
  await expect(shown(page)).toHaveCount(0);
  await expect(watch(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(shown(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(shown(page)).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Game over' })).toBeVisible();

  // The page forgets with a reload, and says nothing rather than something it hasn't seen.
  await page.reload();
  await expect(page.getByRole('region', { name: 'Game over' })).toBeVisible();
  await expect(line(page)).toHaveCount(0);
});

test('a game that no single trick decided says nothing', async ({ browser }) => {
  expect(playedOut(DULL_DAY)).toBeNull();
  const page = await openPage(browser, SKIP);
  await playDay(page, DULL_DAY);
  await expect(line(page)).toHaveCount(0);
});

// Phones play on their side (D-141); narrow windows with a mouse stay as they are.
const SIDEWAYS = [[844, 390], [667, 375]] as const;
for (const touch of [true, false]) test(`${touch ? 'by touch, on phones on their side' : 'by mouse, in every window'}: the results keep their buttons, and the trick, its words and both buttons are in sight`, async ({ browser }) => {
  const press = (what: Locator) => (touch ? what.tap() : what.click());
  const page = await openPage(browser, SKIP, touch ? { viewport: { width: 844, height: 390 }, hasTouch: true } : {});
  await playDay(page, JESTER_DAY);
  const wrong: string[] = [];
  for (const [width, height] of touch ? SIDEWAYS : [...WINDOWS, [1366, 585] as const]) {
    await page.setViewportSize({ width, height });
    await expect(line(page)).toBeAttached();
    for (const w of await unreachable(page, [{ what: '.deciding > button', how: 'scrolls' }, { what: '.overlay-foot .row button', how: 'now' }])) wrong.push(`${width}x${height} ${w}`);
    await watch(page).scrollIntoViewIfNeeded();
    await shot(page, `${width}x${height}${touch ? '-touch' : ''}-line`);
    await press(watch(page));
    await expect(shown(page)).toContainText(/Otherwise .* would have won/);
    for (const w of await unreachable(page, [{ what: '.replay h2', how: 'now' }, { what: '.replay .hand button', how: 'now' }])) wrong.push(`${width}x${height} ${w}`);
    // Every card: in the window, and not under the words. In low, wide windows (D-141) the words stand beside the cards and touch none.
    const hidden = await page.evaluate(() => {
      const words = window.rectOf(document.querySelector('.replay h2')!);
      const share = matchMedia('(min-aspect-ratio: 13/10) and (max-height: 760px)').matches ? 0 : 0.5;
      return [...document.querySelectorAll('.replay .trick figure .cardwrap')].map((c) => window.rectOf(c))
        .filter((r) => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight || r.width < 16
          || (Math.min(r.right, words.right) - Math.max(r.left, words.left) > r.width * share && Math.min(r.bottom, words.bottom) - Math.max(r.top, words.top) > r.height * share)).length;
    });
    if (hidden) wrong.push(`${width}x${height}: ${hidden} cards can't be seen`);
    await shot(page, `${width}x${height}${touch ? '-touch' : ''}-trick`);
    await press(shown(page).getByRole('button', { name: 'Close' }));
    await expect(shown(page)).toHaveCount(0);
  }
  expect(wrong).toEqual([]);
});

test('with a controller: down to the line, watch, again, back', async ({ browser }) => {
  const page = await openPage(browser, SKIP);
  await page.addInitScript(() => {
    const pad = { index: 0, id: 'made up', connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
    navigator.getGamepads = () => [pad as unknown as Gamepad];
    document.hasFocus = () => true;
    Object.assign(window, { __press: (i: number, on: boolean) => { Object.assign(pad.buttons[i]!, { pressed: on, value: on ? 1 : 0 }); } });
  });
  await playDay(page, JESTER_DAY);
  await setSpeed(page, 1);
  const frames = () => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => r())))));
  const press = async (button: number) => {
    for (const on of [true, false]) {
      await page.evaluate(([i, on]) => (window as unknown as { __press: (i: number, on: boolean) => void }).__press(i, on), [button, on] as const);
      await frames();
    }
  };
  const [A, B, UP] = [0, 1, 12];
  await press(A); // wakes it up
  for (let i = 0; i < 6 && !(await watch(page).evaluate((e) => e === document.activeElement)); i++) await press(UP);
  await expect(watch(page)).toBeFocused();
  await press(A);
  await expect(shown(page).getByRole('button', { name: 'Again' })).toBeFocused();
  await expect(shown(page).locator('.trick figure')).toHaveCount(2);
  await press(A);
  await expect(shown(page).locator('.trick figure')).toHaveCount(0);
  await expect(shown(page).getByRole('button', { name: 'Again' })).toBeFocused();
  await press(B);
  await expect(shown(page)).toHaveCount(0);
  await expect(watch(page)).toBeFocused();
});

test('online: only from what this player was sent', async ({ browser }) => {
  // Real time on the server, and its cards are new every time: what the page says has to fit what it was sent, also if that is nothing.
  test.setTimeout(240_000);
  const page = await openPage(browser, 1);
  const views: PlayerView[] = [];
  page.on('websocket', (ws) => ws.on('framereceived', ({ payload }) => {
    const m = JSON.parse(String(payload)) as { t: string; view?: PlayerView | null };
    if (m.t === 'game' && m.view) views.push(m.view);
  }));
  await page.goto(server.url);
  await page.getByPlaceholder('e.g. Sam').fill('Ana');
  await page.getByRole('button', { name: 'Create room' }).click();
  for (const n of [2, 3]) {
    await page.getByRole('button', { name: 'Add medium bot' }).click();
    await expect(page.getByRole('heading', { name: `Players (${n})` })).toBeVisible();
  }
  await page.getByText('Additional game modes and options').click();
  await page.getByRole('textbox', { name: /^Rounds/ }).fill('2');
  await page.getByRole('textbox', { name: /^Rounds/ }).press('Enter');
  await page.getByRole('button', { name: "I'm ready" }).click();
  await page.getByRole('button', { name: 'Start game with 3 players' }).click();
  await autoplay(page);
  await expect(page.getByRole('region', { name: 'Game over' })).toBeVisible({ timeout: 120_000 });
  const what = told(views);
  if (!what) return expect(line(page)).toHaveCount(0);
  await expect(line(page)).toContainText(`Round ${what.point.round}, `);
  await expect(line(page)).toContainText(`${what.point.how} ${what.point.bidder === what.kept.view.you ? 'your' : `${nameIn(what, what.point.bidder)}'s`} bid`);
  await watch(page).click();
  await expect(shown(page).locator('.trick figure')).toHaveCount(3);
  await expect(shown(page)).toContainText(/Otherwise .* would have won/);
});
