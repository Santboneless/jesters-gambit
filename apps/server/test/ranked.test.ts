// Ranked play (R01): the ratings, who is matched with whom, and a ranked match from the queue to the new ratings.
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { withDuel } from '@wizard/game-engine';
import type { GameState, PlayerView } from '@wizard/game-engine';
import { MAX_RANKED_HISTORY, RANKED_BOTS_AFTER_MS, RANKED_ROUNDS, RANKED_TURN_MS, RANKED_WARN_MS, START_RATING, STAND_IN_AFTER_MS } from '@wizard/shared-types';
import type { ServerMessage } from '@wizard/shared-types';
import { ANYONE_AFTER_MS, BOTS, FOURTH_AFTER_MS, MIN_RATING, RatingBook, botFor, expected, levelNow, pickTable, pickWithBots, places, rankId, rate } from '../src/ratings.ts';
import { EMPTY_ROOM_TTL_MS, PLACE_KEPT_MS, RoomManager, parseMessage } from '../src/rooms.ts';
import type { Client } from '../src/rooms.ts';
import { loadRatings, saveRatings } from '../src/store.ts';

class FakeClient implements Client {
  inbox: ServerMessage[] = [];
  readonly key: string;
  constructor(name: string) {
    this.key = `${name}-`.padEnd(40, 'x');
  }
  send(msg: ServerMessage) {
    this.inbox.push(JSON.parse(JSON.stringify(msg)));
  }
  last<T extends ServerMessage['t']>(t: T): Extract<ServerMessage, { t: T }> | undefined {
    return this.inbox.findLast((m) => m.t === t) as never;
  }
  get room() { return this.last('room')!.room; }
  get view() { return this.last('game')!.view as PlayerView; }
  get me() { return this.last('joined')!.playerId; }
}

let clock = 0;
let timers: { fn: () => void; at: number; off: boolean }[] = [];
beforeEach(() => {
  clock = 1_000_000;
  timers = [];
});
/** Lets time pass; timers go off when they are due. */
const pass = (ms: number) => {
  const end = clock + ms;
  for (;;) {
    timers = timers.filter((t) => !t.off);
    const next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
    if (!next) break;
    timers.splice(timers.indexOf(next), 1);
    clock = Math.max(clock, next.at);
    next.fn();
  }
  clock = end;
};
const manager = (ratings = new RatingBook(), log: string[] = []) =>
  new RoomManager({
    ratings,
    now: () => clock,
    log: (m) => log.push(m),
    schedule: (fn, ms) => {
      const t = { fn, at: clock + ms, off: false };
      timers.push(t);
      return () => (t.off = true);
    },
  });
const queue = (mgr: RoomManager, c: FakeClient, name = 'Sam') => mgr.handle(c, { t: 'queue', key: c.key, name });
/** `n` strangers find each other. */
const match = (mgr: RoomManager, n: 3 | 4 = 4) => {
  const cs = Array.from({ length: n }, (_, i) => new FakeClient(`p${i}`));
  cs.forEach((c, i) => queue(mgr, c, `P${i}`));
  if (n === 3) pass(FOURTH_AFTER_MS);
  return cs;
};
let aid = 0;
/** One move of whoever's turn it is, if they are among `cs`. */
const move = (mgr: RoomManager, cs: FakeClient[]): boolean => {
  const c = cs.find((x) => x.view.currentPlayer === x.me);
  if (!c) return false;
  const v = c.view;
  const action = v.phase === 'chooseTrump' ? { type: 'chooseTrump', suit: 'hearts' }
    : v.phase === 'bidding' ? { type: 'bid', bid: 0 }
    : v.phase === 'duel' ? { type: 'callCoin', side: 'crown' }
    : { type: 'play', cardId: v.legalCardIds[0]! };
  mgr.handle(c, { t: 'action', actionId: `r${++aid}`, action });
  return true;
};
const playOut = (mgr: RoomManager, cs: FakeClient[]) => {
  for (let i = 0; i < 5000 && cs[0]!.view.phase !== 'gameOver'; i++) if (!move(mgr, cs)) pass(1000);
  assert.equal(cs[0]!.view.phase, 'gameOver');
};

