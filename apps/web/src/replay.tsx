// The trick that decided the game, once more (D-136): a line with the results, and the trick as the table showed it, card by
// card. Which one it is: turningpoint.ts in the engine. The table is the real one (GameTable) with a view of that moment,
// so cards, places, sounds and the quiet version for less motion are its own.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { turningPoint } from '@wizard/game-engine';
import type { PlayerView } from '@wizard/game-engine';
import { BOT_DELAY } from '@wizard/shared-types';
import { SUIT_NAME } from './art/Pixel.tsx';
import { say } from './art/theme.ts';
import { remember, viewAt } from './decided.ts';
import type { Decided, Kept } from './decided.ts';
import { Modal } from './dialog.tsx';
import { GameTable } from './table.tsx';
import './replay.css';

/** What the table shows instead of a prompt and a hand. `said`: the last card lies there, and the winner is marked. */
export type ReplayParts = { words: (said: boolean) => ReactNode; foot: ReactNode };

/** Once the game is over: the trick that decided it, if one did and if it was seen. */
export function useDecidingTrick(view: PlayerView, on: boolean): Decided | null {
  const kept = useRef(new Map<number, Kept>());
  if (on) remember(kept.current, view);
  const over = on && view.phase === 'gameOver';
  return useMemo(() => {
    const point = over ? turningPoint(view, [...kept.current.values()]) : null;
    return point && { point, kept: kept.current.get(point.round)! };
  }, [over]); // eslint-disable-line react-hooks/exhaustive-deps
}

// ---- in words ---------------------------------------------------------------------------------------
/** "Ana's Jester breaks Ben's bid", "a Sorcerer saves your bid". */
export function inWords({ point: { bidder, how, by, card }, kept: { view } }: Decided): string {
  const whose = (id: string) => (id === view.you ? 'your' : `${view.players.find((p) => p.id === id)?.name}'s`);
  const name = card && (card.kind === 'number' ? `${SUIT_NAME[card.suit]} ${card.rank}` : card.kind === 'wizard' ? 'Sorcerer' : 'Jester');
  const what = !name ? 'one trick too many' : by === bidder ? say(`${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}`) : `${whose(by!)} ${say(name)}`;
  return `${what} ${how} ${whose(bidder)} bid`;
}
function otherwise({ point: { instead }, kept: { view } }: Decided): string {
  const p = view.players.find((x) => x.id === instead)!;
  const you = view.players.find((x) => x.id === view.you);
  if (p.team !== null) return `Otherwise ${p.team === you?.team ? 'your' : `${p.name}'s`} team would have won.`;
  return `Otherwise ${p === you ? 'you' : p.name} would have won.`;
}
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ---- on the screen ------------------------------------------------------------------------------------
/** With the results: what decided the game, and a button to see it again. */
export function DecidingTrick({ what }: { what: Decided }) {
  const [open, setOpen] = useState(false);
  return (
    <p className="deciding">
      <span>Round {what.point.round}, {inWords(what)}</span>
      <button onClick={() => setOpen(true)}>Watch</button>
      {open && <Replay what={what} onClose={() => setOpen(false)} />}
    </p>
  );
}

function Replay({ what, onClose }: { what: Decided; onClose: () => void }) {
  const [run, setRun] = useState(0);
  const again = useRef<HTMLButtonElement>(null);
  // Another run is another table, with new buttons.
  useEffect(() => { if (run) again.current?.focus(); }, [run]);
  return (
    <Modal className="replay parchment" labelledBy="replay-title" onClose={onClose}>
      <Trick key={run} what={what} foot={
        <div className="row center">
          <button className="primary" data-autofocus ref={again} onClick={() => setRun(run + 1)}>Again</button>
          <button onClick={onClose}>Close</button>
        </div>
      } />
    </Modal>
  );
}

function Trick({ what, foot }: { what: Decided; foot: ReactNode }) {
  const { point, kept } = what;
  const [count, setCount] = useState(0);
  const all = kept.tricks[point.trick]!.cards.length;
  useEffect(() => {
    if (count >= all) return;
    const t = setTimeout(() => setCount(count + 1), BOT_DELAY.play);
    return () => clearTimeout(t);
  }, [count, all]);
  const view = useMemo(() => viewAt(what, count), [what, count]);
  return (
    <GameTable view={view} onAction={() => {}} disabled menu={{ title: '', onMainMenu: () => {} }} replay={{
      foot,
      words: (said) => (
        <>
          <h2 id="replay-title">{capital(inWords(what))}</h2>
          <p className="muted">{said ? otherwise(what) : `Trick ${point.trick + 1} of ${kept.tricks.length}`}</p>
        </>
      ),
    }} />
  );
}
