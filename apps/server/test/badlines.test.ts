// Bad lines, second tabs and odd requests (D-129, found by TEST-13).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { connect } from 'node:net';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PlayerView } from '@wizard/game-engine';
import type { RoomView, ServerMessage } from '@wizard/shared-types';
import { CREATE_WINDOW_MS, EMPTY_GAME_KEPT_MS, EMPTY_ROOM_TTL_MS, LOBBY_GRACE_MS, MAX_CREATES, RoomManager, parseMessage } from '../src/rooms.ts';
import type { Client } from '../src/rooms.ts';
import { startServer } from '../src/server.ts';
import { FileStore } from '../src/store.ts';

class Page implements Client {
  inbox: ServerMessage[] = [];
  send(msg: ServerMessage) { this.inbox.push(JSON.parse(JSON.stringify(msg))); }
  last<T extends ServerMessage['t']>(t: T) { return this.inbox.findLast((m) => m.t === t) as Extract<ServerMessage, { t: T }> | undefined; }
  count(t: ServerMessage['t']) { return this.inbox.filter((m) => m.t === t).length; }
  get room(): RoomView { return this.last('room')!.room; }
  get view() { return (this.last('game')?.view ?? null) as PlayerView | null; }
  get me() { return this.last('joined')!.playerId; }
  get token() { return this.last('joined')!.token; }
  get names() { return this.room.players.map((p) => p.name); }
  get host() { return this.room.players.find((p) => p.isHost)?.name; }
}

let clock = 0;
let timers: { fn: () => void; ms: number; at: number; off: boolean }[] = [];
const manager = () => new RoomManager({
  now: () => clock,
  schedule: (fn, ms) => {
    const t = { fn, ms, at: clock + ms, off: false };
    timers.push(t);
    return () => (t.off = true);
  },
});
/** Lets the next pending bot move or deal happen. */
const tick = () => { const due = timers.filter((t) => !t.off); timers = []; for (const t of due) t.fn(); return due.length; };

/** Time goes by, and what falls due in it happens. */
function pass(ms: number) {
  const end = clock + ms;
  for (;;) {
    const next = timers.filter((t) => !t.off && t.at <= end).sort((a, b) => a.at - b.at)[0];
    if (!next) break;
    next.off = true;
    clock = Math.max(clock, next.at);
    next.fn();
  }
  clock = end;
}

let ids = 0;
const act = (mgr: RoomManager, p: Page, action: object, more: object = {}) => mgr.handle(p, { t: 'action', actionId: `t${++ids}`, action, ...more });
const move = (v: PlayerView) => {
  if (v.phase === 'bidding') return { type: 'bid', bid: 0 };
  if (v.phase === 'chooseTrump') return { type: 'chooseTrump', suit: 'clubs' };
  if (v.phase === 'duel') return { type: 'callCoin', side: 'crown' };
  return { type: 'play', cardId: v.legalCardIds[0] };
};
/** Everybody plays (bots for those who are away) until this is so. */
function playUntil(mgr: RoomManager, people: Page[], done: (v: PlayerView) => boolean) {
  for (let i = 0; i < 3000; i++) {
    const v = people[0]!.view!;
    if (done(v)) return v;
    const p = people.find((x) => x.me === v.currentPlayer);
    if (p) act(mgr, p, move(p.view!));
    else assert.ok(tick() > 0, `nobody moves in ${v.phase}`);
  }
  throw new Error('it never came to that');
}
/** Ana (the host), Ben, Cem…: in the lobby, or in the first round of a game of `rounds`. */
function table(n: number, rounds: number | null = null) {
  timers = [];
  const mgr = manager();
  const people = ['Ana', 'Ben', 'Cem', 'Dea'].slice(0, n).map(() => new Page());
  mgr.handle(people[0]!, { t: 'create', name: 'Ana' });
  const code = people[0]!.last('joined')!.code;
  people.slice(1).forEach((p, i) => mgr.handle(p, { t: 'join', code, name: ['Ben', 'Cem', 'Dea'][i]! }));
  if (rounds !== null) {
    mgr.handle(people[0]!, { t: 'settings', settings: { ...people[0]!.room.settings, rounds } });
    for (const p of people) mgr.handle(p, { t: 'ready', ready: true });
    mgr.handle(people[0]!, { t: 'start' });
    assert.equal(people[0]!.view?.round, 1);
  }
  return { mgr, people, code };
}
const back = (mgr: RoomManager, token: string) => { const p = new Page(); mgr.handle(p, { t: 'resume', token }); return p; };
const joins = (mgr: RoomManager, code: string, name: string) => { const p = new Page(); mgr.handle(p, { t: 'join', code, name }); return p; };

