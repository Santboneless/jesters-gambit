// Full tables, where little room is left (found by the fuzz test of 25 December): many modes at once, twelve players, long names,
// five players in Sealed Fate. The games are played here in a moment and put into the server's file; a page then sits down.
import { writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { applyAction, applyExtremeAction, createConfig, createExtremeConfig, createExtremeGame, createGame, currentPlayerId, extremeCurrentPlayer, legalPlaysInState, withDuel } from '@wizard/game-engine';
import type { Action, ConfigOptions, ExtremeState, GameState } from '@wizard/game-engine';
import { DEFAULT_SETTINGS } from '@wizard/shared-types';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
const open: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await server.stop();
});

const NAMES = ['Ana', 'Queen Maud', 'Brother Ambrose', 'Necro Nell', 'Crusader Cole', 'Ben', 'Dora', 'Emil', 'Fay', 'Gus', 'Hanna', 'Ivo'];
const seats = (n: number) => NAMES.slice(0, n).map((name, i) => ({ id: `p${i}`, name }));
const must = <T>(r: { ok: true; state: T } | { ok: false; error: { message: string } }): T => { if (!r.ok) throw new Error(r.error.message); return r.state; };

/** Everybody bids 1; under the sword everybody gives the next player one trick more, if that is allowed. Until this is so. */
function played(options: ConfigOptions, done: (s: GameState) => boolean): GameState {
  let s = createGame({ players: seats(options.playerCount), config: createConfig(options), seed: 7 });
  for (let i = 0; !done(s); i++) {
    if (i > 5000) throw new Error('it never came to that');
    const id = currentPlayerId(s)!;
    if (s.phase === 'roundOver') s = must(applyAction(s, { type: 'startNextRound' }));
    else if (s.phase === 'bidding') s = must(applyAction(s, { type: 'bid', playerId: id, bid: 1, ...(s.config.modifiers?.sideBets ? { sideBet: { target: s.players.find((p) => p.id !== id)!.id, tricks: 1 } } : {}) }));
    else if (s.phase === 'adjustBids') {
      const target = s.players[(s.players.findIndex((p) => p.id === id) + 1) % s.players.length]!.id;
      const push: Action = { type: 'adjustBid', playerId: id, target, delta: 1 };
      const r = applyAction(s, push);
      s = r.ok ? r.state : must(applyAction(s, { type: 'skipAdjust', playerId: id }));
    } else s = must(applyAction(s, { type: 'play', playerId: id, cardId: legalPlaysInState(s, id)[0]!.id }));
  }
  return s;
}

/** Sits down as Ana at this table. The others are bots, or people who aren't there. */
async function sit(browser: Browser, game: GameState | ExtremeState, [width, height]: readonly [number, number], look = 'medieval', bots = true): Promise<Page> {
  await server.crash();
  writeFileSync(server.roomsFile, JSON.stringify({ version: 1, savedAt: '', rooms: [{
    code: 'FULL', hostId: 'p0', status: 'inGame', settings: DEFAULT_SETTINGS, game, gameId: 'g', roundBreak: false, chat: [],
    seats: game.players.map((p, i) => ({ id: p.id, name: p.name, token: `t${i}`, bot: i && bots ? 'easy' : null, ready: true, recentActionIds: [] })),
  }] }));
  await server.restart();
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: height < 500, reducedMotion: 'reduce' });
  open.push(ctx);
  await ctx.addInitScript((look) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    localStorage.setItem('jg-look', look);
    localStorage.setItem('jg-met-jester', '1');
    sessionStorage.setItem('jg-entered', '1');
    sessionStorage.setItem('wizard.session', JSON.stringify({ token: 't0', code: 'FULL' }));
  }, look);
  const page = await ctx.newPage();
  await page.goto(server.url);
  await expect(page.locator('.topbar .round')).toBeVisible();
  return page;
}
type Box = { x: number; y: number; right: number; bottom: number };
/** Where these are, without what isn't drawn. */
const boxes = (page: Page, selector: string): Promise<(Box & { text: string })[]> => page.locator(selector).evaluateAll((all) => all.map((e) => {
  const r = e.getBoundingClientRect();
  return { x: r.left, y: r.top, right: r.right, bottom: r.bottom, text: e.textContent ?? '' };
}).filter((r) => r.right > r.x));
/** What is cut off: wider than itself, or, for a word in a line (which has no width of its own), out of the box around it. */
const cut = (page: Page, selector: string) => page.locator(selector).evaluateAll((all) => all.filter((e) => {
  if (getComputedStyle(e).display !== 'inline') return e.scrollWidth > e.clientWidth + 1;
  let box = e.parentElement!;
  while (getComputedStyle(box).display === 'inline') box = box.parentElement!;
  const [word, room] = [e.getBoundingClientRect(), box.getBoundingClientRect()];
  return word.left < room.left - 1 || word.right > room.right + 1 || box.scrollWidth > box.clientWidth + 1;
}).map((e) => e.textContent));

