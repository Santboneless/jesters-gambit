// The effects that go with a character's move (D-064). Everything is painted on one coarse grid as large as
// the screen whose pixels are as big as the character's, so fire, smoke and flying stones look drawn by the same
// hand: puffs share one ink outline and burn through a row of colours. Positions are the drawing's units
// (0..32 across the card, y down), so an effect starts at a mouth, a hoof or a blade.
import type { Card } from '@wizard/game-engine';
import { burstOf, embersOf, tierOf, towards } from '../force.ts';
import { artKey } from '../art/cardart.ts';
import { suitColours } from '../art/Pixel.tsx';
import { reducedMotion } from '../art/motion.ts';
import { FOOT, moveOf } from '../art/moves.ts';
import { rectOf } from '../rect.ts';

const INK = '#1d1622';
const TAU = Math.PI * 2;
export const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)]!;
const rad = (deg: number) => (deg * Math.PI) / 180;

// ---- colours, from hot (or new) to cold (or old) ---------------------------------------------
export type Ramp = readonly string[];
export const FIRE: Ramp = ['#fffbe0', '#ffe65a', '#ffb52e', '#f7741f', '#d23a1c', '#7c1d22'];
/** Darker fire, for behind someone who is on fire himself. */
export const EMBER: Ramp = ['#ffb52e', '#e8551c', '#b92f1c', '#7c1d22', '#4a1420'];
export const SMOKE: Ramp = ['#c9c3cc', '#9c95a6', '#6f6880', '#4b4560'];
export const SOOT: Ramp = ['#6f6880', '#4b4560', '#2f2a40'];
export const DUST: Ramp = ['#fff1d0', '#e6cfa2', '#c2a479', '#94795a'];
export const CLOUD: Ramp = ['#ffffff', '#e9ecf6', '#c5cbe0'];
export const WATER: Ramp = ['#ffffff', '#c9f1f5', '#7ec5d6', '#3c8cb4'];
const VENOM: Ramp = ['#f6ffc8', '#c9f25a', '#7fcf3a', '#3f8f2c'];
export const HOLY: Ramp = ['#ffffff', '#fff6c8', '#ffe27a', '#f2b632'];
export const ARC: Ramp = ['#ffffff', '#c9f4ff', '#6fd0ff', '#3f7be0'];
const RAINBOW: Ramp = ['#ff4f6d', '#ff9a2e', '#ffe14d', '#6fdc5a', '#4fc3ff', '#a06bff'];
export const PARTY: Ramp = ['#ff4f6d', '#ffd23f', '#4fd1ff', '#7bd34a', '#c77dff', '#ff8a1f'];

// ---- little drawings that fly about -------------------------------------------------------------
export const SPRITES: Record<string, { rows: string[]; colours: Record<string, string> }> = {
  coin: { rows: ['.KKKK.', 'KYYyyK', 'KYggyK', 'KYggyK', 'KYyyoK', '.KKKK.'], colours: { Y: '#fff2a0', y: '#f6c437', g: '#d99423', o: '#a86a1c' } },
  rock: { rows: ['..KKKK..', '.KaabbK.', 'KaabbbcK', 'KabbbccK', 'KbbbcccK', '.KKccKK.', '...KK...'], colours: { a: '#d8d4c8', b: '#a29e9f', c: '#66636f' } },
  chip: { rows: ['.KK.', 'KabK', 'KbcK', '.KK.'], colours: { a: '#d8d4c8', b: '#a29e9f', c: '#66636f' } },
  plank: { rows: ['KKKKKKKKK', 'KaaabaaaK', 'KbbbbbccK', 'KKKKKKKKK'], colours: { a: '#dbac72', b: '#a9713f', c: '#6b4028' } },
  straw: { rows: ['aab....', '.aabb..', '...abbc'], colours: { a: '#fff0a8', b: '#e8b83f', c: '#a87a1f' } },
  leaf: { rows: ['..KKK.', '.KabK.', 'KaabK.', 'KabbK.', '.KKcK.', '....c.'], colours: { a: '#d8f18c', b: '#64a035', c: '#38692d' } },
  shroom: { rows: ['.KKKKK.', 'KrwrrrK', 'KrrrwrK', '.KKKKK.', '..KbK..', '..KbK..', '..KKK..'], colours: { r: '#e0432f', w: '#ffffff', b: '#f2e4c6' } },
  petal: { rows: ['.KKK.', 'KabbK', 'KabcK', '.KcK.', '..K..'], colours: { a: '#ffd9e6', b: '#ff7fa5', c: '#d63a68' } },
  feather: { rows: ['....KKK', '..KKaaK', '.KaaabK', 'KaaabK.', 'KabbK..', 'cKKK...'], colours: { a: '#ffffff', b: '#c5c9de', c: '#8d8cab' } },
  ember: { rows: ['....KKK', '..KKaaK', '.KaabbK', 'KabbcK.', 'KbccK..', '.KKK...'], colours: { a: '#fff3a6', b: '#ffb52e', c: '#e0521e' } },
  bubble: { rows: ['..aaa..', '.a...b.', 'a.w...b', 'a.....b', 'b.....b', '.b...b.', '..bbb..'], colours: { a: 'L', b: 'S', w: '#ffffff' } },
  bat: { rows: ['K..K.K..K', 'KKKKKKKKK', '.KKrKrKK.', '..KKKKK..', '...K.K...'], colours: { r: '#ffe65a' } },
  skull: { rows: ['.KKKKK.', 'KaaaabK', 'KaKaKbK', 'KaaKabK', '.KababK', '.KKKKK.'], colours: { a: '#fffaea', b: '#c8bb9b' } },
  ghost: { rows: ['..KKKK..', '.KaaaaK.', 'KaKaaKbK', 'KaaaaabK', 'KaaKKabK', 'KaaaaabK', 'KabKabbK', '.KKK.KK.'], colours: { a: 'T', b: 'L' } },
  star: { rows: ['...K...', '..KaK..', 'KKKaKKK', 'KaabaaK', '.KaaaK.', 'KabKbaK', 'KKK.KKK'], colours: { a: '#fff6b0', b: '#ffcf3f' } },
  spark: { rows: ['..a..', '..a..', 'aawaa', '..a..', '..a..'], colours: { a: 'L', w: '#ffffff' } },
  note: { rows: ['..KKKKKK', '..KSSSSK', '..KKKKSK', '..KK.KSK', 'KKSKKKSK', 'KSSKKSSK', 'KKKKKKKK'], colours: { S: 'S' } },
  ankh: { rows: ['..KKK..', '.KYYYK.', '.KYKYK.', 'KKYYYKK', 'KYYYYYK', 'KKKYKKK', '..KYK..', '..KKK..'], colours: { Y: '#ffd95a' } },
  cross: { rows: ['..KKK..', '..KYK..', 'KKKYKKK', 'KYYWYYK', 'KKKYKKK', '..KYK..', '..KYK..', '..KKK..'], colours: { Y: '#ffd95a', W: '#ffffff' } },
  crown: { rows: ['K..K..K', 'KKKYKKK', 'KYKYKYK', 'KYYRYYK', 'KyyyyyK', 'KKKKKKK'], colours: { Y: '#ffe27a', y: '#d99423', R: '#e0432f' } },
  rune: { rows: ['aaaaa', 'a...a', 'a.w.a', 'a...a', 'aaaaa'], colours: { a: '#6fd0ff', w: '#ffffff' } },
  card: { rows: ['KKKKKK', 'KwwwwK', 'KwSSwK', 'KwSSwK', 'KwSSwK', 'KwwwwK', 'KKKKKK'], colours: { w: '#fffaea', S: 'S' } },
  scrap: { rows: ['SSS', 'SSS', 'LLL'], colours: { S: 'S', L: 'L' } },
  drop: { rows: ['..K..', '.KaK.', 'KabbK', 'KabbK', '.KKK.'], colours: { a: '#f6ffc8', b: '#7fcf3a' } },
  splash: { rows: ['..K..', '.KaK.', 'KabbK', 'KabbK', '.KKK.'], colours: { a: '#ffffff', b: '#7ec5d6' } },
};
const sheet = new Map<string, HTMLCanvasElement>();
function sprite(name: string, c: Suit): HTMLCanvasElement {
  const key = `${name}|${c.main}`;
  let im = sheet.get(key);
  if (!im) {
    const { rows, colours } = SPRITES[name]!;
    im = document.createElement('canvas');
    im.width = Math.max(...rows.map((r) => r.length));
    im.height = rows.length;
    const g = im.getContext('2d')!;
    rows.forEach((r, y) => [...r].forEach((ch, x) => {
      if (ch === '.') return;
      const v = colours[ch] ?? INK;
      g.fillStyle = v === 'S' ? c.main : v === 'L' ? c.light : v === 'T' ? c.tint : v;
      g.fillRect(x, y, 1, 1);
    }));
    sheet.set(key, im);
  }
  return im;
}

// ---- the grid -------------------------------------------------------------------------------------
type Suit = { main: string; dark: string; light: string; tint: string };
type P = {
  kind: 'puff' | 'spark' | 'ring' | 'slash' | 'bolt' | 'beam' | 'glow' | 'sprite' | 'crack' | 'text';
  text?: string;
  x: number; y: number; vx: number; vy: number; g: number; drag: number;
  life: number; max: number;
  /** Puff: radius now and later; ring: the same; others: size. */
  r0: number; r1: number;
  ramp: Ramp;
  w: number;
  a0: number; a1: number;
  /** Bolt, beam: the far end. */
  tx: number; ty: number;
  flat: number;
  im?: HTMLCanvasElement;
  rot: number; vr: number; size: number; wob: number;
  outline: boolean;
  /** Painted behind the character instead of over it. */
  back: boolean;
};
/** The characters out of their cards now: what is behind them is cut out along their outline. */
let shows: { el: HTMLCanvasElement; until: number; r?: DOMRect; seen?: number }[] = [];
/** Where a character stands is looked up this often, in ms: every time costs the browser a whole layout (D-159). */
const LOOK_EVERY = 45;
let canvas: HTMLCanvasElement | null = null;
let g2: CanvasRenderingContext2D | null = null;
/** Screen pixels per grid pixel. */
let cell = 2;
let live: P[] = [];
let raf = 0;
let last = 0;
/** Counts up when everything is cleared (stopCardFx). */
let epoch = 0;

function stage(size: number): boolean {
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.className = 'fx-canvas fx-grid';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    g2 = canvas.getContext('2d');
  }
  if (!live.length) cell = Math.max(1.25, size);
  const w = Math.ceil(window.innerWidth / cell);
  const h = Math.ceil(window.innerHeight / cell);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  canvas.style.width = `${w * cell}px`;
  canvas.style.height = `${h * cell}px`;
  return !!g2;
}

