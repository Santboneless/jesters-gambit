// The daily deal and the weekly challenge on the solo page (D-109, D-137). Apart from the game itself (daily.tsx), because the
// solo page must not load the table for a panel (D-107).
import { say } from './art/theme.ts';
import { dayLabel, dayToPlay, pointsText, resultText, roundsText } from './daily.ts';
import { dailyStreak, load, loadWeeks, today } from './dailysaves.ts';
import { streakText } from './streak.ts';
import { mixOf, mondayOf, weekToPlay } from './weekly.ts';
import './daily.css';

/** On the solo page: today's deal or today's result, and beside it the same for the week. */
export function DailyPanel({ onPlay, onWeekly }: { onPlay: () => void; onWeekly: () => void }) {
  const days = load();
  const now = today();
  const day = dayToPlay(days, now);
  const saved = days[day];
  const result = saved?.result;
  const streak = streakText(dailyStreak());
  const weeks = loadWeeks();
  const week = weekToPlay(weeks, now);
  const open = weeks[week];
  const odd = say(mixOf(week).name);
  return (
    <section className="panel choice solo-small daily-panel" aria-labelledby="solo-daily">
      <h2 id="solo-daily">Daily deal <span className="daily-date">{dayLabel(day)}</span></h2>
      <p>
        {result ? 'Played! New cards tomorrow.'
          : day !== now ? "Yesterday's game isn't finished yet. Today's deal comes after it."
          : `The same cards and bots for everybody, about 6 minutes: ${roundsText(day)}.`}
        {streak && <span className="daily-streak">{streak}</span>}
        <span>{week === mondayOf(now) ? 'Weekly challenge' : 'Last week, still open'}: {odd}.</span>
      </p>
      <div className="daily-buttons">
        <button className={result ? '' : 'primary'} onClick={onPlay} aria-label={result && `Today: ${resultText(result)}`}>
          {result ? `Today: ${pointsText(result)}` : saved?.moves.length ? 'Go on playing' : "Play today's deal"}
        </button>
        <button className={result && !open?.result ? 'primary' : ''} onClick={onWeekly} aria-label={open?.result ? `This week: ${resultText(open.result)}` : open?.moves.length ? undefined : `This week's challenge: ${odd}`}>
          {open?.result ? `Week: ${pointsText(open.result)}` : open?.moves.length ? 'Weekly: go on' : "This week's"}
        </button>
      </div>
    </section>
  );
}