describe('Elo ratings', () => {
  test('two equals: the winner gains what the loser loses; a favourite gains less than an outsider', () => {
    const p = (rating: number, place: number, games = 20) => ({ rating, place, games });
    assert.deepEqual(rate([p(1200, 1), p(1200, 2)]), [1212, 1188]);
    assert.ok(Math.abs(expected(1400, 1200) - 0.76) < 0.01);
    const [favourite] = rate([p(1400, 1), p(1200, 2), p(1200, 3)]);
    const [outsider] = rate([p(1200, 1), p(1400, 2), p(1400, 3)]);
    assert.ok(favourite! - 1400 < outsider! - 1200 && favourite! > 1400);
  });
  test('a table of equals: spread evenly by place, a shared place counts as a draw, points are kept', () => {
    const table = (ps: number[]) => rate(ps.map((place) => ({ rating: 1200, games: 20, place })));
    assert.deepEqual(table([1, 2, 3, 4]), [1212, 1204, 1196, 1188]);
    assert.deepEqual(table([1, 1, 1]), [1200, 1200, 1200]);
    assert.deepEqual(table([1, 2, 2, 4]), [1212, 1200, 1200, 1188]);
  });
  test('newcomers move faster, and nobody falls below the floor', () => {
    assert.deepEqual(rate([{ rating: 1200, games: 0, place: 1 }, { rating: 1200, games: 10, place: 2 }]), [1220, 1188]);
    assert.equal(rate([{ rating: MIN_RATING, games: 0, place: 2 }, { rating: MIN_RATING, games: 0, place: 1 }])[0], MIN_RATING);
  });
  test('places: by score, the coin breaks the tie for first, and whoever left is behind everybody', () => {
    const at = (rows: [string, number, boolean?][], first: string | null) => Object.fromEntries(places(rows.map(([id, score, absent = false]) => ({ id, score, absent })), first));
    assert.deepEqual(at([['a', 50], ['b', 90], ['c', 50], ['d', -10]], 'b'), { a: 2, b: 1, c: 2, d: 4 });
    assert.deepEqual(at([['a', 90], ['b', 90], ['c', 10]], 'b'), { a: 2, b: 1, c: 3 });
    assert.deepEqual(at([['a', 200, true], ['b', 90], ['c', -30], ['d', 5, true]], 'a'), { a: 3, b: 1, c: 2, d: 3 });
  });
  test('the book: a match counts once, the history has an end, and the ladder marks only your row', () => {
    let saved = 0;
    const book = new RatingBook({ save: () => saved++ });
    const table = [{ id: 'a', name: 'Ana', place: 1 }, { id: 'b', name: 'Ben', place: 2 }, { id: 'c', name: 'Cleo', place: 3 }];
    const first = book.record('m1', 5, table);
    assert.deepEqual(book.record('m1', 9, table), first);
    assert.equal(saved, 1);
    assert.deepEqual(book.profile('a'), { rating: 1220, best: 1220, games: 1, wins: 1, place: 1, history: [{ at: 5, place: 1, of: 3, rating: 1220, change: 20 }] });
    assert.deepEqual(book.profile('nobody'), { rating: START_RATING, best: START_RATING, games: 0, wins: 0, place: null, history: [] });
    const { rows, players } = book.top(2, 'b');
    assert.equal(players, 3);
    assert.deepEqual(rows.map((r) => [r.place, r.name, r.me]), [[1, 'Ana', false], [2, 'Ben', true]]);
    assert.ok(!JSON.stringify([rows, book.profile('a')]).includes('"id"'));
    for (let i = 0; i < MAX_RANKED_HISTORY + 5; i++) book.record(`x${i}`, i, table);
    assert.equal(book.profile('a').history.length, MAX_RANKED_HISTORY);
    assert.equal(book.profile('a').games, MAX_RANKED_HISTORY + 6);
  });
  test('ratings are read back from their file; a broken file is set aside', () => {
    const dir = mkdtempSync(join(tmpdir(), 'jg-ratings-'));
    const file = join(dir, 'ratings.json');
    assert.deepEqual(loadRatings(file), []);
    const book = new RatingBook({ save: () => saveRatings(file, book.all()) });
    book.record('m', 1, [{ id: rankId('k'.repeat(40)), name: 'Ana', place: 1 }, { id: 'b', name: 'Ben', place: 2 }]);
    assert.ok(!readFileSync(file, 'utf8').includes('kkkk')); // never the key itself
    assert.deepEqual(loadRatings(file), book.all());
    writeFileSync(file, '{oops');
    assert.deepEqual(loadRatings(file), []);
    assert.ok(readdirSync(dir).some((f) => f.startsWith('ratings.json.bad-')));
  });
  test('one damaged entry in the ratings file costs nobody else their rating, and the file is kept as it was', () => {
    const entry = (id: string) => ({ id, name: id, rating: 1300, best: 1310, games: 1, wins: 1, history: [{ match: 'm', at: 1, place: 1, of: 3, rating: 1300, change: 20 }] });
    const damaged: unknown[] = [null, 7, {}, { ...entry('x'), rating: undefined }, { ...entry('x'), rating: 'many' }, { ...entry('x'), id: 5 }];
    for (const bad of [...damaged, { ...entry('x'), history: undefined }, { ...entry('x'), history: [null] }]) {
      const dir = mkdtempSync(join(tmpdir(), 'jg-ratings-'));
      const file = join(dir, 'ratings.json');
      const text = JSON.stringify({ version: 1, players: [entry('a'), bad, entry('b')] });
      writeFileSync(file, text);
      const logs: string[] = [];
      const book = new RatingBook({ players: loadRatings(file, (m) => logs.push(m)) });
      assert.deepEqual([book.ratingOf('a'), book.ratingOf('b')], [1300, 1300]);
      // Only the history was damaged: the rating stays.
      assert.equal(book.profile('x').rating, damaged.includes(bad) ? START_RATING : 1300);
      assert.equal(book.top(9, null).rows.length, damaged.includes(bad) ? 2 : 3);
      const aside = readdirSync(dir).filter((f) => f.startsWith('ratings.json.bad-'));
      assert.deepEqual(aside.map((f) => readFileSync(join(dir, f), 'utf8')), [text]);
      assert.match(logs.join(), /damaged ratings/);
    }
  });
});

