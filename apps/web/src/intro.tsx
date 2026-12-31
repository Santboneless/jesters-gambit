// The title page (D-093): the first thing you see when you come to the game. Behind it the home page is there already and
// connects, so a sleeping server wakes up meanwhile. Somebody who has never played meets the Jester before the home page:
// he offers the tutorial, or a short first game at once (D-143). It lies over the page like the entrances of the bosses.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import type { Card } from '@wizard/game-engine';
import { LivingCard } from './art/LivingCard.tsx';
import { reducedMotion } from './art/motion.ts';
import { useLook } from './art/theme.ts';
import { firstServer, loadSession } from './connection.ts';
import { PARTS, fetchEarly } from './later.tsx';
import { lessonsDone } from './lessons.ts';
import { drawNight, paintNight } from './skyline.ts';
import { play } from './fx/audio.ts';
import { stopCardFx } from './fx/cardfx.ts';
import { choose, nearest, onArrows, useKeys } from './keys.ts';
import { storage } from './platform.ts';
import { Spoken } from './spoken.tsx';
import './intro.css';

const ENTERED = 'jg-entered';
const MET = 'jg-met-jester';
/** Things only somebody who has played before has in their browser. */
const TRACES = ['jg-story', 'jg-story-old', 'jg-story-tale', 'jg-boss-met', 'jg-bosses', 'jg-look', 'wizard.name'];
/** This visit only: gone when the tab or the program is closed. */
const visit = {
  get: (key: string) => { try { return sessionStorage.getItem(key); } catch { return null; } },
  set: (key: string) => { try { sessionStorage.setItem(key, '1'); } catch { /* private window */ } },
};

/** The title page comes once per visit, and not to somebody on the way to a room, a running game or a certain page. */
export const introWanted = (): boolean =>
  !visit.get(ENTERED) && !location.hash && !new URLSearchParams(location.search).has('room') && !(loadSession() && firstServer());
/** Looked at once, when the page loads: whoever types a name to join a room is still new to the game. */
const unknown = lessonsDone().size === 0 && !TRACES.some((k) => storage.get(k));
/** Never met the Jester, never finished a lesson, never played. */
const isNewcomer = (): boolean => unknown && !storage.get(MET);
const metJester = (): void => storage.set(MET, '1');

const CARDS: Card[] = [
  { id: 'intro-king', kind: 'number', suit: 'spades', rank: 12 },
  { id: 'intro-wizard', kind: 'wizard' },
  { id: 'intro-jester', kind: 'jester' },
  { id: 'intro-dragon', kind: 'number', suit: 'hearts', rank: 13 },
  { id: 'intro-witch', kind: 'number', suit: 'clubs', rank: 6 },
];
const JESTER = CARDS[2]!;
/** Which of the five comes to life next: the Jester first, it is his game. */
const TURNS = [2, 3, 1, 4, 0];

/** The night behind the title. */
function Night() {
  const ref = useRef<HTMLCanvasElement>(null);
  const look = useLook();
  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext('2d')!;
    let raf = 0;
    let last = 0;
    let night: ReturnType<typeof paintNight>;
    const paint = () => {
      const [w, h] = [window.innerWidth, window.innerHeight];
      const cell = Math.max(2, Math.round(Math.min(w, h) / 230));
      c.width = Math.ceil(w / cell);
      c.height = Math.ceil(h / cell);
      Object.assign(c.style, { width: `${c.width * cell}px`, height: `${c.height * cell}px` });
      const tall = h > w * 1.1;
      night = paintNight(c.width, c.height, look, tall ? 0.6 : 0.66, tall ? 0.36 : 0.36);
      drawNight(g, night, 20);
    };
    paint();
    window.addEventListener('resize', paint);
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      if (t - last < 80) return; // pixel art moves in steps
      last = t;
      drawNight(g, night, 20 + t / 1000);
    };
    if (!reducedMotion()) raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', paint); };
  }, [look]);
  return <canvas ref={ref} className="intro-night" aria-hidden="true" />;
}

const word = (text: string, from: number) => [...text].map((ch, i) => <span key={i} style={{ '--i': from + i } as CSSProperties}>{ch}</span>);

/** Where somebody goes from here: to the tutorial, to a first game, or to the home page. */
export type Way = 'learn' | 'play' | 'menu';

