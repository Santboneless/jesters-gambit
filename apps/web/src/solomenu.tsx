// The solo page (D-158): story mode, the Road and free play, each with a picture; the daily deal, the weekly challenge and
// Sealed Fate below them; and the additional modes for free play, each with an example to watch, a lesson and a way to
// start it at once.
import { useContext, useState } from 'react';
import type { ReactNode } from 'react';
import { MODE_LESSONS, bossById } from '@wizard/game-engine';
import type { Card, KeepsakeId, ShowId } from '@wizard/game-engine';
import { bossCard, storySoFar } from './story.ts';
import { RoadPanel } from './roadpanel.tsx';
import { CardFan } from './cardfan.tsx';
import { DailyPanel, WeeklyPanel } from './dailypanel.tsx';
import { THINGS } from './art/keepsakes.ts';
import { Sprite } from './art/Pixel.tsx';
import { inCostume, say } from './art/theme.ts';
import { Modal } from './dialog.tsx';
import { useKeys } from './keys.ts';
import { TWISTS } from './modes.ts';
import type { Twist } from './modes.ts';
import { ModeSign } from './modesign.tsx';
import { Watch, WatchButton } from './watch.tsx';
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

export function SoloMenu({ onStory, onFree, onRoad, onDaily, onWeekly, onExtreme, onTwist, onLesson, onBack }: {
  onStory: () => void; onFree: () => void; onRoad: () => void; onDaily: () => void; onWeekly: () => void; onExtreme: () => void;
  /** Free play with this mode switched on. */
  onTwist: (t: Twist) => void;
  onLesson: (lesson: string) => void;
  onBack: () => void;
}) {
  const { beaten, total, next: upNext, faces, secret } = storySoFar();
  const next = upNext && inCostume(upNext);
  const [open, setOpen] = useState<Twist | null>(null);
  useKeys({ Escape: onBack });
  return (
    <div className="setup setup-wide solo-menu">
      <header className="setup-head">
        <h1>Solo</h1>
        <p className="muted">You against computer players, whenever you like.</p>
      </header>
      <div className="choices solo-big">
        <section className="panel choice" aria-labelledby="solo-story">
          <Scene id="solo-story" show="story" of="a boss battle" name="Story mode"><CardFan cards={faces.map(bossCard)} /></Scene>
          <p>Nine bosses with tricks of their own, and {inCostume(bossById('jester')).name.replace(/^The /, 'the ')} at the end.</p>
          <p className="muted small choice-note">{secret ? 'All nine beaten. But someone else is waiting…' : beaten === 0 ? `First up: ${next!.name} ${next!.title}` : next ? `${beaten} of ${total} beaten. Next: ${next.name} ${next.title}` : `All ${total} beaten!`}</p>
          <button className="primary" onClick={onStory}>{beaten === 0 ? 'Start the story' : 'Continue the story'}</button>
        </section>
        <RoadPanel onPlay={onRoad} head={(name) => <Scene id="solo-road" show="road" of="the Road" name={name}><span className="solo-finds">{FINDS.map((id) => <Sprite key={id} rows={THINGS[id]} />)}</span></Scene>} />
        <section className="panel choice" aria-labelledby="solo-free">
          <Scene id="solo-free" show="round" of="a round of the game" name="Free play"><CardFan cards={FREE_CARDS} /></Scene>
          <p>A normal game against bots: you choose how many and how strong.</p>
          <p className="muted small choice-note">Or with one of the twists below.</p>
          <button className="primary" onClick={onFree}>Set up a game</button>
        </section>
      </div>
      <div className="choices solo-more">
        <DailyPanel onPlay={onDaily} />
        <WeeklyPanel onPlay={onWeekly} />
        <section className="panel choice solo-small" aria-labelledby="solo-extreme">
          <header><ModeSign id="extreme" /><h2 id="solo-extreme">Sealed Fate</h2><WatchButton id="extreme" of="Sealed Fate" /></header>
          <p>A game of its own: seals instead of bids, and the fewest points win.</p>
          <button onClick={onExtreme}>Play Sealed Fate</button>
        </section>
      </div>
      <section className="twists" aria-labelledby="solo-twists">
        <h2 id="solo-twists">Free play with a twist</h2>
        <ul>
          {TWISTS.map((t) => (
            <li key={t.id}><button className="twist" aria-haspopup="dialog" onClick={() => setOpen(t)}><ModeSign id={t.id} /><span>{t.short}</span></button></li>
          ))}
        </ul>
      </section>
      <div className="row setup-actions"><button onClick={onBack}>Back</button></div>
      {open && <TwistCard twist={open} onPlay={() => onTwist(open)} onLesson={onLesson} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** One additional mode: what it does, and three ways to get to know it. */
function TwistCard({ twist, onPlay, onLesson, onClose }: { twist: Twist; onPlay: () => void; onLesson: (lesson: string) => void; onClose: () => void }) {
  const watch = useContext(Watch);
  const lesson = MODE_LESSONS.find((l) => l.mode === twist.id)!;
  return (
    <Modal className="twist-card" labelledBy="twist-name" onClose={onClose}>
      <header><ModeSign id={twist.id} /><h2 id="twist-name">{twist.name}</h2></header>
      <p>{say(twist.line)}</p>
      <div className="twist-ways">
        <button className="primary" data-autofocus onClick={() => { onClose(); watch(twist.id); }}>Watch an example</button>
        <button onClick={() => { onClose(); onLesson(lesson.id); }}>Try it with the Jester</button>
        <button onClick={onPlay}>Set up a game with it</button>
      </div>
      <button className="link" onClick={onClose}>Close</button>
    </Modal>
  );
}
