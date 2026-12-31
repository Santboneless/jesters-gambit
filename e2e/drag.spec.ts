// A card of your hand pulled onto the table with the mouse or a finger (D-193, apps/web/src/drag.ts): it is played as with a
// click, or it goes back. Most tables here are made by the rules and pretended to come from a server (tables.ts), so that what
// the page sends back can be counted.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { LESSONS, applyAction, applyExtremeAction, currentPlayerId, extremeCurrentPlayer, getExtremeView, getPlayerView } from '@wizard/game-engine';
import type { Action, ExtremeState, GameState } from '@wizard/game-engine';
import { daysBefore } from '../apps/web/src/daily.ts';
import { MIXES, mixOf } from '../apps/web/src/weekly.ts';
import { installRectOf } from './rect.ts';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { SKIP, installSpeed } from './speed.ts';
import { YOU, fateMoments, installPretended, newGame, show, step, until } from './tables.ts';
import type { Table } from './tables.ts';
import { skipTale } from './told.ts';

// See tables.spec.ts.
test.use({ trace: 'off' });

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
const open: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await server.stop();
});

type Opts = { width?: number; height?: number; quiet?: boolean };
async function profile(browser: Browser, { width = 1366, height = 768, quiet = true }: Opts = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: quiet ? 'reduce' : 'no-preference', hasTouch: height < 420 || width < 800 });
  await skipTale(ctx);
  open.push(ctx);
  await installRectOf(ctx);
  await ctx.addInitScript(() => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    localStorage.setItem('jg-met-jester', '1');
    sessionStorage.setItem('jg-entered', '1');
  });
  return ctx.newPage();
}
/** A table without a real server: `played` tells which cards the page has asked to play. */
async function pretended(browser: Browser, opts?: Opts): Promise<Page> {
  const page = await profile(browser, opts);
  await installPretended(page);
  await page.addInitScript(() => {
    const sent: string[] = [];
    Object.assign(window, { sent });
    WebSocket.prototype.send = (line) => {
      const m = JSON.parse(String(line)) as { t: string; action?: { type: string; cardId?: string } };
      if (m.t === 'action' && m.action?.type === 'play') sent.push(m.action.cardId!);
    };
  });
  await page.goto(server.url);
  return page;
}
const played = (page: Page) => page.evaluate(() => (window as unknown as { sent: string[] }).sent);

/** Your turn to play in this round, with at least two cards that may be played (and one that may not). */
const yourTurn = (players = 4, table: Table = {}, round = 6, illegal = false, more: (s: GameState) => boolean = () => true): GameState =>
  until(newGame(players, table), (s) => {
    if (s.round < round || s.phase !== 'playing' || currentPlayerId(s) !== YOU) return false;
    const { hand, legalCardIds } = getPlayerView(s, YOU);
    return legalCardIds.length > 1 && (!illegal || legalCardIds.length < hand.length) && more(s);
  });
const afterPlay = (s: GameState, cardId: string): GameState => {
  const r = applyAction(s, { type: 'play', playerId: YOU, cardId } as Action);
  if (!r.ok) throw new Error(r.error.message);
  return r.state;
};

const cards = (page: Page, which = '') => page.locator(`.hand.dock .cardbtn${which}`);
const copy = (page: Page) => page.locator('.drag-air .pcard');
/** Where it is on the screen, in every browser (rect.ts). */
const box = (what: Locator) => what.evaluate((el) => { const { x, y, width, height } = window.rectOf(el); return { x, y, width, height }; });
const lit = (page: Page) => page.locator('.table.game[data-drop]');
/** The middle of what can be seen of a card: the next one lies over its right side. */
async function grip(page: Page, id: string) {
  const at = await box(cards(page, `[data-id="${id}"]`));
  return { x: at.x + at.width * 0.22, y: at.y + at.height * 0.6 };
}
const idOf = async (page: Page, which = '.legal', n = 0) => (await cards(page, which).nth(n).getAttribute('data-id'))!;
/** Somewhere over the table. */
const overTable = (page: Page) => { const { width, height } = page.viewportSize()!; return { x: width * 0.45, y: height * 0.42 }; };

