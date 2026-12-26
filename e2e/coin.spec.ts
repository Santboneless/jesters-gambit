// The coin (D-161) in the page, found by TEST-23: skipping its show, a double click on its buttons. How it falls: apps/web/test/coin.test.ts; that every name has its place: crowded.spec.ts and phones.spec.ts;
// Double or Nothing: road.spec.ts.
import { writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { applyAction, createConfig, createGame, currentPlayerId, legalPlaysInState, withDuel } from '@wizard/game-engine';
import type { Action, GameState, Player } from '@wizard/game-engine';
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

const NAMES = ['Ana', 'Ben', 'Cem', 'Dora', 'Emil'];
const must = (g: GameState, a: Action): GameState => { const r = applyAction(g, a); if (!r.ok) throw new Error(r.error.message); return r.state; };

function tied(players: Player[], teams: boolean, seed: number): GameState {
  let g = createGame({ players, config: createConfig({ playerCount: players.length, rounds: 1, modifiers: { teams } }), seed });
  while (g.phase !== 'gameOver' && g.phase !== 'duel') {
    const playerId = currentPlayerId(g)!;
    g = must(g, g.phase === 'bidding' ? { type: 'bid', playerId, bid: 0 } : g.phase === 'chooseTrump' ? { type: 'chooseTrump', playerId, suit: 'clubs' } : { type: 'play', playerId, cardId: legalPlaysInState(g, playerId)[0]!.id });
  }
  for (const p of players) g.scores[p.id] = g.history[0]!.totals[p.id] = 60;
  return withDuel(g, [...players.filter((p) => !p.bot), ...players.filter((p) => p.bot)].map((p) => p.id));
}
/** One round is played, everybody has 60 points, and people sit in these seats; the others are bots. The first deal in which the coin falls as `wanted`. */
async function tie(n: number, people: number[], teams = false, wanted: (g: GameState) => boolean = () => true): Promise<void> {
  const players = NAMES.slice(0, n).map((name, i) => ({ id: `p${i}`, name, ...(people.includes(i) ? {} : { bot: true as const }) }));
  let seed = 1;
  while (!wanted(tied(players, teams, seed))) seed++;
  const g = tied(players, teams, seed);
  await server.crash();
  writeFileSync(server.roomsFile, JSON.stringify({ version: 1, savedAt: '', rooms: [{
    code: 'FULL', hostId: 'p0', status: 'inGame', settings: DEFAULT_SETTINGS, game: g, gameId: 'g', roundBreak: false, chat: [],
    seats: players.map((p, i) => ({ id: p.id, name: p.name, token: `t${i}`, bot: people.includes(i) ? null : 'easy', ready: true, recentActionIds: [] })),
  }] }));
  await server.restart();
}
async function sit(browser: Browser, seat: number, reducedMotion: 'reduce' | 'no-preference' = 'reduce'): Promise<Page> {
  const ctx = await browser.newContext({ reducedMotion });
  open.push(ctx);
  await ctx.addInitScript((seat) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    localStorage.setItem('jg-met-jester', '1');
    sessionStorage.setItem('jg-entered', '1');
    sessionStorage.setItem('wizard.session', JSON.stringify({ token: `t${seat}`, code: 'FULL' }));
  }, seat);
  const page = await ctx.newPage();
  await page.goto(server.url);
  return page;
}
/** What the page has of the coin: is there anything in the upper part of its picture, where it only flies, and does it stand on the table? */
const coin = (page: Page) => page.locator('.coin-air canvas').evaluate((c: HTMLCanvasElement) => {
  const g = c.getContext('2d')!;
  const solid = (y: number, h: number) => g.getImageData(0, y, c.width, h).data.some((v, i) => i % 4 === 3 && v > 120);
  return { flies: solid(0, 80), lies: solid(125, 6) };
});

test('the coin flies when its button is double-clicked, and lies there as soon as the show is skipped', async ({ browser }) => {
  await tie(3, [0]);
  const page = await sit(browser, 0, 'no-preference');
  // The answer of the server comes between the two clicks, as in a game against bots: the second one falls on the stage.
  await page.getByRole('button', { name: 'Crown' }).click();
  await expect(page.locator('.coin-stage.tossed')).toBeVisible();
  await page.locator('.coin-stage').click({ position: { x: 60, y: 60 } });
  await expect.poll(async () => (await coin(page)).flies).toBe(true);
  await expect(page.locator('.coin-stage.tossed')).toBeVisible();
  await page.waitForTimeout(100);
  await page.keyboard.press('Space');
  await expect(page.locator('.coin-stage.fell')).toBeVisible({ timeout: 500 });
  for (let i = 0; i < 4; i++) {
    expect(await coin(page)).toEqual({ flies: false, lies: true });
    await page.waitForTimeout(100);
  }
});