for (const [w, h] of [[1366, 768], [1366, 625], [1280, 585]] as const) {
  test(`chaos, the sword and a side bet at ${w} x ${h}: every note under the four names can be read`, async ({ browser }) => {
    const game = played({ playerCount: 4, firstDealer: 3, modifiers: { chaos: true, doubleEdge: true, sideBets: true } }, (s) => s.round === 4 && s.phase === 'playing' && currentPlayerId(s) === 'p0');
    const page = await sit(browser, game, [w, h]);
    await expect(page.locator('.chaos-marker')).toHaveText(["Nell's cards", 'Your cards', "Maud's cards", "Ambrose's cards"]);
    await expect(page.locator('.sb-marker')).toHaveCount(1);
    expect(await page.locator('.de-marker').count()).toBeGreaterThan(1);
    expect(await cut(page, ':is(.chaos-marker, .de-marker, .sb-marker)')).toEqual([]);
    // "was 1" belongs to the bid beside it, which came with the cards.
    for (const [i, p] of game.players.entries()) {
      const bidder = game.handFrom![p.id]!;
      const note = page.locator(`.seat[data-seat="p${i}"] .de-marker`);
      if (game.originalBids![bidder] === game.bids[bidder]) await expect(note).toHaveCount(0);
      else await expect(note).toHaveText(`was ${game.originalBids![bidder]}`);
    }
  });
}

test('a name of one long word breaks in the results, and the totals stay in sight (side bets and the sword)', async ({ browser }) => {
  const before = played({ playerCount: 4, firstDealer: 3, modifiers: { doubleEdge: true, sideBets: true } }, (s) => s.phase === 'roundOver');
  const game: GameState = { ...before, players: before.players.map((p, i) => ({ ...p, name: ['W'.repeat(20), 'M'.repeat(20), 'Ana', 'Crusader Cole'][i]! })) };
  for (const size of [[1366, 768], [1366, 625], [1024, 768], [844, 390], [667, 331], [390, 844]] as const) {
    const page = await sit(browser, game, size);
    const panel = (await page.locator('.overlay-panel').boundingBox())!;
    for (const total of await boxes(page, '.overlay-panel .summary td:last-child')) expect(total.right, `${size}`).toBeLessThanOrEqual(panel.x + panel.width);
    expect(await page.locator('.overlay-panel .summary-wrap').evaluate((e) => e.scrollWidth - e.clientWidth), `${size}`).toBeLessThanOrEqual(0);
    // Names that fit stay in one line on a computer.
    if (size[1] > 500 && size[0] > 1000) expect(await page.locator('.overlay-panel .summary td:first-child').filter({ hasText: 'Crusader Cole' }).evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e.firstChild!); return r.getClientRects().length; })).toBe(1);
  }
});

test('twelve players in six teams with every mode: on a small laptop the numbers are whole; on phones all teams are in the top bar', async ({ browser }) => {
  const game = played({ playerCount: 12, firstDealer: 11, modifiers: { chaos: true, doubleEdge: true, teams: true } }, (s) => s.round === 4 && s.phase === 'playing' && currentPlayerId(s) === 'p0');
  for (const size of [[1280, 585], [844, 390], [667, 331]] as const) {
    const page = await sit(browser, game, size, 'clockwork', false);
    await expect(page.locator('.team-score')).toHaveCount(6);
    expect(await cut(page, '.de-marker, .seat-away, .team-score'), `${size}`).toEqual([]);
    for (const score of await page.locator('.team-score').all()) await expect(score).toBeInViewport({ ratio: 1 });
    // Nothing of a plate lies on something else of it: "away" beside the points, which stand on the shield in a window and at the end of the line on a phone.
    const phone = size[1] < 500;
    const [away, points] = [await boxes(page, '.seat:not(.me) .seat-away'), await boxes(page, `.seat:not(.me) ${phone ? '.seat-score' : '.shield-frame'}`)];
    expect(points).toHaveLength(11);
    expect(away).toHaveLength(size[1] === 331 ? 0 : 11); // on the smallest phone a faded plate says it
    away.forEach((a, i) => phone ? expect(a.right, a.text).toBeLessThanOrEqual(points[i]!.x) : expect(a.x, a.text).toBeGreaterThanOrEqual(points[i]!.right));
    const plates = await boxes(page, '.seat');
    for (const [i, a] of plates.entries()) for (const b of plates.slice(i + 1)) expect(a.right <= b.x + 1 || b.right <= a.x + 1 || a.bottom <= b.y + 1 || b.bottom <= a.y + 1, `${size}: ${a.text} | ${b.text}`).toBe(true);
  }
});

