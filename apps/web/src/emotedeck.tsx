// The emote deck (C01): which eight emotes are on your buttons. You choose one of your eight places, look at any emote
// (it acts and sounds as at the table) and put it there. It is saved on this device and only concerns your buttons:
// what others send you always shows.
import { useEffect, useRef, useState } from 'react';
import { EMOTES } from '@wizard/shared-types';
import type { Emote } from '@wizard/shared-types';
import { EMOTE_INFO, EmoteFace, EmoteStill, LiveEmote } from './art/emotes.tsx';
import { STANDARD_DECK, putInDeck, setChatPrefs, useChatPrefs } from './chatprefs.ts';
import { useSoundSettings } from './fx/audio.ts';
import { useKeys } from './keys.ts';

export function DeckIcon() {
  return (
    <svg viewBox="0 0 12 12" width="24" height="24" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M1 2h6v1H2v6H1zM3 4h8v8H3zM5 6v1h1V6zM8 6v1h1V6zM5 8v1h1v1h2V9h1V8H8v1H6V8z" fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

/** The arrow keys walk through the grid of buttons you are in; Tab still visits every one. */
function walk(step: (columns: number) => number): void | false {
  const here = document.activeElement;
  const buttons = [...(here?.closest('.deck-grid')?.querySelectorAll('button') ?? [])];
  if (!buttons.length) return false;
  const columns = buttons.filter((b) => b.offsetTop === buttons[0]!.offsetTop).length;
  buttons[buttons.indexOf(here as HTMLButtonElement) + step(columns)]?.focus();
}

export function EmoteDeck() {
  const { deck, emoteSounds } = useChatPrefs();
  const { muted, volume } = useSoundSettings();
  const [place, setPlace] = useState(0);
  /** The emote on show, and how often one was played: 0 is a picture, so opening the deck makes no noise. */
  const [show, setShow] = useState<{ emote: Emote; plays: number }>({ emote: deck[0]!, plays: 0 });
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => root.current?.focus({ preventScroll: true }), []);
  useKeys({ ArrowLeft: () => walk(() => -1), ArrowRight: () => walk(() => 1), ArrowUp: () => walk((columns) => -columns), ArrowDown: () => walk((columns) => columns) });
  const { emote, plays } = show;
  const look = (e: Emote) => setShow((s) => ({ emote: e, plays: s.plays + 1 }));
  const there = deck[place]!;
  const standard = deck.every((e, i) => e === STANDARD_DECK[i]);
  const put = emote === there ? `In place ${place + 1}` : deck.includes(emote) ? `Swap with “${EMOTE_INFO[there]}”` : `Put in place of “${EMOTE_INFO[there]}”`;

  return (
    <div className="deck-box">
      <div className="emote-deck" ref={root} tabIndex={-1} role="group" aria-label="Emote deck">
        <div className="deck-stage">
          <button type="button" className="stage" title="Play it again" aria-label={`Play ${EMOTE_INFO[emote]}`} onClick={() => look(emote)}>
            {plays ? <LiveEmote key={plays} emote={emote} label="" stay /> : <EmoteStill emote={emote} />}
          </button>
          <b role="status">{EMOTE_INFO[emote]}</b>
          {/* Not `disabled` when it is there already: the keyboard would lose its place. */}
          <button type="button" className="put primary" aria-disabled={emote === there} onClick={() => emote !== there && putInDeck(place, emote)}>{put}</button>
        </div>
        <div>
          <h3>1. Choose a place</h3>
          <div className="deck-grid" role="group" aria-label="Your eight">
            {deck.map((e, i) => (
              <button key={i} type="button" title={EMOTE_INFO[e]} aria-label={`Place ${i + 1}: ${EMOTE_INFO[e]}`} aria-pressed={i === place} onClick={() => {
                setPlace(i);
                // An emote you are about to put in stays on show: you are only looking for its place.
                if (deck.includes(emote)) look(e);
              }}><EmoteFace emote={e} /></button>
            ))}
          </div>
        </div>
        <div className="deck-all">
          <h3>2. Choose an emote for it</h3>
          <div className="deck-grid" role="group" aria-label="All emotes">
            {EMOTES.map((e) => (
              <button key={e} type="button" className={deck.includes(e) ? 'in' : ''} title={EMOTE_INFO[e]} aria-pressed={e === emote}
                aria-label={`Look at ${EMOTE_INFO[e]}${deck.includes(e) ? ', in your deck' : ''}`} onClick={() => look(e)}><EmoteFace emote={e} /></button>
            ))}
          </div>
        </div>
        <div className="deck-foot">
          <span className="muted small">{muted || volume === 0 || !emoteSounds ? 'The sound is off.' : 'Green corner: in your deck.'}</span>
          <button type="button" aria-disabled={standard} onClick={() => {
            if (standard) return;
            setChatPrefs({ deck: STANDARD_DECK });
            setShow({ emote: STANDARD_DECK[place]!, plays: 0 });
          }}>Standard deck</button>
        </div>
      </div>
    </div>
  );
}
