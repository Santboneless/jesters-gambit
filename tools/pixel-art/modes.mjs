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
  ranked: (a) => {
    a.p(less(el(12, 7.4, 10, 5.6), el(12, 7.4, 7.8, 3.6)), 'gold', { dark: 0 }); a.p(po([5, 2], [19, 2], [18, 10], [14.4, 14], [9.6, 14], [6, 10]), 'gold'); a.p(re(10.6, 14, 13.4, 18), 'gold', { dark: 1, light: 0 });
    a.p(re(7, 18, 17, 22), 'brown', { dark: 1 }); a.p(re(10, 19, 14, 21), 'gold', { ink: false, dark: 0 }); a.t(11, 5, '.R', 'RR', '.R', '.R', 'RRR');
  },
  extreme: (a) => { // a seal of wax with its ribbon
    a.p(po([6, 13], [11, 13], [9, 23], [6.6, 20.4], [3, 22]), 'red', { dark: 1 }); a.p(po([18, 13], [13, 13], [15, 23], [17.4, 20.4], [21, 22]), 'red', { dark: 1 });
    a.p(po(...Array.from({ length: 20 }, (_, i) => on(12, 9.4, i % 2 ? 7.4 : 8.8, i / 20))), 'red'); a.f(less(el(12, 9.4, 5.6), el(12, 9.4, 4.6)), 'r'); a.f(po([12, 5.4], [15.2, 9.4], [12, 13.4], [8.8, 9.4]), 'r'); a.f(po([12, 6.6], [14, 9.4], [12, 12], [10, 9.4]), 'O');
  },
  wheel: (a) => {
    a.p(re(10.6, 18, 13.4, 23), 'brown', { dark: 1 }); a.p(el(12, 12, 10), 'gold', { dark: 1 });
    ['red', 'white', 'teal', 'gold', 'purple', 'green'].forEach((c, i) => a.p(both(slice(12, 12, 8.4, i / 6, (i + 1) / 6), el(12, 12, 8.2)), c, { ink: false, dark: 0, light: 0 }));
    for (let i = 0; i < 6; i++) a.f(ln(1, [12, 12], on(12, 12, 8, i / 6)), 'K'); a.p(el(12, 12, 2.2), 'metal', { dark: 0 }); a.p(po([9, 0.6], [15, 0.6], [12, 5.6]), 'red', { dark: 1 });
  },
  halfblind: (a) => { // a cloth before the eyes
    a.p(el(12, 12.4, 8.2, 9.2), 'skin'); a.p(po([4, 7], [6, 2.6], [12, 0.8], [18, 2.6], [20, 7]), 'brown', { dark: 1 }); a.p(po([19, 9], [23.4, 6.4], [22.6, 11], [23.4, 15], [19, 12.6]), 'purple', { dark: 1 });
    a.p(po([3, 8], [21, 8], [21, 13.4], [3, 13.4]), 'purple', { dark: 1 }); a.f(ln(1, [8.4, 17], [12, 18.4]), 'K'); a.f(ln(1, [12, 18.4], [15.6, 16.4]), 'K');
  },
  teams: (a) => {
    const shield = (x, c) => a.p(po([x - 6, 4], [x, 2.4], [x + 6, 4], [x + 5.6, 13], [x, 19.6], [x - 5.6, 13]), c, { dark: 1 });
    shield(7.4, 'red'); shield(16.6, 'teal'); a.t(6, 7, 'FFF', 'F.F', 'FFF', 'F.F'); a.t(15, 7, 'FF.', 'F.F', 'FF.', 'F.F', 'FF.');
    a.p(po([9, 15], [15, 15], [16.6, 18], [12, 22.6], [7.4, 18]), 'skin', { dark: 1 }); a.f(ln(1, [10.4, 17], [13.4, 19.4]), 'h');
  },
  sidebets: (a) => {
    for (let i = 4; i >= 0; i--) a.p(el(8, 9 + i * 2.6, 6.6, 2.8), 'gold', { dark: 1 }); a.f(less(el(8, 9, 4.4, 1.6), el(8, 9, 3.4, 1)), 'y');
    for (let i = 2; i >= 0; i--) a.p(el(17, 14.4 + i * 2.6, 5.6, 2.6), 'metal', { dark: 1 }); a.p(el(17.4, 5.4, 4.6), 'gold', { dark: 1 }); a.t(16, 3, '.K.', 'KKK', 'K..', 'KKK', '..K', 'KKK');
  },
  sword: (a) => { // one edge for them, one for you
    a.p(po([12, 0.6], [15, 4], [15, 15], [9, 15], [9, 4]), 'metal', { dark: 0, light: 0 }); a.f(po([12, 1.4], [14.4, 4.4], [14.4, 14.6], [12, 14.6]), 'R'); a.f(po([12, 1.4], [9.6, 4.4], [9.6, 14.6], [12, 14.6]), 'V'); a.f(re(11.4, 2, 12.6, 14.6), 'W');
    a.p(po([4, 13.4], [20, 13.4], [21, 16.6], [3, 16.6]), 'gold', { dark: 1 }); a.p(re(10.6, 16.6, 13.4, 21), 'brown', { dark: 1 }); a.p(el(12, 21.6, 2), 'gold', { dark: 1 });
  },
  chaos: (a) => { // hands go round
    const arc = (from, to) => less(both(el(12, 12, 11), slice(12, 12, 16, from, to)), el(12, 12, 7.6));
    a.p(arc(0.56, 0.9), 'purple', { dark: 1 }); a.p(arc(0.06, 0.4), 'fire', { dark: 1 }); a.p(po([17, 3], [23.2, 5.4], [18.6, 10.6]), 'purple', { dark: 1 }); a.p(po([7, 21], [0.8, 18.6], [5.4, 13.4]), 'fire', { dark: 1 });
    a.p(re(8.4, 6.6, 15.6, 17.4), 'white', { dark: 1 }); a.t(10, 9, '.RRR.', 'R...R', '...R.', '..R..', '.....', '..R..');
  },
  big: (a) => {
    for (let i = 0; i < 8; i++) { const [x, y] = on(12, 12, 9.4, (i + 0.5) / 8); a.p(el(x, y, 2.3), ['red', 'teal', 'gold', 'purple'][i % 4], { dark: 0 }); }
    a.p(el(12, 12, 7.4, 7), 'brown', { dark: 1 }); a.f(el(12, 11.6, 5.8, 5.4), 'g'); a.f(el(12, 12, 5.4, 5), 'G'); a.p(re(9, 8.6, 13, 14), 'white', { dark: 0, light: 0 }); a.t(10, 10, 'RR', 'RR');
  },
};
/** Its fingertip is at (6, 1). */
const hand = (a) => {
  a.p(po([4.6, 2], [7.6, 2], [8.2, 9], [18, 10.6], [19.4, 13], [18.4, 19], [16.6, 22], [8.4, 22], [2.6, 15.4], [3, 13], [5.2, 14]), 'skin'); a.f(ln(1, [11.4, 10.4], [11.6, 14]), 'h'); a.f(ln(1, [14.8, 11], [14.8, 14.4]), 'h');
  a.p(re(7.6, 20.6, 18, 23.6), 'purple', { dark: 1 });
};

const drawn = (draw) => { const a = new Art(); draw(a); return a.rows(); };
const grids = Object.fromEntries(Object.entries(SIGNS).map(([id, draw]) => [id, drawn(draw)]));
/** These three stand on the home page as well, which must not load the others for them (D-107). */
const HOME = ['road', 'daily', 'weekly'];
const made = '// GENERATED by tools/pixel-art/modes.mjs: ';
writeFileSync(new URL('../../apps/web/src/art/homesigns.ts', import.meta.url), `${made}the signs that the home page has too (D-158). Letters: PALETTE in data.ts.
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
