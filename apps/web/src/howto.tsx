// "How to play" (D-171): nothing to study. The game in three pictures, and then two ways into everything there is: WATCH it
// (the examples that play by themselves, showcase.tsx) or PLAY it (the lessons with the Jester, tutorial.tsx). First the
// game itself, then the additional modes, then the bosses; at the end a card with what one looks up in the middle of a game.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { BATTLE_LESSON, LESSONS, TRICK_LESSONS, YOURS } from '@wizard/game-engine';
import type { Card, Lesson, ModeId, ShowId, Suit } from '@wizard/game-engine';
import { MiniCard, PixelCard, SPECIAL_LETTERS } from './art/PixelCard.tsx';
import { Sprite } from './art/Pixel.tsx';
import type { SignId } from './art/modesigns.ts';
import { chosenLook, say, specialName, useClassicLook } from './art/theme.ts';
import { play } from './fx/audio.ts';
import { useKeys } from './keys.ts';
import { Later, PARTS } from './later.tsx';
import { lessonsDone } from './lessons.ts';
import { ModeSign } from './modesign.tsx';
import { SEALED, TWISTS } from './modes.ts';
import { TutorialGame } from './tutorial.tsx';
import { LessonButton, Learn, WatchButton } from './watch.tsx';
import './howto.css';

/** Where the page opens: at its top, at the modes, at one of them, at the bosses, or at the card for a look in between. */
export type HowPlace = 'start' | 'modes' | 'bosses' | 'glance' | ModeId;
/** Opens it; with a lesson: straight at the table, and closing the lesson closes everything. */
export type OpenRules = (page?: HowPlace, lesson?: string) => void;

const n = (suit: Suit, rank: number): Card => ({ id: `how-${suit}${rank}`, kind: 'number', suit, rank });
const SORCERER: Card = { id: 'how-Z', kind: 'wizard' };

const PLACES = [['start', 'The game'], ['modes', 'The modes'], ['bosses', 'Bosses'], ['glance', 'At a glance']] as const;

