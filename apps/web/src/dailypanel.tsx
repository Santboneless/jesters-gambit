// The daily deal on the solo page (D-109), and where its days are kept. Apart from the game itself (daily.tsx), because the
// solo page must not load the table for a panel (D-107).
import { dayLabel, dayToPlay, localDay, readDays, resultText, roundsText } from './daily.ts';
import type { SavedDays } from './daily.ts';
import { storage } from './platform.ts';
import './daily.css';

/** Under a new name since the days have four rounds (D-122): what was saved of a longer game fits no deal any more. */
const KEY = 'jg-daily-4';
storage.remove('jg-daily');
export const load = (): SavedDays => readDays(storage.get(KEY));
export const save = (days: SavedDays) => storage.set(KEY, JSON.stringify(days));
export const today = () => localDay(new Date());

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
          : `The same cards and bots for everybody, once a day: four rounds of ${roundsText(day)}, about 6 minutes.`}
      </p>
      <button className={result ? '' : 'primary'} onClick={onPlay}>
        {result ? <>Today: {resultText(result)}</> : saved?.moves.length ? 'Go on playing' : "Play today's deal"}
      </button>
    </section>
  );
}
