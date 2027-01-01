// Blows for parity.mjs (D-209): when everything happens, what is heard and how much of everything flies, as the browser version works
// it out (force.ts, roadsum.ts) for many blows from nothing to quadrillions. Tests/BlowTests.cs has to get the same numbers.
import { createRng } from '@wizard/game-engine';
import { burstOf, embersOf, forceOf, kickOf, painOf, shakeOf, sizeOf, tierOf, tremor } from '../../apps/web/src/force.ts';
import { landing, landingOnYou, score, timing } from '../../apps/web/src/roadsum.ts';

/** Lines for games.txt: `B`, the blow, and all the numbers that come out of it. */
export function* blowLines(many = 400) {
  const dice = createRng(209);
  const upTo = (n) => Math.floor(dice() * (n + 1));
  for (let i = 0; i < many; i++) {
    const base = upTo(3) ? 10 * upTo(12) : 0;
    const parts = Array.from({ length: upTo(3) ? upTo(12) : upTo(60) }, () => {
      const kind = upTo(11);
      if (kind === 0) return { what: 'slip', hit: 10 * upTo(5) + 10 };
      if (kind === 1) return { id: 'worm', hit: 1 + upTo(90000) };
      if (kind === 2) return { what: 'armour', hit: -5 - upTo(20) };
      if (kind === 3) return { what: 'fury', times: 1.5 };
      return kind < 8 ? { hit: 1 + upTo(40) } : { times: [1.15, 1.25, 1.5, 2, 3, 4, 10][upTo(6)] };
    });
    let sum = base;
    for (const p of parts) sum = p.times ? sum * p.times : Math.max(0, sum + p.hit);
    const [total, share, last] = [Math.min(9e15, Math.round(sum)), dice() * 1.4, upTo(3) === 0];
    const blow = { base, parts, total, share, last };
    const { at, rolls, draws, goes, lands, stop, ends } = timing(blow);
    const force = forceOf(total, share);
    const heard = (x) => [x.name, x.volume, x.pitch, x.tier, x.after];
    const [shake, kick, burst, now] = [shakeOf(force), kickOf(force), burstOf(force), tremor(shakeOf(force), 90)];
    const out = [...at, ...rolls, draws, goes, lands, stop, ends, sizeOf(total), tierOf(total), force, painOf(share), shake.far, shake.ms, shake.turn, kick.far, now.x, now.y, now.turn, now.room,
      burst.ring, burst.width, burst.rings, burst.sparks, burst.speed, burst.chips, burst.cracks, burst.coins, burst.stars, embersOf(force),
      ...[...score(blow), ...landing(force, last), landingOnYou(share)].flatMap(heard)];
    yield `B ${JSON.stringify({ base, total, share, last, parts: parts.map((p) => [p.hit ?? 0, p.times ?? 0, p.what === 'armour' ? '' : (p.what ?? p.id ?? '')]), out: out.map((x) => (typeof x === 'number' ? +x.toFixed(5) : x)) })}`;
  }
}
