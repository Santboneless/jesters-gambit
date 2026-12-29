// Online on bad lines and in two tabs (D-129, found by TEST-13): real pages at the real server, with a line that the test holds.
import { rmSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page, WebSocketRoute } from '@playwright/test';
import { applyAction, chooseBotMove, createConfig, createGame, currentPlayerId, getPlayerView } from '@wizard/game-engine';
import type { Action } from '@wizard/game-engine';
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

/** A browser without sound and animations that has seen the title page. Its pages are tabs: they share what is saved. */
async function profile(browser: Browser): Promise<BrowserContext> {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  open.push(ctx);
  await ctx.addInitScript(() => {
    localStorage.setItem('wizard.sound.v2', JSON.stringify({ muted: true, volume: 0.7, music: false, musicVolume: 0.6 }));
    sessionStorage.setItem('jg-entered', '1');
    localStorage.setItem('jg-met-jester', '1');
  });
  return ctx;
}

/** Everything between a page and the server goes through here. */
class Line {
  now: WebSocketRoute | null = null;
  opened = 0;
  sent: { t: string; step?: string; action?: { type: string } }[] = [];
  heard: { t: string; step?: string }[] = [];
  /** How long an answer of the server is on its way. */
  slow = 0;
  private dead = new Set<WebSocketRoute>();
  static async of(page: Page): Promise<Line> {
    const line = new Line();
    await page.routeWebSocket(/\/ws$/, (ws) => {
      line.now = ws;
      line.opened++;
      const far = ws.connectToServer();
      ws.onMessage((m) => { if (line.dead.has(ws)) return; line.sent.push(JSON.parse(String(m))); far.send(m); });
      const arrive = (m: string | Buffer) => { if (line.dead.has(ws)) return; line.heard.push(JSON.parse(String(m))); ws.send(m); };
      far.onMessage((m) => { if (line.slow) setTimeout(() => arrive(m), line.slow); else arrive(m); });
    });
    return line;
  }
  /** Nothing comes through any more, and nobody is told. The next line works. */
  freeze() { this.dead.add(this.now!); }
  cut() { return this.now!.close({ code: 1001 }); }
}

const banner = (page: Page) => page.getByText('Connection lost, reconnecting…');
const codeOf = (page: Page) => new URL(page.url()).searchParams.get('room');
async function create(page: Page, name: string): Promise<string> {
  await page.getByPlaceholder('e.g. Sam').fill(name);
  await page.getByRole('button', { name: 'Create room' }).click();
  await expect(page).toHaveURL(/room=[A-Z0-9]{4}/);
  return codeOf(page)!;
}
async function startWithBots(page: Page, extreme = false): Promise<void> {
  if (extreme) {
    await page.getByRole('radio', { name: 'Sealed Fate' }).click();
  }
  for (const n of [2, 3]) {
    await page.getByRole('button', { name: 'Add medium bot' }).click();
    await expect(page.getByRole('heading', { name: `Players (${n})` })).toBeVisible();
  }
  await page.getByRole('button', { name: "I'm ready" }).click();
  await page.getByRole('button', { name: 'Start game with 3 players' }).click();
  await expect(page.getByText(/^Round 1/).first()).toBeVisible();
}
const bids = (page: Page) => page.locator('.prompt button.bid:not([disabled])');

test('a move says for which table it was meant, so that a second click cannot count for the next one', async ({ browser }) => {
  const page = await (await profile(browser)).newPage();
  const line = await Line.of(page);
  await page.goto(server.url);
  await create(page, 'Ana');
  await startWithBots(page);
  await bids(page).first().click();
  await expect.poll(() => line.sent.some((m) => m.t === 'action')).toBe(true);
  const move = line.sent.find((m) => m.t === 'action')!;
  expect(move.step).toBeTruthy();
  expect(line.heard.filter((m) => m.t === 'game').map((m) => m.step)).toContain(move.step);
});

