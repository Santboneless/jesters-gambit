// Per-player projection of the game state. The server sends ONLY this to a client.
// It deliberately omits the seed, the stock order and every other player's hand.

import { clone } from './clone.ts';
import { currentPlayerId, gameWinner, legalPlaysInState } from './game.ts';
import type {
  Card,
  CompletedTrick,
  DuelState,
  GameConfig,
  GameState,
  Phase,
  PlayedCard,
  Player,
  PlayerId,
  RoundResult,
  TrumpState,
} from './types.ts';

export type PublicPlayer = Player & {
  seat: number;
  handCount: number;
  bid: number | null;
  tricksWon: number;
  score: number;
  isDealer: boolean;
};

export type PlayerView = {
  config: GameConfig;
  you: PlayerId | null;
  phase: Phase;
  round: number;
  handSize: number;
  players: PublicPlayer[];
  currentPlayer: PlayerId | null;
  trump: TrumpState;
  currentTrick: PlayedCard[];
  lastTrick: CompletedTrick | null;
  hand: Card[];
  /** Card ids you may play right now (empty when it is not your turn to play). */
  legalCardIds: string[];
  history: RoundResult[];
  /** The tie-break dice duel, if the game ended in a tie for first place. Entirely public. */
  duel: DuelState | null;
  /** Set at game over. */
  winner: PlayerId | null;
};

/** Pass `null` for a spectator view (no private hand). */
export function getPlayerView(state: GameState, viewer: PlayerId | null): PlayerView {
  const toAct = currentPlayerId(state);
  const hand = viewer ? (state.hands[viewer] ?? []) : [];
  const legal =
    viewer && state.phase === 'playing' && toAct === viewer
      ? legalPlaysInState(state, viewer).map((c) => c.id)
      : [];

  return clone({
    config: state.config,
    you: viewer,
    phase: state.phase,
    round: state.round,
    handSize: state.round,
    players: state.players.map((p, seat) => ({
      ...p,
      seat,
      handCount: state.hands[p.id]?.length ?? 0,
      bid: state.bids[p.id] ?? null,
      tricksWon: state.tricksWon[p.id] ?? 0,
      score: state.scores[p.id] ?? 0,
      isDealer: seat === state.dealerIndex,
    })),
    currentPlayer: toAct,
    trump: state.trump,
    currentTrick: state.currentTrick,
    lastTrick: state.completedTricks.at(-1) ?? null,
    hand,
    legalCardIds: legal,
    history: state.history,
    duel: state.duel ?? null,
    winner: gameWinner(state),
  });
}
