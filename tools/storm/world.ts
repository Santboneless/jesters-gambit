// The two worlds a storm (storm.ts) can happen in. Both speak of the game's own time, in ms:
//   memory   the rooms alone, without a network: an hour takes a minute, and the same seed gives the same hour, move by move
//   sockets  the real server in a process of its own, with real lines, a real file and a clock that may run faster (server.ts)
import { randomBytes, randomInt } from 'node:crypto';
import crypto from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import { createRng } from '@wizard/game-engine';
import type { ServerMessage } from '@wizard/shared-types';
import { RoomManager } from '../../apps/server/src/rooms.ts';
import type { Client, RoomSnapshot } from '../../apps/server/src/rooms.ts';
import { BEATS_UNANSWERED, BEAT_MS } from '../../apps/server/src/server.ts';
import { insideOf } from './count.ts';
import type { Inside } from './count.ts';
import { watchRooms } from './oracle.ts';
import { firstDifference } from './storm.ts';

/** What somebody hears on a line. */
export type Ears = { open(): void; message(raw: string): void; closed(): void };
export type Line = {
  send(raw: string): void;
  /** Hangs up. */
  close(): void;
  /** The line is gone, and the server hears of it at once. */
  cut(): void;
  /** Nothing gets through any more, in either direction, and nobody is told. */
  freeze(): void;
  /** What was held up comes now, if the server hasn't given the line up. */
  thaw(): void;
};
export type World = {
  /** Game time in ms. */
  now(): number;
  after(ms: number, fn: () => void): () => void;
  dial(ears: Ears): Line;
  /** `kill`: like a crash, nothing gets a chance to save. `soft`: as when a host redeploys. Lines break; it is back after a moment. */
  restart(kind: 'kill' | 'soft'): void;
  /** How far answers may be late in this world (game time). */
  slack: number;
  inside(): Promise<Inside>;
  /** Until this time has come. */
  run(until: number): Promise<void>;
  end(): Promise<void>;
};

/** From now on everything random is the same every time (the server asks node:crypto). */
export function fixChance(seed: number): void {
  const rng = createRng(seed);
  Math.random = rng;
  const c = crypto as unknown as { randomInt: unknown; randomBytes: unknown };
  c.randomInt = (a: number, b?: number) => (b === undefined ? Math.floor(rng() * a) : a + Math.floor(rng() * (b - a)));
  c.randomBytes = (n: number) => Buffer.from(Array.from({ length: n }, () => Math.floor(rng() * 256)));
  syncBuiltinESMExports();
  void randomInt; void randomBytes;
}

type Due = { at: number; n: number; fn: () => void; off: boolean };
/** What comes next, soonest first. */
class Agenda {
  private heap: Due[] = [];
  private n = 0;
  private less(a: Due, b: Due) { return a.at < b.at || (a.at === b.at && a.n < b.n); }
  add(at: number, fn: () => void): Due {
    const d = { at, n: this.n++, fn, off: false };
    const h = this.heap;
    let i = h.push(d) - 1;
    for (let p; i > 0 && this.less(d, h[(p = (i - 1) >> 1)]!); i = p) { h[i] = h[p]!; h[p] = d; }
    return d;
  }
  get next(): Due | undefined { return this.heap[0]; }
  take(): Due {
    const h = this.heap;
    const top = h[0]!;
    const last = h.pop()!;
    if (h.length) {
      h[0] = last;
      for (let i = 0; ;) {
        let c = 2 * i + 1;
        if (c >= h.length) break;
        if (c + 1 < h.length && this.less(h[c + 1]!, h[c]!)) c++;
        if (!this.less(h[c]!, last)) break;
        h[i] = h[c]!; h[c] = last; i = c;
      }
    }
    return top;
  }
}

export type Note = (kind: string, detail: string) => void;