test('a dead line is noticed: the page says so, and comes back to the table as it is now', { tag: '@quick' }, async ({ browser }) => {
  const page = await (await profile(browser)).newPage();
  await page.clock.install();
  const line = await Line.of(page);
  await page.goto(server.url);
  await create(page, 'Ana');
  await startWithBots(page);
  await expect(bids(page).first()).toBeVisible();
  line.freeze();
  // The server says something every 25 seconds: a minute without a word may still be bad luck.
  await page.clock.fastForward(50_000);
  await page.waitForTimeout(300);
  expect(line.opened).toBe(1);
  await page.clock.fastForward(30_000);
  await expect.poll(() => line.opened).toBe(2);
  await expect(banner(page)).toBeHidden();
  await bids(page).first().click();
  await expect(bids(page)).toHaveCount(0);
});

test('two tabs, two rooms: after a lost line and after a reload each is back in its own', { tag: '@quick' }, async ({ browser }) => {
  const ctx = await profile(browser);
  const [one, two] = [await ctx.newPage(), await ctx.newPage()];
  const line = await Line.of(one);
  for (const p of [one, two]) await p.goto(server.url);
  const first = await create(one, 'Ana');
  const second = await create(two, 'Ana');
  expect(second).not.toBe(first);
  await line.cut();
  await expect.poll(() => line.opened).toBe(2);
  await expect.poll(() => line.heard.filter((m) => m.t === 'joined').length).toBe(2);
  expect(codeOf(one)).toBe(first);
  await expect(one.getByText(first).first()).toBeVisible();
  await one.reload();
  await expect(one.getByText(first).first()).toBeVisible();
  // Leaving in the first does not take the seat of the second away.
  await one.getByRole('button', { name: 'Leave room' }).click();
  await expect(one.getByRole('button', { name: 'Create room' })).toBeVisible();
  const later = await ctx.newPage();
  await later.goto(server.url);
  await expect(later.getByText(second).first()).toBeVisible();
});

test('an invitation to another room leads there, and the seat you have stays yours until you say so', async ({ browser }) => {
  const [ctx, other] = [await profile(browser), await profile(browser)];
  const [ana, ben] = [await ctx.newPage(), await other.newPage()];
  for (const p of [ana, ben]) await p.goto(server.url);
  const a = await create(ana, 'Ana');
  await startWithBots(ana);
  const b = await create(ben, 'Ben');
  const back = (p: Page) => p.getByRole('button', { name: `Back to room ${a}` });
  const join = (p: Page) => p.getByRole('button', { name: 'Join', exact: true });

  // In a new tab: the page names B's room, A plays on in its own tab, and a reload changes nothing.
  const tab = await ctx.newPage();
  await tab.goto(`${server.url}/?room=${b}`);
  await expect(back(tab)).toBeEnabled();
  await expect(tab.getByRole('heading', { name: `You are invited to room ${b}` })).toBeVisible();
  await tab.reload();
  await expect(back(tab)).toBeEnabled();
  expect(codeOf(tab)).toBe(b);
  await join(tab).click();
  await expect(tab.getByRole('heading', { name: 'Players (2)' })).toBeVisible();
  await expect(ben.getByRole('heading', { name: 'Players (2)' })).toBeVisible();
  await tab.reload();
  await expect(tab.getByRole('heading', { name: 'Players (2)' })).toBeVisible();
  await ana.reload();
  await expect(ana.getByText(/^Round 1/).first()).toBeVisible();
  expect(codeOf(ana)).toBe(a);

  // In the same tab: one click leads back to the table, at the same seat.
  await ana.goto(`${server.url}/?room=${b}`);
  await back(ana).click();
  await expect(ana.getByText(/^Round 1/).first()).toBeVisible();
  expect(codeOf(ana)).toBe(a);
  // The link to the room where you sit, and an address without a room or with half a code, lead to your seat at once.
  for (const address of [`?room=${a.toLowerCase()}`, '', '?room=AB']) {
    await ana.goto(`${server.url}/${address}`);
    await expect(ana.getByText(/^Round 1/).first()).toBeVisible();
  }
});

