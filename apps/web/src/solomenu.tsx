// The solo page: story mode (the bosses), free play (a normal game against bots), a boss run or the daily deal.
import { bossById } from '@wizard/game-engine';
import type { Card } from '@wizard/game-engine';
import { bossCard, storySoFar } from './story.ts';
import { BossRunPanel } from './bossrunpanel.tsx';
import { CardFan } from './cardfan.tsx';
import { DailyPanel } from './dailypanel.tsx';
import { inCostume } from './art/theme.ts';
import { useKeys } from './keys.ts';

const FREE_CARDS: Card[] = [
  { id: 'fan-knight', kind: 'number', suit: 'spades', rank: 7 },
  { id: 'fan-wizard', kind: 'wizard' },
  { id: 'fan-queen', kind: 'number', suit: 'hearts', rank: 11 },
];

export function SoloMenu({ onStory, onFree, onRun, onDaily, onWeekly, onBack }: { onStory: () => void; onFree: () => void; onRun: () => void; onDaily: () => void; onWeekly: () => void; onBack: () => void }) {
  const { beaten, total, next: upNext, faces, secret } = storySoFar();
  const next = upNext && inCostume(upNext);
  useKeys({ Escape: onBack });
  return (
    <div className="setup setup-wide solo-menu">
      <header className="setup-head">
        <h1>Solo</h1>
        <p className="muted">You against computer players, whenever you like.</p>
      </header>
      <div className="choices">
        <section className="panel choice" aria-labelledby="solo-story">
          <h2 id="solo-story">Story mode</h2>
          <CardFan cards={faces.map(bossCard)} />
          <p>Nine bosses, each with its own tricks, and {inCostume(bossById('jester')).name.replace(/^The /, 'the ')} at the end of the road. Four difficulties.</p>
          <p className="muted small choice-note">{secret ? 'All nine beaten. But someone else is waiting…' : beaten === 0 ? `First up: ${next!.name} ${next!.title}` : next ? `${beaten} of ${total} beaten. Next: ${next.name} ${next.title}` : `All ${total} beaten!`}</p>
          <button className="primary" onClick={onStory}>{beaten === 0 ? 'Start the story' : 'Continue the story'}</button>
        </section>
        <section className="panel choice" aria-labelledby="solo-free">
          <h2 id="solo-free">Free play</h2>
          <CardFan cards={FREE_CARDS} />
          <p>A normal game against bots: you choose how many and how strong.</p>
          <p className="muted small choice-note">Easy, medium or hard. More game modes and options if you like.</p>
          <button className="primary" onClick={onFree}>Set up a game</button>
        </section>
        <BossRunPanel onPlay={onRun} />
        <DailyPanel onPlay={onDaily} onWeekly={onWeekly} />
      </div>
      <div className="row setup-actions"><button onClick={onBack}>Back</button></div>
    </div>
  );
}
