// The page frame: night sky, a castle tower on each side (wide screens), a battlement strip
// on narrow screens, and the parchment where everything happens.
import type { ReactNode } from 'react';
import { SUIT_COLOURS, STONE_PALETTE, TOWER } from './data.ts';
import { Sprite } from './Pixel.tsx';
import { PACKS, useFrame } from './theme.ts';
import type { Grid } from './data.ts';

const mirrored = new Map<Grid, Grid>();
const mirror = (g: Grid): Grid => mirrored.get(g) ?? mirrored.set(g, g.map((r) => [...r].reverse().join(''))).get(g)!;

function Tower({ side, flag }: { side: 'left' | 'right'; flag: 'crimson' | 'azure' }) {
  const c = SUIT_COLOURS[flag]!;
  const skin = PACKS[useFrame()]?.skin;
  const rows = skin?.tower ?? TOWER;
  return (
    <div className={`tower tower-${side}`} aria-hidden="true">
      <Sprite rows={side === 'left' ? rows : mirror(rows)} palette={{ ...(skin?.towerPalette ?? STONE_PALETTE), F: c.main, f: c.dark }} />
      {skin && ['one', 'two'].map((n) => <span key={n} className={`tower-cog ${n}`}><Sprite rows={skin.cog} palette={skin.brass} /></span>)}
    </div>
  );
}

export function Castle({ children }: { children: ReactNode }) {
  return (
    <div className="castle">
      <div className="sky" aria-hidden="true" />
      <Tower side="left" flag="crimson" />
      <Tower side="right" flag="azure" />
      <div className="battlements" aria-hidden="true" />
      <main className="parchment">{children}</main>
    </div>
  );
}