test('an invitation stays when the room before it is gone', async ({ browser }) => {
  const [ctx, other] = [await profile(browser), await profile(browser)];
  const [ana, ben] = [await ctx.newPage(), await other.newPage()];
  for (const p of [ana, ben]) await p.goto(server.url);
  const b = await create(ben, 'Ben');
  await ana.evaluate(() => localStorage.setItem('wizard.session', JSON.stringify({ token: 'long-gone', code: 'QQQQ' })));
  await ana.goto(`${server.url}/?room=${b}`);
  await ana.getByRole('button', { name: 'Back to room QQQQ' }).click();
  await expect(ana.getByText('Your previous game is no longer available.')).toBeVisible();
  await expect(ana.getByRole('button', { name: /^Back to room/ })).toHaveCount(0);
  await expect(ana.getByRole('heading', { name: `You are invited to room ${b}` })).toBeVisible();
  expect(codeOf(ana)).toBe(b);
  await ana.getByPlaceholder('e.g. Sam').fill('Ana');
  await ana.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(ana.getByRole('heading', { name: 'Players (2)' })).toBeVisible();
});

test('an invite counts, also when the table you sat at before is gone', { tag: '@quick' }, async ({ browser }) => {
  const host = await (await profile(browser)).newPage();
  await host.goto(server.url);
  const code = await create(host, 'Ana');
  const ctx = await profile(browser);
  await ctx.addInitScript(() => {
    if (!sessionStorage.getItem('was-here')) localStorage.setItem('wizard.session', JSON.stringify({ token: 'long-gone', code: 'OLD1' }));
    sessionStorage.setItem('was-here', '1');
  });
  const guest = await ctx.newPage();
  await guest.goto(`${server.url}/?room=${code}`);
  // The invite comes first (D-142), and the old table is one click away; that click finds out that it is gone.
  await expect(guest.getByRole('heading', { name: `You are invited to room ${code}` })).toBeVisible();
  await guest.getByRole('button', { name: 'Back to room OLD1' }).click();
  await expect(guest.getByText('Your previous game is no longer available.')).toBeVisible();
  await guest.getByPlaceholder('e.g. Sam').fill('Ben');
  await guest.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(host.getByText('Ben').first()).toBeVisible();
  await expect(guest.getByRole('heading', { name: 'Players (2)' })).toBeVisible();
  expect(codeOf(guest)).toBe(code);

  // The room itself is gone: its code doesn't stay behind.
  // (The page is away meanwhile: an open one could reconnect before a reload, and would have said it already.)
  const seat = guest.url();
  await guest.goto('about:blank');
  await server.crash();
  rmSync(server.roomsFile, { force: true });
  await server.restart();
  await guest.goto(seat);
  await expect(guest.getByText('Your previous game is no longer available.')).toBeVisible();
  await expect(guest).not.toHaveURL(/room=/);
  await expect(guest.getByLabel('Room code')).toHaveValue('');
});

