// "Watch": the button that opens an example (showcase.tsx, D-158), from any page. Apart from the player, which brings the
// whole table with it and is only loaded when somebody wants to see one (D-107).
import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { ShowId } from '@wizard/game-engine';

/** Opens an example on top of everything. */
export const Watch = createContext<(id: ShowId) => void>(() => {});

/** `of`: what there is to see, for those who can't see what it stands beside. */
export function WatchButton({ id, of, className = '', children = 'Watch' }: { id: ShowId; of?: string; className?: string; children?: ReactNode }) {
  const watch = useContext(Watch);
  return (
    <button type="button" className={`watch ${className}`} aria-haspopup="dialog" {...(of ? { 'aria-label': `Watch: ${of}` } : {})} onClick={() => watch(id)}>
      <svg viewBox="0 0 12 12" width="14" height="14" shapeRendering="crispEdges" aria-hidden="true"><path d="M2 0h2v1h2v1h2v2h2v4H8v2H6v1H4v1H2z" fill="currentColor" /></svg>{children}
    </button>
  );
}
