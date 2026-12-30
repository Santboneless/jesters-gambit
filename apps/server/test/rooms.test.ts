import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import type { ExtremeView, GameState, PlayerView } from '@wizard/game-engine';
import type { GameSettings, RoomView, ServerMessage } from '@wizard/shared-types';
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JOIN_WINDOW_MS, LOBBY_GRACE_MS, MAX_JOINS, RoomManager, cleanChat, cleanName, pacingSummary, parseMessage } from '../src/rooms.ts';
import type { RoomSnapshot } from '../src/rooms.ts';
import { CHAT_BURST, CHAT_HISTORY, CHAT_WINDOW_MS, DEFAULT_SETTINGS, MAX_CHAT_LENGTH } from '@wizard/shared-types';
import { FileStore } from '../src/store.ts';
import type { Client, GameRecord } from '../src/rooms.ts';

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
  get view(): PlayerView | null { return (this.last('game')?.view as PlayerView | null) ?? null; }
  /** Sealed Fate rooms send this view instead. */
  get xview(): ExtremeView | null { return (this.last('game')?.view as ExtremeView | null) ?? null; }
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
type ManagerOpts = { onChange?: () => void; log?: (msg: string) => void; onGameOver?: (r: GameRecord) => void };
const newManager = (opts: ManagerOpts = {}) =>
  new RoomManager({
    now: () => clock,
    schedule: (fn, ms) => {
      const t = { fn, ms, cancelled: false };
      timers.push(t);
      return () => (t.cancelled = true);
    },
    ...opts,
  });
const setup = (n: number, opts: ManagerOpts = {}) => {
  timers = [];
  const mgr = newManager(opts);
  const clients = Array.from({ length: n }, () => new FakeClient());
  mgr.handle(clients[0]!, JSON.stringify({ t: 'create', name: 'Ana' }));
  const code = clients[0]!.last('joined')!.code;
  clients.slice(1).forEach((c, i) => mgr.handle(c, { t: 'join', code: code.toLowerCase(), name: `P${i + 2}` }));
  return { mgr, clients, code };
};

