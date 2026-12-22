// Pixel particle effects on one full-screen canvas above the table.
// Every rank has its own effect, tinted by the card's suit. Off when the player prefers reduced motion;
// fewer particles on phones. The animation loop only runs while particles are alive.
import type { Card, Suit } from '@wizard/game-engine';
import { suitColours } from '../art/Pixel.tsx';
import { reducedMotion } from '../art/motion.ts';

type Shape =
  | 'px' | 'streak' | 'ring' | 'cross' | 'bolt' | 'coin' | 'bubble' | 'star' | 'flash' | 'beam' | 'rune' | 'text' | 'confetti'
  // added for the high figures 14–30 (D-055)
  | 'feather' | 'note' | 'glyph' | 'hbeam' | 'arc';

type P = {
  x: number; y: number; vx: number; vy: number;
  g: number; drag: number;
  life: number; max: number;
  size: number; grow: number;
  color: string; shape: Shape;
  flicker?: boolean;
  pts?: [number, number][];
  /** Rotation (radians) and spin (radians/s), for runes and confetti. */
  rot?: number;
  vr?: number;
  text?: string;
  /** Sideways sway in px (follows `rot`): wisps spiralling, feathers drifting. */
  wob?: number;
};

type Pal = { main: string; dark: string; light: string; tint: string };

let canvas: HTMLCanvasElement | null = null;
let g2: CanvasRenderingContext2D | null = null;
let parts: P[] = [];
let raf = 0;
let last = 0;
let dpr = 1;

const small = () => typeof window !== 'undefined' && (window.innerWidth < 640 || matchMedia('(pointer: coarse)').matches);
const cap = () => (small() ? 220 : 620);
/** Particle count multiplier (phones get half). */
const density = () => (small() ? 0.7 : 1.4);
/** Loose pixels and streaks are drawn finer than their nominal size, to match the 32-px art (D-057). */
const FINE = 0.68;

function ensureCanvas(): boolean {
  if (typeof document === 'undefined') return false;
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.className = 'fx-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    g2 = canvas.getContext('2d');
    window.addEventListener('resize', resize);
  }
  resize();
  return !!g2;
}

function resize() {
  if (!canvas) return;
  dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(window.innerWidth * dpr);
  const h = Math.round(window.innerHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)]!;

function add(p: Partial<P> & { x: number; y: number }) {
  if (parts.length >= cap()) return;
  const q: P = { vx: 0, vy: 0, g: 0, drag: 0, life: 0, max: 0.8, size: 3, grow: 0, color: '#fff', shape: 'px', ...p };
  if (q.shape === 'px' || q.shape === 'streak') {
    q.size *= FINE;
    q.grow *= FINE;
  }
  parts.push(q);
}

/** Adds a particle that appears after `wait` seconds. */
function later(wait: number, p: Partial<P> & { x: number; y: number }) {
  add({ ...p, life: -wait });
}

/** A ring of particles flying outwards. */
function burst(x: number, y: number, n: number, o: Partial<P> & { speed: [number, number]; colors: string[] }) {
  const count = Math.max(1, Math.round(n * density()));
  for (let i = 0; i < count; i++) {
    const a = rnd(0, Math.PI * 2);
    const s = rnd(o.speed[0], o.speed[1]);
    const { speed: _s, colors, ...rest } = o;
    add({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, color: pick(colors), max: rnd(0.5, 0.9), ...rest });
  }
}

function bolt(x0: number, y0: number, x1: number, y1: number): [number, number][] {
  const pts: [number, number][] = [[x0, y0]];
  const steps = 7;
  for (let i = 1; i < steps; i++) {
    const k = i / steps;
    pts.push([x0 + (x1 - x0) * k + rnd(-14, 14), y0 + (y1 - y0) * k + rnd(-6, 6)]);
  }
  pts.push([x1, y1]);
  return pts;
}

const SHADOW = 'rgba(45, 28, 12, 0.45)';
const GOLD = ['#ffd75a', '#f2b632', '#fff2a8', '#c98a1b'];

