// Free play, a battle of the story and Sealed Fate go on after a reload, a closed tab or a way through the menus (D-191), exactly
// where they were. What is saved, and what of it is thrown away: apps/web/test/savegame.test.ts.
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { createConfig, createExtremeConfig, createRng } from '@wizard/game-engine';
import type { GameState } from '@wizard/game-engine';
import { begin, isOver, nextStep, write, yourMove } from '../apps/web/src/savegame.ts';
import type { Kind, Table } from '../apps/web/src/savegame.ts';
import { BATTLE, FREE, battleOf } from '../apps/web/src/savekinds.ts';
import type { BattleFrom, Fight, FreeFrom } from '../apps/web/src/savekinds.ts';
import { SEALED_GAME } from '../apps/web/src/savesealed.ts';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { SKIP, installSpeed } from './speed.ts';
import { skipTale } from './told.ts';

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

/** A browser with these saves in it, past the title page, silent and without animations. */
async function openBrowser(browser: Browser, saves: Record<string, string> = {}, width = 1366, height = 768): Promise<BrowserContext> {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width, height } });
  await skipTale(ctx);
  open.push(ctx);
  const page = await ctx.newPage();
  await page.goto(server.url);
  await page.evaluate((saves) => {
    for (const [k, v] of Object.entries({ 'wizard.sound.v2': '{"muted":true}', 'jg-met-jester': '1', ...saves })) localStorage.setItem(k, v);
  }, saves);
  await page.close();
  return ctx;
}
async function tabOf(ctx: BrowserContext, hash: string): Promise<Page> {
  const page = await ctx.newPage();
  await page.addInitScript(() => { try { sessionStorage.setItem('jg-entered', '1'); } catch { /* about:blank */ } });
  await installSpeed(page, SKIP);
  await page.goto(`${server.url}/${hash}`);
  return page;
}

// ---- games to go on with ----------------------------------------------------------------------
const free = (seed: number, rounds = 6): FreeFrom => ({
  players: [{ id: 'bot1', name: 'Gnome Gus', bot: true }, { id: 'you', name: 'Ana' }, { id: 'bot2', name: 'Sir Kay', bot: true }, { id: 'bot3', name: 'Troll Tor', bot: true }],
  levels: { bot1: 'easy', bot2: 'easy', bot3: 'easy' }, config: createConfig({ playerCount: 4, rounds }), seed,
});
const goblin = (seed: number, level: BattleFrom['level'] = 'medium'): BattleFrom => ({ boss: 'goblin', level, name: 'Ana', dealer: 1, seed });
/** Played on until it looks like this. */
function until<F, S>(kind: Kind<F, S>, from: F, there: (s: S, you: boolean) => boolean): Table<F, S> {
  let t = begin(kind, from);
  const rng = createRng(1);
  for (;;) {
    const you = kind.actor(t.state, t.from) === 'you';
    if (there(t.state, you)) return t;
    if (isOver(kind, t)) throw new Error('it never came to that');
    if (you) { const r = yourMove(kind, t, kind.quick(t.state, 'you', rng)!); if (r.ok) t = r.table; } else t = nextStep(kind, t)!;
  }
}
const inBidding = (g: GameState, you: boolean) => g.round === 3 && g.phase === 'bidding' && you && Object.values(g.bids).some((b) => b !== null);
const inTrick = (g: GameState, you: boolean) => g.round === 4 && g.phase === 'playing' && you && g.currentTrick.length > 0 && g.completedTricks.length > 0;
const inBreak = (g: GameState) => g.round === 3 && g.phase === 'roundOver';

