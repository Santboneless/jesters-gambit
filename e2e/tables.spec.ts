// The table on phones lying on their side, where there is hardly any room (TEST-31): what you need for your bid, the others' bids and
// with half-blind the cards that only you can see, isn't covered by the question. For more modes, windows and moments:
// node tools/look/tables.mts
import { expect, test } from '@playwright/test';
import type { Browser } from '@playwright/test';
import { extremeCurrentPlayer } from '@wizard/game-engine';
import type { ExtremeState, GameState } from '@wizard/game-engine';
import { faults } from './lies.ts';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { SKIP, installSpeed } from './speed.ts';
import { ends, fateMoments, installPretended, moments, newGame, settle, show } from './tables.ts';

// When a test with the pretended server (tables.ts) fails, saving its trace never ends.
test.use({ trace: 'off' });

let server: TestServer;
test.beforeEach(async ({}, info) => {
  server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
});
test.afterEach(() => server.stop());

async function open(browser: Browser, viewport: { width: number; height: number }, touch = true) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    localStorage.setItem('jg-met-jester', '1');
    sessionStorage.setItem('jg-entered', '1');
  });
  const page = await ctx.newPage();
  await installPretended(page);
  await installSpeed(page, SKIP);
  await page.goto(server.url);
  return page;
}
const MODES = { 'side bets': { sideBets: true }, 'half-blind': { halfBlind: true }, both: { halfBlind: true, sideBets: true } };

for (const viewport of [{ width: 844, height: 390 }, { width: 667, height: 331 }]) {
  test(`a bid at ${viewport.width} × ${viewport.height}: the question covers neither the others' bids nor their small cards`, async ({ browser }) => {
    test.setTimeout(90_000);
    const page = await open(browser, viewport);
    for (const [mode, modifiers] of Object.entries(MODES)) for (const players of [4, 5, 6]) for (const round of [4, 8]) {
      const { state } = moments(newGame(players, { modifiers }), round).find((m) => m.name === 'bid')!;
      await show(page, state);
      const check = async (when: string) => {
        // Your own plate only says that you are bidding.
        const own = (await page.locator('.seat.me').boundingBox())!;
        const mine = (at: string) => { const [x, y] = at.split(' ')[0]!.split(',').map(Number) as [number, number]; return x >= own.x && x < own.x + own.width && y >= own.y - 1 && y < own.y + own.height; };
        const wrong = (await faults(page)).filter((f) => f.kind !== 'small' && f.kind !== 'short' && !mine(f.at) && (/^\.pips|\.mcard/.test(f.what) || f.kind === 'outside'));
        expect(wrong, `${mode}, ${players} players, round ${round}, ${when}`).toEqual([]);
      };
      await check('at first');
      if (!('sideBets' in modifiers)) continue;
      await page.locator('.side-bet .sb-btn').nth(1).click();
      await settle(page);
      await check('with somebody chosen');
    }
    await page.context().close();
  });

  test(`the highest questions at ${viewport.width} × ${viewport.height} end at the top bar, and every button in them can be reached`, async ({ browser }) => {
    test.setTimeout(90_000);
    const page = await open(browser, viewport);
    for (const [name, modifiers] of [['bid', { halfBlind: true, sideBets: true }], ['sword', { doubleEdge: true }]] as const) for (const players of [3, 4, 6]) {
      const game = newGame(players, { modifiers });
      const { state } = moments(game, game.config.rounds).find((m) => m.name === name)!;
      await show(page, state);
      await page.locator('.side-bet .sb-btn, .de-panel .sb-btn:enabled').nth(name === 'bid' ? 1 : 0).click();
      await settle(page);
      const where = `${name}, ${players} players`;
      const bar = await page.locator('.topbar').evaluate((e) => Math.max(...[...e.children].map((c) => c.getBoundingClientRect().bottom)));
      expect((await page.locator('.action-main').boundingBox())!.y, where).toBeGreaterThanOrEqual(bar - 3);
      for (const b of await page.locator('.prompt button').filter({ visible: true }).all()) {
        await b.scrollIntoViewIfNeeded();
        expect(await b.evaluate((e) => {
          const r = e.getBoundingClientRect();
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return r.top >= 0 && r.bottom <= innerHeight && (e.contains(top) || !!top?.closest('.bids-wait'));
        }), `${where}: ${await b.textContent()}`).toBe(true);
      }
    }
    await page.context().close();
  });
}

test('667 × 331: choosing one of six trumps covers neither the menu nor the others, and long names no card on the table', async ({ browser }) => {
  const page = await open(browser, { width: 667, height: 331 });
  const covered = async (what: RegExp) => (await faults(page)).filter((f) => f.kind === 'covered' && what.test(f.what) && /action-main|suit-btn/.test(f.by));
  let game = newGame(5, { trumpRule: 'standard', extraSuits: ['white', 'black'], firstDealer: 0 });
  for (let seed = 1; game.phase !== 'chooseTrump'; seed++) game = newGame(5, { trumpRule: 'standard', extraSuits: ['white', 'black'], firstDealer: 0, seed });
  await show(page, game);
  await expect(page.locator('.suit-btn')).toHaveCount(6);
  expect((await covered(/^\.topbar|^\.pips/)).filter((f) => f.much > 0.1)).toEqual([]);
  await page.locator('.topbar button').filter({ hasText: 'Menu' }).click({ trial: true, timeout: 5000 });
  for (const players of [5, 9]) for (const { name, state } of moments(newGame(players), 4)) {
    if (!name.includes('cards')) continue;
    await show(page, state);
    expect(await covered(/^\.trick figure/), `${players} players, ${name}`).toEqual([]);
  }
  await page.context().close();
});

