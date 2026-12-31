// A sign for every way to play and every additional mode (D-158), 24x24, and the hand that presses the buttons in the
// examples: shapes painted with the materials of kit32.py, an ink line around every part, light from the top left (kit.mjs).
//   node tools/pixel-art/modes.mjs   writes apps/web/src/art/modesigns.ts and homesigns.ts
// With a file name it also writes a sheet to look at:   node tools/pixel-art/modes.mjs sheet.html
import { readFileSync, writeFileSync } from 'node:fs';
import { kit, svg } from './kit.mjs';

const N = 24;
const { el, re, po, ln, less, both, Art } = kit(N);
const TAU = Math.PI * 2;
const on = (cx, cy, r, turn) => [cx + r * Math.cos(turn * TAU), cy + r * Math.sin(turn * TAU)];
/** A piece of cake, from one angle to another (in turns). */
const slice = (cx, cy, r, from, to) => { const n = 6; return po([cx, cy], ...Array.from({ length: n + 1 }, (_, i) => on(cx, cy, r, from + ((to - from) * i) / n))); };
/** A sheet of a calendar with two rings. */
const page = (a) => { a.p(re(3, 4, 21, 22), 'white', { dark: 1 }); a.p(re(3, 4, 21, 9), 'red', { dark: 1 }); for (const x of [7, 16]) a.p(re(x, 1.6, x + 1.6, 6), 'metal', { dark: 0, light: 0 }); };

