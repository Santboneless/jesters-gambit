// The tutorial (D-078): the lessons of packages/game-engine/src/tutorial.ts at the real table, with the Jester as the
// teacher. It opens from "How to play" (howto.tsx) and runs entirely in the browser, also on top of a lobby or a game.
import { useEffect, useRef, useState } from 'react';
import { BATTLE_LESSON, LESSONS, MODE_LESSONS, TRICK_LESSONS, answerTo, battleState, bossAt, bossById, applyAction, cardsPlayedThisRound, chooseBotMove, currentPlayerId, freeAdvice, getExtremeView, getPlayerView, goodMoves, isExtreme, lessonMove, lessonTurn, moveOf, sameMove, startLesson } from '@wizard/game-engine';
import type { BossId, ExtremeBotMove, ExtremeLesson, GameState, Lesson, LessonGame, LessonMove } from '@wizard/game-engine';
import { BOT_DELAY, awaitsMove, botDelay, turnKey } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import { reducedMotion } from './art/motion.ts';
import { activeLook, inCostume } from './art/theme.ts';
import { blowMs, roundBlow } from './roadsum.ts';
import type { RoundBlow } from './roadsum.ts';
import { aboutBoss } from './bossname.ts';
import { ExtremeTable } from './extreme.tsx';
import { Later, PARTS } from './later.tsx';
import { GameTable } from './table.tsx';
import type { Coach } from './table.tsx';
import type { MenuOptions } from './menu.tsx';
import { markDone } from './lessons.ts';

const YOU = 'you';
/** Lessons that stand alone (D-158). */
const ALONE: readonly Lesson[] = [...TRICK_LESSONS, BATTLE_LESSON];

/** One lesson at the table, by its id: one of the seven (the next one follows), or the lesson of an additional mode. */
export function TutorialGame({ id, onLesson, onClose, onPlay }: { id: string; onLesson: (lesson: string) => void; onClose: () => void; /** To a first game, where nothing else is waiting. */ onPlay?: () => void }) {
  const [again, setAgain] = useState(0);
  const at = LESSONS.findIndex((l) => l.id === id);
  const mode = MODE_LESSONS.findIndex((l) => l.id === id);
  const lesson = LESSONS[at] ?? MODE_LESSONS[mode] ?? ALONE.find((l) => l.id === id)!;
  const finish = (then = onClose) => {
    markDone(lesson.id);
    // A mode with two lessons has them one after the other.
    const more = MODE_LESSONS[mode + 1];
    const next = at >= 0 ? LESSONS[at + 1] : mode >= 0 && more?.mode === MODE_LESSONS[mode]!.mode ? more : undefined;
    if (next) onLesson(next.id);
    else then();
  };
  return <LessonTable key={`${lesson.id}-${again}`} lesson={lesson} label={at < 0 ? 'Lesson' : `Lesson ${at + 1} / ${LESSONS.length}`} onFinish={() => finish()} {...(onPlay ? { onPlay: () => finish(onPlay) } : {})} onAgain={() => setAgain((n) => n + 1)} onClose={onClose} />;
}

/**
 * How long after a move the Jester begins to speak. Short, because his words take their time (D-099): the card lands and
 * the trick ends while he says the first of them. Until then his last words stay. `blow`: what the round did in a battle; the results come after it.
 */
