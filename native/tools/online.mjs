// The C# version online, against the real server on this computer: starts it, lets the test program sit down at several
// tables with players who speak like the browser, and pulls the plug in the middle of the games.
//   node native/tools/online.mjs            (after: dotnet build -c Release native/Tests)
//   node native/tools/online.mjs --game PROGRAM [--shots FOLDER] [--only SCRIPT]     the same for the game itself: its robot visits the
//                                                                    online pages (Tests/robot-online.txt) and plays
//                                                                    ranked (Tests/robot-ranked.txt), and at "again"
//                                                                    the program is closed and started anew
// Friends and ranked play have a server each. Bots fill a ranked table after a few seconds instead of two minutes.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chooseBotMove } from '../../packages/game-engine/src/index.ts';
import { startServer } from '../../e2e/server.ts';

process.env.RANKED_BOTS_AFTER_MS = '5000'; // the servers inherit it
let next = Number(process.env.E2E_PORT ?? 0); // any that is free, or from here on
const freePort = () => next ? next++ : new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); }); });
let wrong = 0;
let ended = false;
const rename = new Map();

/** Somebody in a browser: joins the room (without a code: looks for a ranked match), is ready at once, plays like a bot, and comes back when the line is lost. */
function browser(server, code, name) {
  const url = server.url.replace(/^http/, 'ws') + '/ws';
  const key = randomBytes(24).toString('hex');
  let token = null;
  let id = null;
  let done = '';
  let refused = false;
  const called = name;
  const open = () => {
    const ws = new WebSocket(url);
    const say = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
    done = '';
    ws.onopen = () => say(token ? { t: 'resume', token } : code ? { t: 'join', code, name } : { t: 'queue', key, name });
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === 'joined') token = m.token;
      if (m.t === 'ping') say({ t: 'pong' });
      if (m.t === 'error') { refused = true; wrong++; console.log(`WRONG the browser at ${code ?? 'a ranked table'} was refused: ${m.message}`); }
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
const game = (script, address) => readFileSync(here(`../Tests/${script}`), 'utf8').replaceAll('SERVER', address).split(/^again$/m)
  .map((part) => () => spawn(arg('--game'), ['--size', '1366x768', '--robot', part, '--shots', arg('--shots') ?? '.'], { stdio, env }));
const tests = (what, address) => [() => spawn('dotnet', [here('../Tests/bin/Release/net8.0/JestersGambit.Tests.dll'), what, address], { stdio })];

/** The running matches end after this many rounds, with scores far apart: a tie would mean a dice duel of any length (as in e2e/rankedbots.spec.ts). */
async function shorten(server, rounds) {
  await server.crash();
  const saved = JSON.parse(readFileSync(server.roomsFile, 'utf8'));
  for (const { game } of saved.rooms) {
    game.config.rounds = rounds;
    Object.keys(game.scores).forEach((id, i) => (game.scores[id] = 100 * i));
  }
  writeFileSync(server.roomsFile, JSON.stringify(saved));
  await server.restart();
}

/** One server and the programs that visit it, one after the other. */
async function visit(runs, minutes) {
  const server = await startServer(await freePort());
  for (const run of runs(server.url)) {
    const program = run();
    const late = setTimeout(() => { console.log(`WRONG it took more than ${minutes} minutes`); wrong++; program.kill(); }, minutes * 60_000);
    for await (const line of createInterface({ input: program.stdout })) {
      const [word, ...rest] = line.trimEnd().split(' ');
      if (word === 'sit') browser(server, rest[0], rest[1]);
      else if (word === 'rank') browser(server, null, rest[0]);
      else if (word === 'rename') rename.get(rest[0])(rest[1]);
      else if (word === 'crash') { await server.crash(); setTimeout(() => server.restart(), Number(rest[0] ?? 700)); }
      else if (word === 'shorten') await shorten(server, Number(rest[0]));
      else console.log(line);
    }
    const code = program.exitCode ?? (await new Promise((r) => program.once('exit', r)));
    clearTimeout(late);
    if (code !== 0) { wrong++; break; }
  }
  return server;
}
let servers;
const scripts = [['robot-online.txt', 2], ['robot-ranked.txt', 5]].filter(([name]) => !arg('--only') || name === arg('--only'));
if (arg('--game')) { servers = []; for (const [name, minutes] of scripts) servers.push(await visit((at) => game(name, at), minutes)); }
else servers = await Promise.all([visit((at) => tests('--online', at), 2), visit((at) => tests('--ranked', at), 4)]);
ended = true;
for (const s of servers) await s.stop();
process.exit(wrong ? 1 : 0);
