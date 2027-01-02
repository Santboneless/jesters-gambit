// Pixel-art primitives: crisp SVG sprites, score shields and suit mapping.
import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import type { Suit } from '@wizard/game-engine';
import { DEALER_COIN, DIGITS, PALETTE, SHIELD, SUIT_COLOURS, SUIT_ICONS } from './data.ts';
import type { Grid } from './data.ts';

/** Engine suits (neutral ids) → visual suits of the pixel card set. */
export const ART_SUIT: Record<Suit, 'crimson' | 'azure' | 'verdant' | 'gold' | 'pearl' | 'onyx'> = {
  hearts: 'crimson',
  spades: 'azure',
  clubs: 'verdant',
  diamonds: 'gold',
  white: 'pearl',
  black: 'onyx',
};
export const SUIT_NAME: Record<Suit, string> = {
  hearts: 'Crimson', spades: 'Azure', clubs: 'Verdant', diamonds: 'Gold', white: 'Pearl', black: 'Onyx',
};

/** Extra colours (EX2): Pearl (white, a pearl) and Onyx (black, a tower). */
const EXTRA_COLOURS: Record<string, { main: string; dark: string; light: string; tint: string }> = {
  pearl: { main: '#a9b3bf', dark: '#5c6672', light: '#e9eef3', tint: '#eef1f5' },
  onyx: { main: '#4a4256', dark: '#17131c', light: '#9a92a6', tint: '#dcd8e0' },
};
const COLOURS = { ...SUIT_COLOURS, ...EXTRA_COLOURS };
/** A suit's colours (main, dark, light, tint), for card frames, sprites and particles. */
export function suitColours(suit: Suit) {
  return COLOURS[ART_SUIT[suit]]!;
}

