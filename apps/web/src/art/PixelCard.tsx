// Card faces of the pixel card set. Size is 150x216 design px; scale with the CSS `zoom` of a parent.
import type { Card } from '@wizard/game-engine';
import type { ReactNode } from 'react';
import { cardURL, hasArt, sceneURL } from './cardart.ts';
import { CARDS } from './cards.ts';
import { EMBLEM, PLACEHOLDER_SPRITE } from './data.ts';
import { SUIT_NAME, SuitIcon, Sprite, suitVars } from './Pixel.tsx';

/** Letters on the special cards. The group calls them Z (Zauberer) and N (Narr). */
export const SPECIAL_LETTERS = { wizard: 'Z', jester: 'N' } as const;

export function figureName(rank: number): string {
  return CARDS[rank]?.name ?? `Rank ${rank}`;
}

/** Accessible name, e.g. "Crimson 13, Dragon" or "Wizard". */
export function cardName(card: Card): string {
  if (card.kind === 'wizard') return 'Wizard';
  if (card.kind === 'jester') return 'Jester';
  return `${SUIT_NAME[card.suit]} ${card.rank}, ${figureName(card.rank)}`;
}

/** Frame tier of the high cards (D-055): 14–19 legendary, 20–25 mythic, 26–30 divine; none below. */
export function cardTier(rank: number): 'legendary' | 'mythic' | 'divine' | undefined {
  return rank >= 26 ? 'divine' : rank >= 20 ? 'mythic' : rank >= 14 ? 'legendary' : undefined;
}

/**
 * A card face: the character in its scene fills the card (D-061), the number hangs on a pennant in the suit's
 * colour, the name is on a ribbon. `show`: the character is out of the card (LivingCard), only the scene is left.
 */
export function PixelCard({ card, show }: { card: Card; show?: ReactNode }) {
  const special = card.kind !== 'number';
  const art = hasArt(card);
  return (
    <span
      className={`pcard ${special ? card.kind : art ? '' : 'unknown'} ${show ? 'alive' : ''}`}
      style={special ? undefined : suitVars(card.suit)}
      data-tier={special ? undefined : cardTier(card.rank)}
    >
      {art ? <img className="pc-scene" src={show ? sceneURL(card) : cardURL(card)} alt="" draggable={false} /> : <Sprite rows={PLACEHOLDER_SPRITE} className="pc-sprite" />}
      {show}
      {special ? (
        <span className="pc-corner pc-letter tl"><b>{SPECIAL_LETTERS[card.kind]}</b></span>
      ) : (
        <span className="pc-corner tl"><b>{card.rank}</b><SuitIcon suit={card.suit} /></span>
      )}
      <span className="pc-name">{card.kind === 'wizard' ? 'Wizard' : card.kind === 'jester' ? 'Jester' : figureName(card.rank)}</span>
    </span>
  );
}

/**
 * A small card token: rank and suit, or Z / N. For places where a full card doesn't fit, such as the
 * cards shown on a seat (half-blind: the cards that player can't see).
 */
export function MiniCard({ card }: { card: Card }) {
  const name = cardName(card);
  if (card.kind !== 'number') {
    return <span className={`mcard ${card.kind}`} role="img" aria-label={name} title={name}>{SPECIAL_LETTERS[card.kind]}</span>;
  }
  return (
    <span className="mcard" style={suitVars(card.suit)} role="img" aria-label={name} title={name}>
      <b>{card.rank}</b>
      <SuitIcon suit={card.suit} size={14} />
    </span>
  );
}

export function CardBack() {
  return (
    <span className="pcard back">
      <span className="pc-emblem"><Sprite rows={EMBLEM} className="pc-sprite" /></span>
    </span>
  );
}