/** What is to be seen of the game: the round, your cards, the trick, every seat with its bid, tricks and points, and lives. */
const shown = (page: Page) => page.evaluate(() => {
  const all = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
  return {
    round: document.querySelector('.round')?.textContent, hand: all('.hand .cardbtn').map((b) => b.getAttribute('aria-label')),
    trick: all('.arena [data-card]').map((c) => `${c.dataset['by']} ${c.dataset['card']}`),
    seats: all('.seat').map((s) => s.textContent), lives: all('[role="meter"]').map((m) => m.getAttribute('aria-valuenow')),
  };
});
const saved = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, ...(typeof name === 'string' ? { exact: true } : {}) });
/** Loads the page again: it is back at the same table, with nothing changed. */
async function sameAfterReload(page: Page, key: string) {
  await expect(page.locator('.round')).toBeVisible();
  await page.waitForTimeout(300);
  const before = [await shown(page), await saved(page, key)];
  await page.reload();
  await expect(page.locator('.round')).toBeVisible();
  await page.waitForTimeout(300);
  expect([await shown(page), await saved(page, key)]).toEqual(before);
}

test('free play: a reload while bidding, in a trick and between two rounds changes nothing', { tag: '@quick' }, async ({ browser }) => {
  const ctx = await openBrowser(browser);
  for (const there of [inBidding, inTrick, inBreak]) {
    const t = until(FREE, free(5), there);
    const page = await tabOf(ctx, '#stats');
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [FREE.key, write(FREE, t)] as const);
    await page.goto(`${server.url}/#free`);
    await expect(page.getByRole('region', { name: 'Your game is waiting:' })).toContainText(`round ${t.state.round} of 6 against 3 bots`);
    await button(page, 'Go on playing').click();
    await expect(page.locator('.round')).toHaveText(`Round ${t.state.round} / 6`);
    if (there === inTrick) expect((await shown(page)).trick).toEqual(t.state.currentTrick.map((c) => `${c.playerId} ${c.card.id}`));
    await sameAfterReload(page, FREE.key);
    // And it goes on.
    if (there === inBreak) await button(page, /^Next round/).click();
    else await (there === inBidding ? page.locator('.prompt button.bid').first() : page.locator('.cardbtn.legal').first()).click();
    await expect.poll(async () => (JSON.parse((await saved(page, FREE.key))!) as { moves: unknown[] }).moves.length).toBeGreaterThan(t.moves.length);
    await page.close();
  }
});

test('from the first card on: left by the Menu or with a closed tab, and gone on with', async ({ browser }) => {
  const ctx = await openBrowser(browser);
  let page = await tabOf(ctx, '#free');
  await expect(page.locator('.waits')).toHaveCount(0);
  await button(page, /^Start: you vs/).click();
  const bids = page.locator('.prompt button.bid');
  await expect(bids.first()).toBeVisible();
  // Loaded again before your first move: the same cards.
  await sameAfterReload(page, FREE.key);
  await expect(bids.first()).toBeVisible();
  await bids.first().click();
  await expect(bids).toHaveCount(0);
  const legal = page.locator('.cardbtn.legal');
  await expect(legal.first().or(button(page, /^Next round/))).toBeVisible();
  const before = await shown(page);
  await button(page, 'Menu').click();
  await button(page, /^Main menu/).click();
  await expect(page.getByText('Your game is kept. Next time it goes on right here.')).toBeVisible();
  await button(page, /^Leave/).click();
  await button(page, /^Play solo/).click();
  await expect(page.getByText(/^Your game is waiting: round 1 of 15$/)).toBeVisible();
  await button(page, 'Set up a game').click();
  await button(page, 'Go on playing').click();
  await expect(page.locator('.round')).toBeVisible();
  expect(await shown(page)).toEqual(before);
  await page.close();
  page = await tabOf(ctx, '#free');
  await button(page, 'Go on playing').click();
  await expect(page.locator('.round')).toBeVisible();
  expect(await shown(page)).toEqual(before);
});

