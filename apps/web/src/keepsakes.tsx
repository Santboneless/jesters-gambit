// The keepsakes of the Road (D-157) on the screen: their pictures, what you carry (left of your hand), what you can use
// (right of it), and the coin.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { YOU_ID, deckSuits, howMany, isCrown, keepsake, keepsakeText, often, sortHand } from '@wizard/game-engine';
import type { Card, GameState, Keepsake, KeepsakeId, Kit, PowerChoice } from '@wizard/game-engine';
import { PixelCard, cardName } from './art/PixelCard.tsx';
import { SUIT_NAME, SuitIcon, suitVars } from './art/Pixel.tsx';
import { InRoom, Thing } from './art/thing.tsx';
import { reducedMotion } from './art/motion.ts';
import { say } from './art/theme.ts';
import { Modal } from './dialog.tsx';
import { play } from './fx/audio.ts';
import { KeyCap } from './keycaps.tsx';
import { useShortcuts } from './keymap.ts';
import { Tip, WithTip } from './ruletips.tsx';
import type { RuleTip } from './ruletips.tsx';

export const KINDS: Record<Keepsake['kind'], string> = { blade: 'Hits harder', shield: 'Protects you', heart: 'Life', eye: 'Cards' };
/** For what you use yourself. */
export const usesOf = (k: Keepsake, many = 1): string | null => (k.use ? (k.per ? `${often(many)} a ${k.per}` : 'You decide') : null);
/** The words of a keepsake, in the player's look (the Sorcerer is an Inventor in the Clockwork Court). */
export const wordsOf = (k: Keepsake, many = 1): string => say(keepsakeText(k, many));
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
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Under the mouse or behind a tap: the thing in its room, and what it does. `now`: how it stands at the moment. */
export const tipOf = (k: Keepsake, many = 1, now?: string): RuleTip => ({
  title: `${say(k.name)}${many > 1 ? ` ×${many}` : ''}${k.treasure ? ' (a treasure)' : ''}`,
  points: [],
  more: <div className={`thing-tip ${k.kind}`}><InRoom what={k} /><p><Says what={k} tale />{usesOf(k, many) && <span className="uses">{usesOf(k, many)}</span>}{now && <span className="uses">{capital(now)}</span>}</p></div>,
});

/** What stands at its lower corner: how long the string is, how many candles are left, and who sleeps. `off`: it does nothing now. `says`: the same in words. */
export type Marks = Partial<Record<KeepsakeId, { mark: string; says: string; off?: boolean }>>;
export function marksOf(kit: Kit, { beads, burnt, ashes = 0 }: { beads: number; burnt: number; /** Feathers burnt in this fight. */ ashes?: number }, asleep: KeepsakeId | null = null, /** This round counts for the thunder. */ thunder = false): Marks {
  const candles = howMany(kit, 'candle') - burnt;
  return {
    ...(beads ? { beads: { mark: String(beads), says: `${beads} on the string` }, drum: { mark: String(beads), says: `${beads} ${beads === 1 ? 'bid' : 'bids'} in a row` } } : {}),
    ...(ashes ? { feather: { mark: 'ash', says: 'burnt in this fight', off: true } } : {}),
    ...(thunder ? { jar: { mark: 'now!', says: 'thunder in this round' } } : {}),
    ...(burnt ? { candle: candles ? { mark: `${candles} left`, says: `${candles} left` } : { mark: 'out', says: 'burnt down', off: true } } : {}),
    ...(asleep ? { [asleep]: { mark: 'zzz', says: 'does nothing in this round', off: true } } : {}),
  };
}
/** How many of it you have, at its upper corner. */
export const Many = ({ n }: { n: number }) => (n > 1 ? <b className="keep-many">×{n}</b> : null);