for (const [w, h] of [[844, 390], [667, 331], [568, 320], [1280, 585], [1366, 625], [1530, 726], [1366, 768]] as const) {
  test(`Sealed Fate with five at ${w} x ${h}: while you choose, everybody's seals are in sight`, async ({ browser }) => {
    let s = createExtremeGame({ players: seats(5), config: createExtremeConfig(5), seed: 3 });
    // In the second round Ana is the last to choose, and the others have all colours.
    const last = () => s.round === 2 && s.phase === 'predict' && s.players.every((p) => p.id === 'p0' || s.predicted[p.id]);
    for (let i = 0; !last(); i++) {
      if (i > 5000) throw new Error('it never came to that');
      const id = extremeCurrentPlayer(s)!;
      if (s.phase === 'roundOver') { s = must(applyExtremeAction(s, { type: 'startNextRound' })); s.dealerIndex = 0; s.leaderIndex = s.turnIndex = 1; } // eslint-disable-line
      else if (s.phase === 'predict') s = must(applyExtremeAction(s, { type: 'predict', playerId: id, seals: { hearts: 1, diamonds: 1, spades: 1, clubs: 1, black: 1 } }));
      else if (s.phase === 'returnSeal') s = must(applyExtremeAction(s, { type: 'returnSeal', playerId: id, seal: s.pendingReturn!.options[0]! }));
      else { const hand = s.hands[id]!; const r = hand.map((c) => applyExtremeAction(s, { type: 'play', playerId: id, cardId: c.id })).find((x) => x.ok)!; s = must(r); }
    }
    const page = await sit(browser, s, [w, h]);
    await expect(page.locator('.xpredict')).toBeVisible();
    const [question] = await boxes(page, '.action-main');
    const seals = await boxes(page, '.xseat:not(.me) .xseal');
    expect(seals.length).toBeGreaterThanOrEqual(15); // some have become white ones
    for (const b of seals) expect(b.bottom <= question!.y + 1 || b.right <= question!.x || b.x >= question!.right, JSON.stringify([b, question])).toBe(true);
    // Not 1: Safari's engine counts in 64ths of a pixel, and says 0.9993 of a button that is there as a whole.
    for (const button of await page.locator('.xpredict button').all()) await expect(button).toBeInViewport({ ratio: 0.995 });
    expect(await page.locator('.action-main').evaluate((e) => [e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight])).toEqual([0, 0]);
  });
}

for (const [w, h, ties] of [
  [1366, 768, [12]], [1366, 625, [2, 12, 'teams']], [1920, 950, [2]], [1024, 700, [12]], [844, 390, ['teams']], [667, 331, [2, 12]], [390, 844, ['teams']], [320, 568, [2, 12]],
] as const) {
  for (const tied of ties) {
    test(`the coin toss at ${w} x ${h} between ${tied}: every name in its place, and quickly over`, w === 1366 && h === 625 && tied === 2 ? { tag: '@quick' } : {}, async ({ browser }) => {
      const teams = tied === 'teams';
      let s = played({ playerCount: tied === 2 ? 4 : 12, rounds: 2, ...(teams ? { modifiers: { teams: true } } : {}) }, (x) => x.phase === 'gameOver' || x.phase === 'duel');
      const players = s.players.slice(0, tied === 2 ? 2 : 12).map((p) => p.id);
      for (const p of s.players) s.scores[p.id] = s.history.at(-1)!.totals[p.id] = players.includes(p.id) ? 60 : 10;
      s = withDuel(s, players);
      const page = await sit(browser, s, [w, h]);
      const calls = page.locator('.coin-calls button');
      await expect(calls).toHaveText(['Crown', 'Cap']);
      for (const b of await calls.all()) await expect(b).toBeInViewport({ ratio: 0.995 });
      await expect(page.locator('.coin-title')).toBeInViewport({ ratio: 0.995 });
      await expect(page.locator('.coin-half li')).toHaveCount(players.length);
      // No name leaves the stage, lies on the table with the coin, or on what is said above and below it; long ones get shorter.
      for (const long of [false, true]) {
        expect(await page.evaluate((long) => {
          const names = [...document.querySelectorAll<HTMLElement>('.coin-half li')];
          if (long) for (const n of names) n.textContent = 'Nell the Necromancer';
          const [stage, ...rest] = ['.coin-stage', '.coin-title', '.coin-table', '.coin-news', '.coin-calls'].map((q) => document.querySelector(q)!.getBoundingClientRect()) as [DOMRect, ...DOMRect[]];
          const over = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
          return names.filter((n) => { const r = n.getBoundingClientRect(); return r.left < stage.left - 1 || r.right > stage.right + 1 || rest.some((x) => over(r, x)); }).map((n) => n.textContent);
        }, long)).toEqual([]);
      }
      const [[stage], [table]] = [await boxes(page, '.coin-stage'), await boxes(page, '.coin-table')];
      expect(Math.abs((table!.x + table!.right) / 2 - (stage!.x + stage!.right) / 2)).toBeLessThan(3);
      // One toss halves them: twelve need four at most. Whoever is out has nothing to call any more.
      const over = page.locator('.ribbon', { hasText: 'Game over' });
      await expect(async () => {
        await calls.first().click({ timeout: 200 }).catch(() => {});
        await expect(over).toBeVisible({ timeout: 100 });
      }).toPass({ timeout: 45_000, intervals: [50] });
      await expect(over).toContainText('after a coin toss');
      await expect(page.locator('.coin-stage')).toHaveCount(0);
    });
  }
}