/** Everyone gets ready, then the host starts. */
const startGame = (mgr: RoomManager, clients: FakeClient[]) => {
  for (const c of clients) mgr.handle(c, { t: 'ready', ready: true });
  mgr.handle(clients[0]!, { t: 'start' });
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

  test('same name: both join, the later one is flagged and must rename before getting ready', () => {
    const { mgr, clients, code } = setup(2);
    const b = new FakeClient();
    mgr.handle(b, { t: 'join', code, name: 'ana' });
    const row = () => b.room.players.find((p) => p.id === b.me)!;
    assert.equal(row().name, 'ana');
    assert.equal(row().nameTaken, true);
    assert.equal(clients[0]!.room.players[0]!.nameTaken, false); // the first Ana keeps her name
    mgr.handle(b, { t: 'ready', ready: true });
    assert.equal(b.last('error')!.code, 'NAME_TAKEN');
    assert.equal(row().ready, false);
    // The first Ana can get ready.
    mgr.handle(clients[0]!, { t: 'ready', ready: true });
    assert.equal(clients[0]!.room.players[0]!.ready, true);
    // Host can't start while names clash.
    mgr.handle(clients[1]!, { t: 'ready', ready: true });
    mgr.handle(clients[0]!, { t: 'start' });
    assert.equal(clients[0]!.last('error')!.code, 'NAME_TAKEN');
    // Rename resolves it.
    mgr.handle(b, { t: 'rename', name: 'Anabelle' });
    assert.equal(row().nameTaken, false);
    mgr.handle(b, { t: 'ready', ready: true });
    assert.equal(row().ready, true);
    // Renaming clears your own ready; renaming *into* someone's later name unreadies them.
    mgr.handle(clients[0]!, { t: 'rename', name: 'P2' });
    assert.equal(clients[1]!.room.players.find((p) => p.id === clients[1]!.me)!.nameTaken, true);
    assert.equal(clients[1]!.room.players.find((p) => p.id === clients[1]!.me)!.ready, false);
    assert.equal(clients[0]!.room.players[0]!.ready, false);
    const c = new FakeClient();
    mgr.handle(c, { t: 'join', code: 'ZZZZ', name: 'x' });
    assert.equal(c.last('error')!.code, 'ROOM_NOT_FOUND');
  });

  test('the game only starts when every human is ready; rule changes clear "ready"', () => {
    const { mgr, clients } = setup(3);
    mgr.handle(clients[0]!, { t: 'addBot', level: 'easy' });
    mgr.handle(clients[0]!, { t: 'ready', ready: true });
    mgr.handle(clients[1]!, { t: 'ready', ready: true });
    mgr.handle(clients[0]!, { t: 'start' });
    assert.equal(clients[0]!.last('error')!.code, 'NOT_READY');
    assert.match(clients[0]!.last('error')!.message, /P3/);
    mgr.handle(clients[2]!, { t: 'ready', ready: true });
    mgr.handle(clients[0]!, { t: 'settings', settings: { ...clients[0]!.room.settings, forbidBidSumEqualsHandSize: true } });
    assert.ok(clients[0]!.room.players.every((p) => p.ready === (p.bot !== null)));
    startGame(mgr, clients);
    assert.equal(clients[0]!.room.status, 'inGame');
    mgr.handle(clients[1]!, { t: 'rename', name: 'Zed' });
    assert.equal(clients[1]!.last('error')!.code, 'GAME_IN_PROGRESS');
  });

  test('a room that takes nobody in does not cost you the seat you have', () => {
    const { mgr, clients, code } = setup(3);
    startGame(mgr, clients);
    const guest = new FakeClient();
    mgr.handle(guest, { t: 'create', name: 'Zoe' });
    const own = guest.room.code;
    mgr.handle(guest, { t: 'join', code, name: 'Zoe' });
    assert.equal(guest.last('error')!.code, 'GAME_IN_PROGRESS');
    mgr.handle(guest, { t: 'ready', ready: true });
    assert.equal(guest.last('error')!.code, 'GAME_IN_PROGRESS'); // nothing new went wrong
    assert.deepEqual([guest.room.code, guest.room.players[0]!.connected, guest.room.players[0]!.ready], [own, true, true]);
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
    assert.equal(clients[1]!.room.settings.halfBlind, false, 'older clients without the field get the default');
  });

  test('deck options (EX2, EX3): extra colours, cards per colour and rounds reach the game', () => {
    const { mgr, clients } = setup(4);
    mgr.handle(clients[0]!, { t: 'settings', settings: { ...clients[0]!.room.settings, extraColours: 2, cardsPerColour: 8, rounds: 5 } });
    assert.deepEqual([clients[1]!.room.settings.extraColours, clients[1]!.room.settings.cardsPerColour, clients[1]!.room.settings.rounds], [2, 8, 5]);
    startGame(mgr, clients);
    const cfg = clients[2]!.view!.config;
    assert.deepEqual(cfg.deck.extraSuits, ['white', 'black']);
    assert.equal(cfg.deck.maxRank, 8);
    assert.equal(cfg.deckSize, 56);
    assert.equal(cfg.rounds, 5);
    assert.equal(parseMessage({ t: 'settings', settings: { ...DEFAULT_SETTINGS, extraColours: 3 } }), null);
  });

  test('a short game (NEW-9): the rounds follow the number of players; a number typed in wins', () => {
    const rounds = (players: number, patch: Partial<GameSettings>) => {
      const { mgr, clients } = setup(players);
      mgr.handle(clients[0]!, { t: 'settings', settings: { ...clients[0]!.room.settings, ...patch } });
      startGame(mgr, clients);
      return clients[1]!.view!.config.rounds;
    };
    assert.deepEqual([3, 4, 5, 6].map((n) => rounds(n, { short: true })), [10, 9, 8, 7]);
    assert.deepEqual([3, 4, 5, 6].map((n) => rounds(n, {})), [20, 15, 12, 10]);
    assert.equal(rounds(4, { short: true, rounds: 3 }), 3);
    assert.equal(rounds(6, { short: true, cardsPerColour: 5 }), 4, 'a small deck: no more rounds than it has cards for');

    // Chosen with two players in the room; the third one changes how many rounds are right.
    const { mgr, clients } = setup(2);
    mgr.handle(clients[0]!, { t: 'settings', settings: { ...clients[0]!.room.settings, short: true } });
    assert.equal(clients[1]!.room.settings.short, true, 'guests see what the host chose');
    mgr.handle(clients[0]!, { t: 'addBot', level: 'easy' });
    startGame(mgr, clients);
    assert.equal(clients[1]!.view!.config.rounds, 10);

    const { short: _, ...older } = DEFAULT_SETTINGS;
    const parsed = parseMessage({ t: 'settings', settings: older });
    assert.equal(parsed?.t === 'settings' && parsed.settings.short, false, 'older clients do not send it');
  });

  const playRoundOne = (mgr: RoomManager, clients: FakeClient[]) => {
    const byId = new Map(clients.map((c) => [c.me, c]));
    while (clients[0]!.view!.round === 1) {
      const v = clients[0]!.view!;
      if (v.phase === 'roundOver') { fireTimers(); continue; }
      const c = byId.get(v.currentPlayer!)!;
      if (c.view!.phase === 'bidding') act(mgr, c, { type: 'bid', bid: 0 });
      else if (c.view!.phase === 'chooseTrump') act(mgr, c, { type: 'chooseTrump', suit: 'clubs' });
      else act(mgr, c, { type: 'play', cardId: c.view!.legalCardIds[0] });
    }
  };

  test("the Jester's wheel can be switched on, and round 2 draws a special rule", () => {
    const { mgr, clients } = setup(3);
    mgr.handle(clients[0]!, { t: 'settings', settings: { ...clients[0]!.room.settings, wild: true } });
    assert.equal(clients[1]!.room.settings.wild, true);
    startGame(mgr, clients);
    assert.equal(clients[0]!.view!.config.modifiers?.wild, true);
    assert.equal(clients[0]!.view!.wild, null);
    playRoundOne(mgr, clients);
    assert.ok(clients[0]!.view!.wild);
  });

  test('stacked decks (EX10): two cards from everybody to a trick; settings from an older page leave it off', () => {
    const { mgr, clients } = setup(3);
    mgr.handle(clients[0]!, { t: 'settings', settings: { ...clients[0]!.room.settings, stacked: true, decks: 3 } });
    assert.deepEqual([clients[1]!.room.settings.stacked, clients[1]!.room.settings.decks], [true, 3]);
    startGame(mgr, clients);
    const v = clients[1]!.view!;
    assert.deepEqual([v.handSize, v.tricks, v.hand.length, v.config.deck.decks, v.config.deckSize], [2, 1, 2, 3, 164]);
    playRoundOne(mgr, clients);
    assert.deepEqual([clients[0]!.view!.handSize, clients[0]!.view!.tricks], [4, 2]);
    const { stacked: _s, decks: _d, ...older } = clients[0]!.room.settings;
    const read = parseMessage(JSON.stringify({ t: 'settings', settings: older }));
    assert.ok(read?.t === 'settings' && !read.settings.stacked && read.settings.decks === 2);
    const odd = parseMessage(JSON.stringify({ t: 'settings', settings: { ...older, stacked: 'yes', decks: 99 } }));
    assert.ok(odd?.t === 'settings' && !odd.settings.stacked && odd.settings.decks === 2);
  });

  test('half-blind (EX4): the host turns it on; nobody receives their own hidden cards', () => {
    const { mgr, clients } = setup(3);
    mgr.handle(clients[0]!, { t: 'settings', settings: { ...clients[0]!.room.settings, halfBlind: true } });
    assert.equal(clients[2]!.room.settings.halfBlind, true);
    startGame(mgr, clients);
    // Nothing is hidden in round 1; round 2 hides one card each.
    playRoundOne(mgr, clients);
    for (const c of clients) {
      const v = c.view!;
      assert.equal(v.config.modifiers?.halfBlind, true);
      assert.equal(v.hiddenCount, 1);
      assert.equal(v.hand.length, 1);
      // Each other player's hidden card is shown to me, and it is never in that player's own messages.
      for (const other of clients.filter((o) => o !== c)) {
        const card = v.othersHidden[other.me]![0]!;
        assert.ok(!JSON.stringify(other.last('game')).includes(`"${card.id}"`));
      }
    }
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

  test('two joins right after each other are one player (FIX-12)', () => {
    const { mgr, clients, code } = setup(1);
    const ana = clients[0]!;
    const ben = new FakeClient();
    mgr.handle(ben, { t: 'join', code, name: 'Ben' });
    const [me, token] = [ben.me, ben.last('joined')!.token];
    mgr.handle(ben, { t: 'join', code: code.toLowerCase(), name: 'Ben ' });
    const names = () => ana.room.players.map((p) => p.name);
    assert.deepEqual(names(), ['Ana', 'Ben']);
    assert.deepEqual([ben.me, ben.last('joined')!.token], [me, token], 'the same seat, and the key to it still fits');
    assert.ok(ana.room.players.every((p) => p.connected && !p.nameTaken));
    // The later name counts.
    mgr.handle(ben, { t: 'join', code, name: 'Benno' });
    assert.deepEqual(names(), ['Ana', 'Benno']);
    // The host stays the host.
    mgr.handle(ana, { t: 'join', code, name: 'Ana' });
    assert.deepEqual(ana.room.players.map((p) => p.isHost), [true, false]);
    // Somebody else with the same name is still another player.
    mgr.handle(new FakeClient(), { t: 'join', code, name: 'Benno' });
    assert.deepEqual(names(), ['Ana', 'Benno', 'Benno']);
  });

  test('joining again in the middle of a game keeps the seat, with any name (FIX-12)', () => {
    const { mgr, clients, code } = setup(3);
    startGame(mgr, clients);
    const p2 = clients[1]!;
    const hand = p2.view!.hand;
    for (const name of ['P2', 'Somebody']) mgr.handle(p2, { t: 'join', code, name });
    assert.equal(p2.last('error'), undefined);
    assert.deepEqual(p2.view!.hand, hand);
    assert.deepEqual(clients[0]!.room.players.map((p) => [p.name, p.connected]), [['Ana', true], ['P2', true], ['P3', true]]);
  });
});

describe('game over the wire', () => {
  test('after a round the server waits, then deals the next round by itself; players cannot skip', () => {
    const { mgr, clients } = setup(3);
    startGame(mgr, clients);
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
    assert.equal(timers[0]!.ms, 6000);
    for (const c of clients) assert.equal(c.last('game')!.nextRoundInMs, 6000);
    // The old "next round" action is no longer accepted.
    act(mgr, clients[1]!, { type: 'startNextRound' });
    assert.equal(clients[1]!.last('error')!.code, 'BAD_MESSAGE');
    assert.equal(clients[0]!.view!.phase, 'roundOver');
    // A refresh during the break still gets the countdown.
    const again = new FakeClient();
    clock += 2000;
    mgr.handle(again, { t: 'resume', token: clients[2]!.last('joined')!.token });
    assert.equal(again.last('game')!.nextRoundInMs, 4000);
    fireTimers();
    for (const c of clients) {
      assert.equal(c.view!.round, 2);
      assert.equal(c.last('game')!.nextRoundInMs, undefined);
    }
  });

  test('"Back to lobby" sent twice: whoever got ready in between stays ready', () => {
    const { mgr, clients } = setup(3);
    startGame(mgr, clients);
    mgr.handle(clients[0]!, { t: 'backToLobby' });
    assert.deepEqual(clients[0]!.room.players.map((p) => p.ready), [false, false, false]);
    mgr.handle(clients[1]!, { t: 'ready', ready: true });
    mgr.handle(clients[0]!, { t: 'backToLobby' });
    assert.deepEqual(clients[0]!.room.players.map((p) => p.ready), [false, true, false]);
  });

  test('ending the game during a round break cancels the automatic deal', () => {
    const { mgr, clients } = setup(3);
    startGame(mgr, clients);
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
    startGame(mgr, clients);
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
      else if (mine.phase === 'duel') act(mgr, c, { type: 'callCoin', side: 'cap' });
      else act(mgr, c, { type: 'play', cardId: mine.legalCardIds[0] });
    }
    assert.equal(clients[3]!.view!.history.length, 15);
    const json = JSON.stringify(clients.flatMap((c) => c.inbox));
    assert.ok(!json.includes('"seed"') && !json.includes('"stock"') && !json.includes('"hands"'));
  });

  test('wrong turn / illegal card errors go only to the sender; state unchanged', () => {
    const { mgr, clients } = setup(3);
    startGame(mgr, clients);
    const v = clients[0]!.view!;
    const notTurn = clients.find((c) => c.me !== v.currentPlayer)!;
    const before = clients.map((c) => c.inbox.length);
    act(mgr, notTurn, { type: 'bid', bid: 0 });
    assert.equal(notTurn.last('error')!.code, 'NOT_YOUR_TURN');
    clients.forEach((c, i) => assert.equal(c.inbox.length, before[i]! + (c === notTurn ? 1 : 0)));
  });

  test('duplicate actionId is ignored', () => {
    const { mgr, clients } = setup(3);
    startGame(mgr, clients);
    const c = clients.find((x) => x.me === x.view!.currentPlayer)!;
    mgr.handle(c, { t: 'action', actionId: 'same', action: { type: 'bid', bid: 0 } });
    const n = c.inbox.length;
    mgr.handle(c, { t: 'action', actionId: 'same', action: { type: 'bid', bid: 0 } });
    assert.equal(c.inbox.length, n);
  });

  test('refresh mid-game: resume with token restores the seat and hand', () => {
    const { mgr, clients, code } = setup(3);
    startGame(mgr, clients);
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
    startGame(mgr, clients);
    const hand = clients[2]!.view!.hand;
    mgr.disconnect(clients[2]!);
    const phone = new FakeClient();
    mgr.handle(phone, { t: 'join', code, name: 'p3' });
    assert.deepEqual(phone.view!.hand, hand);
  });

  test('host can end the game and return to the lobby; unknown token is rejected', () => {
    const { mgr, clients } = setup(3);
    startGame(mgr, clients);
    mgr.handle(clients[0]!, { t: 'backToLobby' });
    assert.equal(clients[1]!.room.status, 'lobby');
    assert.equal(clients[1]!.view, null);
    const x = new FakeClient();
    mgr.handle(x, { t: 'resume', token: 'nope' });
    assert.equal(x.last('error')!.code, 'SESSION_EXPIRED');
  });
});

