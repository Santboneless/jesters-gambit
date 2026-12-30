// The solo page (D-158, D-172): story mode, the Road and free play, each with a picture; the daily deal, the weekly challenge
// and Sealed Fate below them; and the additional modes for free play. Pointing at one of these says what it is (with a finger
// its words are there from the start), and a click leads straight to setting up a game with it.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { bossById } from '@wizard/game-engine';
import type { Card, KeepsakeId, ShowId } from '@wizard/game-engine';
import { bossCard, storySoFar } from './story.ts';
import { RoadPanel } from './roadpanel.tsx';
import { CardFan } from './cardfan.tsx';
import { DailyPanel, WeeklyPanel } from './dailypanel.tsx';
import { Thing } from './art/thing.tsx';
import { inCostume, say } from './art/theme.ts';
import { useKeys } from './keys.ts';
import { SEALED, TWISTS } from './modes.ts';
import { waiting } from './savegame.ts';
import { BATTLE, FREE, bossOf } from './savekinds.ts';
import type { Twist } from './modes.ts';
import { ModeSign } from './modesign.tsx';
import { WithTip } from './ruletips.tsx';
import { WatchButton } from './watch.tsx';
import './solomenu.css';

const FREE_CARDS: Card[] = [
  { id: 'fan-knight', kind: 'number', suit: 'spades', rank: 7 },
  { id: 'fan-wizard', kind: 'wizard' },
  { id: 'fan-queen', kind: 'number', suit: 'hearts', rank: 11 },
];
/** What there is to find on the Road, laid out for the picture. */
const FINDS: readonly KeepsakeId[] = ['beads', 'horn', 'crown', 'spyglass', 'coin'];

/** The head of a big panel: a picture, the name, and the button to see how it goes. */
function Scene({ id, show, of, name, children }: { id: string; show: ShowId; of: string; name: ReactNode; children: ReactNode }) {
  return (
    <>
      <div className="solo-scene" aria-hidden="true">{children}</div>
      <header><h2 id={id}>{name}</h2><WatchButton id={show} of={of} /></header>
    </>
  );
}

export function SoloMenu({ onStory, onFree, onRoad, onDaily, onWeekly, onExtreme, onTwist, onBack }: {
  onStory: () => void; onFree: () => void; onRoad: () => void; onDaily: () => void; onWeekly: () => void; onExtreme: () => void;
  /** Free play with this mode switched on. */
  onTwist: (t: Twist) => void;
  onBack: () => void;
}) {
  const { beaten, total, next: upNext, faces, secret } = storySoFar();
  const next = upNext && inCostume(upNext);
  const [open] = useState(() => ({ free: waiting(FREE)?.state, battle: waiting(BATTLE) }));
  useKeys({ Escape: onBack });
  return (
    <div className="setup setup-wide roomy solo-menu">
      <header className="setup-head">
        <h1>Solo</h1>
        <p className="muted">You against computer players, whenever you like.</p>
      </header>
      <div className="choices solo-big">
        <section className="panel choice" aria-labelledby="solo-story">
          <Scene id="solo-story" show="story" of="a boss battle" name="Story mode"><CardFan cards={faces.map(bossCard)} /></Scene>
          <p>A tale in sixteen stops: a boss at every one of them, and {inCostume(bossById('jester')).name.replace(/^The /, 'the ')} at the end.</p>
          <p className="muted small choice-note">{open.battle ? `Your battle is waiting: ${inCostume(bossOf(open.battle.from)).name}, round ${open.battle.state.game.round}` : secret ? 'All sixteen beaten. But someone else is waiting…' : beaten === 0 ? `First up: ${next!.name} ${next!.title}` : next ? `${beaten} of ${total} beaten. Next: ${next.name} ${next.title}` : `All ${total} beaten!`}</p>
          <button className="primary" onClick={onStory}>{beaten === 0 ? 'Start the story' : 'Continue the story'}</button>
        </section>
        <RoadPanel onPlay={onRoad} head={(name) => <Scene id="solo-road" show="road" of="the Road" name={name}><span className="solo-finds">{FINDS.map((id) => <Thing key={id} id={id} />)}</span></Scene>} />
        <section className="panel choice" aria-labelledby="solo-free">
          <Scene id="solo-free" show="round" of="a round of the game" name="Free play"><CardFan cards={FREE_CARDS} /></Scene>
          <p>A normal game against bots: you choose how many and how strong.</p>
          <p className="muted small choice-note">{open.free ? `Your game is waiting: round ${open.free.round} of ${open.free.config.rounds}` : 'Or with one of the twists below.'}</p>
          <button className="primary" onClick={onFree}>Set up a game</button>
        </section>
      </div>
      <div className="choices solo-more">
        <DailyPanel onPlay={onDaily} />
        <WeeklyPanel onPlay={onWeekly} />
        <section className="panel choice solo-small" aria-labelledby="solo-extreme">
          <header><ModeSign id="extreme" /><h2 id="solo-extreme">Sealed Fate</h2><WatchButton id="extreme" of="Sealed Fate" /></header>
          <p>{SEALED.line}</p>
          <button onClick={onExtreme}>Play Sealed Fate</button>
        </section>
      </div>
      <section className="twists" aria-labelledby="solo-twists">
        <h2 id="solo-twists">Free play with a twist</h2>
        <ul data-tips="">
          {TWISTS.map((t) => (
            <li key={t.id}><WithTip tips={[{ title: t.name, points: [], more: <p>{say(t.line)}</p> }]}>
              <button className="twist" aria-label={t.name} aria-description={say(t.line)} onClick={() => onTwist(t)}><ModeSign id={t.id} /><b>{t.name.split(' ').map((w, i) => <span key={w}>{i > 0 && ' '}<i>{w}</i></span>)}</b><span className="twist-line">{say(t.line)}</span></button>
            </WithTip></li>
          ))}
        </ul>
      </section>
      <div className="row setup-actions"><button onClick={onBack}>Back</button></div>
    </div>
  );
}
