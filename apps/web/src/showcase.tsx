// Examples that play by themselves (D-158), like a short video, but at the real table and in the player's own look: a hand
// presses the buttons, the Jester says what is going on, and the viewer can stop, go back and go on. What happens in them is
// data (packages/game-engine/src/showcases.ts); nothing here counts or is kept. The one of the Road can be played as well
// (`mine`): there is no hand then, the Jester says what to press, and you press it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  LESSONS, MODE_LESSONS, YOURS, YOU_ID, bossAt, bossById, createScenario, getExtremeView, getPlayerView, isExtreme, lessonMove, moveOf, roadOffer, roadOrder, sameMove, showcase, startLesson,
} from '@wizard/game-engine';
import type { Beat, ExtremeBotMove, KeepsakeId, LessonGame, LessonMove, Scenario, ShowId, Showcase } from '@wizard/game-engine';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import { HAND } from './art/modesigns.ts';
import { reducedMotion } from './art/motion.ts';
import { Sprite } from './art/Pixel.tsx';
import { activeLook, inCostume, say, sayCards } from './art/theme.ts';
import { BattleView } from './boss.tsx';
import { aboutBoss } from './bossname.ts';
import { Modal } from './dialog.tsx';
import { ExtremeTable } from './extreme.tsx';
import { SoundControl } from './fx/SoundControl.tsx';
import { ready } from './keys.ts';
import { markDone } from './lessons.ts';
import { rectOf } from './rect.ts';
import { NOTHING, battleOf, bossOf, choose, openFight, startRun, step, withFight, yourMove } from './road.ts';
import type { Fight, RoadMove, Run, Saved } from './road.ts';
import { Choose, RoadTable, blowOf } from './roadpage.tsx';
import { bodyClass, useGameScreen } from './shell.tsx';
import { CoachWords, GameTable } from './table.tsx';
import type { Coach } from './table.tsx';
import { pause, storyBlow, think } from './tutorial.tsx';
import './showcase.css';

// ---- how things stand after some of the beats: pure, so that one can jump back and forth ------------------
type Now = { game: LessonGame; /** The Road: on the page before the fight there is no fight yet. */ run?: Run; fight?: Fight };

/** A run on which this fight and this choice really come next. */
function roadRun(show: Showcase): Run {
  const { beaten, life, kit } = show.road!;
  const takes = show.beats.flatMap((b) => ('take' in b ? [b.take] : []));
  let seed = 1;
  while (roadOrder(seed, 'medium')[beaten] !== show.boss || !takes.every((id) => roadOffer(seed, beaten, kit).includes(id))) seed++;
  return { ...startRun(NOTHING, 1, seed, 'medium'), bosses: beaten, picked: beaten, kit, life, damage: 96 };
}
function begin(show: Showcase): Now {
  const game = startLesson(show);
  return show.road ? { game, run: roadRun(show) } : { game };
}
function after(show: Showcase, now: Now, beat: Beat): Now {
  if ('say' in beat) return now;
  if ('take' in beat) {
    const run = choose(now.run!, beat.take);
    return { ...now, run, fight: { ...openFight(run, 'You'), game: createScenario(show.scene as Scenario) } };
  }
  if ('use' in beat) {
    const r = yourMove(now.fight!, { type: 'power', id: beat.use, target: beat.who });
    if (!r.ok) throw new Error(r.error.message);
    return { ...now, fight: r.fight };
  }
  const r = lessonMove(now.fight?.game ?? now.game, beat.by, beat.move);
  if (!r.ok) throw new Error(r.error.message);
  return now.fight ? { ...now, fight: step(now.fight, r.state as Fight['game']) } : { ...now, game: r.state };
}

/** How long it takes to read this, his speaking included. */
const readMs = (words: string) => 900 + words.length * 47;
/** Words that go along with the cards: the first of them comes a little later. */
const ALONG_MS = 900;

/** The hand looks for its button, goes there and presses it, until that has done something. */
function Hand({ find, paused }: { /** Selectors, the most urgent one first; null: nothing to press now. */ find: readonly string[] | null; paused: boolean }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [down, setDown] = useState(false);
  const key = find?.join();
  useEffect(() => {
    if (!find || paused) return;
    let t = 0;
    const target = () => find.map((sel) => [...document.querySelectorAll<HTMLElement>(sel)].find(ready)).find(Boolean);
    const look = () => {
      const el = target();
      if (!el) { t = window.setTimeout(look, 120); return; }
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      el.classList.add('hand-at');
      const r = rectOf(el);
      setAt({ x: r.left + r.width / 2, y: r.top + Math.min(r.height * 0.6, 90) });
      t = window.setTimeout(press, 1150);
    };
    const press = () => {
      const el = target();
      if (!el) return look();
      setDown(true);
      t = window.setTimeout(() => { setDown(false); el.classList.remove('hand-at'); el.click(); t = window.setTimeout(look, 450); }, 170);
    };
    t = window.setTimeout(look, 250);
    return () => { clearTimeout(t); setDown(false); for (const el of document.querySelectorAll('.hand-at')) el.classList.remove('hand-at'); };
  }, [key, paused]); // eslint-disable-line react-hooks/exhaustive-deps
  return createPortal(
    <span className={`show-hand ${find && at ? 'on' : ''} ${down ? 'down' : ''}`} aria-hidden="true" style={at ? { transform: `translate(${at.x}px, ${at.y}px)` } : undefined}><Sprite rows={HAND} /></span>,
    document.body,
  );
}

