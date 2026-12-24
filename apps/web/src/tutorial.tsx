// The tutorial (D-078): the lessons of packages/game-engine/src/tutorial.ts at the real table, with the Jester as the
// teacher. It opens from "How to play" (rules.tsx) and runs entirely in the browser, also on top of a lobby or a game.
import { useEffect, useRef, useState } from 'react';
import { LESSONS, MODE_LESSONS, answerTo, applyAction, cardsPlayedThisRound, chooseBotMove, currentPlayerId, freeAdvice, getExtremeView, getPlayerView, goodMoves, isExtreme, lessonMove, lessonTurn, moveOf, sameMove, startLesson } from '@wizard/game-engine';
import type { ExtremeBotMove, ExtremeLesson, GameState, Lesson, LessonGame, LessonMove } from '@wizard/game-engine';
import { BOT_DELAY, awaitsMove, botDelay, turnKey } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import { ExtremeTable } from './extreme.tsx';
import { GameTable } from './table.tsx';
import type { Coach } from './table.tsx';
import type { MenuOptions } from './menu.tsx';

const YOU = 'you';
const KEY = 'wizard.tutorial.v1';
/** The ids of the lessons played to the end, in this browser. */
export function lessonsDone(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}
function markDone(id: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...lessonsDone().add(id)]));
  } catch { /* private window */ }
}

/** The tutorial's page in "How to play": the lessons, and what is left to do. */
export function TutorialPage({ onPlay, onRules }: { onPlay: (lesson: string) => void; onRules: () => void }) {
  const [done] = useState(lessonsDone);
  const next = LESSONS.findIndex((l) => !done.has(l.id));
  const start = Math.max(0, next);
  return (
    <>
      <p className="rules-lead">
        Learn it at the table: {LESSONS.length} short scenes with real cards. The Jester deals and explains, you play.
      </p>
      <div className="tutorial-start">
        <button className="primary" onClick={() => onPlay(LESSONS[start]!.id)}>
          {done.size === 0 ? 'Start the tutorial' : next < 0 ? 'Play it again from the start' : `Go on with lesson ${start + 1}`}
        </button>
        <span className="muted">{next < 0 ? 'You know the game!' : 'It takes about five minutes.'}</span>
      </div>
      <ol className="lesson-list">
        {LESSONS.map((l, i) => (
          <li key={l.id}>
            <button className={`lesson ${done.has(l.id) ? 'done' : ''} ${i === next ? 'next' : ''}`} onClick={() => onPlay(l.id)}>
              <span className="rules-num" aria-hidden="true">{done.has(l.id) ? '✓' : i + 1}</span>
              <span className="lesson-text"><b>{l.title}</b><span>{l.about}</span></span>
              {done.has(l.id) && <span className="sr-only">done</span>}
            </button>
          </li>
        ))}
      </ol>
      <div className="house">
        <b>Good to know:</b> round 1 has one card each, round 2 two, and so on until the deck is used up: 20 rounds with 3 players, 15
        with 4, 12 with 5 and 10 with 6. The most points win, and a tie is settled with a 20-sided die.{' '}
        <button className="link" onClick={onRules}>All the rules, with pictures</button>
      </div>
    </>
  );
}

/** One lesson at the table, by its id: one of the seven (the next one follows), or the lesson of an additional mode. */
export function TutorialGame({ id, onLesson, onClose }: { id: string; onLesson: (lesson: string) => void; onClose: () => void }) {
  const [again, setAgain] = useState(0);
  const at = LESSONS.findIndex((l) => l.id === id);
  const mode = MODE_LESSONS.findIndex((l) => l.id === id);
  const lesson = LESSONS[at] ?? MODE_LESSONS[mode]!;
  const finish = () => {
    markDone(lesson.id);
    // A mode with two lessons has them one after the other.
    const more = MODE_LESSONS[mode + 1];
    const next = at >= 0 ? LESSONS[at + 1] : more?.mode === MODE_LESSONS[mode]!.mode ? more : undefined;
    if (next) onLesson(next.id);
    else onClose();
  };
  return <LessonTable key={`${lesson.id}-${again}`} lesson={lesson} label={at < 0 ? 'Lesson' : `Lesson ${at + 1} / ${LESSONS.length}`} onFinish={finish} onAgain={() => setAgain((n) => n + 1)} onClose={onClose} />;
}

/** How long after a move the Jester speaks: the card has to land, and a trick or a round to end. */
function pause(g: LessonGame, first: boolean): number {
  if (first) return !isExtreme(g) && g.wild ? 2800 : 0; // the wheel's rule is announced first
  if (g.phase === 'roundOver') return !isExtreme(g) && g.completedTricks.at(-1)!.cards.some((c) => c.card.kind === 'wizard') ? 3300 : 2500; // a Wizard takes longer
  if (isExtreme(g)) return g.phase === 'predict' || !g.lastTrick ? 500 : g.currentTrick.length === 0 ? 1300 : 800;
  if (g.phase === 'adjustBids') return 700;
  if (g.phase === 'bidding') return 350;
  // The first trick: under chaos the hands pass first (its banner), half-blind cards turn over.
  if (g.currentTrick.length === 0 && g.completedTricks.length === 0) return g.config.modifiers?.chaos ? 2300 : g.config.modifiers?.halfBlind ? 1000 : 350;
  return g.currentTrick.length === 0 ? 1300 : 800;
}
/** How long the others think. A table full of them doesn't take longer. */
function think(g: LessonGame): number {
  if (!isExtreme(g)) return botDelay(g) * (g.players.length > 4 ? 0.55 : 1);
  return g.phase !== 'playing' ? BOT_DELAY.bid : g.currentTrick.length === 0 && g.lastTrick ? BOT_DELAY.play + BOT_DELAY.afterTrick : BOT_DELAY.play;
}