/** Rank effects (index = voice rank 1–13). */
const EFFECTS: Record<number, (x: number, y: number, c: Pal) => void> = {
  // 1 Gnome: a little puff of dirt
  1: (x, y) => burst(x, y + 30, 22, { speed: [40, 130], colors: ['#7a5a3a', '#9c7b52', '#5b412a'], g: 220, drag: 2, size: 5, max: 0.7 }),
  // 2 Goblin: green sparks
  2: (x, y, c) => burst(x, y, 28, { speed: [100, 260], colors: ['#5fd33a', '#b9f27a', '#2f7f1a', c.main], g: 160, drag: 1.5, size: 4, flicker: true }),
  // 3 Peasant: wisps of straw
  3: (x, y) => {
    for (let i = 0; i < Math.round(18 * density()); i++)
      add({ x: x + rnd(-25, 25), y: y + rnd(-10, 20), vx: rnd(-110, 110), vy: rnd(-200, -80), g: 260, drag: 2, shape: 'streak', size: 3, color: pick(['#d9a93a', '#b8862b', '#f0cf6a']), max: rnd(0.7, 1.1) });
  },
  // 4 Archer: arrow streaks flying past
  4: (x, y, c) => {
    for (let i = 0; i < Math.round(7 * density()) + 1; i++)
      add({ x: x - rnd(60, 120), y: y + rnd(-40, 40), vx: rnd(600, 900), vy: rnd(-20, 20), drag: 1, shape: 'streak', size: 3, color: pick([c.light, '#e9e2cf', '#ffffff']), max: rnd(0.25, 0.4) });
  },
  // 5 Monk: a golden halo
  5: (x, y) => {
    add({ x, y: y - 10, shape: 'ring', size: 3, grow: 90, color: '#f2b632', max: 0.8 });
    add({ x, y: y - 10, shape: 'ring', size: 2, grow: 60, color: '#fff6c8', max: 0.7 });
    burst(x, y - 10, 10, { speed: [10, 40], colors: GOLD, g: -40, size: 2, max: 1 });
  },
  // 6 Witch: purple bubbles rising
  6: (x, y, c) => {
    for (let i = 0; i < Math.round(14 * density()); i++)
      add({ x: x + rnd(-30, 30), y: y + rnd(0, 30), vx: rnd(-20, 20), vy: rnd(-90, -40), g: -20, shape: 'bubble', size: rnd(4, 9), color: pick(['#a35bd6', '#d79bff', '#6b2f9a', c.main]), max: rnd(0.8, 1.3) });
  },
  // 7 Knight: metal sparks from a sword strike
  7: (x, y) => burst(x, y, 30, { speed: [150, 340], colors: ['#ffffff', '#ffe6a0', '#ffb347', '#9fb0c8'], g: 420, drag: 1, shape: 'streak', size: 3, max: 0.55 }),
  // 8 Crusader: a white cross flash
  8: (x, y, c) => {
    add({ x, y, shape: 'cross', size: 6, grow: 70, color: '#ffffff', max: 0.55 });
    burst(x, y, 12, { speed: [60, 140], colors: ['#ffffff', c.tint, '#ffe9a8'], drag: 3, size: 3, shape: 'star', max: 0.7 });
  },
  // 9 Troll: dust clouds (and the table shakes)
  9: (x, y) => {
    for (let i = 0; i < Math.round(20 * density()); i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      add({ x: x + side * rnd(0, 20), y: y + rnd(20, 40), vx: side * rnd(60, 180), vy: rnd(-50, 0), g: 30, drag: 2.5, size: rnd(4, 8), grow: 8, color: pick(['#a89a84', '#857a68', '#c4b8a2']), max: rnd(0.7, 1.1) });
    }
  },
  // 10 Necromancer: dark wisps curling upwards
  10: (x, y, c) => {
    for (let i = 0; i < Math.round(26 * density()); i++)
      add({ x: x + rnd(-30, 30), y: y + rnd(-10, 30), vx: rnd(-30, 30), vy: rnd(-100, -40), g: -40, drag: 0.5, size: rnd(5, 8), grow: 4, color: pick(['#2b1f3a', '#4a2f66', '#7cf2c4', c.dark]), flicker: Math.random() < 0.3, max: rnd(0.9, 1.4) });
  },
  // 11 Queen: glittering gems
  11: (x, y, c) => burst(x, y, 20, { speed: [80, 200], colors: ['#3fc6ff', '#ff5fc1', '#ffffff', '#7a4cff', c.main], g: 200, drag: 1, shape: 'star', size: 3, flicker: true, max: 0.9 }),
  // 12 King: a shower of gold coins
  12: (x, y) => {
    for (let i = 0; i < Math.round(22 * density()); i++)
      add({ x, y, vx: rnd(-160, 160), vy: rnd(-320, -160), g: 700, drag: 0.5, shape: 'coin', size: 5, color: pick(GOLD), max: rnd(0.9, 1.2) });
  },
  // 13 Dragon: a burst of fire
  13: (x, y) => {
    burst(x, y, 60, { speed: [160, 460], colors: ['#ff3b1f', '#ff6a00', '#ffa21f', '#ffd23f', '#c41e0e'], g: -120, drag: 2.4, size: 8, grow: -5, max: rnd(0.7, 1) });
    // tongues of flame licking upwards
    for (let i = 0; i < Math.round(24 * density()); i++)
      add({ x: x + rnd(-50, 50), y: y + rnd(0, 40), vx: rnd(-30, 30), vy: rnd(-260, -120), g: -60, drag: 1, size: rnd(6, 10), grow: -6, color: pick(['#ff6a00', '#ffd23f', '#ff3b1f']), flicker: true, max: rnd(0.6, 0.9) });
    burst(x, y, 14, { speed: [20, 90], colors: ['#3a3030', '#5a4a44'], g: -70, drag: 1, size: 8, grow: 10, max: 1.4 });
  },
};

const STONE = ['#a8a294', '#857f74', '#6f695f', '#c4bfb2'];
const FIRE = ['#ff3b1f', '#ff6a00', '#ffa21f', '#ffd23f'];
const RAINBOW = ['#ff4f6d', '#ff8a1f', '#ffd23f', '#7bd34a', '#4fd1ff', '#9b6bff'];