const ICONS = { pause: 'M5 4h5v16H5zM14 4h5v16h-5z', play: 'M6 3h2v1h2v1h2v1h2v1h2v1h2v1h2v2h1v2h-1v2h-2v1h-2v1h-2v1h-2v1h-2v1H8v1H6z', back: 'M4 4h3v16H4zM19 4v16h-2v-1h-2v-1h-2v-2h-2v-2H9v-4h2V8h2V6h2V5h2V4z', next: 'M17 4h3v16h-3zM5 4v16h2v-1h2v-1h2v-2h2v-2h2v-4h-2V8h-2V6H9V5H7V4z', close: 'M4 4h4v2h2v2h4V6h2V4h4v4h-2v2h-2v4h2v2h2v4h-4v-2h-2v-2h-4v2H8v2H4v-4h2v-2h2v-4H6V8H4z' };
const Icon = ({ of }: { of: keyof typeof ICONS }) => <svg viewBox="0 0 24 24" width="22" height="22" shapeRendering="crispEdges" aria-hidden="true"><path d={ICONS[of]} fill="currentColor" /></svg>;

/** Which lesson teaches the same at the table. */
export function lessonOf(id: ShowId): string | null {
  if (id === 'round') return LESSONS[0]!.id;
  if (id === 'story') return 'battle';
  if (id === YOURS) return id;
  return MODE_LESSONS.find((l) => l.mode === id)?.id ?? null;
}

export function ShowPlayer({ id, mine = false, onClose, onLesson, onPlay }: {
  id: ShowId;
  /** You are the hand: the lesson of the Road. */
  mine?: boolean;
  onClose: () => void;
  /** To the lesson that teaches the same. */
  onLesson?: ((lesson: string) => void) | undefined;
  /** To the mode itself. */
  onPlay?: (() => void) | undefined;
}) {
  useGameScreen();
  useEffect(() => bodyClass('in-game'), []); // the speaker is in the top bar, as at any table
  const show = showcase(id);
  /** Another start is another table. */
  const [run, setRun] = useState({ n: 0, from: 0 });
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  /** Where the Jester says something: the parts one can jump to. */
  const parts = useMemo(() => show.beats.flatMap((b, i) => ('say' in b ? [i] : [])), [show]);
  const part = Math.max(0, parts.findLastIndex((i) => i < at));
  const [done, setDone] = useState(false);
  /** After it the lesson counts, also for somebody who doesn't wait for the last words. */
  const lastMove = show.beats.findLastIndex((b) => !('say' in b));
  const go = useCallback((to: number) => {
    setDone(false);
    setRun((r) => ({ n: r.n + 1, from: parts[Math.max(0, Math.min(parts.length - 1, to))]! }));
    setPaused(false);
  }, [parts]);
  const toggle = () => (done ? go(0) : setPaused(!paused));
  const lesson = mine ? null : lessonOf(id);
  const what = mine ? 'Lesson' : 'Example';
  const tools = (
    <div className="bar-tools show-tools" role="group" aria-label={what}>
      <button className="tool" aria-label="Back" title="Back (←)" disabled={part === 0 && !done} onClick={() => go(part - 1)}><Icon of="back" /></button>
      <button className="tool" data-autofocus aria-label={done ? 'Again' : paused ? 'Go on' : 'Pause'} title={done ? 'Again' : paused ? 'Go on (Space)' : 'Pause (Space)'} onClick={toggle}><Icon of={paused || done ? 'play' : 'pause'} /></button>
      <button className="tool" aria-label="Next" title="Next (→)" disabled={part >= parts.length - 1} onClick={() => go(part + 1)}><Icon of="next" /></button>
      <SoundControl inBar />
      <button className="tool" aria-label="Close" title="Close (Esc)" onClick={onClose}><Icon of="close" /></button>
    </div>
  );
  const foot = (
    <div className="row center show-foot">
      {onLesson && lesson && <button className="primary" onClick={() => onLesson(lesson)}>Try it yourself</button>}
      {onPlay && <button className={onLesson && lesson ? '' : 'primary'} onClick={onPlay}>{PLAY[id] ?? 'Play it'}</button>}
      <button className={(onLesson && lesson) && onPlay ? 'spare' : ''} onClick={() => go(0)}>{mine ? 'Play it again' : 'Watch again'}</button>
      <button className="spare" onClick={onClose}>Close</button>
    </div>
  );
  return (
    <Modal className="example parchment" labelledBy="show-title" onClose={onClose}
      keys={done ? {} : { Space: toggle, ArrowLeft: () => go(part - 1), ArrowRight: () => (part < parts.length - 1 ? go(part + 1) : undefined) }}>
      <h2 className="sr-only" id="show-title">{what}: {say(show.title)}</h2>
      <Stage key={run.n} show={show} from={run.from} paused={paused} onAt={(n) => { setAt(n); if (mine && n > lastMove) markDone(id); }} mine={mine} onEnd={() => setDone(true)} tools={tools} foot={foot} />
      <div className="show-line" role="progressbar" aria-label="How far it is" aria-valuemin={0} aria-valuemax={parts.length} aria-valuenow={done ? parts.length : part}>
        {parts.map((_, i) => <i key={i} className={i < part || done ? 'past' : i === part ? 'now' : ''} />)}
      </div>
    </Modal>
  );
}
const PLAY: Partial<Record<ShowId, string>> = { round: 'Play a short game', story: 'To the bosses', road: 'Set out' };