describe('input validation', () => {
  test('a rejected move is answered with its error code and written to the server log', () => {
    const logs: string[] = [];
    timers = [];
    const mgr = newManager({ log: (m) => logs.push(m) });
    const clients = [new FakeClient(), new FakeClient(), new FakeClient()];
    mgr.handle(clients[0]!, { t: 'create', name: 'Ana' });
    const code = clients[0]!.last('joined')!.code;
    mgr.handle(clients[1]!, { t: 'join', code, name: 'Ben' });
    mgr.handle(clients[2]!, { t: 'join', code, name: 'Cy' });
    startGame(mgr, clients);
    const waiting = clients.find((c) => c.me !== c.view!.currentPlayer)!;
    act(mgr, waiting, { type: 'bid', bid: 0 });
    assert.equal(waiting.last('error')!.code, 'NOT_YOUR_TURN');
    assert.ok(logs.some((l) => l.includes(`rejected bid from ${waiting.room.players.find((p) => p.id === waiting.me)!.name}: NOT_YOUR_TURN`)));
  });

  test('rejects malformed messages', () => {
    for (const bad of ['{', 'null', '{"t":"nope"}', '{"t":"action","actionId":"x","action":{"type":"bid","bid":"1"}}',
      '{"t":"action","actionId":"x","action":{"type":"callCoin","side":"heads"}}', '{"t":"action","actionId":"x","action":{"type":"callCoin"}}',
      '{"t":"settings","settings":{"preset":"x","forbidBidSumEqualsHandSize":false,"trumpRule":"standard"}}']) {
      assert.equal(parseMessage(bad), null, bad);
    }
    assert.deepEqual(parseMessage('{"t":"action","actionId":"x","action":{"type":"bid","bid":1,"sideBet":{"target":"p_1","tricks":0}}}'),
      { t: 'action', actionId: 'x', action: { type: 'bid', bid: 1, sideBet: { target: 'p_1', tricks: 0 } } });
    assert.equal(parseMessage('{"t":"action","actionId":"x","action":{"type":"bid","bid":1,"sideBet":{"target":5}}}'), null);
    assert.deepEqual(parseMessage('{"t":"action","actionId":"x","action":{"type":"callCoin","side":"cap"}}'),
      { t: 'action', actionId: 'x', action: { type: 'callCoin', side: 'cap' } });
    const c = new FakeClient();
    new RoomManager().handle(c, '{garbage');
    assert.equal(c.last('error')!.code, 'BAD_MESSAGE');
  });
  test('names are trimmed, control characters removed, max 20 chars', () => {
    assert.equal(cleanName('  Bob\n\t the   builder  '), 'Bob the builder');
    assert.equal(cleanName('x'.repeat(50)).length, 20);
    assert.equal(cleanName(42), '');
  });
  test('names have nothing invisible in them, so nobody can sit there as a second "Sam" (CHAT-6)', () => {
    for (const twin of ['Sa\u200bm', '\u2060Sam', 'Sam\u3164', 'S\u202eam', 'Sam\u200d', '\ufeffSam\u00ad']) assert.equal(cleanName(twin), 'Sam', JSON.stringify(twin));
    assert.equal(cleanName('\u200b\u2800 \u3164'), '');
    assert.equal(cleanName('Zoe\u0308'), 'Zo\u00eb', 'two ways to write the same letter are one');
    const flags = cleanName('\u{1F1E8}\u{1F1ED}'.repeat(12));
    assert.equal([...flags].length, 20, 'flags are whole');
    assert.ok([...cleanName(`${'x'.repeat(19)}\u{1F1E8}\u{1F1ED}`)].length === 19);
  });
});