test('a new game asks before the old one is lost, and a finished one is not offered', async ({ browser }) => {
  const old = until(FREE, free(5), inTrick);
  const ctx = await openBrowser(browser, { [FREE.key]: write(FREE, old) });
  const page = await tabOf(ctx, '#free');
  const ask = page.getByRole('dialog', { name: 'Start a new game?' });
  await button(page, /^Start: you vs/).click();
  await expect(ask).toContainText('Your last game is still open: round 4 of 6 against 3 bots');
  await expect(ask.getByRole('button', { name: 'Keep the old one' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(ask).toHaveCount(0);
  expect(JSON.parse((await saved(page, FREE.key))!)).toMatchObject({ id: old.id });
  await button(page, /^Start: you vs/).click();
  await ask.getByRole('button', { name: 'New game' }).click();
  await expect(page.locator('.round')).toHaveText('Round 1 / 15');
  expect((JSON.parse((await saved(page, FREE.key))!) as { id: string }).id).not.toBe(old.id);

  // The last card of the last round.
  const last = until(FREE, free(8, 2), (g, you) => g.round === 2 && you && g.phase === 'playing' && g.completedTricks.length === 1);
  await page.goto(`${server.url}/#stats`);
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [FREE.key, write(FREE, last)] as const);
  await page.goto(`${server.url}/#free`);
  await button(page, 'Go on playing').click();
  await page.locator('.cardbtn.legal').first().click();
  await expect(button(page, 'Play again').or(page.locator('.coin-calls button').first())).toBeVisible();
  if (await page.locator('.coin-calls button').count()) return; // a tie: the rest is in the unit tests
  const games = () => page.evaluate(() => (JSON.parse(localStorage.getItem('jg-stats')!) as { bots: { games: number; bids: number[][] } }).bots);
  const counted = await games();
  expect(counted.games).toBe(1);
  await page.reload();
  await expect(button(page, /^Start: you vs/)).toBeVisible();
  await expect(page.locator('.waits')).toHaveCount(0);
  expect(await games()).toEqual(counted);
});

test('a battle of the story: a reload in a trick and between two rounds, and back to it from the list and from the boss', { tag: '@quick' }, async ({ browser }) => {
  const at = (there: (g: GameState, you: boolean) => boolean) => until(BATTLE, goblin(5), (s: Fight, you) => there(s.game, you));
  const t = at(inTrick);
  const ctx = await openBrowser(browser, { [BATTLE.key]: write(BATTLE, t) });
  const page = await tabOf(ctx, '#solo');
  await expect(page.getByText('Your battle is waiting: Grik, round 4')).toBeVisible();
  await page.goto(`${server.url}/#story`);
  await page.getByRole('radio', { name: 'Hard' }).click(); // the battle keeps its own
  const { you, boss } = battleOf(t.state, t.from);
  await expect(page.getByRole('region', { name: 'Your battle is waiting:' })).toContainText(`Grik (Medium), round 4. Life: you ${you}, Grik ${boss}.`);
  await button(page, 'Go on fighting').click();
  await expect(page.getByRole('meter', { name: 'Life: Ana' })).toHaveAttribute('aria-valuenow', String(you));
  await sameAfterReload(page, BATTLE.key);
  await button(page, 'Menu').click();
  await expect(page.getByText('Battle: Grik, Medium')).toBeVisible();
  await button(page, /^Main menu/).click();
  await expect(page.getByText('Your battle is kept. Next time it goes on right here.')).toBeVisible();
  await button(page, /^Leave/).click();

  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [BATTLE.key, write(BATTLE, at(inBreak))] as const);
  await page.goto(`${server.url}/#story`);
  await button(page, /^Grik/).click();
  // Another battle would end this one.
  await button(page, 'Fight').click();
  const ask = page.getByRole('dialog', { name: 'Start a new battle?' });
  await expect(ask).toContainText('Your last battle is still open: Grik (Medium), round 3.');
  await ask.getByRole('button', { name: 'Keep the old one' }).click();
  await button(page, 'Go on: round 3').click();
  await sameAfterReload(page, BATTLE.key);
  await button(page, /^Next round/).click();
  await expect(page.locator('.round')).toHaveText(/^Round 4/);
});

test('a battle that is over: its stars count once, in two windows as well', async ({ browser }) => {
  // One card before the end. The bots' dice hang on the game's own number, so no two are alike; one that comes to the coin
  // is no use here: which side is called decides who wins.
  let [t, before] = [begin(BATTLE, goblin(5, 'challenge')), null as Table<BattleFrom, Fight> | null];
  while (!before || before.state.game.phase === 'duel') {
    t = begin(BATTLE, goblin(5, 'challenge'));
    const rng = createRng(1);
    while (!isOver(BATTLE, t)) {
      if (BATTLE.actor(t.state, t.from) !== 'you') { t = nextStep(BATTLE, t)!; continue; }
      before = t;
      const r = yourMove(BATTLE, t, BATTLE.quick(t.state, 'you', rng)!);
      if (r.ok) t = r.table;
    }
  }
  const lost = battleOf(t.state, t.from).winner === 'boss';
  const ctx = await openBrowser(browser, { [BATTLE.key]: write(BATTLE, before) });
  const [one, two] = [await tabOf(ctx, '#story'), await tabOf(ctx, '#story')];
  for (const page of [one, two]) {
    await button(page, 'Go on fighting').click();
    await expect(page.locator('.cardbtn.legal').or(page.locator('.coin-calls button')).first()).toBeVisible();
  }
  for (const page of [one, two]) {
    await page.locator('.cardbtn.legal').or(page.locator('.coin-calls button')).first().click();
    await expect(button(page, /^(Try|Fight) again$/)).toBeVisible(); // (after a win there is no "All bosses")
  }
  const kept = await one.evaluate(() => JSON.parse(localStorage.getItem('jg-story')!) as { goblin: { losses: number } });
  expect(kept.goblin.losses).toBe(lost ? 1 : 0);
  await two.reload();
  await expect(two.locator('.boss-tile').first()).toBeVisible();
  await expect(two.locator('.waits')).toHaveCount(0);
});

test('two windows: the same game goes on where it is further, and a new one is not mixed with the old', async ({ browser }) => {
  const t = until(FREE, free(5), inTrick);
  const ctx = await openBrowser(browser, { [FREE.key]: write(FREE, t) });
  const [one, two] = [await tabOf(ctx, '#free'), await tabOf(ctx, '#free')];
  for (const page of [one, two]) {
    await button(page, 'Go on playing').click();
    await expect(page.locator('.cardbtn.legal').first()).toBeVisible();
  }
  const moves = async () => (JSON.parse((await saved(one, FREE.key))!) as { moves: unknown[] }).moves.length;
  await one.locator('.cardbtn.legal').first().click();
  await expect.poll(moves).toBeGreaterThan(t.moves.length);
  await one.waitForTimeout(300);
  await two.locator('.cardbtn.legal').first().click();
  await expect(two.getByText('This game went on in another window.')).toBeVisible();
  expect((await shown(two)).hand).toEqual((await shown(one)).hand);

  // A new game in the second window.
  await button(two, 'Menu').click();
  await button(two, /^New game/).click();
  await button(two, /^New game/).click();
  await expect(two.locator('.round')).toHaveText('Round 1 / 6');
  const fresh = (JSON.parse((await saved(two, FREE.key))!) as { id: string }).id;
  expect(fresh).not.toBe(t.id);
  await two.close();
  // The old one can be played on in the first, but it is no longer the one that is kept.
  await one.locator('.cardbtn.legal').first().or(button(one, /^Next round/)).first().click();
  await one.waitForTimeout(300);
  expect((JSON.parse((await saved(one, FREE.key))!) as { id: string }).id).toBe(fresh);
  await button(one, 'Menu').click();
  await button(one, /^Main menu/).click();
  await expect(one.getByText('Another game was started in a second window.')).toBeVisible();
});

test('Sealed Fate: the same after a reload', async ({ browser }) => {
  const from = { players: free(1).players.map(({ id, name }) => ({ id, name })), config: createExtremeConfig(4), seed: 6 };
  const t = until(SEALED_GAME, from, (g, you) => you && g.phase === 'playing' && g.currentTrick.length > 0 && !!g.lastTrick);
  const ctx = await openBrowser(browser, { [SEALED_GAME.key]: write(SEALED_GAME, t) });
  const page = await tabOf(ctx, '#extreme');
  await button(page, 'Go on playing').click();
  await sameAfterReload(page, SEALED_GAME.key);
  expect((await shown(page)).hand).toHaveLength(t.state.hands['you']!.length);
});

test('a save that this version can\'t read is not offered, and nothing breaks', async ({ browser }) => {
  const good = write(FREE, until(FREE, free(5), inTrick));
  const ctx = await openBrowser(browser);
  const page = await tabOf(ctx, '#stats');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const bad of ['{', '5', good.slice(0, 200), good.replace('"rounds":6', '"rounds":60'), good.replace(/"rules":\d+/, '"rules":1')]) {
    await page.evaluate((v) => { for (const k of ['jg-free', 'jg-story-battle', 'jg-sealed']) localStorage.setItem(k, v); }, bad);
    for (const [hash, sign] of [['#free', /^Start: you vs/], ['#story', /^Grik/], ['#extreme', /^Start: you vs/], ['#solo', 'Set up a game']] as const) {
      await page.goto(`${server.url}/${hash}`);
      await expect(button(page, sign)).toBeVisible();
      await expect(page.getByText(/is waiting/)).toHaveCount(0);
    }
  }
  await page.goto(`${server.url}/#free`);
  await button(page, /^Start: you vs/).click();
  await expect(page.locator('.round')).toHaveText('Round 1 / 15');
  expect(errors).toEqual([]);
});