/** Effects of the figures 14–30 (D-055), one each; ≤ ~1.2 s. */
const HIGH_EFFECTS: Record<number, (x: number, y: number, c: Pal) => void> = {
  // 14 Griffin: feathers fly off and a gust of wind sweeps past
  14: (x, y, c) => {
    for (let i = 0; i < Math.round(14 * density()) + 2; i++)
      add({ x: x + rnd(-20, 20), y: y + rnd(-20, 10), vx: rnd(-160, 160), vy: rnd(-200, -60), g: 120, drag: 2.2, shape: 'feather', size: rnd(4, 6), rot: rnd(0, 6), vr: rnd(-6, 6), wob: 6, color: pick(['#f5f0e6', '#f5f0e6', c.light, c.main]), max: rnd(0.9, 1.2) });
    for (let i = 0; i < Math.round(10 * density()) + 2; i++)
      later(rnd(0, 0.25), { x: x - rnd(90, 160), y: y + rnd(-60, 50), vx: rnd(650, 950), vy: rnd(-30, 10), drag: 1.6, shape: 'streak', size: 2, color: pick(['#ffffff', '#dfe7ee', c.light]), max: rnd(0.35, 0.5) });
  },
  // 15 Golem: chunks of rock break off (the table shakes a little)
  15: (x, y, c) => {
    burst(x, y + 10, 18, { speed: [120, 300], colors: STONE, g: 900, drag: 0.6, size: rnd(6, 9), max: 0.9 });
    burst(x, y + 30, 12, { speed: [20, 70], colors: ['#c4bfb2', '#a8a294'], g: -20, drag: 2, size: 6, grow: 10, max: 0.8 });
    add({ x, y, shape: 'ring', size: 8, grow: 120, color: c.light, max: 0.4 });
  },
  // 16 Minotaur: charges in from the side in a cloud of dust, and stamps
  16: (x, y) => {
    for (let i = 0; i < Math.round(26 * density()); i++)
      later(rnd(0, 0.3), { x: x - rnd(40, 120), y: y + rnd(25, 45), vx: rnd(220, 420), vy: rnd(-60, -10), g: 40, drag: 2.4, size: rnd(5, 9), grow: 10, color: pick(['#b59a72', '#8f7652', '#d1bb93']), max: rnd(0.6, 0.9) });
    later(0.3, { x, y: y + 30, shape: 'ring', size: 6, grow: 140, color: '#8f7652', max: 0.35 });
  },
  // 17 Hydra: three heads spit venom: up-left, up and up-right
  17: (x, y, c) => {
    add({ x, y: y - 20, shape: 'ring', size: 6, grow: 90, color: '#7bd34a', max: 0.35 });
    [-2.4, -Math.PI / 2, -0.75].forEach((a, h) => {
      const n = Math.round(12 * density()) + 3;
      for (let i = 0; i < n; i++) {
        const sp = rnd(320, 480);
        const aa = a + rnd(-0.1, 0.1);
        later(h * 0.14 + i * 0.02, { x, y: y - 20, vx: Math.cos(aa) * sp, vy: Math.sin(aa) * sp, g: 380, drag: 1.1, size: rnd(5, 9), grow: -3, color: pick(['#7bd34a', '#b9f27a', '#3fa62b', '#5fd33a', c.light]), max: rnd(0.7, 0.95) });
      }
    });
  },
  // 18 Basilisk: its glare turns the air to stone: a grey ring and stone flakes
  18: (x, y) => {
    add({ x, y, shape: 'flash', color: '#9a958a', max: 0.3 });
    add({ x, y, shape: 'ring', size: 10, grow: 260, color: '#857f74', max: 0.7 });
    later(0.12, { x, y, shape: 'ring', size: 6, grow: 200, color: '#c4bfb2', max: 0.6 });
    for (let i = 0; i < Math.round(16 * density()); i++) {
      const a = rnd(0, Math.PI * 2);
      later(0.2, { x: x + Math.cos(a) * 70, y: y + Math.sin(a) * 70, vx: Math.cos(a) * 40, vy: rnd(-30, 10), g: 500, size: rnd(4, 6), color: pick(STONE), max: rnd(0.6, 0.9) });
    }
  },
  // 19 Kraken: an ink splash and drops of sea water
  19: (x, y) => {
    add({ x, y, size: 16, grow: 50, color: '#2b1f3a', max: 0.45 });
    burst(x, y, 28, { speed: [110, 320], colors: ['#1d1622', '#3e2a5a', '#5a3d8a', '#2b1f3a'], g: 500, drag: 1.4, size: rnd(7, 11), max: 0.95 });
    for (let i = 0; i < Math.round(18 * density()); i++)
      add({ x: x + rnd(-30, 30), y: y + 20, vx: rnd(-150, 150), vy: rnd(-420, -220), g: 900, size: rnd(3, 5), color: pick(['#3aa59c', '#8fe3dc', '#ffffff']), max: rnd(0.8, 1.1) });
  },
  // 20 Phoenix: flames rise, then a golden ring of rebirth
  20: (x, y, c) => {
    for (let i = 0; i < Math.round(26 * density()); i++)
      add({ x: x + rnd(-40, 40), y: y + rnd(10, 40), vx: rnd(-25, 25), vy: rnd(-300, -150), g: -80, drag: 1, size: rnd(6, 9), grow: -6, color: pick(FIRE), flicker: true, max: rnd(0.6, 0.95) });
    later(0.45, { x, y, shape: 'ring', size: 10, grow: 300, color: '#ffd23f', max: 0.55 });
    later(0.5, { x, y, shape: 'ring', size: 6, grow: 220, color: c.light, max: 0.5 });
    for (let i = 0; i < Math.round(12 * density()); i++) later(0.5, { x, y, vx: rnd(-200, 200), vy: rnd(-240, -40), drag: 2, shape: 'star', size: 3, color: pick(['#fff2a8', '#ffd23f', c.light]), max: 0.7 });
  },
  // 21 Lich: green souls spiral up out of the card
  21: (x, y, c) => {
    for (let i = 0; i < Math.round(20 * density()) + 3; i++)
      later(rnd(0, 0.35), { x: x + rnd(-12, 12), y: y + rnd(0, 30), vy: rnd(-180, -120), g: -30, drag: 0.4, size: rnd(6, 9), grow: -3, rot: rnd(0, 6), vr: rnd(7, 10) * (Math.random() < 0.5 ? -1 : 1), wob: rnd(18, 34), color: pick(['#7cf2c4', '#3fd68f', '#c8ffe8', '#7cf2c4', c.light]), max: rnd(0.9, 1.2) });
    add({ x, y, shape: 'ring', size: 30, grow: -25, color: '#3fd68f', max: 0.6 });
  },
  // 22 Giant: a huge stomp: debris flies and the whole table shakes
  22: (x, y) => {
    burst(x, y + 20, 26, { speed: [160, 380], colors: ['#7a5a3a', '#9c7b52', '#5b412a', '#857f74'], g: 1000, drag: 0.6, size: rnd(5, 9), max: 0.95 });
    for (let i = 0; i < Math.round(18 * density()); i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      add({ x: x + side * rnd(0, 30), y: y + rnd(30, 50), vx: side * rnd(120, 300), vy: rnd(-40, 0), g: 20, drag: 2.4, size: rnd(6, 10), grow: 12, color: pick(['#a89a84', '#857a68', '#c4b8a2']), max: rnd(0.8, 1.2) });
    }
  },
  // 23 Unicorn: a rainbow arc of sparkles
  23: (x, y) => {
    const n = Math.round(22 * density()) + 4;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const a = Math.PI + t * Math.PI;
      later(t * 0.45, { x: x + Math.cos(a) * 110, y: y + Math.sin(a) * 90, vy: -10, drag: 1, shape: 'star', size: 3, color: RAINBOW[i % RAINBOW.length]!, flicker: true, max: 0.7 });
    }
    RAINBOW.forEach((color, i) => later(0.05 * i, { x, y: y + 10, shape: 'arc', size: 50 + i * 7, grow: 30, color, max: 0.8 }));
  },
  // 24 Cyclops: one eye-beam streaks across the table
  24: (x, y, c) => {
    add({ x, y: y - 10, shape: 'hbeam', size: 10, grow: 2400, color: '#ff3b1f', max: 0.55 });
    later(0.05, { x, y: y - 10, shape: 'hbeam', size: 4, grow: 2400, color: c.light, max: 0.45 });
    burst(x, y - 10, 12, { speed: [60, 200], colors: ['#ffd23f', '#ff6a00', '#ffffff'], drag: 2, size: 3, shape: 'star', max: 0.5 });
  },
  // 25 Sphinx: a swirl of sand, golden glyphs rising
  25: (x, y) => {
    for (let i = 0; i < Math.round(32 * density()); i++)
      add({ x: x + rnd(-10, 10), y: y + rnd(10, 40), vy: rnd(-140, -60), drag: 0.6, size: rnd(4, 6), rot: rnd(0, 6), vr: 9, wob: rnd(30, 70), color: pick(['#e3c27a', '#cf985a', '#f2dba0']), max: rnd(0.8, 1.1) });
    for (let i = 0; i < Math.round(5 * density()) + 2; i++)
      later(0.1 + i * 0.08, { x: x + rnd(-50, 50), y: y + rnd(-10, 20), vy: -70, shape: 'glyph', size: 7, color: '#ffd23f', max: 0.9 });
  },
  // 26 Siren: water rings ripple out and notes of her song drift up
  26: (x, y, c) => {
    for (let i = 0; i < 3; i++) later(i * 0.18, { x, y: y + 20, shape: 'ring', size: 6, grow: 160, color: pick(['#3aa59c', '#8fe3dc']), max: 0.6 });
    for (let i = 0; i < Math.round(6 * density()) + 2; i++)
      later(rnd(0, 0.4), { x: x + rnd(-40, 40), y: y + rnd(-10, 10), vy: rnd(-110, -70), rot: rnd(0, 6), vr: 6, wob: 10, shape: 'note', size: 5, color: pick([c.light, '#ffffff', '#8fe3dc']), max: rnd(0.8, 1.1) });
  },
  // 27 Archmage: a great rune circle turns over the card
  27: (x, y, c) => {
    add({ x, y, shape: 'rune', size: 24, grow: 110, rot: 0, vr: 2.5, color: c.light, max: 1.15 });
    add({ x, y, shape: 'rune', size: 12, grow: 60, rot: 1, vr: -4, color: '#ffd23f', max: 1 });
    burst(x, y, 16, { speed: [30, 120], colors: ['#ffd23f', '#ffffff', c.light], drag: 1.5, shape: 'star', size: 3, flicker: true, max: 1 });
  },
  // 28 Angel: rays of light from above and white feathers drifting down
  28: (x, y) => {
    [-40, 0, 40].forEach((dx, i) => later(i * 0.06, { x: x + dx, y, shape: 'beam', size: i === 1 ? 34 : 16, grow: -20, color: '#fff2c0', max: 0.7 }));
    for (let i = 0; i < Math.round(12 * density()) + 2; i++)
      add({ x: x + rnd(-90, 90), y: y - rnd(80, 160), vx: rnd(-20, 20), vy: rnd(50, 90), shape: 'feather', size: rnd(4, 6), rot: rnd(0, 6), vr: rnd(3, 5), wob: 14, color: pick(['#ffffff', '#f5f0e6', '#fff2c0']), max: rnd(1, 1.2) });
  },
  // 29 Demon: hellfire from below and red smoke
  29: (x, y) => {
    for (let i = 0; i < Math.round(28 * density()); i++)
      add({ x: x + rnd(-55, 55), y: y + rnd(30, 50), vx: rnd(-20, 20), vy: rnd(-260, -120), g: -40, drag: 1, size: rnd(6, 10), grow: -6, color: pick(['#c41e0e', '#ff3b1f', '#7e1d18', '#ff6a00']), flicker: true, max: rnd(0.6, 0.9) });
    for (let i = 0; i < Math.round(12 * density()); i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      later(0.15, { x: x + side * rnd(40, 70), y: y + rnd(0, 40), vx: side * rnd(10, 40), vy: rnd(-90, -50), drag: 1, size: 8, grow: 14, color: pick(['#5a1414', '#7e1d18', '#3a0e10']), max: rnd(0.9, 1.1) });
    }
  },
  // 30 Titan: lightning strikes from the sky (and the table shakes hard)
  30: (x, y, c) => {
    add({ x, y, shape: 'flash', color: '#fff6c8', max: 0.35 });
    for (let i = 0; i < 3; i++) {
      const x0 = x + rnd(-200, 200);
      later(i * 0.1, { x, y, shape: 'bolt', size: 3, color: pick(['#ffe27a', '#ffd23f', c.light]), max: 0.3, pts: bolt(x0, -10, x + rnd(-12, 12), y) });
    }
    later(0.1, { x, y, shape: 'ring', size: 10, grow: 260, color: '#ffe27a', max: 0.4 });
    burst(x, y, 18, { speed: [140, 360], colors: ['#ffffff', '#ffe27a', '#fff6c8'], drag: 2, shape: 'streak', size: 3, max: 0.5 });
  },
};
/** How hard the table shakes for a figure: 1 a little, 2 hard. */
const SHAKE: Record<number, 1 | 2> = { 9: 1, 13: 2, 15: 1, 16: 1, 22: 2, 30: 2 };

