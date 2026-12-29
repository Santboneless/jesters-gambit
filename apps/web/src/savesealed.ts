// Sealed Fate against bots is kept like free play (savegame.ts).
import { applyExtremeAction, chooseExtremeBotMove, createExtremeGame, createRng, extremeCurrentPlayer, getExtremeView } from '@wizard/game-engine';
import type { ExtremeAction, ExtremeConfig, ExtremeState, Player, PlayerId } from '@wizard/game-engine';
import { BOT_DELAY } from '@wizard/shared-types';
import { YOU, seedFrom } from './daily.ts';
import type { Kind, Table } from './savegame.ts';

export type SealedFrom = { players: readonly Player[]; config: ExtremeConfig; seed: number };
export type SealedTable = Table<SealedFrom, ExtremeState>;
const placeOf = (g: ExtremeState, id: PlayerId | null): string => `${g.round}|${g.phase}|${id}|${g.currentTrick.length}|${g.players.map((p) => g.tricksWon[p.id]).join(',')}`;
export const SEALED_GAME: Kind<SealedFrom, ExtremeState> = {
  key: 'jg-sealed',
  deal: ({ players, config, seed }) => createExtremeGame({ players: [...players], config, seed }),
  actor: extremeCurrentPlayer,
  over: (g) => g.phase === 'gameOver',
  apply: (g, id, move) => applyExtremeAction(g, { ...move, ...(id === null ? {} : { playerId: id }) } as ExtremeAction),
  bot: (g, id, dice) => chooseExtremeBotMove(getExtremeView(g, id), createRng(seedFrom(`${dice} ${placeOf(g, id)}`))),
  quick(g, id, rng) {
    const v = getExtremeView(g, id);
    return v.phase === 'playing' ? { type: 'play', cardId: v.legalCardIds[0] } as { type: string } : chooseExtremeBotMove(v, rng);
  },
  tried: 1, // every round has the same number of cards
  place: placeOf,
  wait: (g) => (g.phase !== 'playing' ? BOT_DELAY.bid : g.currentTrick.length === 0 && g.lastTrick ? BOT_DELAY.play + BOT_DELAY.afterTrick : BOT_DELAY.play),
};
export const sealedBegun = (g: ExtremeState): boolean => g.round > 1 || !!g.predicted[YOU] || g.magician === YOU;
