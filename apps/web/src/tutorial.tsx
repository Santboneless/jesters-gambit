// The tutorial (D-078): the lessons of packages/game-engine/src/tutorial.ts at the real table, with the Jester as the
// teacher. It opens from "How to play" (rules.tsx) and runs entirely in the browser, also on top of a lobby or a game.
import { useEffect, useRef, useState } from 'react';
import { LESSONS, MODE_LESSONS, applyAction, cardsPlayedThisRound, chooseBotMove, createScenario, currentPlayerId, freeAdvice, getPlayerView } from '@wizard/game-engine';
import type { GameState, Lesson, LessonMove } from '@wizard/game-engine';
import { awaitsMove, botDelay, turnKey } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import { GameTable } from './table.tsx';
import type { Coach } from './table.tsx';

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
  const lesson = LESSONS[at] ?? MODE_LESSONS.find((l) => l.id === id)!;
  const finish = () => {
    markDone(lesson.id);
    const next = at < 0 ? undefined : LESSONS[at + 1];
    if (next) onLesson(next.id);
    else onClose();
  };
  return <LessonTable key={`${lesson.id}-${again}`} lesson={lesson} label={at < 0 ? lesson.title : `Lesson ${at + 1} / ${LESSONS.length}`} onFinish={finish} onAgain={() => setAgain((n) => n + 1)} onClose={onClose} />;
}

/** How long after a move the Jester speaks: the card has to land, and a trick or a round to end. */
function pause(g: GameState, first: boolean): number {
  if (first) return 0;
  if (g.phase === 'roundOver') return 2500;
  if (g.phase === 'bidding' || (g.currentTrick.length === 0 && g.completedTricks.length === 0)) return 350;
  return g.currentTrick.length === 0 ? 1300 : 800;
}

function LessonTable({ lesson, label, onFinish, onAgain, onClose }: { lesson: Lesson; label: string; onFinish: () => void; onAgain: () => void; onClose: () => void }) {
  const [game, setGame] = useState(() => createScenario(lesson.scene));
  const [at, setAt] = useState(0);
  /** The step whose words are being said now. */
  const [said, setSaid] = useState(-1);
  /** Moves he didn't accept in this step. */
  const [tries, setTries] = useState(0);
  const [paused, setPaused] = useState(false);
  const moved = useRef(false);
  const step = lesson.steps[at];
  const free = !step;

  const move = (playerId: string, m: LessonMove) => {
    const r = applyAction(game, 'bid' in m ? { type: 'bid', playerId, bid: m.bid } : { type: 'play', playerId, cardId: m.play });
    if (!r.ok) return;
    moved.current = true;
    setGame(r.state);
    setTries(0);
    setAt(at + 1);
  };

  // The script: the others move by themselves, the Jester speaks when the cards have landed.
  useEffect(() => {
    if (!step || paused) return;
    const talks = !('by' in step);
    const t = setTimeout(() => (talks ? setSaid(at) : move(step.by, step.move)), talks ? pause(game, !moved.current) : botDelay(game));
    return () => clearTimeout(t);
  }, [at, paused]); // eslint-disable-line react-hooks/exhaustive-deps

  // The last lesson, once it is up to you: bots as in any game.
  const key = turnKey(game, currentPlayerId(game));
  useEffect(() => {
    const id = currentPlayerId(game);
    if (!free || paused || !id || id === YOU || !awaitsMove(game)) return;
    const t = setTimeout(() => setGame((g) => {
      if (currentPlayerId(g) !== id) return g;
      const m = chooseBotMove(getPlayerView(g, id), 'medium', { seen: cardsPlayedThisRound(g) });
      const r = m && applyAction(g, { ...m, playerId: id });
      return r && r.ok ? r.state : g;
    }), botDelay(game));
    return () => clearTimeout(t);
  }, [free, key, paused]); // eslint-disable-line react-hooks/exhaustive-deps
  const advice = free ? freeAdvice(game) : '';
  const [heard, setHeard] = useState('');
  useEffect(() => {
    if (!advice) return;
    const t = setTimeout(() => setHeard(advice), heard ? pause(game, false) : 0);
    return () => clearTimeout(t);
  }, [advice]); // eslint-disable-line react-hooks/exhaustive-deps

  const speaking = !!step && said === at;
  const yours = speaking && 'you' in step ? step : null;
  const act = (a: ClientAction) => {
    if (free) {
      const r = applyAction(game, { ...a, playerId: YOU });
      if (r.ok) setGame(r.state);
      return;
    }
    if (!yours) return;
    const right = 'bid' in yours.you ? a.type === 'bid' && a.bid === yours.you.bid : a.type === 'play' && a.cardId === yours.you.play;
    if (right) move(YOU, yours.you);
    else setTries(tries + 1);
  };

  const mover = game.players.find((p) => p.id === currentPlayerId(game));
  const over = game.phase === 'roundOver';
  const coach: Coach = { label, id: `${at}`, text: '…', holds: !!step && 'next' in step };
  if (free) Object.assign(coach, { id: heard, text: heard, loose: true });
  else if (yours) {
    coach.id += `-${tries}`;
    coach.text = tries ? (yours.instead ?? 'Not that one.') : yours.say;
    coach.no = tries > 0;
    if (tries || yours.show) coach.point = 'bid' in yours.you ? yours.you.bid : yours.you.play;
  } else if (speaking && 'next' in step) {
    coach.id += '-say';
    coach.text = step.say;
    coach.button = { label: step.next, go: () => (at === lesson.steps.length - 1 && !lesson.free ? onFinish() : setAt(at + 1)) };
    if (step.trump) coach.point = 'trump';
  } else if (mover && mover.id !== YOU) coach.text = `${mover.name} ${game.phase === 'bidding' ? 'bids' : 'plays'}…`;

  return (
    <GameTable
      view={getPlayerView(game, YOU)}
      onAction={act}
      disabled={!free && !yours}
      coach={coach}
      menu={{
        title: `Tutorial: ${lesson.title}`,
        lesson: true,
        onNewGame: onAgain,
        again: { label: 'Start this lesson again', title: 'Start this lesson again?', message: 'The same cards from the beginning.' },
        onMainMenu: onClose,
        onOpenChange: setPaused,
      }}
      roundOverExtra={free && over ? (
        <div className="row center">
          <button className="primary" autoFocus onClick={onFinish}>Finish the tutorial</button>
          <button onClick={onAgain}>Try it again</button>
        </div>
      ) : <></>}
    />
  );
}
