// The daily deal (D-109) on the screen: its panel on the solo page, the table, and the result to copy. How the deal comes
// from the date and what is kept of it: daily.ts.
import { useEffect, useState } from 'react';
import { currentPlayerId, getPlayerView } from '@wizard/game-engine';
import { MAX_NAME_LENGTH, awaitsMove, botDelay, turnKey } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import type { OpenRules } from './rules.tsx';
import { botTag } from './bots.tsx';
import { loadName } from './connection.ts';
import { DAILY_LEVEL, YOU, dayLabel, dayToPlay, localDay, newDaily, nextStep, readDays, resultLine, resultOf, resultText, resumeDaily, withGame, yourMove } from './daily.ts';
import type { Daily } from './daily.ts';
import { Modal } from './dialog.tsx';
import { storage } from './platform.ts';
import { GameTable } from './table.tsx';
import './daily.css';

const KEY = 'jg-daily';
const load = () => readDays(storage.get(KEY));
const today = () => localDay(new Date());
const yourName = () => loadName().trim().slice(0, MAX_NAME_LENGTH) || 'You';

/** On the solo page: today's deal, or today's result. */
export function DailyPanel({ onPlay }: { onPlay: () => void }) {
  const days = load();
  const now = today();
  const day = dayToPlay(days, now);
  const saved = days[day];
  const result = saved?.result;
  return (
    <section className="panel choice daily-panel" aria-labelledby="solo-daily">
      <h2 id="solo-daily">Daily deal <span className="daily-date">{dayLabel(day)}</span></h2>
      <p>
        {result ? 'You have played it. You can play it again without a score; there are new cards tomorrow.'
          : day !== now ? "Yesterday's game isn't finished yet. Today's deal comes after it."
          : 'The same cards against the same bots for everybody, 9 rounds. It counts once a day.'}
      </p>
      <button className={result ? '' : 'primary'} onClick={onPlay}>
        {result ? <>Today: {resultText(result)}</> : saved?.moves.length ? 'Go on playing' : "Play today's deal"}
      </button>
    </section>
  );
}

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
    else storage.set(KEY, JSON.stringify(withGame(load(), daily)));
  }, [table]); // eslint-disable-line react-hooks/exhaustive-deps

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
      counts ? 'This game counts, once. If you leave, it goes on where you left it.' : "This game doesn't count: you have your result for this day.",
    ],
  };
  const result = counts ? (over ? resultOf(game) : null) : (load()[date]?.result ?? null);
  return (
    <GameTable
      key={run}
      view={getPlayerView(game, YOU)}
      onAction={act}
      error={error}
      seatTags={Object.fromEntries(game.players.filter((p) => p.id !== YOU).map((p) => [p.id, botTag(DAILY_LEVEL)]))}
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
          Next round: deal {game.round + 1} cards
        </button>
      }
      gameOverExtra={
        <div className="daily-end">
          {!counts && <p>This game didn't count.{result && ' Your result for this day:'}</p>}
          {result && <CopyResult line={resultLine(date, result)} />}
          <div className="row center">
            {date !== today() && <button className="primary" onClick={() => show(openDay(run + 1))}>Today's deal</button>}
            <button onClick={again}>Play again without a score</button>
            <button onClick={onBack}>Back to Solo</button>
          </div>
        </div>
      }
    />
  );
}

/** The line for the group chat, and a button that copies it. */
function CopyResult({ line }: { line: string }) {
  const [copied, setCopied] = useState(false);
  /** The clipboard is blocked: show the line to copy by hand, as the lobby does with its link. */
  const [copyBox, setCopyBox] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(line);
      setCopied(true);
    } catch {
      setCopyBox(true);
    }
  };
  return (
    <div className="daily-copy">
      <p className="daily-line">{line}</p>
      <button className="primary" onClick={copy}>{copied ? 'Copied!' : 'Copy result'}</button>
      {copyBox && (
        <Modal title="Copy your result" onClose={() => setCopyBox(false)}>
          <p className="modal-body">Your browser didn't let us copy it. Select the line and copy it, then send it to your friends.</p>
          <input readOnly value={line} data-autofocus onFocus={(e) => e.target.select()} aria-label="Your result" />
          <div className="modal-actions">
            <button className="primary" onClick={() => setCopyBox(false)}>Done</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
