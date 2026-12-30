// The world with real lines: the server in a process of its own on 127.0.0.1, a WebSocket for every page (see world.ts).
import { fork } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import type { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { WebSocket } from 'ws';
import { WS_PATH } from '@wizard/shared-types';
import type { Inside } from './count.ts';
import type { Note, World } from './world.ts';

export async function socketWorld(opts: { seed: number; fault: Note; speed: number; port: number; log?: (m: string) => void; oracle?: boolean; dir?: string }): Promise<World & { dir: string }> {
  const { speed, port } = opts;
  const dir = opts.dir ?? mkdtempSync(join(tmpdir(), 'jg-storm-'));
  const from = performance.now();
  const now = () => (performance.now() - from) * speed;
  let child: ChildProcess;
  const asks = new Map<number, (i: Inside) => void>();
  let n = 0;
  /** Moments in which this process or the server stood still because the computer had too much to do (real ms). */
  let lags: { at: number; ms: number }[] = [];
  const late = (ms: number) => { lags = [...lags.filter((l) => performance.now() - l.at < 8000), { at: performance.now(), ms }]; };
  let last = performance.now();
  const pulse = setInterval(() => { const t = performance.now(); if (t - last > 90) late(t - last - 50); last = t; }, 50);
  let wanted = true;
  const start = () => new Promise<void>((up, failed) => {
    child = fork(resolve(import.meta.dirname, 'child.ts'), [], {
      execArgv: ['--expose-gc'],
      env: { ...process.env, PORT: String(port), STORM_DIR: dir, STORM_SPEED: String(speed), STORM_ORACLE: opts.oracle === false ? '0' : '1' },
    });
    const mine = child;
    mine.on('message', (m: { up?: true; fault?: [string, string]; ask?: number; inside?: Inside; lag?: number }) => {
      if (m.lag) late(m.lag);
      if (m.up) up();
      if (m.fault) opts.fault(...m.fault);
      if (m.inside) { asks.get(m.ask!)?.(m.inside); asks.delete(m.ask!); }
    });
    mine.on('exit', (code, signal) => { if (mine === child && wanted) opts.fault('the server ended by itself', String(code ?? signal)); failed(new Error(`the server did not start (${code ?? signal})`)); });
  });
  if (await fetch(`http://127.0.0.1:${port}/health`).then(() => true, () => false)) throw new Error(`port ${port} is taken`);
  await start();
  return {
    dir, now,
    get slack() { return 400 + speed * (60 + lags.reduce((a, l) => a + l.ms, 0)); },
    after(ms, fn) {
      const t = setTimeout(fn, Math.max(0, ms) / speed);
      return () => clearTimeout(t);
    },
    dial(ears) {
      const ws = new WebSocket(`ws://127.0.0.1:${port}${WS_PATH}`);
      const wire = () => (ws as unknown as { _socket: Socket | null })._socket;
      let over = false;
      let frozen = false;
      let held: string[] = [];
      ws.on('open', () => ears.open());
      ws.on('message', (d) => { if (!over) ears.message(String(d)); });
      ws.on('close', () => { if (!over) { over = true; ears.closed(); } });
      ws.on('error', () => {});
      return {
        send(raw) { if (frozen) held.push(raw); else if (ws.readyState === WebSocket.OPEN) ws.send(raw); },
        close() { over = true; ws.close(); },
        cut() { over = true; if (wire()) wire()!.resetAndDestroy(); else ws.terminate(); },
        // Reads nothing any more, so it doesn't answer the server's pings either.
        freeze() { frozen = true; wire()?.pause(); },
        thaw() { frozen = false; wire()?.resume(); for (const raw of held) if (ws.readyState === WebSocket.OPEN) ws.send(raw); held = []; },
      };
    },
    restart(kind) {
      wanted = false;
      const gone = new Promise((r) => child.once('exit', r));
      if (kind === 'kill') child.kill('SIGKILL'); else child.send({ stop: true });
      void gone.then(() => new Promise((r) => setTimeout(r, 1500 / speed))).then(() => { wanted = true; return start(); }).catch((e: Error) => opts.fault('the server does not start again', e.message));
    },
    inside: () => new Promise((done, failed) => {
      const k = ++n;
      asks.set(k, done);
      if (!child.connected) { failed(new Error('the server is down')); return; }
      child.send({ ask: k });
      setTimeout(() => { if (asks.delete(k)) failed(new Error('the server does not answer')); }, 10_000);
    }),
    run: (until) => new Promise((r) => setTimeout(r, Math.max(0, until - now()) / speed)),
    async end() {
      wanted = false;
      clearInterval(pulse);
      const gone = new Promise((r) => child.once('exit', r));
      child.send({ stop: true });
      await gone;
    },
  };
}