describe('bots', () => {
  /** Plays the human seats' turns (bid 0, first legal card) and runs bot/round timers until game over. */
  const playOut = (mgr: RoomManager, humans: FakeClient[], stopWhen: () => boolean = () => false) => {
    const byId = new Map(humans.map((c) => [c.me, c]));
    let guard = 0;
    while (humans[0]!.view!.phase !== 'gameOver' && !stopWhen()) {
      assert.ok(guard++ < 20_000, 'game does not finish');
      const v = humans[0]!.view!;
      const human = v.currentPlayer ? byId.get(v.currentPlayer) : undefined;
      if (human && v.phase !== 'roundOver') {
        const mine = human.view!;
        if (mine.phase === 'chooseTrump') act(mgr, human, { type: 'chooseTrump', suit: 'spades' });
        else if (mine.phase === 'bidding') act(mgr, human, { type: 'bid', bid: 0 });
        else if (mine.phase === 'duel') act(mgr, human, { type: 'callCoin', side: 'cap' });
        else act(mgr, human, { type: 'play', cardId: mine.legalCardIds[0] });
      } else assert.ok(fireTimers() > 0, `nothing scheduled in phase ${v.phase}`);
    }
  };

  test('the host adds and removes bots in the lobby; guests cannot', () => {
    const { mgr, clients } = setup(2);
    mgr.handle(clients[0]!, { t: 'addBot', level: 'hard' });
    mgr.handle(clients[0]!, { t: 'addBot', level: 'easy' });
    mgr.handle(clients[1]!, { t: 'addBot', level: 'medium' });
    assert.equal(clients[1]!.last('error')!.code, 'NOT_HOST');
    mgr.handle(clients[0]!, { t: 'addBot', level: 'genius' });
    assert.equal(clients[0]!.last('error')!.code, 'BAD_MESSAGE');
    const bots = clients[1]!.room.players.filter((p) => p.bot);
    assert.deepEqual(bots.map((b) => b.bot), ['hard', 'easy']);
    assert.ok(bots.every((b) => b.connected && !b.isHost));
    mgr.handle(clients[0]!, { t: 'removeBot', playerId: bots[1]!.id });
    assert.deepEqual(clients[1]!.room.players.map((p) => p.bot), [null, null, 'hard']);
    // A human can't be removed with removeBot.
    mgr.handle(clients[0]!, { t: 'removeBot', playerId: clients[1]!.me });
    assert.equal(clients[1]!.room.players.length, 3);
  });

  test('metrics (X03): a finished game is recorded once, without names, with its pacing', () => {
    const records: GameRecord[] = [];
    const { mgr, clients } = setup(1, { onGameOver: (r) => records.push(r) });
    mgr.handle(clients[0]!, { t: 'addBot', level: 'easy' });
    mgr.handle(clients[0]!, { t: 'addBot', level: 'easy' });
    startGame(mgr, clients);
    clock += 1000;
    playOut(mgr, [clients[0]!]);
    assert.equal(records.length, 1);
    const r = records[0]!;
    assert.equal(r.humans, 1);
    assert.equal(r.bots, 2);
    assert.equal(r.metrics.players, 3);
    assert.equal(r.metrics.bidCount, 3 * 20);
    // One bid and one card per player and round (plus calls of the coin if the game ended in a tie: never more than two for three players).
    const regular = 3 * 20 + 3 * ((20 * 21) / 2);
    assert.ok(r.pacing.moves >= regular && r.pacing.moves <= regular + 2);
    assert.ok(r.pacing.botMoves >= (2 / 3) * regular);
    assert.ok(!JSON.stringify(r).includes('Ana') && !JSON.stringify(r).includes('p_'), 'no names or ids');
  });

  test('pacing: time per move and per round, and a human\'s wait between their own moves', () => {
    const ev = (t: number, seat: number, round: number, by: 'human' | 'bot' = 'human') => ({ t, seat, round, by });
    const p = pacingSummary({
      startedAt: 0, disconnects: 1, restored: false, recorded: false,
      events: [ev(1000, 0, 1), ev(3000, 1, 1, 'bot'), ev(4000, 0, 1), ev(20_000, 0, 2), ev(21_000, 1, 2, 'bot')],
    }, 30_000);
    assert.equal(p.durationMs, 30_000);
    assert.equal(p.avgMoveMs, Math.round((2000 + 1000 + 1000) / 3)); // gaps within a round only
    assert.equal(p.avgRoundMs, Math.round((3000 + 1000) / 2));
    assert.equal(p.avgDowntimeMs, 3000); // seat 0: 1000 → 4000 in round 1
    assert.equal(p.botMoves, 2);
    assert.equal(p.disconnects, 1);
  });

  test('one human plus two bots play a whole game; bots wait a readable moment', () => {
    const { mgr, clients } = setup(1);
    mgr.handle(clients[0]!, { t: 'addBot', level: 'medium' });
    mgr.handle(clients[0]!, { t: 'addBot', level: 'hard' });
    startGame(mgr, clients);
    assert.equal(clients[0]!.room.status, 'inGame');
    playOut(mgr, [clients[0]!]);
    assert.equal(clients[0]!.view!.history.length, 20);
    // bot moves were scheduled with a delay, never instantly
    assert.ok(clients[0]!.inbox.length > 100);
  });

  test('a medium bot stands in for a disconnected player after 15 s, and steps aside when they return', () => {
    const { mgr, clients } = setup(3);
    startGame(mgr, clients);
    const gone = clients[1]!;
    const token = gone.last('joined')!.token;
    mgr.disconnect(gone);
    // play until it is the disconnected player's turn
    playOut(mgr, [clients[0]!, clients[2]!], () => clients[0]!.view!.currentPlayer === gone.me && clients[0]!.view!.phase !== 'roundOver');
    const pending = timers.filter((t) => !t.cancelled);
    assert.equal(pending.length, 1);
    assert.ok(pending[0]!.ms >= 15_000, `stand-in waits ${pending[0]!.ms} ms`);
    clock += 15_000;
    fireTimers();
    assert.notEqual(clients[0]!.view!.currentPlayer, gone.me);
    assert.equal(clients[0]!.room.players.find((p) => p.id === gone.me)!.standIn, true);
    // from now on the stand-in plays at bot speed
    playOut(mgr, [clients[0]!, clients[2]!], () => clients[0]!.view!.currentPlayer === gone.me && clients[0]!.view!.phase !== 'roundOver');
    assert.ok(timers.filter((t) => !t.cancelled)[0]!.ms < 15_000);
    // they come back: the bot steps aside and nothing is scheduled for their turn
    const back = new FakeClient();
    mgr.handle(back, { t: 'resume', token });
    assert.equal(back.room.players.find((p) => p.id === gone.me)!.standIn, false);
    assert.equal(timers.filter((t) => !t.cancelled).length, 0);
  });

  test('when everyone has disconnected, bots and stand-ins pause', () => {
    const { mgr, clients } = setup(1);
    mgr.handle(clients[0]!, { t: 'addBot', level: 'easy' });
    mgr.handle(clients[0]!, { t: 'addBot', level: 'easy' });
    startGame(mgr, clients);
    mgr.disconnect(clients[0]!);
    assert.equal(timers.filter((t) => !t.cancelled).length, 0);
  });
});

