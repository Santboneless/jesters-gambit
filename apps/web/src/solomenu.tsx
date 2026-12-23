// The solo page: story mode (the bosses) or free play (a normal game against bots).
import type { Card } from '@wizard/game-engine';
import { bossCard, storySoFar } from './boss.tsx';
import { PixelCard } from './art/PixelCard.tsx';
import type { LookId } from './art/theme.ts';

const FREE_CARDS: Card[] = [
  { id: 'fan-knight', kind: 'number', suit: 'spades', rank: 7 },
  { id: 'fan-wizard', kind: 'wizard' },
  { id: 'fan-queen', kind: 'number', suit: 'hearts', rank: 11 },
];

/** Three cards held like a hand: decoration only. */
export function CardFan({ cards, look }: { cards: readonly Card[]; look?: LookId }) {
  return (
    <div className="card-fan" aria-hidden="true">
      {cards.map((c) => <span key={c.id} className="cardwrap"><PixelCard card={c} look={look} /></span>)}
    </div>
  );
}

export function SoloMenu({ onStory, onFree, onBack }: { onStory: () => void; onFree: () => void; onBack: () => void }) {
  const { beaten, total, next, faces, secret } = storySoFar();
  return (
    <div className="setup setup-wide solo-menu">
      <header className="setup-head">
        <h1>Solo</h1>
        <p className="muted">You against computer players, right here in your browser.</p>
      </header>
      <div className="choices">
        <section className="panel choice" aria-labelledby="solo-story">
          <h2 id="solo-story">Story mode</h2>
          <CardFan cards={faces.map(bossCard)} look="medieval" />
          <p>Nine bosses, each with its own tricks, and the Jester at the end of the road. Four difficulties.</p>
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
      </div>
      <div className="row setup-actions"><button onClick={onBack}>Back</button></div>
    </div>
  );
}