export function Intro({ onDone }: { onDone: (way: Way) => void }) {
  const [stage, setStage] = useState<'title' | 'leaving' | 'jester' | 'gone'>('title');
  const [cue, setCue] = useState(-1);
  const still = reducedMotion();
  useEffect(() => {
    if (stage !== 'title' || still) return;
    const t = setTimeout(() => setCue((n) => n + 1), cue < 0 ? 1300 : 2800);
    return () => clearTimeout(t);
  }, [cue, stage, still]);

  const leave = useCallback((way: Way) => {
    setStage('gone');
    stopCardFx(); // his confetti stays here
    setTimeout(() => onDone(way), still ? 0 : 380);
  }, [onDone, still]);
  const enter = useCallback(() => {
    if (stage !== 'title') return;
    visit.set(ENTERED);
    play('shuffle');
    const fresh = isNewcomer();
    if (!fresh) return leave('menu');
    fetchEarly(PARTS.rules, PARTS.solo); // whatever they answer is there when they do
    setStage('leaving');
    setTimeout(() => setStage('jester'), still ? 0 : 420);
  }, [stage, leave, still]);
  const answer = (way: Way) => {
    metJester();
    play('page');
    leave(way);
  };
  // Any key opens the game (but not the ones that only move about).
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (stage !== 'title' || e.repeat || ['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'Enter', ' '].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
      enter();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [stage, enter]);

  const title = stage === 'title' || stage === 'leaving';
  // Nothing below gets a key. In the Jester's question the arrows go from one answer to the other.
  useKeys(onArrows((a) => {
    const at = document.activeElement;
    if (title || !(at instanceof HTMLElement)) return false;
    choose(nearest(at, [...document.querySelectorAll<HTMLElement>('.intro-meet button')], a));
  }), { cover: true });
  return (
    <>
    <div className={`intro ${stage}`} onClick={title ? enter : undefined}>
      <Night />
      {title ? (
        <div className="intro-title">
          <h1 aria-label="Jester's Gambit">
            <span aria-hidden="true">{word("Jester's", 0)}</span> <span aria-hidden="true">{word('Gambit', 8)}</span>
          </h1>
          <p className="intro-line">Bid what you will win. Win what you bid.</p>
          <div className="intro-cards" aria-hidden="true">
            {CARDS.map((c, i) => (
              <span key={c.id} className="intro-card" style={{ '--k': i - 2, '--a': Math.abs(i - 2) } as CSSProperties}>
                <span className="cardwrap"><LivingCard card={c} cue={cue >= 0 && TURNS[cue % 5] === i ? cue : -1} /></span>
              </span>
            ))}
          </div>
          <button className="primary intro-play" autoFocus onClick={(e) => { e.stopPropagation(); enter(); }}>Play</button>
        </div>
      ) : <div className="intro-dim" />}
    </div>
    {/* He and his words lie over his effects (a canvas at the end of the body), so they are a layer of their own. */}
    {!title && createPortal(
      <div className={`intro-meet ${stage}`} role="dialog" aria-labelledby="meet-text">
        <span className="intro-him" aria-hidden="true"><span className="cardwrap"><LivingCard card={JESTER} delay={520} fx /></span></span>
        <div className="intro-says">
          <p id="meet-text"><Spoken wait={700} text={[{ b: 'A new face at my table!' }, ' Each round you say how many tricks you will win. Be exactly right, and you score. Never heard of tricks? I will show you, in about five minutes.']} /></p>
          <div className="row">
            <button className="primary" autoFocus onClick={() => answer('learn')}>Show me how</button>
            <button onClick={() => answer('play')}>Deal me in</button>
          </div>
          <p className="small muted">Played before? <button className="link" onClick={() => answer('menu')}>I know the rules</button></p>
        </div>
      </div>,
      document.body,
    )}
    </>
  );
}

/** Somebody came with an invite link and has never played: the Jester's offer while they wait. It asks for no answer. */
export function LobbyTip({ onLearn }: { onLearn: () => void }) {
  const [on, setOn] = useState(isNewcomer);
  if (!on) return null;
  return (
    <section className="panel jester-tip" aria-label="First time here?">
      <span className="jester-tip-card" aria-hidden="true"><span className="cardwrap"><LivingCard card={JESTER} delay={600} /></span></span>
      <p><b>First time here?</b> Learn it while you wait. When the game starts, you are at the table.</p>
      <button onClick={() => { metJester(); setOn(false); onLearn(); }}>Show me how</button>
    </section>
  );
}
