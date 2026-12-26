// A storm over ranked play (TEST-28): people on plain WebSockets play whole ranked matches against a server of their own, on this
// computer. They leave, come back, lose their line at the last card, sit there without moving, look for a match and give up. A
// ledger of its own works out every rating from the written rules (docs/DECISIONS.md D-150 and D-151, docs/BALANCE.md §6), not
// with the server's functions, and compares after every match. All waiting is counted, too: nobody may wait for ever.
//
//   node tools/storm/ranked.ts [matches=200] [people=40] [seed=1] [crash=0] [port=8000]
//
// `crash`: the server is killed and started again after so many seconds, again and again. WARP=20: how fast its clocks run.
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import WebSocket from 'ws';

type Any = Record<string, any>;
const [MATCHES, PEOPLE, SEED, CRASH, PORT] = [200, 40, 1, 0, 8000].map((d, i) => Number(process.argv[2 + i] ?? d)) as [number, number, number, number, number];
export const WARP = Number(process.env.WARP ?? 20);
const HERE = import.meta.dirname;

/** Real time for so many milliseconds of the game's. */
export const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms / WARP));
const gameNow = () => performance.now() * WARP;

/** mulberry32: the same seed, the same behaviour. (The cards are the server's own.) */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

// ---- the server ---------------------------------------------------------------------------------
export class Server {
  proc: ChildProcess | null = null;
  log = '';
  readonly dir = mkdtempSync(join(tmpdir(), 'jg-ranked-'));
  readonly rooms = join(this.dir, 'rooms.json');
  readonly ratings = join(this.dir, 'ratings.json');
  readonly flag = join(this.dir, 'stumble');
  private readonly from = Date.now();
  readonly port: number;
  constructor(port: number) { this.port = port; }

