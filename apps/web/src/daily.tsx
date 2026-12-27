// The daily deal (D-109) and the weekly challenge (D-137) on the screen: the table, and the result to share. Their panel on the
// solo page: dailypanel.tsx. How a deal comes from the date and what is kept of it: daily.ts, weekly.ts, dailysaves.ts.
import { useEffect, useMemo, useState } from 'react';
import { cardsInRound, currentPlayerId, gameWinner, getPlayerView } from '@wizard/game-engine';
import { MAX_NAME_LENGTH, awaitsMove, botDelay, turnKey } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import type { OpenRules } from './howto.tsx';
import { botTag } from './bots.tsx';
import { loadName } from './connection.ts';
import { DAILY_LEVEL, YOU, dayLabel, dayToPlay, newDaily, nextStep, resultOf, resumeDaily, roundsText, withGame, yourMove } from './daily.ts';
import type { Daily } from './daily.ts';
import { load, loadPlayed, loadWeeks, save, saveWeeks, today } from './dailysaves.ts';
import { TipList, ruleBadges } from './ruletips.tsx';
import type { RuleTip } from './ruletips.tsx';
import { keptWords } from './kept.ts';
import { desktop } from './platform.ts';
import { linkFrom, shareText } from './sharetext.ts';
import { inARow, longestText, streakOn, withDays } from './streak.ts';
import { say } from './art/theme.ts';
import { useStats } from './stats.ts';
import { useToday } from './usetoday.ts';
import { mixOf, mixTitle, mondayOf, newWeekly, resumeWeekly, showsOf, weekCards, weekLabel, weekToPlay } from './weekly.ts';
import { Modal } from './dialog.tsx';
import { twist } from './modes.ts';
import { WatchButton } from './watch.tsx';
import { SoloEmotes } from './soloemotes.tsx';
import { GameTable } from './table.tsx';
import './daily.css';

const yourName = () => loadName().trim().slice(0, MAX_NAME_LENGTH) || 'You';

/** What a day and a week do differently. `now`: the deal of today; `up`: the one to play, which may still be the last one. */
const DEALS = {
  daily: {
    load, save, now: today, up: () => dayToPlay(load(), today()), fresh: newDaily, resume: resumeDaily,
    name: 'Daily deal', span: 'day', label: dayLabel, cards: roundsText, next: "Today's deal",
  },
  weekly: {
    load: loadWeeks, save: saveWeeks, now: () => mondayOf(today()), up: () => weekToPlay(loadWeeks(), today()), fresh: newWeekly, resume: resumeWeekly,
    name: 'Weekly challenge', span: 'week', label: weekLabel, cards: weekCards, next: "This week's challenge",
  },
} as const;
export type DealKind = keyof typeof DEALS;

/** `counts`: the game of the day or the week, saved after every move. Otherwise it is only for fun. */
type Table = { kind: DealKind; daily: Daily; counts: boolean; run: number };

/** The game as it was left; a finished one shows its result again. */
function openDeal(kind: DealKind, run: number): Table {
  const deal = DEALS[kind];
  const date = deal.up();
  const saved = deal.load()[date];
  const daily = deal.resume(date, yourName(), saved);
  // Has a result, but its moves can't be read any more: nothing to score a second time.
  if (saved?.result && daily.game.phase !== 'gameOver') return forFun(kind, date, run);
  return { kind, daily, counts: true, run };
}
const forFun = (kind: DealKind, date: string, run: number): Table => ({ kind, daily: DEALS[kind].fresh(date, yourName()), counts: false, run });

/** The same deal played further in another window: that is the game that counts, so nobody can look at the cards there first. */
function further({ kind, daily, counts }: Table): Daily | null {
  const saved = counts ? DEALS[kind].load()[daily.date] : undefined;
  if (!saved || saved.moves.length <= daily.moves.length) return null;
  // Only if it really gets further: a saved move that isn't possible any more would bring us back here for ever.
  const there = DEALS[kind].resume(daily.date, yourName(), saved);
  return there.moves.length > daily.moves.length ? there : null;
}

