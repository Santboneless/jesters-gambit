// Per-player projection of the game state. The server sends ONLY this to a client.
// It deliberately omits the seed, the stock order and every other player's hand.

import { clone } from './clone.ts';
import { cardsInRound, tricksInRound } from './config.ts';
import { currentPlayerId, gameWinner, legalPlaysInState, modifiersNow, teamOfSeat, teamTotals, winningTeam } from './game.ts';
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
  AdjustState,
  RoundResult,
  SideBet,
  TrumpState,
  WildRule,
} from './types.ts';

export type PublicPlayer = Player & {
  seat: number;
  handCount: number;
  bid: number | null;
  tricksWon: number;
  score: number;
  isDealer: boolean;
  /** Teams (EX6): team number (0, 1, …); null when teams are off. */
  team: number | null;
  /** The bid this player is playing for: their own, or under chaos (EX8) the bid that came with their cards. */
  playBid: number | null;
  /** Chaos (EX8): whose cards this player holds, once the hands have passed. */
  holdsHandOf: PlayerId | null;
};

export type PlayerView = {
  /** The classic game (Sealed Fate views say `kind: 'extreme'`). */
  kind: 'classic';
  /** With the modifiers that count this round (the Jester's wheel adds one). */
  config: GameConfig;
  /** The Jester's wheel (EX9): this round's special rule. */
  wild: WildRule | null;
  you: PlayerId | null;
  phase: Phase;
  round: number;
  /** The cards everybody got this round. Not always as many as the round's number (GameConfig.hands). */
  handSize: number;
  /** The tricks there are to win this round: the highest bid. As many as cards, or half as many with stacked decks (EX10). */
  tricks: number;
  players: PublicPlayer[];
  currentPlayer: PlayerId | null;
  trump: TrumpState;
  currentTrick: PlayedCard[];
  lastTrick: CompletedTrick | null;
  /** Your cards. Half-blind: only the ones you can see; the others are counted in `hiddenCount`. */
  hand: Card[];
  /** Half-blind (EX4): how many of your cards are face down for you (0 when the modifier is off or after bidding). */
  hiddenCount: number;
  /** Half-blind (EX4): the other players' hidden cards, which you can see while they can't. */
  othersHidden: Record<PlayerId, Card[]>;
  /** Side bets (EX5): your own side bet this round (the others' stay secret until the round result). */
  mySideBet: SideBet | null;
  /** Double-edged sword (EX7): the bids as placed, and the changes so far (public). */
  originalBids: Record<PlayerId, number>;
  adjust: AdjustState | null;
  /** Card ids you may play right now (empty when it is not your turn to play). */
  legalCardIds: string[];
  history: RoundResult[];
  /** The coin for a tie for first place, if the game ended in one. Entirely public. */
  duel: DuelState | null;
  /** Set at game over. */
  winner: PlayerId | null;
  /** Teams (EX6): each team's total score by team number, and the winning team at game over. */
  teamScores: number[] | null;
  winnerTeam: number | null;
};

/** Pass `null` for a spectator view (no private hand). */
export function getPlayerView(state: GameState, viewer: PlayerId | null): PlayerView {
  const toAct = currentPlayerId(state);
  const teams = !!state.config.modifiers?.teams;
  const hidden = state.hidden ?? {};
  const mine = new Set(viewer ? (hidden[viewer] ?? []) : []);
  const fullHand = viewer ? (state.hands[viewer] ?? []) : [];
  const hand = fullHand.filter((c) => !mine.has(c.id));
  const othersHidden: Record<PlayerId, Card[]> = {};
  if (viewer) {
    for (const p of state.players) {
      if (p.id === viewer || !hidden[p.id]?.length) continue;
      const ids = new Set(hidden[p.id]);
      othersHidden[p.id] = (state.hands[p.id] ?? []).filter((c) => ids.has(c.id));
    }
  }
  const legal =
    viewer && state.phase === 'playing' && toAct === viewer
      ? legalPlaysInState(state, viewer).map((c) => c.id)
      : [];

  return clone({
    kind: 'classic' as const,
    config: { ...state.config, modifiers: modifiersNow(state) },
    wild: state.wild ?? null,
    you: viewer,
    phase: state.phase,
    round: state.round,
    handSize: cardsInRound(state.config, state.round),
    tricks: tricksInRound(state.config, state.round),
    players: state.players.map((p, seat) => ({
      ...p,
      seat,
      handCount: state.hands[p.id]?.length ?? 0,
      bid: state.bids[p.id] ?? null,
      tricksWon: state.tricksWon[p.id] ?? 0,
      score: state.scores[p.id] ?? 0,
      isDealer: seat === state.dealerIndex,
      team: teams ? teamOfSeat(seat, state.players.length) : null,
      playBid: state.bids[state.handFrom?.[p.id] ?? p.id] ?? null,
      holdsHandOf: state.handFrom?.[p.id] ?? null,
    })),
    currentPlayer: toAct,
    trump: state.trump,
    currentTrick: state.currentTrick,
    lastTrick: state.completedTricks.at(-1) ?? null,
    hand,
    hiddenCount: fullHand.length - hand.length,
    othersHidden,
    mySideBet: (viewer && state.sideBets?.[viewer]) || null,
    originalBids: state.originalBids ?? {},
    adjust: state.adjust ?? null,
    legalCardIds: legal,
    history: state.history,
    duel: state.duel ?? null,
    winner: gameWinner(state),
    teamScores: teams ? teamTotals(state) : null,
    winnerTeam: winningTeam(state),
  });
}