type Pointer = { down(x: number, y: number): Promise<void>; move(x: number, y: number): Promise<void>; up(): Promise<void> };
const mouse = (page: Page): Pointer => ({
  down: async (x, y) => { await page.mouse.move(x, y); await page.mouse.down(); },
  move: (x, y) => page.mouse.move(x, y, { steps: 6 }),
  up: () => page.mouse.up(),
});
/** Chromium can be given real touches: there the browser decides itself whether it scrolls. The others get the events the page would see. */
async function finger(page: Page): Promise<Pointer> {
  let at = { x: 0, y: 0 };
  const way = (x: number, y: number) => Array.from({ length: 8 }, (_, i) => ({ x: at.x + ((x - at.x) * (i + 1)) / 8, y: at.y + ((y - at.y) * (i + 1)) / 8 }));
  if (page.context().browser()!.browserType().name() === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    return {
      down: async (x, y) => { at = { x, y }; await send('touchStart', [at]); },
      move: async (x, y) => { for (const p of way(x, y)) await send('touchMove', [p]); at = { x, y }; },
      up: async () => { await send('touchEnd', []); },
    };
  }
  const send = (type: string, x: number, y: number) => page.evaluate(([type, x, y]) => {
    const w = window as unknown as { touched?: Element };
    if (type === 'pointerdown') w.touched = document.elementFromPoint(x, y)!;
    (w.touched!.isConnected ? w.touched! : document.body).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 }));
  }, [type, x, y] as const);
  return {
    down: async (x, y) => { at = { x, y }; await send('pointerdown', x, y); },
    move: async (x, y) => { for (const p of way(x, y)) await send('pointermove', p.x, p.y); at = { x, y }; },
    up: async () => { await send('pointerup', at.x, at.y); },
  };
}
/** Takes a card and holds it over the table. */
async function pull(page: Page, p: Pointer, id: string, to = overTable(page)) {
  const { x, y } = await grip(page, id);
  await p.down(x, y);
  await p.move(to.x, to.y);
}
/** Everything as if nothing had happened. */
async function untouched(page: Page, count: number) {
  await expect(page.locator('.drag-air')).toHaveCount(0);
  await expect(page.locator('[data-held], [data-drop]')).toHaveCount(0);
  await expect(cards(page)).toHaveCount(count);
}

test('with the mouse: the card follows, the table says that it would be played, and let go there it is', { tag: '@quick' }, async ({ browser }) => {
  const page = await pretended(browser, { quiet: false });
  const s = yourTurn();
  await show(page, s);
  const id = await idOf(page);
  const m = mouse(page);
  const from = await grip(page, id);
  const lay = await box(cards(page, `[data-id="${id}"]`));
  await m.down(from.x, from.y);
  await m.move(from.x + 3, from.y - 5);
  await expect(copy(page)).toHaveCount(0); // that far it is still a click
  await m.move(from.x + 30, from.y - 20);
  await expect(copy(page)).toHaveCount(1);
  await expect(lit(page)).toHaveCount(0); // still over the hand
  // As big as it was, and it stays where it was taken. (It has risen a little under the mouse before.)
  const near = await box(copy(page));
  expect(Math.abs(near.width - lay.width)).toBeLessThan(5);
  expect(Math.abs(near.x - lay.x - 30)).toBeLessThan(4);
  expect(Math.abs(near.y - lay.y + 20)).toBeLessThan(22);
  // Nothing else on the page is touched while it moves.
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    new MutationObserver((all) => { for (const c of all) seen.push(`${c.type} ${(c.target as Element).className}`); }).observe(document.querySelector('.hand.dock')!, { subtree: true, childList: true, attributes: true });
  });
  const to = overTable(page);
  await m.move(to.x, to.y);
  await expect(lit(page)).toHaveCount(1);
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([]);
  const held = await box(copy(page));
  expect(Math.abs(held.x - (lay.x + to.x - from.x))).toBeLessThan(4);
  expect(await played(page)).toEqual([]);
  await m.up();
  expect(await played(page)).toEqual([id]);
  // Until the server has answered it waits where it was let go; then it flies on from there.
  await expect(lit(page)).toHaveCount(0);
  await page.evaluate(() => {
    new MutationObserver((_, o) => {
      const f = document.querySelector('.trick figure.from-hand');
      if (!f) return;
      o.disconnect();
      const flight = f.getAnimations().find((a) => (a as CSSAnimation).animationName === 'card-from-hand')!;
      flight.pause();
      flight.currentTime = 0;
    }).observe(document.querySelector('.table.game')!, { subtree: true, childList: true, attributes: true });
  });
  const answer = show(page, afterPlay(s, id), { fresh: false });
  await expect(page.locator('.trick figure.from-hand')).toHaveCount(1);
  const flies = await box(page.locator('.trick figure.from-hand .cardwrap'));
  expect(Math.abs(flies.x + flies.width / 2 - held.x - held.width / 2)).toBeLessThan(8);
  expect(Math.abs(flies.y + flies.height / 2 - held.y - held.height / 2)).toBeLessThan(8);
  await answer;
  await untouched(page, s.hands[YOU]!.length - 1);
  expect(await played(page)).toEqual([id]);
});