describe('who plays with whom', () => {
  const w = (id: string, rating: number, since = 0) => ({ id, rating, since });
  test('four who fit start at once; three wait a little for a fourth; two wait', () => {
    assert.deepEqual(pickTable([w('a', 1200), w('b', 1210), w('c', 1190), w('d', 1300)], 0)?.sort(), ['a', 'b', 'c', 'd']);
    const three = [w('a', 1200), w('b', 1210), w('c', 1190)];
    assert.equal(pickTable(three, FOURTH_AFTER_MS - 1), null);
    assert.equal(pickTable(three, FOURTH_AFTER_MS)?.length, 3);
    assert.equal(pickTable(three.slice(1), 1e9), null);
  });
  test('the nearest ratings are chosen; the longer you wait, the further apart they may be', () => {
    const q = [w('a', 1200), w('b', 1250, 1), w('c', 1180, 1), w('d', 1340, 1), w('e', 1201, 1)];
    assert.deepEqual(pickTable(q, 1)?.sort(), ['a', 'b', 'c', 'e']);
    const apart = [w('a', 1200), w('b', 1900), w('c', 700)];
    assert.equal(pickTable(apart, ANYONE_AFTER_MS - 1), null);
    assert.equal(pickTable(apart, ANYONE_AFTER_MS)?.length, 3);
  });
});

