// Game configuration and deck presets.
// Original: 3–6 players, 60 cards (4 × 13 + 4 Wizards + 4 Jesters), 60 / P rounds.
// Expanded (experimental, see docs/RULES.md): 7–12 players, 10 rounds, deck from
// the formula in the design notes, or one of the named 12-player presets.

import type { DeckSpec, GameConfig, GameMode, Modifiers, TrumpRule } from './types.ts';

export const ORIGINAL_DECK: DeckSpec = { maxRank: 13, wizards: 4, jesters: 4 };
export const EXPANDED_ROUNDS = 10;

export const ORIGINAL_MIN_PLAYERS = 3;
export const ORIGINAL_MAX_PLAYERS = 6;
export const EXPANDED_MIN_PLAYERS = 7;
export const EXPANDED_MAX_PLAYERS = 12;

export function deckSize(spec: DeckSpec): number {
  return 4 * spec.maxRank + spec.wizards + spec.jesters;
}

/**
 * "Balanced" expanded deck from the design notes (validated only for P = 7..12, H = 10):
 *   S = 4 + ceil((P − 6) / 4)    Wizards = Jesters = S
 *   R = ceil((10P − 2S) / 4)     highest ordinary rank
 */
export function balancedExpandedDeck(playerCount: number): DeckSpec {
  const s = 4 + Math.ceil((playerCount - 6) / 4);
  const r = Math.ceil((EXPANDED_ROUNDS * playerCount - 2 * s) / 4);
  return { maxRank: r, wizards: s, jesters: s };
}

/** Named presets to compare in 12-player playtests (design notes §5). */
export const TWELVE_PLAYER_PRESETS: Record<string, DeckSpec> = {
  balanced: { maxRank: 27, wizards: 6, jesters: 6 },
  proportional: { maxRank: 26, wizards: 8, jesters: 8 },
  conservative: { maxRank: 28, wizards: 4, jesters: 4 },
};

export type ConfigOptions = {
  playerCount: number;
  /** Defaults to "original" for 3–6 players and "expanded" for 7–12. */
  mode?: GameMode;
  /** Expanded mode only: "balanced" (default), "proportional", "conservative" (12 players). */
  preset?: string;
  /** Expanded mode only: explicit deck, overrides the preset. */
  deck?: DeckSpec;
  forbidBidSumEqualsHandSize?: boolean;
  /** Defaults to "leadEachTrick". */
  trumpRule?: TrumpRule;
  /** Defaults to true (house rule). */
  mayTrumpInsteadOfFollowing?: boolean;
  /** Defaults to true (house rule). */
  colourAfterWizardLead?: boolean;
  firstDealer?: number;
  /** Experimental modifiers; all off by default. */
  modifiers?: Partial<Modifiers>;
};

export function createConfig(options: ConfigOptions): GameConfig {
  const { playerCount } = options;
  if (!Number.isInteger(playerCount)) throw new Error('playerCount must be an integer');
  const mode: GameMode =
    options.mode ?? (playerCount <= ORIGINAL_MAX_PLAYERS ? 'original' : 'expanded');

  let deck: DeckSpec;
  let preset: string;
  let rounds: number;

  if (mode === 'original') {
    if (playerCount < ORIGINAL_MIN_PLAYERS || playerCount > ORIGINAL_MAX_PLAYERS) {
      throw new Error(`original mode supports ${ORIGINAL_MIN_PLAYERS}–${ORIGINAL_MAX_PLAYERS} players`);
    }
    if (options.deck || options.preset) throw new Error('original mode uses the fixed 60-card deck');
    deck = ORIGINAL_DECK;
    preset = 'original';
    rounds = deckSize(deck) / playerCount; // 20, 15, 12, 10
  } else {
    if (playerCount < EXPANDED_MIN_PLAYERS || playerCount > EXPANDED_MAX_PLAYERS) {
      throw new Error(`expanded mode supports ${EXPANDED_MIN_PLAYERS}–${EXPANDED_MAX_PLAYERS} players`);
    }
    rounds = EXPANDED_ROUNDS;
    if (options.deck) {
      deck = options.deck;
      preset = 'custom';
    } else {
      preset = options.preset ?? 'balanced';
      if (preset === 'balanced') {
        deck = balancedExpandedDeck(playerCount);
      } else if (playerCount === 12 && TWELVE_PLAYER_PRESETS[preset]) {
        deck = TWELVE_PLAYER_PRESETS[preset] as DeckSpec;
      } else {
        throw new Error(`unknown preset "${preset}" for ${playerCount} players`);
      }
    }
    validateDeck(deck);
    if (deckSize(deck) < playerCount * rounds) {
      throw new Error(`deck of ${deckSize(deck)} cards is too small for ${playerCount} × ${rounds}`);
    }
  }

  if (options.trumpRule !== undefined && options.trumpRule !== 'leadEachTrick' && options.trumpRule !== 'standard') {
    throw new Error('trumpRule must be "leadEachTrick" or "standard"');
  }
  const teams = options.modifiers?.teams ?? false;
  if (teams && playerCount % 2 !== 0) throw new Error('teams need an even number of players');
  const firstDealer = options.firstDealer ?? 0;
  if (!Number.isInteger(firstDealer) || firstDealer < 0 || firstDealer >= playerCount) {
    throw new Error('firstDealer must be a seat index');
  }

  return {
    mode,
    preset,
    playerCount,
    deck,
    deckSize: deckSize(deck),
    rounds,
    forbidBidSumEqualsHandSize: options.forbidBidSumEqualsHandSize ?? false,
    trumpRule: options.trumpRule ?? 'leadEachTrick',
    mayTrumpInsteadOfFollowing: options.mayTrumpInsteadOfFollowing ?? true,
    colourAfterWizardLead: options.colourAfterWizardLead ?? true,
    firstDealer,
    modifiers: {
      halfBlind: options.modifiers?.halfBlind ?? false,
      teams,
      sideBets: options.modifiers?.sideBets ?? false,
      doubleEdge: options.modifiers?.doubleEdge ?? false,
      doubleEdgeOnce: options.modifiers?.doubleEdgeOnce ?? false,
      chaos: options.modifiers?.chaos ?? false,
    },
  };
}

function validateDeck(deck: DeckSpec): void {
  for (const [k, v] of Object.entries(deck)) {
    if (!Number.isInteger(v) || v < 0) throw new Error(`deck.${k} must be a non-negative integer`);
  }
  if (deck.maxRank < 1) throw new Error('deck.maxRank must be at least 1');
}
