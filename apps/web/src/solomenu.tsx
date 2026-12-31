// Free play (D-158, D-172, D-207): a normal game against bots, Sealed Fate beside it, and the eight twists, each with its sign
// and its words. A click leads straight to setting up a game with it. (Story mode, the Road, the daily deal and the weekly
// challenge stand on the home page: homepanels.tsx.) The page is still called "#solo", as in everybody's bookmarks.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { EXTREME_COLOURS } from '@wizard/game-engine';
import type { Card, ShowId } from '@wizard/game-engine';
import { CardFan } from './cardfan.tsx';
import { SuitIcon, suitVars } from './art/Pixel.tsx';
import { say } from './art/theme.ts';
import { useKeys } from './keys.ts';
import { SEALED, TWISTS } from './modes.ts';
import { PageHead } from './pagehead.tsx';
import { waiting } from './savegame.ts';
import { FREE } from './savekinds.ts';
import { SEALED_GAME } from './savesealed.ts';
import type { Twist } from './modes.ts';
import { ModeSign } from './modesign.tsx';
import { WatchButton } from './watch.tsx';
import './solomenu.css';

const FREE_CARDS: Card[] = [
  { id: 'fan-knight', kind: 'number', suit: 'spades', rank: 7 },
  { id: 'fan-wizard', kind: 'wizard' },
  { id: 'fan-queen', kind: 'number', suit: 'hearts', rank: 11 },
];

/** One of the two games: a picture, the name, and the button to see how it goes; what it is, and what waits there. */
function Game({ id, show, of, name, picture, line, note, children }: { id: string; show: ShowId; of: string; name: string; picture: ReactNode; line: string; note: string; children: ReactNode }) {
  return (
    <section className="panel choice" aria-labelledby={id}>
      <div className="solo-scene" aria-hidden="true">{picture}</div>
      <header><h2 id={id}>{name}</h2><WatchButton id={show} of={of} /></header>
      <p>{line}</p>
      <p className="muted small choice-note">{note}</p>
      {children}
    </section>
  );
}

export function SoloMenu({ onFree, onExtreme, onTwist, onBack }: {
  onFree: () => void; onExtreme: () => void;
  /** Free play with this mode switched on. */
  onTwist: (t: Twist) => void;
  onBack: () => void;
}) {
  const [open] = useState(() => ({ free: waiting(FREE)?.state, sealed: waiting(SEALED_GAME)?.state }));
  useKeys({ Escape: onBack });
  return (
    <div className="setup setup-wide roomy solo-menu">
      <PageHead title="Free play" onBack={onBack}><p className="muted">You against bots, whenever you like.</p></PageHead>
      <div className="choices solo-big">
        <Game id="solo-free" show="round" of="a round of the game" name="The game" picture={<CardFan cards={FREE_CARDS} />}
          line="You choose how many bots there are, how strong they are, and how long it takes."
          note={open.free ? `Your game waits: round ${open.free.round} of ${open.free.config.rounds}` : 'Or take one of the twists below.'}>
          <button className="primary" onClick={onFree}>Set up a game</button>
        </Game>
        <Game id="solo-extreme" show="extreme" of={SEALED.name} name={SEALED.name} line={SEALED.line}
          picture={<span className="solo-seals">{EXTREME_COLOURS.map((c) => <span key={c} className="xseal" style={suitVars(c)}><SuitIcon suit={c} size={34} /></span>)}</span>}
          note={open.sealed ? `Your game waits: round ${open.sealed.round} of ${open.sealed.config.rounds}` : 'Three to five at the table.'}>
          <button onClick={onExtreme}>Play Sealed Fate</button>
        </Game>
      </div>
      <section className="twists" aria-labelledby="solo-twists">
        <h2 id="solo-twists">Or with a twist</h2>
        <ul>
          {TWISTS.map((t) => (
            <li key={t.id}><button className="twist" aria-label={t.name} aria-description={say(t.line)} onClick={() => onTwist(t)}><ModeSign id={t.id} /><b>{t.name}</b><span className="twist-line">{say(t.line)}</span></button></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
