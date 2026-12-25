// Bad lines, second tabs and odd requests (D-129, found by TEST-13).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { connect } from 'node:net';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PlayerView } from '@wizard/game-engine';
import { STAND_IN_AFTER_MS } from '@wizard/shared-types';
import type { RoomView, ServerMessage } from '@wizard/shared-types';
import { EMPTY_ROOM_TTL_MS, LOBBY_GRACE_MS, MAX_ROOMS, RoomManager, parseMessage } from '../src/rooms.ts';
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
let timers: { fn: () => void; ms: number; off: boolean }[] = [];
const manager = () => new RoomManager({
  now: () => clock,
  schedule: (fn, ms) => {
    const t = { fn, ms, off: false };
    timers.push(t);
    return () => (t.off = true);
  },
});
/** Lets the next pending bot move or deal happen. */
const tick = () => { const due = timers.filter((t) => !t.off); timers = []; for (const t of due) t.fn(); return due.length; };

let ids = 0;
const act = (mgr: RoomManager, p: Page, action: object, more: object = {}) => mgr.handle(p, { t: 'action', actionId: `t${++ids}`, action, ...more });
const move = (v: PlayerView) => {
  if (v.phase === 'bidding') return { type: 'bid', bid: 0 };
  if (v.phase === 'chooseTrump') return { type: 'chooseTrump', suit: 'clubs' };
  if (v.phase === 'duel') return { type: 'duelGuess', guess: [...Array(20).keys()].map((n) => n + 1).find((n) => !Object.values(v.duel!.guesses).includes(n)) };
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

  test('a line that drops for a moment does not give the seat to somebody who types the name', () => {
    const { mgr, people, code } = table(3, 3);
    const ben = people[1]!;
    mgr.disconnect(ben);
    clock += 500;
    const other = joins(mgr, code, 'Ben');
    assert.equal(other.last('error')!.code, 'GAME_IN_PROGRESS');
    assert.match(other.last('error')!.message, /15 seconds/);
    assert.ok(back(mgr, ben.token).view, 'Ben is back in the seat');
    // On another device, when the first one stays away.
    const again = people[2]!;
    mgr.disconnect(again);
    clock += STAND_IN_AFTER_MS;
    assert.ok(joins(mgr, code, 'Cem').view);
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
  test('a new room stays while its host is away to send the link, and so does the seat', () => {
    const { mgr, people, code } = table(1);
    mgr.disconnect(people[0]!);
    clock += 10 * 60_000;
    mgr.sweep();
    assert.equal(mgr.roomCount, 1);
    // A friend is there first: from now on somebody waits, and the host has the usual minute.
    const ben = joins(mgr, code, 'Ben');
    clock += LOBBY_GRACE_MS - 1;
    mgr.sweep();
    assert.deepEqual(ben.names, ['Ana', 'Ben']);
    assert.equal(back(mgr, people[0]!.token).host, 'Ana');
    // Nobody ever comes: it goes after the time for empty rooms.
    const alone = table(1);
    alone.mgr.disconnect(alone.people[0]!);
    clock += EMPTY_ROOM_TTL_MS + 1;
    alone.mgr.sweep();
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

  test('when there are too many rooms, the one that has been empty longest makes room', () => {
    timers = [];
    const mgr = manager();
    const hosts = Array.from({ length: MAX_ROOMS }, () => new Page());
    for (const h of hosts) mgr.handle(h, { t: 'create', name: 'Ana' });
    const late = () => { const p = new Page(); mgr.handle(p, { t: 'create', name: 'Late' }); return p; };
    assert.equal(late().last('error')!.code, 'SERVER_FULL', 'somebody sits in every one of them');
    mgr.disconnect(hosts[7]!);
    clock += 1000;
    mgr.disconnect(hosts[8]!);
    assert.equal(late().last('error')!.code, 'SERVER_FULL', 'they may be back in a moment');
    clock += LOBBY_GRACE_MS;
    assert.ok(late().last('joined'));
    assert.equal(back(mgr, hosts[7]!.token).last('error')!.code, 'SESSION_EXPIRED');
    assert.ok(back(mgr, hosts[8]!.token).last('joined'));
    assert.equal(mgr.roomCount, MAX_ROOMS);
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

// ---- 7: a killed server --------------------------------------------------------------------------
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
  // Hundreds of changes in a row are still only a few writes.
  const until = Date.now() + 400;
  while (Date.now() < until) { store.changed(); await new Promise((r) => setTimeout(r, 1)); }
  assert.ok(asked < 60, `${asked} writes`);
});