const small = () => window.innerWidth < 640 || matchMedia('(pointer: coarse)').matches;
const CAP = 900;
function add(p: Partial<P> & Pick<P, 'kind' | 'x' | 'y'>) {
  if (live.length < CAP) live.push({ vx: 0, vy: 0, g: 0, drag: 0, life: 0, max: 0.6, r0: 2, r1: 2, ramp: ['#fff'], w: 2, a0: 0, a1: 0, tx: 0, ty: 0, flat: 1, rot: 0, vr: 0, size: 1, wob: 0, outline: true, back: false, ...p });
  if (!raf) {
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
}

/** Between these two moments everything in the air moves this fast: a blow stops the world for a moment (D-209). */
let slow: { from: number; to: number; rate: number }[] = [];
function frame(now: number) {
  slow = slow.filter((x) => x.to > now);
  const dt = Math.min(0.05, (now - last) / 1000) * (slow.find((x) => x.from <= now)?.rate ?? 1);
  last = now;
  live = live.filter((p) => (p.life += dt) < p.max);
  for (const p of live) {
    if (p.life < 0) continue;
    const d = Math.exp(-p.drag * dt);
    p.vx *= d;
    p.vy = p.vy * d + p.g * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
  }
  paint();
  if (live.length) raf = requestAnimationFrame(frame);
  else {
    raf = 0;
    g2?.clearRect(0, 0, canvas!.width, canvas!.height);
  }
}

/** A filled circle of whole pixels (squashed by `flat`). */
function disc(g: CanvasRenderingContext2D, x: number, y: number, r: number, flat = 1) {
  const h = Math.max(0.5, r * flat);
  const top = Math.ceil(y - h);
  for (let j = top; j <= y + h; j++) {
    const q = (j - y) / h;
    const w = r * Math.sqrt(Math.max(0, 1 - q * q));
    const l = Math.round(x - w);
    g.fillRect(l, j, Math.max(1, Math.round(x + w) - l), 1);
  }
}
/** A thick line of whole pixels. */
function line(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, w: number, w1 = w) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) {
    const q = i / n;
    const s = Math.max(1, Math.round(w + (w1 - w) * q));
    g.fillRect(Math.round(x0 + (x1 - x0) * q - s / 2), Math.round(y0 + (y1 - y0) * q - s / 2), s, s);
  }
}
const colour = (p: P, k: number) => p.ramp[Math.min(p.ramp.length - 1, Math.floor(k * p.ramp.length))]!;
/** Puffs swell quickly, then shrink away to nothing. */
const swell = (p: P, k: number) => (p.r0 + (p.r1 - p.r0) * Math.min(1, k * 2.2)) * (k < 0.45 ? 1 : Math.sqrt(Math.max(0, 1 - (k - 0.45) / 0.55)));

function paint() {
  const g = g2!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas!.width, canvas!.height);
  g.imageSmoothingEnabled = false;
  // Things thrown out come from behind the character, then pass in front.
  const behind = (p: P) => p.back || (p.kind === 'sprite' && shows.length > 0 && p.life < 0.3);
  layer(g, live.filter((p) => p.life >= 0 && behind(p)));
  const t = performance.now();
  shows = shows.filter((q) => q.until > t && q.el.isConnected);
  g.globalCompositeOperation = 'destination-out';
  for (const q of shows) {
    if (!q.r || t - q.seen! > LOOK_EVERY) Object.assign(q, { r: rectOf(q.el), seen: t });
    const { el, r } = q as Required<typeof q>;
    g.drawImage(el, r.left / cell, r.top / cell, r.width / cell, r.height / cell);
  }
  g.globalCompositeOperation = 'source-over';
  layer(g, live.filter((p) => p.life >= 0 && !behind(p)));
}

