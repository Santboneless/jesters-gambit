// Loaded into the game server before it starts (node --import): all its clocks run WARP times as fast, so that a turn of 45 s
// takes two, and it can be made to stumble while it saves. The server's own code is the one that everybody plays on.
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

const rate = Number(process.env.WARP ?? 1);
if (rate !== 1) {
  const [later, again, date, perf] = [globalThis.setTimeout, globalThis.setInterval, Date.now.bind(Date), performance.now.bind(performance)];
  // The clock on the wall goes on from where it would be if it had always run this fast, so a restart doesn't set it back.
  const epoch = Number(process.env.WARP_FROM ?? date());
  const from = perf();
  Date.now = () => Math.round(epoch + (date() - epoch) * rate);
  performance.now = () => from + (perf() - from) * rate;
  globalThis.setTimeout = (f, ms = 0, ...a) => later(f, ms / rate, ...a);
  globalThis.setInterval = (f, ms = 0, ...a) => again(f, ms / rate, ...a);
}

// STUMBLE=kill-before | kill-after | kill-rooms | locked: what happens around the next time the ratings are saved. A file beside
// them, `ratings.json.stumble`, says when: it is there, or it isn't.
const rename = fs.renameSync;
const flag = process.env.STUMBLE_FLAG;
fs.renameSync = (a, b) => {
  const how = flag && fs.existsSync(flag) ? fs.readFileSync(flag, 'utf8') : '';
  const ratings = String(b).endsWith('ratings.json');
  if (ratings && how === 'locked') throw Object.assign(new Error(`EPERM: operation not permitted, rename '${a}' -> '${b}'`), { code: 'EPERM' });
  if (ratings && how === 'kill-before') process.kill(process.pid, 'SIGKILL');
  rename(a, b);
  if (ratings && how === 'kill-after') process.kill(process.pid, 'SIGKILL');
};
syncBuiltinESMExports();
