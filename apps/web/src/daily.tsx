// The daily deal (D-109) on the screen: the table, and the result to share. Its panel on the solo page: dailypanel.tsx. How the
// deal comes from the date and what is kept of it: daily.ts, dailysaves.ts.
import { useEffect, useMemo, useState } from 'react';
import { cardsInRound, currentPlayerId, gameWinner, getPlayerView } from '@wizard/game-engine';
import { MAX_NAME_LENGTH, awaitsMove, botDelay, turnKey } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import type { OpenRules } from './rules.tsx';
import { botTag } from './bots.tsx';
import { loadName } from './connection.ts';
import { DAILY_LEVEL, YOU, dayLabel, dayToPlay, newDaily, nextStep, resultOf, resumeDaily, roundsText, withGame, yourMove } from './daily.ts';
import type { Daily } from './daily.ts';
import { load, loadPlayed, save, today } from './dailysaves.ts';
import { shareText } from './sharetext.ts';
import { inARow, longestText, streakOn, withDays } from './streak.ts';
import { useStats } from './stats.ts';
import { Modal } from './dialog.tsx';
import { GameTable } from './table.tsx';
import './daily.css';

const yourName = () => loadName().trim().slice(0, MAX_NAME_LENGTH) || 'You';

/** `counts`: the game of the day, saved after every move. Otherwise it is only for fun. */
type Table = { daily: Daily; counts: boolean; run: number };

/** The day's game as it was left; a finished one shows its result again. */
function openDay(run: number): Table {
  const days = load();
  const date = dayToPlay(days, today());
  const daily = resumeDaily(date, yourName(), days[date]);
  // Has a result, but its moves can't be read any more: nothing to score a second time.
  if (days[date]?.result && daily.game.phase !== 'gameOver') return forFun(date, run);
  return { daily, counts: true, run };
}
const forFun = (date: string, run: number): Table => ({ daily: newDaily(date, yourName()), counts: false, run });

/** The same day played further in another window: that is the game that counts, so nobody can look at the cards there first. */
function further({ daily, counts }: Table): Daily | null {
  const saved = counts ? load()[daily.date] : undefined;
  if (!saved || saved.moves.length <= daily.moves.length) return null;
  // Only if it really gets further: a saved move that isn't possible any more would bring us back here for ever.
  const there = resumeDaily(daily.date, yourName(), saved);
  return there.moves.length > daily.moves.length ? there : null;
}

