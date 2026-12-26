// The whole server, with real connections and a real file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { createConfig, createGame } from '@wizard/game-engine';
import { WS_PATH } from '@wizard/shared-types';
import type { ClientMessage, ServerMessage } from '@wizard/shared-types';
import { STAND_IN_AFTER_MS } from '@wizard/shared-types';
import { BEAT_MS, BEATS_UNANSWERED, startServer } from '../src/server.ts';

type Of<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;

/** One connection: sends messages, and waits for the first answer that fits. */
async function connect(port: number) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}${WS_PATH}`);
  const inbox: ServerMessage[] = [];
  ws.on('message', (data) => inbox.push(JSON.parse(String(data))));
  await new Promise((ok, failed) => ws.once('open', ok).once('error', failed));
  return {
    send: (...msgs: ClientMessage[]) => msgs.forEach((m) => ws.send(JSON.stringify(m))),
    async get<T extends ServerMessage['t']>(t: T, fits: (m: Of<T>) => boolean = () => true): Promise<Of<T>> {
      for (let i = 0; i < 300; i++) {
        const m = inbox.find((x) => x.t === t && fits(x as Of<T>));
        if (m) return m as Of<T>;
        await new Promise((r) => setTimeout(r, 10));
      }
      throw new Error(`no such answer (${t}): ${JSON.stringify(inbox)}`);
    },
    last: <T extends ServerMessage['t']>(t: T) => inbox.findLast((m) => m.t === t) as Of<T> | undefined,
  };
}

const start = (dir: string, logs: string[] = []) =>
  startServer({ port: 0, host: '127.0.0.1', webDist: dir, roomsFile: join(dir, 'data', 'rooms.json'), metricsFile: null, log: (m) => logs.push(m) });

test('two joins sent at once are one player (FIX-12)', async () => {
  const server = await start(mkdtempSync(join(tmpdir(), 'jg-server-')));
  try {
    const [ana, ben] = [await connect(server.port), await connect(server.port)];
    ana.send({ t: 'create', name: 'Ana' });
    const { code } = await ana.get('joined');
    const joinIt: ClientMessage = { t: 'join', code, name: 'Ben' };
    ben.send(joinIt, joinIt, { t: 'ready', ready: true });
    await ana.get('room', (m) => m.room.players.some((p) => p.ready));
    assert.deepEqual(ana.last('room')!.room.players.map((p) => [p.name, p.connected]), [['Ana', true], ['Ben', true]]);
  } finally {
    await server.close();
  }
});

test('one damaged room in the file: the server starts, the others are back, the damaged one is kept in a file of its own (FIX-13)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'jg-server-'));
  const data = join(dir, 'data');
  const file = join(data, 'rooms.json');
  const seat = (name: string) => ({ id: `p_${name}`, name, token: `token-${name}`, bot: null, ready: false, recentActionIds: [] });
  const room = (code: string, name: string) => ({ code, hostId: `p_${name}`, status: 'lobby', settings: {}, game: null, roundBreak: false, seats: [seat(name)] });
  const { seats: _, ...damaged } = room('BAD2', 'Ben');
  mkdirSync(data);
  writeFileSync(file, JSON.stringify({ version: 1, savedAt: '', rooms: [room('AAA2', 'Ana'), damaged, room('CCC2', 'Cem')] }));
  const codes = (path: string) => JSON.parse(readFileSync(path, 'utf8')).rooms.map((r: { code: string }) => r.code);
  const aside = () => readdirSync(data).filter((f) => f.startsWith('rooms.json.bad-'));

  const logs: string[] = [];
  const server = await start(dir, logs);
  try {
    for (const [code, name] of [['AAA2', 'Ana'], ['CCC2', 'Cem']] as const) {
      const c = await connect(server.port);
      c.send({ t: 'resume', token: `token-${name}` });
      assert.equal((await c.get('joined')).code, code);
    }
  } finally {
    await server.close();
  }
  assert.equal(aside().length, 1);
  assert.deepEqual(JSON.parse(readFileSync(join(data, aside()[0]!), 'utf8')).rooms, [damaged], 'nothing of it is lost');
  assert.ok(logs.some((l) => l.includes('BAD2')) && logs.some((l) => l.includes(aside()[0]!)), logs.join('\n'));
  assert.deepEqual(codes(file), ['AAA2', 'CCC2']);

  await (await start(dir)).close();
  assert.equal(aside().length, 1, 'the next start has nothing to put aside');
});

test('new ratings that can\'t be written just now are written as soon as it works, or when the server closes', async () => {
  for (const closes of [false, true]) {
    const dir = mkdtempSync(join(tmpdir(), 'jg-server-'));
    const data = join(dir, 'data');
    // A ranked match that has just ended; the server rates it when it starts.
    const ids = ['a', 'b', 'c'];
    const game = { ...createGame({ players: ids.map((id) => ({ id, name: id })), config: createConfig({ playerCount: 3 }), seed: 1 }), phase: 'gameOver', scores: { a: 30, b: 20, c: 10 } };
    const seats = ids.map((id) => ({ id, name: id, token: `t-${id}`, bot: null, ready: true, recentActionIds: [], rankId: `rank-${id}` }));
    const ranked = { match: 'm', names: { a: 'a', b: 'b', c: 'c' }, ratings: { a: 1200, b: 1200, c: 1200 }, results: null };
    mkdirSync(join(data, 'ratings.json.tmp'), { recursive: true }); // in the way of every try to save
    writeFileSync(join(data, 'rooms.json'), JSON.stringify({ version: 1, savedAt: '', rooms: [{ code: 'AAA2', hostId: '', status: 'inGame', settings: {}, game, roundBreak: false, seats, ranked }] }));
    const file = join(data, 'ratings.json');
    const logs: string[] = [];
    const server = await start(dir, logs);
    try {
      await new Promise((r) => setTimeout(r, closes ? 50 : 1200));
      assert.ok(!existsSync(file));
      rmdirSync(join(data, 'ratings.json.tmp'));
      if (!closes) for (let i = 0; i < 300 && !existsSync(file); i++) await new Promise((r) => setTimeout(r, 10));
      if (!closes) assert.ok(existsSync(file));
    } finally {
      await server.close();
    }
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).players.map((p: { rating: number }) => p.rating), [1220, 1200, 1180]);
    assert.equal(logs.filter((l) => l.includes('could not save ratings')).length, 1, 'said once, not every second');
  }
});

test('a dead line is given up soon, a slow one is not, and the words that keep servers awake come as rarely as before (D-142)', async () => {
  // What the others wait at most: until the line is given up, and then for the bot. It was 65 s.
  assert.ok((BEATS_UNANSWERED + 1) * BEAT_MS + STAND_IN_AFTER_MS <= 35_000);
  assert.ok(BEATS_UNANSWERED * BEAT_MS >= 15_000, 'a phone has 15 s to answer');
  const beat = 100;
  const dir = mkdtempSync(join(tmpdir(), 'jg-beat-'));
  const server = await startServer({ port: 0, host: '127.0.0.1', webDist: dir, roomsFile: join(dir, 'rooms.json'), metricsFile: null, beatMs: beat });
  /** Answers the server's pings only after this long; null: never. `talks`: but it says something itself. */
  const line = async (answers: number | null, talks = false) => {
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}${WS_PATH}`, { autoPong: false });
    const seen = { pings: 0, words: 0, closed: 0 };
    ws.on('ping', () => { seen.pings++; if (answers !== null) setTimeout(() => ws.readyState === ws.OPEN && ws.pong(), answers); });
    ws.on('message', () => { seen.words++; });
    ws.on('close', () => { seen.closed = Date.now(); });
    await new Promise((ok, failed) => ws.once('open', ok).once('error', failed));
    if (talks) { const t = setInterval(() => ws.send('{"t":"pong"}'), beat); ws.once('close', () => clearInterval(t)); }
    return seen;
  };
  try {
    const from = Date.now();
    const [dead, slow, talking] = [await line(null), await line(2.4 * beat), await line(null, true)];
    await new Promise((r) => setTimeout(r, 20 * beat));
    assert.ok(dead.closed, 'the dead line is still open');
    assert.equal(dead.pings, BEATS_UNANSWERED);
    assert.ok(dead.closed - from < 8 * beat, `given up after ${dead.closed - from} ms`);
    assert.deepEqual([slow.closed, talking.closed], [0, 0]);
    assert.ok(slow.words >= 3 && slow.words <= 5, `${slow.words} words in 20 beats`);
  } finally {
    await server.close();
  }
});
