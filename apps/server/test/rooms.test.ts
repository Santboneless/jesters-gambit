import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import type { PlayerView } from '@wizard/game-engine';
import type { RoomView, ServerMessage } from '@wizard/shared-types';
import { LOBBY_GRACE_MS, RoomManager, cleanName, parseMessage } from '../src/rooms.ts';
import type { Client } from '../src/rooms.ts';

class FakeClient implements Client {
  inbox: ServerMessage[] = [];
  send(msg: ServerMessage) {
    this.inbox.push(JSON.parse(JSON.stringify(msg)));
  }
  last<T extends ServerMessage['t']>(t: T): Extract<ServerMessage, { t: T }> | undefined {
    for (let i = this.inbox.length - 1; i >= 0; i--) if (this.inbox[i]!.t === t) return this.inbox[i] as never;
    return undefined;
  }
  get room(): RoomView { return this.last('room')!.room; }
  get view(): PlayerView | null { return this.last('game')?.view ?? null; }
  get me(): string { return this.last('joined')!.playerId; }
}

let clock = 0;
/** Timers scheduled by the manager (the automatic next round); run them with `fireTimers()`. */
let timers: { fn: () => void; ms: number; cancelled: boolean }[] = [];
const fireTimers = () => {
  const due = timers.filter((t) => !t.cancelled);
  timers = [];
  for (const t of due) t.fn();
  return due.length;
};
const setup = (n: number) => {
  timers = [];
  const mgr = new RoomManager({
    now: () => clock,
    schedule: (fn, ms) => {
      const t = { fn, ms, cancelled: false };
      timers.push(t);
      return () => (t.cancelled = true);
    },
  });
  const clients = Array.from({ length: n }, () => new FakeClient());
  mgr.handle(clients[0]!, JSON.stringify({ t: 'create', name: 'Ana' }));
  const code = clients[0]!.last('joined')!.code;
  clients.slice(1).forEach((c, i) => mgr.handle(c, { t: 'join', code: code.toLowerCase(), name: `P${i + 2}` }));
  return { mgr, clients, code };
};

let aid = 0;
const act = (mgr: RoomManager, c: FakeClient, action: object) =>
  mgr.handle(c, { t: 'action', actionId: `a${++aid}`, action });

describe('lobby', () => {
  test('create + join by code (case-insensitive); everyone sees the player list', () => {
    const { clients, code } = setup(3);
    assert.match(code, /^[A-Z2-9]{4}$/);
    for (const c of clients) assert.deepEqual(c.room.players.map((p) => p.name), ['Ana', 'P2', 'P3']);
    assert.equal(clients[0]!.room.players[0]!.isHost, true);
  });

  test('duplicate names get a suffix; unknown code is rejected', () => {
    const { mgr, clients, code } = setup(1);
    const b = new FakeClient();
    mgr.handle(b, { t: 'join', code, name: 'ana' });
    assert.equal(b.room.players[1]!.name, 'ana 2');
    const c = new FakeClient();
    mgr.handle(c, { t: 'join', code: 'ZZZZ', name: 'x' });
    assert.equal(c.last('error')!.code, 'ROOM_NOT_FOUND');
    assert.ok(clients[0]);
  });

  test('only the host can change settings and start; needs 3 players', () => {
    const { mgr, clients } = setup(2);
    mgr.handle(clients[1]!, { t: 'start' });
    assert.equal(clients[1]!.last('error')!.code, 'NOT_HOST');
    mgr.handle(clients[0]!, { t: 'start' });
    assert.equal(clients[0]!.last('error')!.code, 'NOT_ENOUGH_PLAYERS');
    mgr.handle(clients[0]!, { t: 'settings', settings: { preset: 'balanced', forbidBidSumEqualsHandSize: true, trumpRule: 'standard', mayTrumpInsteadOfFollowing: false } });
    assert.equal(clients[1]!.room.settings.trumpRule, 'standard');
    assert.equal(clients[1]!.room.settings.mayTrumpInsteadOfFollowing, false);
  });

  test('host leaving hands host to the next player', () => {
    const { mgr, clients } = setup(3);
    mgr.handle(clients[0]!, { t: 'leave' });
    assert.equal(clients[0]!.last('left')?.t, 'left');
    assert.deepEqual(clients[1]!.room.players.map((p) => [p.name, p.isHost]), [['P2', true], ['P3', false]]);
  });

  test('disconnected lobby players are removed after the grace period, unless they resume', () => {
    const { mgr, clients } = setup(3);
    const token = clients[2]!.last('joined')!.token;
    mgr.disconnect(clients[1]!);
    mgr.disconnect(clients[2]!);
    clock += 1000;
    const back = new FakeClient();
    mgr.handle(back, { t: 'resume', token });
    clock += LOBBY_GRACE_MS + 1;
    mgr.sweep();
    assert.deepEqual(clients[0]!.room.players.map((p) => p.name), ['Ana', 'P3']);
  });
});