const ARCANE = ['#4fb2ff', '#9b6bff', '#ffd23f', '#ffffff'];
const PARTY = ['#ff4f6d', '#ffd23f', '#4fd1ff', '#7bd34a', '#c77dff', '#ff8a1f'];

/** The Wizard: the sky opens. Flash, a beam and lightning from the top of the screen, a spinning
 *  magic circle, sparks spiralling in, then a starburst and the word "WIZARD!". */
function wizardFx(x: number, y: number) {
  add({ x, y, shape: 'flash', color: '#cfe6ff', max: 0.45 });
  add({ x, y, shape: 'beam', size: 70, grow: -120, color: '#bfe1ff', max: 0.6 });
  for (let i = 0; i < 4; i++) {
    const x0 = x + rnd(-160, 160);
    later(i * 0.09, { x, y, shape: 'bolt', size: 3, color: pick(['#4fb2ff', '#9b6bff']), max: 0.32, pts: bolt(x0, -10, x + rnd(-10, 10), y) });
  }
  add({ x, y, shape: 'rune', size: 30, grow: 140, rot: 0, vr: 3, color: '#4fb2ff', max: 1.5 });
  add({ x, y, shape: 'rune', size: 20, grow: 90, rot: 1, vr: -4.5, color: '#ffd23f', max: 1.3 });
  // sparks spiralling in towards the card
  const n = Math.round(24 * density()) + 4;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = 170;
    add({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, vx: -Math.cos(a) * r * 1.6 - Math.sin(a) * 160, vy: -Math.sin(a) * r * 1.6 + Math.cos(a) * 160, drag: 1.2, shape: 'star', size: 3, color: pick(ARCANE), max: 0.55 });
  }
  // the burst once the magic lands
  const boom = Math.round(46 * density());
  for (let i = 0; i < boom; i++) {
    const a = rnd(0, Math.PI * 2);
    const sp = rnd(120, 420);
    later(0.5, { x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 2.2, shape: 'star', size: rnd(3, 5), color: pick(ARCANE), flicker: true, max: rnd(0.8, 1.4) });
  }
  later(0.5, { x, y, shape: 'ring', size: 20, grow: 420, color: '#ffffff', max: 0.4 });
  later(0.5, { x, y: y - 95, vy: -25, shape: 'text', text: 'WIZARD!', size: 40, color: '#ffd23f', max: 1.6 });
}

