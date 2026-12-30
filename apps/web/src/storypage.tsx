// The way of story mode (D-193): all stops in their order, one behind the other like steps on a map. Above it stands where you
// are: the piece of the tale that is due, spoken letter by letter, then the next stop. Whoever is in a hurry clicks on a boss.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { bossById } from '@wizard/game-engine';
import type { Boss, Difficulty } from '@wizard/game-engine';
import { CardBack, PixelCard } from './art/PixelCard.tsx';
import { PACKS, chosenLook, inCostume } from './art/theme.ts';
import { useKeys } from './keys.ts';
import { useLongPage } from './longpage.ts';
import { Spoken } from './spoken.tsx';
import { Stars } from './stars.tsx';
import { bossCard, isBeaten, isOpen, isPassed, listed, nextStop, WAY } from './story.ts';
import type { Progress } from './story.ts';
import { soFar, taleNow, toTell, told } from './tales.ts';
import type { Page } from './tales.ts';
import { LessonButton, WatchButton } from './watch.tsx';
import './storypage.css';

/** "the Quarry", inside of a sentence. */
const within = (place: string) => place.replace(/^The /, 'the ');

/** The way goes to the right in one row and back in the next. With so many stops in a row: the place of stop `i`, and where the step to the next one goes. */
function at(i: number, wide: number) {
  const spot = (k: number) => { const row = Math.floor(k / wide); return { row, col: row % 2 ? wide - 1 - (k % wide) : k % wide }; };
  const [here, next] = [spot(i), spot(i + 1)];
  return { area: `${here.row + 1} / ${here.col + 1}`, x: next.col - here.col, y: next.row - here.row };
}
/** Six in a row, or three on a phone held upright: the CSS chooses. */
const steps = (i: number) => Object.fromEntries([3, 6].flatMap((n) => { const s = at(i, n); return [[`--at${n}`, s.area], [`--x${n}`, s.x], [`--y${n}`, s.y]]; })) as CSSProperties;

const Check = () => <svg className="stop-check" viewBox="0 0 9 8" shapeRendering="crispEdges" aria-hidden="true"><path d="M7 0h2v2H8v1H7v1H6v1H5v1H4v1H3V6H2V5H1V4H0V2h2v1h1v1h1V3h1V2h1V1h1z" /></svg>;

/** One piece of the tale after the other. A first press says all of it, the next one goes on. */
function Telling({ pages, last, onDone }: { pages: readonly Page[]; /** What the last button says. */ last: string; onDone: () => void }) {
  const [n, setN] = useState(0);
  const [said, setSaid] = useState(false);
  const [all, setAll] = useState(false);
  const page = pages[n]!;
  const more = n < pages.length - 1;
  const go = () => {
    if (!said && !all) return setAll(true);
    if (!more) return onDone();
    setN(n + 1);
    setSaid(false);
    setAll(false);
  };
  return (
    <section className="panel story-now telling" aria-label="The tale">
      <span className="cardwrap" aria-hidden="true">{page.boss ? <PixelCard card={bossCard(bossById(page.boss))} /> : <CardBack />}</span>
      <div className="story-words">
        <h2>{page.title}</h2>
        <p className="tale"><Spoken key={page.id} text={page.text} all={all} onSaid={() => setSaid(true)} /></p>
      </div>
      <div className="row">
        <FirstButton onClick={go}>{more ? 'Go on' : last}</FirstButton>
        {more && <button className="ghost" onClick={onDone}>Skip</button>}
        {pages.length > 1 && <span className="muted small">{n + 1} of {pages.length}</span>}
      </div>
    </section>
  );
}
/** What Enter presses first; the page stays at its top. */
function FirstButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
  return <button className="primary" ref={ref} onClick={onClick}>{children}</button>;
}

/** Where the way goes on. */
function NextStop({ stop, beaten, nth, of, passed, onGo }: { stop: Boss | null; beaten: number; nth: number; of: number; passed: boolean; onGo: (from: Element | null) => void }) {
  const card = useRef<HTMLSpanElement>(null);
  const place = stop && taleNow().stops[stop.id].place;
  return (
    <section className={`panel story-now ${stop?.secret ? 'secret' : ''}`} aria-label={stop ? 'Next stop' : 'The end of the way'}>
      <span className="cardwrap" aria-hidden="true" ref={card}>{stop ? <PixelCard card={bossCard(stop)} /> : <CardBack />}</span>
      <div className="story-words">
        <h2>{stop ? place : 'The End of the Way'}</h2>
        {stop ? <p>{stop.secret ? 'The last stop: ' : passed ? 'You have passed by here: ' : `Stop ${nth} of ${of}: `}<b>{stop.name}</b> {stop.title}</p>
          : <p>All {beaten} are beaten. Whoever wants more finds more stars on the other difficulties.</p>}
      </div>
      {stop && <div className="row"><FirstButton onClick={() => onGo(card.current)}>{passed ? 'Back to ' : 'On to '}{within(place!)}</FirstButton></div>}
    </section>
  );
}