describe('durable rooms (H01)', () => {
  /** Save every room, "restart" (a new manager, new connections) and load them again. */
  const restart = (mgr: RoomManager) => {
    timers = [];
    const next = newManager();
    next.restore(JSON.parse(JSON.stringify(mgr.snapshot())));
    return next;
  };
  const resume = (mgr: RoomManager, old: FakeClient) => {
    const c = new FakeClient();
    mgr.handle(c, { t: 'resume', token: old.last('joined')!.token });
    return c;
  };

  test('a game in progress survives a restart: players resume with their token and play on', () => {
    const { mgr, clients, code } = setup(3);
    startGame(mgr, clients);
    const first = clients.find((c) => c.me === clients[0]!.view!.currentPlayer)!;
    act(mgr, first, { type: 'bid', bid: 0 });
    const before = clients.map((c) => c.view!);

    const next = restart(mgr);
    assert.equal(next.roomCount, 1);
    const back = clients.map((c) => resume(next, c));
    back.forEach((c, i) => {
      assert.equal(c.last('joined')!.code, code);
      assert.deepEqual(c.view, before[i]);
    });
    assert.equal(back[0]!.room.players.every((p) => p.connected), true);
    const turn = back.find((c) => c.me === back[0]!.view!.currentPlayer)!;
    act(next, turn, { type: 'bid', bid: 1 });
    assert.equal(back[0]!.view!.players.filter((p) => p.bid !== null).length, 2);
  });

  test('statistics (D-110): one id per game, the same after a reload and a restart; rounds a bot played are marked', () => {
    const { mgr, clients } = setup(3);
    startGame(mgr, clients);
    const id = clients[0]!.last('game')!.gameId;
    assert.match(id!, /^[\w-]{12}$/);
    for (const c of clients) assert.deepEqual([c.last('game')!.gameId, c.last('game')!.botRounds], [id, []]);
    // A bot plays round 1 for the third player.
    mgr.disconnect(clients[2]!);
    const here = new Map(clients.slice(0, 2).map((c) => [c.me, c]));
    for (let i = 0; i < 20 && clients[0]!.view!.phase !== 'roundOver'; i++) {
      const c = here.get(clients[0]!.view!.currentPlayer!);
      if (!c) fireTimers();
      else if (c.view!.phase === 'bidding') act(mgr, c, { type: 'bid', bid: 0 });
      else act(mgr, c, { type: 'play', cardId: c.view!.legalCardIds[0] });
    }
    assert.equal(clients[0]!.view!.phase, 'roundOver');
    const next = restart(mgr);
    const back = clients.map((c) => resume(next, c));
    assert.deepEqual(back.map((c) => c.last('game')!.gameId), [id, id, id]);
    assert.deepEqual(back.map((c) => c.last('game')!.botRounds), [[], [], [1]]);
    // The next game in the same room is another one.
    next.handle(back[0]!, { t: 'backToLobby' });
    assert.equal(back[0]!.last('game')!.gameId, undefined);
    startGame(next, back);
    assert.match(back[2]!.last('game')!.gameId!, /^[\w-]{12}$/);
    assert.notEqual(back[2]!.last('game')!.gameId, id);
    assert.deepEqual(back[2]!.last('game')!.botRounds, []);
    // A game saved by an older server has no id, and goes on without one.
    const old = JSON.parse(JSON.stringify(next.snapshot()));
    delete old[0].gameId;
    for (const s of old[0].seats) delete s.botRounds;
    const later = newManager();
    later.restore(old);
    const again = resume(later, back[1]!);
    assert.equal(again.view!.round, 1);
    assert.equal(again.last('game')!.gameId, undefined);
  });

  test('a restart during the round break deals the next round after a new break', () => {
    const { mgr, clients } = setup(3);
    startGame(mgr, clients);
    const byId = new Map(clients.map((c) => [c.me, c]));
    while (clients[0]!.view!.phase !== 'roundOver') {
      const c = byId.get(clients[0]!.view!.currentPlayer!)!;
      if (c.view!.phase === 'bidding') act(mgr, c, { type: 'bid', bid: 0 });
      else if (c.view!.phase === 'chooseTrump') act(mgr, c, { type: 'chooseTrump', suit: 'clubs' });
      else act(mgr, c, { type: 'play', cardId: c.view!.legalCardIds[0] });
    }
    const next = restart(mgr);
    assert.equal(timers.length, 1, 'the round break is running again');
    const back = resume(next, clients[1]!);
    assert.ok(back.last('game')!.nextRoundInMs! > 0);
    fireTimers();
    assert.equal(back.view!.round, 2);
  });

  test('lobby seats that do not come back are dropped after the grace period; the room closes when empty', () => {
    const { mgr, clients } = setup(2);
    const next = restart(mgr);
    const ana = resume(next, clients[0]!);
    assert.equal(ana.room.players.length, 2);
    clock += LOBBY_GRACE_MS + 1;
    next.sweep();
    assert.deepEqual(ana.room.players.map((p) => p.name), ['Ana']);
    next.handle(ana, { t: 'leave' });
    assert.equal(next.roomCount, 0);
  });

  test('changes are reported for saving', () => {
    let changes = 0;
    timers = [];
    const mgr = newManager({ onChange: () => changes++ });
    mgr.handle(new FakeClient(), { t: 'create', name: 'Ana' });
    assert.ok(changes > 0);
  });

  test('the file store writes and reads rooms, and sets a broken file aside', () => {
    const dir = mkdtempSync(join(tmpdir(), 'jg-rooms-'));
    const path = join(dir, 'sub', 'rooms.json');
    const { mgr } = setup(3);
    const store = new FileStore(path);
    assert.deepEqual(store.load(), []);
    store.snapshot = () => mgr.snapshot();
    store.flush();
    assert.deepEqual(new FileStore(path).load(), JSON.parse(JSON.stringify(mgr.snapshot())));

    writeFileSync(path, '{ not json');
    const logs: string[] = [];
    assert.deepEqual(new FileStore(path, { log: (m) => logs.push(m) }).load(), []);
    assert.equal(logs.length, 1);
    assert.ok(readdirSync(join(dir, 'sub')).some((f) => f.startsWith('rooms.json.bad-')));
  });

  describe('a damaged room (FIX-13)', () => {
    type Saved = ReturnType<RoomManager['snapshot']>[number];
    /** A saved room with two people and a bot, in the lobby or in a game that has come to this phase. */
    const saved = (phase: 'lobby' | 'bidding' | 'roundOver'): Saved => {
      const { mgr, clients } = setup(2);
      mgr.handle(clients[0]!, { t: 'addBot', level: 'easy' });
      if (phase !== 'lobby') startGame(mgr, clients);
      const byId = new Map(clients.map((c) => [c.me, c]));
      while (phase !== 'lobby' && clients[0]!.view!.phase !== phase) {
        const c = byId.get(clients[0]!.view!.currentPlayer!);
        if (!c) fireTimers();
        else if (c.view!.phase === 'bidding') act(mgr, c, { type: 'bid', bid: 0 });
        else if (c.view!.phase === 'chooseTrump') act(mgr, c, { type: 'chooseTrump', suit: 'clubs' });
        else act(mgr, c, { type: 'play', cardId: c.view!.legalCardIds[0] });
      }
      return JSON.parse(JSON.stringify(mgr.snapshot()))[0];
    };
    /** Any legal move for the player whose turn it is. */
    const moveFor = (c: FakeClient): object => {
      const v = c.last('game')!.view as PlayerView | ExtremeView;
      switch (v.phase) {
        case 'bidding': return { type: 'bid', bid: 0 };
        case 'chooseTrump': return { type: 'chooseTrump', suit: 'clubs' };
        case 'adjustBids': return { type: 'skipAdjust' };
        case 'duel': return { type: 'callCoin', side: 'cap' };
        case 'predict': return { type: 'predict', seals: {} };
        case 'returnSeal': return { type: 'returnSeal', seal: (v as ExtremeView).returnOptions[0] };
        default: return { type: 'play', cardId: v.legalCardIds[0] };
      }
    };
    // Not only what fails at once: some damage shows only when somebody comes back, a bot moves or the next round is
    // dealt, and those run in timers, where a fault ends the whole server.
    const damages: [string, 'lobby' | 'bidding' | 'roundOver', (room: any) => unknown][] = [
      ['no seats', 'lobby', (r) => delete r.seats],
      ['an empty seat', 'lobby', (r) => (r.seats[1] = null)],
      ['a player without a name', 'lobby', (r) => delete r.seats[1].name],
      ['no cards', 'bidding', (r) => delete r.game.hands],
      ['no trump', 'bidding', (r) => delete r.game.trump],
      ['no rules', 'roundOver', (r) => delete r.game.config],
      ['no dealer', 'roundOver', (r) => delete r.game.dealerIndex],
      ['too few cards for the next round', 'roundOver', (r) => Object.assign(r.game.config.deck, { maxRank: 1, wizards: 0, jesters: 0 })],
    ];
    for (const [what, phase, damage] of damages) {
      test(`${what}: put aside with a line in the log, and the others come back`, () => {
        const [before, bad, after] = [saved('bidding'), saved(phase), saved('lobby')];
        damage(bad);
        timers = [];
        const logs: string[] = [];
        const mgr = newManager({ log: (m) => logs.push(m) });
        assert.deepEqual(mgr.restore([before, bad, after]), [bad]);
        assert.equal(mgr.roomCount, 2);
        assert.equal(logs.filter((l) => l.includes(bad.code) && /damaged/.test(l)).length, 1);
        assert.ok(logs.includes('restored 2 room(s)'));
        for (const room of [before, after]) {
          const c = new FakeClient();
          mgr.handle(c, { t: 'resume', token: room.seats[0]!.token });
          assert.equal(c.room.code, room.code);
        }
        fireTimers();
      });
    }

    test('a healthy room is never taken for a damaged one, at any moment of a whole game', () => {
      const phases = new Set<string>();
      const all = { teams: true, sideBets: true, doubleEdge: true, chaos: true, wild: true, trumpRule: 'standard' as const };
      for (const settings of [{}, all, { ...all, teams: false, halfBlind: true }, { ...all, stacked: true, decks: 3 }, { game: 'extreme' as const }]) {
        const { mgr, clients } = setup(1);
        const ana = clients[0]!;
        for (let i = 0; i < 3; i++) mgr.handle(ana, { t: 'addBot', level: 'easy' });
        mgr.handle(ana, { t: 'settings', settings: { ...ana.room.settings, short: true, ...settings } });
        startGame(mgr, clients);
        const phase = () => mgr.snapshot()[0]!.game!.phase;
        for (let i = 0; phase() !== 'gameOver'; i++) {
          assert.ok(i < 5000, 'game does not finish');
          phases.add(phase());
          assert.deepEqual(newManager().restore(JSON.parse(JSON.stringify(mgr.snapshot()))), [], phase());
          const v = ana.last('game')!.view as PlayerView | ExtremeView;
          if (v.currentPlayer !== ana.me || v.phase === 'roundOver') assert.ok(fireTimers() > 0, `nothing scheduled in ${v.phase}`);
          else act(mgr, ana, moveFor(ana));
        }
        assert.deepEqual(newManager().restore(JSON.parse(JSON.stringify(mgr.snapshot()))), []);
      }
      // Others (choosing trump, the coin, giving a seal back) depend on the cards.
      for (const p of ['bidding', 'playing', 'adjustBids', 'predict', 'roundOver']) assert.ok(phases.has(p), `${p} was tried`);
    });

    test('a tie that was being settled with the dice of before (D-161) goes on with the coin, and one that was settled stays so', () => {
      for (const over of [false, true]) {
        const room = saved('roundOver');
        const [a, b] = room.game!.players.map((p) => p.id) as [string, string];
        const was = { players: [a, b], order: [b, a], guesses: over ? {} : { [b]: 7 }, rolls: [{ guesses: { [a]: 3, [b]: 4 }, result: over ? 4 : 9, winner: over ? b : null }], winner: over ? b : null };
        Object.assign(room.game!, { phase: over ? 'gameOver' : 'duel', turnIndex: 0, duel: was });
        const mgr = newManager();
        assert.deepEqual(mgr.restore([room]), []);
        const c = new FakeClient();
        mgr.handle(c, { t: 'resume', token: room.seats[0]!.token });
        const v = c.last('game')!.view as PlayerView;
        if (over) { assert.equal(v.winner, b); continue; }
        assert.deepEqual([v.phase, v.currentPlayer, v.duel!.callers, v.duel!.others, v.duel!.tosses], ['duel', a, [a], [b], []]);
        act(mgr, c, { type: 'callCoin', side: 'crown' });
        assert.equal(c.view!.phase, 'gameOver');
      }
    });

    test('a game with stacked decks from before D-192, when the Sorcerers and Jesters were doubled too, is dealt in full up to its last round', () => {
      for (const [n, cardsPerColour, decks, rounds] of [[6, null, 2, 10], [7, 5, 3, 6]] as const) {
        const { mgr, clients } = setup(1);
        const ana = clients[0]!;
        for (let i = 1; i < n; i++) mgr.handle(ana, { t: 'addBot', level: 'easy' });
        mgr.handle(ana, { t: 'settings', settings: { ...ana.room.settings, stacked: true, decks, cardsPerColour } });
        startGame(mgr, clients);
        const room = JSON.parse(JSON.stringify(mgr.snapshot()))[0] as RoomSnapshot;
        const { config } = room.game as GameState;
        const { maxRank } = config.deck;
        const each = cardsPerColour ? 5 : 4; // as many Sorcerers, and as many Jesters, in one deck
        Object.assign(config, { deck: { maxRank, wizards: each, jesters: each, decks }, deckSize: (4 * maxRank + 2 * each) * decks, rounds });
        timers = [];
        const next = newManager();
        assert.deepEqual(next.restore([room]), []);
        const back = new FakeClient();
        next.handle(back, { t: 'resume', token: ana.last('joined')!.token });
        while (back.view!.phase !== 'gameOver') {
          const { hands, stock, round, config } = next.snapshot()[0]!.game as GameState;
          if (back.view!.phase === 'bidding') assert.ok(Object.values(hands).every((h) => h.length === 2 * round && h.every(Boolean)), `round ${round}: everybody gets their cards`);
          assert.equal(config.deckSize, (4 * maxRank + 2 * each) * decks);
          assert.ok(round > 1 || stock.length > 0);
          if (back.view!.currentPlayer !== back.me) assert.ok(fireTimers() > 0, `nothing scheduled in ${back.view!.phase}, round ${round}`);
          else act(next, back, moveFor(back));
        }
        assert.equal(back.view!.history.length, rounds);
      }
    });

    test('something that is no room at all does not stop the others either', () => {
      const good = saved('roundOver');
      const mgr = newManager();
      assert.deepEqual(mgr.restore([null, good, 7] as never), [null, 7]);
      assert.equal(mgr.roomCount, 1);
    });
  });
});