// ---- 1: odd addresses ---------------------------------------------------------------------------
test('an odd address gets an answer and does not end the server', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'jg-odd-'));
  writeFileSync(join(dir, 'index.html'), 'the game');
  const server = await startServer({ port: 0, host: '127.0.0.1', webDist: dir, roomsFile: join(dir, 'rooms.json'), metricsFile: null });
  const fell: Error[] = [];
  const note = (e: Error) => void fell.push(e);
  process.on('uncaughtException', note);
  /** The first line of the answer, '' if the line is only closed. */
  const ask = (path: string, more = '') => new Promise<string>((done) => {
    const c = connect(server.port, '127.0.0.1', () => c.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: ${more ? 'Upgrade' : 'close'}\r\n${more}\r\n`));
    let got = '';
    const late = setTimeout(() => c.destroy(), 1500);
    c.on('data', (d) => (got += d));
    c.on('error', () => {});
    c.on('close', () => { clearTimeout(late); done(got.split('\r\n')[0]!); });
  });
  const upgrade = 'Upgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==\r\n';
  try {
    for (const path of ['//', '//:80:80/', 'http://[']) {
      assert.equal(await ask(path), 'HTTP/1.1 400 Bad Request', path);
      assert.equal(await ask(path, upgrade), '', `${path} as a WebSocket`);
    }
    assert.equal(await ask('/?room=ABCD'), 'HTTP/1.1 200 OK');
    assert.equal(await ask('/ws', upgrade), 'HTTP/1.1 101 Switching Protocols');
    assert.deepEqual(fell, []);
  } finally {
    process.off('uncaughtException', note);
    await server.close();
  }
});

describe('a move counts only for the table that was seen', () => {
  test('a second card clicked before the answer to the first one came does not open the next trick', () => {
    const { mgr, people } = table(3, 5);
    // Somebody is the last in the trick and wins it, with cards left.
    for (let tries = 0; ; tries++) {
      assert.ok(tries < 200, 'nobody ever wins as the last');
      const v = playUntil(mgr, people, (x) => x.phase === 'gameOver' || (x.phase === 'playing' && x.currentTrick.length === 2 && x.round > 1));
      if (v.phase === 'gameOver') {
        mgr.handle(people[0]!, { t: 'backToLobby' });
        for (const p of people) mgr.handle(p, { t: 'ready', ready: true });
        mgr.handle(people[0]!, { t: 'start' });
        continue;
      }
      const p = people.find((x) => x.me === v.currentPlayer)!;
      const seen = p.last('game')!;
      const [first] = p.view!.legalCardIds;
      act(mgr, p, { type: 'play', cardId: first }, { step: seen.step });
      if (p.view!.phase !== 'playing' || p.view!.currentPlayer !== p.me) continue;
      const second = p.view!.legalCardIds[0]!;
      act(mgr, p, { type: 'play', cardId: second }, { step: seen.step });
      assert.deepEqual(p.view!.currentTrick, [], 'the click was for the trick before');
      assert.ok(p.view!.hand.some((c) => c.id === second));
      assert.equal(p.last('error'), undefined, 'and nobody needs to hear about it');
      // Clicked again at the table as it is now, it counts.
      act(mgr, p, { type: 'play', cardId: second }, { step: p.last('game')!.step });
      assert.equal(p.view!.currentTrick.length, 1);
      return;
    }
  });

  test('a program that does not say what it saw may play as before; the step is the same after a reload', () => {
    const { mgr, people } = table(3, 2);
    const p = people.find((x) => x.me === x.view!.currentPlayer)!;
    const { step } = p.last('game')!;
    assert.equal(typeof step, 'string');
    assert.equal(back(mgr, p.token).last('game')!.step, step);
    act(mgr, p, { type: 'bid', bid: 0 });
    assert.equal(p.view!.players.filter((x) => x.bid !== null).length, 1);
    assert.deepEqual(parseMessage({ t: 'action', actionId: 'a', action: { type: 'bid', bid: 1 }, step: 'x' }), { t: 'action', actionId: 'a', action: { type: 'bid', bid: 1 }, step: 'x' });
    assert.equal(parseMessage({ t: 'action', actionId: 'a', action: { type: 'bid', bid: 1 }, step: 7 }), null);
  });
});

describe('leaving and coming back', () => {
  test('leaving counts for every tab: the others hear of it, and a bot plays', () => {
    const { mgr, people } = table(3, 3);
    const [ana, ben] = people as [Page, Page];
    const tab = back(mgr, ben.token);
    const token = ben.token;
    mgr.handle(ben, { t: 'leave' });
    assert.equal(ana.room.players[1]!.connected, false);
    assert.deepEqual([tab.count('left'), tab.last('error')?.code], [1, 'LEFT_ELSEWHERE']);
    assert.equal(ben.last('error'), undefined);
    // A tab whose line was down at that moment doesn't sit down again by itself.
    assert.equal(back(mgr, token).last('error')!.code, 'SESSION_EXPIRED');
    // By name and code you are back at once.
    assert.ok(joins(mgr, ana.room.code, 'ben').view);
    // In the lobby it is the same.
    const lobby = table(2);
    const second = back(lobby.mgr, lobby.people[1]!.token);
    lobby.mgr.handle(lobby.people[1]!, { t: 'leave' });
    assert.deepEqual([second.count('left'), second.last('error')?.code], [1, 'LEFT_ELSEWHERE']);
    assert.deepEqual(lobby.people[0]!.names, ['Ana']);
  });
});

describe('the host', () => {
  test('leaves in the middle of a game: somebody who is here can go on', () => {
    const { mgr, people } = table(3, 1);
    const [ana, ben, cem] = people as [Page, Page, Page];
    mgr.handle(ana, { t: 'leave' });
    assert.equal(ben.host, 'Ben');
    playUntil(mgr, [ben, cem], (v) => v.phase === 'gameOver');
    mgr.handle(ben, { t: 'backToLobby' });
    assert.equal(cem.room.status, 'lobby');
    assert.equal(ben.last('error'), undefined);
  });

  test('has lost the line: the role moves on after a minute, not before, and only to somebody who is here', () => {
    const { mgr, people } = table(3, 2);
    const [ana, ben, cem] = people as [Page, Page, Page];
    mgr.disconnect(ana);
    mgr.disconnect(ben);
    clock += LOBBY_GRACE_MS;
    mgr.sweep();
    assert.equal(cem.host, 'Ana');
    clock += 1;
    mgr.sweep();
    assert.equal(cem.host, 'Cem');
    assert.equal(back(mgr, ana.token).host, 'Cem');
    // Nobody is here: it stays where it is.
    const empty = table(3, 2);
    for (const p of empty.people) empty.mgr.disconnect(p);
    clock += LOBBY_GRACE_MS + 1;
    empty.mgr.sweep();
    assert.equal(back(empty.mgr, empty.people[0]!.token).host, 'Ana');
  });
});

describe('rooms without anybody', () => {
  test('the invitation to a new room works although its host was away for a minute; the seat itself is gone (D-012)', () => {
    const { mgr, people, code } = table(1);
    const ana = people[0]!;
    mgr.handle(ana, { t: 'settings', settings: { ...ana.room.settings, rounds: 7 } });
    mgr.handle(ana, { t: 'addBot', level: 'easy' });
    mgr.disconnect(ana);
    clock += LOBBY_GRACE_MS + 1;
    mgr.sweep();
    assert.equal(mgr.roomCount, 1);
    // Also after a restart.
    const next = manager();
    assert.deepEqual(next.restore(JSON.parse(JSON.stringify(mgr.snapshot()))), []);
    const ben = joins(next, code, 'Ben');
    assert.deepEqual([ben.host, ben.names.length, ben.room.settings.rounds], ['Ben', 2, 7]);
    assert.equal(back(next, ana.token).last('error')!.code, 'SESSION_EXPIRED');
    const again = joins(next, code, 'Ana');
    assert.deepEqual([again.host, again.names.length], ['Ben', 3]);
    // Nobody ever comes: it goes after the time for empty rooms.
    clock += EMPTY_ROOM_TTL_MS;
    mgr.sweep();
    assert.equal(mgr.roomCount, 0);
    // Whoever closes it by leaving closes it at once.
    const alone = table(1);
    alone.mgr.handle(alone.people[0]!, { t: 'leave' });
    assert.equal(alone.mgr.roomCount, 0);
  });

  test('a restart does not start the time for empty rooms anew; the time the server was off does not count', () => {
    const { mgr, people } = table(3, 2);
    for (const p of people) mgr.disconnect(p);
    clock += EMPTY_ROOM_TTL_MS - 1000;
    const saved = JSON.parse(JSON.stringify(mgr.snapshot()));
    clock += 24 * 60 * 60_000;
    const next = manager();
    next.restore(saved);
    next.sweep();
    assert.equal(next.roomCount, 1);
    clock += 1001;
    next.sweep();
    assert.equal(next.roomCount, 0);
    // Whoever was playing when the server went has the whole time to come back; and a file from before knows no time.
    const { emptyMs: _, ...old } = JSON.parse(JSON.stringify(table(3, 2).mgr.snapshot()))[0];
    const third = manager();
    third.restore([old]);
    clock += EMPTY_ROOM_TTL_MS;
    third.sweep();
    assert.equal(third.roomCount, 1);
  });
});

test('whoever is away at the end of a game gets it for their statistics, once', () => {
  const { mgr, people } = table(3, 1);
  const [ana, ben, cem] = people as [Page, Page, Page];
  playUntil(mgr, people, (v) => v.phase === 'playing');
  mgr.disconnect(cem);
  const end = playUntil(mgr, [ana, ben], (v) => v.phase === 'gameOver');
  const { gameId } = ana.last('game')!;
  mgr.handle(ana, { t: 'backToLobby' });
  const again = back(mgr, cem.token);
  const missed = again.last('missed')!;
  assert.equal(missed.gameId, gameId);
  assert.deepEqual(missed.botRounds, [1]);
  assert.equal(missed.view.you, cem.me);
  assert.deepEqual([missed.view.phase, (missed.view as PlayerView).winner, missed.view.history.length], ['gameOver', end.winner, 1]);
  assert.equal(again.view, null, 'the table itself is in the lobby');
  assert.equal(back(mgr, cem.token).last('missed'), undefined);
  assert.equal(ana.last('missed'), undefined);
});

test('whose line died without a word just before the end gets the game too', () => {
  const { mgr, people } = table(3, 1);
  const [ana, ben, cem] = people as [Page, Page, Page];
  playUntil(mgr, people, (v) => v.phase === 'gameOver');
  const { gameId } = ana.last('game')!;
  // Nothing reached Cem any more, but the server finds that out only later: the host is quicker.
  mgr.handle(ana, { t: 'backToLobby' });
  mgr.disconnect(cem);
  const again = back(mgr, cem.token);
  assert.equal(again.last('missed')?.gameId, gameId);
  assert.equal(back(mgr, cem.token).last('missed'), undefined);
  // Ben is there and goes on: the last game is over for them, also if they come back later.
  mgr.handle(ben, { t: 'ready', ready: true });
  mgr.disconnect(ben);
  assert.equal(back(mgr, ben.token).last('missed'), undefined);
});

// ---- 7: a killed server --------------------------------------------------------------------------
test('rooms that can\'t be saved just now are saved a second later, also if nothing changes any more', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'jg-store-')), 'rooms.json');
  mkdirSync(`${path}.tmp`); // in the way of every try
  const logs: string[] = [];
  const store = new FileStore(path, { log: (m) => logs.push(m) });
  store.changed();
  await new Promise((r) => setTimeout(r, 1100));
  assert.ok(!existsSync(path));
  rmdirSync(`${path}.tmp`);
  for (let i = 0; i < 300 && !existsSync(path); i++) await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')).rooms, []);
  assert.equal(logs.length, 1);
});
test('a change is written at once when nothing was written just before, and many changes once', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'jg-store-')), 'rooms.json');
  let asked = 0;
  const store = new FileStore(path);
  store.snapshot = () => { asked++; return []; };
  store.changed();
  store.changed();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(asked, 1);
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')).rooms, []);
  // Hundreds of changes in a row are still only a few writes. The pause is 20 times as long as a write took, so a write has to take
  // a time we know: on a fast disk it is over in a fifth of a millisecond, and then 76 writes in 400 ms are right.
  store.snapshot = () => { asked++; const from = performance.now(); while (performance.now() - from < 5); return []; };
  asked = 0;
  // On a busy computer the disk is slow, and one write can be followed by the longest pause (300 ms): then the second one comes a
  // little after the 400 ms. So it goes on until it is there, and at most one write is right for every 100 ms that have passed.
  const from = performance.now();
  const passed = () => performance.now() - from;
  while (passed() < 400 || (asked < 2 && passed() < 5000)) { store.changed(); await new Promise((r) => setTimeout(r, 1)); }
  assert.ok(asked >= 2 && asked <= 2 + passed() / 100, `${asked} writes in ${Math.round(passed())} ms`);
});

describe('a flickering line holds nobody up (D-142)', () => {
  /** Ana and Ben with two bots. `flicker`: Ben's line comes and goes every 0.4 s, for this long or until this is so. */
  function withBots() {
    const { mgr, people } = table(2);
    const [ana, ben] = people as [Page, Page];
    for (let i = 0; i < 2; i++) mgr.handle(ana, { t: 'addBot', level: 'easy' });
    mgr.handle(ana, { t: 'settings', settings: { ...ana.room.settings, rounds: 3 } });
    for (const p of people) mgr.handle(p, { t: 'ready', ready: true });
    mgr.handle(ana, { t: 'start' });
    let line = ben;
    const flicker = (ms: number, done: () => boolean = () => false) => {
      for (const end = clock + ms; clock < end && !done();) {
        pass(200);
        mgr.disconnect(line);
        pass(200);
        line = back(mgr, ben.token);
      }
    };
    /** Everybody plays until this is so. */
    const until = (done: (v: PlayerView) => boolean) => {
      for (let i = 0; i < 400 && !done(ana.view!); i++) {
        const p = [ana, line].find((x) => x.me === ana.view!.currentPlayer);
        if (p) act(mgr, p, move(p.view!));
        else pass(500);
      }
      assert.ok(done(ana.view!), 'it never came to that');
    };
    const isBot = (id: string | null) => ana.room.players.some((p) => p.id === id && p.bot);
    return { mgr, ana, ben, flicker, until, isBot, drop: () => mgr.disconnect(line) };
  }

  test('the bot whose turn it is moves as soon as it would have anyway', () => {
    const { ana, flicker, until, isBot } = withBots();
    until((v) => isBot(v.currentPlayer));
    const { step } = ana.last('game')!;
    const { at } = timers.find((t) => !t.off)!;
    flicker(20_000, () => ana.last('game')!.step !== step);
    assert.notEqual(ana.last('game')!.step, step, 'the bot has not moved for 20 s');
    assert.ok(clock - at <= 400, `the bot moved ${clock - at} ms late`);
  });

  test('nor do the next round and the bot for somebody who is away wait any longer', () => {
    const { ana, flicker, until } = withBots();
    until((v) => v.phase === 'roundOver');
    const left = timers.find((t) => !t.off)!.at - clock;
    flicker(left + 400);
    assert.notEqual(ana.view!.phase, 'roundOver');
    // Cem is away when it is his turn.
    const three = table(3, 2);
    const [a, b, c] = three.people as [Page, Page, Page];
    three.mgr.disconnect(c);
    playUntil(three.mgr, [a, b], (v) => v.currentPlayer === c.me);
    const { step } = a.last('game')!;
    let line = b;
    for (let i = 0; i < 38; i++) { // 15.2 s
      pass(200);
      three.mgr.disconnect(line);
      pass(200);
      line = back(three.mgr, b.token);
    }
    assert.notEqual(a.last('game')!.step, step);
  });

  test('a host who is away hands the role on after a minute, whoever else comes and goes', () => {
    const { mgr, people } = table(3, 2);
    const [ana, ben, cem] = people as [Page, Page, Page];
    mgr.disconnect(ana);
    let line = ben;
    for (let i = 0; i < 61; i++) {
      mgr.disconnect(line);
      clock += 1000;
      line = back(mgr, ben.token);
      mgr.sweep();
    }
    assert.notEqual(cem.host, 'Ana');
  });

  test('who comes back to a table where nobody was sees it for a moment before a bot moves; a new game starts with the usual pause', () => {
    const { mgr, ana, ben, until, isBot, drop } = withBots();
    until((v) => isBot(v.currentPlayer));
    const { ms } = timers.findLast((t) => !t.off)!;
    drop();
    mgr.disconnect(ana);
    assert.equal(timers.filter((t) => !t.off).length, 0);
    clock += 60_000;
    const again = back(mgr, ana.token);
    assert.equal(timers.find((t) => !t.off)!.ms, ms);
    // The host ends the game at the first bid, and the next one starts with the same player.
    const line = back(mgr, ben.token);
    for (let i = 0, before = ''; ; i++) {
      assert.ok(i < 300, 'never the same player twice');
      const id = again.view?.round === 1 && again.view.phase === 'bidding' ? again.view.currentPlayer : null;
      if (id && isBot(id) && id === before) break;
      before = id ?? '';
      clock += 60_000;
      mgr.handle(again, { t: 'backToLobby' });
      mgr.handle(line, { t: 'ready', ready: true });
      mgr.handle(again, { t: 'ready', ready: true });
      mgr.handle(again, { t: 'start' });
    }
    assert.ok(timers.findLast((t) => !t.off)!.ms > 2000);
  });
});

describe('somebody who is there but does not play (D-156)', () => {
  /** Everybody has bid but this one, for whom they all wait. */
  function waitingFor(who: number) {
    const { mgr, people } = table(3, 3);
    for (let i = 0; i < 3 && people[0]!.view!.currentPlayer !== people[who]!.me; i++) {
      const p = people.find((x) => x.me === people[0]!.view!.currentPlayer)!;
      act(mgr, p, { type: 'bid', bid: 0 });
    }
    assert.equal(people[0]!.view!.currentPlayer, people[who]!.me);
    return { mgr, people: people as [Page, Page, Page] };
  }
  const seat = (p: Page, i: number) => p.room.players[i]!;

  test('after a while the host lets a bot play for them, until they are back', () => {
    const { mgr, people } = waitingFor(2);
    const [ana, ben, cem] = people;
    const ask = (p: Page) => mgr.handle(p, { t: 'botFor', playerId: cem.me });
    ask(ana);
    assert.equal(ana.last('error')!.code, 'NOT_YET');
    pass(60_000);
    assert.equal(ana.view!.currentPlayer, cem.me, 'nothing happens by itself');
    ask(ben);
    assert.equal(ben.last('error')!.code, 'NOT_HOST');
    ask(ana);
    assert.deepEqual([seat(ben, 2).standIn, seat(ben, 2).connected], [true, true]);
    pass(3000);
    assert.notEqual(ana.view!.currentPlayer, cem.me, 'the bot has moved, without another wait');
    // It goes on playing for them, for as long as they are away …
    const v = playUntil(mgr, [ana, ben], (x) => x.round === 2 && x.phase === 'bidding');
    assert.ok(v.history[0]);
    assert.deepEqual(cem.last('game')!.botRounds!.slice(0, 1), [1]);
    // … and gives the seat back as soon as they say so.
    mgr.handle(cem, { t: 'back' });
    assert.equal(seat(ana, 2).standIn, false);
    playUntil(mgr, [ana, ben], (x) => x.currentPlayer === cem.me || x.round === 3);
    pass(100_000);
    assert.equal(ana.view!.currentPlayer, cem.me, 'the table waits for them again');
  });

  test('a move of their own brings them back too', () => {
    const { mgr, people } = waitingFor(1);
    const [ana, ben, cem] = people;
    pass(31_000);
    mgr.handle(ana, { t: 'botFor', playerId: ben.me });
    act(mgr, ben, { type: 'bid', bid: 1 });
    assert.deepEqual([seat(cem, 1).standIn, cem.view!.players[1]!.bid], [false, 1]);
  });

  test('if it is the host who does not move, anybody can say so, and is the host then', () => {
    const { mgr, people } = waitingFor(0);
    const [ana, ben, cem] = people;
    pass(31_000);
    mgr.handle(cem, { t: 'botFor', playerId: ana.me });
    assert.deepEqual([seat(ben, 0).standIn, ben.host], [true, 'Cem']);
  });

  test('not for somebody else, a bot, yourself, or in the lobby', () => {
    const { mgr, people } = waitingFor(2);
    const [ana, ben] = people;
    pass(31_000);
    for (const id of [ben.me, ana.me, 'nobody', '__proto__']) mgr.handle(ana, { t: 'botFor', playerId: id });
    assert.ok(ana.room.players.every((p) => !p.standIn));
    mgr.handle(ana, { t: 'backToLobby' });
    mgr.handle(ana, { t: 'botFor', playerId: ben.me });
    assert.equal(ana.last('error')!.code, 'WRONG_PHASE');
    assert.equal(parseMessage({ t: 'botFor' }), null);
  });

  test('in the lobby the host takes them out; the invitation still works', () => {
    const { mgr, people } = table(3);
    const [ana, ben, cem] = people as [Page, Page, Page];
    const code = ana.room.code;
    mgr.handle(ben, { t: 'remove', playerId: cem.me });
    assert.equal(ben.last('error')!.code, 'NOT_HOST');
    const tab = back(mgr, cem.token);
    const token = cem.token;
    mgr.handle(ana, { t: 'remove', playerId: cem.me });
    assert.deepEqual(ana.names, ['Ana', 'Ben']);
    for (const p of [cem, tab]) assert.deepEqual([p.count('left'), p.last('error')?.code], [1, 'REMOVED']);
    assert.equal(back(mgr, token).last('error')!.code, 'SESSION_EXPIRED');
    assert.deepEqual(joins(mgr, code, 'Cem').names, ['Ana', 'Ben', 'Cem']);
    // Nobody can throw themselves out this way.
    mgr.handle(ana, { t: 'remove', playerId: ana.me });
    assert.equal(ana.count('left'), 0);
  });

  test('nobody is thrown out of a running game', () => {
    const { mgr, people } = table(3, 1);
    mgr.handle(people[0]!, { t: 'remove', playerId: people[1]!.me });
    assert.equal(people[0]!.last('error')!.code, 'GAME_IN_PROGRESS');
    assert.equal(people[1]!.count('left'), 0);
  });
});

describe('a full server (D-156)', () => {
  const opens = (mgr: RoomManager, name = 'X') => { const p = new Page(); mgr.handle(p, { t: 'create', name }); return p; };

  test('one page opens ten rooms, and then no more for a while', () => {
    timers = [];
    const mgr = manager();
    const p = new Page();
    for (let i = 0; i < MAX_CREATES + 5; i++) mgr.handle(p, { t: 'create', name: 'X' });
    assert.equal(p.count('joined'), MAX_CREATES);
    assert.equal(p.last('error')!.code, 'TOO_MANY_ROOMS');
    assert.equal(p.count('left'), 0, 'they keep the room they have');
    clock += CREATE_WINDOW_MS;
    mgr.handle(p, { t: 'create', name: 'X' });
    assert.equal(p.count('joined'), MAX_CREATES + 1);
  });

  test('a new room takes the place of the one that has been empty the longest', () => {
    timers = [];
    const mgr = new RoomManager({ now: () => clock, schedule: () => () => {}, maxRooms: 3 });
    const [a, b, c] = [opens(mgr, 'A'), opens(mgr, 'B'), opens(mgr, 'C')];
    assert.equal(opens(mgr).last('error')!.code, 'SERVER_FULL', 'there are people in all of them');
    mgr.disconnect(b);
    clock += 1000;
    mgr.disconnect(a);
    const d = opens(mgr, 'D');
    assert.ok(d.last('joined'));
    assert.equal(back(mgr, b.token).last('error')!.code, 'SESSION_EXPIRED');
    assert.equal(back(mgr, a.token).last('joined')!.code, a.room.code);
    assert.equal(mgr.roomCount, 3);
    assert.ok(c.room);
  });

  test('a game that everybody has dropped out of is safe for five minutes', () => {
    timers = [];
    const mgr = new RoomManager({ now: () => clock, schedule: () => () => {}, maxRooms: 1 });
    const a = opens(mgr, 'A');
    for (let i = 0; i < 2; i++) mgr.handle(a, { t: 'addBot', level: 'easy' });
    mgr.handle(a, { t: 'ready', ready: true });
    mgr.handle(a, { t: 'start' });
    assert.ok(a.view);
    mgr.disconnect(a);
    clock += EMPTY_GAME_KEPT_MS - 1;
    assert.equal(opens(mgr).last('error')!.code, 'SERVER_FULL');
    clock += 1;
    assert.ok(opens(mgr).last('joined'));
  });
});
