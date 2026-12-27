// The daily deal and the weekly challenge on the solo page (D-109, D-137), a panel for each (D-158). Apart from the game
// itself (daily.tsx), because the solo page must not load the table for a panel (D-107).
import { say } from './art/theme.ts';
import { dayLabel, dayToPlay, pointsText, resultText, roundsText } from './daily.ts';
import { dailyStreak, load, loadWeeks } from './dailysaves.ts';
import { ModeSign, NewTag } from './modesign.tsx';
import { streakText } from './streak.ts';
import { useToday } from './usetoday.ts';
import { WatchButton } from './watch.tsx';
import { mixOf, mixTitle, mondayOf, showsOf, weekToPlay } from './weekly.ts';
import './daily.css';

/** Today's deal or today's result. */
export function DailyPanel({ onPlay }: { onPlay: () => void }) {
  const days = load();
  const now = useToday();
  const day = dayToPlay(days, now);
  const saved = days[day];
  const result = saved?.result;
  const streak = streakText(dailyStreak());
  return (
    <section className="panel choice solo-small" aria-labelledby="solo-daily">
      <header><ModeSign id="daily" /><h2 id="solo-daily">Daily deal <span className="daily-date">{dayLabel(day)}</span></h2></header>
      <p>
        {result ? 'Played! New cards tomorrow.'
          : day !== now ? "Yesterday's game isn't finished yet. Today's deal comes after it."
          : `The same cards and bots for everybody, about 6 minutes: ${roundsText(day)}.`}
        {streak && <span className="daily-streak">{streak}</span>}
      </p>
      <button className={result ? '' : 'primary'} onClick={onPlay} aria-label={result && `Today: ${resultText(result)}`}>
        {result ? `Today: ${pointsText(result)}` : saved?.moves.length ? 'Go on playing' : "Play today's deal"}
      </button>
    </section>
  );
}

/** This week's odd rules, or this week's result. */
export function WeeklyPanel({ onPlay }: { onPlay: () => void }) {
  const weeks = loadWeeks();
  const now = useToday();
  const week = weekToPlay(weeks, now);
  const open = weeks[week];
  const mix = mixOf(week);
  const odd = say(mix.name);
  const show = showsOf(mix)[0];
  return (
    <section className="panel choice solo-small" aria-labelledby="solo-weekly">
      <header><ModeSign id="weekly" /><h2 id="solo-weekly">Weekly challenge{!Object.keys(weeks).length && <> <NewTag /></>}</h2>{show && <WatchButton id={show} of={`what is odd this week: ${odd}`} />}</header>
      <p>
        {open?.result ? 'Played! Other rules on Monday.' : 'One game with odd rules, and only one try.'}{' '}
        {week === mondayOf(now) ? 'This week' : 'Last week, still open'}: <b>{say(mixTitle(mix))}</b>.
      </p>
      <button className={open?.result ? '' : 'primary'} onClick={onPlay} aria-label={open?.result ? `Week: ${resultText(open.result)}` : open?.moves.length ? undefined : `Play this week's challenge: ${odd}`}>
        {open?.result ? `Week: ${pointsText(open.result)}` : open?.moves.length ? 'Weekly: go on' : "Play this week's"}
      </button>
    </section>
  );
}