test('the strip with the game that waits fits every window, from 320 px on', async ({ browser }) => {
  const saves = { [FREE.key]: write(FREE, until(FREE, free(5), inTrick)), [BATTLE.key]: write(BATTLE, until(BATTLE, { ...goblin(5), boss: 'crusader' }, (s: Fight, you) => inTrick(s.game, you))) };
  for (const [width, height] of [[320, 568], [390, 844], [667, 331], [844, 390], [1366, 625], [1366, 768], [1920, 1080]] as const) {
    const ctx = await openBrowser(browser, saves, width, height);
    for (const [hash, label] of [['#free', 'Go on playing'], ['#story', 'Go on fighting']] as const) {
      const page = await tabOf(ctx, hash);
      await expect(button(page, label)).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => {
        // Really in sight, not under the bar with "Back".
        const go = document.querySelector('.waits button')!.getBoundingClientRect();
        if (![go.top + 4, go.bottom - 6].every((y) => document.elementFromPoint(go.x + go.width / 2, y)?.closest('.waits button'))) return false;
        const [strip, list] = [document.querySelector('.waits')!, document.querySelector('.setup')!].map((e) => e.getBoundingClientRect());
        return strip!.left >= list!.left - 1 && strip!.right <= list!.right + 1 && document.documentElement.scrollWidth <= innerWidth;
      }), `${hash} at ${width} x ${height}`).toBe(true);
      await page.close();
    }
  }
});