describe('ranked matches', () => {
  test('from the queue to the table: fixed rules, no host, no bots, no way in by code', () => {
    const mgr = manager();
    const [a, b, c] = [new FakeClient('a'), new FakeClient('b'), new FakeClient('c')];
    queue(mgr, a);
    assert.equal(a.last('queue')!.others, 0);
    queue(mgr, b);
    queue(mgr, c);
    assert.equal(a.last('queue')!.others, 2);
    assert.equal(a.last('joined'), undefined);
    pass(FOURTH_AFTER_MS);
    for (const x of [a, b, c]) assert.equal(x.room.status, 'inGame');
    assert.equal(a.view.config.rounds, RANKED_ROUNDS);
    assert.deepEqual(a.room.players.map((p) => p.name).sort(), ['Sam', 'Sam 2', 'Sam 3']);
    assert.ok(a.room.players.every((p) => !p.isHost && !p.bot));
    assert.deepEqual(Object.values(a.room.ranked!.ratings), [START_RATING, START_RATING, START_RATING]);
    assert.equal(a.room.ranked!.results, null);
    for (const t of ['start', 'backToLobby']) {
      mgr.handle(a, { t });
      assert.equal(a.last('error')!.code, 'NOT_HOST');
    }
    mgr.disconnect(b);
    const thief = new FakeClient('t');
    mgr.handle(thief, { t: 'join', code: a.room.code, name: b.room.players.find((p) => p.id === b.me)!.name });
    assert.equal(thief.last('error')!.code, 'RANKED_ROOM');
    assert.equal(thief.last('joined'), undefined);
  });
  test('leaving the queue, by button or by closing the page; a second window takes over the place', () => {
    const mgr = manager();
    const [a, b, c, d] = [new FakeClient('a'), new FakeClient('b'), new FakeClient('c'), new FakeClient('d')];
    for (const x of [a, b, c]) queue(mgr, x);
    mgr.handle(a, { t: 'unqueue' });
    assert.equal(a.last('queue')!.others, null);
    mgr.disconnect(b);
    pass(ANYONE_AFTER_MS);
    assert.equal(c.last('joined'), undefined);
    assert.equal(c.last('queue')!.others, 0);
    const again = new FakeClient('c');
    queue(mgr, again);
    assert.equal(c.last('queue')!.others, null);
    assert.equal(again.last('queue')!.others, 0);
    for (const x of [a, b, d]) queue(mgr, x);
    assert.ok(again.last('joined') && !c.last('joined'));
  });
  test('a whole match: everyone sees the places and new ratings, and the ladder follows', () => {
    const log: string[] = [];
    const book = new RatingBook();
    const mgr = manager(book, log);
    const cs = match(mgr);
    playOut(mgr, cs);
    const { results } = cs[0]!.room.ranked!;
    assert.equal(results!.length, 4);
    assert.deepEqual(results, cs[3]!.room.ranked!.results);
    const scores = Object.fromEntries(cs[0]!.view.players.map((p) => [p.id, p.score]));
    assert.ok(results!.every((r, i) => i === 0 || scores[results![i - 1]!.playerId]! >= scores[r.playerId]!));
    assert.ok(results!.every((r) => !r.absent && r.before === START_RATING));
    assert.ok(results![0]!.after > START_RATING && results![3]!.after < START_RATING);
    for (const c of cs) {
      mgr.handle(c, { t: 'ranking', key: c.key });
      const mine = c.last('ranking')!;
      assert.equal(mine.me.rating, results!.find((r) => r.playerId === c.me)!.after);
      assert.deepEqual([mine.me.games, mine.players, mine.inMatch, mine.ladder.filter((r) => r.me).length], [1, 4, false, 1]);
    }
    assert.ok(!log.join().includes(cs[0]!.key) && !JSON.stringify(mgr.snapshot()).includes(cs[0]!.key));
    assert.ok(!JSON.stringify(cs[0]!.inbox).includes(rankId(cs[1]!.key)));
    // Straight on to the next one, from the final scores.
    for (const c of cs) queue(mgr, c, 'Again');
    assert.equal(cs[0]!.view.phase === 'gameOver', false);
  });
  test('whoever leaves can come back with the same browser; whoever stays away is placed last, whatever the score', () => {
    const mgr = manager();
    const cs = match(mgr, 3);
    const [gone, ...rest] = cs as [FakeClient, FakeClient, FakeClient];
    mgr.handle(gone, { t: 'leave' });
    mgr.handle(gone, { t: 'ranking', key: gone.key });
    assert.equal(gone.last('ranking')!.inMatch, true);
    const seat = gone.me;
    queue(mgr, gone);
    assert.equal(gone.me, seat);
    mgr.handle(gone, { t: 'leave' });
    playOut(mgr, rest);
    const last = rest[0].room.ranked!.results!.at(-1)!;
    assert.deepEqual([last.playerId, last.place, last.absent], [seat, 3, true]);
  });
  test('whoever is gone only while the coin is tossed keeps the place they played for (TEST-23)', () => {
    for (const goneBefore of [false, true]) {
      const first = manager();
      const cs = match(first, 3);
      const room = first.snapshot()[0]!;
      const g = room.game as GameState;
      const [a, b, c] = g.players.map((p) => p.id) as [string, string, string];
      // The last card is played, and the first two are level.
      g.scores = { [a]: 90, [b]: 90, [c]: 20 };
      room.game = withDuel({ ...g, round: g.config.rounds }, [a, b]);
      if (goneBefore) room.seats[0]!.botRounds = [g.config.rounds]; // a bot has played the last round for them
      timers = [];
      const mgr = manager();
      assert.deepEqual(mgr.restore(JSON.parse(JSON.stringify([room]))), []);
      const others = cs.filter((x) => x.me !== a).map((x) => new FakeClient(x.key.split('-')[0]!));
      others.forEach((x) => queue(mgr, x));
      pass(STAND_IN_AFTER_MS + 1000);
      const { view, room: now } = others[0]!;
      assert.equal(view.phase, 'gameOver');
      const theirs = now.ranked!.results!.find((x) => x.playerId === a)!;
      assert.deepEqual([theirs.place, theirs.absent], goneBefore ? [3, true] : [view.winner === a ? 1 : 2, false]);
    }
  });
  test('a turn has a time limit; after two missed turns a bot takes over until the player is back', () => {
    const mgr = manager();
    const cs = match(mgr);
    const slow = cs.find((c) => c.view.currentPlayer === c.me)!;
    const others = cs.filter((c) => c !== slow);
    assert.equal(slow.last('game')!.turnEndsInMs, RANKED_TURN_MS);
    pass(RANKED_TURN_MS - 1);
    assert.equal(slow.view.currentPlayer, slow.me);
    pass(1);
    assert.notEqual(slow.view.currentPlayer, slow.me);
    const standIn = () => cs[0]!.room.players.find((p) => p.id === slow.me)!.standIn;
    assert.equal(standIn(), false);
    for (let i = 0; i < 100 && slow.view.currentPlayer !== slow.me; i++) if (!move(mgr, others)) pass(1000);
    pass(RANKED_TURN_MS);
    assert.equal(standIn(), true);
    for (let i = 0; i < 100 && slow.view.currentPlayer !== slow.me; i++) if (!move(mgr, others)) pass(1000);
    assert.equal(slow.last('game')!.turnEndsInMs, undefined); // the bot's turn
    mgr.handle(slow, { t: 'back' });
    assert.equal(standIn(), false);
    assert.ok(slow.last('game')!.turnEndsInMs! >= RANKED_WARN_MS);
    pass(RANKED_WARN_MS - 1);
    assert.equal(slow.view.currentPlayer, slow.me); // the bot's move was called off
  });
  test('coming back late in your own turn leaves time to look', () => {
    const mgr = manager();
    const cs = match(mgr);
    const c = cs.find((x) => x.view.currentPlayer === x.me)!;
    const token = c.last('joined')!.token;
    pass(RANKED_TURN_MS - 1000);
    mgr.disconnect(c);
    const again = new FakeClient('x');
    mgr.handle(again, { t: 'resume', token });
    assert.equal(again.last('game')!.turnEndsInMs, RANKED_WARN_MS);
  });
  test('a line that comes and goes does not hold the table up for ever', () => {
    const mgr = manager();
    const cs = match(mgr);
    let c = cs.find((x) => x.view.currentPlayer === x.me)!;
    const watcher = cs.find((x) => x !== c)!;
    const { token, playerId } = c.last('joined')!;
    const began = clock;
    while (watcher.view.currentPlayer === playerId && clock < began + 10 * RANKED_TURN_MS) {
      mgr.disconnect(c);
      pass(5000);
      c = new FakeClient('x');
      mgr.handle(c, { t: 'resume', token });
      pass(5000);
    }
    assert.ok(clock - began <= RANKED_TURN_MS + RANKED_WARN_MS + 10_000, `held up for ${(clock - began) / 1000} s`);
  });
  test('a line that comes and goes does not stop the clock: nobody waits longer than 75 s for a turn', () => {
    // Every 9 s, and just before a bot would step in for them.
    for (const [here, away] of [[8000, 1000], [1, STAND_IN_AFTER_MS - 1], [RANKED_TURN_MS - 1, STAND_IN_AFTER_MS - 1]] as const) {
      const mgr = manager();
      const cs = match(mgr);
      let c = cs.find((x) => x.view.currentPlayer === x.me)!;
      const other = cs.find((x) => x !== c)!;
      const [slow, began] = [c.me, clock];
      while (other.view.currentPlayer === slow && clock - began < 20 * RANKED_TURN_MS) {
        pass(here);
        mgr.disconnect(c);
        pass(away);
        const again = new FakeClient('x');
        mgr.handle(again, { t: 'resume', token: c.last('joined')!.token });
        c = again;
      }
      // Seen when they are back: up to one round of coming and going later.
      assert.ok(clock - began <= RANKED_TURN_MS + RANKED_WARN_MS + STAND_IN_AFTER_MS + here + away, `${clock - began} ms`);
    }
  });
  test('a restart in the middle keeps the match ranked, and its end is rated once', () => {
    const book = new RatingBook();
    const mgr = manager(book);
    const cs = match(mgr);
    for (let i = 0; i < 40; i++) if (!move(mgr, cs)) pass(1000);
    const saved = JSON.stringify(mgr.snapshot());
    timers = [];
    const finish = () => {
      const next = manager(book);
      next.restore(JSON.parse(saved));
      const back = cs.map((c) => new FakeClient(c.key.split('-')[0]!));
      back.forEach((c) => queue(next, c));
      playOut(next, back);
      return back[0]!.room.ranked!.results!;
    };
    const first = finish();
    timers = [];
    const second = finish(); // the server stopped before the room was saved again: the same end is played twice
    assert.deepEqual(second.map((r) => r.after).sort(), first.map((r) => r.after).sort());
    assert.ok(book.all().every((p) => p.games === 1));
  });
  test('whoever left stays last when the server is restarted at the end, before or after the rating is saved', () => {
    for (const rated of [false, true]) {
      const book = new RatingBook();
      let end = '';
      const mgr = manager(book);
      // The moment in which the last card is on the table and nothing is rated yet.
      Object.assign(mgr, { onGameOver: () => (end = JSON.stringify(mgr.snapshot())) });
      const [gone, ...rest] = match(mgr, 3) as [FakeClient, FakeClient, FakeClient];
      mgr.handle(gone, { t: 'leave' });
      playOut(mgr, rest);
      const before = rest[0].room.ranked!.results!;
      timers = [];
      const next = manager(rated ? book : new RatingBook());
      next.restore(JSON.parse(end));
      const back = new FakeClient(rest[0].key.split('-')[0]!);
      next.handle(back, { t: 'resume', token: rest[0].last('joined')!.token });
      assert.deepEqual(back.room.ranked!.results, before);
      assert.deepEqual([before.at(-1)!.playerId, before.at(-1)!.absent], [gone.me, true]);
    }
  });
  test('casual rooms have no time limit and no ratings', () => {
    const mgr = manager();
    const cs = [new FakeClient('a'), new FakeClient('b'), new FakeClient('c')];
    mgr.handle(cs[0]!, { t: 'create', name: 'A' });
    for (const c of cs.slice(1)) mgr.handle(c, { t: 'join', code: cs[0]!.room.code, name: c.key[0]! });
    for (const c of cs) mgr.handle(c, { t: 'ready', ready: true });
    mgr.handle(cs[0]!, { t: 'start' });
    const turn = cs[0]!.view.currentPlayer;
    pass(10 * RANKED_TURN_MS);
    assert.equal(cs[0]!.view.currentPlayer, turn);
    assert.equal(cs[0]!.last('game')!.turnEndsInMs, undefined);
    assert.equal(cs[0]!.room.ranked, undefined);
  });
  test('keys must look like keys', () => {
    for (const key of [undefined, '', 'short', 'x'.repeat(65), `${'x'.repeat(39)} `]) {
      assert.equal(parseMessage({ t: 'ranking', key }), null);
      assert.equal(parseMessage({ t: 'queue', key, name: 'Sam' }), null);
    }
  });
});

