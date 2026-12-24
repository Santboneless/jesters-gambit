// The scoreboard (D-103): the players at the side, the best one first, the rounds across the top. Used by both games.
// The newest round is always in view; with many rounds the older ones slide out to the left, the names stay.
import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';

export type SheetRound = { round: number; /** Below the number: the trump colour. */ mark?: ReactNode };

export function Sheet({ rounds, players, you, cell, about }: {
  rounds: readonly SheetRound[];
  /** In the order they are shown. */
  players: readonly { id: string; name: string }[];
  you: string | null;
  /** The total after that round, and what it was made of. */
  cell: (round: number, id: string) => { total: number; detail: ReactNode };
  about: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (box.current) box.current.scrollLeft = box.current.scrollWidth; }, [rounds.length]);
  const last = rounds.at(-1)?.round;
  return (
    <section className="sheet-wrap" id="score-sheet" aria-label="Score sheet">
      <div className="sheet-box" ref={box} tabIndex={-1}>
        <table className="sheet">
          <thead>
            <tr>
              <th scope="col">Round</th>
              {rounds.map((r) => <th key={r.round} scope="col" data-round={r.round} className={r.round === last ? 'latest' : undefined}>{r.round}{r.mark}</th>)}
            </tr>
          </thead>
          <tbody>
            {players.map((p) => (
              <tr key={p.id} className={p.id === you ? 'me' : undefined}>
                <th scope="row">{p.name}</th>
                {rounds.map((r) => {
                  const c = cell(r.round, p.id);
                  return (
                    <td key={r.round} className={r.round === last ? 'latest' : undefined}>
                      <span className="sheet-total">{c.total}</span>
                      <span className="sheet-detail">{c.detail}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">{about}</p>
    </section>
  );
}
