// The voice of the table for screen readers (D-144): the only place at a table that is read out by itself. What is on the
// screen changes with every card, and reading all of that aloud was a flood that left out what mattered. The words: aloud.ts.
import { useEffect, useRef, useState } from 'react';
import type { ExtremeView, PlayerView } from '@wizard/game-engine';
import { SUIT_NAME } from './art/Pixel.tsx';
import { specialName } from './art/theme.ts';
import { happened, result, sealResult, sealsHappened, waitingFor, yourTurn, yourTurnWithSeals } from './aloud.ts';
import type { Names } from './aloud.ts';
import { WILD_INFO } from './wildinfo.ts';

const names = (): Names => ({ suit: SUIT_NAME, special: { wizard: specialName('wizard'), jester: specialName('jester') }, wild: WILD_INFO });

/** A new button gets the focus and is read out, which cuts off everything before it: the words come after it. */
const AFTER_FOCUS_MS = 150;
/** Bots are quicker. A person who thinks longer than this is named, once. */
const PATIENCE_MS = 5000;
/** So many lines can be read again. */
const KEPT = 12;

/**
 * `ready`: you can make your move now (nothing is being dealt or held any more). `ended`: the results are on the screen.
 * `quiet`: somebody explains the table (lessons), so only what happens is said, not what to do. `notBid`: not allowed.
 */
export function Narrator({ view, ready, ended, quiet = false, replay = false, notBid = null, draw, verdict, fight = false, more = '', dealt = '' }: {
  view: PlayerView | ExtremeView;
  ready: boolean;
  ended: boolean;
  quiet?: boolean;
  /** A trick is shown again: your own card is said too, because you didn't just press it. */
  replay?: boolean;
  notBid?: number | null;
  /** A battle that ended in a draw: what the coin decides there, instead of first place. */
  draw?: string | undefined;
  verdict?: { title: string; sub: string } | null;
  /** A fight: only your own points are said. */
  fight?: boolean;
  /** Said with the results: a boss's life, new achievements. */
  more?: string;
  /** Said once in every round, after its cards. */
  dealt?: string;
}) {
  const [lines, setLines] = useState<{ id: number; text: string }[]>([]);
  const id = useRef(0);
  const say = useRef((text: string) => { if (text) setLines((all) => [...all.slice(1 - KEPT), { id: ++id.current, text }]); }).current;
  const now = useRef({ view, notBid, draw, verdict, more, dealt });
  now.current = { view, notBid, draw, verdict, more, dealt };
  const at = view.kind === 'extreme'
    ? `${view.round}|${view.phase}|${view.currentPlayer}|${view.currentTrick.length}|${view.players.map((p) => p.tricksWon).join()}`
    : `${view.round}|${view.phase}|${view.currentPlayer}|${view.currentTrick.length}|${view.players.map((p) => p.tricksWon).join()}|${view.adjust?.index ?? ''}|${view.duel?.tosses.length ?? ''}`;

  // What happened. The first words come a moment after the empty list: a reader only notices what is added to it.
  const before = useRef<PlayerView | ExtremeView | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      const [a, b] = [before.current, now.current.view];
      before.current = b;
      say(b.kind === 'extreme' ? sealsHappened(a as ExtremeView | null, b, names()) : happened(a as PlayerView | null, b, names(), replay, now.current.draw));
      if (a?.round !== b.round) say(now.current.dealt);
    }, before.current ? 0 : AFTER_FOCUS_MS);
    return () => clearTimeout(t);
  }, [at, say, replay]);

  useEffect(() => {
    if (!ready || quiet) return;
    const t = setTimeout(() => {
      const { view: v, notBid } = now.current;
      say(v.kind === 'extreme' ? yourTurnWithSeals(v, names()) : yourTurn(v, names(), notBid));
    }, AFTER_FOCUS_MS);
    return () => clearTimeout(t);
  }, [ready, quiet, at, say]);

  useEffect(() => {
    if (!ended) return;
    const t = setTimeout(() => {
      const { view: v, verdict, more } = now.current;
      say(`${v.kind === 'extreme' ? sealResult(v) : result(v, verdict, fight)} ${more}`.trim());
    }, AFTER_FOCUS_MS);
    return () => clearTimeout(t);
  }, [ended, view.round, view.phase, say]);

  useEffect(() => {
    if (quiet || view.currentPlayer === null || view.currentPlayer === view.you) return;
    const t = setTimeout(() => say(waitingFor(now.current.view)), PATIENCE_MS);
    return () => clearTimeout(t);
  }, [at, quiet, say]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="sr-only narrator" role="log" aria-label="What happens at the table">
      {lines.map((l) => <p key={l.id}>{l.text}</p>)}
    </div>
  );
}
