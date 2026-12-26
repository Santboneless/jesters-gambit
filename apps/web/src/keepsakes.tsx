// The keepsakes of the Road (D-157) on the screen: their pictures, what you carry (left of your hand), what you can use
// (right of it), and the coin.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { YOU_ID, isCrown, keepsake, keepsakeText, sortHand } from '@wizard/game-engine';
import type { Card, GameState, Keepsake, KeepsakeId, Kit, PowerChoice } from '@wizard/game-engine';
import { PixelCard, cardName } from './art/PixelCard.tsx';
import { InRoom, Thing } from './art/thing.tsx';
import { reducedMotion } from './art/motion.ts';
import { say } from './art/theme.ts';
import { Modal } from './dialog.tsx';
import { play } from './fx/audio.ts';
import { KeyCap } from './keycaps.tsx';
import { Tip } from './ruletips.tsx';
import type { RuleTip } from './ruletips.tsx';

export const KINDS: Record<Keepsake['kind'], string> = { blade: 'Hits harder', shield: 'Protects you', heart: 'Life', eye: 'Cards' };
/** For what you use yourself. */
export const usesOf = (k: Keepsake): string | null => (k.use ? (k.per ? `Once a ${k.per}` : 'You decide') : null);
/** The words of a keepsake, in the player's look (the Sorcerer is an Inventor in the Clockwork Court). */
export const wordsOf = (k: Keepsake): string => say(keepsakeText(k));
/** The same as it stands on a card: what you get in large letters, then when, then something to smile about. */
export function Says({ what, tale }: { what: Keepsake; tale?: boolean }) {
  return (
    <>
      <span className="gain">{say(what.gain)}</span>{/^[a-z]/.test(what.when) ? ' ' : <span className="stop">. </span>}
      <span className="when">{say(what.when)}</span>
      {tale && <>{' '}<span className="tale">{say(what.tale)}</span></>}
    </>
  );
}
/** Under the mouse or behind a tap: the thing in its room, and what it does. */
export const tipOf = (k: Keepsake): RuleTip => ({
  title: `${say(k.name)}${k.treasure ? ' (a treasure)' : ''}`,
  points: [],
  more: <div className={`thing-tip ${k.kind}`}><InRoom what={k} /><p><Says what={k} tale />{usesOf(k) && <span className="uses">{usesOf(k)}</span>}</p></div>,
});

/** What stands at its corner: how many hearts, how long the string is, that the candle has burnt down. */
export type Marks = Partial<Record<KeepsakeId, string>>;
export function marksOf(kit: Kit, { beads, burnt }: { beads: number; burnt: boolean }): Marks {
  const hearts = kit.filter((k) => k === 'heart').length;
  return { ...(hearts > 1 ? { heart: `×${hearts}` } : {}), ...(beads ? { beads: String(beads) } : {}), ...(burnt ? { candle: 'out' } : {}) };
}

/** Everything you carry, each with its words behind a tap or under the mouse. `leave`: what stands elsewhere. */
export function Carried({ kit, marks, leave = [], onPin }: { kit: Kit; marks: Marks; leave?: readonly KeepsakeId[]; onPin?: (open: boolean) => void }) {
  const all = [...new Set(kit)].filter((k) => !leave.includes(k)).map(keepsake);
  if (!all.length) return null;
  return (
    <ul className="keeps" aria-label="What you carry">
      {all.map((k) => (
        <li key={k.id}>
          <Tip className={`keep ${k.kind} ${k.treasure ? 'treasure' : ''} ${marks[k.id] === 'out' ? 'spent' : ''}`} label={say(k.name)} tips={[tipOf(k)]} {...(onPin ? { onPin } : {})}>
            <Thing id={k.id} />
            {marks[k.id] && <b className="keep-mark">{marks[k.id]}</b>}
          </Tip>
        </li>
      ))}
    </ul>
  );
}

/** What you use yourself while cards are played. (The coin and the hourglass belong to the results of a round.) */
export const isPower = (id: KeepsakeId): boolean => { const { use } = keepsake(id); return !!use && use !== 'afterRound'; };