/** The Jester: a party. Confetti cannons from both bottom corners, flipping confetti and streamers
 *  from the card, three juggling balls and a wobbling "HA HA!". */
function jesterFx(x: number, y: number) {
  add({ x, y, shape: 'flash', color: '#ffd1ea', max: 0.3 });
  const w = window.innerWidth;
  const h = window.innerHeight;
  const cannon = Math.round(34 * density());
  for (const side of [-1, 1]) {
    const cx = side < 0 ? 0 : w;
    for (let i = 0; i < cannon; i++)
      later(rnd(0, 0.2), { x: cx, y: h, vx: -side * rnd(260, 620), vy: rnd(-1050, -650), g: 560, drag: 0.9, shape: 'confetti', size: rnd(9, 14), rot: rnd(0, 6), vr: rnd(-14, 14), color: pick(PARTY), max: rnd(1.6, 2.4) });
  }
  for (let i = 0; i < Math.round(36 * density()); i++)
    add({ x, y, vx: rnd(-340, 340), vy: rnd(-560, -180), g: 520, drag: 1.4, shape: 'confetti', size: rnd(8, 12), rot: rnd(0, 6), vr: rnd(-16, 16), color: pick(PARTY), max: rnd(1.1, 1.7) });
  for (let i = 0; i < Math.round(10 * density()); i++)
    add({ x, y, vx: rnd(-320, 320), vy: rnd(-520, -260), g: 600, drag: 1, shape: 'streak', size: 4, color: pick(PARTY), max: rnd(0.8, 1.1) });
  // juggling balls
  ['#ff4f6d', '#ffd23f', '#4fd1ff'].forEach((color, i) =>
    later(i * 0.18, { x: x - 30 + i * 30, y: y - 40, vx: (1 - i) * 60, vy: -620, g: 1100, size: 18, color, max: 1.05 }),
  );
  // rainbow rings
  ['#ff4f6d', '#ffd23f', '#7bd34a', '#4fd1ff'].forEach((color, i) =>
    later(i * 0.06, { x, y, shape: 'ring', size: 10, grow: 300, color, max: 0.5 }),
  );
  add({ x, y: y - 100, vy: -20, shape: 'text', text: 'HA HA!', size: 40, rot: 0, vr: 9, color: '#ff4f6d', max: 1.6 });
}

