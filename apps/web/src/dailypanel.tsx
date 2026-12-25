// The daily deal on the solo page (D-109). Apart from the game itself (daily.tsx), because the solo page must not load the
// table for a panel (D-107).
import { dayLabel, dayToPlay, resultText, roundsText } from './daily.ts';
import { dailyStreak, load, today } from './dailysaves.ts';
import { streakText } from './streak.ts';
import './daily.css';

/** On the solo page: today's deal, or today's result. */
export function DailyPanel({ onPlay }: { onPlay: () => void }) {
  const days = load();
  const now = today();
  const day = dayToPlay(days, now);
  const saved = days[day];
  const result = saved?.result;
  const streak = streakText(dailyStreak());
  return (
    <section className="panel choice solo-small daily-panel" aria-labelledby="solo-daily">
      <h2 id="solo-daily">Daily deal <span className="daily-date">{dayLabel(day)}</span></h2>
      <p>
        {result ? 'You have played it. You can play it again without a score; there are new cards tomorrow.'
          : day !== now ? "Yesterday's game isn't finished yet. Today's deal comes after it."
          : `The same cards and bots for everybody, once a day: four rounds of ${roundsText(day)}, about 6 minutes.`}
        {streak && <span className="daily-streak">{streak}</span>}
      </p>
      <button className={result ? '' : 'primary'} onClick={onPlay}>
        {result ? <>Today: {resultText(result)}</> : saved?.moves.length ? 'Go on playing' : "Play today's deal"}
      </button>
    </section>
  );
}