/** The rooms alone. `lossMs`: a crash forgets what happened in the last moments, as with the file. */
export function memoryWorld(opts: { seed: number; fault: Note; log?: (m: string) => void; lossMs?: number }): World {
  fixChance(opts.seed);
  const rng = createRng(opts.seed ^ 0x5bd1e995);
  const agenda = new Agenda();
  let clock = 1_800_000_000_000;
  const t0 = clock;
  const after = (ms: number, fn: () => void) => {
    const d = agenda.add(clock + Math.max(0, ms), fn);
    return () => { d.off = true; };
  };
  type Wire = { client: Client; up: number; down: number; frozen: boolean; held: (() => void)[]; dead: boolean; silent: number; ears: Ears };
  const wires = new Set<Wire>();
  let life = 0;
  let up = false;
  let timers = 0;
  let mgr: RoomManager;
  let saved = '[]';
  let saving = false;
  const save = () => { saved = JSON.stringify(mgr.snapshot()); };
  const guarded = (what: string, fn: () => void) => {
    try { fn(); } catch (e) { opts.fault('the server threw', `${what}: ${(e as Error).stack}`); }
  };
  const start = () => {
    const mine = ++life;
    mgr = new RoomManager({
      now: () => clock,
      log: opts.log,
      schedule: (fn, ms) => {
        timers++;
        let done = false;
        const off = after(ms, () => { if (done || mine !== life) return; done = true; timers--; guarded('a timer', fn); });
        return () => { if (!done && mine === life) timers--; done = true; off(); };
      },
      onChange: () => {
        if (saving) return;
        saving = true;
        after(rng() * (opts.lossMs ?? 50), () => { saving = false; if (mine === life && up) save(); });
      },
      onGameOver: save,
    });
    watchRooms(mgr, opts.fault);
    const raw = JSON.parse(saved) as RoomSnapshot[];
    const damaged = mgr.restore(JSON.parse(saved) as RoomSnapshot[]);
    if (damaged.length) opts.fault('a room does not come back', damaged.map((r) => r.code).join());
    // What was saved is what is there.
    const sorted = (_: string, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x);
    const plain = (rooms: RoomSnapshot[]) => rooms.map((r) => JSON.stringify({ ...r, emptyMs: 0 }, sorted));
    const [was, is] = [plain(raw), plain(mgr.snapshot())];
    was.forEach((r, i) => { if (r !== is[i]) opts.fault('a room comes back changed', firstDifference(r, is[i] ?? '')); });
    up = true;
    let beats = 0;
    const beat = () => {
      if (mine !== life) return;
      const word = ++beats % 5 === 0;
      for (const w of [...wires]) {
        if (w.silent >= BEATS_UNANSWERED) { drop(w); continue; }
        w.silent++;
        if (word) w.client.send({ t: 'ping' });
        if (!w.frozen) after(40, () => { if (!w.frozen) w.silent = 0; });
      }
      after(BEAT_MS, beat);
    };
    after(BEAT_MS, beat);
    const sweep = () => { if (mine === life) { guarded('the sweeper', () => mgr.sweep()); after(10_000, sweep); } };
    after(10_000, sweep);
  };
  /** The server's end of the line closes; the other end hears of it unless nothing gets through. */
  const drop = (w: Wire, tell = true) => {
    if (!wires.delete(w)) return;
    if (up) guarded('disconnect', () => mgr.disconnect(w.client));
    const heard = () => { if (!w.dead) { w.dead = true; w.ears.closed(); } };
    if (tell) w.frozen ? w.held.push(heard) : after(5, heard);
  };
  start();
  return {
    now: () => clock - t0,
    after,
    slack: 400,
    dial(ears) {
      const w: Wire = { up: 0, down: 0, frozen: false, held: [], dead: false, silent: 0, ears, client: {
        send(msg: ServerMessage) {
          const raw = JSON.stringify(msg);
          const hear = () => { if (!w.dead) ears.message(raw); };
          w.down = Math.max(w.down, clock + 5 + rng() * 80);
          after(w.down - clock, () => { if (w.frozen) w.held.push(hear); else hear(); });
        },
      } };
      after(5 + rng() * 60, () => {
        if (w.dead) return;
        if (!up) { w.dead = true; ears.closed(); return; }
        wires.add(w);
        ears.open();
      });
      const arrive = (raw: string) => { if (wires.has(w)) { w.silent = 0; guarded(`handle ${raw.slice(0, 200)}`, () => mgr.handle(w.client, raw)); } };
      return {
        send(raw) {
          if (w.dead) return;
          const go = () => { w.up = Math.max(w.up, clock + 5 + rng() * 80); after(w.up - clock, () => arrive(raw)); };
          if (w.frozen) w.held.push(go); else go();
        },
        // Whatever was sent before still arrives first.
        close() { if (!w.dead) { w.dead = true; after(Math.max(w.up - clock, 0) + 1, () => drop(w, false)); } },
        cut() { if (!w.dead) { w.dead = true; after(1, () => drop(w, false)); } },
        freeze() { w.frozen = true; },
        thaw() { w.frozen = false; const held = w.held; w.held = []; for (const f of held) f(); },
      };
    },
    restart(kind) {
      if (kind === 'soft') save();
      up = false;
      life++;
      timers = 0;
      saving = false;
      for (const w of [...wires]) drop(w);
      after(800 + rng() * 2500, start);
    },
    inside: async () => ({ ...insideOf(mgr), timers }),
    async run(until) {
      while (agenda.next && agenda.next.at - t0 <= until) {
        const d = agenda.take();
        if (d.off) continue;
        clock = Math.max(clock, d.at);
        d.fn();
      }
      clock = Math.max(clock, t0 + until);
    },
    async end() { up = false; life++; },
  };
}