describe('Sealed Fate rooms (EX1)', () => {
  /** Plays the humans' turns (no seals, first legal card, first seal option) and the bots' timers. */
  const playExtreme = (mgr: RoomManager, humans: FakeClient[], until: () => boolean) => {
    const byId = new Map(humans.map((c) => [c.me, c]));
    for (let guard = 0; !until(); guard++) {
      assert.ok(guard < 20_000, 'game does not finish');
      const v = humans[0]!.xview!;
      const human = v.currentPlayer ? byId.get(v.currentPlayer) : undefined;
      if (human && v.phase !== 'roundOver') {
        const mine = human.xview!;
        if (mine.phase === 'predict') act(mgr, human, { type: 'predict', seals: {} });
        else if (mine.phase === 'returnSeal') act(mgr, human, { type: 'returnSeal', seal: mine.returnOptions[0] });
        else act(mgr, human, { type: 'play', cardId: mine.legalCardIds[0] });
      } else assert.ok(fireTimers() > 0, `nothing scheduled in phase ${v.phase}`);
    }
  };

  test('two humans and a bot play a whole game; each sees only their own hand', () => {
    const { mgr, clients } = setup(2);
    mgr.handle(clients[0]!, { t: 'settings', settings: { ...clients[0]!.room.settings, game: 'extreme' } });
    assert.equal(clients[1]!.room.settings.game, 'extreme');
    mgr.handle(clients[0]!, { t: 'addBot', level: 'medium' });
    startGame(mgr, clients);
    const [a, b] = [clients[0]!.xview!, clients[1]!.xview!];
    assert.equal(a.kind, 'extreme');
    assert.equal(a.hand.length, 15);
    assert.ok(a.hand.every((c) => !b.hand.some((d) => d.id === c.id)));
    playExtreme(mgr, clients, () => clients[0]!.xview!.phase === 'gameOver');
    const end = clients[1]!.xview!;
    assert.equal(end.history.length, 6, '3 players play 6 rounds');
    assert.ok(end.winners.length >= 1);
  });

  test('needs 3 to 5 players', () => {
    const { mgr, clients } = setup(6);
    mgr.handle(clients[0]!, { t: 'settings', settings: { ...clients[0]!.room.settings, game: 'extreme' } });
    startGame(mgr, clients);
    assert.match(clients[0]!.last('error')!.message, /3 to 5 players/);
    assert.equal(clients[0]!.room.status, 'lobby');
  });

  test('survives a server restart in the middle of a round', () => {
    const { mgr, clients } = setup(3);
    mgr.handle(clients[0]!, { t: 'settings', settings: { ...clients[0]!.room.settings, game: 'extreme', magicianStart5: true } });
    startGame(mgr, clients);
    playExtreme(mgr, clients, () => clients[0]!.xview!.phase === 'playing' && clients[0]!.xview!.currentTrick.length === 1);
    const hand = clients[2]!.xview!.hand.map((c) => c.id);
    timers = [];
    const next = newManager();
    next.restore(JSON.parse(JSON.stringify(mgr.snapshot())));
    const back = clients.map((c) => {
      const n = new FakeClient();
      next.handle(n, { t: 'resume', token: c.last('joined')!.token });
      return n;
    });
    assert.equal(back[2]!.xview!.kind, 'extreme');
    assert.deepEqual(back[2]!.xview!.hand.map((c) => c.id), hand);
    assert.equal(back[0]!.xview!.config.magicianStart, 5);
    assert.equal(back[0]!.xview!.currentTrick.length, 1);
  });
});

