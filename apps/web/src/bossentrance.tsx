// Choosing a story boss (D-086). `BossEntrance`: the card flies out of its tile, trembles and bursts, the boss leaps out
// of it, says its name and its greeting, and the card lands on the boss's page. `Versus`: you against the boss, before
// the cards are dealt. Both lie over the page and never move it; the page below changes while it is covered.
// They are children of the page's body, so that they lie over everything and still under the effects of the cards.
// Walls, banners, gears and sparks are painted on one coarse grid (whole pixels, like the cards), the characters and
// cards are the game's own. What it looks like goes with the look: FLAVOURS.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Boss, Card } from '@wizard/game-engine';
import { STAGE, LivingCard, drawShow } from './art/LivingCard.tsx';
import { CardBack } from './art/PixelCard.tsx';
import { useTitle } from './art/cover.ts';
import { mix, suitColours } from './art/Pixel.tsx';
import { SCENE } from './art/cards.ts';
import { hitMs, moveOf } from './art/moves.ts';
import { chosenLook } from './art/theme.ts';
import type { LookId } from './art/theme.ts';
import { stopCardFx } from './fx/cardfx.ts';
import { entranceSound, versusSound } from './fx/cardsounds.ts';
import { useKeys } from './keys.ts';
import { rectOf } from './rect.ts';
import './bossentrance.css';

type G = CanvasRenderingContext2D;
type Tint = { main: string; dark: string; light: string; tint: string };
type Ramp = readonly string[];
const TAU = Math.PI * 2;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, t: number) => { const k = clamp((t - a) / (b - a)); return k * k * (3 - 2 * k); };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]!;
/** Always the same "random" number for a place: walls don't flicker. */
const noise = (x: number, y: number) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };

const FIRE: Ramp = ['#fff3a6', '#fcb935', '#f1701f', '#c5301f', '#7a1522'];
const STEAM: Ramp = ['#ffffff', '#e8edf2', '#c3cedc', '#8d9ab0', '#55617a'];
const EMBER: Ramp = ['#fffbe0', '#ffd98a', '#f39a2b', '#d9762e'];
const INK = '#1d1622';
/** A boss without a colour of its own (the Jester, the Sorcerer). */
const NO_SUIT: Tint = { main: '#7a55b0', dark: '#3a2566', light: '#cfb3f3', tint: '#e6dcf2' };
const YOURS: Tint = { main: '#c98a2b', dark: '#6b3f14', light: '#ffd873', tint: '#fff2b0' };
const YOURS_TOO: Tint = { main: '#3d6fc4', dark: '#1c3568', light: '#9cc3ff', tint: '#e3eeff' };
const tintOf = (card: Card): Tint => (card.kind === 'number' ? suitColours(card.suit) : NO_SUIT);

// ---- one grid for everything that is painted ---------------------------------------------------
type Bit = { kind: 'dot' | 'puff' | 'flame' | 'shard' | 'cog'; x: number; y: number; vx: number; vy: number; g: number; drag: number; life: number; max: number; size: number; rot: number; vr: number; ramp: Ramp };
const bit = (b: Partial<Bit> & Pick<Bit, 'x' | 'y' | 'ramp'>): Bit => ({ kind: 'dot', vx: 0, vy: 0, g: 0, drag: 1.2, life: 0, max: 0.7, size: 1, rot: rnd(0, TAU), vr: rnd(-9, 9), ...b });
const cellOf = () => Math.max(2, Math.round(Math.min(window.innerWidth, window.innerHeight) / 200));

