// The pictures of the keepsakes (D-160): a thing of 44 x 44 pixels, alone or in the room of its kind. Drawn by
// tools/pixel-art/keepsakes.py, which also says how they are packed.
import type { ReactNode } from 'react';
import type { Keepsake, KeepsakeId } from '@wizard/game-engine';
import './thing.css';
import { CODES, COLOURS, ROOM, ROOMS, THING, THINGS } from './keepsakes.ts';

const made = new Map<string, string>();
function url(px: string, w: number, h: number): string {
  const has = made.get(px);
  if (has) return has;
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = c.getContext('2d')!;
  let at = 0;
  let run = 0;
  for (const ch of px) {
    if (ch >= '0' && ch <= '9') { run = run * 10 + Number(ch); continue; }
    const colour = COLOURS[CODES.indexOf(ch) - 1];
    for (let n = run || 1; n > 0;) { // a run goes on in the next row
      const x = at % w;
      const part = Math.min(n, w - x);
      if (colour) { g.fillStyle = colour; g.fillRect(x, Math.floor(at / w), part, 1); }
      at += part;
      n -= part;
    }
    run = 0;
  }
  const out = c.toDataURL();
  made.set(px, out);
  return out;
}

export function Thing({ id, label = '' }: { id: KeepsakeId; label?: string }) {
  return <img className="thing" src={url(THINGS[id], THING, THING)} alt={label} draggable={false} />;
}

export const roomOf = (k: Keepsake): keyof typeof ROOMS => (k.treasure ? 'treasure' : k.kind);
/** The thing on its ledge. How large a pixel is: `--px` (road.css). */
export function InRoom({ what, children }: { what: Keepsake; children?: ReactNode }) {
  return (
    <span className="thing-room" style={{ backgroundImage: `url(${url(ROOMS[roomOf(what)], ROOM.w, ROOM.h)})` }}>
      <Thing id={what.id} />
      {children}
    </span>
  );
}
