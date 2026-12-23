// What flies about when the Clockwork Court plays its cards: steam, sparks, cogs and springs (tools: fx/cardfx.ts).
import { ARC, CLOUD, DUST, FIRE, HOLY, PARTY, SMOKE, SOOT, WATER, rnd } from '../../fx/cardfx.ts';
import type { Fx, Ramp } from '../../fx/cardfx.ts';

export const STEAM: Ramp = ['#ffffff', '#f1f0f4', '#d6d4e0', '#b3b0c4'];
export const BRASS: Ramp = ['#fffbe0', '#ffe27a', '#e6a52c', '#a3621b'];
export const COPPER: Ramp = ['#fff1d8', '#f2a86a', '#c2623c', '#88382a'];

export const THINGS: Record<string, { rows: string[]; colours: Record<string, string> }> = {
  cog: { rows: ['...KKK...', '.KKKaKKK.', '.KaaaabK.', 'KKaaKabKK', 'KaaK.KbbK', 'KKabKbbKK', '.KabbbcK.', '.KKKbKKK.', '...KKK...'], colours: { a: '#ffe27a', b: '#e0a02c', c: '#a3621b' } },
  cogS: { rows: ['..K.K..', '.KaKaK.', 'KaaaabK', '.KaKbK.', 'KabbbcK', '.KbKcK.', '..K.K..'], colours: { a: '#f7b98a', b: '#d0713f', c: '#88382a' } },
  screw: { rows: ['KKKKK..', 'KaKbK..', 'KKKKK..', '.KaK...', '.KbK...', '.KaK...', '..K....'], colours: { a: '#eef2f8', b: '#8d9ab0' } },
  coil: { rows: ['.KKKKK.', 'KaaaabK', '.KKKKK.', 'KaaaabK', '.KKKKK.', 'KaaaabK', '.KKKKK.'], colours: { a: '#eef2f8', b: '#8d9ab0' } },
  coal: { rows: ['.KKKK.', 'KabbcK', 'KbffcK', 'KbfgbK', '.KKKK.'], colours: { a: '#6f6880', b: '#3a3848', c: '#24222e', f: '#ff9a2e', g: '#ffe65a' } },
  shell: { rows: ['KKKKK', 'KabbK', 'KKKKK'], colours: { a: '#ffe27a', b: '#c98a1b' } },
  hour: { rows: ['.KKKKK.', 'KwwKwwK', 'KwwKwwK', 'KwwKKwK', 'KwwwwwK', '.KKKKK.'], colours: { w: '#fffaea' } },
  ticket: { rows: ['KKKKKKKK', 'KaaKaaaK', 'KabKbbaK', 'KaaKaaaK', 'KKKKKKKK'], colours: { a: '#fff1cf', b: '#c83930' } },
  ball: { rows: ['.KKK.', 'KaabK', 'KabcK', 'KbccK', '.KKK.'], colours: { a: '#aab2c2', b: '#474c5c', c: '#2b2e3a' } },
  tune: { rows: ['..KKKK', '..KaaK', '..KaKK', '.KKaK.', 'KaaaK.', 'KaaaK.', '.KKK..'], colours: { a: '#c4ffd8' } },
  glass: { rows: ['..K.', '.KaK', 'KabK', 'KbK.', '.K..'], colours: { a: '#ffffff', b: '#a6e8dc' } },
};

/** A jet of steam out of a valve. */
export const jet = (f: Fx, x: number, y: number, dir: number, n: number, power = 1) =>
  f.puffs(x, y, n, { v: [90 * power, 220 * power], dir, spread: 26, r: [1.4, 3.8], ramp: STEAM, drag: 3, g: -30, life: [0.3, 0.7] });
export const scrap = (f: Fx, x: number, y: number, n: number, dir = -90, spread = 170) => {
  f.throw('cog', x, y, n * 0.5, { v: [90, 230], dir, spread, g: 260, spin: 14, size: 1.3, life: [0.8, 1.3] });
  f.throw('cogS', x, y, n * 0.5, { v: [90, 240], dir, spread, g: 260, spin: 16, size: 1.2, life: [0.8, 1.2] });
  f.throw('screw', x, y, n * 0.6, { v: [110, 260], dir, spread, g: 280, spin: 18, size: 1.1, life: [0.7, 1.1] });
};

