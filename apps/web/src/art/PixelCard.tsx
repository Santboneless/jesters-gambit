// Card faces of the pixel card set. Size is 150x216 design px; scale with the CSS `zoom` of a parent.
import { isCrown } from '@wizard/game-engine';
import type { Card } from '@wizard/game-engine';
import type { ReactNode } from 'react';
import { artName, cardURL, hasArt, sceneURL } from './cardart.ts';
import { useBack } from './cover.ts';
import type { BackArt } from './cover.ts';
import { PACKS, useFrame, useLook } from './theme.ts';
import type { LookId } from './theme.ts';
import { EMBLEM, PALETTE, PLACEHOLDER_SPRITE } from './data.ts';
import { CROWN_SIGN } from './crownsign.ts';
import { SUIT_NAME, SuitIcon, Sprite, suitVars } from './Pixel.tsx';

/** Letters on the special cards. The group calls them Z (Zauberer) and N (Narr). */
export const SPECIAL_LETTERS = { wizard: 'Z', jester: 'N' } as const;

export function figureName(rank: number): string {
  return artName({ id: '', kind: 'number', suit: 'hearts', rank }) || `Rank ${rank}`;
}

/** Accessible name, e.g. "Crimson 13, Dragon" or "Sorcerer". */
export function cardName(card: Card): string {
  if (card.kind !== 'number') return artName(card);
  if (isCrown(card)) return `The Crown, the highest trump (${SUIT_NAME[card.suit]})`;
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
export function PixelCard({ card, show, look }: { card: Card; show?: ReactNode; /** Another look than the one worn now. */ look?: LookId }) {
  useLook();
  const special = card.kind !== 'number';
  const name = artName(card, look) || (special ? '' : `Rank ${card.rank}`);
  const art = hasArt(card);
  return (
    <span
      className={`pcard ${special ? card.kind : art ? '' : 'unknown'} ${show ? 'alive' : ''}`}
      style={special ? undefined : suitVars(card.suit)}
      data-tier={special ? undefined : isCrown(card) ? 'mythic' : cardTier(card.rank)}
    >
      {art ? <img className="pc-scene" src={show ? sceneURL(card) : cardURL(card, look)} alt="" draggable={false} /> : <Sprite rows={PLACEHOLDER_SPRITE} className="pc-sprite" />}
      {show}
      {special ? (
        <span className="pc-corner pc-letter tl"><b>{SPECIAL_LETTERS[card.kind]}</b></span>
      ) : (
        <span className="pc-corner tl">{isCrown(card) ? <Sprite rows={CROWN_SIGN} className="pc-crown" /> : <b>{card.rank}</b>}<SuitIcon suit={card.suit} rim="#fffcf2" /></span>
      )}
      <span className={name.length > 10 ? 'pc-name long' : 'pc-name'}>{name}</span>
    </span>
  );
}

/**
 * A small card token: rank and suit, or Z / N. For places where a full card doesn't fit, such as the
 * cards shown on a seat (half-blind: the cards that player can't see).
 */
export function MiniCard({ card }: { card: Card }) {
  useLook();
  const name = cardName(card);
  if (card.kind !== 'number') {
    return <span className={`mcard ${card.kind}`} role="img" aria-label={name} title={name}>{SPECIAL_LETTERS[card.kind]}</span>;
  }
  return (
    <span className="mcard" style={suitVars(card.suit)} role="img" aria-label={name} title={name}>
      {isCrown(card) ? <Sprite rows={CROWN_SIGN} size={16} /> : <b>{card.rank}</b>}
      <SuitIcon suit={card.suit} size={14} />
    </span>
  );
}

/** The same for every card, whatever is on its other side. `art`: another one than the player's choice (null: the theme's own). */
export function CardBack({ art }: { art?: BackArt | null }) {
  const skin = PACKS[useFrame()]?.skin;
  const mine = useBack();
  const own = art === undefined ? mine : art;
  if (own) return <span className="pcard back own"><Sprite rows={own.rows} palette={{ ...PALETTE, ...own.colours }} className="pc-back" /></span>;
  return (
    <span className="pcard back">
      <span className="pc-emblem">{skin ? <Sprite rows={skin.emblem} palette={skin.brass} className="pc-sprite" /> : <Sprite rows={EMBLEM} className="pc-sprite" />}</span>
    </span>
  );
}