const SIGNS = {
  round: (a) => {
    a.p(po([1.4, 8], [8.6, 4.6], [14, 18], [7, 21]), 'green', { dark: 1 }); a.p(po([22.6, 8], [15.4, 4.6], [10, 18], [17, 21]), 'teal', { dark: 1 });
    a.p(re(6.6, 2, 17.4, 19.4), 'white', { dark: 1 }); a.p(po([12, 5], [15.4, 10.6], [12, 16.2], [8.6, 10.6]), 'red', { dark: 1 });
  },
  story: (a) => { // a horned helmet with somebody in it
    a.p(po([5, 10], [1, 7.4], [0.8, 1], [3.4, 4.6], [7.4, 6.4]), 'bone', { dark: 1 }); a.p(po([19, 10], [23, 7.4], [23.2, 1], [20.6, 4.6], [16.6, 6.4]), 'bone', { dark: 1 });
    a.p(po([4, 11], [6, 5], [12, 2.6], [18, 5], [20, 11], [19, 19], [15, 22.4], [9, 22.4], [5, 19]), 'metal'); a.p(po([5.6, 11], [18.4, 11], [17, 15.6], [13.4, 15.6], [12, 14], [10.6, 15.6], [7, 15.6]), 'ink', { light: 0, dark: 0 });
    a.t(7, 12, 'FOR', '.R.'); a.t(14, 12, 'ROF', '.R.'); a.f(re(11.4, 3, 12.6, 11), 'm'); a.f(re(11.4, 16.6, 12.6, 22), 'K'); a.f(re(8.6, 17.4, 9.6, 21), 'K'); a.f(re(14.4, 17.4, 15.4, 21), 'K');
  },
  road: (a) => { // over the hills, with a sign at the side
    a.p(re(1, 9, 23, 23), 'green', { dark: 0, light: 0 }); a.p(po([1, 12], [7, 7], [13, 11], [18, 6.6], [23, 11], [23, 14], [1, 14]), 'green', { dark: 1 });
    a.f(re(1, 13, 23, 22.6), 'G'); a.p(po([3, 23], [15, 23], [15.6, 19], [10, 16.6], [12.4, 13.6], [11, 13], [6.4, 16.6], [9.4, 19.4]), 'gold', { dark: 0, light: 0 });
    a.p(re(17.4, 6, 19.2, 19), 'brown', { dark: 1, light: 0 }); a.p(po([12.6, 4], [20.6, 4], [23, 6.4], [20.6, 8.8], [12.6, 8.8]), 'brown', { dark: 1 }); a.f(re(14.6, 6, 19.6, 7), 'F');
    a.f(re(2, 3, 5, 4), 'W'); a.f(re(3, 2, 7, 3), 'W'); a.f(re(3, 4, 8, 5), 'W');
  },
  daily: (a) => { page(a); for (let i = 0; i < 8; i++) a.f(ln(1.1, on(12, 15.4, 3.6, i / 8), on(12, 15.4, 5.6, i / 8)), 'O'); a.p(el(12, 15.4, 3.1), 'gold', { dark: 1, ink: false }); },
  weekly: (a) => { page(a); a.p(po([12, 10], [13.7, 13.6], [17.8, 14], [14.8, 16.6], [15.8, 20.4], [12, 18.4], [8.2, 20.4], [9.2, 16.6], [6.2, 14], [10.3, 13.6]), 'purple', { dark: 1 }); },
  online: (a) => { // two who talk to each other from far away
    const one = (x, y, clothes, hair) => { a.p(po([x - 3, y + 3], [x + 3, y + 3], [x + 4.6, y + 6], [x + 4.6, 22.6], [x - 4.6, 22.6], [x - 4.6, y + 6]), clothes, { dark: 1 }); a.p(el(x, y, 3.4), 'skin', { dark: 1 }); a.f(re(x - 3.4, y - 3.4, x + 3.4, y - 1.4), hair); };
    one(6, 13, 'red', 'b'); one(18, 13, 'teal', 'D');
    a.p(po([1.4, 1.4], [12, 1.4], [12, 7], [8, 7], [6, 9], [6, 7], [1.4, 7]), 'white', { dark: 1 }); a.t(3, 4, 'K.K.K.K');
    a.p(po([14, 2.6], [22.8, 2.6], [22.8, 7.6], [18.6, 7.6], [18.6, 9.4], [17, 7.6], [14, 7.6]), 'gold', { dark: 1 });
  },
  ranked: (a) => {
    a.p(less(el(12, 7.4, 10, 5.6), el(12, 7.4, 7.8, 3.6)), 'gold', { dark: 0 }); a.p(po([5, 2], [19, 2], [18, 10], [14.4, 14], [9.6, 14], [6, 10]), 'gold'); a.p(re(10.6, 14, 13.4, 18), 'gold', { dark: 1, light: 0 });
    a.p(re(7, 18, 17, 22), 'brown', { dark: 1 }); a.p(re(10, 19, 14, 21), 'gold', { ink: false, dark: 0 }); a.t(11, 5, '.R', 'RR', '.R', '.R', 'RRR');
  },
  extreme: (a) => { // a seal of wax with its ribbon
    a.p(po([6, 13], [11, 13], [9, 23], [6.6, 20.4], [3, 22]), 'red', { dark: 1 }); a.p(po([18, 13], [13, 13], [15, 23], [17.4, 20.4], [21, 22]), 'red', { dark: 1 });
    a.p(po(...Array.from({ length: 20 }, (_, i) => on(12, 9.4, i % 2 ? 7.4 : 8.8, i / 20))), 'red'); a.f(less(el(12, 9.4, 5.6), el(12, 9.4, 4.6)), 'r'); a.f(po([12, 5.4], [15.2, 9.4], [12, 13.4], [8.8, 9.4]), 'r'); a.f(po([12, 6.6], [14, 9.4], [12, 12], [10, 9.4]), 'O');
  },
  wheel: (a) => {
    a.p(po([9, 19], [15, 19], [17.4, 23], [6.6, 23]), 'brown', { dark: 1 }); a.p(el(12, 12, 10), 'gold', { dark: 1 });
    ['red', 'white', 'teal', 'purple', 'red', 'white', 'teal', 'purple'].forEach((c, i) => a.p(both(slice(12, 12, 10, i / 8, (i + 1) / 8), el(12, 12, 7.8)), c, { ink: false, dark: 0, light: 0 }));
    a.f(less(el(12, 12, 8.6), el(12, 12, 7.8)), 'K'); a.p(el(12, 12, 2), 'gold', { dark: 1 }); a.p(po([8.6, 0.6], [15.4, 0.6], [12, 7]), 'metal', { dark: 1 });
  },
  halfblind: (a) => { // a cloth before the eyes, and it has slipped: one of them peeps out
    a.p(po([18, 8], [23.2, 2.4], [23.4, 6.6], [19.4, 10]), 'purple', { dark: 1 }); a.p(po([18, 9], [23, 9], [22, 13.4], [18.6, 11.4]), 'purple', { dark: 1 });
    a.p(el(3.4, 13.6, 1.9, 2.6), 'skin', { dark: 1 }); a.p(el(19.6, 13.4, 1.8, 2.4), 'skin', { dark: 1 });
    a.p(po([4, 9], [5, 5], [18, 5], [19, 9], [18.8, 15], [16.6, 19.6], [13, 22.4], [10, 22.4], [6.2, 19.6], [4, 15]), 'skin');
    a.p(po([3, 9.6], [2.8, 5], [6, 1.6], [11, 0.8], [16.6, 1.4], [20, 5], [19.8, 8.6], [17, 6.6], [13, 7.4], [9, 6.4], [5, 8.6]), 'brown'); a.f(ln(1, [7, 3.4], [10, 2.4]), 'C'); a.f(ln(1, [13, 2.6], [15.4, 3.4]), 'C');
    a.p(po([2.4, 10.4], [20.6, 5.2], [20.6, 9.6], [2.4, 15.4]), 'purple', { dark: 1 }); a.f(ln(1, [5, 12.6], [9, 11.4]), 'p');
    a.t(13, 12, 'WWKKK', 'WWKKW', 'hhhh.'); a.t(10, 14, '.h', 'hh'); a.t(8, 18, 'K....K', '.KKKK.', '..kk..');
  },
  teams: (a) => {
    const shield = (x, c) => a.p(po([x - 6, 4], [x, 2.4], [x + 6, 4], [x + 5.6, 13], [x, 19.6], [x - 5.6, 13]), c, { dark: 1 });
    shield(7.4, 'red'); shield(16.6, 'teal'); a.t(6, 7, 'FFF', 'F.F', 'FFF', 'F.F'); a.t(15, 7, 'FF.', 'F.F', 'FF.', 'F.F', 'FF.');
    a.p(po([9, 15], [15, 15], [16.6, 18], [12, 22.6], [7.4, 18]), 'skin', { dark: 1 }); a.f(ln(1, [10.4, 17], [13.4, 19.4]), 'h');
  },
  sidebets: (a) => { // their gold, your silver, and the ten points that are still in the air
    const pile = (x, y, n, [L, M, D]) => { // coins with an ink line between them, each a little aside; of the last one you see the face
      const at = (i) => x + [0, 1, 0, -1][i % 4];
      const row = `K${L}${L}${M}${M}${M}${M}${M}${M}${D}K`, edge = `K${L}${M}${D}${M}${D}${M}${D}${M}${D}K`, line = `.${'K'.repeat(9)}.`;
      for (let i = 0; i < n; i++) a.t(at(i), y - 3 * i - 1, line, row, edge, line);
      a.t(at(n - 1), y - 3 * n - 1, '..KKKKKKK..', `KK${L}${L}${L}${L}${M}${M}${M}KK`, `K${L}${L}${M}${D}${D}${D}${M}${M}${D}K`, `K${L}${M}${M}${M}${M}${M}${M}${M}${D}K`, `K${D}${D}${M}${M}${M}${M}${M}${D}${D}K`, `K${L}${D}${D}${D}${D}${D}${D}${D}${D}K`);
    };
    pile(1, 20, 4, 'FYy'); pile(12, 20, 2, 'VMm');
    a.p(el(17.4, 5.9, 5.4), 'gold'); a.t(14, 3, '.b.bbb', 'bb.b.b', '.b.b.b', '.b.b.b', '.b.bbb');
  },
  sword: (a) => { // one edge is cold, the other one glows: it cuts both ways
    const blade = po([5.8, 14.2], [17.8, 2.2], [23, 1], [21.8, 6.2], [9.8, 18.2]);
    const stripe = (from, to, ch) => a.f(both(blade, a.where((x, y) => x + y >= from && x + y < to)), ch);
    a.p(blade, 'metal', { dark: 0, light: 0 }); stripe(0, 22, 'V'); stripe(22, 24, 'M'); stripe(24, 26, 'O'); stripe(26, 40, 'R');
    a.p(po([4.6, 9.4], [6.6, 9.4], [14.6, 17.4], [14.6, 19.4], [12.6, 19.4], [4.6, 11.4]), 'gold', { dark: 1 }); a.p(el(4.6, 9.4, 1.8), 'gold', { dark: 1 }); a.p(el(14.6, 19.4, 1.8), 'gold', { dark: 1 });
    a.p(po([6.6, 15], [9, 17.4], [5, 21.4], [2.6, 19]), 'brown', { dark: 1 });
    a.p(el(3, 21, 2.2), 'gold', { dark: 1 });
  },
  chaos: (a) => { // hands go round
    const arrow = (from, to, c) => { a.p(less(both(el(12, 12, 11.2), slice(12, 12, 18, from, to)), el(12, 12, 8.2)), c, { dark: 1 }); a.p(po(on(12, 12, 5.8, to - 0.01), on(12, 12, 13.8, to - 0.01), on(12, 12, 10.4, to + 0.13)), c, { dark: 1 }); };
    arrow(0.55, 0.84, 'purple'); arrow(0.05, 0.34, 'fire');
    a.p(re(8.4, 6.6, 15.6, 17.4), 'white', { dark: 1 }); a.t(10, 9, '.RRR.', 'R...R', '...R.', '..R..', '.....', '..R..');
  },
  stacked: (a) => { // one deck on top of the other
    const deck = (y, top, back) => {
      a.p(po([1, y + 5], [12, y + 10], [23, y + 5], [23, y + 9], [12, y + 14], [1, y + 9]), 'white', { dark: 1 });
      a.f(ln(1, [2, y + 7.4], [12, y + 12]), 'K'); a.f(ln(1, [12, y + 12], [22, y + 7.4]), 'K');
      a.p(po([12, y], [23, y + 5], [12, y + 10], [1, y + 5]), top, { dark: 1 }); a.p(po([12, y + 2.8], [16.8, y + 5], [12, y + 7.2], [7.2, y + 5]), back, { ink: false, dark: 0 });
    };
    deck(9, 'purple', 'gold'); deck(1, 'red', 'gold');
  },
  big: (a) => { // a table full of people
    const sits = (x, y, clothes, hair) => { a.p(po([x - 2, y + 2], [x + 2, y + 2], [x + 3.4, y + 5], [x + 3.4, y + 11], [x - 3.4, y + 11], [x - 3.4, y + 5]), clothes, { dark: 1 }); a.p(el(x, y, 2.6), 'skin', { dark: 1 }); a.f(re(x - 2.6, y - 2.6, x + 2.6, y - 1), hair); a.f(re(x - 2.6, y - 1, x - 1.6, y), hair); };
    sits(8, 4, 'green', 'r'); sits(16, 4, 'gold', 'D'); sits(4.4, 9, 'red', 'b'); sits(19.6, 9, 'purple', 'y'); sits(12, 8.4, 'teal', 'b');
    a.p(po([3, 15.4], [21, 15.4], [23, 19], [23, 22.8], [1, 22.8], [1, 19]), 'brown', { dark: 1 }); a.f(po([4, 16.4], [20, 16.4], [21.4, 19.6], [2.6, 19.6]), 'G'); a.f(re(4, 16, 20, 17), 'g');
    a.t(6, 17, 'WW', 'RW'); a.t(11, 17, 'WW', 'WR'); a.t(16, 17, 'WW', 'QW');
  },
};
/** Its fingertip is at (6, 1). */
const hand = (a) => {
  a.p(po([4.6, 2], [7.6, 2], [8.2, 9], [18, 10.6], [19.4, 13], [18.4, 19], [16.6, 22], [8.4, 22], [2.6, 15.4], [3, 13], [5.2, 14]), 'skin'); a.f(ln(1, [11.4, 10.4], [11.6, 14]), 'h'); a.f(ln(1, [14.8, 11], [14.8, 14.4]), 'h');
  a.p(re(7.6, 20.6, 18, 23.6), 'purple', { dark: 1 });
};