/** Makes the played card itself react: the Wizard swells with a glow, the Jester wobbles. */
export function impact(el: Element | null, kind: 'wizard' | 'jester') {
  if (!el || reducedMotion()) return;
  const cls = `impact-${kind}`;
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), 1300);
}

function palette(suit: Suit): Pal {
  return suitColours(suit);
}

/** Plays the card's effect centred on (x, y) in viewport pixels. Returns how hard the table should
 *  shake: 0 none, 1 a little (Troll, Golem, Minotaur), 2 hard (Dragon, Giant, Titan, Wizard). */
export function cardEffect(card: Card, x: number, y: number): 0 | 1 | 2 {
  if (reducedMotion() || !ensureCanvas()) return 0;
  if (card.kind === 'wizard') wizardFx(x, y);
  else if (card.kind === 'jester') jesterFx(x, y);
  else (card.rank > 13 ? HIGH_EFFECTS : EFFECTS)[card.rank]?.(x, y, palette(card.suit));
  start();
  if (card.kind === 'wizard') return 2;
  if (card.kind === 'jester') return 0;
  return SHAKE[card.rank] ?? 0;
}

/** Coins popping off a score shield (gain) or a puff of grey smoke (loss). */
export function scoreEffect(x: number, y: number, gain: boolean) {
  if (reducedMotion() || !ensureCanvas()) return;
  if (gain) {
    for (let i = 0; i < Math.round(8 * density()) + 2; i++)
      add({ x, y, vx: rnd(-90, 90), vy: rnd(-260, -140), g: 600, shape: 'coin', size: 3, color: pick(GOLD), max: rnd(0.6, 0.9) });
  } else burst(x, y, 10, { speed: [20, 60], colors: ['#6b6258', '#8a8076', '#4a443e'], g: -50, drag: 1, size: 5, grow: 5, max: 0.9 });
  start();
}

