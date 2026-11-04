// Pixel-art primitives: crisp SVG sprites, score shields and suit mapping.
import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import type { Suit } from '@wizard/game-engine';
import { DIGITS, PALETTE, SUIT_COLOURS, SUIT_ICONS } from './data.ts';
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

/**
 * Extra colours (EX2): Pearl (white, a pearl) and Onyx (black, a tower). Kept here rather than in the
 * generated data.ts. Same 9×9 grid and letters as the other suit icons (S main, s dark, L light, K ink).
 */
const EXTRA_ICONS: Record<string, { name: string; rows: Grid }> = {
  pearl: {
    name: 'Pearl',
    rows: ['.........', '...KKK...', '..KLLSK..', '.KLWLSSK.', '.KLLSSSK.', '.KSSSSsK.', '..KSssK..', '...KKK...', '.........'],
  },
  onyx: {
    name: 'Tower',
    rows: ['.........', '.KK.K.KK.', '.KSKSKSK.', '.KSSSSSK.', '..KSLSK..', '..KSLSK..', '..KSSSK..', '.KSSSSSK.', '.KKKKKKK.'],
  },
};
const EXTRA_COLOURS: Record<string, { main: string; dark: string; light: string; tint: string }> = {
  pearl: { main: '#a9b3bf', dark: '#5c6672', light: '#e9eef3', tint: '#eef1f5' },
  onyx: { main: '#4a4256', dark: '#17131c', light: '#9a92a6', tint: '#dcd8e0' },
};
const ICONS = { ...SUIT_ICONS, ...EXTRA_ICONS };
const COLOURS = { ...SUIT_COLOURS, ...EXTRA_COLOURS };
/** A suit's colours (main, dark, light, tint), for card frames, sprites and particles. */
export function suitColours(suit: Suit) {
  return COLOURS[ART_SUIT[suit]]!;
}

/** CSS variables used by sprites and card frames (--s main, --sd dark, --sl light, --st tint). */
export function suitVars(suit: Suit): CSSProperties {
  const c = suitColours(suit);
  return { '--s': c.main, '--sd': c.dark, '--sl': c.light, '--st': c.tint } as CSSProperties;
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
  label?: string;
  className?: string;
  style?: CSSProperties;
};

export function Sprite({ rows, size, palette = PALETTE, label, className, style }: SpriteProps) {
  const paths = useMemo(() => toPaths(rows), [rows]);
  const w = Math.max(...rows.map((r) => r.length));
  const h = rows.length;
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width={size}
      height={size === undefined ? undefined : (size * h) / w}
      shapeRendering="crispEdges"
      className={className}
      style={style}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {paths.map(({ key, d }) =>
        SUIT_FILL[key] ? (
          <path key={key} d={d} style={{ fill: SUIT_FILL[key] }} />
        ) : (
          <path key={key} d={d} fill={palette[key] ?? '#ff00ff'} />
        ),
      )}
    </svg>
  );
}

export function SuitIcon({ suit, size = 16, label }: { suit: Suit; size?: number; label?: string }) {
  return <Sprite rows={ICONS[ART_SUIT[suit]]!.rows} size={size} {...(label ? { label } : {})} />;
}

// ---- score shields ----------------------------------------------------------------

const SHIELD_PALETTE = {
  K: '#1d1622', Y: '#f4c542', y: '#b8862b', N: '#23304a', W: '#f3e6c8', R: '#ff9a85',
};
const SHIELD_PALETTE_OFF = { ...SHIELD_PALETTE, Y: '#9aa3b5', y: '#5d6578' };
const shieldCache = new Map<string, Grid>();

/** 20x22 shield with the score in 3x5 pixel digits (up to 4 characters, e.g. "-120"). */
export function shieldGrid(score: number): Grid {
  const key = String(score);
  const hit = shieldCache.get(key);
  if (hit) return hit;
  const w = 20;
  const h = 22;
  const g: string[][] = Array.from({ length: h }, () => Array<string>(w).fill('.'));
  for (let y = 0; y < h - 1; y++) {
    const indent = y <= 12 ? 0 : y - 12;
    const x0 = indent;
    const x1 = w - 1 - indent;
    if (x0 > x1) continue;
    for (let x = x0; x <= x1; x++) {
      let c: string;
      if (x === x0 || x === x1 || y === 0) c = 'K';
      else if (Math.min(x - x0, x1 - x) <= 1 || y <= 1) c = x === x1 - 1 ? 'y' : 'Y';
      else c = 'N';
      g[y]![x] = c;
    }
  }
  g[h - 1]![w / 2 - 1] = 'K';
  g[h - 1]![w / 2] = 'K';
  // Clamp very large scores to 4 characters so they always fit.
  let text = key;
  if (text.length > 4) text = score < 0 ? '-999' : '9999';
  const neg = text.startsWith('-');
  const width = 4 * text.length - 1;
  const ox = Math.floor((w - width) / 2);
  [...text].forEach((ch, i) => {
    (DIGITS[ch] ?? []).forEach((row, dy) => {
      [...row].forEach((bit, dx) => {
        if (bit === '1') g[7 + dy]![ox + i * 4 + dx] = neg ? 'R' : 'W';
      });
    });
  });
  const grid = g.map((r) => r.join(''));
  shieldCache.set(key, grid);
  return grid;
}

export function ScoreShield({ score, offline, label }: { score: number; offline?: boolean; label: string }) {
  const rows = useMemo(() => shieldGrid(score), [score]);
  return <Sprite rows={rows} palette={offline ? SHIELD_PALETTE_OFF : SHIELD_PALETTE} label={label} className="shield-svg" />;
}
