// The boss run (D-134): how far does somebody come who fights the bosses of the story one after another, on Medium, and
// stops at the first loss? Bots of each level play the runs; most people are somewhere between the easy and the medium bot.
//
//   node tools/balance/bossrun.ts [runs=200]
import { BOSSES, BOT_LEVELS } from '@wizard/game-engine';
import { fight } from './bosses.ts';

const runs = Number(process.argv[2] ?? 200);
const share = (n: number, of: number) => `${of ? Math.round((100 * n) / of) : 0}%`;
for (const you of BOT_LEVELS) {
  const all = Array.from({ length: runs }, (_, i) => {
    let points = 0;
    let least = Infinity;
    for (let beaten = 0; ; beaten++) {
      const b = beaten < BOSSES.length ? fight(BOSSES[beaten]!, you, 50_000 + i * 20 + beaten) : null;
      if (!b) return { beaten, points, least };
      points += b.winner === 'you' ? b.you : b.max.boss - b.boss;
      if (b.winner !== 'you') return { beaten, points, least };
      least = Math.min(least, b.you);
    }
  });
  const sorted = all.map((r) => r.beaten).sort((a, b) => a - b);
  const pairs = all.flatMap((a, i) => all.slice(i + 1).filter((b) => b.beaten === a.beaten).map((b) => a.points === b.points));
  console.log(`${you}: on average ${(sorted.reduce((a, b) => a + b, 0) / runs).toFixed(1)} bosses, half of the runs at least ${sorted[runs >> 1]}`);
  console.log(`  at least 1, 2, 3 …: ${BOSSES.map((_, i) => share(all.filter((r) => r.beaten > i).length, runs)).join('  ')}`);
  console.log(`  beaten when met: ${BOSSES.map((b, i) => `${b.name} ${share(all.filter((r) => r.beaten > i).length, all.filter((r) => r.beaten >= i).length)}`).join(', ')}`);
  console.log(`  two runs with as many bosses have the same points: ${share(pairs.filter(Boolean).length, pairs.length)}; a win with 10 life or less in ${share(all.filter((r) => r.least <= 10).length, runs)}, 20 or less in ${share(all.filter((r) => r.least <= 20).length, runs)} of the runs`);
}
