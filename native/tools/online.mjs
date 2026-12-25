// The C# version online, against the real server on this computer: starts it, lets the test program sit down at several
// tables with players who speak like the browser, and pulls the plug in the middle of the games.
//   node native/tools/online.mjs            (after: dotnet build -c Release native/Tests)
//   node native/tools/online.mjs --game PROGRAM [--shots FOLDER]     the same for the game itself: its robot visits the
//                                                                    online pages (Tests/robot-online.txt), and at
//                                                                    "again" the program is closed and started anew
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chooseBotMove } from '../../packages/game-engine/src/index.ts';
import { startServer } from '../../e2e/server.ts';

const port = await new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => done(p)); }); });
const server = await startServer(port);
const url = server.url.replace(/^http/, 'ws') + '/ws';
let wrong = 0;
let ended = false;
const rename = new Map();

/** Somebody in a browser: joins, is ready at once, plays like a bot, and comes back when the line is lost. */
function browser(code, name) {
  let token = null;
  let id = null;
  let done = '';
  let refused = false;
  const called = name;
  const open = () => {
    const ws = new WebSocket(url);
    const say = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
    done = '';
    ws.onopen = () => say(token ? { t: 'resume', token } : { t: 'join', code, name });
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === 'joined') token = m.token;
      if (m.t === 'ping') say({ t: 'pong' });
      if (m.t === 'error') { refused = true; wrong++; console.log(`WRONG the browser at ${code} was refused: ${m.message}`); }
      const mine = m.t === 'joined' ? (id = m.playerId) : id;
      if (m.t === 'room' && m.room.status === 'lobby' && m.room.players.some((p) => p.id === mine && !p.ready && !p.nameTaken)) say({ t: 'ready', ready: true });
      if (m.t !== 'game' || !m.view || refused) return;
      const v = m.view;
      const now = JSON.stringify([v.round, v.phase, v.players.map((p) => [p.bid, p.tricksWon]), v.currentTrick.length, v.adjust?.index, v.duel]);
      if (v.currentPlayer !== v.you || now === done) return;
      done = now;
      say({ t: 'action', actionId: `${Math.random()}`, action: chooseBotMove(v, 'medium', { rng: Math.random }) });
    };
    rename.set(called, (to) => { name = to; say({ t: 'rename', name }); });
    // Node 22 says only "error" when a try to connect fails, newer ones say "close" as well.
    let gone = false;
    ws.onclose = ws.onerror = () => { if (!gone && !ended) setTimeout(open, 200); gone = true; };
  };
  open();
}

const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);
const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const stdio = ['ignore', 'pipe', 'inherit'];
// The game gets a save file of its own, never yours.
const env = { ...process.env, JESTERS_GAMBIT_DATA: mkdtempSync(join(tmpdir(), 'jg-online-')) };
const runs = arg('--game')
  ? readFileSync(here('../Tests/robot-online.txt'), 'utf8').replaceAll('SERVER', server.url).split(/^again$/m).map((script) => () => spawn(arg('--game'), ['--size', '1366x768', '--robot', script, '--shots', arg('--shots') ?? '.'], { stdio, env }))
  : [() => spawn('dotnet', [here('../Tests/bin/Release/net8.0/JestersGambit.Tests.dll'), '--online', server.url], { stdio })];
let code = 0;
for (const run of runs) {
  const tests = run();
  const late = setTimeout(() => { console.log('WRONG it took more than two minutes'); wrong++; tests.kill(); }, 120_000);
  for await (const line of createInterface({ input: tests.stdout })) {
    const [word, ...rest] = line.split(' ');
    if (word === 'sit') browser(rest[0], rest[1]);
    else if (word === 'rename') rename.get(rest[0])(rest[1]);
    else if (word === 'crash') { await server.crash(); setTimeout(() => server.restart(), Number(rest[0] ?? 700)); }
    else console.log(line);
  }
  code = tests.exitCode ?? (await new Promise((r) => tests.once('exit', r)));
  clearTimeout(late);
  if (code !== 0) break;
}
ended = true;
await server.stop();
process.exit(wrong || code !== 0 ? 1 : 0);