/** Everything you carry, each with its words behind a tap or under the mouse. `leave`: what stands elsewhere. */
export function Carried({ kit, marks, leave = [], onPin }: { kit: Kit; marks: Marks; leave?: readonly KeepsakeId[]; onPin?: (open: boolean) => void }) {
  const all = [...new Set(kit)].filter((k) => !leave.includes(k)).map((id) => ({ ...keepsake(id, howMany(kit, id)), many: howMany(kit, id) }));
  if (!all.length) return null;
  return (
    <ul className="keeps" aria-label="What you carry" data-tips="">
      {all.map((k) => (
        <li key={k.id} data-keep={k.id}>
          <Tip className={`keep ${k.kind} ${k.treasure ? 'treasure' : ''} ${marks[k.id]?.off ? 'spent' : ''}`} label={`${say(k.name)}${k.many > 1 ? ` ×${k.many}` : ''}${marks[k.id] ? `, ${marks[k.id]!.says}` : ''}`} tips={[tipOf(k, k.many, marks[k.id]?.says)]} {...(onPin ? { onPin } : {})}>
            <Thing id={k.id} />
            <Many n={k.many} />
            {marks[k.id] && <b className="keep-mark">{marks[k.id]!.mark}</b>}
          </Tip>
        </li>
      ))}
    </ul>
  );
}

/** What you use yourself while cards are played. (The coin and the hourglass belong to the results of a round.) */
export const isPower = (id: KeepsakeId): boolean => { const { use } = keepsake(id); return !!use && use !== 'afterRound'; };

/** The buttons beside your hand. Pressed, some ask what for, in a dialog of their own. */
export function Powers({ kit, game, names, canUse, left, onUse, onOpen }: {
  kit: Kit; game: GameState; names: ReadonlyMap<string, string>;
  canUse: (id: KeepsakeId) => boolean; /** How often it can still be used now. */ left: (id: KeepsakeId) => number;
  onUse: (id: KeepsakeId, choice: PowerChoice) => void; onOpen: (open: boolean) => void;
}) {
  const [asks, setAsks] = useState<KeepsakeId | null>(null);
  const { aria } = useShortcuts();
  const powers = [...new Set(kit)].filter(isPower).map((id) => keepsake(id, howMany(kit, id)));
  useEffect(() => { onOpen(!!asks); }, [asks]); // eslint-disable-line react-hooks/exhaustive-deps
  // The table has moved on under the open dialog (another window played): there is nothing to ask any more.
  if (asks && !canUse(asks)) setAsks(null);
  if (!powers.length) return null;
  const use = (id: KeepsakeId, choice: PowerChoice) => { setAsks(null); onUse(id, choice); };
  return (
    <div className="powers" role="group" aria-label="What you can use" data-tips="">
      {powers.map((k, i) => (
        <WithTip key={k.id} tips={[tipOf(k, howMany(kit, k.id))]}><button data-id={k.id} className={`power ${k.kind} ${k.treasure ? 'treasure' : ''} ${left(k.id) ? '' : 'spent'}`} disabled={!canUse(k.id)} aria-description={wordsOf(k, howMany(kit, k.id))} {...(i === 0 ? aria('power') : {})}
          aria-label={`${say(k.name)}${left(k.id) ? '' : ', used'}`} onClick={() => { play('select'); if (k.needs) setAsks(k.id); else use(k.id, {}); }}>
          <span className="tile"><Thing id={k.id} /><Many n={left(k.id)} /></span>
          <span className="power-name">{say(k.name)}</span>
          {i === 0 && <KeyCap of="power" />}
        </button></WithTip>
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
      {what.needs === 'card' && <p className="ask-which"><b>Which card goes?</b></p>}
      {what.needs === 'card' && (
        <div className="ask-cards" role="group" aria-label="Which card goes?">
          {hand.map((c) => (
            <button key={c.id} className="cardbtn" disabled={isCrown(c)} aria-label={cardName(c)} onClick={() => onDone({ cardId: c.id })}><PixelCard card={c} /></button>
          ))}
        </div>
      )}
      {what.needs === 'suit' && (
        <>
          <div className="row center ask-suits">
            {deckSuits(game.config.deck).filter((x) => x !== game.trump.suit).map((x) => (
              <button key={x} data-suit={x} style={suitVars(x)} onClick={() => onDone({ suit: x })}><SuitIcon suit={x} size={24} /> {SUIT_NAME[x]}</button>
            ))}
          </div>
          <div className="ask-cards" role="group" aria-label="Your cards">{hand.map((c) => <span key={c.id} className="cardbtn"><PixelCard card={c} /></span>)}</div>
        </>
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
