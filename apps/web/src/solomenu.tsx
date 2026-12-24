// The solo page: story mode (the bosses), free play (a normal game against bots) or the daily deal.
import { bossById } from '@wizard/game-engine';
import type { Card } from '@wizard/game-engine';
import { bossCard, storySoFar } from './boss.tsx';
import { DailyPanel } from './daily.tsx';
import { PixelCard } from './art/PixelCard.tsx';
import { inCostume } from './art/theme.ts';
import { useKeys } from './keys.ts';

const FREE_CARDS: Card[] = [
  { id: 'fan-knight', kind: 'number', suit: 'spades', rank: 7 },
  { id: 'fan-wizard', kind: 'wizard' },
  { id: 'fan-queen', kind: 'number', suit: 'hearts', rank: 11 },
];

/** Three cards held like a hand: decoration only. */
export function CardFan({ cards }: { cards: readonly Card[] }) {
  return (
    <div className="card-fan" aria-hidden="true">
      {cards.map((c) => <span key={c.id} className="cardwrap"><PixelCard card={c} /></span>)}
    </div>
  );
}

export function SoloMenu({ onStory, onFree, onDaily, onBack }: { onStory: () => void; onFree: () => void; onDaily: () => void; onBack: () => void }) {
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
        <DailyPanel onPlay={onDaily} />
      </div>
      <div className="row setup-actions"><button onClick={onBack}>Back</button></div>
    </div>
  );
}