/** `lesson`: starts with this lesson, and closing it closes everything. */
export function HowTo({ onClose, page = 'start', lesson: first, ask, onPlay }: { onClose: () => void; page?: HowPlace; lesson?: string; /** An example that was opened from here leads to this lesson. */ ask?: { lesson: string; n: number }; /** Where nothing else is waiting: a first game after the tutorial. */ onPlay?: () => void }) {
  /** The lesson at the table; null: the page. */
  const [lesson, setLesson] = useState<string | null>(first ?? null);
  /** The button that was pressed for it: there the page is again afterwards. */
  const from = useRef<string | null>(null);
  const top = useRef<HTMLDivElement>(null);
  // A lesson is a table with a menu of its own. Whatever is open: the screen below (a lobby, a game) gets no keys.
  useKeys({ Escape: () => (lesson !== null ? false : onClose()) }, { cover: true });
  const jump = (to: string) => document.getElementById(`how-${to}`)?.scrollIntoView({ block: 'start' });
  useLayoutEffect(() => {
    if (lesson !== null) return;
    const pressed = from.current ? top.current?.querySelector<HTMLElement>(`[data-lesson="${from.current}"]`) : null;
    if (pressed) {
      pressed.scrollIntoView({ block: 'center' });
      return pressed.focus({ preventScroll: true });
    }
    top.current?.focus({ preventScroll: true });
    if (page === 'start') { window.scrollTo({ top: 0 }); return; } // (never `return scrollTo()`: new browsers give back a promise, and React would call it)
    jump(page);
    // Coming from a table, which doesn't scroll, Safari stood at the top again a moment later.
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => jump(page)); });
    return () => cancelAnimationFrame(frame);
  }, [lesson]); // eslint-disable-line react-hooks/exhaustive-deps
  const start = (id: string) => {
    play('page');
    from.current = id;
    setLesson(id);
  };
  useEffect(() => { if (ask) start(ask.lesson); }, [ask?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  if (lesson !== null) {
    const close = first ? onClose : () => setLesson(null);
    // The Road is learned in its own example, with your own hands.
    if (lesson === YOURS) return <Later part={PARTS.show} onBack={close}>{({ ShowPlayer }) => <ShowPlayer id={YOURS} mine onClose={close} />}</Later>;
    return <InOldClothes><TutorialGame id={lesson} onLesson={setLesson} onClose={close} {...(onPlay ? { onPlay } : {})} /></InOldClothes>;
  }
  return (
    <Learn.Provider value={start}>
      <div className="rules setup roomy how" ref={top} tabIndex={-1} aria-labelledby="how-title">
        <header className="how-head" id="how-start">
          <h1 id="how-title">How to play</h1>
          <nav aria-label="On this page">{PLACES.map(([id, name]) => <button key={id} onClick={() => jump(id)}>{name}</button>)}</nav>
        </header>
        <Game />
        <section id="how-modes" aria-labelledby="how-modes-title">
          <h2 id="how-modes-title">The modes</h2>
          <p className="how-lead">Seven twists for a normal game, alone or with friends, and one game of its own.</p>
          <ul className="how-tiles">
            {[...TWISTS, SEALED].map((m) => <Tile key={m.id} id={m.id} name={m.name} line={m.line} />)}
          </ul>
        </section>
        <section id="how-bosses" aria-labelledby="how-bosses-title">
          <h2 id="how-bosses-title">Bosses</h2>
          <ul className="how-tiles two">
            <Tile id="story" lesson={BATTLE_LESSON.id} name="Story mode" line="Nine bosses, one after the other. Your points hurt the boss, and the points you lose hurt you." />
            <Tile id="road" name="The Road" line="One life for all the bosses. Before every fight you choose a keepsake, a small rule that only you have." />
          </ul>
        </section>
        <Glance />
        <div className="row setup-actions"><button className="primary" onClick={onClose}>Back</button></div>
      </div>
    </Learn.Provider>
  );
}

/** The lessons are written for the cards of the Old Kingdom, whatever theme somebody wears. The page speaks of their own. */
function InOldClothes({ children }: { children: ReactNode }) {
  useClassicLook();
  return children;
}
const Tick = () => <span className="how-done"><span aria-hidden="true">✓</span><span className="sr-only">done</span></span>;

/** The game in three pictures, the two doors, and the lessons one by one. */
function Game() {
  const [done] = useState(lessonsDone);
  const next = LESSONS.findIndex((l) => !done.has(l.id));
  const some = LESSONS.some((l) => done.has(l.id));
  const go = LESSONS[Math.max(0, next)]!;
  const steps: [picture: ReactNode, words: ReactNode][] = [
    [<><MiniHand /><span className="how-bid">1</span></>, <><b>Say</b> how many tricks you will win.</>],
    [<><Small card={n('hearts', 13)} /><Small card={SORCERER} won /><Small card={n('hearts', 7)} /></>, <><b>Play.</b> The best card takes the trick.</>],
    [<><span className="how-points pos">+30</span><span className="how-points neg">−10</span></>, <><b>Exactly right?</b> Then you score. One off, and you lose points.</>],
  ];
  return (
    <section className="how-game" aria-label="The game">
      <ol className="how-steps">{steps.map(([picture, words], i) => <li key={i}><div className="how-picture" aria-hidden="true">{picture}</div><p>{words}</p></li>)}</ol>
      <div className="how-doors">
        <WatchButton id="round" of="a round of the game" className="how-door">Watch a round</WatchButton>
        <PlayDoor lesson={go}>{!some ? 'Play the first lesson' : next < 0 ? 'Play them again' : `Go on with lesson ${next + 1}`}</PlayDoor>
      </div>
      {chosenLook() !== 'medieval' && (
        <p className="look-note">
          In the lessons everybody wears the clothes of The Old Kingdom: your <b>{specialName('wizard', chosenLook())}</b> is the Sorcerer ({SPECIAL_LETTERS.wizard}) there,
          your <b>{specialName('jester', chosenLook())}</b> the Jester ({SPECIAL_LETTERS.jester}).
        </p>
      )}
      <Lessons title="Seven short lessons with the Jester" list={LESSONS} done={done} next={next} numbered />
      <Lessons title="And three for playing well" list={TRICK_LESSONS} done={done} />
    </section>
  );
}
const MiniHand = () => <span className="how-hand">{[n('clubs', 2), SORCERER, n('spades', 9)].map((c) => <MiniCard key={c.id} card={c} />)}</span>;
const Small = ({ card, won }: { card: Card; won?: boolean }) => <span className={`cardwrap ${won ? 'won' : ''}`}><PixelCard card={card} /></span>;
/** The way in for whoever is new: the next lesson, whichever that is. */
const PlayDoor = ({ lesson, children }: { lesson: Lesson; children: string }) => <LessonButton id={lesson.id} of={lesson.title} className="how-door go">{children}</LessonButton>;

function Lessons({ title, list, done, next = -1, numbered = false }: { title: string; list: readonly Lesson[]; done: ReadonlySet<string>; next?: number; numbered?: boolean }) {
  return (
    <>
      <h3>{title}</h3>
      <ul className={`how-lessons ${numbered ? 'seven' : ''}`}>
        {list.map((l, i) => (
          <li key={l.id}><LessonButton id={l.id} of={l.title} className={i === next ? 'next' : ''} plain>
            {numbered && <span className="how-n" aria-hidden="true">{i + 1}</span>}<span>{say(l.title)}</span>{done.has(l.id) && <Tick />}
          </LessonButton></li>
        ))}
      </ul>
    </>
  );
}

/** A way to play: its sign, its name, what it is, and the two doors. */
function Tile({ id, lesson = id, name, line }: { id: Exclude<ShowId, 'round'> & SignId; lesson?: string; name: string; line: string }) {
  const [done] = useState(lessonsDone);
  return (
    <li className="how-tile" id={`how-${id}`}>
      <ModeSign id={id} />
      <h3>{name}{done.has(lesson) && <Tick />}</h3>
      <p>{say(line)}</p>
      <div className="how-ways"><WatchButton id={id} of={name} /><LessonButton id={lesson} of={name}>Play</LessonButton></div>
    </li>
  );
}

/** What one looks up in the middle of a game, on one card. */
function Glance() {
  return (
    <section id="how-glance" className="how-glance" aria-labelledby="how-glance-title">
      <h2 id="how-glance-title">At a glance</h2>
      <div className="glance">
        <div>
          <h3>What you may play</h3>
          <ul>
            <li>The colour that was led</li>
            <li>Trump, at any time</li>
            <li>{say('A Sorcerer or a Jester, always')}</li>
            <li>None of these? Anything</li>
          </ul>
        </div>
        <div>
          <h3>Who wins the trick</h3>
          <ol>
            <li>{say('The first Sorcerer')}</li>
            <li>The highest trump</li>
            <li>The highest card of the colour that was led</li>
          </ol>
          <p className="muted">{say('A Jester never does, unless there is nothing else.')}</p>
        </div>
        <div>
          <h3>Points</h3>
          <table>
            <thead><tr><th scope="col">Bid</th><th scope="col">Won</th><th scope="col">Points</th></tr></thead>
            <tbody>
              {([[0, 0, 20], [2, 2, 40], [3, 1, -20]] as const).map(([bid, won, points]) => <tr key={bid}><td>{bid}</td><td>{won}</td><td className={points > 0 ? 'pos' : 'neg'}>{points > 0 ? `+${points}` : `−${-points}`}</td></tr>)}
            </tbody>
          </table>
          <p>Right: 20, and 10 for each trick. Wrong: −10 for each trick you are off.</p>
        </div>
      </div>
    </section>
  );
}