function disc(g: G, x: number, y: number, r: number) {
  for (let j = Math.ceil(y - r); j <= y + r; j++) {
    const w = Math.sqrt(Math.max(0, r * r - (j - y) ** 2));
    g.fillRect(Math.round(x - w), j, Math.max(1, Math.round(2 * w)), 1);
  }
}
/** A cogwheel: ink round it, lit from above. */
function cog(g: G, x: number, y: number, r: number, turn: number, teeth: number, [light, mid, dark]: Ramp, spokes = 0) {
  const shape = (rr: number, dy: number) => {
    g.beginPath();
    for (let i = 0; i < teeth; i++) {
      for (const [a, k] of [[-0.3, 0.84], [-0.2, 1], [0.2, 1], [0.3, 0.84]] as const) {
        const t = turn + ((i + a) / teeth) * TAU;
        g.lineTo(x + Math.cos(t) * rr * k, y + dy + Math.sin(t) * rr * k);
      }
    }
    g.closePath();
    g.arc(x, y + dy, rr * (spokes ? 0.62 : 0.3), 0, TAU, true);
    g.fill('evenodd');
  };
  g.fillStyle = INK;
  shape(r + 1.6, 0);
  g.fillStyle = dark!;
  shape(r, 0);
  g.fillStyle = mid!;
  shape(r - 0.6, -0.8);
  g.strokeStyle = light!;
  g.lineWidth = 1.2;
  g.beginPath();
  g.arc(x, y, r * 0.76, -2.7, -0.8);
  g.stroke();
  if (spokes) {
    for (const [c, w] of [[INK, r * 0.16 + 2.4], [mid!, r * 0.16]] as const) {
      g.strokeStyle = c;
      g.lineWidth = w;
      g.beginPath();
      for (let i = 0; i < spokes; i++) { const a = turn + (i * Math.PI) / spokes; g.moveTo(x - Math.cos(a) * r * 0.66, y - Math.sin(a) * r * 0.66); g.lineTo(x + Math.cos(a) * r * 0.66, y + Math.sin(a) * r * 0.66); }
      g.stroke();
    }
    g.fillStyle = INK; disc(g, x, y, r * 0.2 + 1);
    g.fillStyle = light!; disc(g, x, y, r * 0.2);
  }
}
function drawBits(g: G, bits: readonly Bit[]) {
  g.globalAlpha = 1;
  for (const b of bits) {
    if (b.life < 0) continue;
    const k = b.life / b.max;
    const c = b.ramp[Math.min(b.ramp.length - 1, Math.floor(k * b.ramp.length))]!;
    if (b.kind === 'flame') {
      // Narrower towards its tip, no outline: many of them make one fire.
      const r = b.size * (1 - k * 0.8);
      g.fillStyle = c;
      disc(g, b.x, b.y, r);
    } else if (b.kind === 'puff') {
      const r = b.size * (0.5 + 0.6 * Math.sqrt(k)) * (k > 0.7 ? 1 - (k - 0.7) * 2.6 : 1);
      if (r < 0.6) continue;
      // A few lumps that stick together, so it reads as a cloud and not as a ball.
      const lumps = r > 2.6 ? [[0, 0, r], ...[0, 1, 2].map((i) => [Math.cos(b.rot + i * 2.1) * r * 0.78, Math.sin(b.rot + i * 2.1) * r * 0.6, r * (0.5 + 0.12 * i)])] : [[0, 0, r]];
      g.fillStyle = INK;
      for (const [dx, dy, q] of lumps) disc(g, b.x + dx!, b.y + dy!, q! + 1);
      g.fillStyle = c;
      for (const [dx, dy, q] of lumps) disc(g, b.x + dx!, b.y + dy!, q!);
      if (r > 3 && b.ramp !== FIRE) { g.fillStyle = b.ramp[0]!; disc(g, b.x - r * 0.25, b.y - r * 0.4, r * 0.36); }
    } else if (b.kind === 'cog') cog(g, b.x, b.y, b.size, b.rot, 7, b.ramp);
    else if (b.kind === 'shard') {
      const pts = [0, 1, 2, 3].map((i) => { const a = b.rot + (i * TAU) / 4; const r = b.size * (i % 2 ? 0.62 : 1); return [b.x + Math.cos(a) * r, b.y + Math.sin(a) * r] as const; });
      for (const [col, grow] of [[INK, 1.4], [b.ramp[Math.floor(b.size) % 2]!, 1]] as const) {
        g.fillStyle = col;
        g.beginPath();
        for (const [x, y] of pts) g.lineTo(b.x + (x - b.x) * grow, b.y + (y - b.y) * grow);
        g.fill();
      }
    } else { const s = k < 0.4 ? b.size + 1 : b.size; g.fillStyle = c; g.fillRect(Math.round(b.x), Math.round(b.y), s, s); }
  }
}
function moveBits(bits: Bit[], dt: number): Bit[] {
  const live = bits.filter((b) => (b.life += dt) < b.max);
  for (const b of live) {
    if (b.life < 0) continue;
    const d = Math.exp(-b.drag * dt);
    b.vx *= d; b.vy = b.vy * d + b.g * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.rot += b.vr * dt;
  }
  return live;
}
/** The shock that runs out from a blow. */
function shock(g: G, x: number, y: number, k: number, reach: number, colours: Ramp) {
  colours.forEach((c, i) => {
    const q = clamp((k - i * 0.16) / (1 - i * 0.16));
    if (q <= 0 || q >= 1) return;
    g.globalAlpha = 1 - q;
    g.strokeStyle = c;
    g.lineWidth = Math.max(1, 7 * (1 - q));
    g.beginPath();
    g.arc(x, y, reach * Math.sqrt(q), 0, TAU);
    g.stroke();
  });
  g.globalAlpha = 1;
}

// ---- the looks ---------------------------------------------------------------------------------
type Flavour = {
  cls: string;
  /** The wall behind everything, in the boss's (or your) colour: brightness 0..1 and which of its materials. */
  wall: (x: number, y: number, c: Tint) => string;
  /** What hangs or turns behind the boss. `open`: 0..1 since the burst; `heat`: 0..1 before it. */
  behind: (g: G, t: number, c: Tint, at: { x: number; y: number; r: number }, open: number, heat: number) => void;
  /** All the time, from both sides. */
  air: (out: Bit[], w: number, h: number) => void;
  /** n pieces that fly off a blow at x, y; `v`: how fast. Smoke and fire (`soft`) can go behind the boss, so its face stays free. */
  burst: (hard: Bit[], soft: Bit[], x: number, y: number, n: number, v: number, c: Tint) => void;
  /** Something that keeps coming out of the seam while the two sides push. */
  leak: (x: number, y: number) => Bit;
  /** The seam between you and the boss, across a strip: d is the distance from its middle, along how far down it is. */
  seam: (d: number, along: number) => string | null;
  shocks: Ramp;
};
const away = (v: number, up = 0) => { const a = rnd(0, TAU); const s = v * rnd(0.35, 1.25); return { vx: Math.cos(a) * s, vy: Math.sin(a) * s - up }; };