function layer(g: CanvasRenderingContext2D, now: P[]) {
  const of = (kind: P['kind']) => now.filter((p) => p.kind === kind);
  for (const p of of('glow')) {
    const k = p.life / p.max;
    const r = p.r0 + (p.r1 - p.r0) * k;
    const light = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    light.addColorStop(0, p.ramp[0]!);
    light.addColorStop(1, `${p.ramp[0]!}00`);
    g.globalAlpha = p.w * (1 - k) * (k < 0.12 ? k / 0.12 : 1);
    g.fillStyle = light;
    g.fillRect(p.x - r, p.y - r, r * 2, r * 2);
  }
  g.globalAlpha = 1;
  for (const p of of('crack')) {
    const k = p.life / p.max;
    const n = 7;
    let x = p.x;
    let y = p.y;
    for (let i = 0; i < n * Math.min(1, k * 7); i++) {
      const a = p.rot + Math.sin(p.x * 3 + i * 2.4 + p.rot * 5) * 0.75;
      const nx = x + Math.cos(a) * p.size;
      const ny = y + Math.sin(a) * p.size * p.flat;
      const w = (1 - i / n) * p.w * (k > 0.6 ? (1 - k) / 0.4 : 1);
      g.fillStyle = INK;
      line(g, x, y, nx, ny, w + 2);
      g.fillStyle = colour(p, k);
      if (w > 0.6) line(g, x, y, nx, ny, w);
      x = nx;
      y = ny;
    }
  }
  for (const p of of('ring')) {
    const k = p.life / p.max;
    const r = p.r0 + (p.r1 - p.r0) * (1 - (1 - k) ** 2.6);
    const w = Math.max(1, p.w * (1 - k) ** 0.8);
    const steps = Math.ceil(r * 7);
    for (const [grow, col] of p.outline ? ([[2, INK], [0, colour(p, k)]] as const) : ([[0, colour(p, k)]] as const)) {
      g.fillStyle = col;
      const s = Math.max(1, Math.round(w + grow));
      for (let i = 0; i < steps; i++) {
        const a = p.a1 ? p.a0 + (p.a1 - p.a0) * (i / steps) : (i / steps) * TAU;
        g.fillRect(Math.round(p.x + Math.cos(a) * r - s / 2), Math.round(p.y + Math.sin(a) * r * p.flat - (s * Math.max(0.5, p.flat)) / 2), s, Math.max(1, Math.round(s * Math.max(0.5, p.flat))));
      }
    }
  }
  const puffs = of('puff');
  g.fillStyle = INK;
  for (const p of puffs) if (p.outline) disc(g, p.x, p.y, swell(p, p.life / p.max) + 1, p.flat);
  // Old, dark puffs lie behind young, bright ones.
  for (const p of puffs.sort((a, b) => b.life / b.max - a.life / a.max)) {
    const k = p.life / p.max;
    const r = swell(p, k);
    if (r < 0.5) continue;
    g.fillStyle = colour(p, Math.min(0.999, k + 0.16));
    disc(g, p.x, p.y, r, p.flat);
    if (r > 1.6) {
      g.fillStyle = colour(p, k);
      disc(g, p.x - r * 0.22, p.y - r * 0.26, r * 0.62, p.flat);
    }
  }
  for (const p of of('beam')) {
    const k = p.life / p.max;
    const grow = Math.min(1, k * 7);
    const w = p.w * (k < 0.15 ? 0.6 + k * 2.6 : (1 - k) ** 0.6);
    const x1 = p.x + (p.tx - p.x) * grow;
    const y1 = p.y + (p.ty - p.y) * grow;
    p.ramp.slice(0, 3).reverse().forEach((col, i, all) => {
      g.fillStyle = col;
      g.globalAlpha = i === 0 ? 0.55 : 1;
      const q = ((all.length - i) / all.length) * w;
      line(g, p.x, p.y, x1, y1, Math.max(1, q * 0.55 * (0.85 + Math.random() * 0.3)), Math.max(1, q));
    });
    g.globalAlpha = 1;
  }
  for (const p of of('slash')) {
    // A crescent that races along its arc and thins out behind.
    const k = p.life / p.max;
    const head = Math.min(1, k * 3.2);
    const tail = Math.max(0, (k - 0.25) / 0.75);
    const n = Math.ceil(p.r0 * Math.abs(p.a1 - p.a0) * 1.4);
    for (const [grow, col] of [[3, INK], [1, p.ramp[1] ?? p.ramp[0]!], [-1.6, p.ramp[0]!]] as const) {
      g.fillStyle = col;
      for (let i = Math.floor(n * tail); i < n * head; i++) {
        const q = i / n;
        const a = p.a0 + (p.a1 - p.a0) * q;
        const w = p.w * Math.sin(Math.min(1, q * 1.15) * Math.PI) ** 0.8 * (1 - tail * 0.7) + grow;
        if (w >= 1) disc(g, p.x + Math.cos(a) * p.r0, p.y + Math.sin(a) * p.r0 * p.flat, w / 2);
      }
    }
  }
  for (const p of of('bolt')) {
    const k = p.life / p.max;
    if (k > 0.55 && Math.random() < 0.4) continue;
    const pts: [number, number][] = [[p.x, p.y]];
    const n = Math.max(4, Math.round(Math.hypot(p.tx - p.x, p.ty - p.y) / 9));
    const seed = Math.floor(p.life / 0.05) + p.rot;
    const off = (i: number) => Math.sin(seed * 12.9 + i * 78.2) * 43758.5 % 1;
    const nx = -(p.ty - p.y);
    const ny = p.tx - p.x;
    const len = Math.hypot(nx, ny) || 1;
    for (let i = 1; i < n; i++) pts.push([p.x + ((p.tx - p.x) * i) / n + (nx / len) * off(i) * p.size, p.y + ((p.ty - p.y) * i) / n + (ny / len) * off(i) * p.size]);
    pts.push([p.tx, p.ty]);
    for (const [w, col] of [[p.w + 3, INK], [p.w + 1, p.ramp.at(-1)!], [p.w - 1, p.ramp[0]!]] as const) {
      g.fillStyle = col;
      for (let i = 1; i < pts.length; i++) {
        line(g, ...pts[i - 1]!, ...pts[i]!, w);
        if (i % 3 === 1 && i < pts.length - 1) {
          const [bx, by] = pts[i]!;
          line(g, bx, by, bx + off(i + 40) * p.size * 1.7, by + (p.ty - p.y) / n * 1.3, Math.max(1, w * 0.55), 1);
        }
      }
    }
  }
  for (const p of of('spark')) {
    const k = p.life / p.max;
    const v = Math.hypot(p.vx, p.vy) || 1;
    const len = Math.max(1, p.size * (1 - k));
    const x1 = p.x - (p.vx / v) * len;
    const y1 = p.y - (p.vy / v) * len;
    if (p.outline) {
      g.fillStyle = INK;
      line(g, p.x, p.y, x1, y1, p.w + 2, 2);
    }
    g.fillStyle = colour(p, k);
    line(g, p.x, p.y, x1, y1, p.w, 1);
  }
  for (const p of of('text')) {
    // Pops in too large, settles, floats a little.
    const k = p.life / p.max;
    if (k > 0.85 && Math.floor(p.life * 30) % 2) continue;
    const s = p.size * (k < 0.1 ? 0.4 + k * 11 : k < 0.2 ? 1.5 - (k - 0.1) * 5 : 1);
    g.setTransform(s, 0, 0, s, Math.round(p.x), Math.round(p.y));
    if (p.wob) g.rotate(Math.sin(p.life * 16) * p.wob);
    g.font = '16px "Alagard", "Pixelify Sans", ui-monospace, monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 4;
    g.strokeStyle = INK;
    g.strokeText(p.text!, 0, 0);
    g.fillStyle = p.ramp[1]!;
    g.fillText(p.text!, 0, 1);
    g.fillStyle = p.ramp[0]!;
    g.fillText(p.text!, 0, 0);
  }
  for (const p of of('sprite')) {
    const k = p.life / p.max;
    if (k > 0.8 && Math.floor(p.life * 30) % 2) continue;
    const im = p.im!;
    g.setTransform(1, 0, 0, 1, Math.round(p.x + (p.wob ? Math.sin(p.life * 5 + p.a0) * p.wob : 0)), Math.round(p.y));
    g.rotate(p.vr ? Math.round(p.rot / (Math.PI / 8)) * (Math.PI / 8) : p.rot);
    const s = p.size * Math.min(1, k * 9 + 0.3) * (k > 0.8 ? 1 - (k - 0.8) * 2 : 1);
    g.scale(s, s);
    g.drawImage(im, -im.width / 2, -im.height / 2);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
}

// ---- the toolbox an effect is written with ------------------------------------------------------------
type Fan = { v: readonly [number, number]; dir?: number; spread?: number };
export class Fx {
  readonly c: Suit;
  readonly magic: Ramp;
  /** The moment of the blow, and the whole show, in ms. */
  readonly hit: number;
  readonly ms: number;
  private readonly rect: DOMRect;
  private readonly pop: number;
  private readonly many: number;
  private readonly t0 = performance.now();
  private back = false;
  constructor(card: Card, rect: DOMRect) {
    const move = moveOf(card);
    this.rect = rect;
    this.pop = move.pop;
    this.ms = move.ms;
    this.hit = move.ms * move.hit;
    this.c = card.kind === 'number' ? suitColours(card.suit) : { main: '#8a5fd0', dark: '#3a2566', light: '#cfb3f3', tint: '#efe4ff' };
    this.magic = ['#ffffff', this.c.tint, this.c.light, this.c.main, this.c.dark];
    this.many = small() ? 0.6 : 1;
  }
  /** Grid pixels per unit. */
  private get u() { return ((this.rect.width / 32) * this.pop) / cell; }
  private X(x: number) { return (this.rect.left + this.rect.width / 2) / cell + (x - FOOT.x) * this.u; }
  private Y(y: number) { return (this.rect.top + (this.rect.height * (16 + FOOT.y * 1.5)) / 70) / cell + (y - FOOT.y) * this.u; }
  /** What `fn` makes goes behind the character. */
  behind(fn: () => void) { this.back = true; fn(); this.back = false; }
  /** Runs `fn` at `ms` of the show. */
  at(ms: number, fn: () => void) { const mine = epoch; setTimeout(() => { if (mine === epoch) fn(); }, Math.max(0, ms - (performance.now() - this.t0))); }
  /** Runs `fn` again and again between two times; it gets how far it is (0..1). */
  during(from: number, to: number, every: number, fn: (k: number) => void) {
    for (let t = from; t <= to; t += every) this.at(t, () => fn((t - from) / (to - from || 1)));
  }
  private each(n: number, fn: (i: number) => void) {
    const count = Math.max(1, Math.round(n * this.many));
    for (let i = 0; i < count; i++) fn(i);
  }
  private fly({ v, dir = 0, spread = 360 }: Fan) {
    const a = rad(dir + rnd(-spread / 2, spread / 2));
    const s = rnd(...v) * this.u;
    return { vx: Math.cos(a) * s, vy: Math.sin(a) * s };
  }
  puffs(x: number, y: number, n: number, o: Fan & { r: readonly [number, number]; ramp: Ramp; life?: readonly [number, number]; g?: number; drag?: number; jitter?: number; flat?: number; outline?: boolean; wait?: number; solo?: boolean }) {
    this.each(n, () => {
      const r = rnd(...o.r) * this.u;
      const j = (o.jitter ?? 1) * this.u;
      const puff = { kind: 'puff', back: this.back, x: this.X(x) + rnd(-j, j), y: this.Y(y) + rnd(-j, j), ...this.fly(o), g: (o.g ?? 0) * this.u, drag: o.drag ?? 2.6, r0: r * 0.45, r1: r, ramp: o.ramp, max: rnd(...(o.life ?? [0.35, 0.7])), flat: o.flat ?? 1, outline: o.outline ?? true, life: -rnd(0, o.wait ?? 0) } as const;
      add(puff);
      // Small ones stick to it, so it reads as a lump of cloud and not as a ball.
      if (o.solo) return;
      const a = rnd(0, TAU);
      for (const [d, k] of [[0, 0.72], [2.2, 0.62], [4.1, 0.5]] as const) add({ ...puff, x: puff.x + Math.cos(a + d) * r * 0.85, y: puff.y + Math.sin(a + d) * r * 0.75, r0: puff.r0 * k, r1: r * k, max: puff.max * rnd(0.75, 1.05), vx: puff.vx * rnd(0.88, 1.02), vy: puff.vy * rnd(0.88, 1.02) });
    });
  }
  sparks(x: number, y: number, n: number, o: Fan & { ramp: Ramp; len?: number; w?: number; g?: number; drag?: number; life?: readonly [number, number]; jitter?: number; outline?: boolean }) {
    this.each(n, () => {
      const j = (o.jitter ?? 0.5) * this.u;
      add({ kind: 'spark', back: this.back, x: this.X(x) + rnd(-j, j), y: this.Y(y) + rnd(-j, j), ...this.fly(o), g: (o.g ?? 0) * this.u, drag: o.drag ?? 1.4, size: (o.len ?? 5) * this.u, w: Math.max(1, Math.round((o.w ?? 1) * this.u)), ramp: o.ramp, max: rnd(...(o.life ?? [0.25, 0.55])), outline: o.outline ?? true });
    });
  }
  throw(name: string, x: number, y: number, n: number, o: Fan & { g?: number; drag?: number; spin?: number; life?: readonly [number, number]; size?: number; jitter?: number; wob?: number; colours?: readonly string[] }) {
    this.each(n, (i) => {
      const j = (o.jitter ?? 1) * this.u;
      const c = o.colours ? { ...this.c, main: o.colours[i % o.colours.length]!, light: o.colours[(i + 1) % o.colours.length]! } : this.c;
      add({ kind: 'sprite', back: this.back, im: sprite(name, c), x: this.X(x) + rnd(-j, j), y: this.Y(y) + rnd(-j, j), ...this.fly(o), g: (o.g ?? 90) * this.u, drag: o.drag ?? 0.9, rot: o.spin === 0 ? 0 : rnd(0, TAU), vr: o.spin === 0 ? 0 : rnd(-1, 1) * (o.spin ?? 9), max: rnd(...(o.life ?? [0.7, 1.2])), size: (o.size ?? 1) * rnd(0.85, 1.25), wob: (o.wob ?? 0) * this.u, a0: rnd(0, TAU) });
    });
  }
  ring(x: number, y: number, r: number, o: { ramp: Ramp; w?: number; life?: number; flat?: number; from?: number; arc?: readonly [number, number]; outline?: boolean; over?: boolean }) {
    add({ kind: 'ring', back: o.over !== true, x: this.X(x), y: this.Y(y), r0: (o.from ?? 2) * this.u, r1: r * this.u, w: (o.w ?? 2.4) * this.u, ramp: o.ramp, max: o.life ?? 0.45, flat: o.flat ?? 1, outline: o.outline ?? true, ...(o.arc ? { a0: rad(o.arc[0]), a1: rad(o.arc[1]) } : {}) });
  }
  slash(x: number, y: number, r: number, from: number, to: number, o: { ramp: Ramp; w?: number; life?: number; flat?: number }) {
    add({ kind: 'slash', back: this.back, x: this.X(x), y: this.Y(y), r0: r * this.u, a0: rad(from), a1: rad(to), w: (o.w ?? 5) * this.u, ramp: o.ramp, max: o.life ?? 0.34, flat: o.flat ?? 1 });
  }
  bolt(x0: number, y0: number, x1: number, y1: number, o: { ramp: Ramp; w?: number; life?: number; wild?: number }) {
    add({ kind: 'bolt', back: this.back, x: this.X(x0), y: this.Y(y0), tx: this.X(x1), ty: this.Y(y1), w: (o.w ?? 1.6) * this.u, size: (o.wild ?? 7) * this.u, ramp: o.ramp, max: o.life ?? 0.32, rot: rnd(0, 99) });
  }
  beam(x: number, y: number, dir: number, len: number, o: { ramp: Ramp; w?: number; life?: number }) {
    add({ kind: 'beam', back: this.back, x: this.X(x), y: this.Y(y), tx: this.X(x) + Math.cos(rad(dir)) * len * this.u, ty: this.Y(y) + Math.sin(rad(dir)) * len * this.u, w: (o.w ?? 5) * this.u, ramp: o.ramp, max: o.life ?? 0.5 });
  }
  glow(x: number, y: number, r: number, col: string, o: { a?: number; life?: number; over?: boolean } = {}) {
    add({ kind: 'glow', back: o.over !== true, x: this.X(x), y: this.Y(y), r0: r * 0.6 * this.u, r1: r * this.u, ramp: [col], w: o.a ?? 0.8, max: o.life ?? 0.5 });
  }
  cracks(x: number, y: number, n: number, o: { ramp: Ramp; w?: number; len?: number; life?: number }) {
    for (let i = 0; i < n; i++) add({ kind: 'crack', back: true, x: this.X(x), y: this.Y(y), rot: (i / n) * TAU + rnd(-0.3, 0.3), size: (o.len ?? 4) * this.u, w: (o.w ?? 1.6) * this.u, ramp: o.ramp, flat: 0.55, max: o.life ?? 0.9 });
  }
  shout(text: string, x: number, y: number, o: { ramp: Ramp; wob?: number }) {
    add({ kind: 'text', text, x: this.X(x), y: this.Y(y), vy: -3 * this.u, ramp: o.ramp, wob: o.wob ?? 0, size: Math.max(1, Math.round(this.u / 1.4)), max: 1.25 });
  }
  /** Something heavy hits the table. */
  slam(x: number, y: number, power: number, rocks = 10) {
    this.ring(x, y, 24 * power, { ramp: DUST, w: 3.4 * power, flat: 0.38, life: 0.5 });
    this.cracks(x, y, Math.round(4 + 2 * power), { ramp: ['#6f6880', '#4b4560'], w: 1, len: 2.8 * power, life: 0.8 });
    this.puffs(x, y, 12 * power, { v: [50, 130 * power], dir: 180, spread: 40, r: [2, 4.2 * power], ramp: DUST, drag: 4, g: -14 });
    this.puffs(x, y, 12 * power, { v: [50, 130 * power], dir: 0, spread: 40, r: [2, 4.2 * power], ramp: DUST, drag: 4, g: -14 });
    this.throw('rock', x, y, rocks * 0.5, { v: [70, 150 * power], dir: -90, spread: 110, g: 260, size: 1.2 });
    this.throw('chip', x, y, rocks, { v: [70, 190 * power], dir: -90, spread: 140, g: 260 });
  }
  /** A comic-book burst of lines. */
  impact(x: number, y: number, power: number, ramp: Ramp) {
    this.glow(x, y, 20 * power, ramp[1] ?? ramp[0]!, { life: 0.25, a: 0.95 });
    this.ring(x, y, 17 * power, { ramp, w: 3 * power, life: 0.32 });
    this.behind(() => this.sparks(x, y, 18 * power, { v: [140, 300 * power], ramp, len: 11 * power, w: 1.3, life: [0.2, 0.42], drag: 3 }));
  }
}

// ---- one effect per character ----------------------------------------------------------------------------
/** By artKey(); other looks add theirs (themes/). */
export const EFFECTS: Record<string, (f: Fx) => void> = {
  1: (f) => {
    f.at(f.hit, () => { f.behind(() => f.puffs(18, 0, 16, { v: [60, 150], r: [2, 4.6], ramp: CLOUD, drag: 4 })); f.ring(18, 0, 18, { ramp: ['#ffffff', '#ffe65a', f.c.light], w: 2.2, life: 0.35 }); f.throw('star', 18, 0, 9, { v: [80, 170], dir: -90, spread: 200, g: 150, size: 1.4 }); f.throw('shroom', 18, -2, 9, { v: [80, 170], dir: -90, spread: 130, g: 210, size: 1.6, life: [0.9, 1.3] }); });
    f.during(200, f.ms * 0.8, 130, () => { f.glow(3, 26, 13, '#ffd76a', { a: 0.55, life: 0.3 }); f.throw('leaf', 26, 26, 1, { v: [30, 70], dir: -70, spread: 90, g: 60, wob: 2 }); });
  },
  2: (f) => {
    f.during(f.ms * 0.26, f.hit - 60, 70, (k) => f.sparks(24.6, 21 - 120 * k * (1 - k), 2, { v: [15, 50], ramp: HOLY, len: 3 }));
    f.at(f.hit, () => { f.impact(25, 24, 0.8, HOLY); f.throw('coin', 25, 23, 20, { v: [100, 240], dir: -90, spread: 100, g: 270, life: [0.9, 1.3], size: 1.7 }); });
    f.at(f.hit + 120, () => f.throw('coin', 5, 20, 14, { v: [90, 210], dir: -100, spread: 90, g: 270, size: 1.6 }));
  },
  3: (f) => {
    f.at(f.hit, () => { f.throw('straw', 28, -6, 22, { v: [60, 190], dir: -90, spread: 200, g: 120, drag: 1.8, spin: 14, size: 1.2 }); f.puffs(28, -4, 10, { v: [30, 90], r: [1.6, 3.6], ramp: DUST, drag: 4 }); f.sparks(16, 20, 12, { v: [130, 220], ramp: ['#ffffff', f.c.light, f.c.main], len: 9, life: [0.2, 0.35], drag: 3 }); f.ring(16, 20, 24, { ramp: ['#ffffff', f.c.light, f.c.main], w: 2 }); });
    f.during(f.hit + 200, f.ms * 0.78, 120, () => f.throw('straw', 28, -10, 4, { v: [40, 120], dir: -90, spread: 160, g: 130, spin: 14 }));
  },
  4: (f) => {
    f.during(f.ms * 0.18, f.hit - 40, 60, () => f.sparks(32, 13.5, 1, { v: [-60, -30], spread: 360, ramp: ARC, len: 4, outline: false }));
    f.at(f.hit, () => {
      f.ring(31, 13.5, 13, { ramp: ['#ffffff', f.c.light, f.c.main], w: 2.2, flat: 1.5, life: 0.3 }); f.glow(33, 13.5, 16, '#ffffff', { life: 0.2 });
      for (const y of [11, 13.5, 16]) f.beam(28, y, 0, y === 13.5 ? 120 : 70, { ramp: ['#ffffff', f.c.tint, f.c.light], w: y === 13.5 ? 2.6 : 1.2, life: 0.32 });
      f.puffs(34, 13.5, 14, { v: [90, 240], dir: 0, spread: 24, r: [1.2, 2.8], ramp: CLOUD, drag: 3.4 }); f.throw('feather', 24, 12, 5, { v: [30, 80], g: 30, drag: 1.6, wob: 2 });
    });
  },
  5: (f) => {
    f.at(f.hit, () => { f.glow(17, 12, 34, '#fff2b0', { a: 0.9, life: 0.9 }); f.ring(17, 24, 26, { ramp: HOLY, w: 2.4, life: 0.6 }); f.behind(() => { for (const d of [-165, -140, -115, -90, -65, -40, -15]) f.beam(17, 24, d, 56, { ramp: HOLY, w: d === -90 ? 7 : 4.5, life: 0.75 }); }); });
    f.during(f.hit, f.ms * 0.8, 70, () => { f.sparks(17 + rnd(-13, 13), 24, 2, { v: [40, 90], dir: -90, spread: 24, ramp: HOLY, len: 5, life: [0.4, 0.7] }); if (Math.random() < 0.4) f.throw('cross', 17 + rnd(-12, 12), 22, 1, { v: [40, 70], dir: -90, spread: 30, g: -10, spin: 0 }); });
  },
  6: (f) => {
    f.during(150, f.hit, 90, () => f.throw('bubble', 9 + rnd(-7, 7), 26, 1, { v: [30, 60], dir: -90, spread: 40, g: -30, spin: 0, wob: 1.6 }));
    f.at(f.hit, () => { f.glow(10, 24, 26, f.c.light, { life: 0.6 }); f.behind(() => f.puffs(8, 22, 24, { v: [80, 200], dir: -100, spread: 130, r: [2.6, 6], ramp: f.magic, g: 130, life: [0.5, 1] })); for (const x of [-3, 19]) f.puffs(x, 28, 5, { v: [40, 90], dir: x < 8 ? -140 : -50, spread: 50, r: [1.8, 3.4], ramp: f.magic, g: 200 }); f.throw('bat', 10, 16, 7, { v: [70, 140], dir: -90, spread: 170, g: -20, spin: 0, wob: 3, size: 1.2, life: [0.8, 1.3] }); f.throw('bubble', 10, 24, 12, { v: [60, 150], dir: -90, spread: 130, g: 40, spin: 0 }); });
    f.during(f.hit, f.ms * 0.84, 80, () => f.behind(() => f.puffs(9 + rnd(-8, 8), 24, 2, { v: [25, 60], dir: -90, spread: 50, r: [1.6, 3.4], ramp: f.magic, g: -40, life: [0.5, 0.8] })));
  },
  7: (f) => {
    f.during(120, f.hit - 160, 110, () => f.puffs(9, 32, 3, { v: [30, 80], dir: 180, spread: 60, r: [1.4, 3], ramp: DUST, g: -10 }));
    f.at(f.hit, () => { f.impact(45, 15, 1.2, ['#ffffff', '#ffe65a', f.c.light, f.c.main]); f.throw('star', 44, 15, 6, { v: [80, 170], g: 200 }); f.beam(20, 14, 2, 34, { ramp: ['#ffffff', f.c.tint, f.c.light], w: 4, life: 0.25 }); f.puffs(6, 31, 18, { v: [80, 200], dir: 180, spread: 40, r: [2, 4.4], ramp: DUST, drag: 3.4 }); f.throw('chip', 14, 31, 8, { v: [60, 140], dir: -120, spread: 70, g: 260 }); });
  },
  8: (f) => {
    f.at(f.hit - 320, () => { f.glow(4, 0, 14, '#ffffff', { life: 0.3 }); f.throw('spark', 3, -4, 3, { v: [5, 20], g: 0, spin: 0, size: 1.8, colours: ['#ffffff'] }); });
    f.at(f.hit - 60, () => f.slash(14, 14, 23, -150, 62, { ramp: ['#ffffff', f.c.light], w: 9, life: 0.4 }));
    f.at(f.hit, () => { f.impact(30, 25, 1, ['#ffffff', '#ffe65a', f.c.light, f.c.main]); f.sparks(30, 25, 16, { v: [90, 220], dir: 10, spread: 150, ramp: HOLY, g: 180, len: 6 }); });
    f.at(f.hit + 110, () => f.slash(16, 15, 19, -140, 40, { ramp: [f.c.tint, f.c.main], w: 4.5, life: 0.35 }));
  },
  9: (f) => {
    f.during(f.ms * 0.15, f.ms * 0.4, 100, (k) => f.ring(16, 22, 16 + 10 * k, { ramp: ['#ffffff', f.c.light, f.c.main], w: 1.6, life: 0.3, arc: [20, 160] }));
    f.at(f.hit - 50, () => f.slash(20, 22, 24, -70, -195, { ramp: ['#ffffff', '#c7d1a1'], w: 8, life: 0.32 }));
    f.at(f.hit, () => { f.slam(0, 31, 1.35, 18); f.impact(0, 29, 0.9, HOLY); });
  },
  10: (f) => {
    f.during(150, f.ms * 0.84, 55, (k) => f.behind(() => f.puffs(16 + rnd(-16, 16), 26 - 12 * Math.min(1, k * 2.2), 3, { v: [30, 90], dir: -90, spread: 60, r: [2.4, 5.6], ramp: f.magic, g: -50, life: [0.35, 0.7] })));
    f.at(f.hit, () => { f.glow(16, 14, 36, f.c.light, { a: 0.85, life: 0.7 }); f.behind(() => f.puffs(16, 16, 20, { v: [90, 190], r: [2.8, 6.2], ramp: SOOT, drag: 3.6 })); f.throw('skull', 16, 14, 9, { v: [70, 160], g: -10, drag: 1.3, size: 1.3, spin: 5, life: [0.8, 1.3] }); });
    f.during(f.hit, f.hit + 380, 125, () => f.ring(16, 18, 34, { ramp: f.magic.slice(1), w: 2.6, life: 0.5 }));
  },
  11: (f) => {
    f.at(f.hit, () => { f.sparks(9, 26, 16, { v: [90, 200], dir: -90, spread: 180, ramp: ['#ffffff', '#ffd9e6', f.c.light], len: 7, drag: 3 }); f.ring(9, 28, 24, { ramp: ['#ffffff', '#ffd9e6', f.c.light], w: 2.2, arc: [180, 360] }); f.glow(12, 16, 34, '#ffd9e6', { life: 0.7 }); f.behind(() => f.puffs(12, 18, 20, { v: [60, 170], dir: -90, spread: 210, r: [2, 4.6], ramp: ['#ffffff', '#ffd9e6', '#ff9dbb', f.c.light], drag: 3 })); f.throw('petal', 9, 22, 16, { v: [90, 220], dir: -80, spread: 170, g: 40, drag: 1.2, wob: 3, life: [0.9, 1.5], size: 1.7 }); });
    f.during(f.hit, f.ms * 0.82, 60, () => f.throw('petal', 8, 20, 4, { v: [60, 190], dir: -55, spread: 100, g: 26, drag: 1.1, wob: 3, spin: 7, life: [0.9, 1.5], size: 1.6 }));
    f.at(f.ms * 0.46, () => f.throw('spark', 17, 6, 8, { v: [30, 90], g: 0, spin: 0, size: 1.3, colours: ['#ffffff', '#ffd9e6'] }));
  },
  12: (f) => {
    f.at(f.ms * 0.38, () => { f.throw('crown', 16, -6, 3, { v: [40, 90], dir: -90, spread: 80, g: 160 }); f.throw('spark', 16, -4, 6, { v: [30, 80], g: 0, spin: 0, size: 1.4, colours: ['#fff6c8'] }); });
    f.at(f.hit, () => { f.glow(14, 24, 32, '#fff2b0', { a: 0.95, life: 0.4 }); f.behind(() => { for (let i = 0; i < 12; i++) f.beam(14, 18, i * 30 + 8, i % 2 ? 48 : 66, { ramp: HOLY, w: i % 2 ? 4 : 7, life: 0.5 }); }); f.impact(14, 24, 1.5, ['#ffffff', '#ffe27a', f.c.light, f.c.main]); });
    f.at(f.hit + 90, () => f.ring(14, 24, 40, { ramp: ['#ffe27a', f.c.light, f.c.main], w: 4, life: 0.5 }));
    f.at(f.hit + 60, () => f.throw('scrap', 16, 8, 26, { v: [80, 220], dir: -90, spread: 170, g: 170, drag: 1.2, spin: 14, life: [0.8, 1.4], size: 1.2, colours: [f.c.main, '#ffd23f', f.c.light] }));
  },
  // The Crown (the Road): it turns in the air and glitters, then gold flies from under it.
  crown: (f) => {
    f.during(f.ms * 0.26, f.ms * 0.5, 40, () => f.sparks(16 + rnd(-12, 12), 2 + rnd(-14, 8), 1, { v: [20, 60], ramp: HOLY, len: 3, outline: false }));
    f.at(f.hit, () => {
      f.glow(16, 18, 50, '#fff2b0', { a: 0.95, life: 0.6 }); f.impact(16, 26, 1.6, ['#ffffff', '#ffe27a', f.c.light, f.c.main]); f.ring(16, 26, 46, { ramp: ['#ffffff', '#ffe27a', f.c.main], w: 5, life: 0.55 });
      f.throw('coin', 16, 28, 16, { v: [90, 230], dir: -90, spread: 150, g: 300, drag: 0.8, spin: 12, size: 1.3, life: [0.8, 1.3] });
    });
    f.at(f.hit + 90, () => f.ring(16, 26, 62, { ramp: [f.c.light, f.c.main], w: 3, life: 0.6 }));
    f.at(f.hit + 60, () => f.throw('spark', 16, 2, 10, { v: [50, 130], g: 0, spin: 0, drag: 1.6, size: 1.6, life: [0.7, 1.2], colours: ['#fff6c8', f.c.light] }));
  },
  13: (f) => {
    const to = f.ms * 0.79;
    f.during(f.ms * 0.14, f.hit - 120, 60, () => { f.puffs(20, -4, 1, { v: [15, 40], dir: -60, spread: 50, r: [1, 2], ramp: SMOKE, g: -40 }); f.sparks(20 + rnd(-8, 8), -2 + rnd(-8, 8), 1, { v: [20, 50], ramp: FIRE, len: 3, outline: false }); });
    f.at(f.hit, () => { f.impact(40, 7, 1.3, FIRE); f.glow(44, 8, 46, '#ffb52e', { a: 0.95, life: 0.9 }); });
    // A river of fire out of its jaws, sweeping a little up and down.
    f.during(f.hit, to, 24, (k) => {
      const dir = 9 + 11 * Math.sin(k * 8);
      f.puffs(39, 7.5, 4, { v: [150, 250], dir, spread: 15, r: [3.4, 9], ramp: FIRE, drag: 1.5, g: -26, life: [0.4, 0.75], jitter: 0.8, solo: true });
      if (Math.random() < 0.6) f.sparks(41, 7, 2, { v: [170, 300], dir, spread: 34, ramp: FIRE, len: 6, g: 40, outline: false });
    });
    f.during(f.hit, to, 170, () => f.glow(56, 11, 40, '#ff8a2a', { a: 0.6, life: 0.4 }));
    f.during(f.hit + 250, to + 180, 90, () => f.puffs(66 + rnd(-14, 14), 4, 2, { v: [15, 45], dir: -90, spread: 60, r: [2.4, 5], ramp: SOOT, g: -30, life: [0.5, 0.9] }));
    f.at(to, () => f.puffs(38, 6, 8, { v: [20, 60], dir: -50, spread: 70, r: [1.6, 3.4], ramp: SMOKE, g: -40 }));
  },
  14: (f) => {
    f.at(f.ms * 0.3, () => { for (const d of [180, 0]) f.puffs(d ? -2 : 34, 20, 9, { v: [60, 140], dir: d, spread: 60, r: [1.6, 3.6], ramp: CLOUD, drag: 3.6 }); });
    f.at(f.hit, () => { for (const [i, x] of [6, 14, 22].entries()) f.at(f.hit + i * 45, () => f.slash(x - 16, 8, 30, -30, 48, { ramp: ['#ffffff', f.c.main], w: 5, life: 0.36 })); f.impact(16, 26, 1.1, ['#ffffff', '#ffe65a', f.c.light]); f.throw('feather', 16, 12, 18, { v: [70, 190], g: 40, drag: 1.7, wob: 2.4, life: [0.9, 1.5], size: 1.3 }); });
    f.at(f.hit, () => { for (const d of [180, 0]) f.puffs(16, 28, 9, { v: [100, 210], dir: d, spread: 36, r: [2, 4.4], ramp: CLOUD, drag: 3.6 }); });
  },
  15: (f) => {
    f.during(f.ms * 0.24, f.hit - 100, 80, () => f.sparks(16 + rnd(-6, 6), 20, 2, { v: [20, 60], dir: -90, spread: 90, ramp: f.magic, len: 4 }));
    f.at(f.hit, () => { f.slam(1, 32, 1.25, 14); f.slam(31, 32, 1.25, 14); f.glow(16, 24, 34, f.c.light, { a: 0.8, life: 0.6 }); f.cracks(16, 33, 6, { ramp: f.magic.slice(1), w: 2.6, len: 4.6, life: 0.9 }); });
  },
  16: (f) => {
    f.during(180, f.hit - 40, 150, () => { for (const [x, d] of [[11, 150], [21, 30]] as const) f.puffs(x, 27, 4, { v: [50, 110], dir: d, spread: 26, r: [1.2, 3], ramp: CLOUD, drag: 3.4, g: -20 }); });
    f.at(f.hit, () => { f.impact(16, 14, 1.7, ['#ffffff', '#ffe65a', f.c.light, f.c.main]); f.slam(16, 34, 1.3, 12); });
    f.at(f.hit + 90, () => { for (const [x, d] of [[9, 160], [23, 20]] as const) f.puffs(x, 26, 10, { v: [90, 200], dir: d, spread: 30, r: [2, 4.8], ramp: CLOUD, drag: 3 }); });
  },
  17: (f) => {
    const bite = (ms: number, x: number, y: number, big: number, d: number) => f.at(ms, () => {
      f.slash(x, y - 7 * big, 8 * big, 20, 160, { ramp: ['#ffffff', f.c.light], w: 4 * big, life: 0.28 }); f.slash(x, y + 7 * big, 8 * big, -20, -160, { ramp: ['#ffffff', f.c.light], w: 4 * big, life: 0.28 });
      f.behind(() => f.puffs(x, y, 14 * big, { v: [50, 150 * big], dir: d, spread: 170, r: [1.6, 3.8 * big], ramp: VENOM, g: 170, life: [0.4, 0.8] })); f.throw('drop', x, y, 7 * big, { v: [60, 150], dir: d, spread: 150, g: 240, size: 1.1 }); f.ring(x, y, 15 * big, { ramp: VENOM, w: 2.2 * big, life: 0.32 });
    });
    bite(f.ms * 0.3, -11, 9, 1, 180); bite(f.ms * 0.44, 43, 9, 0.9, 0); bite(f.hit, 16, 20, 1.6, -90);
    f.at(f.hit, () => f.glow(16, 18, 30, '#c9f25a', { life: 0.5 }));
  },
  18: (f) => {
    f.at(f.hit, () => { f.glow(16, 8, 36, f.c.light, { a: 0.9, life: 0.7 }); for (const [x, d] of [[11, 118], [21, 62]] as const) f.beam(x, 10, d, 46, { ramp: ['#ffffff', f.c.tint, f.c.light], w: 5, life: 0.7 }); });
    f.during(f.hit, f.hit + 480, 120, () => f.ring(16, 9, 38, { ramp: ['#ffffff', f.c.light, f.c.main, '#7e7b84'], w: 2.4, life: 0.6 }));
    f.during(f.hit + 60, f.ms * 0.8, 70, () => { for (const x of [-2, 34]) { f.puffs(x + rnd(-5, 5), 34, 2, { v: [20, 60], r: [1.8, 3.6], ramp: ['#d8d4c8', '#a29e9f', '#66636f'] }); f.throw('chip', x, 32, 1, { v: [50, 120], dir: -90, spread: 90, g: 240 }); } });
  },
  19: (f) => {
    const spout = (x: number, big: number) => { f.puffs(x, 31, 16 * big, { v: [70, 190 * big], dir: -90, spread: 34, r: [1.8, 4.2 * big], ramp: WATER, g: 260, drag: 1, life: [0.5, 0.95] }); f.throw('splash', x, 30, 7 * big, { v: [80, 200], dir: -90, spread: 80, g: 280 }); };
    f.at(f.ms * 0.22, () => spout(-6, 0.8)); f.at(f.ms * 0.34, () => spout(38, 0.9));
    f.at(f.hit, () => { spout(-7, 1.4); spout(39, 1.2); f.impact(3, 24, 1.3, WATER); f.throw('plank', 4, 22, 9, { v: [80, 180], dir: -100, spread: 130, g: 240, size: 1.2 }); f.ring(16, 32, 40, { ramp: WATER, w: 3.6, flat: 0.34, life: 0.6 }); });
    f.during(f.hit, f.ms * 0.82, 60, () => f.behind(() => f.puffs(16 + rnd(-16, 16), 24, 2, { v: [60, 130], dir: -90, spread: 200, r: [2.4, 5.4], ramp: ['#8a5fd0', '#5a3a94', '#2f1d55'], life: [0.4, 0.8] })));
  },
  20: (f) => {
    const beat = (ms: number, big: number) => f.at(ms, () => { for (const [x, d] of [[2, 140], [30, 40]] as const) f.behind(() => f.puffs(x, 20, 11 * big, { v: [70, 180 * big], dir: d, spread: 70, r: [2.4, 5.4 * big], ramp: EMBER, drag: 2.4, g: -30, life: [0.35, 0.7] })); });
    beat(f.ms * 0.28, 0.9); beat(f.ms * 0.7, 0.8);
    f.at(f.hit, () => {
      f.glow(16, 14, 56, '#ffb52e', { a: 0.95, life: 0.9 }); f.ring(16, 16, 44, { ramp: FIRE, w: 5, life: 0.55 });
      f.behind(() => f.puffs(16, 16, 40, { v: [110, 250], r: [3.4, 7.6], ramp: EMBER, drag: 2.4, g: -20, life: [0.5, 0.9] })); f.throw('ember', 16, 12, 16, { v: [70, 190], g: 40, drag: 1.4, wob: 2.4, life: [0.9, 1.5], size: 1.3 });
    });
    f.during(100, f.ms * 0.85, 45, () => { f.puffs(16 + rnd(-13, 13), 32, 2, { v: [30, 80], dir: -90, spread: 30, r: [1.6, 3.8], ramp: FIRE, g: -60, life: [0.3, 0.6] }); f.sparks(16 + rnd(-18, 18), 24, 1, { v: [40, 110], dir: -90, spread: 50, ramp: FIRE, len: 4, outline: false, life: [0.4, 0.8] }); });
  },
  21: (f) => {
    f.during(150, f.ms * 0.86, 55, () => f.puffs(16 + rnd(-3, 3), 24, 2, { v: [30, 80], dir: -90, spread: 70, r: [1.4, 3.4], ramp: f.magic, g: -50, life: [0.35, 0.7] }));
    f.at(f.hit, () => { f.glow(16, 18, 42, f.c.light, { a: 0.9, life: 0.8 }); f.throw('ghost', 16, 14, 9, { v: [60, 140], dir: -90, spread: 200, g: -24, spin: 0, wob: 3, size: 1.4, life: [1, 1.6] }); f.behind(() => f.puffs(16, 24, 18, { v: [90, 180], r: [2.8, 6.4], ramp: SOOT, drag: 3.4 })); });
    f.during(f.hit, f.hit + 420, 90, () => { const a = rnd(0, TAU); f.behind(() => f.bolt(16, 22, 16 + Math.cos(a) * 36, 18 + Math.sin(a) * 30, { ramp: f.magic.slice(0, 4), life: 0.22, wild: 6 })); });
    f.during(f.hit, f.hit + 300, 150, () => f.ring(16, 20, 36, { ramp: f.magic.slice(1), w: 2.8, life: 0.5 }));
  },
  22: (f) => {
    f.at(f.hit - 20, () => { f.slam(16, 31, 1.9, 30); f.impact(16, 27, 1.6, HOLY); f.behind(() => f.puffs(16, 28, 26, { v: [70, 220], dir: -90, spread: 200, r: [2.6, 6], ramp: DUST, drag: 3.4, g: -14, life: [0.5, 1] })); f.throw('rock', 16, 26, 18, { v: [110, 260], dir: -90, spread: 170, g: 280, size: 1.9, life: [0.8, 1.3] }); });
    f.at(f.hit + 130, () => f.ring(16, 32, 52, { ramp: DUST, w: 4, flat: 0.36, life: 0.55 }));
  },
  23: (f) => {
    f.during(f.ms * 0.3, f.hit, 50, () => f.sparks(4 + rnd(-8, 8), -8 + rnd(-8, 8), 2, { v: [10, 40], ramp: RAINBOW, len: 3 }));
    f.at(f.hit, () => {
      f.glow(-1, -3, 34, '#ffffff', { a: 0.95, life: 0.7 }); f.throw('star', -2, -4, 12, { v: [70, 180], g: 90, drag: 1.3, size: 1.3, life: [0.8, 1.3] });
      RAINBOW.forEach((col, i) => { f.behind(() => f.beam(-1, -4, 196 + i * 4.4, 74, { ramp: ['#ffffff', col, col], w: 3.4, life: 0.75 })); f.at(f.hit + i * 35, () => f.ring(-1, -4, 26 - i * 2.6, { ramp: [col], w: 1.6, life: 0.55 })); });
    });
    f.during(f.hit, f.ms * 0.82, 55, () => f.throw('spark', rnd(-14, 34), rnd(-12, 24), 1, { v: [5, 25], g: -10, spin: 0, size: 1.4, colours: RAINBOW }));
  },
  24: (f) => {
    f.at(f.ms * 0.35, () => f.throw('spark', 20, 6, 2, { v: [5, 15], g: 0, spin: 0, size: 1.6, colours: ['#ffffff'] }));
    f.at(f.hit, () => { f.glow(16, 9, 44, f.c.light, { a: 0.9, life: 0.6 }); f.impact(16, 9, 1.4, ['#ffffff', f.c.tint, f.c.light, f.c.main]); f.slam(16, 34, 1, 10); });
    f.during(f.hit, f.hit + 420, 105, () => f.ring(16, 9, 44, { from: 8, ramp: ['#ffffff', f.c.light, f.c.main, f.c.dark], w: 3.4, life: 0.5 }));
    f.at(f.hit + 60, () => { f.behind(() => { for (let i = 0; i < 8; i++) f.beam(16, 9, i * 45 + 22, 52, { ramp: ['#ffffff', f.c.tint, f.c.light], w: 5, life: 0.45 }); }); });
  },
  25: (f) => {
    const SAND: Ramp = ['#fff3cf', '#f2d79a', '#d9b06a', '#a97f45'];
    f.during(150, f.ms * 0.84, 45, (k) => { const a = k * 16; f.puffs(16 + Math.cos(a) * 24, 28 + Math.sin(a) * 5, 3, { v: [40, 90], dir: (a * 180) / Math.PI + 90, spread: 30, r: [1.6, 3.8], ramp: SAND, g: -24, life: [0.35, 0.7] }); });
    f.at(f.hit, () => { f.glow(16, 8, 42, '#ffe27a', { a: 0.95, life: 0.8 }); for (const [x, d] of [[13, 112], [19, 68]] as const) f.beam(x, 9, d, 56, { ramp: HOLY, w: 6, life: 0.7 }); f.throw('ankh', 16, 12, 9, { v: [60, 140], dir: -90, spread: 240, g: -6, spin: 0, drag: 1.4, size: 1.3, life: [0.9, 1.5] }); f.ring(16, 10, 40, { ramp: HOLY, w: 3, life: 0.6 }); f.slam(4, 34, 0.9, 6); });
  },
  26: (f) => {
    f.during(f.ms * 0.33, f.ms * 0.84, 105, (k) => { f.ring(6, 14, 46, { from: 4, ramp: ['#ffffff', f.c.light, f.c.main], w: 2.4, life: 0.8, arc: [128, 232] }); f.throw('note', 4, 13, 2, { v: [60, 130], dir: 190 + 24 * Math.sin(k * 20), spread: 50, g: -12, spin: 0, wob: 3, size: 1.2, life: [0.9, 1.4], colours: [f.c.main, '#2f918b', '#c83930'] }); });
    f.during(150, f.ms * 0.8, 160, () => f.throw('bubble', rnd(-6, 38), 30, 2, { v: [20, 50], dir: -90, spread: 40, g: -30, spin: 0, wob: 2 }));
    f.at(f.hit, () => { f.glow(8, 12, 34, f.c.light, { a: 0.75, life: 0.9 }); for (const x of [-7, 38]) f.puffs(x, 31, 12, { v: [70, 190], dir: -90, spread: 40, r: [1.8, 3.8], ramp: WATER, g: 240, drag: 1 }); });
  },
  27: (f) => {
    f.at(f.hit, () => { f.glow(16, 12, 50, '#8fdcff', { a: 0.9, life: 0.9 }); f.ring(16, 14, 44, { ramp: ARC, w: 4, life: 0.6 }); f.behind(() => f.puffs(16, 14, 22, { v: [110, 200], r: [2.4, 5.4], ramp: ARC, drag: 3.2 })); f.throw('rune', 16, 14, 14, { v: [60, 160], g: 0, drag: 1.8, spin: 6, size: 1.4, life: [0.9, 1.5] }); });
    f.during(f.hit, f.ms * 0.8, 75, () => { const a = rnd(0, TAU); f.bolt(16 + Math.cos(a) * 19, 14 + Math.sin(a) * 19, 16 + Math.cos(a) * 42, 14 + Math.sin(a) * 38, { ramp: ARC, life: 0.2, wild: 6, w: 1.3 }); });
    f.during(120, f.ms * 0.84, 50, () => f.sparks(16 + rnd(-16, 16), 34, 2, { v: [60, 140], dir: -90, spread: 14, ramp: ARC, len: 6, life: [0.3, 0.6] }));
  },
  28: (f) => {
    f.at(f.hit - 60, () => { f.behind(() => f.beam(16, -190, 90, 206, { ramp: HOLY, w: 34, life: 0.95 })); f.glow(16, 8, 60, '#fff6c8', { a: 0.95, life: 1.1 }); });
    f.at(f.hit, () => { f.ring(16, 12, 48, { ramp: HOLY, w: 3.6, life: 0.7 }); f.throw('feather', 16, 6, 24, { v: [60, 200], g: 26, drag: 1.6, wob: 3, life: [1, 1.8], size: 1.4 }); f.throw('spark', 13, -18, 4, { v: [10, 40], g: 0, spin: 0, size: 2.2, colours: ['#ffffff'] }); for (const d of [180, 0]) f.puffs(16, 32, 12, { v: [70, 170], dir: d, spread: 40, r: [2, 4.6], ramp: CLOUD, drag: 3 }); });
    f.during(f.hit, f.ms * 0.84, 45, () => f.sparks(16 + rnd(-20, 20), 32, 2, { v: [50, 120], dir: -90, spread: 10, ramp: HOLY, len: 6, life: [0.4, 0.8] }));
  },
  29: (f) => {
    f.during(120, f.ms * 0.86, 45, () => { f.puffs(16 + rnd(-18, 18), 33, 2, { v: [40, 100], dir: -90, spread: 30, r: [1.8, 4.4], ramp: FIRE, g: -60, life: [0.3, 0.6] }); if (Math.random() < 0.5) f.puffs(16 + rnd(-16, 16), 20, 1, { v: [20, 60], dir: -90, spread: 40, r: [2, 4], ramp: SOOT, g: -40, life: [0.5, 0.8] }); });
    f.at(f.hit, () => { f.glow(16, 18, 52, '#ff5a2a', { a: 0.9, life: 0.7 }); f.impact(16, 18, 1.6, FIRE); });
    // Five claws rake across the table.
    [-13, -6, 1, 8, 15].forEach((x, i) => f.at(f.hit + 130 + i * 28, () => f.slash(x + 40, 4, 44, 198, 130, { ramp: ['#fffbe0', '#d23a1c'], w: 5.6, life: 0.5 })));
    f.at(f.hit + 180, () => { f.puffs(12, 22, 24, { v: [110, 220], r: [2.2, 5.4], ramp: FIRE, drag: 2.6, life: [0.35, 0.7] }); f.throw('ember', 14, 16, 12, { v: [80, 180], g: 60, size: 1.3 }); });
  },
  30: (f) => {
    const strike = (ms: number, x: number, y: number, big: number) => f.at(ms, () => { f.bolt(x + rnd(-24, 24), -170, x, y, { ramp: ['#ffffff', '#c9f4ff', '#3f9be8'], w: 2.6 * big, life: 0.42, wild: 11 }); f.impact(x, y, big, ARC); f.puffs(x, y, 12 * big, { v: [60, 170], dir: -90, spread: 180, r: [1.8, 4], ramp: SMOKE, drag: 3 }); f.throw('chip', x, y, 7 * big, { v: [80, 190], dir: -90, spread: 120, g: 270 }); });
    f.during(f.ms * 0.2, f.hit - 60, 70, () => f.sparks(31, -8, 3, { v: [40, 110], ramp: ARC, len: 5, life: [0.12, 0.28] }));
    f.at(f.hit, () => { f.glow(-6, 24, 70, '#c9f4ff', { a: 1, life: 0.45 }); f.bolt(-3, 12, -16, 32, { ramp: ['#ffffff', '#c9f4ff', '#3f9be8'], w: 4, life: 0.4, wild: 8 }); f.slam(-16, 33, 1.4, 16); f.impact(-16, 31, 1.7, ARC); });
    strike(f.hit + 110, 40, 32, 1.1); strike(f.hit + 220, -30, 26, 0.9); strike(f.hit + 330, 54, 22, 0.8);
  },
  wizard: (f) => {
    // Stars fall in, then everything goes out.
    f.during(100, f.hit - 60, 32, (k) => { const a = k * 21; const r = 44 * (1 - k * 0.7); f.sparks(16 + Math.cos(a) * r, 16 + Math.sin(a) * r, 2, { v: [60, 110], dir: (a * 180) / Math.PI + 160, spread: 20, ramp: ['#ffffff', '#cfb3f3', '#8a5fd0'], len: 7, life: [0.25, 0.45] }); });
    f.at(f.hit, () => {
      f.glow(16, 14, 90, '#cfe6ff', { a: 1, life: 0.9 }); f.behind(() => f.puffs(16, 16, 40, { v: [140, 300], r: [3, 7], ramp: ['#ffffff', '#c9f4ff', '#6fd0ff', '#8a5fd0', '#442b74'], drag: 2.4, life: [0.5, 0.95] })); f.ring(16, 16, 60, { ramp: ['#ffffff', '#6fd0ff', '#8a5fd0'], w: 6, life: 0.6 });
      f.throw('star', 16, 14, 22, { v: [100, 280], g: 60, drag: 1.4, size: 1.6, life: [1, 1.8] }); f.throw('rune', 16, 14, 12, { v: [80, 190], g: 0, drag: 1.7, spin: 6, size: 1.6, life: [1, 1.6] });
    });
    f.at(f.hit + 60, () => f.shout('SORCERER!', 16, -26, { ramp: ['#fff6c8', '#f2b632'] }));
    f.at(f.hit + 130, () => f.ring(16, 16, 80, { ramp: ['#ffe27a', '#f2b632', '#8a5fd0'], w: 4, life: 0.7 }));
    f.during(f.hit, f.ms * 0.8, 85, () => { const a = rnd(0, TAU); f.behind(() => f.bolt(16, 16, 16 + Math.cos(a) * 56, 16 + Math.sin(a) * 44, { ramp: ['#ffffff', '#cfb3f3', '#7a4cff'], life: 0.24, wild: 9, w: 2 })); });
  },
  jester: (f) => {
    f.at(f.hit, () => { f.glow(16, 14, 56, '#ffd1ea', { a: 0.9, life: 0.5 }); RAINBOW.forEach((col, i) => f.at(f.hit + i * 45, () => f.ring(16, 14, 50 - i * 4, { ramp: [col], w: 2.8, life: 0.5 }))); f.throw('card', 16, 16, 12, { v: [90, 220], g: 110, drag: 1.2, spin: 12, size: 1.5, life: [0.9, 1.5], colours: PARTY }); });
    f.at(f.hit + 80, () => f.shout('HA HA!', 16, -24, { ramp: ['#fffbe0', '#ff7fb0'], wob: 0.14 }));
    f.during(f.hit, f.ms * 0.84, 60, () => f.throw('scrap', 16, 8, 7, { v: [80, 260], dir: -90, spread: 150, g: 150, drag: 1.2, spin: 16, life: [1, 1.7], size: 1.6, colours: PARTY }));
    f.during(f.ms * 0.18, f.ms * 0.8, 190, () => f.puffs(16 + rnd(-24, 24), rnd(-14, 14), 6, { v: [40, 100], r: [1.4, 3.2], ramp: ['#ffffff', pick(PARTY), pick(PARTY)], drag: 3.4 }));
  },
};

/** How hard the table shakes at the blow: 1 a little, 2 hard. */
export const QUAKE: Record<string, 1 | 2> = { crown: 1, 7: 1, 8: 1, 9: 2, 12: 1, 13: 2, 14: 1, 15: 2, 16: 2, 17: 1, 19: 1, 20: 1, 22: 2, 24: 1, 25: 1, 29: 2, 30: 2, wizard: 2 };
export const quake = (card: Card): 0 | 1 | 2 => (reducedMotion() ? 0 : (QUAKE[artKey(card)] ?? 0));

/** Plays the effects of a card's show, which starts now. `puppet` is the canvas its character moves on. */
export function cardShowFx(card: Card, el: Element, puppet?: HTMLCanvasElement) {
  const make = EFFECTS[artKey(card)];
  const rect = rectOf(el);
  if (!make || reducedMotion() || !rect.width || !stage((rect.width / 48) * moveOf(card).pop)) return;
  if (puppet) shows.push({ el: puppet, until: performance.now() + moveOf(card).ms });
  make(new Fx(card, rect));
}

/** Clears the effects off the screen, and what they still had planned: the scene they belong to is gone. */
export function stopCardFx() {
  epoch++;
  live = [];
  shows = [];
}

/** Coins popping off a score shield (gain) or a puff of grey smoke (loss), at a spot on the screen. */
export function scoreEffect(x: number, y: number, gain: boolean) {
  if (reducedMotion() || !stage(small() ? 1.5 : 2)) return;
  const im = sprite('coin', { main: '', dark: '', light: '', tint: '' });
  const n = small() ? 7 : 12;
  for (let i = 0; i < n; i++) {
    if (gain) add({ kind: 'sprite', im, x: x / cell, y: y / cell, vx: rnd(-100, 100) / cell, vy: rnd(-300, -150) / cell, g: 640 / cell, max: rnd(0.65, 0.95), rot: rnd(0, TAU), vr: rnd(-8, 8), size: 2.4 / cell });
    else add({ kind: 'puff', x: (x + rnd(-14, 14)) / cell, y: (y + rnd(-6, 6)) / cell, vx: rnd(-40, 40) / cell, vy: rnd(-70, -20) / cell, r0: 4 / cell, r1: rnd(7, 13) / cell, ramp: SMOKE, max: rnd(0.5, 0.9) });
  }
}

const PAPER = { main: '#ecdcb3', dark: '#94795a', light: '#c9a96e', tint: '#fffdf2' };
const KEPT: Ramp = ['#fffbe0', '#d6f29a', '#8fd05a', '#4c9a3f'];
/**
 * A bid at a player's plate (D-105). `exact`: it is reached, sparks fly off its sides. `broken`: bits of the plate
 * fall. `made` (at the sign over the results): paper and stars fly up to both sides.
 */
export function bidEffect(at: Element, kind: 'exact' | 'broken' | 'made') {
  if (reducedMotion() || !stage(small() ? 1.5 : 2)) return;
  const r = at.getBoundingClientRect();
  if (!r.width) return;
  const px = (v: number) => v / cell;
  if (kind === 'exact') {
    for (let i = 0; i < 24; i++) add({ kind: 'spark', x: px(i % 3 ? (i % 2 ? r.left : r.right) + rnd(-3, 3) : rnd(r.left, r.right)), y: px(i % 3 ? rnd(r.top, r.bottom) : r.bottom), vx: px((i % 3 ? (i % 2 ? -1 : 1) : 0) * rnd(20, 120)), vy: px(rnd(-130, -40)), life: -rnd(0, 0.2), max: rnd(0.4, 0.8), size: px(10), w: 2, ramp: KEPT, outline: false });
  } else if (kind === 'broken') {
    const x = r.left + r.width * 0.55;
    const y = r.top + r.height * 0.7;
    for (let i = 0; i < 20; i++) add({ kind: 'sprite', im: sprite(i % 3 ? 'scrap' : 'chip', PAPER), x: px(x + rnd(-24, 60)), y: px(y + rnd(-14, 14)), vx: px(rnd(-130, 150)), vy: px(rnd(-210, -40)), g: px(640), max: rnd(0.6, 1.1), rot: rnd(0, TAU), vr: rnd(-10, 10), size: px(rnd(1.4, 2.8)) });
    for (let i = 0; i < 7; i++) add({ kind: 'puff', x: px(x + rnd(-20, 40)), y: px(y + rnd(-8, 8)), vx: px(rnd(-40, 40)), vy: px(rnd(-40, -5)), r0: px(3), r1: px(rnd(6, 11)), ramp: DUST, max: rnd(0.4, 0.7) });
  } else {
    for (const side of [-1, 1]) for (let i = 0; i < 26; i++) {
      const c = { ...PAPER, main: PARTY[i % PARTY.length]!, light: PARTY[(i + 2) % PARTY.length]! };
      add({ kind: 'sprite', im: sprite(i % 6 ? 'scrap' : 'star', c), x: px(r.left + r.width / 2 + side * r.width * 0.46), y: px(r.top + r.height * rnd(0.3, 0.8)), vx: px(side * rnd(20, 260)), vy: px(rnd(-430, -140)), g: px(520), drag: 0.8, life: -rnd(0, 0.18), max: rnd(0.9, 1.7), rot: rnd(0, TAU), vr: rnd(-10, 10), size: px(i % 6 ? rnd(1.8, 3) : rnd(1.6, 2.4)) });
    }
  }
}

const LIFE = { you: { main: '#2f8f45', dark: '#1d5c2c', light: '#8be09a', tint: '#d8f5dc' }, boss: { main: '#c9402f', dark: '#7c1d22', light: '#ff9a80', tint: '#ffe0d6' } };
/**
 * Life that is lost doesn't just disappear (D-102): the end of the bar breaks into crumbs where it is just now, on its way
 * from one share of `bar` to the other. Life that comes back rises into the bar as light. `who`: your bar begins on the left, the boss's on the right.
 */
export function lifeEffect(bar: Element, from: number, to: number, who: 'you' | 'boss', ms: number) {
  if (reducedMotion() || !stage(small() ? 1.5 : 2)) return;
  const r = bar.getBoundingClientRect();
  const c = LIFE[who];
  const im = sprite('scrap', c);
  const n = Math.round(Math.min(90, Math.max(14, (Math.abs(from - to) * r.width) / 4)));
  const away = who === 'you' ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const q = (i + Math.random()) / n;
    const at = from + (to - from) * q;
    const x = (who === 'you' ? r.left + at * r.width : r.right - at * r.width) / cell;
    const y = rnd(r.top + 3, r.bottom - 3) / cell;
    const life = (-q * ms) / 1000;
    if (to > from) add({ kind: 'spark', x, y: y + 20 / cell, vy: rnd(-90, -40) / cell, life, max: rnd(0.3, 0.6), size: 7 / cell, w: 2, ramp: [c.tint, c.light, c.main], outline: false });
    else if (i % 4 === 3) add({ kind: 'spark', x, y, vx: (away * rnd(60, 260)) / cell, vy: rnd(-230, -60) / cell, g: 420 / cell, life, max: rnd(0.35, 0.7), size: 9 / cell, w: 2, ramp: ['#fffbe0', '#ffe65a', c.light, c.main], outline: false });
    else add({ kind: 'sprite', im, x, y, vx: (away * rnd(-30, 130)) / cell, vy: rnd(-190, -30) / cell, g: 640 / cell, life, max: rnd(0.6, 1.1), rot: rnd(0, TAU), vr: rnd(-9, 9), size: rnd(1.4, 2.6) / cell });
  }
}