test('let go over the hand, outside the window, with Esc: it goes back and nothing is played; a click still plays', { tag: '@quick' }, async ({ browser }) => {
  for (const quiet of [true, false]) {
    const page = await pretended(browser, { quiet });
    const s = yourTurn();
    const all = s.hands[YOU]!.length;
    await show(page, s);
    const id = await idOf(page);
    const m = mouse(page);
    const home = await grip(page, id);
    // Out, and back onto the very same card: that isn't a click on it either.
    await pull(page, m, id);
    await m.move(home.x, home.y);
    await expect(lit(page)).toHaveCount(0);
    await m.up();
    await untouched(page, all);
    // Beside the cards, in their row.
    await pull(page, m, id);
    await m.move(30, page.viewportSize()!.height - 40);
    await m.up();
    await untouched(page, all);
    // Out of the window.
    await pull(page, m, id);
    await expect(lit(page)).toHaveCount(1);
    await m.move(-30, 300);
    await expect(lit(page)).toHaveCount(0);
    await m.up();
    await untouched(page, all);
    // Esc puts it back and doesn't open the menu. The mouse is still down over its place, and lets go there.
    await pull(page, m, id);
    await page.keyboard.press('Escape');
    await untouched(page, all);
    await m.move(home.x, home.y);
    await m.up();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // Esc again: now it is the menu's.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await played(page)).toEqual([]);
    await page.mouse.click(home.x, home.y);
    expect(await played(page)).toEqual([id]);
    await page.context().close();
  }
});

test('a card that may not be played stays where it is, and so does every card when it is not your turn', async ({ browser }) => {
  const page = await pretended(browser);
  const s = yourTurn(4, {}, 6, true);
  await show(page, s);
  const m = mouse(page);
  const tryIt = async (id: string, why: string) => {
    await pull(page, m, id);
    expect(await copy(page).count(), why).toBe(0);
    expect(await lit(page).count(), why).toBe(0);
    await m.up();
  };
  await tryIt(await idOf(page, '.illegal'), 'not allowed now');
  const others = until(s, (x) => x.phase === 'playing' && currentPlayerId(x) !== YOU && x.hands[YOU]!.length > 2);
  await show(page, others);
  await tryIt(await idOf(page, ''), "somebody else's turn");
  await show(page, until(newGame(4), (x) => x.round === 5 && x.phase === 'bidding' && currentPlayerId(x) === YOU));
  await tryIt(await idOf(page, ''), 'bidding');
  expect(await played(page)).toEqual([]);
});

test('while you hold a card the turn runs out, or a dialog opens: it is let go, and nothing is played by mistake', async ({ browser }) => {
  const page = await pretended(browser);
  const s = yourTurn();
  await show(page, s);
  const m = mouse(page);
  const id = await idOf(page);
  // A bot has played another card for you.
  await pull(page, m, id);
  await expect(copy(page)).toHaveCount(1);
  const other = await idOf(page, '.legal', 1);
  await show(page, afterPlay(s, other), { fresh: false });
  await untouched(page, s.hands[YOU]!.length - 1);
  await m.up();
  // It has played this very one.
  await show(page, s);
  await pull(page, m, id);
  await show(page, afterPlay(s, id), { fresh: false });
  await untouched(page, s.hands[YOU]!.length - 1);
  await m.up();
  // The page has gone on to your next turn meanwhile, and the card may be played there too: it is still let go.
  await show(page, s);
  await pull(page, m, id);
  const next = until(step(afterPlay(s, other)), (x) => x.phase === 'playing' && currentPlayerId(x) === YOU);
  await show(page, next, { fresh: false });
  await expect(copy(page)).toHaveCount(0);
  await m.up();
  // A dialog (the menu, with its key on the keyboard, would be Esc: that is ours; the scores have their own).
  const scored = yourTurn(4, {}, 6);
  await show(page, scored);
  await pull(page, m, await idOf(page));
  await expect(copy(page)).toHaveCount(1);
  await page.keyboard.press('s');
  await expect(page.getByRole('dialog')).toBeVisible();
  await untouched(page, scored.hands[YOU]!.length);
  await m.up();
  // The chat lies open beside the table: over it nothing is played.
  await show(page, s);
  await page.getByRole('button', { name: /^Chat/ }).click();
  const chat = await box(page.locator('.chat-panel'));
  await pull(page, m, id);
  await expect(lit(page)).toHaveCount(1);
  await m.move(chat.x + chat.width / 2, chat.y + chat.height / 2);
  await expect(lit(page)).toHaveCount(0);
  await m.up();
  await untouched(page, s.hands[YOU]!.length);
  expect(await played(page)).toEqual([]);
});

