// The two squares of the home page for whoever plays alone (D-207): "Solo" with story mode, free play and the Road, and "Today"
// with the daily deal and the weekly challenge. Every line says how it stands there. Their pages are the words after "#".
import type { ReactNode } from 'react';
import { ROAD_LEVELS } from '@wizard/game-engine';
import { Sprite } from './art/Pixel.tsx';
import { HOME_SIGNS } from './art/homesigns.ts';
import { inCostume, say } from './art/theme.ts';
import { dayLabel, dayToPlay, pointsText, resultText, roundsText } from './daily.ts';
import type { DailyResult } from './daily.ts';
import { dailyStreak, load, loadWeeks } from './dailysaves.ts';
import { LEVEL_NAME } from './levelname.ts';
import { TICK } from './menuicons.ts';
import { TWISTS } from './modes.ts';
import { NewTag } from './modesign.tsx';
import { untilDeal } from './nextdeal.ts';
import { big } from './numbers.ts';
import { bossesText, endlessOpen, loadRuns, scoreText } from './road.ts';
import { waiting } from './savegame.ts';
import { BATTLE, FREE, bossOf } from './savekinds.ts';
import { storySoFar } from './story.ts';
import { inARow, longestText } from './streak.ts';
import { useToday } from './usetoday.ts';
import { mixOf, mixTitle, mondayOf, weekToPlay } from './weekly.ts';

/** A sign, a name, and how it stands: one click. `done`: there is nothing left to do in it today. */
function Way({ sign, to, name, isNew, done, children }: { sign: keyof typeof HOME_SIGNS; to: string; name: string; isNew?: boolean; done?: boolean; children: ReactNode }) {
  return (
    <li>
      <button className={done ? 'done' : ''} onClick={() => (location.hash = to)}>
        <span className="way-sign"><Sprite rows={HOME_SIGNS[sign]} />{done && <Sprite rows={TICK} className="way-tick" label="played" />}</span>
        <span className="way-words"><b>{name}</b>{children}</span>
        {isNew && <NewTag />}
      </button>
    </li>
  );
}

function storyLine(): string {
  const battle = waiting(BATTLE);
  if (battle) return `Your battle waits: ${inCostume(bossOf(battle.from)).name}, round ${battle.state.game.round}`;
  const { beaten, total, next, secret } = storySoFar();
  if (secret) return 'All sixteen beaten. But someone else is waiting…';
  if (!next) return `All ${total} beaten!`;
  const { name, title } = inCostume(next);
  return `${beaten ? 'Next' : 'First up'}: ${name} ${title}`;
}
function roadLine(saved: ReturnType<typeof loadRuns>): string {
  const { run, best } = saved;
  if (run) return `On the way: ${bossesText(run.bosses, run.level)}, ${big(run.life)} life`;
  // The hardest road you have been on says the most.
  const top = ROAD_LEVELS.findLast((d) => best[d]);
  return top ? `Your best on ${LEVEL_NAME[top]}: ${scoreText(best[top]!, top)}` : endlessOpen(saved) ? 'Boss after boss, one life' : 'Up to 15 bosses, one life';
}

export function SoloSquare() {
  const runs = loadRuns();
  const free = waiting(FREE)?.state;
  return (
    <section className="panel choice" aria-labelledby="choice-solo">
      <h2 id="choice-solo">Solo</h2>
      <ul className="ways">
        <Way sign="story" to="story" name="Story mode"><span className="muted">{storyLine()}</span></Way>
        {/* A game that waits stands on the page where one is set up. */}
        <Way sign="round" to={free ? 'free' : 'solo'} name="Free play"><span className="muted">{free ? `Your game waits: round ${free.round} of ${free.config.rounds}` : `Against bots, with ${TWISTS.length} twists to choose from`}</span></Way>
        <Way sign="road" to="road" name="The Road" isNew={!runs.run && !runs.last && !Object.keys(runs.best).length}><span className="muted">{roadLine(runs)}</span></Way>
      </ul>
    </section>
  );
}

/** What has been played says so, and what it was worth; the rest is still to be done. */
const state = (result: DailyResult | undefined, begun: boolean, old: boolean) => (result ? `Played: ${pointsText(result)}` : begun ? 'Begun: go on playing' : old ? 'Still open' : 'Not played yet');

export function TodaySquare() {
  // Drawn again every minute at the latest (usetoday.ts), so what is said about the time stays true.
  const now = useToday();
  const clock = new Date();
  const [days, weeks] = [load(), loadWeeks()];
  const [day, week] = [dayToPlay(days, now), weekToPlay(weeks, now)];
  const [daily, weekly] = [days[day], weeks[week]];
  const streak = dailyStreak();
  const thisWeek = week === mondayOf(now);
  return (
    <section className="panel choice" aria-labelledby="choice-today">
      <h2 id="choice-today">Today <span className="today-date">{dayLabel(now)}</span>{inARow(streak) && <span className="today-streak" title={longestText(streak)}>{inARow(streak)}</span>}</h2>
      <ul className="ways">
        <Way sign="daily" to="daily" name="Daily deal" done={!!daily?.result}>
          <span className="muted way-what">{day === now ? `${roundsText(day)}, the same for everybody` : `The deal of ${dayLabel(day)} isn't finished`}</span>
          <span className="way-state"><b title={daily?.result && resultText(daily.result)}>{state(daily?.result, !!daily?.moves.length, day !== now)}</b> <span>New cards {untilDeal('daily', clock)}</span></span>
        </Way>
        <Way sign="weekly" to="weekly" name="Weekly challenge" done={!!weekly?.result} isNew={!Object.keys(weeks).length}>
          <span className="muted">{!thisWeek && 'Last week: '}{say(mixTitle(mixOf(week)))}</span>
          <span className="way-state"><b title={weekly?.result && resultText(weekly.result)}>{state(weekly?.result, !!weekly?.moves.length, !thisWeek)}</b> <span>New rules {untilDeal('weekly', clock)}</span></span>
        </Way>
      </ul>
    </section>
  );
}