export function DailyMode({ onExit, onBack, onRules }: { onExit: () => void; onBack: () => void; onRules: OpenRules }) {
  const [table, setTable] = useState(() => openDay(0));
  const [error, setError] = useState<string | null>(null);
  /** The bots wait while the menu is open. */
  const [paused, setPaused] = useState(false);
  const { daily, counts, run } = table;
  const { game, date } = daily;
  const over = game.phase === 'gameOver';
  const show = (t: Table) => {
    setError(null);
    setTable(t);
  };

  // Written down after every move, so that a game that was left goes on where it stood.
  useEffect(() => {
    if (!counts) return;
    const ahead = further(table);
    if (ahead) setTable({ ...table, daily: ahead });
    else save(withGame(load(), daily));
  }, [table]); // eslint-disable-line react-hooks/exhaustive-deps

  // For your statistics (D-110) the day is one game, however often its page is opened; playing it again adds nothing.
  useStats(counts ? { id: `daily-${date}`, against: 'bots', you: YOU, config: game.config, history: game.history, won: over ? gameWinner(game) === YOU : null } : null);

  // The bots move after a short, readable pause (as in free play).
  const key = turnKey(game, currentPlayerId(game));
  useEffect(() => {
    if (paused || !awaitsMove(game) || currentPlayerId(game) === YOU) return;
    const t = setTimeout(() => setTable((now) => ({ ...now, daily: nextStep(now.daily) ?? now.daily })), botDelay(game));
    return () => clearTimeout(t);
  }, [key, paused, run]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = (a: ClientAction) => {
    const ahead = further(table);
    if (ahead) {
      setTable({ ...table, daily: ahead });
      return setError('This game went on in another window. This is how it stands now.');
    }
    const r = yourMove(daily, a);
    if (r.ok) show({ ...table, daily: r.daily });
    else setError(r.error.message);
  };
  const again = () => show(forFun(date, run + 1));

  const label = dayLabel(date);
  const about = {
    title: `Daily deal, ${label}`,
    points: [
      'Everybody gets the same cards against the same bots on this day.',
      `Four rounds of ${roundsText(date)}. The mix comes from the date.`,
      counts ? 'This game counts, once. If you leave, it goes on where you left it.' : "This game doesn't count: you have your result for this day.",
    ],
  };
  const result = counts ? (over ? resultOf(game) : null) : (load()[date]?.result ?? null);
  // After a game for fun, the text is still about the one that counted.
  const first = useMemo(() => (over && !counts ? resumeDaily(date, yourName(), load()[date]).game : null), [over, counts, date]);
  // With this day in it, which is written down only after this has been drawn.
  const streak = result && streakOn(withDays(loadPlayed(), { [date]: { moves: [], steps: 0, result } }), date);
  const text = over && result && streak ? shareText(date, result, counts ? game : first, inARow(streak)) : null;
  return (
    <GameTable
      key={run}
      view={getPlayerView(game, YOU)}
      onAction={act}
      error={error}
      seatTags={Object.fromEntries(game.players.filter((p) => p.id !== YOU).map((p) => [p.id, botTag(DAILY_LEVEL)]))}
      record={counts ? { id: `daily-${date}`, against: 'bots', daily: { streak: streak || null } } : null}
      house={[{ label: counts ? 'Daily deal' : 'No score', tips: [about] }]}
      first={[about]}
      menu={{
        title: `${about.title}${counts ? '' : ', without a score'}`,
        ...(counts && !over ? {} : {
          again: { label: 'Play again', title: 'Start this deal again?', message: "The same cards from round 1. It doesn't count, and your result stays." },
          onNewGame: again,
        }),
        onRules: () => onRules('base'),
        onMainMenu: onExit,
        ...(over ? {} : { leaveMessage: counts ? 'Your game is kept. Next time it goes on right here.' : "This game doesn't count, and it can't be continued." }),
        onOpenChange: setPaused,
      }}
      roundOverExtra={
        <button className="primary next-round-btn" autoFocus onClick={() => show({ ...table, daily: nextStep(daily) ?? daily })}>
          Next round: deal {cardsInRound(game.config, game.round + 1)} cards
        </button>
      }
      endNote={
        <div className="daily-end">
          {!counts && <p>This game didn't count.{result && ' Your result for this day:'}</p>}
          {text && <p className="daily-text">{text}</p>}
          {streak && longestText(streak) && <p className="daily-streak">{longestText(streak)}</p>}
        </div>
      }
      gameOverExtra={
        <div className="row center">
          {text && <ShareResult text={text} />}
          {date !== today() && <button className="primary" onClick={() => show(openDay(run + 1))}>Today's deal</button>}
          <button onClick={onBack}>Back to Solo</button>
          <button onClick={again}>Play again without a score</button>
        </div>
      }
    />
  );
}

/** Phones and tablets have a window of their own for sharing. (So has Windows, but there pasting is quicker.) */
const canShare = typeof navigator.share === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches;

/** Shares or copies the text for the group chat, which stands with the results as it will be sent. */
function ShareResult({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  /** The clipboard is blocked: show the text to copy by hand, as the lobby does with its link. */
  const [copyBox, setCopyBox] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopyBox(true);
    }
  };
  const share = async () => {
    try {
      await navigator.share({ text });
    } catch (e) {
      // Closed without sending, or pressed twice: nothing to do. Anything else: this browser can't, so copy.
      if (!(e instanceof DOMException && (e.name === 'AbortError' || e.name === 'InvalidStateError'))) await copy();
    }
  };
  return (
    <>
      <button className="primary daily-send" onClick={canShare ? share : copy}>{copied ? 'Copied!' : canShare ? 'Share result' : 'Copy result'}</button>
      <span className="sr-only" role="status">{copied && 'Copied'}</span>
      {copyBox && (
        <Modal title="Copy your result" onClose={() => setCopyBox(false)}>
          <p className="modal-body">Your browser didn't let us copy it. Select the text and copy it, then send it to your friends.</p>
          <textarea className="daily-by-hand" readOnly rows={text.split('\n').length} value={text} tabIndex={0} data-autofocus onFocus={(e) => e.target.select()} aria-label="Your result" />
          <div className="modal-actions">
            <button className="primary" onClick={() => setCopyBox(false)}>Done</button>
          </div>
        </Modal>
      )}
    </>
  );
}
