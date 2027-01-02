// The way of story mode (D-196, D-205): first the next stop, large, with its place and who sits there; below it all stops in their
// order, one behind the other like steps on a map: small windows on the places, shut where nobody has been. The tale itself is
// told in the book (book.tsx), which opens over this page.
import { useEffect, useRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { bossById } from '@wizard/game-engine';
import type { Boss, Difficulty } from '@wizard/game-engine';
import { chosenLook, inCostume, say } from './art/theme.ts';
import { SmallPicture } from './book.tsx';
import { shutterURL } from './bookart.ts';
import { MeetPlace } from './meetplace.tsx';
import { PageHead } from './pagehead.tsx';
import { Stars } from './stars.tsx';
import { bossCard, isBeaten, isOpen, isPassed, listed, nextStop, WAY } from './story.ts';
import type { Progress } from './story.ts';
import { taleNow, wasTold } from './tales.ts';
import { LessonButton, WatchButton } from './watch.tsx';
import './storypage.css';
import { useMusic } from './fx/audio.ts';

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

/** What Enter presses first; the page stays at its top. */
function FirstButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
  return <button className="primary" ref={ref} onClick={onClick}>{children}</button>;
}
/** So much of a picture is seen in a window on the way, in its own pixels (the CSS shows less on phones). */
const WINDOW = { w: 116, h: 88 } as const;

/** Where the way goes on. */
function NextStop({ stop, beaten, nth, of, passed, onGo }: { stop: Boss | null; beaten: number; nth: number; of: number; passed: boolean; onGo: () => void }) {
  if (!stop) {
    return (
      <section className="panel story-now" aria-label="The end of the way">
        <span className="now-pic" aria-hidden="true"><SmallPicture look={chosenLook()} id="end2" w={136} h={96} /></span>
        <div className="story-words"><h2>The End of the Way</h2><p>All {beaten} are beaten. Whoever wants more finds more stars on the other difficulties.</p></div>
      </section>
    );
  }
  const { place, arrive } = taleNow().stops[stop.id];
  return (
    <section className={`panel story-now ${stop.secret ? 'secret' : ''}`} aria-label="Next stop">
      <span className="now-pic" aria-hidden="true"><MeetPlace key={stop.id} id={stop.id} card={bossCard(stop)} cue={-1} delay={0} /></span>
      <div className="story-words">
        <p className="now-nth">{stop.secret ? 'The last stop' : passed ? 'You have passed by here' : `Stop ${nth} of ${of}`}</p>
        <h2>{place}</h2>
        <p><b>{stop.name}</b> <span className="muted">{stop.title}</span></p>
        <p className="now-find">{wasTold(stop.id) ? arrive : say(stop.strategy)}</p>
        <FirstButton onClick={onGo}>{passed ? 'Back to ' : 'On to '}{within(place)}</FirstButton>
      </div>
    </section>
  );
}

export function StoryPage({ progress, level, levelName, picker, waits, onMeet, onRead, onShelf, onBack }: {
  progress: Progress;
  level: Difficulty; levelName: string;
  /** The choice of a difficulty, and the battle that can be continued. */
  picker: ReactNode; waits: ReactNode;
  onMeet: (b: Boss, from: Element | null) => void;
  /** The book, to read again what has been told, and the shelf with the other one. */
  onRead: () => void; onShelf: () => void;
  onBack: () => void;
}) {
  useMusic('story');
  const list = listed(progress).map((b) => inCostume(b));
  const all = list.length > WAY.length;
  const here = (b: Boss) => progress[b.id]?.stars[level] ?? 0;
  const next = nextStop(progress);
  const stop = next && inCostume(next);
  const left = list.filter((b) => isPassed(progress, b));
  const look = chosenLook();
  return (
    <div className="setup setup-wide bosses story-page">
      <PageHead title="Story mode" onBack={onBack}><span className="tag">{list.filter((b) => here(b) > 0).length} of {list.length} beaten on {levelName}</span></PageHead>
      {waits}
      <NextStop key={stop?.id ?? 'end'} stop={stop} beaten={list.length} nth={WAY.findIndex((b) => b.id === stop?.id) + 1} of={WAY.length} passed={!!stop && isPassed(progress, stop)} onGo={() => onMeet(next!, null)} />
      <div className="row story-more">
        <button onClick={onRead}>The tale so far</button><button onClick={onShelf}>The books</button>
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
              <button className={`boss-tile ${b.id === next?.id ? 'next' : ''} ${b.secret ? 'secret' : ''} ${beaten ? 'beaten' : ''}`} disabled={!open} onClick={(e) => onMeet(bossById(b.id), e.currentTarget.querySelector('.place-pic'))}
                aria-label={open ? `${b.name} ${b.title}, ${here(b)} of 3 stars, ${place}${beaten ? ', beaten' : passed ? ', passed by' : ''}` : `Boss ${i + 1}, locked`}>
                <span className="stop-pic" aria-hidden="true">
                  {open ? <SmallPicture look={look} id={b.id} {...WINDOW} /> : <span className="place-pic shut" style={{ '--w': WINDOW.w, '--h': WINDOW.h } as CSSProperties}><img src={shutterURL(look, WINDOW.w / 2, WINDOW.h / 2)} alt="" draggable={false} /></span>}
                  {beaten && <Check />}
                </span>
                {open && <><span className="boss-tile-name">{b.name}</span>{passed ? <span className="stop-passed">Passed by</span> : <Stars n={here(b)} label={false} />}<span className="stop-place">{place}</span></>}
              </button>
            </li>
          );
        })}
      </ol>
      {stop && <p className="muted small">Beat a boss at any difficulty to open the next one.{left.length > 0
        ? ` You have passed by ${left.length === 1 ? left[0]!.name : `${left.length} of them`}. There is one more stop, but only for those who have beaten all ${WAY.length}.`
        : !all && ` They say something happens when all ${WAY.length} are beaten.`}</p>}
    </div>
  );
}
