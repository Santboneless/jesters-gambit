// The robot that walks the Road (robot/README.md) goes down one short road here, so that it keeps working: seed by seed, as
// many as you like, and what it checks after every step stand there.
import { expect, test } from '@playwright/test';
import { Walk } from './robot/brain.ts';
import { Hands } from './robot/hands.ts';
import { startServer } from './server.ts';

// Two lost runs: with side bets and a coin for a draw in the first, by touch-sized window and in the other theme in the second.
for (const { seed, look, window } of [{ seed: 296, look: 'medieval', window: { width: 1366, height: 768 } }, { seed: 182, look: 'clockwork', window: { width: 844, height: 390 } }] as const) {
  test(`the robot walks the easy road with seed ${seed} (${look}), and after every step everything is right`, async ({ browser }, info) => {
    const server = await startServer(Number(process.env['E2E_PORT'] ?? 3199) + info.workerIndex);
    const hands = new Hands(new Walk(seed, 'easy'), { url: server.url, look, window });
    try {
      await hands.open(browser);
      await hands.go();
      expect(hands.faults).toEqual([]);
      expect(hands.walk.saved.last?.bosses).toBeGreaterThan(0);
    } finally {
      await hands.close();
      await server.stop();
    }
  });
}