export function pause(g: LessonGame, first: boolean, blow: RoundBlow | null = null): number {
  if (first) return !isExtreme(g) && g.wild ? 700 : 0; // the wheel's rule is announced meanwhile
  // The results come when the last trick is gone; a Sorcerer takes longer.
  if (g.phase === 'roundOver') return (!isExtreme(g) && g.completedTricks.at(-1)!.cards.some((c) => c.card.kind === 'wizard') ? 2300 : 1500) + (reducedMotion() ? 0 : blowMs(blow));
  const trickOver = g.currentTrick.length === 0;
  if (isExtreme(g)) return g.phase === 'predict' || !g.lastTrick ? 250 : trickOver ? 650 : 450;
  if (g.phase === 'adjustBids') return 300;
  if (g.phase === 'bidding') return 200;
  // The first trick: under chaos the hands pass first (its banner), half-blind cards turn over.
  if (trickOver && g.completedTricks.length === 0) return g.config.modifiers?.chaos ? 1200 : g.config.modifiers?.halfBlind ? 600 : 200;
  return trickOver ? 650 : 450;
}
/** What the last round of a story battle did. */
export function storyBlow(boss: BossId, g: LessonGame): RoundBlow | null {
  if (isExtreme(g)) return null;
  const b = bossAt(bossById(boss), 'medium');
  const battle = battleState(b, g.history);
  const last = g.history.find((r) => r.round === battle.blows.at(-1)?.round);
  return last ? roundBlow(b, battle, last) : null;
}
/** How long the others think. A table full of them doesn't take longer. */
export function think(g: LessonGame): number {
  if (!isExtreme(g)) return botDelay(g) * (g.players.length > 4 ? 0.55 : 1);
  return g.phase !== 'playing' ? BOT_DELAY.bid : g.currentTrick.length === 0 && g.lastTrick ? BOT_DELAY.play + BOT_DELAY.afterTrick : BOT_DELAY.play;
}

function LessonTable({ lesson, label, onFinish, onPlay, onAgain, onClose }: { lesson: Lesson | ExtremeLesson; label: string; onFinish: () => void; onPlay?: () => void; onAgain: () => void; onClose: () => void }) {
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
    const t = setTimeout(() => (talks ? setSaid(at) : move(step.by, step.move)), talks ? pause(game, !moved.current, 'boss' in lesson && lesson.boss ? storyBlow(lesson.boss, game) : null) : think(game));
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
  // While your card lies in a trick that isn't over, nobody knows yet whether it is yours: he waits for the end of it.
  const open = own?.phase === 'playing' && own.currentTrick.some((c) => c.playerId === YOU);
  const advice = own && !open ? freeAdvice(own) : '';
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
    if (!yours || a.type === 'startNextRound' || a.type === 'chooseTrump' || a.type === 'callCoin') return;
    const m = moveOf(a);
    if (goodMoves(game, yours).some((good) => sameMove(good, m))) move(YOU, m);
    else setWrong({ move: m, n: (wrong?.n ?? 0) + 1 });
  };

  const mover = game.players.find((p) => p.id === lessonTurn(game));
  const over = game.phase === 'roundOver';
  const coach: Coach = { label, id: `${at}`, text: '', holds: !!step && 'next' in step };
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

  // Between two things he says, the last one stays.
  const lastWords = useRef<Pick<Coach, 'id' | 'text'> | null>(null);
  if (coach.text) lastWords.current = { id: coach.id, text: coach.text };
  else Object.assign(coach, lastWords.current);

  const menu: MenuOptions = {
    title: `Tutorial: ${lesson.title}`,
    lesson: true,
    onNewGame: onAgain,
    again: { label: 'Start this lesson again', title: 'Start this lesson again?', message: 'The same cards from the beginning.' },
    onMainMenu: onClose,
    onOpenChange: setPaused,
  };
  // At a boss's table: the same, with both lives above it.
  if ('boss' in lesson && lesson.boss && !isExtreme(game)) {
    coach.text = aboutBoss(lesson.boss, coach.text);
    const boss = inCostume(bossAt(bossById(lesson.boss), 'medium'), activeLook());
    // (The table of a boss comes only now, D-107: "How to play" does without it.)
    return (
      <Later part={PARTS.story} onBack={onClose}>
        {(m) => (
          <m.BattleView boss={boss} level="medium" id="lesson" game={game} drawn={false} error={null} onAction={act} onNextRound={() => {}} disabled={!yours}
            coach={coach} foot={<></>} end={null} onRules={() => {}} menu={{ ...menu, onOpenChange: setPaused }} />
        )}
      </Later>
    );
  }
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
          {onPlay && <button className="primary" autoFocus onClick={onPlay}>Play a short game</button>}
          <button className={onPlay ? '' : 'primary'} autoFocus={!onPlay} onClick={onFinish}>Finish the tutorial</button>
          <button onClick={onAgain}>Try it again</button>
        </div>
      ) : <></>}
    />
  );
}
/** "Pip bids…", while he thinks. */
const WHAT: Partial<Record<LessonGame['phase'], string>> = { bidding: 'bids', adjustBids: 'thinks about the sword', predict: 'takes seals', returnSeal: 'gives a seal back' };