/** The buttons beside your hand. Pressed, some ask what for, in a dialog of their own. */
export function Powers({ kit, game, names, canUse, spent, onUse, onOpen }: {
  kit: Kit; game: GameState; names: ReadonlyMap<string, string>;
  canUse: (id: KeepsakeId) => boolean; spent: (id: KeepsakeId) => boolean;
  onUse: (id: KeepsakeId, choice: PowerChoice) => void; onOpen: (open: boolean) => void;
}) {
  const [asks, setAsks] = useState<KeepsakeId | null>(null);
  const powers = kit.filter(isPower).map(keepsake);
  useEffect(() => { onOpen(!!asks); }, [asks]); // eslint-disable-line react-hooks/exhaustive-deps
  // The table has moved on under the open dialog (another window played): there is nothing to ask any more.
  if (asks && !canUse(asks)) setAsks(null);
  if (!powers.length) return null;
  const use = (id: KeepsakeId, choice: PowerChoice) => { setAsks(null); onUse(id, choice); };
  return (
    <div className="powers" role="group" aria-label="What you can use">
      {powers.map((k, i) => (
        <button key={k.id} data-id={k.id} className={`power ${k.kind} ${k.treasure ? 'treasure' : ''} ${spent(k.id) ? 'spent' : ''}`} disabled={!canUse(k.id)} title={wordsOf(k)} {...(i === 0 ? { 'aria-keyshortcuts': 'P' } : {})}
          aria-label={`${say(k.name)}${spent(k.id) ? ', used' : ''}`} onClick={() => { play('select'); if (k.needs) setAsks(k.id); else use(k.id, {}); }}>
          <span className="tile"><Thing id={k.id} /></span>
          <span className="power-name">{say(k.name)}</span>
          {i === 0 && <KeyCap>P</KeyCap>}
        </button>
      ))}
      {asks && <Ask what={keepsake(asks)} game={game} names={names} onDone={(c) => use(asks, c)} onClose={() => setAsks(null)} />}
    </div>
  );
}

function Ask({ what, game, names, onDone, onClose }: { what: Keepsake; game: GameState; names: ReadonlyMap<string, string>; onDone: (c: PowerChoice) => void; onClose: () => void }) {
  const hand: Card[] = sortHand((game.hands[YOU_ID] ?? []).filter((c) => !game.hidden?.[YOU_ID]?.includes(c.id)));
  const bid = game.bids[YOU_ID] ?? 0;
  const most = game.hands[YOU_ID]!.length;
  return (
    <Modal title={say(what.name)} onClose={onClose} className={`ask ${what.kind}`}>
      <InRoom what={what} />
      <p><Says what={what} /></p>
      {what.needs === 'player' && (
        <div className="row center">
          {game.players.filter((p) => p.id !== YOU_ID).map((p) => <button key={p.id} data-player={p.id} onClick={() => onDone({ target: p.id })}>{names.get(p.id) ?? p.name}</button>)}
        </div>
      )}
      {what.needs === 'card' && (
        <div className="ask-cards" role="group" aria-label="Which card goes?">
          {hand.map((c) => (
            <button key={c.id} className="cardbtn" disabled={isCrown(c)} aria-label={cardName(c)} onClick={() => onDone({ cardId: c.id })}><PixelCard card={c} /></button>
          ))}
        </div>
      )}
      {what.needs === 'oneMoreOrLess' && (
        <div className="row center">
          <button disabled={bid - 1 < 0} onClick={() => onDone({ delta: -1 })}>One less: {Math.max(0, bid - 1)}</button>
          <button disabled={bid + 1 > most} onClick={() => onDone({ delta: 1 })}>One more: {Math.min(most, bid + 1)}</button>
        </div>
      )}
      <div className="modal-actions"><button onClick={onClose}>Not now</button></div>
    </Modal>
  );
}

const TOSS_MS = 950;
/** The coin turns in the air, in the middle of the screen; how it falls has been decided before (engine: tossCoin). */
export function CoinButton({ hurt, flying, onFly, onToss }: { /** What is at stake. */ hurt: number; flying: boolean; onFly: () => void; onToss: () => void }) {
  useEffect(() => {
    if (!flying) return;
    const t = setTimeout(onToss, TOSS_MS);
    return () => clearTimeout(t);
  }, [flying]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <button className="after-round" disabled={flying} title={wordsOf(keepsake('coin'))} onClick={() => { play('dice'); if (reducedMotion()) onToss(); else onFly(); }}>
        <Thing id="coin" /><span>Double or nothing: −{2 * hurt} or 0</span>
      </button>
      {flying && createPortal(<span className="toss" aria-hidden="true"><Thing id="coin" /></span>, document.body)}
    </>
  );
}