test('absolute chaos is announced when the hands pass to the left, and not again to somebody who comes back in the middle of the round', async ({ browser }) => {
  const chaos: FreeFrom = { ...free(5), config: createConfig({ playerCount: 4, rounds: 6, modifiers: { chaos: true } }) };
  const lastBid = (g: GameState, you: boolean) => g.phase === 'bidding' && you && Object.values(g.bids).filter((b) => b !== null).length === 3;
  for (const [there, told] of [[lastBid, true], [inTrick, false]] as const) {
    const ctx = await openBrowser(browser, { [FREE.key]: write(FREE, until(FREE, chaos, there)) });
    await ctx.addInitScript(() => {
      const w = window as unknown as { __said: string[] };
      w.__said = [];
      new MutationObserver(() => {
        const said = document.querySelector('.herald-title')?.textContent;
        if (said && w.__said.at(-1) !== said) w.__said.push(said);
      }).observe(document, { childList: true, subtree: true });
    });
    const page = await tabOf(ctx, '#free');
    await button(page, 'Go on playing').click();
    if (told) await page.locator('.prompt button.bid:enabled').first().click();
    await expect(page.locator('.chaos-marker')).toHaveCount(4);
    await expect(page.locator('.hand .cardbtn').first()).toBeVisible();
    const said = await page.evaluate(() => new Promise<string[]>((r) => setTimeout(() => r((window as unknown as { __said: string[] }).__said), 500)));
    expect(said.includes('Absolute chaos!')).toBe(told);
  }
});