function LessonTable({ lesson, label, onFinish, onAgain, onClose }: { lesson: Lesson | ExtremeLesson; label: string; onFinish: () => void; onAgain: () => void; onClose: () => void }) {
  const [game, setGame] = useState(() => startLesson(lesson));
  const [at, setAt] = useState(0);
  /** The step whose words are being said now. */
  const [said, setSaid] = useState(-1);
  /** The last move he didn't accept in this step, and how many there were. */
  const [wrong, setWrong] = useState<{ move: LessonMove; n: number } | null>(null);
  const [paused, setPaused] = useState(false);
  const moved = useRef(false);
  const step = lesson.steps[at];
  const free = !step;

  const move = (playerId: string, m: LessonMove) => {
    const r = lessonMove(game, playerId, m);
    if (!r.ok) return;
    moved.current = true;
    setGame(r.state);
    setWrong(null);
    setAt(at + 1);
  };

  // The script: the others move by themselves, the Jester speaks when the cards have landed.
  useEffect(() => {
    if (!step || paused) return;
    const talks = !('by' in step);
    const t = setTimeout(() => (talks ? setSaid(at) : move(step.by, step.move)), talks ? pause(game, !moved.current) : think(game));
    return () => clearTimeout(t);
  }, [at, paused]); // eslint-disable-line react-hooks/exhaustive-deps

  // The last lesson, once it is up to you: bots as in any game.
  const own = free && !isExtreme(game) ? game : null;
  const key = own && turnKey(own, currentPlayerId(own));
  useEffect(() => {
    const id = own && currentPlayerId(own);
    if (!own || paused || !id || id === YOU || !awaitsMove(own)) return;
    const t = setTimeout(() => setGame((now) => {
      const g = now as GameState;
      if (currentPlayerId(g) !== id) return g;
      const m = chooseBotMove(getPlayerView(g, id), 'medium', { seen: cardsPlayedThisRound(g) });
      const r = m && applyAction(g, { ...m, playerId: id });
      return r && r.ok ? r.state : g;
    }), botDelay(own));
    return () => clearTimeout(t);
  }, [free, key, paused]); // eslint-disable-line react-hooks/exhaustive-deps
  const advice = own ? freeAdvice(own) : '';
  const [heard, setHeard] = useState('');
  useEffect(() => {
    if (!advice) return;
    const t = setTimeout(() => setHeard(advice), heard ? pause(game, false) : 0);
    return () => clearTimeout(t);
  }, [advice]); // eslint-disable-line react-hooks/exhaustive-deps

  const speaking = !!step && said === at;
  const yours = speaking && 'you' in step ? step : null;
  const act = (a: ClientAction | ExtremeBotMove | { type: 'startNextRound' }) => {
    if (own) {
      const r = applyAction(own, { ...(a as ClientAction), playerId: YOU });
      if (r.ok) setGame(r.state);
      return;
    }
    if (!yours || a.type === 'startNextRound' || a.type === 'chooseTrump' || a.type === 'duelGuess') return;
    const m = moveOf(a);
    if (goodMoves(game, yours).some((good) => sameMove(good, m))) move(YOU, m);
    else setWrong({ move: m, n: (wrong?.n ?? 0) + 1 });
  };

  const mover = game.players.find((p) => p.id === lessonTurn(game));
  const over = game.phase === 'roundOver';
  const coach: Coach = { label, id: `${at}`, text: '…', holds: !!step && 'next' in step };
  if (free) Object.assign(coach, { id: heard, text: heard, loose: true });
  else if (yours) {
    coach.id += `-${wrong?.n ?? 0}`;
    coach.text = wrong ? answerTo(yours, wrong.move) : yours.say;
    coach.no = !!wrong;
    if (wrong || yours.show) coach.point = goodMoves(game, yours)[0]!;
  } else if (speaking && 'next' in step) {
    coach.id += '-say';
    coach.text = step.say;
    coach.button = { label: step.next, go: () => (at === lesson.steps.length - 1 && !('free' in lesson) ? onFinish() : setAt(at + 1)) };
    if (step.at) coach.look = step.at;
  } else if (mover && mover.id !== YOU) coach.text = `${mover.name} ${WHAT[game.phase] ?? 'plays'}…`;

  const menu: MenuOptions = {
    title: `Tutorial: ${lesson.title}`,
    lesson: true,
    onNewGame: onAgain,
    again: { label: 'Start this lesson again', title: 'Start this lesson again?', message: 'The same cards from the beginning.' },
    onMainMenu: onClose,
    onOpenChange: setPaused,
  };
  if (isExtreme(game)) return <ExtremeTable view={getExtremeView(game, YOU)} onAction={act} disabled={!yours} coach={coach} error={null} menu={menu} />;
  return (
    <GameTable
      view={getPlayerView(game, YOU)}
      onAction={act}
      disabled={!free && !yours}
      coach={coach}
      menu={menu}
      roundOverExtra={free && over ? (
        <div className="row center">
          <button className="primary" autoFocus onClick={onFinish}>Finish the tutorial</button>
          <button onClick={onAgain}>Try it again</button>
        </div>
      ) : <></>}
    />
  );
}
/** "Pip bids…", while he thinks. */
const WHAT: Partial<Record<LessonGame['phase'], string>> = { bidding: 'bids', adjustBids: 'thinks about the sword', predict: 'takes seals', returnSeal: 'gives a seal back' };