/** `a` with a share `t` of `b` (hex colours). */
export function mix(a: string, b: string, t: number): string {
  const at = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(at(a, i) + (at(b, i) - at(a, i)) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** So much ink for a word in these two colours: their dark tone alone is too light to be read on parchment (D-144). */
const WORD_INK: Record<string, number> = { gold: 0.35, pearl: 0.25 };
/** CSS variables used by sprites and card frames (--s main, --sd dark, --sl light, --st tint, --s0 deep, --sw words on parchment). */
export function suitVars(suit: Suit): CSSProperties {
  const c = suitColours(suit);
  return { '--s': c.main, '--sd': c.dark, '--sl': c.light, '--st': c.tint, '--s0': mix(c.dark, '#140c22', 0.5), '--sw': mix(c.dark, '#1d1622', WORD_INK[ART_SUIT[suit]] ?? 0) } as CSSProperties;
}

const SUIT_FILL: Record<string, string> = { S: 'var(--s)', s: 'var(--sd)', L: 'var(--sl)' };
const pathCache = new WeakMap<Grid, { key: string; d: string }[]>();

function toPaths(rows: Grid): { key: string; d: string }[] {
  const cached = pathCache.get(rows);
  if (cached) return cached;
  const groups = new Map<string, string[]>();
  rows.forEach((r, y) => {
    let x = 0;
    while (x < r.length) {
      const c = r[x]!;
      if (c === '.' || c === ' ') {
        x++;
        continue;
      }
      let run = 1;
      while (x + run < r.length && r[x + run] === c) run++;
      const list = groups.get(c) ?? [];
      list.push(`M${x} ${y}h${run}v1h-${run}z`);
      groups.set(c, list);
      x += run;
    }
  });
  const out = [...groups.entries()].map(([key, parts]) => ({ key, d: parts.join('') }));
  pathCache.set(rows, out);
  return out;
}

type SpriteProps = {
  rows: Grid;
  /** Rendered size in px (square sprites), or omit and size with CSS. */
  size?: number;
  palette?: Record<string, string>;
  /**
   * Small icons (fewer screen pixels than sprite pixels): anti-aliased, so no row is dropped. A hairline
   * of the same colour closes the seams between neighbouring areas.
   */
  smooth?: boolean;
  /** A rim around the whole shape in this colour, so that it stands out on a ground of its own colour. It lies outside the sprite's box. */
  rim?: string;
  label?: string;
  className?: string;
  style?: CSSProperties;
};

/** Twice as wide as what is seen of it, in the sprite's pixels. */
const RIM = 3.8;

export function Sprite({ rows, size, palette = PALETTE, smooth, rim, label, className, style }: SpriteProps) {
  const paths = useMemo(() => toPaths(rows), [rows]);
  const w = Math.max(...rows.map((r) => r.length));
  const h = rows.length;
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width={size}
      height={size === undefined ? undefined : (size * h) / w}
      shapeRendering={smooth ? 'geometricPrecision' : 'crispEdges'}
      className={className}
      style={style}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {rim && <path d={paths.map((p) => p.d).join('')} fill={rim} stroke={rim} strokeWidth={RIM} />}
      {paths.map(({ key, d }) => {
        const fill = SUIT_FILL[key] ?? palette[key] ?? '#ff00ff';
        return <path key={key} d={d} style={smooth ? { fill, stroke: fill, strokeWidth: 0.35 } : { fill }} />;
      })}
    </svg>
  );
}

export function SuitIcon({ suit, size = 16, rim, label }: { suit: Suit; size?: number; rim?: string; label?: string }) {
  return <Sprite rows={SUIT_ICONS[ART_SUIT[suit]]!.rows} size={size} smooth {...(rim ? { rim } : {})} {...(label ? { label } : {})} />;
}

// ---- score shields ----------------------------------------------------------------

const SHIELD_PALETTE = {
  K: '#1d1622', V: '#ffe9a0', Y: '#f4c542', y: '#a8741f', N: '#2c3c5d', n: '#1c2740', W: '#fbf3dc', w: '#b9ab8c', R: '#ff9a85', r: '#b04a3c',
};
const SHIELD_PALETTE_OFF = { ...SHIELD_PALETTE, V: '#c6cddb', Y: '#9aa3b5', y: '#5d6578' };
const shieldCache = new Map<string, Grid>();

/** The 40x44 shield with the score in 6x10 pixel digits (up to 4 characters, e.g. "-120"). */
export function shieldGrid(score: number): Grid {
  const key = String(score);
  const hit = shieldCache.get(key);
  if (hit) return hit;
  const g = SHIELD.map((r) => [...r]);
  // Clamp very large scores to 4 characters so they always fit.
  let text = key;
  if (text.length > 4) text = score < 0 ? '-999' : '9999';
  const neg = text.startsWith('-');
  const glyphs = [...text].map((ch) => DIGITS[ch] ?? []);
  const gap = text.length > 3 ? 1 : 2;
  const width = glyphs.reduce((sum, rows) => sum + (rows[0]?.length ?? 0) + gap, -gap);
  let x = Math.floor((g[0]!.length - width) / 2);
  const y = 13;
  // Each digit has a one-pixel shade below it.
  for (const rows of glyphs) {
    for (const [dy, ch] of [[1, neg ? 'r' : 'w'], [0, neg ? 'R' : 'W']] as const) {
      rows.forEach((row, j) => [...row].forEach((bit, i) => {
        if (bit === '1') g[y + j + dy]![x + i] = ch;
      }));
    }
    x += (rows[0]?.length ?? 0) + gap;
  }
  const grid = g.map((r) => r.join(''));
  shieldCache.set(key, grid);
  return grid;
}

export function ScoreShield({ score, offline, label }: { score: number; offline?: boolean; label: string }) {
  const rows = useMemo(() => shieldGrid(score), [score]);
  return <Sprite rows={rows} palette={offline ? SHIELD_PALETTE_OFF : SHIELD_PALETTE} label={label} className="shield-svg" smooth />;
}

/** The dealer's coin. */
export function DealerCoin() {
  return (
    <span className="dealer" role="img" title="The dealer: the next player goes first" aria-label="Dealer">
      <Sprite rows={DEALER_COIN} smooth />
    </span>
  );
}