const FLAVOURS: Record<LookId, Flavour> = {
  // Stone, fire and a torn banner.
  medieval: {
    cls: 'stone',
    wall: (x, y, c) => {
      const row = Math.floor(y / 13);
      const bx = x + (row % 2 ? 13 : 0);
      const col = Math.floor(bx / 26);
      const [u, v] = [bx - col * 26, y - row * 13];
      const base = mix(['#4a4358', '#544c62', '#413a4e'][Math.floor(noise(col, row) * 3)]!, c.dark, 0.45);
      if (u === 25 || v === 12) return mix(base, '#0d0914', 0.75);
      if (u === 0 || v === 0) return mix(base, c.light, 0.2);
      if (u === 24 || v === 11) return mix(base, '#0d0914', 0.35);
      return noise(x, y) > 0.965 ? mix(base, '#0d0914', 0.3) : base;
    },
    behind: (g, t, c, { x, y, r }, open) => {
      const [w, h] = [g.canvas.width, g.canvas.height];
      for (const side of [0.07, 0.93]) {
        const [tx, ty] = [Math.round(w * side), Math.round(h * 0.42)];
        g.globalAlpha = 0.14 + 0.04 * Math.sin(t / 60 + side * 9);
        g.fillStyle = '#fcb935';
        for (const q of [34, 24, 15]) disc(g, tx, ty - 6, q);
        g.globalAlpha = 1;
        for (const [px, py, pw, ph, col] of [[-3, 0, 7, 30, INK], [-2, 1, 5, 28, '#6b4526'], [-2, 1, 2, 28, '#8b5a2b'], [-6, -2, 13, 7, INK], [-5, -1, 11, 5, '#5c596d'], [-5, -1, 11, 2, '#8b889b'], [-5, 14, 11, 5, INK], [-4, 15, 9, 3, '#5c596d']] as const) { g.fillStyle = col; g.fillRect(tx + px, ty + py, pw, ph); }
      }
      if (open <= 0) return;
      const drop = Math.min(1, open * 1.15);
      const half = Math.round(r * 1.02);
      const long = Math.round((y + r * 1.15) * drop);
      for (let i = -half; i <= half; i++) {
        const sway = Math.round(Math.sin(i * 0.09 + t / 170) * 2.4 * drop);
        const torn = Math.round(noise(Math.floor(i / 3), 7) * r * 0.3 + (Math.abs(i % 23) < 3 ? r * 0.2 : 0));
        const end = Math.max(0, long - torn + sway);
        const e = half - Math.abs(i);
        const fold = Math.sin(i * 0.16 + t / 260);
        g.fillStyle = e < 2 ? INK : e < 5 ? '#f4c542' : e < 6 ? '#8a5a1e' : fold > 0.45 ? mix(c.main, c.light, 0.18) : fold < -0.5 ? mix(c.dark, INK, 0.2) : mix(c.main, c.dark, 0.45);
        g.fillRect(Math.round(x) + i, 0, 1, end);
        g.fillStyle = INK;
        g.fillRect(Math.round(x) + i, end, 1, 2);
      }
    },
    air: (out, w, h) => {
      for (const side of [0.07, 0.93]) for (let i = 0; i < 2; i++) out.push(bit({ kind: 'flame', x: w * side + rnd(-3, 3), y: h * 0.42 - 4, vx: rnd(-6, 6), vy: rnd(-62, -34), drag: 0.4, max: rnd(0.25, 0.55), size: rnd(3.5, 6), ramp: FIRE }));
      if (Math.random() < 0.6) out.push(bit({ x: rnd(0, w), y: h + 2, vx: rnd(-8, 8), vy: rnd(-90, -40), drag: 0.2, max: rnd(0.9, 1.8), ramp: EMBER }));
    },
    leak: (x, y) => bit({ kind: 'puff', x, y, vx: rnd(-9, 9), vy: rnd(-60, -24), drag: 0.8, max: rnd(0.25, 0.5), size: rnd(3, 6.5), ramp: FIRE }),
    burst: (out, soft, x, y, n, v, c) => {
      for (let i = 0; i < n; i++) out.push(bit({ kind: 'shard', x, y, ...away(v, v * 0.25), g: v * 1.5, drag: 0.7, max: rnd(0.8, 1.3), size: rnd(2.4, 6.5), ramp: [mix('#8a8298', c.main, 0.25), mix('#5c5469', c.dark, 0.3)] }));
      for (let i = 0; i < n * 1.1; i++) soft.push(bit({ kind: 'puff', x, y, ...away(v * 1.1), drag: 2.2, max: rnd(0.4, 0.9), size: rnd(4, 10), ramp: FIRE }));
      for (let i = 0; i < n * 2; i++) out.push(bit({ x, y, ...away(v * 1.3), g: v * 0.6, max: rnd(0.5, 1.1), ramp: EMBER, size: 2 }));
    },
    seam: (d, along) => {
      const edge = 5 + Math.round(noise(Math.floor(along / 4), 3) * 3);
      const a = Math.abs(d);
      if (a > edge) return null;
      if (a >= edge - 1) return INK;
      if (Math.floor(along) % 15 === 0) return '#2b2436';
      return d < -edge + 3 ? '#c9c4d6' : d > edge - 4 ? '#4f485d' : noise(Math.floor(along / 2), Math.floor(d)) > 0.86 ? '#6d667c' : '#8a8499';
    },
    shocks: ['#fffbe0', '#fcb935', '#c5301f'],
  },
  // Riveted plates, gears and steam.
  clockwork: {
    cls: 'brass',
    wall: (x, y, c) => {
      const [u, v] = [((x % 44) + 44) % 44, ((y % 30) + 30) % 30];
      const base = mix(noise(Math.floor(x / 44), Math.floor(y / 30)) > 0.5 ? '#4b3a34' : '#41322f', c.dark, 0.42);
      if (u === 43 || v === 29) return mix(base, '#0d0914', 0.8);
      if (u === 0 || v === 0) return mix(base, '#f8d050', 0.28);
      for (const [rx, ry] of [[4, 4], [39, 4], [4, 25], [39, 25]] as const) {
        const [dx, dy] = [u - rx, v - ry];
        if (Math.abs(dx) + Math.abs(dy) < 3) return dx + dy < 0 ? '#e8b45a' : dx + dy === 0 ? '#a8702a' : '#3a2118';
      }
      return (y + Math.floor(noise(Math.floor(x / 9), y) * 2)) % 7 === 0 ? mix(base, '#f8d050', 0.07) : base;
    },
    behind: (g, t, c, { x, y, r }, open, heat) => {
      // They run up to speed before the burst; in steps, like a clock.
      const turn = Math.round((t / 900 + 5 * heat ** 3 + open * 0.6) * 24) / 24;
      const brass: Ramp = ['#ffe27a', '#c98a2b', '#7a4a1c'];
      const iron: Ramp = [mix('#aab2c2', c.light, 0.3), mix('#596074', c.main, 0.35), mix('#2b2e3a', c.dark, 0.4)];
      cog(g, x - r * 1.75, y + r * 0.95, r * 0.72, -turn * 1.7, 13, brass, 2);
      cog(g, x + r * 1.75, y - r * 0.75, r * 0.72, -turn * 1.7 + 0.2, 13, brass, 2);
      cog(g, x, y, r * (1.18 + 0.1 * open), turn, 20, iron, 0);
      cog(g, x, y, r * (0.62 + 0.42 * open), -turn * 1.3, 16, brass, 3);
    },
    air: (out, w, h) => {
      const jet = Math.floor(performance.now() / 420) % 3;
      for (const [side, dir] of [[0, 1], [1, -1]] as const) if (jet !== side) out.push(bit({ kind: 'puff', x: side * w - dir * 2, y: h * (side ? 0.3 : 0.62) + rnd(-2, 2), vx: dir * rnd(60, 130), vy: rnd(-34, -6), drag: 2.2, max: rnd(0.4, 0.8), size: rnd(3, 7), ramp: STEAM }));
      if (Math.random() < 0.4) out.push(bit({ x: rnd(0, w), y: -2, vx: rnd(-14, 14), vy: rnd(10, 50), g: 90, max: rnd(0.8, 1.4), ramp: EMBER }));
    },
    leak: (x, y) => bit({ kind: 'puff', x, y, vx: (Math.random() < 0.5 ? -1 : 1) * rnd(40, 110), vy: rnd(-40, -6), drag: 2.4, max: rnd(0.3, 0.6), size: rnd(3, 6.5), ramp: STEAM }),
    burst: (out, soft, x, y, n, v) => {
      for (let i = 0; i < n * 0.55; i++) out.push(bit({ kind: 'cog', x, y, ...away(v, v * 0.3), g: v * 1.4, drag: 0.7, max: rnd(0.9, 1.4), size: rnd(4, 9), ramp: pick([['#ffe27a', '#dc9b2a', '#7a4a1c'], ['#ffd6a6', '#c2623c', '#5e1f1a'], ['#aab2c2', '#70778a', '#2b2e3a']]) }));
      for (let i = 0; i < n * 1.3; i++) soft.push(bit({ kind: 'puff', x, y, ...away(v * 1.2), drag: 2.4, max: rnd(0.45, 1), size: rnd(4, 10), ramp: STEAM }));
      for (let i = 0; i < n * 2; i++) out.push(bit({ x, y, ...away(v * 1.4), g: v * 0.8, max: rnd(0.4, 1), ramp: EMBER, size: 2 }));
    },
    seam: (d, along) => {
      const a = Math.abs(d);
      if (a > 6) return null;
      if (a === 6) return INK;
      const u = ((Math.floor(along) % 16) + 16) % 16;
      if (a < 2.5 && Math.abs(u - 8) + a < 3.2) return u - 8 + d < 0 ? '#fff2b0' : u - 8 + d > 1 ? '#5e3014' : '#dc9b2a';
      return d <= -4 ? '#f8d050' : d >= 4 ? '#6b3d17' : a === 3 ? '#a3621b' : '#c98a2b';
    },
    shocks: ['#ffffff', '#c3cedc', '#dc9b2a'],
  },
};