const HOT: Ramp = ['#fffbe0', '#ffd95e', '#f08a24', '#b3281c'];
/** From a million on it is hotter than fire, from a billion on it comes from the stars. */
const heatRamp = (tier: number): Ramp => (tier >= 11 ? ['#ffffff', '#ffe9b0', '#ff9fc0', '#9a7bff'] : tier >= 8 ? ['#ffffff', '#bfe4ff', '#7f9dff', '#5b3fd0'] : tier >= 5 ? ['#ffffff', '#fff0a0', '#ff9a2e', '#d2301c'] : HOT);
/** On a phone there is less room, and less to paint it with. */
const fewer = (n: number) => Math.round(n * (small() ? 0.6 : 1));
/** Sparks from the number of a blow that has just been multiplied (D-181); `n`: what it stands at now. */
export function embers(at: Element, n: number, force: number) {
  if (reducedMotion() || !stage(small() ? 1.5 : 2)) return;
  const r = at.getBoundingClientRect();
  if (!r.width) return;
  const [ramp, wild] = [heatRamp(tierOf(n)), 60 + 240 * towards(force, 5)];
  for (let i = 0, many = fewer(embersOf(force)); i < many; i++) {
    const side = i % 2 ? 1 : -1;
    add({ kind: 'spark', x: (r.left + r.width / 2 + side * rnd(0.1, 0.55) * r.width) / cell, y: rnd(r.top + r.height * 0.2, r.bottom) / cell, vx: (side * rnd(20, 40 + wild)) / cell, vy: rnd(-150 - wild, -40) / cell, g: 520 / cell, max: rnd(0.3, 0.6), size: rnd(6, 11) / cell, w: 2, ramp, outline: false });
  }
}
/** Before a huge one: light runs into the number from all around, for `ms`. */
export function gather(at: Element, n: number, force: number, ms: number) {
  if (reducedMotion() || !stage(small() ? 1.5 : 2)) return;
  const r = at.getBoundingClientRect();
  const [x, y, ramp] = [(r.left + r.width / 2) / cell, (r.top + r.height / 2) / cell, heatRamp(tierOf(n))];
  for (let i = 0, many = fewer(12 * force); i < many; i++) {
    const [a, far, late] = [rnd(0, TAU), rnd(150, 200 + 26 * force) / cell, rnd(0, 0.45) * (ms / 1000)];
    const max = ms / 1000 - late;
    add({ kind: 'spark', x: x + Math.cos(a) * far, y: y + Math.sin(a) * far * 0.7, vx: (-Math.cos(a) * far) / max, vy: (-Math.sin(a) * far * 0.7) / max, life: -late, max, size: rnd(16, 34) / cell, w: 2, ramp: [...ramp].reverse(), outline: false });
  }
}
/**
 * The blow lands on the boss (D-209): rings, cracks, splinters, coins, and stars from a million on, more and further the harder
 * it is (`burstOf`). For `stop` ms they hang in the air just where they have burst out. `last`: it was the last of his life.
 */
