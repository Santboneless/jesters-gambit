// A few minutes of storm (tools/storm): 12 tables, lost and frozen lines, reloads, two windows, sleepers, removals, nonsense, and a
// server that stops in the middle. An hour of it, or the same with real lines: node tools/storm/run.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Storm } from '../../../tools/storm/storm.ts';
import { memoryWorld } from '../../../tools/storm/world.ts';

test('a storm at 12 tables: the same picture for everybody, nothing hidden shows, nobody is stuck, and nothing is left', async () => {
  let storm: Storm;
  const world = memoryWorld({ seed: 27, fault: (kind, detail) => storm.fault(kind, detail, 'server') });
  storm = new Storm(world, { seed: 27, tables: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 4, 5], ms: 5 * 60_000, restartEvery: 60_000 });
  await storm.run();
  await world.run(world.now() + 31.5 * 60_000);
  const left = await world.inside();
  await world.end();
  const { faults, count, answersMs } = storm.report();
  assert.deepEqual(faults, {});
  assert.deepEqual({ rooms: left.rooms, tokens: left.tokens, lines: left.lines, seated: left.seated, timers: left.timers }, { rooms: 0, tokens: 0, lines: 0, seated: 0, timers: 0 });
  // The storm really blew: otherwise it proves nothing.
  assert.ok(answersMs.n > 200 && count.lost > 5 && count.frozen > 5 && count.reloads > 5 && count.kills + count.softs > 2, JSON.stringify(count));
});