/** The wall as a picture, darker towards its edges in a few dithered steps. */
function paintWall(w: number, h: number, f: Flavour, c: Tint, cx: number, cy: number, dim: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  const img = g.createImageData(w, h);
  const known = new Map<string, [number, number, number]>();
  const far = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const hex = f.wall(x, y, c);
      let rgb = known.get(hex);
      if (!rgb) known.set(hex, (rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]));
      const d = (Math.hypot(x - cx, y - cy) / far) * 6 + [0, 0.5, 0.75, 0.25][(x & 1) + 2 * (y & 1)]!;
      const k = [1.12, 1, 0.82, 0.64, 0.47, 0.34, 0.26][Math.min(6, Math.floor(d))]! * dim;
      const i = (y * w + x) * 4;
      img.data[i] = rgb[0] * k; img.data[i + 1] = rgb[1] * k; img.data[i + 2] = rgb[2] * k; img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return canvas;
}
/** Light that turns behind the boss. */
function rays(g: G, x: number, y: number, t: number, c: Tint, power: number) {
  if (power <= 0) return;
  const far = Math.hypot(g.canvas.width, g.canvas.height);
  const turn = Math.round(t / 50) * 0.018;
  for (let i = 0; i < 14; i++) {
    const a = turn + (i / 14) * TAU;
    const half = (i % 2 ? 0.07 : 0.12) * (0.8 + 0.2 * Math.sin(t / 90 + i * 2));
    g.globalAlpha = power * (i % 2 ? 0.2 : 0.34);
    g.fillStyle = i % 2 ? c.tint : c.light;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a - half) * far, y + Math.sin(a - half) * far);
    g.lineTo(x + Math.cos(a + half) * far, y + Math.sin(a + half) * far);
    g.fill();
  }
  g.globalAlpha = 1;
}