test('a window that is not on full screen shows the same table, only smaller (D-174)', async ({ browser }) => {
  const game = played({ playerCount: 4, firstDealer: 3 }, (s) => s.round >= 4 && s.phase === 'playing' && currentPlayerId(s) === 'p0' && s.currentTrick.length === 3);
  /** The middle of each part, in hundredths of the window. */
  const parts = async (size: readonly [number, number]) => {
    const page = await sit(browser, game, size);
    await expect(page.locator('.trick figure')).toHaveCount(3);
    const all = [...await boxes(page, '.seat'), ...await boxes(page, '.turn-wheel'), ...await boxes(page, '.action-main'), ...await boxes(page, '.hand .cardbtn')];
    const cards = await boxes(page, '.trick figure .pcard');
    return { at: all.map((b) => [(b.x + b.right) / 2 / size[0], (b.y + b.bottom) / 2 / size[1]].map((k) => k * 100)), card: Math.min(...cards.map((c) => c.right - c.x)) / size[1] };
  };
  const full = await parts([1536, 864]);
  for (const size of [[1530, 726], [1366, 625], [1280, 585]] as const) {
    const low = await parts(size);
    expect(low.at).toHaveLength(full.at.length);
    // The two at the sides (1 and 3) may slide along the table's edge with the window's shape, as they do between two full screens; nothing else moves.
    low.at.forEach(([x, y], i) => { expect(Math.abs(x! - full.at[i]![0]!), `${size}: ${i} across`).toBeLessThan(9); expect(Math.abs(y! - full.at[i]![1]!), `${size}: ${i} down`).toBeLessThan(i === 1 || i === 3 ? 20 : 7); });
    // The cards on the table get smaller with the window, not faster.
    expect(low.card / full.card, `${size}`).toBeGreaterThan(0.85);
  }
});

test('half-blind: a plate is higher only while it shows cards (D-175)', async ({ browser }) => {
  const mine = (phase: string) => (s: GameState) => s.round === 4 && s.phase === phase && currentPlayerId(s) === 'p0';
  const height = async (modifiers: ConfigOptions['modifiers'], phase: string) => {
    const page = await sit(browser, played({ playerCount: 4, firstDealer: 3, ...(modifiers ? { modifiers } : {}) }, mine(phase)), [1366, 625]);
    return Math.max(...(await boxes(page, '.seat:not(.me)')).map((b) => b.bottom - b.y));
  };
  const usual = await height(undefined, 'playing');
  expect(await height({ halfBlind: true }, 'bidding')).toBeGreaterThan(usual + 10);
  expect(await height({ halfBlind: true }, 'playing')).toBeCloseTo(usual, 0);
});

for (const n of [4, 6]) test(`${n} players in teams with every mode in low windows: no card lies under a plate, the wheel or the words`, async ({ browser }) => {
  const game = played({ playerCount: n, firstDealer: n - 1, modifiers: { chaos: true, doubleEdge: true, sideBets: true, teams: true } }, (s) => s.round === 4 && s.phase === 'playing' && currentPlayerId(s) === 'p0' && s.currentTrick.length >= 2);
  for (const size of [[1530, 726], [1366, 625], [1280, 585], [1100, 560], [900, 640]] as const) {
    const page = await sit(browser, game, size, 'medieval', false);
    // First a sign says that the hands move.
    await expect(page.locator('.actionbar .follow-note')).toBeVisible();
    const [cards, others] = [await boxes(page, '.trick figure .pcard'), await boxes(page, '.seat, .action-main, .turn-wheel')];
    expect(cards.length).toBeGreaterThanOrEqual(2);
    for (const c of cards) for (const o of others) expect(c.right <= o.x + 1 || o.right <= c.x + 1 || c.bottom <= o.y + 1 || o.bottom <= c.y + 1, `${size}: ${JSON.stringify([c, o])}`).toBe(true);
  }
});