describe('error reporting (O02)', () => {
  test('a client error lands in the server log with the room and player, at most 5 per connection', () => {
    const logs: string[] = [];
    const { mgr, clients, code } = setup(1, { log: (m) => logs.push(m) });
    for (let i = 0; i < 8; i++) mgr.handle(clients[0]!, { t: 'report', message: `boom ${i}\nnext line` });
    const reports = logs.filter((l) => l.startsWith('[client error]'));
    assert.equal(reports.length, 5);
    assert.equal(reports[0], `[client error] [${code}] Ana: boom 0 next line`);
  });

  test('every control character becomes a space, so a client cannot forge log lines; other characters stay', () => {
    const logs: string[] = [];
    const { mgr, clients, code } = setup(1, { log: (m) => logs.push(m) });
    mgr.handle(clients[0]!, { t: 'report', message: 'a\x00b\x1b[2Jc\r\nd\x1fe-f @^_ ü' });
    const reports = logs.filter((l) => l.startsWith('[client error]'));
    assert.deepEqual(reports, [`[client error] [${code}] Ana: a b [2Jc  d e-f @^_ ü`]);
  });
});

describe('keep-alive (B1)', () => {
  test('a pong is accepted silently: no reply, no error, no log line, and the game is unaffected', () => {
    const logs: string[] = [];
    const { mgr, clients } = setup(3, { log: (m) => logs.push(m) });
    startGame(mgr, clients);
    const before = clients.map((c) => c.inbox.length);
    const logsBefore = logs.length;
    for (let i = 0; i < 50; i++) mgr.handle(clients[0]!, JSON.stringify({ t: 'pong' }));
    mgr.handle(new FakeClient(), { t: 'pong' }); // not in a room yet: still fine
    assert.deepEqual(clients.map((c) => c.inbox.length), before);
    assert.equal(logs.length, logsBefore);
    assert.deepEqual(parseMessage('{"t":"pong"}'), { t: 'pong' });
    // The player can still act normally afterwards.
    const view = clients.find((c) => c.view!.currentPlayer === c.me)!;
    mgr.handle(view, { t: 'action', actionId: 'a1', action: { type: 'bid', bid: 0 } });
    assert.equal(view.last('error'), undefined);
  });
});

