// Starts the real game server (the same entry point as `npm start`) on its own port and rooms file.
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ENTRY = resolve(import.meta.dirname, '../apps/server/src/index.ts');

export type TestServer = {
  url: string;
  /** Where it saves its rooms; a test may change them while the server is down. */
  roomsFile: string;
  /** Kills the process at once, like a crash: nothing gets a chance to save. */
  crash(): Promise<void>;
  /** Starts the server again on the same port with the same rooms file. */
  restart(): Promise<void>;
  stop(): Promise<void>;
};

export async function startServer(port: number): Promise<TestServer> {
  const roomsFile = join(mkdtempSync(join(tmpdir(), 'jg-e2e-')), 'rooms.json');
  const url = `http://127.0.0.1:${port}`;
  let proc: ChildProcess | null = null;

  const launch = async () => {
    // Another server there would answer as well, with another version of the game, and the tests would try that one.
    if (await fetch(`${url}/health`).then(() => true, () => false)) throw new Error(`port ${port} is taken: choose another one with E2E_PORT`);
    proc = spawn(process.execPath, [ENTRY], {
      env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', ROOMS_FILE: roomsFile },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let log = '';
    proc.stdout?.on('data', (d) => (log += d));
    proc.stderr?.on('data', (d) => (log += d));
    const mine = proc;
    mine.once('exit', (code, signal) => { if (proc === mine) console.error(`The game server ended by itself (${code ?? signal}):\n${log.slice(-4000)}`); });
    for (let i = 0; i < 100; i++) {
      try {
        if ((await fetch(`${url}/health`)).ok) return;
      } catch {
        // not up yet
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`server did not start:\n${log}`);
  };
  const kill = async () => {
    const p = proc;
    proc = null;
    if (!p || p.exitCode !== null) return;
    const exited = new Promise((r) => p.once('exit', r));
    p.kill('SIGKILL');
    await exited;
  };

  await launch();
  return { url, roomsFile, crash: kill, restart: launch, stop: kill };
}