export const CLOCKWORK_EFFECTS: Record<string, (f: Fx) => void> = {
  1: (f) => {
    f.during(f.ms * 0.12, f.ms * 0.38, 95, () => f.sparks(28, 11, 3, { v: [40, 110], ramp: BRASS, len: 4, g: 120, life: [0.2, 0.4] }));
    f.at(f.hit, () => { f.ring(16, 32, 22, { ramp: DUST, w: 2.4, flat: 0.4, life: 0.4 }); f.behind(() => f.puffs(20, 30, 14, { v: [70, 160], dir: -20, spread: 80, r: [1.6, 3.6], ramp: DUST, drag: 3.6 })); f.throw('coil', 26, 12, 4, { v: [100, 190], dir: -80, spread: 90, g: 260, size: 1.3 }); f.throw('cogS', 24, 14, 6, { v: [90, 190], dir: -90, spread: 150, g: 260, size: 1.2 }); });
    f.during(f.hit + 60, f.ms * 0.84, 100, (k) => { f.puffs(16 + 14 * Math.sin(k * 14), 33, 3, { v: [30, 90], r: [1.2, 2.8], ramp: DUST, g: -10, flat: 0.8 }); f.sparks(16, 32, 3, { v: [60, 150], dir: -90, spread: 170, ramp: BRASS, len: 4, g: 200 }); });
  },
  2: (f) => {
    f.at(f.hit, () => { f.ring(26, -15, 20, { ramp: ['#ffffff', f.c.light, f.c.main], w: 2, life: 0.35 }); f.behind(() => f.puffs(26, -14, 30, { v: [60, 190], r: [2.4, 6], ramp: SOOT, drag: 3.2, life: [0.5, 1] })); f.throw('chip', 26, -16, 7, { v: [70, 180], dir: -90, spread: 170, g: 250 }); f.throw('feather', 26, -16, 3, { v: [40, 100], g: 30, wob: 3 }); });
    f.at(f.hit + 270, () => f.behind(() => f.puffs(26, -14, 16, { v: [50, 140], r: [2, 5], ramp: SOOT, drag: 3 })));
    f.during(f.hit + 100, f.ms * 0.86, 60, () => f.puffs(16 + rnd(-20, 22), -20, 1, { v: [30, 60], dir: 90, spread: 20, r: [0.8, 2], ramp: SOOT, g: 50, drag: 0.6, solo: true, life: [0.6, 1] }));
  },
  3: (f) => {
    f.during(f.ms * 0.1, f.hit - 60, 80, () => f.sparks(30, 0, 2, { v: [20, 70], dir: -90, spread: 70, ramp: FIRE, len: 3, g: -30 }));
    f.at(f.hit, () => { f.slash(26, 26, 27, -60, -165, { ramp: ['#ffffff', '#ffb52e'], w: 7, life: 0.34 }); f.throw('coal', -2, 10, 16, { v: [130, 300], dir: 188, spread: 44, g: 130, spin: 12, size: 1.6, life: [0.6, 1] }); f.behind(() => f.puffs(-6, 14, 16, { v: [110, 250], dir: 185, spread: 40, r: [2, 5], ramp: FIRE, drag: 2.8 })); });
    f.at(f.hit + 230, () => { f.glow(-20, 18, 46, '#ff9a2e', { a: 1, life: 0.6 }); f.behind(() => f.puffs(-24, 22, 26, { v: [70, 190], dir: -90, spread: 120, r: [2.6, 6.4], ramp: FIRE, g: -60, life: [0.4, 0.9] })); f.throw('ember', -22, 16, 14, { v: [80, 200], dir: -80, spread: 120, g: 60, size: 1.2 }); });
  },
  4: (f) => {
    f.at(f.ms * 0.3, () => { f.glow(30, 5, 12, '#c4ffd8', { life: 0.35 }); f.throw('spark', 30, 5, 1, { v: [0, 4], g: 0, spin: 0, size: 2, colours: ['#6fe0b0'] }); });
    f.at(f.hit, () => {
      f.glow(42, 6, 30, '#ffe65a', { a: 1, life: 0.25 }); f.beam(44, 6, -14, 130, { ramp: ['#ffffff', '#fff6c8', '#ffb52e'], w: 2.6, life: 0.26 }); f.behind(() => f.puffs(44, 6, 20, { v: [120, 290], dir: -14, spread: 40, r: [1.6, 4.2], ramp: ['#fffbe0', '#ffe65a', ...SMOKE], drag: 3.4 })); f.throw('shell', 16, 14, 3, { v: [100, 170], dir: -110, spread: 40, g: 290, spin: 20, size: 1.5 });
    });
    // A ring of smoke drifts off.
    f.at(f.hit + 160, () => f.ring(52, 1, 11, { ramp: CLOUD, w: 2.6, life: 0.9, flat: 1.5, from: 3 }));
    f.during(f.hit + 90, f.ms * 0.8, 90, () => f.puffs(42, 5, 1, { v: [14, 40], dir: -90, spread: 40, r: [1.2, 2.8], ramp: SMOKE, g: -40, life: [0.5, 0.9] }));
  },
  5: (f) => {
    f.during(f.ms * 0.24, f.hit - 40, 60, (k) => { const a = k * 26; f.sparks(16 + Math.cos(a) * 13, 20 + Math.sin(a) * 13, 1, { v: [50, 90], dir: (a * 180) / Math.PI + 90, spread: 10, ramp: BRASS, len: 6, life: [0.2, 0.35] }); });
    f.at(f.hit, () => {
      f.glow(16, 20, 50, '#c4ffd8', { a: 0.9, life: 0.8 }); f.ring(16, 20, 30, { ramp: ['#ffffff', '#c4ffd8', '#6fe0b0'], w: 3, life: 0.5 }); f.ring(16, 20, 54, { ramp: ['#ffffff', f.c.light, f.c.main], w: 2, life: 0.8 });
      // Twelve strokes, and between them the hours fly off and hang in the air.
      for (let i = 0; i < 12; i++) f.beam(16 + 20 * Math.cos((i * Math.PI) / 6), 20 + 20 * Math.sin((i * Math.PI) / 6), i * 30, i % 3 ? 7 : 13, { ramp: BRASS, w: i % 3 ? 1.6 : 2.8, life: 0.85 });
      f.throw('hour', 16, 16, 10, { v: [120, 260], g: 0, drag: 4.4, spin: 0, size: 1.6, life: [0.9, 1.3] });
    });
  },
  6: (f) => {
    f.during(f.ms * 0.3, f.ms * 0.42, 55, () => f.throw('drop', 7, 12, 1, { v: [5, 20], dir: 90, spread: 20, g: 180, spin: 0 }));
    f.during(120, f.hit, 110, () => f.throw('bubble', 5 + rnd(-4, 4), 18, 1, { v: [30, 60], dir: -90, spread: 40, g: -30, spin: 0, wob: 1.6 }));
    f.at(f.hit, () => { f.glow(8, 8, 46, f.c.light, { a: 1, life: 0.6 }); f.impact(6, 8, 1.2, ['#ffffff', f.c.tint, f.c.light, f.c.main]); f.behind(() => f.puffs(6, 4, 34, { v: [90, 240], dir: -90, spread: 230, r: [2.8, 7], ramp: f.magic, g: -30, life: [0.5, 1.1] })); f.throw('glass', 6, 12, 12, { v: [110, 260], dir: -90, spread: 200, g: 260, size: 1.3 }); f.throw('star', 6, 6, 7, { v: [90, 200], g: 120, size: 1.2 }); });
    f.during(f.hit + 80, f.ms * 0.86, 80, () => { f.throw('bubble', rnd(-6, 20), 10, 1, { v: [40, 90], dir: -90, spread: 90, g: -20, spin: 0, wob: 2 }); f.behind(() => f.puffs(rnd(-6, 16), 2, 2, { v: [30, 70], dir: -90, spread: 60, r: [1.8, 4], ramp: f.magic, g: -40 })); });
  },
  7: (f) => {
    f.during(f.ms * 0.1, f.hit, 70, () => f.puffs(4, 33, 3, { v: [50, 120], dir: 185, spread: 40, r: [1.4, 3.2], ramp: DUST, g: -14 }));
    f.at(f.hit, () => { f.impact(36, 28, 1, BRASS); f.sparks(30, 32, 20, { v: [90, 240], dir: 200, spread: 60, ramp: FIRE, len: 7, g: 160 }); f.puffs(8, 33, 18, { v: [90, 210], dir: 182, spread: 44, r: [2, 4.6], ramp: DUST, drag: 3.4 }); f.throw('cogS', 24, 28, 5, { v: [80, 180], dir: -100, spread: 90, g: 260 }); for (const y of [4, 14, 24]) f.beam(-2, y, 180, 40, { ramp: ['#ffffff', f.c.tint, f.c.light], w: 1.4, life: 0.35 }); });
    f.at(f.ms * 0.62, () => { f.throw('star', 20, -26, 5, { v: [60, 130], dir: -90, spread: 170, g: 90 }); f.ring(20, -20, 12, { ramp: HOLY, w: 1.6, life: 0.35 }); });
    f.at(f.ms * 0.75, () => { f.ring(26, 34, 18, { ramp: DUST, w: 2.4, flat: 0.4, life: 0.4 }); f.puffs(26, 33, 10, { v: [50, 130], dir: -90, spread: 170, r: [1.4, 3.4], ramp: DUST }); });
  },
  8: (f) => {
    f.during(100, f.ms * 0.86, 100, () => f.throw('bubble', 4 + rnd(-4, 26), rnd(-4, 6), 1, { v: [30, 70], dir: -90, spread: 30, g: -40, spin: 0, wob: 2, colours: ['#7ec5d6', '#dbf4f3'] }));
    f.at(f.ms * 0.31, () => { f.glow(16, 10, 34, '#c4ffd8', { a: 1, life: 0.7 }); f.ring(16, 10, 18, { ramp: ['#ffffff', '#c4ffd8', '#6fe0b0'], w: 2, life: 0.35 }); });
    f.at(f.hit, () => { f.beam(16, 10, -160, 60, { ramp: ['#ffffff', '#c4ffd8', '#6fe0b0'], w: 7, life: 0.6 }); f.impact(20, -20, 1.1, WATER); f.behind(() => f.puffs(20, -16, 22, { v: [90, 230], dir: -95, spread: 70, r: [1.8, 4.6], ramp: WATER, drag: 3, g: -20 })); f.throw('splash', 20, -16, 14, { v: [90, 230], dir: -90, spread: 150, g: 200 }); f.throw('bubble', 20, -14, 14, { v: [70, 190], dir: -90, spread: 200, g: -40, spin: 0, wob: 2, colours: ['#7ec5d6', '#dbf4f3'] }); });
  },
  9: (f) => {
    f.during(f.ms * 0.14, f.hit - 40, 75, (k) => { if (Math.random() < 0.35 + k * 0.6) { jet(f, 6, -12, -95, 2 + 3 * k, 0.5 + k * 0.7); jet(f, 26, -9, -85, 2 + 3 * k, 0.5 + k * 0.7); } });
    f.during(f.ms * 0.34, f.hit - 40, 70, () => { const l = Math.random() < 0.5; jet(f, l ? 2 : 30, rnd(2, 18), l ? 190 : -10, 3, 0.7); });
    f.at(f.hit, () => { f.slam(20, 33, 1.5, 16); f.impact(22, 30, 1, FIRE); jet(f, 6, -14, -100, 16, 1.5); jet(f, 26, -12, -80, 16, 1.5); jet(f, 0, 12, 190, 12, 1.3); jet(f, 32, 12, -10, 12, 1.3); scrap(f, 22, 26, 10); f.glow(16, 18, 32, '#ff9a2e', { a: 1, life: 0.6 }); });
    f.during(f.hit + 100, f.ms * 0.84, 75, () => { f.sparks(16, 22, 3, { v: [70, 170], dir: 90, spread: 130, ramp: FIRE, len: 5, g: 160 }); f.behind(() => f.puffs(16, 24, 2, { v: [40, 100], dir: 90, spread: 100, r: [1.8, 4], ramp: FIRE, g: -60 })); });
  },
  10: (f) => {
    f.during(f.ms * 0.16, f.ms * 0.44, 110, () => { jet(f, 24, 18, -30, 2, 0.5); f.sparks(28, 20, 3, { v: [30, 90], ramp: BRASS, len: 3, g: 120 }); });
    f.at(f.ms * 0.3, () => f.glow(13, 5, 16, f.c.light, { life: 0.5 }));
    f.at(f.hit, () => { f.slash(20, 18, 28, -40, -170, { ramp: ['#ffffff', '#c3cedc'], w: 6, life: 0.32 }); f.impact(-6, 0, 1.1, ['#ffffff', '#ffe65a', f.c.light, f.c.main]); f.behind(() => f.puffs(-8, -2, 14, { v: [80, 200], dir: 185, spread: 70, r: [1.4, 3.4], ramp: f.magic, g: 90 })); f.throw('drop', -8, -4, 9, { v: [90, 210], dir: 200, spread: 80, g: 220, spin: 0, size: 1.2 }); f.throw('cogS', 22, 16, 4, { v: [70, 160], g: 260 }); });
    f.at(f.ms * 0.68, () => { f.ring(-4, 2, 14, { ramp: ['#ffffff', '#c3cedc'], w: 2, life: 0.25 }); f.sparks(-4, 2, 14, { v: [110, 240], ramp: BRASS, len: 6, g: 120 }); });
    f.during(f.ms * 0.56, f.ms * 0.8, 70, () => f.throw('drop', -8 + rnd(-2, 2), 2, 1, { v: [10, 40], dir: 90, spread: 60, g: 220, spin: 0 }));
  },
  11: (f) => {
    f.at(f.hit, () => { f.behind(() => f.puffs(25, -4, 14, { v: [70, 170], r: [1.6, 3.8], ramp: STEAM, drag: 3.6 })); f.ring(25, -3, 30, { ramp: ['#ffffff', f.c.light, f.c.main], w: 2.4, life: 0.45 }); f.throw('petal', 25, -8, 14, { v: [80, 200], dir: -90, spread: 200, g: 60, drag: 1.6, wob: 3, life: [1, 1.6] }); f.throw('cog', 25, -8, 4, { v: [80, 170], dir: -90, spread: 150, g: 240 }); });
    f.during(f.hit + 60, f.ms * 0.84, 70, (k) => { const a = k * 30; f.sparks(25 + Math.cos(a) * 19, -4 + Math.sin(a) * 5, 2, { v: [60, 130], dir: (a * 180) / Math.PI, spread: 40, ramp: BRASS, len: 5, g: 80 }); if (Math.random() < 0.5) f.throw('petal', 25 + rnd(-20, 20), -8, 1, { v: [20, 60], dir: 70, spread: 80, g: 40, wob: 4, life: [1, 1.5] }); });
  },
  12: (f) => {
    f.during(150, f.ms * 0.86, 170, () => f.puffs(25, 18, 1, { v: [16, 40], dir: -80, spread: 30, r: [1.2, 2.8], ramp: SMOKE, g: -40, life: [0.5, 1] }));
    f.at(f.hit, () => { f.slam(27, 34, 1.2, 8); f.impact(27, 33, 0.9, BRASS); f.throw('coin', 16, 14, 22, { v: [110, 270], dir: -90, spread: 120, g: 270, size: 1.7, life: [0.9, 1.3] }); f.throw('ticket', 16, 12, 9, { v: [80, 200], dir: -90, spread: 150, g: 90, drag: 1.6, wob: 3, size: 1.4, life: [1, 1.6] }); });
    f.at(f.hit + 40, () => { jet(f, -4, 32, 200, 18, 1.4); jet(f, 36, 32, -20, 18, 1.4); });
    f.at(f.hit + 210, () => f.throw('coin', 16, 10, 12, { v: [90, 220], dir: -90, spread: 140, g: 270, size: 1.5 }));
  },
  13: (f) => {
    // One puff per stroke, and the strokes come faster.
    for (let i = 0; i < 9; i++) f.at(f.ms * (0.08 + 0.42 * (i / 9) ** 0.6), () => { f.behind(() => f.puffs(16, -16, 5 + i, { v: [60, 130 + i * 10], dir: -90, spread: 34, r: [2, 4 + i * 0.25], ramp: i % 2 ? SMOKE : SOOT, g: -40, life: [0.5, 1] })); jet(f, i % 2 ? -1 : 33, 28, i % 2 ? 200 : -20, 4, 0.8); });
    f.at(f.ms * 0.34, () => f.glow(16, -2, 40, '#ffe65a', { a: 1, life: 0.9 }));
    f.at(f.hit, () => { f.beam(16, -2, 172, 90, { ramp: ['#ffffff', '#fff6c8', '#ffe27a'], w: 11, life: 0.75 }); f.impact(16, 24, 1.6, FIRE); f.slam(16, 36, 1.6, 18); jet(f, -4, 28, 190, 26, 1.8); jet(f, 36, 28, -10, 26, 1.8); f.sparks(0, 36, 22, { v: [140, 320], dir: 200, spread: 50, ramp: FIRE, len: 9, g: 170 }); f.sparks(32, 36, 22, { v: [140, 320], dir: -20, spread: 50, ramp: FIRE, len: 9, g: 170 }); });
    f.during(f.hit, f.ms * 0.84, 45, () => { f.puffs(16 + rnd(-8, 8), 32, 3, { v: [80, 210], dir: 100, spread: 120, r: [1.8, 4.6], ramp: FIRE, drag: 2.6, life: [0.3, 0.6] }); f.behind(() => f.puffs(16 + rnd(-6, 6), -20, 2, { v: [90, 190], dir: -90, spread: 50, r: [2.6, 6], ramp: SOOT, g: -40, life: [0.5, 1] })); if (Math.random() < 0.5) f.throw('ember', 16, -18, 1, { v: [80, 180], dir: -90, spread: 80, g: 60 }); });
  },
  17: (f) => {
    f.during(60, f.hit - 40, 60, (k) => { f.throw('ember', 16, -8 + k * 12, 1, { v: [30, 90], dir: -90, spread: 150, g: 90 }); f.sparks(16, -8 + k * 12, 2, { v: [30, 100], ramp: FIRE, len: 3, g: 80 }); });
    const shot = (x: number, y: number, dir: number, big: number) => {
      f.glow(x, y, 26 * big, '#ffe65a', { a: 1, life: 0.3 }); f.behind(() => f.puffs(x, y, 16 * big, { v: [90, 250 * big], dir, spread: 60, r: [2, 5 * big], ramp: ['#fffbe0', '#ffe65a', ...SMOKE], drag: 3.2 }));
      f.throw('ball', x, y, 1, { v: [300, 330], dir, spread: 4, g: 60, size: 1.5 * big, life: [0.6, 0.7], spin: 0 }); f.sparks(x, y, 10 * big, { v: [120, 280], dir, spread: 60, ramp: FIRE, len: 6 });
    };
    f.at(f.ms * 0.3, () => shot(2, -8, -112, 1)); f.at(f.ms * 0.44, () => shot(30, -8, -68, 1));
    f.during(f.ms * 0.48, f.hit - 30, 60, () => { jet(f, 6, 24, 185, 2, 0.6); jet(f, 26, 24, -5, 2, 0.6); });
    f.at(f.hit, () => { f.impact(16, 20, 1.7, FIRE); f.slam(16, 36, 1.4, 16); f.glow(16, 20, 60, '#ff9a2e', { a: 1, life: 0.6 }); f.ring(16, 20, 40, { ramp: CLOUD, w: 4, life: 0.6 }); f.behind(() => f.puffs(16, 20, 34, { v: [110, 300], r: [2.6, 7], ramp: ['#fffbe0', '#ffe65a', ...SMOKE], drag: 3, life: [0.5, 1.1] })); f.throw('ball', 16, 18, 3, { v: [220, 330], dir: -90, spread: 130, g: 200, size: 2, spin: 0 }); scrap(f, 16, 22, 9); });
    f.during(f.hit + 120, f.ms * 0.9, 90, () => f.puffs(16 + rnd(-13, 13), rnd(-6, 14), 2, { v: [20, 60], dir: -90, spread: 50, r: [1.8, 4.4], ramp: SMOKE, g: -40, life: [0.5, 1] }));
  },
  18: (f) => {
    f.during(f.ms * 0.12, f.hit - 40, 80, (k) => { const l = Math.random() < 0.5; jet(f, l ? 1 : 31, rnd(6, 22), l ? 190 : -10, 2 + 2 * k, 0.4 + k * 0.6); });
    f.during(f.ms * 0.06, f.ms * 0.44, 110, () => f.sparks(16, -6, 2, { v: [30, 90], ramp: BRASS, len: 3, g: 120 }));
    f.at(f.hit, () => {
      f.glow(16, 10, 44, '#c4ffd8', { a: 1, life: 0.7 }); f.impact(16, 18, 1.2, ['#ffffff', '#c4ffd8', '#6fe0b0', '#2f9c86']); jet(f, 12, 18, 130, 18, 1.6); jet(f, 20, 18, 50, 18, 1.6); jet(f, 0, 14, 195, 16, 1.5); jet(f, 32, 14, -15, 16, 1.5); f.throw('cogS', 16, -4, 5, { v: [90, 200], dir: -90, spread: 120, g: 260, size: 1.2 });
      f.throw('drop', 12, 22, 5, { v: [60, 150], dir: 110, spread: 50, g: 220, spin: 0, colours: ['#6fe0b0', '#c4ffd8'] });
    });
    // The glass fogs up.
    f.during(f.hit + 60, f.ms * 0.86, 60, () => f.behind(() => f.puffs(16 + rnd(-26, 26), rnd(2, 32), 3, { v: [14, 50], dir: -90, spread: 160, r: [3, 7], ramp: STEAM, g: -16, life: [0.6, 1.1] })));
    f.at(f.hit + 180, () => f.ring(16, 12, 44, { ramp: STEAM, w: 4, life: 0.8 }));
  },
  21: (f) => {
    f.during(80, f.hit - 60, 130, () => f.throw('tune', rnd(-4, 36), 24, 1, { v: [20, 50], dir: -90, spread: 50, g: -20, spin: 0, wob: 3, size: 1.1, life: [0.9, 1.3] }));
    f.at(f.ms * 0.16, () => f.sparks(22, 25, 6, { v: [30, 100], dir: -60, spread: 90, ramp: BRASS, len: 3 }));
    f.during(f.ms * 0.2, f.hit, 70, (k) => { const a = k * 18; f.sparks(16 + Math.cos(a) * 22, 8 + Math.sin(a) * 20, 1, { v: [40, 80], dir: (a * 180) / Math.PI + 180, spread: 14, ramp: ['#ffffff', '#c4ffd8', '#6fe0b0'], len: 6, life: [0.3, 0.5] }); });
    f.at(f.hit, () => { f.glow(16, 6, 60, '#c4ffd8', { a: 1, life: 1 }); f.throw('tune', 16, 6, 14, { v: [110, 260], g: -10, drag: 2.4, spin: 0, wob: 3, size: 1.6, life: [0.9, 1.4] }); f.behind(() => f.puffs(16, 10, 20, { v: [60, 180], r: [2, 5], ramp: ['#ffffff', '#c4ffd8', '#6fe0b0', '#2f9c86'], drag: 3, g: -30, life: [0.5, 1] })); f.impact(16, 8, 0.8, ['#ffffff', '#c4ffd8', f.c.light, f.c.main]); });
    // The note goes out in rings, one after another.
    for (let i = 0; i < 5; i++) f.at(f.hit + i * 125, () => f.ring(16, 6, 34 + i * 7, { ramp: i % 2 ? ['#ffffff', f.c.light, f.c.main] : ['#ffffff', '#c4ffd8', '#6fe0b0'], w: 2.6, life: 0.6, from: 12 }));
    f.during(f.hit + 120, f.ms * 0.86, 100, () => { f.throw('glass', 16 + rnd(-24, 24), -14, 1, { v: [20, 60], dir: 90, spread: 60, g: 160, size: 1.2 }); f.throw('tune', 16 + rnd(-14, 14), 4, 1, { v: [60, 140], dir: -90, spread: 170, g: -20, spin: 0, wob: 3, size: 1.3 }); });
  },
  25: (f) => {
    f.during(60, f.ms * 0.37, 45, (k) => { const a = k * k * 40; f.sparks(16 + Math.cos(a) * 20, 8 + Math.sin(a) * 20, 2, { v: [50, 120], dir: (a * 180) / Math.PI + 90, spread: 12, ramp: BRASS, len: 6, life: [0.2, 0.35] }); });
    // Stopped: the hours hang in the air.
    f.at(f.ms * 0.38, () => { f.glow(16, 8, 56, '#c4ffd8', { a: 0.8, life: 0.6 }); f.ring(16, 8, 46, { ramp: ['#ffffff', '#c4ffd8', '#6fe0b0'], w: 2, life: 0.4 }); for (let i = 0; i < 12; i++) f.throw('hour', 16 + 27 * Math.cos((i * Math.PI) / 6), 8 + 27 * Math.sin((i * Math.PI) / 6), 1, { v: [0, 1], g: 0, spin: 0, size: 1.5, life: [0.42, 0.42] }); });
    f.at(f.hit, () => {
      f.glow(16, 12, 90, '#fff6c8', { a: 1, life: 0.8 }); for (let i = 0; i < 12; i++) f.beam(16 + 18 * Math.cos((i * Math.PI) / 6), 8 + 18 * Math.sin((i * Math.PI) / 6), i * 30, i % 3 ? 22 : 40, { ramp: BRASS, w: i % 3 ? 2 : 4, life: 0.6 });
      f.slam(6, 35, 1.3, 12); f.slam(26, 35, 1.3, 12); f.ring(16, 8, 58, { ramp: ['#ffffff', f.c.light, f.c.main], w: 4, life: 0.7 }); f.throw('hour', 16, 8, 12, { v: [170, 330], g: 60, drag: 2, spin: 9, size: 1.6, life: [0.8, 1.2] }); scrap(f, 16, 14, 14); f.behind(() => f.puffs(16, 30, 30, { v: [120, 300], dir: -90, spread: 200, r: [2, 5.6], ramp: ['#fff2b0', '#e4b066', '#bc7e40', '#87512a'], drag: 3, life: [0.5, 1] }));
    });
    f.during(f.hit + 60, f.ms * 0.88, 70, () => { f.puffs(16 + rnd(-26, 26), -20, 2, { v: [40, 90], dir: 90, spread: 14, r: [0.8, 1.8], ramp: ['#fff2b0', '#e4b066', '#bc7e40'], g: 90, solo: true, life: [0.5, 0.9] }); });
  },
  wizard: (f) => {
    // The sphere draws everything in, then gives it back.
    f.during(120, f.hit - 60, 36, (k) => { const a = k * 23; const r = 40 * (1 - k * 0.72); f.sparks(16 + Math.cos(a) * r, 20 + Math.sin(a) * r, 2, { v: [60, 120], dir: (a * 180) / Math.PI + 165, spread: 16, ramp: ARC, len: 7, life: [0.22, 0.4] }); });
    f.during(f.ms * 0.26, f.hit - 40, 90, () => f.bolt(rnd(-10, 42), rnd(-14, 6), 16, 24, { ramp: ['#ffffff', '#c9f4ff', '#3f7be0'], w: 1.4, life: 0.2, wild: 6 }));
    f.at(f.hit, () => {
      f.glow(16, 14, 96, '#cfeaff', { a: 1, life: 0.9 }); f.behind(() => f.puffs(16, 16, 36, { v: [140, 300], r: [3, 7], ramp: ['#ffffff', '#c9f4ff', '#6fd0ff', '#8a5fd0', '#442b74'], drag: 2.4, life: [0.5, 0.95] })); f.ring(16, 16, 58, { ramp: ['#ffffff', '#6fd0ff', '#3f7be0'], w: 6, life: 0.6 }); scrap(f, 16, 12, 26, -90, 320); f.throw('spark', 16, 14, 10, { v: [90, 220], g: 0, drag: 1.6, spin: 0, size: 2, colours: ['#6fd0ff', '#ffffff'] });
    });
    f.at(f.hit + 70, () => f.shout('EUREKA!', 16, -28, { ramp: ['#e8fbff', '#6fd0ff'] }));
    f.at(f.hit + 140, () => f.ring(16, 16, 80, { ramp: ['#ffe27a', '#e6a52c', '#8a5fd0'], w: 4, life: 0.7 }));
    f.during(f.hit, f.ms * 0.84, 62, () => { const a = rnd(0, Math.PI * 2); f.behind(() => f.bolt(16, 14, 16 + Math.cos(a) * 60, 14 + Math.sin(a) * 46, { ramp: ['#ffffff', '#c9f4ff', '#3f7be0'], life: 0.22, wild: 9, w: 2.2 })); });
  },
  jester: (f) => {
    f.during(f.ms * 0.12, f.hit - 40, 100, () => { f.throw('screw', 16 + rnd(-10, 10), 10, 1, { v: [70, 150], dir: -90, spread: 160, g: 270, spin: 18 }); jet(f, Math.random() < 0.5 ? 2 : 30, 26, -90 + rnd(-60, 60), 2, 0.5); });
    f.at(f.hit, () => { f.glow(16, 14, 50, '#ffd1ea', { a: 0.9, life: 0.4 }); f.ring(16, 20, 34, { ramp: ['#ffffff', '#ff7fb0', '#7a55b0'], w: 3, life: 0.45 }); scrap(f, 16, 14, 18); f.throw('coil', 16, 14, 9, { v: [110, 270], dir: -90, spread: 170, g: 250, spin: 16, size: 1.5 }); });
    f.at(f.hit + 60, () => f.shout('SPROING!', 16, -34, { ramp: ['#fffbe0', '#ff7fb0'], wob: 0.14 }));
    f.during(f.hit + 120, f.ms * 0.86, 85, () => { f.throw(Math.random() < 0.5 ? 'cogS' : 'screw', 16 + rnd(-8, 8), 6, 2, { v: [80, 220], dir: -90, spread: 170, g: 260, spin: 18 }); f.throw('scrap', 16, 6, 3, { v: [80, 220], dir: -90, spread: 160, g: 150, spin: 16, size: 1.5, colours: PARTY }); if (Math.random() < 0.5) f.puffs(16 + rnd(-14, 14), rnd(-14, 14), 3, { v: [40, 100], r: [1.4, 3], ramp: STEAM, drag: 3.4 }); });
    f.at(f.ms * 0.9, () => f.puffs(16, 20, 8, { v: [50, 130], r: [1.6, 3.6], ramp: COPPER, drag: 3.6 }));
  },
};

export const CLOCKWORK_QUAKE: Record<string, 1 | 2> = { 6: 1, 7: 1, 9: 2, 12: 1, 13: 2, 17: 2, 18: 1, 21: 1, 25: 2, wizard: 2 };