describe('chat and emotes (C01)', () => {
  const heard = (c: FakeClient) => c.inbox.filter((m) => m.t === 'chat').map((m) => (m as Extract<ServerMessage, { t: 'chat' }>).entry);

  test('messages and emotes reach everyone in the room, in the lobby and in a game, and nobody else', () => {
    const { mgr, clients } = setup(3);
    const stranger = new FakeClient();
    mgr.handle(stranger, { t: 'create', name: 'Zed' });
    mgr.handle(clients[1]!, { t: 'chat', text: '  hello\n  there ' });
    startGame(mgr, clients);
    mgr.handle(clients[2]!, { t: 'emote', emote: 'laugh' });
    for (const c of clients) {
      assert.deepEqual(heard(c), [
        { id: 1, playerId: clients[1]!.me, name: 'P2', text: 'hello there' },
        { id: 2, playerId: clients[2]!.me, name: 'P3', emote: 'laugh' },
      ]);
    }
    assert.equal(heard(stranger).length, 0);
  });

  test('you must be in a room; empty messages are dropped; unknown emotes and huge texts are malformed', () => {
    const { mgr, clients } = setup(1);
    const outside = new FakeClient();
    mgr.handle(outside, { t: 'chat', text: 'hi' });
    assert.equal(outside.last('error')!.code, 'NOT_IN_ROOM');
    mgr.handle(clients[0]!, { t: 'chat', text: ' \n ' });
    assert.equal(heard(clients[0]!).length, 0);
    assert.equal(parseMessage({ t: 'emote', emote: '<img>' }), null);
    assert.equal(parseMessage({ t: 'chat', text: 5 }), null);
    assert.equal(parseMessage({ t: 'chat', text: 'x'.repeat(5000) }), null);
  });

  test('messages are cleaned: one line, no direction marks, at most 200 characters, emoji kept whole', () => {
    assert.equal(cleanChat('a\u0000b\u202Ec\u2066d'), 'a bcd');
    assert.equal(cleanChat('x'.repeat(300)).length, MAX_CHAT_LENGTH);
    const emoji = cleanChat('\u{1F600}'.repeat(300));
    assert.equal([...emoji].length, MAX_CHAT_LENGTH);
    assert.equal(emoji, '\u{1F600}'.repeat(MAX_CHAT_LENGTH));
  });

  test('a message nobody could see is dropped, and a flag at the end is whole or left out (CHAT-6)', () => {
    for (const nothing of ['\u200b', '\u200d\ufe0f', '\u2800', '\u3164 \u00ad', '\u0301']) assert.equal(cleanChat(nothing), '', JSON.stringify(nothing));
    assert.equal(cleanChat('\u{1F468}\u200d\u{1F469}\u200d\u{1F467}'), '\u{1F468}\u200d\u{1F469}\u200d\u{1F467}', 'a family stays one');
    assert.equal(cleanChat(`${'x'.repeat(MAX_CHAT_LENGTH - 1)}\u{1F1E8}\u{1F1ED}`), 'x'.repeat(MAX_CHAT_LENGTH - 1));
  });

  test('leaving and joining again is no way round the speed limit, and a room takes only so many newcomers a minute (CHAT-6)', () => {
    clock = 1_000_000;
    const { mgr, clients, code } = setup(2);
    const pest = new FakeClient();
    for (let i = 0; i < 20; i++) {
      mgr.handle(pest, { t: 'join', code, name: 'Pest' });
      for (let k = 0; k < CHAT_BURST; k++) mgr.handle(pest, { t: 'chat', text: `${i} ${k}` });
      mgr.handle(pest, { t: 'leave' });
    }
    assert.equal(heard(clients[0]!).length, CHAT_BURST);
    // With a new connection each time, the room closes its door for a while; whoever sits in it can still come back.
    let inside = 0;
    for (let i = 0; i < 100; i++) {
      const c = new FakeClient();
      mgr.handle(c, { t: 'join', code, name: `N${i}` });
      if (c.last('joined')) inside++;
      mgr.handle(c, { t: 'leave' });
    }
    assert.ok(inside < MAX_JOINS, `${inside} got in`);
    const late = new FakeClient();
    mgr.handle(late, { t: 'join', code, name: 'Late' });
    assert.equal(late.last('error')!.code, 'ROOM_BUSY');
    const again = new FakeClient();
    mgr.handle(again, { t: 'resume', token: clients[1]!.last('joined')!.token });
    assert.ok(again.last('joined'));
    clock += JOIN_WINDOW_MS;
    mgr.handle(late, { t: 'join', code, name: 'Late' });
    assert.ok(late.last('joined'));
  });

  test('a clock that is set back silences nobody, and a damaged history in the saved room is left out (CHAT-6)', () => {
    clock = 1_000_000;
    const { mgr, clients } = setup(2);
    for (let i = 0; i < CHAT_BURST; i++) mgr.handle(clients[0]!, { t: 'chat', text: `a${i}` });
    clock -= 3_600_000;
    mgr.handle(clients[0]!, { t: 'chat', text: 'still here' });
    assert.equal(heard(clients[1]!).at(-1)!.text, 'still here');
    const [saved] = JSON.parse(JSON.stringify(mgr.snapshot())) as RoomSnapshot[];
    for (const chat of ['oops', { a: 1 }, null, [null, 7, { id: 1 }, { id: 3, playerId: 'p', name: 'P', text: 'whole' }]]) {
      const next = new RoomManager({ now: () => clock });
      next.restore([{ ...saved!, chat } as unknown as RoomSnapshot]);
      const back = new FakeClient();
      next.handle(back, { t: 'resume', token: clients[1]!.last('joined')!.token });
      assert.deepEqual(back.last('chatLog')!.entries.map((e) => e.text), Array.isArray(chat) ? ['whole'] : []);
      next.handle(back, { t: 'chat', text: 'goes on' });
      assert.equal(back.last('chat')!.entry.id, Array.isArray(chat) ? 4 : 1);
    }
  });

  test('a flood is stopped for the sender only, and lifts after a moment', () => {
    clock = 1_000_000;
    const { mgr, clients } = setup(2);
    for (let i = 0; i < CHAT_BURST + 3; i++) mgr.handle(clients[0]!, { t: 'emote', emote: 'wow' });
    assert.equal(heard(clients[1]!).length, CHAT_BURST);
    assert.equal(clients[0]!.last('error')!.code, 'CHAT_TOO_FAST');
    mgr.handle(clients[1]!, { t: 'chat', text: 'calm down' });
    assert.equal(heard(clients[0]!).length, CHAT_BURST + 1);
    clock += CHAT_WINDOW_MS;
    mgr.handle(clients[0]!, { t: 'chat', text: 'sorry' });
    assert.equal(heard(clients[1]!).at(-1)!.text, 'sorry');
  });

  test('the latest messages come back after a refresh and a server restart, and are never logged', () => {
    const logs: string[] = [];
    const { mgr, clients } = setup(2, { log: (m) => logs.push(m) });
    for (let i = 1; i <= CHAT_HISTORY + 5; i++) {
      clock += CHAT_WINDOW_MS;
      mgr.handle(clients[0]!, { t: 'chat', text: `secret ${i}` });
    }
    const token = clients[1]!.last('joined')!.token;
    mgr.disconnect(clients[1]!);
    const back = new FakeClient();
    mgr.handle(back, { t: 'resume', token });
    const log = back.last('chatLog')!.entries;
    assert.equal(log.length, CHAT_HISTORY);
    assert.equal(log.at(-1)!.text, `secret ${CHAT_HISTORY + 5}`);

    const next = newManager();
    next.restore(JSON.parse(JSON.stringify(mgr.snapshot())));
    const again = new FakeClient();
    next.handle(again, { t: 'resume', token });
    assert.deepEqual(again.last('chatLog')!.entries, log);
    next.handle(again, { t: 'emote', emote: 'cheers' });
    assert.equal(heard(again)[0]!.id, log.at(-1)!.id + 1);
    assert.ok(!logs.some((l) => l.includes('secret')));

    // Rooms saved before there was a chat.
    const old = newManager();
    old.restore(mgr.snapshot().map(({ chat: _, ...r }) => r));
    const third = new FakeClient();
    old.handle(third, { t: 'resume', token });
    assert.deepEqual(third.last('chatLog')!.entries, []);
  });
});