test('no answer from the server: the card goes back into the hand and can be played again', async ({ browser }) => {
  const page = await pretended(browser);
  const s = yourTurn();
  await show(page, s);
  const id = await idOf(page);
  const m = mouse(page);
  await pull(page, m, id);
  await m.up();
  await expect(copy(page)).toHaveCount(1);
  await untouched(page, s.hands[YOU]!.length);
  await pull(page, m, id);
  await m.up();
  expect(await played(page)).toEqual([id, id]);
});

test('with a finger on a phone on its side: pulled and played, put back, and a tap is still a tap', { tag: '@quick' }, async ({ browser }) => {
  const page = await pretended(browser, { width: 844, height: 390 });
  const s = yourTurn(4, {}, 6, true);
  const all = s.hands[YOU]!.length;
  await show(page, s);
  const f = await finger(page);
  const id = await idOf(page);
  const home = await grip(page, id);
  // Down again without going up first, then to the side and back: nothing.
  await pull(page, f, id);
  await expect(lit(page)).toHaveCount(1);
  await f.move(home.x + 40, home.y);
  await expect(lit(page)).toHaveCount(0);
  await f.up();
  await untouched(page, all);
  const no = await idOf(page, '.illegal');
  await pull(page, f, no);
  await expect(copy(page)).toHaveCount(0);
  await f.up();
  expect(await played(page)).toEqual([]);
  // Sideways first: this hand fits on the screen, so nothing is swiped.
  await f.down(home.x, home.y);
  await f.move(home.x + 60, home.y);
  await expect(copy(page)).toHaveCount(1);
  const to = overTable(page);
  await f.move(to.x, to.y);
  // The finger doesn't cover it.
  expect((await box(copy(page))).y).toBeLessThan(to.y - 30);
  await f.up();
  expect(await played(page)).toEqual([id]);
  expect(await page.evaluate(() => [scrollX, scrollY, document.querySelector('.hand.dock')!.scrollLeft])).toEqual([0, 0, 0]);
  await show(page, s);
  await page.touchscreen.tap(home.x, home.y);
  expect(await played(page)).toEqual([id, id]);
});

test('a hand that is wider than the screen is still swiped, and a card pulled up out of it', async ({ browser, browserName }) => {
  const page = await pretended(browser, { width: 768, height: 1024 }); // a tablet (phones play on their side, where every hand fits)
  const s = yourTurn(3, {}, 20);
  await show(page, s);
  const hand = page.locator('.hand.dock');
  await expect(hand).toHaveAttribute('data-long', '');
  const f = await finger(page);
  const id = await idOf(page);
  const left = () => hand.evaluate((h) => h.scrollLeft);
  await hand.evaluate((h) => { h.scrollLeft = 0; });
  // Sideways: the browser scrolls (only Chromium gets touches that it may answer), and nothing comes along.
  const { x, y } = await grip(page, id);
  const from = Math.max(x, 400);
  await f.down(from, y);
  await f.move(from - 200, y - 10);
  await expect(copy(page)).toHaveCount(0);
  await f.up();
  if (browserName === 'chromium') await expect.poll(left).toBeGreaterThan(40);
  await untouched(page, s.hands[YOU]!.length);
  expect(await played(page)).toEqual([]);
  // One that is in sight now.
  const seen = await cards(page, '.legal').evaluateAll((all) => all.map((c) => [c.getAttribute('data-id')!, c.getBoundingClientRect().left] as const).find(([, at]) => at > 20 && at < 600)![0]);
  await pull(page, f, seen);
  await f.up();
  expect(await played(page)).toEqual([seen]);
});

