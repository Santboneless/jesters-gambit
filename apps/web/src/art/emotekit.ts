// What the emotes' acts are painted with (emoteacts.ts, emoteacts2.ts): the clock, the colours, little drawings as text.
import type { Card } from '@wizard/game-engine';
import type { Limb } from './cardart.ts';
import type { Grid } from './data.ts';
import type { Move, Span, Track } from './movekit.ts';

export type G = CanvasRenderingContext2D;
export type Act = {
  card: Card;
  /** Times are shares of the act (0..1), as in moves.ts. */
  move: Move;
  /** The moment shown when the player wants less motion, and on the button. */
  still: number;
  /** The top left corner of the part of it that the button shows (art pixels). */
  face: readonly [number, number];
  /** Paints on a part, moving with it (art pixels, like the drawing). */
  on?: (g: G, p: Limb, t: number) => void;
  /** Paints behind the figure, and in front of everything. */
  back?: (g: G, t: number) => void;
  front?: (g: G, t: number) => void;
};

/** What the bubble shows, in art pixels around the figure. */
export const VIEW = { x: -7, y: -15, w: 62, h: 62 } as const;
export const FINE = 2; // canvas pixels per art pixel
export const MS = 3400;
export const FLOOR = VIEW.y + VIEW.h;
export const ALWAYS: readonly Span[] = [[-1, 2]];

export const INK: Record<string, string> = {
  K: '#1d1622', j: '#d8f18c', i: '#9dcd4b', g: '#64a035', t: '#1b3826', q: '#38692d', M: '#480f1f', W: '#ffffff', U: '#c83930', l: '#ec6f4f',
  A: '#4aa3df', v: '#2a6fa8', V: '#dff3ff', n: '#6f695f', N: '#a8a294', I: '#cdc8ba',
  // Skins of the second cast: troll and snake, bull, sphinx; then the Hydra's, and dark glass.
  1: '#c7d1a1', 2: '#96a97c', 3: '#6a8063', 4: '#42574c', 5: '#253233', 6: '#dbac72', 7: '#b07946', 8: '#825034', 9: '#553126',
  a: '#f5c99c', c: '#e09e72', d: '#b26a4c', x: '#60c4ac', X: '#1b5e66', s: '#2a2440', S: '#5b5490', p: '#ec8f78', G: '#2f8a3c',
  Y: '#f4c542', y: '#b8862b', H: '#ffe27a', O: '#f39a2b', b: '#5a3820', m: '#8592a0', w: '#d9d2c4', B: '#3f7be0', R: '#8e1f18',
};
const pictures = new Map<string, HTMLCanvasElement>();
/** Each little drawing is one image, so it stays whole when it turns with a head. */
export function stamp(g: G, rows: Grid, x: number, y: number) {
  const key = rows.join();
  let c = pictures.get(key);
  if (!c) {
    pictures.set(key, (c = document.createElement('canvas')));
    c.width = rows[0]!.length;
    c.height = rows.length;
    const p = c.getContext('2d')!;
    rows.forEach((r, j) => [...r].forEach((ch, i) => {
      if (ch === '.') return;
      p.fillStyle = INK[ch]!;
      p.fillRect(i, j, 1, 1);
    }));
  }
  g.drawImage(c, Math.round(x), Math.round(y));
}
/** `n` quick beats by up to `a` between two times. */
export const beats = (n: number, a: number, from: number, to: number, phase = 0): Track => (t) =>
  t > from && t < to ? a * Math.sin(((t - from) / (to - from)) * n * 2 * Math.PI + phase) * Math.min(1, (t - from) * 14, (to - t) * 14) : 0;
const DROP: Grid = ['.K.', 'KVK', 'KAAK', 'KAvK', '.KK.'];
/** Drops thrown out to both sides from two eyes, one pair every `gap`, each falling in an arc. */
export function spray(g: G, t: number, from: number, to: number, eyes: readonly [number, number][], gap = 0.055, drop = DROP) {
  for (let born = from; born < to && born < t; born += gap) {
    const s = (t - born) * (MS / 1000);
    if (s > 0.7) continue;
    const i = Math.round((born - from) / gap);
    eyes.forEach(([x, y], side) => stamp(g, drop, x + (side ? 1 : -1) * s * (22 + (i % 3) * 9) - 2, y - 26 * s - (i % 2) * 8 * s + 95 * s * s));
  }
}

/** A drawing with a dark line around it. */
export function outlined(rows: Grid): Grid {
  const w = Math.max(...rows.map((r) => r.length));
  const at = (x: number, y: number) => rows[y]?.[x] ?? '.';
  return Array.from({ length: rows.length + 2 }, (_, j) =>
    Array.from({ length: w + 2 }, (_, i) => {
      const [x, y] = [i - 1, j - 1];
      if (at(x, y) !== '.') return at(x, y);
      return [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)].some((c) => c !== '.') ? 'K' : '.';
    }).join(''));
}
export const mirrored = (rows: Grid): Grid => rows.map((r) => [...r].reverse().join(''));
/** Paints as if on a part that was drawn before: `at` is the canvas' transform from that moment. */
export function onto(g: G, at: DOMMatrix | null, paint: () => void) {
  if (!at) return;
  const now = g.getTransform();
  g.setTransform(at);
  paint();
  g.setTransform(now);
}
