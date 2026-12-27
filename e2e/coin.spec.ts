// The coin (D-161) in the page, found by TEST-23: skipping its show, a double click on its buttons, and its words for whoever sits
// anywhere at the table. How it falls: apps/web/test/coin.test.ts; that every name has its place: crowded.spec.ts and phones.spec.ts;
// Double or Nothing: road.spec.ts.
import { writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { applyAction, createConfig, createGame, currentPlayerId, legalPlaysInState, withDuel } from '@wizard/game-engine';
import type { Action, GameState, Player } from '@wizard/game-engine';
import { DEFAULT_SETTINGS } from '@wizard/shared-types';
import { startServer } from './server.ts';
import type { TestServer } from './server.ts';
import { SKIP, installSpeed } from './speed.ts';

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
async function sit(browser: Browser, seat: number, reducedMotion: 'reduce' | 'no-preference' = 'reduce', speed = 1): Promise<Page> {
  const ctx = await browser.newContext({ reducedMotion });
  open.push(ctx);
  await ctx.addInitScript((seat) => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    localStorage.setItem('jg-met-jester', '1');
    sessionStorage.setItem('jg-entered', '1');
    sessionStorage.setItem('wizard.session', JSON.stringify({ token: `t${seat}`, code: 'FULL' }));
  }, seat);
  const page = await ctx.newPage();
  if (speed !== 1) await installSpeed(page, speed);
  await page.goto(server.url);
  return page;
}
const news = (page: Page) => page.locator('.coin-news');
/** What is to be seen of the coin: is there anything of it in the upper part of its picture, where it only flies, and does it stand on the table? */
type Seen = { stage: string; flies: boolean; lies: boolean };

test('the coin flies when its button is double-clicked, and lies there as soon as the show is skipped', async ({ browser }) => {
  await tie(3, [0]);
  const page = await sit(browser, 0, 'no-preference', 1 / 3);
  await page.getByRole('button', { name: 'Crown' }).waitFor();
  // By the clock of the page, because all of it takes two seconds: what is seen 450 ms after the toss, and 60, 250 and 500 ms after the click that ends it.
  // Until that click the clock runs at a third of its speed: on a busy computer the look at the flight often came when the coin was down again.
  const seen = await page.evaluate(async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const stage = () => document.querySelector<HTMLElement>('.coin-stage')!;
    const look = () => {
      const c = document.querySelector<HTMLCanvasElement>('.coin-air canvas')!;
      const solid = (y: number, h: number) => c.getContext('2d')!.getImageData(0, y, c.width, h).data.some((v, i) => i % 4 === 3 && v > 120);
      return { stage: stage().className.split(' ').at(-1)!, flies: solid(0, 80), lies: solid(125, 6) };
    };
    const tossed = new Promise<void>((done) => {
      new MutationObserver((_, o) => { if (stage().matches('.tossed')) { o.disconnect(); done(); } }).observe(document.body, { subtree: true, childList: true, attributes: true });
    });
    document.querySelector<HTMLElement>('.coin-calls button')!.click();
    await tossed;
    // The second click of a double click, after 100 ms: the button is gone, and it falls on the stage. The page only gets to it 300 ms later,
    // as on a slow computer: what counts is when it was clicked.
    const second = new MouseEvent('click', { bubbles: true });
    Object.defineProperty(second, 'timeStamp', { value: performance.now() + 100 });
    await wait(400);
    stage().dispatchEvent(second);
    await wait(50);
    // Safari's engine sometimes draws nothing for half a second on a busy computer: look at the coin when it has been drawn.
    await new Promise((r) => requestAnimationFrame(r));
    const all: Seen[] = [look()];
    (window as unknown as { __speed: (rate: number) => void }).__speed(1);
    stage().click();
    for (const ms of [60, 190, 250]) { await wait(ms); all.push(look()); }
    return all;
  });
  const lying = { stage: 'fell', flies: false, lies: true };
  expect(seen).toEqual([{ stage: 'tossed', flies: true, lies: false }, lying, lying, lying]);
});

test('its words are right for whoever sits anywhere: you come first', async ({ browser }) => {
  // Ana and Ben stand together, and Ana's call is wrong.
  await tie(4, [0, 1], false, (g) => {
    const { callers, result } = must(g, { type: 'callCoin', playerId: 'p0', side: 'crown' }).duel!.tosses[0]!;
    return callers.join() === 'p0,p1' && result === 'cap';
  });
  const [ana, ben] = [await sit(browser, 0), await sit(browser, 1)];
  await expect(news(ben)).toHaveText('Ana calls the coin…');
  await ana.getByRole('button', { name: 'Crown' }).click();
  await Promise.all([
    expect(news(ana)).toHaveText('Cap! You and Ben are out.'),
    expect(news(ben)).toHaveText('Cap! You and Ana are out.'),
  ]);
});

test('whoever has to call is offline: the others read what happens next', async ({ browser }) => {
  await tie(4, [0, 1], true);
  const page = await sit(browser, 1);
  await expect(news(page)).toHaveText('Ana calls the coin…');
  const note = page.locator('.coin-calls');
  await expect(note).toHaveText("Ana is offline. If they don't come back within 15 s, a bot calls for them.");
  const ana = await sit(browser, 0);
  await expect(note).toHaveText('');
  await ana.getByRole('button', { name: 'Cap' }).click();
  // Teams stand together, and yours is Ben and Dora.
  await expect(news(page)).toHaveText(/! (You and Dora|Ana and Cem) win the game\.$/);
});

test('whoever has to call is there but does nothing: one button for a bot, on the stage, and none hidden below it', async ({ browser }) => {
  process.env['IDLE_AFTER_MS'] = '1'; // the server inherits it: it counts real seconds, whatever the pages do
  try { await tie(3, [0, 1]); } finally { delete process.env['IDLE_AFTER_MS']; }
  const ana = await sit(browser, 0);
  const ben = await sit(browser, 1, 'reduce', SKIP); // half a minute goes by in a second
  const bot = ben.getByRole('button', { name: 'Let a bot play' });
  await expect(ben.locator('.coin-stage').getByRole('button', { name: 'Let a bot play' })).toBeVisible();
  await expect(bot).toHaveCount(1);
  // Ana reads that it was not she who called (#36).
  await expect(news(ana)).toHaveText('You call it: crown or cap?');
  const said = expect(news(ana)).toHaveText(/^A bot calls for you(…|: (Crown|Cap)!)$/);
  await bot.click();
  await said;
});