test('stacked decks, chaos, half-blind, twelve players: your card, also the second one of a trick, or one of somebody else\'s', async ({ browser }) => {
  const page = await pretended(browser);
  const tables: [string, GameState][] = [
    ['the second card of the trick', yourTurn(4, { modifiers: { stacked: true } }, 3, false, (s) => s.currentTrick.some((c) => c.playerId === YOU))],
    ['chaos', yourTurn(4, { modifiers: { chaos: true } }, 4)],
    ['half-blind', yourTurn(4, { modifiers: { halfBlind: true } }, 4)],
    ['twelve players', yourTurn(12, {}, 4)],
  ];
  for (const [what, s] of tables) {
    await test.step(what, async () => {
      await show(page, s);
      const before = (await played(page)).length;
      const id = await idOf(page, '.legal', 1);
      await pull(page, mouse(page), id);
      await expect(lit(page)).toHaveCount(1);
      await page.mouse.up();
      expect((await played(page)).slice(before)).toEqual([id]);
      await show(page, afterPlay(s, id), { fresh: false });
      await expect(page.locator(`.trick figure[data-card="${id}"]`)).toHaveCount(1);
      await untouched(page, getPlayerView(s, YOU).hand.length - 1);
    });
  }
});

test('Sealed Fate: pulled with the mouse and with a finger', async ({ browser }) => {
  const s = fateMoments(4, 1).find((m) => /-cards-you$/.test(m.name))!.state as ExtremeState;
  expect(extremeCurrentPlayer(s)).toBe(YOU);
  for (const small of [false, true]) {
    const page = await pretended(browser, small ? { width: 844, height: 390 } : {});
    await show(page, s);
    const id = await idOf(page);
    const p = small ? await finger(page) : mouse(page);
    await pull(page, p, id);
    await expect(lit(page)).toHaveCount(1);
    await p.up();
    expect(await played(page)).toEqual([id]);
    const r = applyExtremeAction(s, { type: 'play', playerId: YOU, cardId: id });
    if (!r.ok) throw new Error(r.error.message);
    await show(page, r.state, { fresh: false });
    await untouched(page, getExtremeView(r.state, YOU).hand.length);
    await page.context().close();
  }
});

/** Bids whatever is asked and waits until you may play. */
async function toPlay(page: Page) {
  await expect(async () => {
    await page.locator('.prompt button.bid:enabled').first().click({ timeout: 300 }).catch(() => {});
    expect(await cards(page, '.legal').count()).toBeGreaterThan(0);
  }).toPass({ timeout: 40_000 });
}
/** One card pulled onto the table of a real game: it lies there, and the hand has one less. */
async function pullAndPlay(page: Page) {
  const n = await cards(page).count();
  const id = await idOf(page);
  await pull(page, mouse(page), id);
  await expect(lit(page)).toHaveCount(1);
  await page.mouse.up();
  await expect(page.locator(`.hand.dock [data-id="${id}"]`)).toHaveCount(0);
  await expect(page.locator('.drag-air')).toHaveCount(0);
  if (n > 1) await expect(cards(page)).toHaveCount(n - 1);
}

test('in a real online game: played for everybody', async ({ browser }) => {
  const page = await profile(browser);
  await page.goto(`${server.url}/#online`);
  await page.getByPlaceholder('e.g. Sam').fill('Ana');
  await page.getByRole('button', { name: 'Create room' }).click();
  for (const n of [2, 3]) {
    await page.getByRole('button', { name: 'Add medium bot' }).click();
    await expect(page.getByRole('heading', { name: `Players (${n})` })).toBeVisible();
  }
  await page.getByRole('button', { name: "I'm ready" }).click();
  await page.getByRole('button', { name: 'Start game with 3 players' }).click();
  await toPlay(page);
  await pullAndPlay(page);
});