// ---- what both have in common ------------------------------------------------------------------
/** Runs `frame` until it says that it is over; `skip` ends it. Keys never reach the page below (its button has focus). */
function useScene(frame: (t: number, dt: number) => boolean, begin: () => () => void, onDone: () => void): () => void {
  useKeys({}, { cover: true });
  const live = useRef({ frame, onDone, over: false, t: 0 });
  live.current.frame = frame;
  live.current.onDone = onDone;
  const finish = () => {
    if (live.current.over) return;
    live.current.over = true;
    live.current.onDone();
  };
  useEffect(() => {
    live.current.over = false;
    const end = begin();
    const t0 = performance.now();
    let last = t0;
    let raf = 0;
    const step = (now: number) => {
      const t = (live.current.t = Math.max(0, now - t0));
      const more = live.current.frame(t, Math.min(0.05, (now - last) / 1000));
      last = now;
      if (more) raf = requestAnimationFrame(step);
      else finish();
    };
    raf = requestAnimationFrame(step);
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat && ['Enter', 'Escape', ' '].includes(e.key)) skip();
    };
    window.addEventListener('keydown', key, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', key, true);
      end();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // The second half of a double click doesn't count.
  const skip = () => { if (live.current.t > 180) finish(); };
  return skip;
}
/** Fits a canvas to the window; true if its size changed. */
function fit(c: HTMLCanvasElement, cell: number): boolean {
  const [w, h] = [Math.ceil(window.innerWidth / cell), Math.ceil(window.innerHeight / cell)];
  if (c.width === w && c.height === h) return false;
  c.width = w;
  c.height = h;
  c.style.width = `${w * cell}px`;
  c.style.height = `${h * cell}px`;
  return true;
}
const vars = (o: Record<string, string | number>) => o as CSSProperties;
/** Letters that slam in one after the other. */
function Slam({ text }: { text: string }): ReactNode {
  return [...text].map((ch, i) => <span key={i} style={vars({ '--i': i })}>{ch === ' ' ? '\u00a0' : ch}</span>);
}

// ---- the entrance ------------------------------------------------------------------------------
type Box = { x: number; y: number; h: number };
const boxOf = (el: Element | null | undefined): Box | null => {
  const r = el && rectOf(el);
  return r?.height ? { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height } : null;
};
const LONG = { arrive: 400, burst: 860, name: 1060, title: 1420, line: 1560 };
/** The boss has been here before: a card, a bang, a name. */
const SHORT = { arrive: 330, burst: 330, name: 300, title: 440, line: 0, out: 720, end: 1000 };
/** The flash falls into the first steps out of the card. */
const LEAD = 130;

export function BossEntrance({ boss, card, from, line, short, onCover, onDone }: {
  boss: Boss;
  card: Card;
  /** The card in the list that was clicked: it flies from there. */
  from: Element | null;
  /** The greeting (the boss's page says the same). */
  line: string;
  short: boolean;
  /** The page is covered: the boss's own page may come up below. */
  onCover: () => void;
  onDone: () => void;
}) {
  const f = FLAVOURS[chosenLook()];
  const tint = tintOf(card);
  const at = short ? SHORT : LONG;
  // The character has to be back in its card before that lands on the page.
  const out = short ? SHORT.out : LONG.burst - LEAD + moveOf(card).ms * 0.97;
  const end = short ? SHORT.end : out + 380;
  const back = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const flyer = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState(0);
  const [start] = useState(() => boxOf(from));
  const s = useRef({ bits: [] as Bit[], front: [] as Bit[], wall: null as HTMLCanvasElement | null, stage: 0, covered: false, burst: false, over: false });
  const cover = useRef(onCover);
  cover.current = onCover;

  /** As big as the window allows, with room above it for the leap and below for the name. */
  const place = (): Box => {
    const [w, h] = [window.innerWidth, window.innerHeight];
    const size = Math.min(h * 0.51, w * 0.78);
    return { x: w / 2, y: h * (w < h ? 0.45 : 0.455), h: size };
  };
  const [zoom] = useState(() => place().h / 216);

  const frame = (t: number, dt: number): boolean => {
    const q = s.current;
    const cell = cellOf();
    const g = back.current!.getContext('2d')!;
    const g2 = front.current!.getContext('2d')!;
    const mid = place();
    if (fit(back.current!, cell) || !q.wall) q.wall = paintWall(back.current!.width, back.current!.height, f, tint, mid.x / cell, mid.y / cell, 0.9);
    fit(front.current!, cell);
    const { width: W, height: H } = g.canvas;
    const [cx, cy] = [mid.x / cell, mid.y / cell];
    if (!q.covered && t >= (short ? 150 : at.arrive)) { q.covered = true; cover.current(); }
    // Where the page has its card; asked again every time, the page may still be scrolled when it comes up.
    const goal = q.covered && (short || t >= out) ? boxOf(document.querySelector('.boss-meet .boss-card .cardwrap')) : null;

    const src = start ?? { x: window.innerWidth / 2, y: window.innerHeight * 1.2, h: mid.h * 0.7 };
    // The card: out of its tile, spinning, to the middle; it trembles until it bursts; at the end it lands on the page.
    const known = short && goal ? smooth(150, at.arrive, t) : 0;
    const lands = known ? { x: lerp(mid.x, goal!.x, known), y: lerp(mid.y, goal!.y, known), h: lerp(src.h, goal!.h, known) } : short ? { ...mid, h: src.h } : mid;
    const k = smooth(0, at.arrive, t);
    const away2 = smooth(out, end - 30, t);
    let x = lerp(src.x, lands.x, k);
    let y = lerp(src.y, lands.y, k) - Math.sin(k * Math.PI) * window.innerHeight * 0.07;
    let h = lerp(src.h, lands.h, k) * (1 + 0.12 * Math.sin(k * Math.PI));
    let spin = short || t > at.arrive ? 1 : Math.cos(k * TAU);
    const heat = short ? 0 : smooth(at.arrive, at.burst, t) * (t < at.burst ? 1 : 0);
    if (heat) { const a = 2 + 9 * heat; x += rnd(-a, a); y += rnd(-a, a); h *= 1 + 0.1 * heat; }
    const kick = clamp(1 - (t - at.burst) / 240);
    if (t >= at.burst && kick > 0) h *= 1 + 0.14 * kick;
    if (!short && away2 > 0 && goal) { x = lerp(x, goal.x, away2); y = lerp(y, goal.y, away2); h = lerp(h, goal.h, away2); }
    if (Math.abs(spin) < 0.06) spin = 0.06;
    const el = flyer.current!;
    el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${(h / (216 * zoom)) * Math.abs(spin)}, ${h / (216 * zoom)}) rotate(${short ? 0 : heat ? rnd(-2.4, 2.4) * heat : (1 - k) * -10}deg)`;
    el.classList.toggle('turned', spin < 0);
    el.style.filter = heat ? `brightness(${1 + 1.3 * heat ** 2})` : '';

    // Behind it
    const seen = smooth(0, short ? 140 : at.arrive - 40, t) * (1 - (short ? smooth(SHORT.out - 100, end, t) : smooth(out, end - 60, t)));
    root.current!.style.setProperty('--seen', seen.toFixed(3));
    const open = smooth(at.burst - 20, at.burst + 360, t);
    g.globalAlpha = 1;
    g.drawImage(q.wall, 0, 0);
    const r = Math.min(W * 0.4, H * 0.33);
    f.behind(g, t, tint, { x: cx, y: cy, r }, open, heat);
    rays(g, cx, cy, t, tint, short ? 0.8 * open : 0.75 * heat ** 2 + 0.85 * open);
    if (t > 60 && t < out) f.air(q.bits, W, H);
    if (heat > 0.1) for (let i = 0; i < 3; i++) { const a = rnd(0, TAU); const d = r * rnd(1, 1.9); q.bits.push(bit({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, vx: -Math.cos(a) * d * 2.6, vy: -Math.sin(a) * d * 2.6, drag: 0, max: 0.34, ramp: ['#ffffff', tint.light, tint.main], size: 2 })); }
    if (t < at.arrive) for (let i = 0; i < 3; i++) q.front.push(bit({ x: x / cell + rnd(-6, 6), y: y / cell + rnd(-8, 8), vx: rnd(-12, 12), vy: rnd(-10, 26), max: rnd(0.25, 0.5), ramp: ['#ffffff', tint.light, tint.main, tint.dark], size: 2 }));
    drawBits(g, q.bits);

    // The burst
    if (!q.burst && t >= at.burst) {
      q.burst = true;
      f.burst(q.front, q.bits, short ? x / cell : cx, short ? y / cell : cy, short ? 12 : W < 260 ? 26 : 38, Math.min(W, H) * (short ? 0.9 : 1.5), tint);
    }
    g2.globalAlpha = 1;
    g2.clearRect(0, 0, W, H);
    const [bx, by] = short ? [lands.x / cell, lands.y / cell] : [cx, cy];
    shock(g2, bx, by, (t - at.burst) / (short ? 420 : 620), Math.hypot(W, H) * (short ? 0.4 : 0.62), f.shocks);
    drawBits(g2, q.front);
    const flash = short ? 0 : t < at.burst - 40 ? 0 : t < at.burst + 50 ? 0.95 : t < at.burst + 110 ? 0.55 : t < at.burst + 170 ? 0.22 : 0;
    if (flash) { g2.globalAlpha = flash; g2.fillStyle = '#ffffff'; g2.fillRect(0, 0, W, H); }
    q.bits = moveBits(q.bits, dt);
    q.front = moveBits(q.front, dt);

    const now = t >= out - (short ? 40 : 60) ? 4 : at.line && t >= at.line ? 3 : t >= at.title ? 2 : t >= at.name ? 1 : 0;
    if (now !== q.stage) setStage((q.stage = now));
    return !(q.over = t >= end);
  };
  const skip = useScene(
    frame,
    () => {
      s.current = { bits: [], front: [], wall: null, stage: 0, covered: false, burst: false, over: false };
      // The card isn't in its tile while it flies.
      const tile = from as HTMLElement | null;
      if (tile) tile.style.visibility = 'hidden';
      const hush = entranceSound({ arrive: at.arrive, burst: at.burst, name: at.name, letters: boss.name.length, brass: f.cls === 'brass', short });
      return () => { if (!s.current.over) { hush(); stopCardFx(); } if (tile) tile.style.visibility = ''; };
    },
    () => { if (!s.current.covered) cover.current(); onDone(); },
  );

  return createPortal(
    <>
    <div className="be" ref={root} aria-hidden="true" onClick={skip}>
      <canvas ref={back} className="be-back" />
      <div className="be-card" ref={flyer}>
        <span className="cardwrap be-face" style={{ zoom }}><LivingCard card={card} delay={LONG.burst - LEAD} cue={short ? -1 : 0} fx /></span>
        <span className="cardwrap be-rear" style={{ zoom }}><CardBack /></span>
      </div>
      <canvas ref={front} className="be-front" />
    </div>
    {/* Over the character's own effects, so the name can always be read. */}
    <div className={`be-words ${f.cls} ${short ? 'short' : ''} ${stage === 4 ? 'gone' : ''}`} aria-hidden="true" style={vars({ '--cd': tint.dark })}>
      {stage > 0 && <p className="be-name" style={vars({ '--n': Math.max(5, boss.name.length) })}><Slam text={boss.name} /></p>}
      {stage > 1 && <p className="be-title">{boss.title}</p>}
      {stage > 2 && !short && <p className="be-line">{line}</p>}
    </div>
    </>,
    document.body,
  );
}

// ---- you against the boss ----------------------------------------------------------------------
const VS = { shut: 270, clash: 660, under: 1500, part: 1660, end: 2080 };

export function Versus({ boss, card, you, onCover, onDone }: {
  /** As it plays at this difficulty (its life). */
  boss: Boss;
  card: Card;
  you: string;
  /** The page is covered: deal the cards below. */
  onCover: () => void;
  onDone: () => void;
}) {
  const f = FLAVOURS[chosenLook()];
  const theirs = tintOf(card);
  const mine = card.kind === 'number' && card.suit === 'diamonds' ? YOURS_TOO : YOURS;
  const canvas = useRef<HTMLCanvasElement>(null);
  const figure = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const sides = useRef<(HTMLDivElement | null)[]>([]);
  const [stage, setStage] = useState(0);
  const s = useRef({ bits: [] as Bit[], halves: null as HTMLCanvasElement[] | null, stage: 0, covered: false, clashed: false });
  const cover = useRef(onCover);
  cover.current = onCover;

  /** The two halves with their edge of the seam, each on a picture of its own. */
  const halves = (W: number, H: number, tall: boolean) => ([mine, theirs] as const).map((c, side) => {
    const pic = paintWall(W, H, f, c, W * (tall ? 0.5 : side ? 0.76 : 0.24), H * (tall ? (side ? 0.25 : 0.75) : 0.5), 1.15);
    const g = pic.getContext('2d')!;
    // Streaks towards the seam
    g.fillStyle = c.main;
    for (let i = 0; i < 26; i++) {
      g.globalAlpha = 0.1 + 0.16 * noise(i, side);
      const w = 2 + Math.floor(noise(i, 9) * 7);
      if (tall) g.fillRect(Math.floor(noise(i, 5 + side) * W), 0, w, H);
      else g.fillRect(0, Math.floor(noise(i, 5 + side) * H), W, w);
    }
    g.globalAlpha = 1;
    const cut = seamAt(W, H, tall);
    for (let i = 0; i < (tall ? W : H); i++) {
      const m = Math.round(cut(i));
      if (tall) { if (side) g.clearRect(i, m, 1, H); else g.clearRect(i, 0, 1, m); } else if (side) g.clearRect(0, i, m, 1); else g.clearRect(m, i, W, 1);
      for (let d = side ? 0 : -9; d <= (side ? 9 : -1); d++) {
        const dd = tall ? -d - 1 : d;
        const col = f.seam(d, i);
        if (!col) continue;
        g.fillStyle = col;
        if (tall) g.fillRect(i, m + dd, 1, 1); else g.fillRect(m + d, i, 1, 1);
      }
    }
    return pic;
  });

  const frame = (t: number, dt: number): boolean => {
    const q = s.current;
    const cell = cellOf();
    const g = canvas.current!.getContext('2d')!;
    const resized = fit(canvas.current!, cell);
    const { width: W, height: H } = g.canvas;
    const tall = window.innerHeight > window.innerWidth;
    if (resized || !q.halves) q.halves = halves(W, H, tall);
    const shut = clamp(t / VS.shut) ** 2;
    const part = clamp((t - VS.part) / (VS.end - VS.part)) ** 2;
    // They bounce a little when they meet, and again at the clash.
    const jolt = t > VS.shut && t < VS.shut + 140 ? Math.sin(((t - VS.shut) / 140) * Math.PI) * 0.018 : t > VS.clash - 130 && t < VS.clash ? Math.sin(((t - VS.clash + 130) / 130) * Math.PI) * 0.045 : 0;
    const apart = Math.round((tall ? H : W) * ((1 - shut) * 0.66 + part * 0.68 + jolt));
    g.clearRect(0, 0, W, H);
    const shake = t > VS.clash && t < VS.clash + 380 ? Math.ceil(5 * (1 - (t - VS.clash) / 380)) : t > VS.shut && t < VS.shut + 120 ? 2 : 0;
    const [sx, sy] = [Math.round(rnd(-shake, shake)), Math.round(rnd(-shake, shake))];
    const seam = seamAt(W, H, tall);
    const [cx, cy] = [W / 2, H / 2];
    if (jolt > 0.004) { g.fillStyle = '#fff3c4'; g.fillRect(0, 0, W, H); }
    // Drawn at rest first: the shake must not open a gap at the edge of the window.
    for (const [ox, oy] of shake ? [[0, 0], [sx, sy]] : [[0, 0]]) q.halves.forEach((pic, side) => g.drawImage(pic, tall ? ox! : (side ? 1 : -1) * apart + ox!, tall ? (side ? -1 : 1) * apart + oy! : oy!));
    sides.current.forEach((el, side) => {
      if (el) el.style.transform = tall ? `translate(${sx * cell}px, ${((side ? -1 : 1) * apart + sy) * cell}px)` : `translate(${((side ? 1 : -1) * apart + sx) * cell}px, ${sy * cell}px)`;
    });

    // The boss is out of its card and strikes when the two sides clash.
    const move = moveOf(card);
    const hit = hitMs(card) / move.ms;
    const pose = t < VS.clash ? lerp(Math.max(0.14, hit - 0.3), hit, clamp((t - 120) / (VS.clash - 120))) : Math.min(0.86, hit + ((t - VS.clash) / move.ms) * 0.7);
    drawShow(figure.current!.getContext('2d')!, card, pose);

    // Sparks: along the whole seam when they shut, out of the middle at the clash, and a glow while they push
    const along = (n: number, v: number) => { for (let i = 0; i < n; i++) { const p = rnd(0, tall ? W : H); const m = seam(p); const [x, y] = tall ? [p, m] : [m, p]; q.bits.push(bit({ x, y, ...away(v), g: v * 0.7, max: rnd(0.25, 0.6), ramp: EMBER, size: 2 })); } };
    if (q.stage === 0 && t >= VS.shut) along(60, 110);
    if (!q.clashed && t >= VS.clash) { q.clashed = true; f.burst(q.bits, q.bits, cx, cy, W < 260 ? 22 : 32, Math.min(W, H) * 1.35, theirs); }
    if (t > VS.shut && t < VS.part) along(2, 60);
    if (t > VS.clash && t < VS.part) { const p = rnd(0, tall ? W : H); const m = seam(p); q.bits.push(tall ? f.leak(p, m) : f.leak(m, p)); }
    if (t > VS.clash && t < VS.part) shock(g, cx, cy, (t - VS.clash) / 560, Math.hypot(W, H) * 0.6, f.shocks);
    drawBits(g, q.bits);
    const flash = t >= VS.clash && t < VS.clash + 45 ? 0.9 : t >= VS.clash && t < VS.clash + 100 ? 0.4 : 0;
    if (flash) { g.globalAlpha = flash; g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    q.bits = moveBits(q.bits, dt);

    if (!q.covered && t >= VS.under) { q.covered = true; cover.current(); }
    const now = t >= VS.part ? 3 : t >= VS.clash ? 2 : t >= VS.shut ? 1 : 0;
    if (now !== q.stage) setStage((q.stage = now));
    return t < VS.end;
  };
  const skip = useScene(
    frame,
    () => {
      s.current = { bits: [], halves: null, stage: 0, covered: false, clashed: false };
      return versusSound({ shut: VS.shut, clash: VS.clash, part: VS.part, brass: f.cls === 'brass' });
    },
    () => { if (!s.current.covered) cover.current(); onDone(); },
  );
  const title = useTitle();
  const plate = (name: string, life: number, under: string | null = null) => (
    <div className="vs-plate">
      <p className="vs-name" style={vars({ '--n': Math.max(6, name.length) })}>{name}</p>
      {under && <p className="vs-title">{under}</p>}
      <p className="vs-life"><span className="vs-bar"><span /></span><b>{life}</b></p>
    </div>
  );
  return createPortal(
    <div className={`vs ${f.cls} s${stage}`} ref={root} aria-hidden="true" onClick={skip}>
      <canvas ref={canvas} className="vs-ground" />
      <div className="vs-side you" ref={(el) => { sides.current[0] = el; }}>
        <div className="vs-hand">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="cardwrap" style={vars({ '--k': i - 2 })}><CardBack /></span>)}</div>
        {plate(you, boss.life.you, title)}
      </div>
      <div className="vs-side boss" ref={(el) => { sides.current[1] = el; }}>
        <canvas ref={figure} className="vs-figure" width={(SCENE.w + 2 * STAGE.side) * 2} height={(SCENE.h + STAGE.top) * 2} />
        {plate(boss.name, boss.life.boss)}
      </div>
      {stage > 1 && <p className="vs-vs"><span>V</span><span>S</span></p>}
    </div>,
    document.body,
  );
}
/** Where the seam is, across, for a row (or, on a tall screen, down, for a column). It leans. */
const seamAt = (W: number, H: number, tall: boolean) => (i: number) => (tall ? H * (0.56 - (0.12 * i) / W) : W * (0.6 - (0.2 * i) / H));