describe('bots at a ranked table (D-151)', () => {
  const key = (name: string) => new FakeClient(name).key;
  /** A book in which these people already have a rating. */
  const bookWith = (ratings: Record<string, number>) =>
    new RatingBook({ players: Object.entries(ratings).map(([name, rating]) => ({ id: rankId(key(name)), name, rating, best: rating, games: 20, wins: 0, history: [] })) });
  /** Sam waits for bots. */
  const alone = (mgr: RoomManager, name = 'a') => {
    const c = new FakeClient(name);
    queue(mgr, c);
    pass(RANKED_BOTS_AFTER_MS);
    return c;
  };
  const botsOf = (c: FakeClient) => c.room.players.filter((p) => p.bot);

  test('one person gets three bots after two minutes, not before, and is told when', () => {
    const mgr = manager();
    const a = new FakeClient('a');
    queue(mgr, a);
    assert.deepEqual(a.last('queue')!.bots, { inMs: RANKED_BOTS_AFTER_MS, rating: START_RATING });
    pass(RANKED_BOTS_AFTER_MS - 1);
    assert.equal(a.last('joined'), undefined);
    pass(1000);
    assert.equal(a.room.status, 'inGame');
    assert.equal(a.room.players.length, 4);
    assert.equal(botsOf(a).length, 3);
    assert.ok(botsOf(a).every((p) => p.name !== 'Sam' && p.connected && !p.standIn && !p.isHost));
    assert.equal(new Set(a.room.players.map((p) => p.name)).size, 4);
    assert.ok(Object.values(a.room.ranked!.ratings).every((r) => r === START_RATING));
    assert.equal(a.view.config.rounds, RANKED_ROUNDS);
    assert.ok(!JSON.stringify(a.inbox).includes('"mix"') && !JSON.stringify(a.room).includes('stronger'));
  });
  test('two people share a table with two bots of their average strength, when the first has waited two minutes', () => {
    const mgr = manager(bookWith({ a: 1250, b: 1000 }));
    const [a, b] = [new FakeClient('a'), new FakeClient('b')];
    queue(mgr, a, 'Ana');
    pass(100_000);
    queue(mgr, b, 'Ben');
    const bot = botFor(1125).rating;
    for (const c of [a, b]) assert.deepEqual(c.last('queue')!.bots, { inMs: RANKED_BOTS_AFTER_MS - 100_000, rating: bot });
    pass(RANKED_BOTS_AFTER_MS - 100_000);
    assert.equal(a.room.code, b.room.code);
    assert.equal(botsOf(a).length, 2);
    assert.deepEqual(botsOf(a).map((p) => a.room.ranked!.ratings[p.id]), [bot, bot]);
    assert.deepEqual([a, b].map((c) => a.room.ranked!.ratings[c.me]), [1250, 1000]);
  });
  test('a line that is lost while looking does not start the two minutes again; stopping, or staying away, does', () => {
    const mgr = manager();
    let c = new FakeClient('a');
    queue(mgr, c);
    // Lost every 50 s, and back after 5 s.
    for (let i = 0; i < 2; i++) {
      pass(50_000);
      mgr.disconnect(c);
      pass(5000);
      c = new FakeClient('a');
      queue(mgr, c);
    }
    assert.equal(c.last('queue')!.bots!.inMs, RANKED_BOTS_AFTER_MS - 110_000);
    mgr.handle(c, { t: 'unqueue' });
    queue(mgr, c);
    assert.equal(c.last('queue')!.bots!.inMs, RANKED_BOTS_AFTER_MS);
    mgr.disconnect(c);
    pass(PLACE_KEPT_MS + 1);
    mgr.sweep();
    const late = new FakeClient('a');
    queue(mgr, late);
    assert.equal(late.last('queue')!.bots!.inMs, RANKED_BOTS_AFTER_MS);
    pass(RANKED_BOTS_AFTER_MS);
    assert.ok(late.last('joined'));
  });
  test('people come first: a third or fourth person means a table without bots', () => {
    for (const n of [3, 4]) {
      const mgr = manager(bookWith({ a: 900, b: 1700, c: 1200, d: 1300 }));
      const cs = ['a', 'b', 'c', 'd'].slice(0, n).map((x) => new FakeClient(x));
      cs.slice(0, 2).forEach((c) => queue(mgr, c));
      pass(RANKED_BOTS_AFTER_MS - 1);
      cs.slice(2).forEach((c) => queue(mgr, c));
      pass(1);
      assert.ok(cs[2]!.room.players.every((p) => !p.bot));
      assert.equal(cs[2]!.room.players.length, 3);
    }
    const w = (id: string, rating: number, since: number) => ({ id, rating, since });
    assert.equal(pickWithBots([w('a', 1200, 5), w('b', 1200, 0)], 9, 10), null);
    assert.deepEqual(pickWithBots([w('a', 1200, 5), w('b', 1200, 0)], 10, 10), ['b', 'a']);
    assert.equal(pickWithBots([], 10, 10), null);
  });
  test('leaving the queue calls the bots off; whoever stays keeps their own two minutes', () => {
    const mgr = manager();
    const [a, b] = [new FakeClient('a'), new FakeClient('b')];
    queue(mgr, a);
    pass(60_000);
    queue(mgr, b);
    assert.equal(b.last('queue')!.bots!.inMs, RANKED_BOTS_AFTER_MS - 60_000);
    mgr.handle(a, { t: 'unqueue' });
    assert.equal(b.last('queue')!.bots!.inMs, RANKED_BOTS_AFTER_MS);
    pass(RANKED_BOTS_AFTER_MS - 1000);
    assert.equal(b.last('joined'), undefined);
    pass(1000);
    assert.equal(botsOf(b).length, 3);
    assert.equal(a.last('joined'), undefined);
    mgr.handle(b, { t: 'leave' });
    assert.equal(mgr.roomCount, 1);
  });
  test('the strength follows the rating; beyond the weakest and the strongest there is no pretending', () => {
    assert.ok(BOTS.every((b, i) => i === 0 || b.rating > BOTS[i - 1]!.rating));
    assert.deepEqual(BOTS.filter((b) => b.rating === START_RATING).map((b) => [b.weaker, b.p]), [['medium', 0]]);
    for (const b of BOTS) assert.equal(botFor(b.rating), b);
    assert.equal(botFor(MIN_RATING), BOTS[0]);
    assert.equal(botFor(2500), BOTS.at(-1));
    // How often the stronger level decides, for a throw of the dice from 0 to 1.
    const mix = { weaker: 'easy', stronger: 'medium', p: 0.4 } as const;
    assert.deepEqual([0, 0.39, 0.4, 0.99].map((x) => levelNow(mix, () => x)), ['medium', 'medium', 'easy', 'easy']);
    assert.deepEqual([levelNow({ ...mix, p: 0 }, () => 0), levelNow({ ...mix, p: 1 }, () => 0.999)], ['easy', 'medium']);
    for (const [rating, bot] of [[2500, BOTS.at(-1)!], [300, BOTS[0]!]] as const) {
      const a = alone(manager(bookWith({ a: rating })));
      assert.deepEqual(botsOf(a).map((p) => a.room.ranked!.ratings[p.id]), [bot.rating, bot.rating, bot.rating]);
    }
  });
  test('a match with bots counts, but the bots gain and lose nothing and are in no book or ladder', () => {
    const book = bookWith({ a: 1300 });
    const mgr = manager(book);
    const a = alone(mgr);
    const { ratings } = a.room.ranked!;
    playOut(mgr, [a]);
    const results = a.room.ranked!.results!;
    assert.equal(results.length, 4);
    for (const r of results.filter((x) => x.playerId !== a.me)) assert.deepEqual([r.before, r.after, r.absent], [ratings[r.playerId], ratings[r.playerId], false]);
    const mine = results.find((r) => r.playerId === a.me)!;
    const table = results.map((r) => ({ rating: r.before, games: r === mine ? 20 : 0, place: r.place }));
    assert.equal(mine.after, rate(table)[results.indexOf(mine)]);
    assert.deepEqual(book.all().map((p) => p.id), [rankId(a.key)]);
    mgr.handle(a, { t: 'ranking', key: a.key });
    const page = a.last('ranking')!;
    assert.deepEqual([page.players, page.ladder.map((r) => r.name), page.inMatch], [1, ['Sam'], false]);
    assert.deepEqual([page.me.history.at(-1)!.of, page.me.history.at(-1)!.bots], [4, 3]);
  });
  test('people-only matches are not marked as matches with bots', () => {
    const book = new RatingBook();
    const mgr = manager(book);
    playOut(mgr, match(mgr, 3));
    assert.ok(book.all().every((p) => !('bots' in p.history[0]!)));
  });
  test('a player who has left is behind everybody, the bots too; the other plays on', () => {
    const book = new RatingBook();
    const mgr = manager(book);
    const [a, b] = [new FakeClient('a'), new FakeClient('b')];
    queue(mgr, a);
    queue(mgr, b);
    pass(RANKED_BOTS_AFTER_MS);
    mgr.handle(b, { t: 'leave' });
    playOut(mgr, [a]);
    const results = a.room.ranked!.results!;
    assert.deepEqual([results.at(-1)!.playerId, results.at(-1)!.place, results.at(-1)!.absent], [b.me, 4, true]);
    assert.equal(results.filter((r) => r.absent).length, 1);
    assert.equal(book.all().length, 2);
  });
  test('leaving is no way out of losing to bots: they play on, and you can come back until it is over', () => {
    const book = new RatingBook();
    const mgr = manager(book);
    const a = alone(mgr);
    mgr.handle(a, { t: 'leave' });
    pass(60_000);
    queue(mgr, a);
    assert.ok(a.view.round > 1, 'the match went on');
    assert.equal(a.room.players.find((p) => p.id === a.me)!.standIn, false);
    mgr.disconnect(a);
    pass(EMPTY_ROOM_TTL_MS);
    const mine = book.profile(rankId(a.key));
    assert.deepEqual([mine.games, mine.history[0]!.place, mine.history[0]!.bots], [1, 4, 3]);
    mgr.handle(a, { t: 'ranking', key: a.key });
    assert.equal(a.last('ranking')!.inMatch, false);
    pass(2000);
    mgr.sweep();
    assert.equal(mgr.roomCount, 0);
  });
  test('only people have a time limit', () => {
    const mgr = manager();
    const a = alone(mgr);
    let bots = 0;
    for (let i = 0; i < 60; i++) {
      if (a.view.currentPlayer === a.me) assert.equal(a.last('game')!.turnEndsInMs, RANKED_TURN_MS);
      else { bots++; assert.equal(a.last('game')!.turnEndsInMs, undefined); }
      if (!move(mgr, [a])) pass(500);
    }
    assert.ok(bots > 0);
  });
  test('a restart in the middle: the table waits, the bots are the same, and the end is rated once', () => {
    const book = bookWith({ a: 1000 });
    const mgr = manager(book);
    const a = alone(mgr);
    for (let i = 0; i < 60; i++) if (!move(mgr, [a])) pass(500);
    const saved = JSON.stringify(mgr.snapshot());
    const finish = () => {
      timers = [];
      const next = manager(book);
      next.restore(JSON.parse(saved));
      const game = () => JSON.stringify(next.snapshot()[0]!.game);
      pass(STAND_IN_AFTER_MS); // a round break ends, and the next round is dealt
      const waiting = game();
      pass(10 * STAND_IN_AFTER_MS);
      assert.equal(game(), waiting); // the restart is not the player's fault: nobody moves for them
      const back = new FakeClient('a');
      queue(next, back);
      assert.deepEqual(back.room.ranked!.ratings, a.room.ranked!.ratings);
      assert.deepEqual(next.snapshot()[0]!.ranked!.bots, JSON.parse(saved)[0].ranked.bots);
      playOut(next, [back]);
      return back.room.ranked!.results!.find((r) => r.playerId === back.me)!.after;
    };
    const first = finish();
    assert.equal(finish(), first); // the server stopped before the room was saved again
    assert.equal(book.all().length, 1);
    assert.equal(book.all()[0]!.games, 21);
  });
});