test('nothing moves or changes its size during a round (D-085): eight plates in a large window, from the first bid to the last trick', async ({ browser }) => {
  const page = await open(browser, { width: 1920, height: 950 }, false);
  let first: [string, number[]][] | null = null;
  for (const { name, state } of moments(newGame(8), 4)) {
    if (name === 'results') continue; // they lie over it
    await show(page, state, { fresh: !first });
    const now = await page.locator('.arena, .hand, .seat').evaluateAll((all) => all.map((e): [string, number[]] => {
      const r = e.getBoundingClientRect();
      return [`${e.classList[0]} ${e.classList.contains('seat') ? e.querySelector('.seat-name-text')!.textContent : ''}`, [r.x, r.y, r.width, r.height]];
    }));
    first ??= now;
    expect(now.map(([who]) => who)).toEqual(first.map(([who]) => who));
    now.forEach(([who, at], i) => at.forEach((v, k) => expect(Math.abs(v - first![i]![1][k]!), `${name}: ${who}, ${['x', 'y', 'width', 'height'][k]}`).toBeLessThanOrEqual(1)));
  }
  await page.context().close();
});

test('a window made upright and small: the words leave the cards on the table free, also with all modes at once', async ({ browser }) => {
  // The strip of players is there only after the table has found out that it needs one, and its height was missing then (reach.spec.ts failed one time in ten).
  const page = await open(browser, { width: 844, height: 390 });
  const game = newGame(4, { rounds: 3, modifiers: { halfBlind: true, sideBets: true, doubleEdge: true, chaos: true, teams: true } });
  const { state } = moments(game, 3).find((m) => m.name === '3-cards')!;
  await show(page, state);
  await page.setViewportSize({ width: 320, height: 568 });
  const words = page.locator('.action-main');
  await expect(page.locator('.trick figure')).toHaveCount(3);
  await expect.poll(async () => {
    const top = (await words.boundingBox())!.y;
    return Math.max(...await page.locator('.trick figure .cardwrap').evaluateAll((all) => all.map((e) => e.getBoundingClientRect().bottom))) - top;
  }).toBeLessThanOrEqual(0);
  await page.context().close();
});

test('the score sheet under absolute chaos: beside each bid stands what was won for it, with the same cards', async ({ browser }) => {
  const page = await open(browser, { width: 1366, height: 768 }, false);
  const { state } = ends(newGame(4, { rounds: 3, modifiers: { chaos: true } })).find((m) => m.name === 'over')! as { state: GameState };
  await show(page, state);
  const told: string[] = [];
  for (const p of [...state.players].sort((a, b) => state.scores[b.id]! - state.scores[a.id]! || Number(b.id === state.duel?.winner) - Number(a.id === state.duel?.winner))) for (const r of state.history) {
    const holder = Object.keys(r.handFrom!).find((id) => r.handFrom![id] === p.id)!;
    told.push(`${r.bids[p.id]}/${r.tricksWon[holder]} ${r.scoreDelta[p.id]! >= 0 ? '+' : ''}${r.scoreDelta[p.id]}`);
  }
  await expect(page.locator('#score-sheet .sheet-detail')).toHaveText(told);
  await expect(page.locator('#score-sheet')).toContainText('won with your cards');
  await page.context().close();
});

test('stacked decks: the meter of the bids says how many still have to bid', async ({ browser }) => {
  const page = await open(browser, { width: 1366, height: 768 }, false);
  for (const stacked of [false, true]) {
    const s = newGame(4, { firstDealer: 3, modifiers: { stacked } });
    await show(page, s);
    await expect(page.locator('.bid-meter')).toHaveAttribute('title', / \(4 still to bid\)$/);
  }
  await page.context().close();
});

test('Sealed Fate online: whoever has lost their line is marked as offline, and it says so while everybody waits for them', async ({ browser }) => {
  for (const viewport of [{ width: 1366, height: 768 }, { width: 844, height: 390 }]) {
    const page = await open(browser, viewport, viewport.height < 500);
    const { state } = fateMoments(4, 1).find((m) => m.name === '2-cards')! as { state: ExtremeState };
    const late = extremeCurrentPlayer(state)!;
    const { name } = state.players.find((p) => p.id === late)!;
    const seat = page.locator(`.seat[data-seat="${late}"]`);
    await show(page, state, { bots: false });
    await expect(seat.locator('.xwon')).toHaveText(/^won \d$/);
    const height = async () => (await page.locator('.action-main').boundingBox())!.height;
    const before = [await height(), (await seat.boundingBox())!.height];
    await show(page, state, { fresh: false, bots: false, away: [late] });
    await expect(seat).toHaveClass(/ away /);
    await expect(seat.locator('.xwon')).toHaveText('offline');
    await expect(page.locator('.prompt h2')).toHaveText(`Waiting for ${name} (offline)…`);
    expect([await height(), (await seat.boundingBox())!.height], 'nothing moves').toEqual(before);
    await page.context().close();
  }
});
