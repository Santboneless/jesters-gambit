import type { Card } from '@wizard/game-engine';
import { PixelCard } from './art/PixelCard.tsx';

/** Three cards held like a hand: decoration only. */
export function CardFan({ cards }: { cards: readonly Card[] }) {
  return (
    <div className="card-fan" aria-hidden="true">
      {cards.map((c) => <span key={c.id} className="cardwrap"><PixelCard card={c} /></span>)}
    </div>
  );
}
