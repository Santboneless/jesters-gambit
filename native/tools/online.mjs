// The C# version online, against the real server on this computer: starts it, lets the test program sit down at several
// tables with players who speak like the browser, and pulls the plug in the middle of the games.
//   node native/tools/online.mjs            (after: dotnet build -c Release native/Tests)
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { chooseBotMove } from '../../packages/game-engine/src/index.ts';
import { startServer } from '../../e2e/server.ts';

const port = await new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => done(p)); }); });
const server = await startServer(port);
const url = server.url.replace(/^http/, 'ws') + '/ws';
let wrong = 0;
let ended = false;

/** Somebody in a browser: joins, is ready at once, plays like a bot, and comes back when the line is lost. */
function browser(code, name) {
  let token = null;
  let done = '';
  let refused = false;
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
      if (m.t === 'room' && m.room.status === 'lobby' && !m.room.players.find((p) => p.name === name)?.ready) say({ t: 'ready', ready: true });
      if (m.t !== 'game' || !m.view || refused) return;
      const v = m.view;
      const now = JSON.stringify([v.round, v.phase, v.players.map((p) => [p.bid, p.tricksWon]), v.currentTrick.length, v.adjust?.index, v.duel]);
      if (v.currentPlayer !== v.you || now === done) return;
      done = now;
      say({ t: 'action', actionId: `${Math.random()}`, action: chooseBotMove(v, 'medium', { rng: Math.random }) });
    };
    ws.onclose = () => { if (!ended) setTimeout(open, 200); };
  };
  open();
}

const tests = spawn('dotnet', [fileURLToPath(new URL('../Tests/bin/Release/net8.0/JestersGambit.Tests.dll', import.meta.url)), '--online', server.url], { stdio: ['ignore', 'pipe', 'inherit'] });
const late = setTimeout(() => { console.log('WRONG it took more than two minutes'); wrong++; tests.kill(); }, 120_000);
for await (const line of createInterface({ input: tests.stdout })) {
  const [word, ...rest] = line.split(' ');
  if (word === 'sit') browser(rest[0], rest[1]);
  else if (word === 'crash') { await server.crash(); setTimeout(() => server.restart(), 700); }
  else console.log(line);
}
const code = tests.exitCode ?? (await new Promise((r) => tests.once('exit', r)));
ended = true;
clearTimeout(late);
await server.stop();
process.exit(wrong || code !== 0 ? 1 : 0);