export function blowEffect(at: Element, n: number, force: number, stop: number, last = false) {
  if (reducedMotion() || !stage(small() ? 1.5 : 2)) return;
  const r = at.getBoundingClientRect();
  if (!r.width) return;
  const [x, y] = [(r.left + r.width / 2) / cell, (r.top + r.height * 0.6) / cell];
  const z = r.width / cell;
  const [b, ramp, near] = [burstOf(force), heatRamp(tierOf(n)), small() ? 0.7 : 1];
  const now = performance.now();
  if (stop > 20) slow.push({ from: now + 34, to: now + 34 + stop, rate: 0.04 });
  if (last && force > 2) slow.push({ from: now + 34 + stop, to: now + 34 + stop + 420, rate: 0.5 });
  // (The rings are never white: something so large and so bright would flash, D-102.)
  const burst = (late: number, k: number) => {
    const life = -late;
    if (force > 2.5) add({ kind: 'glow', back: true, x, y, r0: z, r1: (b.ring * 0.9 * k) / cell, w: 0.2 + 0.14 * towards(force, 6), ramp: [ramp[2]!], life, max: 1.1 });
    for (let i = 0; i < b.cracks * k; i++) add({ kind: 'crack', back: true, x: x + rnd(-2, 2), y: y + z * 0.2, rot: (i / (b.cracks * k)) * TAU + rnd(-0.2, 0.2), size: (rnd(0.7, 1.2) * (9 + 34 * towards(force, 6)) * near) / cell, w: 1.6 + 2.6 * towards(force, 6), flat: 0.75, ramp, life, max: rnd(0.5, 0.8) + 0.05 * force });
    for (let i = 0; i < b.rings; i++) add({ kind: 'ring', back: true, x, y, r0: z * 0.3, r1: (b.ring * k * near * (1 - 0.3 * i)) / cell, w: (b.width * near * (1 - 0.25 * i)) / cell, ramp: ramp.slice(1), life: life - 0.09 * i, max: 0.34 + 0.5 * towards(force, 6), flat: 0.85, outline: true });
    for (let i = 0; i < fewer(b.sparks * k); i++) { const [a, v] = [rnd(0, TAU), rnd(0.3, 1) * b.speed * 1.4 / cell]; add({ kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.8 - 40 / cell, g: 300 / cell, drag: 2.4, life, max: rnd(0.25, 0.5) + 0.04 * force, size: rnd(9, 16 + 2 * force) / cell, w: 2, ramp, outline: false }); }
    const thrown = (name: string, many: number, size: number, up: number, far = 1) => { for (let i = 0; i < fewer(many * k); i++) { const [a, v] = [rnd(0, TAU), rnd(0.35, 1) * b.speed * far / cell]; add({ kind: 'sprite', im: sprite(name, LIFE.boss), x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7 - up / cell, g: 640 / cell, drag: 0.5, life, max: rnd(0.55, 1) + 0.05 * force, rot: rnd(0, TAU), vr: rnd(-11, 11), size: (rnd(0.8, 1.4) * size) / cell }); } };
    thrown('chip', b.chips, 2.3, 120);
    thrown('coin', late ? b.coins * 1.5 : b.coins, 2.2, 200, 1.4);
    thrown('star', b.stars, 2.1, 160, 1.2);
  };
  burst(0, 1);
  // The last of it: he breaks once more when he falls.
  if (last) burst(0.42, 0.7);
}

/** A short shake of an element. */
export function shake(el: Element | null, big = false) {
  if (!el || reducedMotion()) return;
  const cls = big ? 'shake-big' : 'shake';
  el.classList.remove('shake', 'shake-big');
  void (el as HTMLElement).offsetWidth; // restart the animation
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), 550);
}
