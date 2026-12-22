// Card faces of the pixel card set. Size is 150x216 design px; scale with the CSS `zoom` of a parent.
import type { Card } from '@wizard/game-engine';
import { EMBLEM, FIGURES, JESTER_SPRITE, PLACEHOLDER_SPRITE, WIZARD_SPRITE } from './data.ts';
import { SUIT_NAME, SuitIcon, Sprite, suitVars } from './Pixel.tsx';

/** Letters on the special cards. The group calls them Z (Zauberer) and N (Narr). */
export const SPECIAL_LETTERS = { wizard: 'Z', jester: 'N' } as const;

export function figureName(rank: number): string {
  return FIGURES[rank]?.name ?? `Rank ${rank}`;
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

export function PixelCard({ card }: { card: Card }) {
  if (card.kind === 'wizard') {
    return (
      <span className="pcard wizard">
        <span className="pc-letter tl">{SPECIAL_LETTERS.wizard}</span>
        <span className="pc-art"><Sprite rows={WIZARD_SPRITE} className="pc-sprite" /></span>
        <span className="pc-name">Wizard</span>
        <span className="pc-letter br">{SPECIAL_LETTERS.wizard}</span>
      </span>
    );
  }
  if (card.kind === 'jester') {
    return (
      <span className="pcard jester">
        <span className="pc-letter tl">{SPECIAL_LETTERS.jester}</span>
        <span className="pc-art"><Sprite rows={JESTER_SPRITE} className="pc-sprite" /></span>
        <span className="pc-name">Jester</span>
        <span className="pc-letter br">{SPECIAL_LETTERS.jester}</span>
      </span>
    );
  }
  const fig = FIGURES[card.rank];
  return (
    <span className={`pcard ${fig ? '' : 'unknown'}`} style={suitVars(card.suit)} data-tier={cardTier(card.rank)}>
      <span className="pc-corner tl"><b>{card.rank}</b><SuitIcon suit={card.suit} /></span>
      <span className="pc-art"><Sprite rows={fig?.rows ?? PLACEHOLDER_SPRITE} className="pc-sprite" /></span>
      <span className="pc-name">{fig?.name ?? `Rank ${card.rank}`}</span>
      <span className="pc-corner br"><b>{card.rank}</b><SuitIcon suit={card.suit} /></span>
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
      <SuitIcon suit={card.suit} size={12} />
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