test('the room with your seat is gone, and the answer is there at once: no invitation to it stays', async ({ browser }) => {
  const ctx = await profile(browser);
  await ctx.addInitScript(() => {
    if (!sessionStorage.getItem('was-here')) for (const s of [localStorage, sessionStorage]) s.setItem('wizard.session', JSON.stringify({ token: 'long-gone', code: 'OLD1' }));
    sessionStorage.setItem('was-here', '1');
    // The line opens and answers in the same moment, as it can happen on a fast machine (seen in Safari's engine).
    window.WebSocket = class extends EventTarget {
      static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
      readyState = 0;
      onopen: (() => void) | null = null;
      onmessage: ((e: { data: string }) => void) | null = null;
      constructor() {
        super();
        setTimeout(() => {
          this.readyState = 1;
          this.onopen?.();
          for (const m of [{ t: 'left' }, { t: 'error', code: 'SESSION_EXPIRED', message: 'that game is no longer available' }]) this.onmessage?.({ data: JSON.stringify(m) });
        }, 300);
      }
      send() {}
      close() {}
    } as unknown as typeof WebSocket;
  });
  const page = await ctx.newPage();
  await page.goto(`${server.url}/?room=OLD1`);
  await expect(page.getByText('Your previous game is no longer available.')).toBeVisible();
  await expect(page).not.toHaveURL(/room=/);
  await expect(page.getByLabel('Room code')).toHaveValue('');
});

test('two tabs, one seat: leaving in one leaves in both, and the other one says so', async ({ browser }) => {
  const ctx = await profile(browser);
  const one = await ctx.newPage();
  await one.goto(server.url);
  await create(one, 'Ana');
  await startWithBots(one);
  const two = await ctx.newPage();
  await two.goto(server.url);
  await expect(two.getByText(/^Round 1/).first()).toBeVisible();
  await two.getByRole('button', { name: 'Menu' }).click();
  await two.getByRole('button', { name: /Main menu/ }).click();
  await two.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(two.getByRole('button', { name: 'Create room' })).toBeVisible();
  await expect(one.getByRole('button', { name: 'Create room' })).toBeVisible();
  await expect(one.getByText('you left this room in another window')).toBeVisible();
});

test('"Not connected" goes away again, and in Sealed Fate nothing can be clicked without a line', async ({ browser }) => {
  const page = await (await profile(browser)).newPage();
  await page.goto(server.url);
  await create(page, 'Ana');
  await page.waitForTimeout(600); // the room is written
  await server.crash();
  await expect(banner(page)).toBeVisible();
  await page.getByRole('button', { name: "I'm ready" }).click();
  const error = page.getByText('Not connected, retrying…');
  await expect(error).toBeVisible();
  await server.restart();
  await expect(banner(page)).toBeHidden({ timeout: 30_000 });
  await expect(error).toBeHidden({ timeout: 8000 });

  await startWithBots(page, true);
  const take = page.getByRole('button', { name: /Take no seals/ });
  await expect(take).toBeEnabled({ timeout: 30_000 });
  await page.waitForTimeout(600);
  await server.crash();
  await expect(banner(page)).toBeVisible();
  await expect(take).toBeHidden();
  await server.restart();
  await expect(take).toBeEnabled({ timeout: 30_000 });
});

test('a game that ended while you were away is counted and brings its achievements, without showing it', async ({ browser }) => {
  // The end of a short game with a friend and a bot, as the server would send it to Ana.
  let g = createGame({ players: [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Ben' }, { id: 'c', name: 'Pip', bot: true }], config: createConfig({ playerCount: 3, rounds: 1 }), seed: 5 });
  while (g.phase !== 'gameOver') {
    const id = currentPlayerId(g)!;
    const r = applyAction(g, { ...chooseBotMove(getPlayerView(g, id), 'easy', { rng: Math.random })!, playerId: id } as Action);
    if (!r.ok) throw new Error(r.error.message);
    g = r.state;
  }
  const page = await (await profile(browser)).newPage();
  const line = await Line.of(page);
  await page.goto(server.url);
  await create(page, 'Ana');
  for (let i = 0; i < 2; i++) line.now!.send(JSON.stringify({ t: 'missed', view: getPlayerView(g, 'a'), gameId: 'missed-game', botRounds: [] }));
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('jg-stats') ?? 'null')?.people.games)).toBe(1);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('jg-achievements') ?? 'null')?.have)).toMatchObject({ start: 'missed-game:a', friends: 'missed-game:a' });
  await expect(page.getByRole('button', { name: "I'm ready" })).toBeVisible();
});