function Stage({ show, from, paused, mine, onAt, onEnd, tools, foot }: { show: Showcase; from: number; paused: boolean; mine: boolean; onAt: (at: number) => void; /** His last words have been read. */ onEnd: () => void; tools: ReactNode; foot: ReactNode }) {
  const { beats } = show;
  const [now, setNow] = useState(() => beats.slice(0, from).reduce((n, b) => after(show, n, b), begin(show)));
  /** The beat that comes next. */
  const [at, setAt] = useState(from);
  const [words, setWords] = useState<{ n: number; beat: Extract<Beat, { say: string }> } | null>(null);
  /** The hand is on its way to the button of this beat, or it is up to you. */
  const [pressing, setPressing] = useState(false);
  /** How often you have pressed something else meanwhile. */
  const [wrong, setWrong] = useState(0);
  useEffect(() => { onAt(at); }, [at]); // eslint-disable-line react-hooks/exhaustive-deps

  const beat = beats[at];
  /** When he began to speak, and when that has been read. A pause doesn't count. */
  const since = useRef({ spoke: -Infinity, read: -Infinity, stopped: 0 });
  useEffect(() => {
    const s = since.current;
    if (paused) s.stopped = performance.now();
    else if (s.stopped) { const gone = performance.now() - s.stopped; Object.assign(s, { spoke: s.spoke + gone, read: s.read + gone, stopped: 0 }); }
  }, [paused]);

  const game = now.fight?.game ?? now.game;
  const next = () => setAt(at + 1);
  /** What the round that is over did. */
  const fought = now.fight && battleOf(now.fight);
  const blow = fought ? (fought.blows.length ? blowOf(fought, bossOf(now.fight!.run)!, now.fight!.run.life) : null) : show.boss ? storyBlow(show.boss, game) : null;
  const doIt = () => { setNow(after(show, now, beat!)); setPressing(false); setWrong(0); next(); };
  useEffect(() => {
    if (paused || pressing) return;
    const t0 = performance.now();
    const { spoke, read } = since.current;
    if (!beat) {
      const t = setTimeout(onEnd, Math.max(0, read - t0));
      return () => clearTimeout(t);
    }
    // What goes along with his words comes soon after they have begun; everything else when they have been read.
    const heard = Math.max(0, (words?.beat.on ? spoke + ALONG_MS : read) - t0);
    let ms: number;
    let what: () => void;
    if ('say' in beat) {
      const moved = at > from && !('say' in beats[at - 1]!);
      ms = Math.max(0, read - t0, !now.run || now.fight ? (moved || at === from ? pause(game, !moved, blow) : 0) : 0);
      what = () => {
        since.current = { spoke: performance.now(), read: performance.now() + readMs(beat.say), stopped: 0 };
        setWords({ n: at, beat });
        next();
      };
    } else if ('by' in beat && beat.by !== YOU_ID) {
      ms = Math.max(heard, think(game) * 0.85);
      what = doIt;
    } else {
      ms = heard;
      what = () => setPressing(true);
    }
    const t = setTimeout(what, ms);
    return () => clearTimeout(t);
  }, [at, paused, pressing]); // eslint-disable-line react-hooks/exhaustive-deps

  const goal = pressing && beat && 'by' in beat ? beat.move : null;
  /** Not what was asked for: the Jester shakes his head and says it once more. */
  const no = () => { if (mine && pressing) setWrong((n) => n + 1); };
  /** The table's answer to the hand. Anything else (somebody else pressed) does nothing. */
  const act = (a: ClientAction | ExtremeBotMove | { type: 'startNextRound' }) => {
    if (goal && a.type !== 'startNextRound' && a.type !== 'chooseTrump' && a.type !== 'callCoin' && sameMove(goal, moveOf(a) as LessonMove)) doIt();
    else no();
  };
  const find = !pressing || !beat ? null
    : 'take' in beat ? [`.example .offer[data-id="${beat.take}"]`]
    : 'use' in beat ? [`.modal.ask [data-player="${beat.who}"]`, `.example .power[data-id="${beat.use}"]`]
    : ['.example button.pointed'];

  // Your turn: where to press is outlined, as in the lessons (cards and bids do that themselves).
  const look = mine && find?.join();
  useEffect(() => {
    if (!look) return;
    const mark = () => { for (const sel of find!) { const el = [...document.querySelectorAll(sel)].at(0); el?.classList.add('press-me'); } };
    mark();
    const t = setInterval(mark, 200);
    return () => { clearInterval(t); for (const el of document.querySelectorAll('.press-me')) el.classList.remove('press-me'); };
  }, [look]); // eslint-disable-line react-hooks/exhaustive-deps

  const ask = mine && pressing && beat && !('say' in beat) ? beat.ask : undefined;
  const coach: Coach = {
    id: `${words?.n ?? 'start'}${ask ? `-ask${wrong}` : ''}`, text: sayCards(aboutBoss(show.boss, ask ?? words?.beat.say ?? '')), label: mine ? 'Lesson' : 'Example', no: wrong > 0,
    // A trick he talks about stays on the table.
    holds: !!words && !words.beat.on && !pressing && !!beat,
    ...(goal ? { point: goal } : {}), ...(words?.beat.at ? { look: words.beat.at } : {}),
  };
  const menu = { title: '', onMainMenu: () => {}, onOpenChange: () => {} };
  let table: ReactNode;
  if (now.run && !now.fight) {
    table = (
      <div className="show-page">
        <header className="show-head"><span className="round">{mine ? 'Lesson' : 'Example'}</span>{tools}</header>
        <div className="show-choose"><Choose run={now.run} note={null} onTake={(what: KeepsakeId | 'rest') => { if (beat && 'take' in beat && pressing && what === beat.take) doIt(); else no(); }} onBack={() => {}} /></div>
        <div className="show-words prompt" aria-live="polite"><CoachWords key={coach.id} coach={coach} /></div>
      </div>
    );
  } else if (now.fight) {
    const roadAct = (m: RoadMove) => {
      if (m.type !== 'power') return act(m as ClientAction);
      if (pressing && beat && 'use' in beat && m.id === beat.use && m.target === beat.who) doIt();
      else no();
    };
    table = (
      <RoadTable fight={now.fight} saved={battleOf(now.fight).winner ? withFight(NOTHING, now.fight) : NOTHING} note={null} onAct={roadAct} coach={coach} example={tools} foot={foot}
        onPause={() => {}} onDeal={() => {}} onRules={() => {}} onExit={() => {}} onBack={() => {}} onGoOn={() => {}} onAgain={() => {}} />
    );
  } else if (isExtreme(game)) {
    table = <ExtremeTable view={getExtremeView(game, YOU_ID)} onAction={act} coach={coach} example={tools} error={null} menu={menu} roundOverExtra={foot} />;
  } else if (show.boss) {
    table = (
      <BattleView boss={inCostume(bossAt(bossById(show.boss), 'medium'), activeLook())} level="medium" id="example" game={game} drawn={false} error={null} onAction={act} onNextRound={() => {}} menu={menu}
        end={null} onRules={() => {}} coach={coach} example={tools} foot={foot} />
    );
  } else table = <GameTable view={getPlayerView(game, YOU_ID)} onAction={act} coach={coach} example={tools} menu={menu} roundOverExtra={foot} />;
  /** Cards and buttons of the example are there to look at; only the hand presses them. */
  const lookOnly = (e: SyntheticEvent) => {
    if (mine && pressing) return;
    if (e.nativeEvent.isTrusted && (e.target as Element).closest('.hand, .bids, .side-bet, .de-panel, .xpredict, .powers, .show-choose')) { e.stopPropagation(); if (e.type === 'click') e.preventDefault(); }
  };
  return (
    <div className="show-stage" onClickCapture={lookOnly} onPointerDownCapture={lookOnly}>
      {table}
      {!mine && <Hand find={find} paused={paused} />}
    </div>
  );
}
