// The page frame: night sky, a castle tower on each side (wide screens), a battlement strip
// on narrow screens, and the parchment where everything happens.
import type { ReactNode } from 'react';
import { SUIT_COLOURS, STONE_PALETTE, TOWER } from './data.ts';
import { Sprite } from './Pixel.tsx';

const MIRRORED = TOWER.map((r) => [...r].reverse().join(''));

function Tower({ side, flag }: { side: 'left' | 'right'; flag: 'crimson' | 'azure' }) {
  const c = SUIT_COLOURS[flag]!;
  return (
    <div className={`tower tower-${side}`} aria-hidden="true">
      <Sprite rows={side === 'left' ? TOWER : MIRRORED} palette={{ ...STONE_PALETTE, F: c.main, f: c.dark }} />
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