  async start(): Promise<void> {
    const url = `http://127.0.0.1:${this.port}/health`;
    if (await fetch(url).then(() => true, () => false)) throw new Error(`port ${this.port} is taken`);
    const proc = spawn(process.execPath, ['--import', pathToFileURL(join(HERE, 'warp.mjs')).href, resolve(HERE, '../../apps/server/src/index.ts')], {
      env: { ...process.env, PORT: String(this.port), HOST: '127.0.0.1', ROOMS_FILE: this.rooms, WARP: String(WARP), WARP_FROM: String(this.from), STUMBLE_FLAG: this.flag },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.proc = proc;
    for (const s of [proc.stdout!, proc.stderr!]) s.on('data', (d) => (this.log = (this.log + d).slice(-4_000_000)));
    for (let i = 0; i < 200; i++) {
      if (await fetch(url).then((r) => r.ok, () => false)) return;
      if (proc.exitCode !== null) throw new Error(`the server did not start:\n${this.log.slice(-3000)}`);
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('the server does not answer');
  }
  /** Nothing gets a chance to save. */
  async kill(signal: NodeJS.Signals = 'SIGKILL'): Promise<void> {
    const p = this.proc;
    this.proc = null;
    if (!p || p.exitCode !== null || p.signalCode !== null) return;
    const gone = new Promise((r) => p.once('exit', r));
    p.kill(signal);
    await gone;
  }
  /** Until it has ended by itself. */
  gone(): Promise<void> {
    const p = this.proc!;
    return p.exitCode !== null || p.signalCode !== null ? Promise.resolve() : new Promise((r) => p.once('exit', () => r()));
  }
  file(which: 'rooms' | 'ratings'): Any | null {
    for (let i = 0; i < 20; i++) {
      try { return existsSync(this[which]) ? JSON.parse(readFileSync(this[which], 'utf8')) : null; } catch { /* just being replaced */ }
    }
    throw new Error(`${which}.json can't be read`);
  }
}

// ---- the ledger: what the ratings must be ---------------------------------------------------------
/** docs/BALANCE.md §6. */
const BOT_RATINGS = [944, 979, 1028, 1083, 1140, 1200, 1240, 1287];
export type Page = { rating: number; best: number; games: number; wins: number; changes: { place: number; of: number; rating: number; change: number; bots: number }[] };
export type Finish = { id: string; key: string | null; bot: number | null; score: number; absent: boolean };

export class Ledger {
  pages = new Map<string, Page>();
  matches = new Map<string, string>();
  faults: string[] = [];
  sums: { sum: number; allowed: number }[] = [];
  withBots = 0;
  absents = 0;
  ties = 0;
  page(key: string): Page {
    let p = this.pages.get(key);
    if (!p) this.pages.set(key, (p = { rating: 1200, best: 1200, games: 0, wins: 0, changes: [] }));
    return p;
  }
  fault(text: string): void {
    if (this.faults.length < 200) this.faults.push(text);
    if (this.faults.length <= 5) console.log(`FAULT ${text}`);
  }

  /** A match is over. `seen`: what the server says became of it. */
  settle(match: string, table: Finish[], coin: string | null, seen: Any[] | null): void {
    const told = seen && JSON.stringify([...seen].sort((a, b) => (a.playerId < b.playerId ? -1 : 1)));
    if (this.matches.has(match)) {
      if (told && this.matches.get(match) !== told) this.fault(`${match}: told two different results: ${this.matches.get(match)} and ${told}`);
      return;
    }
    // Better: a bot played for the other in the last round and still does at the end, more points, or the same as the best and the coin.
    const better = (a: Finish, b: Finish) => {
      if (a === b) return false;
      if (a.absent !== b.absent) return !a.absent;
      if (a.absent) return false;
      return a.score !== b.score ? a.score > b.score : a.id === coin;
    };
    const before = table.map((t) => t.bot ?? this.page(t.key!).rating);
    const place = table.map((t) => 1 + table.filter((o) => better(o, t)).length);
    const after = table.map((t, i) => {
      if (t.bot !== null) return t.bot;
      const k = this.page(t.key!).games < 10 ? 40 : 24;
      let sum = 0;
      table.forEach((o, j) => {
        if (j === i) return;
        const won = better(t, o) ? 1 : better(o, t) ? 0 : 0.5;
        sum += won - 1 / (1 + Math.pow(10, (before[j]! - before[i]!) / 400));
      });
      return Math.max(100, Math.round(before[i]! + (k * sum) / (table.length - 1)));
    });
    const want = JSON.stringify(table.map((t, i) => ({ playerId: t.id, place: place[i], absent: t.absent, before: before[i], after: after[i] })).sort((a, b) => (a.playerId < b.playerId ? -1 : 1)));
    this.matches.set(match, told ?? want);
    if (told !== null && told !== want) this.fault(`${match}: expected ${want}, the server says ${told} (scores ${JSON.stringify(table.map((t) => [t.id, t.score]))}, coin ${coin})`);
    const people = table.filter((t) => t.bot === null);
    const bots = table.length - people.length;
    if (bots) {
      this.withBots += 1;
      // As strong as the people are on average (D-151).
      const mean = people.reduce((s, t) => s + this.page(t.key!).rating, 0) / people.length;
      const near = Math.min(...BOT_RATINGS.map((r) => Math.abs(r - mean)));
      for (const t of table) if (t.bot !== null && (!BOT_RATINGS.includes(t.bot) || Math.abs(t.bot - mean) - near > 1e-9)) this.fault(`${match}: a bot rated ${t.bot} beside people of ${mean}`);
    } else if (people.every((t) => (this.page(t.key!).games < 10) === (this.page(people[0]!.key!).games < 10))) {
      this.sums.push({ sum: after.reduce((s, a, i) => s + a - before[i]!, 0), allowed: table.length / 2 });
    }
    if (table.some((t) => t.absent)) this.absents += 1;
    if (new Set(place).size < place.length) this.ties += 1;
    table.forEach((t, i) => {
      if (t.key === null) return;
      const p = this.page(t.key);
      p.changes.push({ place: place[i]!, of: table.length, rating: after[i]!, change: after[i]! - before[i]!, bots });
      p.rating = after[i]!;
      p.best = Math.max(p.best, p.rating);
      p.games += 1;
      if (place[i] === 1) p.wins += 1;
    });
  }

  /** The page the server shows somebody. */
  compare(who: string, key: string, me: Any): void {
    const p = this.page(key);
    const mine = JSON.stringify([p.rating, p.best, p.games, p.wins, p.changes.slice(-50).map((c) => [c.place, c.of, c.rating, c.change, c.bots])]);
    const theirs = JSON.stringify([me.rating, me.best, me.games, me.wins, me.history.map((c: Any) => [c.place, c.of, c.rating, c.change, c.bots ?? 0])]);
    if (mine !== theirs) this.fault(`${who}'s page: expected ${mine}, the server shows ${theirs}`);
  }
}

// ---- a person -------------------------------------------------------------------------------------
let made = 0;
export class Line {
  ws: WebSocket | null = null;
  key: string;
  name: string;
  readonly port: number;
  token: string | null = null;
  me = '';
  code = '';
  room: Any | null = null;
  view: Any | null = null;
  game: Any | null = null;
  ranking: Any | null = null;
  queue: Any | null = null;
  errors: string[] = [];
  heard: ((m: Any) => void)[] = [];
  constructor(port: number, name: string, key = `storm-${++made}-`.padEnd(40, 'k')) {
    this.port = port;
    this.name = name;
    this.key = key;
  }
  get open() { return this.ws?.readyState === WebSocket.OPEN; }
  async connect(): Promise<boolean> {
    if (this.open) return true;
    const ws = new WebSocket(`ws://127.0.0.1:${this.port}/ws`);
    this.ws = ws;
    ws.on('message', (d) => { if (this.ws === ws) this.hear(JSON.parse(String(d))); });
    ws.on('error', () => {});
    const ok = await new Promise<boolean>((r) => { ws.once('open', () => r(true)); ws.once('close', () => r(false)); });
    return ok;
  }
  send(m: Any): void { if (this.open) this.ws!.send(JSON.stringify(m)); }
  /** The line is gone, without a word. */
  cut(): void { this.ws?.terminate(); this.ws = null; }
  private hear(m: Any): void {
    if (m.t === 'ping') this.send({ t: 'pong' });
    if (m.t === 'joined') { this.token = m.token; this.me = m.playerId; this.code = m.code; this.queue = null; }
    if (m.t === 'left') { this.token = null; this.room = this.view = this.game = null; }
    if (m.t === 'room') this.room = m.room;
    if (m.t === 'game') { this.view = m.view; this.game = m; }
    if (m.t === 'ranking') this.ranking = m;
    if (m.t === 'queue') this.queue = m.others === null ? null : m;
    if (m.t === 'error') this.errors.push(m.code);
    for (const f of [...this.heard]) f(m);
  }
  /** Until something is so, or false after `ms` of the game's time. */
  until(what: () => boolean, ms = 60_000): Promise<boolean> {
    if (what()) return Promise.resolve(true);
    return new Promise((r) => {
      const done = (ok: boolean) => { clearTimeout(t); this.heard = this.heard.filter((f) => f !== look); r(ok); };
      const look = () => { if (what()) done(true); };
      const t = setTimeout(() => done(false), ms / WARP);
      this.heard.push(look);
    });
  }
  async rank(): Promise<Any | null> {
    this.ranking = null;
    this.send({ t: 'ranking', key: this.key });
    await this.until(() => this.ranking !== null, 20_000);
    return this.ranking;
  }
  find(): void { this.send({ t: 'queue', key: this.key, name: this.name }); }
  get myTurn() { return !!this.view && this.view.currentPlayer === this.me && this.view.phase !== 'gameOver' && this.view.phase !== 'roundOver'; }
  get over() { return this.view?.phase === 'gameOver'; }
  move(rnd: () => number): void {
    const v = this.view!;
    const any = <T,>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]!;
    let action: Any;
    if (v.phase === 'bidding') {
      // Not the one bid that would make the sum come out even, if the rules forbid it.
      const bids = v.players.map((p: Any) => p.bid).filter((b: number | null) => b !== null) as number[];
      const bad = v.config.forbidBidSumEqualsHandSize && bids.length === v.players.length - 1 ? v.handSize - bids.reduce((a, b) => a + b, 0) : -1;
      action = { type: 'bid', bid: any(Array.from({ length: v.handSize + 1 }, (_, i) => i).filter((b) => b !== bad)) };
    } else if (v.phase === 'chooseTrump') action = { type: 'chooseTrump', suit: any(['hearts', 'spades', 'diamonds', 'clubs']) };
    else if (v.phase === 'duel') action = { type: 'callCoin', side: any(['crown', 'cap']) };
    else action = { type: 'play', cardId: any(v.legalCardIds) };
    this.send({ t: 'action', actionId: `a${++made}`, action, ...(this.game?.step ? { step: this.game.step } : {}) });
  }
}

/** The end of a match as one of its people sees it, for the ledger. `standIn`: who was played by a bot just before. */
export function finishOf(line: Line, keys: Map<string, string>, standIn: Set<string>): Finish[] {
  const { room, view } = line;
  return view!.players.map((p: Any): Finish => {
    const bot = room!.players.find((x: Any) => x.id === p.id).bot ? room!.ranked.ratings[p.id] : null;
    return { id: p.id, key: bot === null ? (keys.get(p.id) ?? null) : null, bot, score: p.score, absent: standIn.has(p.id) };
  });
}

// ---- the storm --------------------------------------------------------------------------------------
type Plan = { kind: string; round: number; away: number; how: 'leave' | 'cut'; done: boolean };
const KINDS: [string, number][] = [['steady', 40], ['gone', 12], ['returns', 14], ['flaps', 8], ['idle', 10], ['lastcard', 12], ['noisy', 4]];

async function storm(): Promise<void> {
  const rnd = random(SEED);
  const server = new Server(PORT);
  await server.start();
  const ledger = new Ledger();
  const keys = new Map<string, string>();
  /** By player id: whether a bot is playing for them, as last told before the end. */
  const standIns = new Map<string, boolean>();
  /** What must be so at the end, whatever the server says: who left for good before the last round, and who never moved away. */
  const must = new Map<string, boolean>();
  /** A bot took over when the last card had been played and only the coin was left: they count as away only if a bot had also played for them in the last round. */
  const coinOnly = new Set<string>();
  let onlyTheCoin = 0;
  const absent = (id: string, standIn: boolean) => {
    if (!standIn || !coinOnly.has(id)) return standIn;
    const r = server.file('rooms')?.rooms.find((x: Any) => x.seats.some((s: Any) => s.id === id));
    const played = r.seats.find((s: Any) => s.id === id).botRounds.includes(10);
    if (!played) onlyTheCoin += 1;
    return played;
  };
  const kinds: Record<string, number> = {};
  const waits: { ms: number; cuts: number; all: number }[] = [];
  const turns: { ms: number; what: string }[] = [];
  let down = false;
  let finish = false;
  const NAMES = ['Sam', 'sam', 'Sam 2', 'Ana', 'Ana', 'Ben', 'A name of 20 letters', '👩‍👩‍👧‍👦 Kim', 'Bot', 'Gnome Gus'];

  /** Matches that nobody saw end, read from the server's own file: all that are over, oldest first, before anything newer is worked out. */
  const fromFile = (except = '') => {
    for (const r of server.file('rooms')?.rooms ?? []) if (r.ranked?.results && r.gameId !== except && !ledger.matches.has(r.gameId)) enter(r);
  };
  const enter = (r: Any) => {
    const table = r.seats.map((s: Any): Finish => ({ id: s.id, key: keys.get(s.id) ?? null, bot: s.bot ? r.ranked.ratings[s.id] : null, score: r.game.scores[s.id], absent: absent(s.id, s.standIn) }));
    for (const s of table) if (must.has(s.id) && must.get(s.id) !== s.absent) ledger.fault(`${r.code}: ${s.id} should ${must.get(s.id) ? '' : 'not '}be last for being away`);
    ledger.settle(r.gameId, table, r.game.duel?.winner ?? null, r.ranked.results);
  };

  async function live(n: number): Promise<void> {
    const mine = random(SEED * 1000 + n);
    const chance = (p: number) => mine() < p;
    const line = new Line(PORT, NAMES[Math.floor(mine() * NAMES.length)]!);
    const codes = new Set<string>();
    let plan: Plan | null = null;
    let stepAt = { key: '', at: 0, who: '' };
    line.heard.push((m) => {
      if (m.t === 'joined') {
        keys.set(m.playerId, line.key);
        codes.add(m.code);
      }
      if (m.t === 'room' && m.room.ranked && !m.room.ranked.results && !line.over) for (const p of m.room.players) { if (p.standIn && !standIns.get(p.id) && line.view?.phase === 'duel') coinOnly.add(p.id); standIns.set(p.id, p.standIn); }
      if (m.t === 'game' && m.view) {
        const t = gameNow();
        if (stepAt.key && stepAt.key !== m.step && t - stepAt.at > 20_000) turns.push({ ms: t - stepAt.at, what: stepAt.who });
        if (stepAt.key !== m.step) stepAt = { key: m.step, at: t, who: `${line.code} ${m.step}` };
      }
      if (m.t === 'room' && m.room.ranked?.results && line.over) {
        if (!ledger.matches.has(line.game!.gameId)) fromFile(line.game!.gameId);
        const standIn = new Set(m.room.players.filter((p: Any) => absent(p.id, standIns.get(p.id) ?? false)).map((p: Any) => p.id as string));
        for (const p of m.room.players) if (must.has(p.id) && must.get(p.id) !== standIn.has(p.id)) ledger.fault(`${line.code}: ${p.name} should ${must.get(p.id) ? '' : 'not '}be last for being away`);
        ledger.settle(line.game!.gameId, finishOf(line, keys, standIn), line.view!.duel?.winner ?? null, m.room.ranked.results);
      }
    });
    const back = async () => {
      while (!(await line.connect())) await pause(1000 + mine() * 2000);
      stepAt.key = '';
    };
    const sitDown = async () => {
      await back();
      line.view = null;
      if (!line.token) return line.find();
      line.send({ t: 'resume', token: line.token });
      await line.until(() => line.view !== null || line.token === null, 20_000);
      if (!line.token) line.find();
    };
    while (!finish) {
      // 1. Look for a match. Some give up, some lose their line, and look again.
      await back();
      const began = gameNow();
      let since = began;
      let cuts = 0;
      line.find();
      while (!line.token && !finish) {
        if (await line.until(() => line.token !== null || !line.open, 5000 + mine() * 60_000)) {
          if (line.token) break;
          cuts += 1; await back(); since = gameNow(); line.find();
          continue;
        }
        if (chance(0.15)) { line.send({ t: 'unqueue' }); line.find(); cuts += 1; since = gameNow(); }
        else if (chance(0.1)) { line.cut(); }
        else if (chance(0.1)) { line.find(); }
        if (gameNow() - since > 130_000) ledger.fault(`somebody has waited ${Math.round((gameNow() - since) / 1000)} s in the queue: ${JSON.stringify(line.queue)}`);
      }
      if (finish) break;
      waits.push({ ms: gameNow() - since, cuts, all: gameNow() - began });

      // 2. Play it, each in their own way.
      let x = mine() * 100;
      const kind = KINDS.find(([, w]) => (x -= w) < 0)![0];
      kinds[kind] = (kinds[kind] ?? 0) + 1;
      plan = { kind, round: 1 + Math.floor(mine() * 10), away: 1000 + mine() ** 2 * 200_000, how: chance(0.5) ? 'leave' : 'cut', done: false };
      let lost = 0;
      if (kind === 'steady' && !CRASH) must.set(line.me, false);
      for (;;) {
        if (!line.open) {
          await sitDown();
          if (!line.token) { await line.until(() => line.token !== null, 5000); if (!line.token && ++lost > 3) break; continue; }
        }
        if (line.over && line.room?.ranked?.results) break;
        const v = line.view;
        if (!v) { await line.until(() => line.view !== null || !line.open, 5000); continue; }
        const goAway = async (ms: number) => {
          if (plan!.how === 'leave') { line.send({ t: 'leave' }); await line.until(() => line.token === null, 5000); if (chance(0.5)) line.cut(); }
          else line.cut();
          line.view = null;
          await pause(ms);
        };
        const last = v.round === 10 && v.phase === 'playing' && v.hand.length === 1;
        if (plan.kind === 'gone' && !plan.done && v.round >= plan.round && (line.myTurn || chance(0.3))) {
          plan.done = true;
          if (v.round < 10) must.set(line.me, true);
          await goAway(0);
          // Away until the others are finished.
          for (;;) { await pause(20_000); await back(); const r = await line.rank(); if (r && !r.inMatch) break; if (chance(0.3)) line.cut(); }
          line.token = null;
          break;
        }
        if (plan.kind === 'returns' && !plan.done && v.round >= plan.round) { plan.done = true; await goAway(plan.away); await sitDown(); continue; }
        if (plan.kind === 'lastcard' && !plan.done && last && line.myTurn) { plan.done = true; await goAway([0, 5000, 16_000, 40_000, 90_000][Math.floor(mine() * 5)]!); await sitDown(); continue; }
        if (plan.kind === 'flaps' && line.myTurn && chance(0.2)) { line.cut(); continue; }
        if (plan.kind === 'noisy' && chance(0.1)) line.send([{ t: 'back' }, { t: 'queue', key: line.key, name: line.name }, { t: 'unqueue' }, { t: 'backToLobby' }, { t: 'start' }, { t: 'botFor', playerId: line.me }, { t: 'join', code: line.code, name: line.name }][Math.floor(mine() * 7)]!);
        if (line.myTurn) {
          if (plan.kind === 'idle' && chance(0.12)) {
            const at = line.game!.step;
            await line.until(() => line.game?.step !== at || !line.open, chance(0.3) ? 44_000 : 100_000);
            if (chance(0.5)) line.send({ t: 'back' });
            continue;
          }
          const at = line.game!.step;
          line.move(mine);
          await line.until(() => line.game?.step !== at || !line.open || !line.token, 3000);
          continue;
        }
        const at = line.game!.step;
        await line.until(() => (line.game?.step !== at) || !line.open || line.myTurn || (line.over && !!line.room?.ranked?.results), 3000);
      }

      // 3. What the server says about them now.
      if (line.token) { line.send({ t: 'leave' }); await line.until(() => line.token === null, 10_000); line.token = null; }
      // "Over" is on the disk a moment before "rated", and a file that is being read can't be replaced: up to ten seconds.
      for (let i = 0; i < 100; i++) {
        const mine = (server.file('rooms')?.rooms ?? []).filter((x: Any) => codes.has(x.code));
        if (mine.every((x: Any) => x.ranked?.results || x.game?.phase !== 'gameOver')) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      fromFile();
      codes.clear();
      await back();
      const r = await line.rank();
      if (r && !r.inMatch) ledger.compare(line.name, line.key, r.me);
      if (chance(0.3)) await pause(mine() * 300_000);
    }
    line.cut();
  }

  let restarts = 0;
  const crasher = CRASH ? (async () => {
    while (!finish) {
      await new Promise((r) => setTimeout(r, CRASH * 1000 * (0.5 + rnd())));
      if (finish) break;
      down = true;
      await server.kill();
      await new Promise((r) => setTimeout(r, rnd() * 300));
      await server.start();
      down = false;
      restarts += 1;
    }
  })() : null;
  const started = Date.now();
  const all = Array.from({ length: PEOPLE }, (_, i) => live(i));
  let shown = 0;
  while (ledger.matches.size < MATCHES && Date.now() - started < 20 * 60_000) {
    await new Promise((r) => setTimeout(r, 500));
    if (Date.now() - shown > 15_000) { shown = Date.now(); console.log(`${Math.round((shown - started) / 1000)} s: ${ledger.matches.size} matches, ${ledger.faults.length} faults`); }
    if (!down && server.proc && server.proc.exitCode !== null) { ledger.fault('the server ended by itself'); break; }
  }
  finish = true;
  await crasher;
  await Promise.race([Promise.all(all), new Promise((r) => setTimeout(r, 15_000))]);
  // The book on the disk: nobody in it twice, nobody missing.
  const book = server.file('ratings')!.players as Any[];
  if (new Set(book.map((p) => p.id)).size !== book.length) ledger.fault('somebody is in the book twice');
  await server.kill();

  const top = (xs: number[]) => (xs.length ? Math.round(Math.max(...xs) / 1000) : 0);
  const errors = server.log.match(/error (in|handling)[^\n]*|bot move failed[^\n]*|damaged[^\n]*|could not (?!save rooms)[^\n]*/g) ?? [];
  console.log(JSON.stringify({
    matches: ledger.matches.size, withBots: ledger.withBots, withSomebodyAbsent: ledger.absents, withSharedPlaces: ledger.ties, awayOnlyForTheCoin: onlyTheCoin, restarts, seconds: Math.round((Date.now() - started) / 1000), kinds,
    sums: { matches: ledger.sums.length, largest: Math.max(0, ...ledger.sums.map((s) => Math.abs(s.sum))), tooLarge: ledger.sums.filter((s) => Math.abs(s.sum) > s.allowed).length },
    queue: { waits: waits.length, longestS: top(waits.map((w) => w.ms)), longestWithBreaksS: top(waits.map((w) => w.all)) },
    turn: { over20s: turns.length, over60s: turns.filter((t) => t.ms > 60_000).length, longestS: top(turns.map((t) => t.ms)), what: turns.sort((a, b) => b.ms - a.ms).slice(0, 5).map((t) => `${Math.round(t.ms / 1000)} s ${t.what}`) },
    serverErrors: errors.slice(0, 10), files: dirname(server.rooms), faults: ledger.faults.length,
  }, null, 1));
  for (const f of ledger.faults.slice(5, 20)) console.log(`FAULT ${f}`);
  process.exit(ledger.faults.length || errors.length ? 1 : 0);
}

if (import.meta.main) await storm();
