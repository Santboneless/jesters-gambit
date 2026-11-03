// Pixel particle effects on one full-screen canvas above the table.
// Every rank has its own effect, tinted by the card's suit. Off when the player prefers reduced motion;
// fewer particles on phones. The animation loop only runs while particles are alive.
import type { Card, Suit } from '@wizard/game-engine';
import { SUIT_COLOURS } from '../art/data.ts';
import { ART_SUIT } from '../art/Pixel.tsx';
import { reducedMotion } from '../art/motion.ts';
import { voiceRank } from './synth.ts';

type Shape = 'px' | 'streak' | 'ring' | 'cross' | 'bolt' | 'coin' | 'bubble' | 'star' | 'flash' | 'beam' | 'rune' | 'text' | 'confetti';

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
};

type Pal = { main: string; dark: string; light: string; tint: string };

let canvas: HTMLCanvasElement | null = null;
let g2: CanvasRenderingContext2D | null = null;
let parts: P[] = [];
let raf = 0;
let last = 0;
let dpr = 1;

const small = () => typeof window !== 'undefined' && (window.innerWidth < 640 || matchMedia('(pointer: coarse)').matches);
const cap = () => (small() ? 160 : 450);
/** Particle count multiplier (phones get about half). */
const density = () => (small() ? 0.5 : 1);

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
  parts.push({ vx: 0, vy: 0, g: 0, drag: 0, life: 0, max: 0.8, size: 3, grow: 0, color: '#fff', shape: 'px', ...p });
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
  return SUIT_COLOURS[ART_SUIT[suit]]!;
}

/** Plays the card's effect centred on (x, y) in viewport pixels. Returns how hard the table should
 *  shake: 0 none, 1 a little (Troll), 2 hard (Dragon, Wizard). */
export function cardEffect(card: Card, x: number, y: number): 0 | 1 | 2 {
  if (reducedMotion() || !ensureCanvas()) return 0;
  if (card.kind === 'wizard') wizardFx(x, y);
  else if (card.kind === 'jester') jesterFx(x, y);
  else EFFECTS[voiceRank(card.rank)]?.(x, y, palette(card.suit));
  start();
  if (card.kind === 'wizard') return 2;
  if (card.kind === 'jester') return 0;
  const v = voiceRank(card.rank);
  return v === 13 ? 2 : v === 9 ? 1 : 0;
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
    const x = snap(p.x);
    const y = snap(p.y);
    // A 1-pixel dark shadow keeps light particles readable on the parchment.
    if (p.shape === 'px' || p.shape === 'star' || p.shape === 'coin') {
      c.fillStyle = SHADOW;
      if (p.shape === 'star') {
        c.fillRect(x - s / 2 + 1, y - s * 1.5 + 1, s, s * 3);
        c.fillRect(x - s * 1.5 + 1, y - s / 2 + 1, s * 3, s);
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