describe('game over the wire', () => {
  test('after a round the server waits, then deals the next round by itself; players cannot skip', () => {
    const { mgr, clients } = setup(3);
    mgr.handle(clients[0]!, { t: 'start' });
    const byId = new Map(clients.map((c) => [c.me, c]));
    // Round 1: one card each. Bid 0, then play.
    for (let i = 0; i < 6 && clients[0]!.view!.phase !== 'roundOver'; i++) {
      const v = clients[0]!.view!;
      const c = byId.get(v.currentPlayer!)!;
      if (c.view!.phase === 'chooseTrump') act(mgr, c, { type: 'chooseTrump', suit: 'spades' });
      else if (c.view!.phase === 'bidding') act(mgr, c, { type: 'bid', bid: 0 });
      else act(mgr, c, { type: 'play', cardId: c.view!.legalCardIds[0] });
    }
    assert.equal(clients[0]!.view!.phase, 'roundOver');
    assert.equal(timers.length, 1);
    assert.equal(timers[0]!.ms, 5000);
    for (const c of clients) assert.equal(c.last('game')!.nextRoundInMs, 5000);
    // The old "next round" action is no longer accepted.
    act(mgr, clients[1]!, { type: 'startNextRound' });
    assert.equal(clients[1]!.last('error')!.code, 'BAD_MESSAGE');
    assert.equal(clients[0]!.view!.phase, 'roundOver');
    // A refresh during the break still gets the countdown.
    const again = new FakeClient();
    clock += 2000;
    mgr.handle(again, { t: 'resume', token: clients[2]!.last('joined')!.token });
    assert.equal(again.last('game')!.nextRoundInMs, 3000);
    fireTimers();
    for (const c of clients) {
      assert.equal(c.view!.round, 2);
      assert.equal(c.last('game')!.nextRoundInMs, undefined);
    }
  });

  test('ending the game during a round break cancels the automatic deal', () => {
    const { mgr, clients } = setup(3);
    mgr.handle(clients[0]!, { t: 'start' });
    const byId = new Map(clients.map((c) => [c.me, c]));
    while (clients[0]!.view!.phase !== 'roundOver') {
      const c = byId.get(clients[0]!.view!.currentPlayer!)!;
      if (c.view!.phase === 'chooseTrump') act(mgr, c, { type: 'chooseTrump', suit: 'spades' });
      else if (c.view!.phase === 'bidding') act(mgr, c, { type: 'bid', bid: 0 });
      else act(mgr, c, { type: 'play', cardId: c.view!.legalCardIds[0] });
    }
    mgr.handle(clients[0]!, { t: 'backToLobby' });
    assert.equal(timers[0]!.cancelled, true);
    assert.equal(fireTimers(), 0);
    assert.equal(clients[0]!.view, null);
  });

  test('a full 4-player game; each player sees only their own hand', () => {
    const { mgr, clients } = setup(4);
    mgr.handle(clients[0]!, { t: 'start' });
    assert.equal(clients[0]!.room.status, 'inGame');
    const byId = new Map(clients.map((c) => [c.me, c]));
    let guard = 0;
    while (clients[0]!.view!.phase !== 'gameOver') {
      assert.ok(guard++ < 5000);
      const v = clients[0]!.view!;
      if (v.phase === 'roundOver') { assert.equal(fireTimers(), 1); continue; }
      const c = byId.get(v.currentPlayer!)!;
      const mine = c.view!;
      // Nobody else's view contains this player's hand.
      const mineIds = new Set(mine.hand.map((h) => h.id));
      for (const other of clients) if (other !== c) assert.ok(other.view!.hand.every((h) => !mineIds.has(h.id)));
      if (mine.phase === 'chooseTrump') act(mgr, c, { type: 'chooseTrump', suit: 'spades' });
      else if (mine.phase === 'bidding') act(mgr, c, { type: 'bid', bid: 0 });
      else act(mgr, c, { type: 'play', cardId: mine.legalCardIds[0] });
    }
    assert.equal(clients[3]!.view!.history.length, 15);
    const json = JSON.stringify(clients.flatMap((c) => c.inbox));
    assert.ok(!json.includes('"seed"') && !json.includes('"stock"') && !json.includes('"hands"'));
  });

  test('wrong turn / illegal card errors go only to the sender; state unchanged', () => {
    const { mgr, clients } = setup(3);
    mgr.handle(clients[0]!, { t: 'start' });
    const v = clients[0]!.view!;
    const notTurn = clients.find((c) => c.me !== v.currentPlayer)!;
    const before = clients.map((c) => c.inbox.length);
    act(mgr, notTurn, { type: 'bid', bid: 0 });
    assert.equal(notTurn.last('error')!.code, 'NOT_YOUR_TURN');
    clients.forEach((c, i) => assert.equal(c.inbox.length, before[i]! + (c === notTurn ? 1 : 0)));
  });

  test('duplicate actionId is ignored', () => {
    const { mgr, clients } = setup(3);
    mgr.handle(clients[0]!, { t: 'start' });
    const c = clients.find((x) => x.me === x.view!.currentPlayer)!;
    mgr.handle(c, { t: 'action', actionId: 'same', action: { type: 'bid', bid: 0 } });
    const n = c.inbox.length;
    mgr.handle(c, { t: 'action', actionId: 'same', action: { type: 'bid', bid: 0 } });
    assert.equal(c.inbox.length, n);
  });

  test('refresh mid-game: resume with token restores the seat and hand', () => {
    const { mgr, clients, code } = setup(3);
    mgr.handle(clients[0]!, { t: 'start' });
    const c = clients[1]!;
    const token = c.last('joined')!.token;
    const hand = c.view!.hand;
    mgr.disconnect(c);
    assert.equal(clients[0]!.room.players[1]!.connected, false);
    // New joiners are refused during a game…
    const stranger = new FakeClient();
    mgr.handle(stranger, { t: 'join', code, name: 'Zed' });
    assert.equal(stranger.last('error')!.code, 'GAME_IN_PROGRESS');
    // …but the player comes back with their token.
    const again = new FakeClient();
    mgr.handle(again, { t: 'resume', token });
    assert.deepEqual(again.view!.hand, hand);
    assert.equal(clients[0]!.room.players[1]!.connected, true);
  });

  test('reclaim a disconnected seat by joining with the same name', () => {
    const { mgr, clients, code } = setup(3);
    mgr.handle(clients[0]!, { t: 'start' });
    const hand = clients[2]!.view!.hand;
    mgr.disconnect(clients[2]!);
    const phone = new FakeClient();
    mgr.handle(phone, { t: 'join', code, name: 'p3' });
    assert.deepEqual(phone.view!.hand, hand);
  });

  test('host can end the game and return to the lobby; unknown token is rejected', () => {
    const { mgr, clients } = setup(3);
    mgr.handle(clients[0]!, { t: 'start' });
    mgr.handle(clients[0]!, { t: 'backToLobby' });
    assert.equal(clients[1]!.room.status, 'lobby');
    assert.equal(clients[1]!.view, null);
    const x = new FakeClient();
    mgr.handle(x, { t: 'resume', token: 'nope' });
    assert.equal(x.last('error')!.code, 'SESSION_EXPIRED');
  });
});

describe('input validation', () => {
  test('rejects malformed messages', () => {
    for (const bad of ['{', 'null', '{"t":"nope"}', '{"t":"action","actionId":"x","action":{"type":"bid","bid":"1"}}',
      '{"t":"settings","settings":{"preset":"x","forbidBidSumEqualsHandSize":false,"trumpRule":"standard"}}']) {
      assert.equal(parseMessage(bad), null, bad);
    }
    const c = new FakeClient();
    new RoomManager().handle(c, '{garbage');
    assert.equal(c.last('error')!.code, 'BAD_MESSAGE');
  });
  test('names are trimmed, control characters removed, max 20 chars', () => {
    assert.equal(cleanName('  Bob\n\t the   builder  '), 'Bob the builder');
    assert.equal(cleanName('x'.repeat(50)).length, 20);
    assert.equal(cleanName(42), '');
  });
});