test('two rules switched on quickly on a slow line both count', async ({ browser }) => {
  const page = await (await profile(browser)).newPage();
  const line = await Line.of(page);
  await page.goto(server.url);
  await create(page, 'Ana');
  await page.getByRole('button', { name: /Additional game modes and options/ }).click();
  const box = (name: RegExp) => page.getByRole('checkbox', { name });
  const rooms = () => line.heard.filter((m) => m.t === 'room').length;
  const before = rooms();
  line.slow = 1000;
  await box(/^Side bets/).click({ noWaitAfter: true });
  await box(/^Half-blind/).click({ noWaitAfter: true });
  await expect.poll(rooms).toBe(before + 2);
  await expect(box(/^Half-blind/)).toBeChecked();
  await expect(box(/^Side bets/)).toBeChecked();
});

test('"Find another match" on a line that is dead: the search begins when it is back, and the old table is left', async ({ browser }) => {
  // The end of a ranked match, as the server would send it to Ana.
  let g = createGame({ players: [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Ben' }, { id: 'c', name: 'Cy' }], config: createConfig({ playerCount: 3, rounds: 1 }), seed: 5 });
  while (g.phase !== 'gameOver') {
    const id = currentPlayerId(g)!;
    const r = applyAction(g, { ...chooseBotMove(getPlayerView(g, id), 'easy', { rng: Math.random })!, playerId: id } as Action);
    if (!r.ok) throw new Error(r.error.message);
    g = r.state;
  }
  const page = await (await profile(browser)).newPage();
  const line = await Line.of(page);
  await page.goto(server.url);
  await create(page, 'Ana');
  const { room } = line.heard.find((m) => m.t === 'room') as unknown as { room: { players: { id: string }[] } };
  const ana = room.players[0]!;
  const seats = g.players.map((p) => ({ ...ana, id: p.id === 'a' ? ana.id : p.id, name: p.name, isHost: false }));
  const view = JSON.parse(JSON.stringify(getPlayerView(g, 'a')).replaceAll('"a"', JSON.stringify(ana.id)));
  line.now!.send(JSON.stringify({ t: 'room', room: { ...room, status: 'inGame', players: seats, ranked: { ratings: Object.fromEntries(seats.map((p) => [p.id, 1000])), results: null } } }));
  line.now!.send(JSON.stringify({ t: 'game', view, step: 'x', gameId: 'ranked-game', botRounds: [] }));
  const again = page.getByRole('button', { name: 'Find another match' });
  await expect(again).toBeVisible();
  line.freeze();
  await again.click();
  await line.cut();
  const search = page.getByRole('heading', { name: /^Looking for players/ });
  await expect(search).toBeVisible();
  // Nor does the seat of before come back a moment later.
  await expect.poll(() => line.sent.some((m) => m.t === 'queue')).toBe(true);
  await page.waitForTimeout(500);
  await expect(search).toBeVisible();
  expect(line.sent.filter((m) => m.t === 'resume')).toEqual([]);
});

test('whoever wants to leave while the server is away gets out, and is not brought back when it returns', async ({ browser }) => {
  const page = await (await profile(browser)).newPage();
  const line = await Line.of(page);
  await page.goto(server.url);
  await create(page, 'Ana');
  await startWithBots(page);
  await page.waitForTimeout(600); // the room is written
  await server.crash();
  await expect(banner(page)).toBeVisible();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: /Main menu/ }).click();
  await page.getByRole('button', { name: 'Leave', exact: true }).click();
  const home = page.getByRole('button', { name: 'Create room' });
  await expect(home).toBeVisible();
  expect(codeOf(page)).toBeNull();
  await server.restart();
  await expect(home).toBeEnabled({ timeout: 30_000 });
  await page.waitForTimeout(500);
  await expect(home).toBeVisible();
  expect(line.sent.filter((m) => m.t === 'resume')).toEqual([]);
});