for (const [name, hash, begin] of [
  ['free play', '#free', [/^Start: you vs/]],
  ['the daily deal', '#daily', []],
  ['the weekly challenge', '#weekly', [/^Let's play/]],
  ['a story battle', '#story', [/^Fight/]],
  ['the Road', '#road', [/^Set out/, /^Fight/]], // before the fight: a keepsake
] as [string, string, RegExp[]][]) {
  test(`in ${name}: pulled onto the table`, async ({ browser }) => {
    const page = await profile(browser);
    // Always the same cards, and a week whose rules ask nothing but a bid.
    const monday = MIXES.map((_, i) => daysBefore('2026-12-21', -7 * i)).find((w) => mixOf(w).name === 'big deck')!;
    await page.clock.setFixedTime(new Date(`${monday}T21:00:00`));
    await installSpeed(page, SKIP);
    await page.goto(`${server.url}/${hash}`);
    if (hash === '#story') await page.locator('.boss-tile:enabled').first().click();
    for (const b of begin) {
      await page.getByRole('button', { name: b }).first().click();
      if (b.source.includes('Set')) await page.locator('.offer').first().click();
    }
    await toPlay(page);
    await pullAndPlay(page);
  });
}

test('a lesson: once the Jester points at a card, no other one comes along', async ({ browser }) => {
  const page = await profile(browser);
  await installSpeed(page, SKIP);
  await page.goto(`${server.url}/#online`);
  await page.getByRole('button', { name: 'How to play' }).click();
  await page.getByRole('button', { name: 'Play the first lesson' }).click();
  const pointed = page.locator('.hand.dock .cardbtn.pointed.legal');
  const m = mouse(page);
  let others = 0;
  let pulled = 0;
  for (const step of LESSONS.slice(0, 2).flatMap((l) => l.steps)) {
    if ('by' in step) continue;
    if ('next' in step) { await page.locator('.coach-next:enabled').click(); continue; }
    if ('bid' in step.you) { await page.locator('.bids .bid:enabled').nth(step.you.bid).click(); continue; }
    await expect(cards(page, '.legal').first()).toBeVisible();
    if (!step.show) { // he doesn't point yet: whatever you pull comes along, and he says no
      const [asked, ...rest] = await cards(page, '.legal').evaluateAll((all) => all.map((c) => c.getAttribute('data-id')!));
      for (const id of [...rest, asked!]) {
        if (await pointed.count()) break;
        const n = await cards(page).count();
        await pull(page, m, id);
        await expect(copy(page)).toHaveCount(1);
        await m.up();
        await expect(page.locator('.drag-air')).toHaveCount(0);
        if (await cards(page).count() < n) break; // it was the right one
        await expect(pointed).toHaveCount(1);
      }
    }
    if (!(await pointed.count())) continue;
    for (const id of await cards(page, '.legal:not(.pointed)').evaluateAll((all) => all.map((c) => c.getAttribute('data-id')!))) {
      await pull(page, m, id);
      await expect(copy(page)).toHaveCount(0);
      await m.up();
      others++;
    }
    const id = (await pointed.getAttribute('data-id'))!;
    await pull(page, m, id);
    await expect(lit(page)).toHaveCount(1);
    await m.up();
    await expect(page.locator(`.hand.dock [data-id="${id}"]`)).toHaveCount(0);
    await expect(page.locator('.drag-air')).toHaveCount(0);
    pulled++;
  }
  expect(pulled).toBeGreaterThan(0);
  expect(others).toBeGreaterThan(0);
});

test('the lesson of the Road is a table in a dialog: there, too, the card is pulled as soon as it is up to you', async ({ browser }) => {
  const page = await profile(browser);
  await installSpeed(page, SKIP);
  await page.goto(`${server.url}/#online`);
  await page.getByRole('button', { name: 'How to play' }).click();
  await page.getByRole('button', { name: 'Play: The Road' }).click();
  const lesson = page.getByRole('dialog', { name: /^Lesson:/ });
  await lesson.locator('.offer.press-me[data-id="horn"]').click(); // once he asks for it
  await lesson.locator('.power.press-me').click();
  await page.locator('.modal.ask [data-player="boss"]').click();
  await expect(lesson.locator('.coach-say')).toContainText('say 3');
  await lesson.locator('.bid[data-n="3"]').click();
  for (let i = 0; i < 3; i++) {
    const id = (await lesson.locator('.hand .cardbtn.pointed.legal').getAttribute('data-id'))!;
    await pull(page, mouse(page), id);
    await expect(lit(page)).toHaveCount(1);
    await page.mouse.up();
    await expect(lesson.locator(`.hand [data-id="${id}"]`)).toHaveCount(0);
    await expect(page.locator('.drag-air')).toHaveCount(0);
  }
});

test('an example that plays by itself is only there to look at', async ({ browser }) => {
  const page = await profile(browser);
  await page.goto(`${server.url}/#online`);
  await page.getByRole('button', { name: 'How to play' }).click();
  await page.getByRole('button', { name: /^Watch a round/ }).click();
  await expect(cards(page, '.legal').first()).toBeVisible({ timeout: 60_000 });
  await pull(page, mouse(page), await idOf(page));
  await expect(copy(page)).toHaveCount(0);
  await page.mouse.up();
});