const drawn = (draw) => { const a = new Art(); draw(a); return a.rows(); };
const grids = Object.fromEntries(Object.entries(SIGNS).map(([id, draw]) => [id, drawn(draw)]));
/** These stand on the home page as well, which must not load the others for them (D-107). */
const HOME = ['story', 'round', 'road', 'daily', 'weekly'];
const made = '// GENERATED by tools/pixel-art/modes.mjs: ';
writeFileSync(new URL('../../apps/web/src/art/homesigns.ts', import.meta.url), `${made}the signs that the home page has too (D-158, D-207). Letters: PALETTE in data.ts.
import type { Grid } from './data.ts';

export const HOME_SIGNS = {
${HOME.map((id) => `  ${id}: ${JSON.stringify(grids[id])},`).join('\n')}
} satisfies Record<string, Grid>;
`);
writeFileSync(new URL('../../apps/web/src/art/modesigns.ts', import.meta.url), `${made}the signs of the modes, and the hand of the examples (D-158). Letters: PALETTE in data.ts.
import type { Grid } from './data.ts';
import { HOME_SIGNS } from './homesigns.ts';

export type SignId = ${Object.keys(grids).map((id) => `'${id}'`).join(' | ')};
export const MODE_SIGNS: Record<SignId, Grid> = {
  ...HOME_SIGNS,
${Object.entries(grids).filter(([id]) => !HOME.includes(id)).map(([id, g]) => `  ${id}: ${JSON.stringify(g)},`).join('\n')}
};
export const HAND: Grid = ${JSON.stringify(drawn(hand))};
`);

if (process.argv[2]) {
  const palette = JSON.parse(/PALETTE[^=]*= ({.*?});/.exec(readFileSync(new URL('../../apps/web/src/art/data.ts', import.meta.url), 'utf8'))[1]);
  writeFileSync(process.argv[2], `<body style="margin:12px;background:#f7ecd2;font:14px sans-serif;display:flex;flex-wrap:wrap;gap:12px;width:1240px">${Object.entries({ ...grids, hand: drawn(hand) }).map(([id, g]) => `<div style="width:160px">${svg(g, 144, palette)}<br>${svg(g, 48, palette)} ${id}</div>`).join('')}`);
}