export function StoryPage({ progress, level, levelName, picker, waits, onMeet, onCall, onBack }: {
  progress: Progress;
  level: Difficulty; levelName: string;
  /** The choice of a difficulty, and the battle that can be continued. */
  picker: ReactNode; waits: ReactNode;
  onMeet: (b: Boss, from: Element | null) => void;
  /** The last one waits to make his entrance. */
  onCall: (() => void) | null;
  onBack: () => void;
}) {
  const [tale, setTale] = useState(toTell);
  const [reading, setReading] = useState(false);
  if (reading) return <SoFar progress={progress} onBack={() => setReading(false)} />;

  const list = listed(progress).map((b) => inCostume(b));
  const all = list.length > WAY.length;
  const here = (b: Boss) => progress[b.id]?.stars[level] ?? 0;
  const next = nextStop(progress);
  const stop = next && inCostume(next);
  const left = list.filter((b) => isPassed(progress, b));
  const words = PACKS[chosenLook()]?.story;
  /** Told, or the player has gone on without it. */
  const done = () => { if (tale) told(tale.what); };
  const on = () => {
    done();
    const more = toTell();
    if (!more && onCall) return onCall();
    setTale(more);
  };
  const meet = (b: Boss, from: Element | null) => { if (!b.secret || !onCall) { done(); onMeet(b, from); } else { done(); onCall(); } };
  return (
    <div className="setup setup-wide bosses story-page">
      <header className="setup-head">
        <h1>Story mode <span className="tag">{list.filter((b) => here(b) > 0).length} of {list.length} beaten on {levelName}</span></h1>
        <p className="muted story-about">
          {words ? (all ? words.after : words.before) : all ? 'The Jester was only the messenger. The one who dealt the first card has taken his seat.'
            : 'The Jester has challenged the whole kingdom, and it is a long way to his table. Points you score hurt your opponent, points you lose hurt you.'}
        </p>
        {waits}
      </header>
      {tale ? <Telling key={tale.what} pages={tale.pages} last={tale.what === 'begin' && stop ? 'Set out' : onCall ? 'Who is there?' : 'Go on'} onDone={on} />
        : <NextStop key={stop?.id ?? 'end'} stop={stop} beaten={list.length} nth={WAY.findIndex((b) => b.id === stop?.id) + 1} of={WAY.length} passed={!!stop && isPassed(progress, stop)} onGo={(from) => meet(next!, from)} />}
      <div className="row story-more">
        {tale?.what !== 'begin' && <button onClick={() => { done(); setTale(null); setReading(true); }}>The tale so far</button>}
        <WatchButton id="story">Watch a battle</WatchButton><LessonButton id="battle" of="your first boss">Play the lesson</LessonButton>
      </div>
      {picker}
      <ol className="boss-grid story-way">
        {list.map((b, i) => {
          const open = isOpen(progress, b);
          const [beaten, passed] = [isBeaten(progress, b), isPassed(progress, b)];
          const place = taleNow().stops[b.id].place;
          return (
            <li key={b.id} style={steps(i)} className={`${i + 1 < list.length ? 'goes-on' : ''} ${beaten || passed ? 'behind' : ''}`}>
              <button className={`boss-tile ${b.id === next?.id ? 'next' : ''} ${b.secret ? 'secret' : ''} ${beaten ? 'beaten' : ''}`} disabled={!open} onClick={(e) => meet(bossById(b.id), e.currentTarget.querySelector('.cardwrap'))}
                aria-label={open ? `${b.name} ${b.title}, ${here(b)} of 3 stars, ${place}${beaten ? ', beaten' : passed ? ', passed by' : ''}` : `Boss ${i + 1}, locked`}>
                {beaten && <Check />}
                {passed && <span className="stop-passed">Passed by</span>}
                <span className="cardwrap" aria-hidden="true">{open ? <PixelCard card={bossCard(b)} /> : <CardBack />}</span>
                <span className="boss-tile-name">{open ? b.name : `Boss ${i + 1}`}</span>
                {open ? <><span className="stop-place">{place}</span><Stars n={here(b)} label={false} /></> : <span className="muted small">Locked</span>}
              </button>
            </li>
          );
        })}
      </ol>
      {stop && <p className="muted small">Beat a boss at any difficulty to open the next one.{left.length > 0
        ? ` You have passed by ${left.length === 1 ? left[0]!.name : `${left.length} of them`}. There is one more stop, but only for those who have beaten all ${WAY.length}.`
        : !all && ` They say something happens when all ${WAY.length} are beaten.`}</p>}
      <div className="row setup-actions"><button onClick={onBack}>Back</button></div>
    </div>
  );
}

/** Everything that has been told, to read it again. */
function SoFar({ progress, onBack }: { progress: Progress; onBack: () => void }) {
  useLongPage(onBack);
  useKeys({ Escape: onBack });
  return (
    <div className="setup setup-wide tale-book">
      <header className="setup-head"><h1>The tale so far</h1></header>
      {soFar(progress, listed(progress)).map((part) => (
        <section key={part.id} aria-labelledby={`tale-${part.id}`}>
          <h2 id={`tale-${part.id}`}>{part.title}{part.boss && <span className="muted"> {inCostume(bossById(part.boss)).name}</span>}</h2>
          {part.texts.map((t) => <p key={t}>{t}</p>)}
        </section>
      ))}
      <div className="row setup-actions"><button className="primary" onClick={onBack}>Back</button></div>
    </div>
  );
}