export function DailyMode({ kind, onExit, onBack, onRules }: { kind: DealKind; onExit: () => void; onBack: () => void; onRules: OpenRules }) {
  const deal = DEALS[kind];
  useToday(); // results that stay open over midnight get their button for the new deal
  const [table, setTable] = useState(() => openDeal(kind, 0));
  const [error, setError] = useState<string | null>(null);
  /** The bots wait while the menu is open. */
  const [paused, setPaused] = useState(false);
  /** The odd rules of the week, before your first move. The bots wait for that, too. */
  const [reading, setReading] = useState(() => kind === 'weekly' && table.counts && !table.daily.moves.length);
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
    else deal.save(withGame(deal.load(), daily));
  }, [table]); // eslint-disable-line react-hooks/exhaustive-deps

  // For your statistics (D-110) the day is one game, however often its page is opened; playing it again adds nothing.
  useStats(counts ? { id: `${kind}-${date}`, against: 'bots', you: YOU, config: game.config, history: game.history, won: over ? gameWinner(game) === YOU : null } : null);

  // The bots move after a short, readable pause (as in free play).
  const key = turnKey(game, currentPlayerId(game));
  useEffect(() => {
    if (paused || reading || !awaitsMove(game) || currentPlayerId(game) === YOU) return;
    const t = setTimeout(() => setTable((now) => ({ ...now, daily: nextStep(now.daily) ?? now.daily })), botDelay(game));
    return () => clearTimeout(t);
  }, [key, paused, reading, run]); // eslint-disable-line react-hooks/exhaustive-deps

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
  /** After last week's game, this week's; after yesterday's, today's. */
  const next = () => {
    show(openDeal(kind, run + 1));
    setReading(kind === 'weekly');
  };
  const again = () => show(forFun(kind, date, run + 1));

  const odd = kind === 'weekly' ? mixOf(date) : null;
  const about: RuleTip = {
    title: `${deal.name}, ${deal.label(date)}`,
    points: [
      odd ? 'Everybody gets the same cards against the same bots this week, and the same odd rules.' : 'Everybody gets the same cards against the same bots on this day.',
      odd ? `Five rounds of ${deal.cards(date)}.` : `Four rounds of ${deal.cards(date)}. The mix comes from the date.`,
      counts ? 'This game counts, once. If you leave, it goes on where you left it.' : `This game doesn't count: you have your result for this ${deal.span}.`,
    ],
  };
  const extra = odd?.extra ?? [];
  const shows = odd ? showsOf(odd) : [];
  const view = getPlayerView(game, YOU);
  const result = counts ? (over ? resultOf(game) : null) : (deal.load()[date]?.result ?? null);
  // After a game for fun, the text is still about the one that counted.
  const first = useMemo(() => (over && !counts ? deal.resume(date, yourName(), deal.load()[date]).game : null), [over, counts, date]); // eslint-disable-line react-hooks/exhaustive-deps
  // With this day in it, which is written down only after this has been drawn.
  const streak = kind === 'daily' && result && streakOn(withDays(loadPlayed(), { [date]: { moves: [], steps: 0, result } }), date);
  const text = over && result ? shareText(date, result, counts ? game : first, streak ? inARow(streak) : '', desktop ? null : linkFrom(location), odd ? `${deal.label(date)}\n${mixTitle(odd)}` : undefined) : null;
  return (
    <>
    <GameTable
      key={run}
      view={view}
      onAction={act}
      error={error}
      seatTags={Object.fromEntries(game.players.filter((p) => p.id !== YOU).map((p) => [p.id, botTag(DAILY_LEVEL)]))}
      record={counts ? { id: `${kind}-${date}`, against: 'bots', ...(kind === 'daily' ? { daily: { streak: streak || null } } : { weekly: true }) } : null}
      house={[{ label: !counts ? 'No score' : odd ? 'Weekly' : deal.name, tips: [about] }, ...extra.map((tip) => ({ label: tip.title, tips: [tip] }))]}
      first={[about, ...extra]}
      menu={{
        title: `${about.title}${counts ? '' : ', without a score'}`,
        ...(counts && !over ? {} : {
          again: { label: 'Play again', title: 'Start this deal again?', message: "The same cards from round 1. It doesn't count, and your result stays." },
          onNewGame: again,
        }),
        onRules: () => onRules('glance'),
        onMainMenu: onExit,
        ...(over ? {} : { leaveMessage: counts ? keptWords('game') : "This game doesn't count, and it can't be continued." }),
        onOpenChange: setPaused,
        beside: { label: 'Emotes', button: <SoloEmotes players={game.players} you={YOU} /> },
      }}
      roundOverExtra={
        <button className="primary next-round-btn" autoFocus onClick={() => show({ ...table, daily: nextStep(daily) ?? daily })}>
          Next round: deal {cardsInRound(game.config, game.round + 1)} cards
        </button>
      }
      endNote={
        <div className="daily-end">
          {!counts && <p>This game didn't count.{result && ` Your result for this ${deal.span}:`}</p>}
          {text && <p className="daily-text">{text}</p>}
          {streak && longestText(streak) && <p className="daily-streak">{longestText(streak)}</p>}
        </div>
      }
      gameOverExtra={
        <div className="row center">
          {text && <ShareResult text={text} />}
          {date !== deal.now() && <button className="primary" onClick={next}>{deal.next}</button>}
          <button onClick={onBack}>Back to Solo</button>
          <button onClick={again}>Play again without a score</button>
        </div>
      }
    />
    {reading && (
      <Modal title={deal.name} className="odd-rules" onClose={() => setReading(false)}>
        <p>The same cards and bots for everybody from {deal.label(date)}, and rules that are a little odd. It counts once. If you leave, it goes on where you left it.</p>
        <TipList tips={[...extra, ...ruleBadges(view).flatMap((b) => b.tips)]} />
        {shows.length > 0 && <div className="row center">{shows.map((id) => <WatchButton key={id} id={id}>Watch: {twist(id)!.name}</WatchButton>)}</div>}
        <div className="modal-actions"><button className="primary" data-autofocus onClick={() => setReading(false)}>Let's play</button></div>
      </Modal>
    )}
    </>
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