/** A short shake of an element (the Troll stomps, the Dragon roars). */
export function shake(el: Element | null, big = false) {
  if (!el || reducedMotion()) return;
  const cls = big ? 'shake-big' : 'shake';
  el.classList.remove('shake', 'shake-big');
  void (el as HTMLElement).offsetWidth; // restart the animation
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), 500);
}

function start() {
  if (raf) return;
  last = performance.now();
  raf = requestAnimationFrame(frame);
}

function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  parts = parts.filter((p) => (p.life += dt) < p.max);
  for (const p of parts) {
    if (p.life < 0) continue;
    if (p.vr) p.rot = (p.rot ?? 0) + p.vr * dt;
    const d = Math.max(0, 1 - p.drag * dt);
    p.vx *= d;
    p.vy = p.vy * d + p.g * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  draw();
  if (parts.length) raf = requestAnimationFrame(frame);
  else {
    raf = 0;
    g2?.clearRect(0, 0, canvas!.width, canvas!.height);
  }
}

const snap = (v: number) => Math.round(v / 2) * 2;

function draw() {
  const c = g2;
  if (!c || !canvas) return;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, canvas.width, canvas.height);
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.imageSmoothingEnabled = false;
  for (const p of parts) {
    if (p.life < 0) continue;
    const k = p.life / p.max;
    if (p.flicker && Math.random() < 0.25) continue;
    c.globalAlpha = Math.max(0, 1 - k * k);
    c.fillStyle = p.color;
    c.strokeStyle = p.color;
    const s = Math.max(1, Math.round(p.size + p.grow * p.life));
    const x = snap(p.wob ? p.x + Math.sin(p.rot ?? 0) * p.wob : p.x);
    const y = snap(p.y);
    // A 1-pixel dark shadow keeps light particles readable on the parchment.
    if (p.shape === 'px' || p.shape === 'star' || p.shape === 'coin' || p.shape === 'note' || p.shape === 'glyph') {
      c.fillStyle = SHADOW;
      if (p.shape === 'star') {
        c.fillRect(x - s / 2 + 1, y - s * 1.5 + 1, s, s * 3);
        c.fillRect(x - s * 1.5 + 1, y - s / 2 + 1, s * 3, s);
      } else if (p.shape === 'note' || p.shape === 'glyph') {
        c.fillRect(x - s + 1, y - s * 2 + 1, s * 2, s * 3);
      } else {
        const h = p.shape === 'coin' ? s : s / 2;
        c.fillRect(x - h + 1, y - h + 1, h * 2, h * 2);
      }
      c.fillStyle = p.color;
    }
    switch (p.shape) {
      case 'flash':
        c.globalAlpha = 0.45 * (1 - k);
        c.fillRect(0, 0, window.innerWidth, window.innerHeight);
        break;
      case 'beam': {
        const bw = Math.max(2, s);
        c.globalAlpha = 0.55 * (1 - k);
        c.fillRect(x - bw / 2, 0, bw, y);
        c.fillStyle = '#ffffff';
        c.fillRect(x - bw / 6, 0, bw / 3, y);
        break;
      }
      case 'rune': {
        // a magic circle: two rings and eight glyph blocks, turning, growing with an ease-out
        const r = p.size + p.grow * (1 - Math.pow(1 - Math.min(1, p.life / 0.5), 3));
        const rot = p.rot ?? 0;
        c.globalAlpha = Math.min(1, 2.2 * (1 - k));
        c.lineWidth = 3;
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.stroke();
        c.lineWidth = 2;
        c.beginPath();
        c.arc(x, y, r * 0.8, 0, Math.PI * 2);
        c.stroke();
        for (let i = 0; i < 8; i++) {
          const a = rot + (i / 8) * Math.PI * 2;
          const gx = snap(x + Math.cos(a) * r * 0.9);
          const gy = snap(y + Math.sin(a) * r * 0.9);
          c.fillRect(gx - 4, gy - 4, 8, 8);
          c.fillStyle = '#ffffff';
          c.fillRect(gx - 2, gy - 2, 4, 4);
          c.fillStyle = p.color;
        }
        // a star inside the circle
        c.lineWidth = 2;
        c.beginPath();
        for (let i = 0; i <= 5; i++) {
          const a = -rot * 0.5 + (i * 4 * Math.PI) / 5 - Math.PI / 2;
          const px = x + Math.cos(a) * r * 0.78;
          const py = y + Math.sin(a) * r * 0.78;
          if (i) c.lineTo(px, py);
          else c.moveTo(px, py);
        }
        c.stroke();
        break;
      }
      case 'text': {
        // pops in with an overshoot, then floats; the Jester's text wobbles
        const pop = k < 0.15 ? 0.4 + (k / 0.15) * 0.9 : k < 0.25 ? 1.3 - ((k - 0.15) / 0.1) * 0.3 : 1;
        c.globalAlpha = k > 0.75 ? Math.max(0, (1 - k) / 0.25) : 1;
        c.save();
        c.translate(x, y);
        if (p.vr) c.rotate(Math.sin(p.rot ?? 0) * 0.12);
        c.scale(pop, pop);
        c.font = `${p.size}px "Alagard", "Pixelify Sans", ui-monospace, monospace`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.lineJoin = 'round';
        c.lineWidth = 8;
        c.strokeStyle = '#1f150d';
        c.strokeText(p.text ?? '', 0, 0);
        c.fillStyle = p.color;
        c.fillText(p.text ?? '', 0, 0);
        c.restore();
        break;
      }
      case 'confetti': {
        // a paper scrap that flips as it spins
        const rot = p.rot ?? 0;
        const cw = Math.max(1, Math.abs(Math.cos(rot)) * s);
        c.save();
        c.translate(x, y);
        c.rotate(rot * 0.35);
        c.fillRect(-cw / 2, -s / 3, cw, (s * 2) / 3);
        c.restore();
        break;
      }
      case 'px':
        c.fillRect(x - s / 2, y - s / 2, s, s);
        break;
      case 'feather': {
        // a small white feather that flips as it drifts
        const rot = p.rot ?? 0;
        c.save();
        c.translate(x, y);
        c.rotate(0.6 + Math.sin(rot) * 0.7);
        c.fillRect(-s, -s * 0.35, s * 2, s * 0.7);
        c.fillStyle = '#8f887d';
        c.fillRect(-s * 1.3, -1, s * 2.3, 2);
        c.restore();
        break;
      }
      case 'note': {
        // a quaver: head, stem and flag (the shadow block behind keeps it readable)
        const w = Math.max(2, Math.round(s / 2));
        c.fillRect(x - s, y - s / 2, s * 1.4, s);
        c.fillRect(x + s * 0.4 - w, y - s * 2, w, s * 2);
        c.fillRect(x + s * 0.4 - w, y - s * 2, s * 0.9, w);
        break;
      }
      case 'glyph': {
        // an ankh-like golden sign
        const w = Math.max(2, Math.round(s / 3));
        c.lineWidth = w;
        c.strokeRect(x - s / 2, y - s * 1.8, s, s);
        c.fillRect(x - w / 2, y - s * 0.8, w, s * 1.8);
        c.fillRect(x - s * 0.8, y - s * 0.3, s * 1.6, w);
        break;
      }
      case 'hbeam': {
        // a beam shooting out to both sides of (x, y)
        const len = p.grow * p.life;
        const h = Math.max(2, p.size);
        c.globalAlpha = 0.85 * (1 - k);
        c.fillRect(x - len, y - h / 2, len * 2, h);
        c.fillStyle = '#ffffff';
        c.fillRect(x - len, y - h / 6, len * 2, Math.max(1, h / 3));
        break;
      }
      case 'arc':
        c.lineWidth = 4;
        c.beginPath();
        c.arc(x, y, s, Math.PI, Math.PI * 2);
        c.stroke();
        break;
      case 'star':
        c.fillRect(x - s / 2, y - s * 1.5, s, s * 3);
        c.fillRect(x - s * 1.5, y - s / 2, s * 3, s);
        break;
      case 'coin':
        c.fillRect(x - s, y - s, s * 2, s * 2);
        c.fillStyle = '#fff6c8';
        if (Math.floor(p.life * 12) % 2) c.fillRect(x - s, y - s, Math.max(1, s / 2), s * 2);
        break;
      case 'streak': {
        const len = Math.min(40, Math.hypot(p.vx, p.vy) * 0.05 + 4);
        const a = Math.atan2(p.vy, p.vx);
        c.lineWidth = p.size;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x - Math.cos(a) * len, y - Math.sin(a) * len);
        c.stroke();
        break;
      }
      case 'ring':
      case 'bubble':
        c.lineWidth = p.shape === 'ring' ? 4 : 2;
        c.beginPath();
        c.arc(x, y, s, 0, Math.PI * 2);
        c.stroke();
        break;
      case 'cross': {
        const w = Math.max(4, s / 5);
        c.fillStyle = '#c98a1b'; // gold edge, so the white cross shows on parchment
        c.fillRect(x - w / 2 - 2, y - s - 2, w + 4, s * 2 + 4);
        c.fillRect(x - s * 0.7 - 2, y - s * 0.45 - 2, s * 1.4 + 4, w + 4);
        c.fillStyle = p.color;
        c.fillRect(x - w / 2, y - s, w, s * 2);
        c.fillRect(x - s * 0.7, y - s * 0.45, s * 1.4, w);
        break;
      }
      case 'bolt':
        if (!p.pts) break;
        for (const [w, col] of [[7, p.color], [2, '#ffffff']] as const) {
          c.lineWidth = w + (Math.random() < 0.5 ? 1 : 0);
          c.strokeStyle = col;
          c.beginPath();
          p.pts.forEach(([px, py], i) => (i ? c.lineTo(snap(px), snap(py)) : c.moveTo(snap(px), snap(py))));
          c.stroke();
        }
        break;
    }
  }
  c.globalAlpha = 1;
}
