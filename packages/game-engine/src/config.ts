// Game configuration and deck presets.
// Original: 3–6 players, 60 cards (4 × 13 + 4 Sorcerers + 4 Jesters), 60 / P rounds.
// Expanded (experimental, see docs/RULES.md): 7–12 players, 10 rounds, deck from
// the formula in the design notes, or one of the named 12-player presets.

import { deckSuits } from './deck.ts';
import { EXTRA_SUITS } from './types.ts';
import type { DeckSpec, ExtraSuit, GameConfig, GameMode, Modifiers, TrumpRule } from './types.ts';

export const ORIGINAL_DECK: DeckSpec = { maxRank: 13, wizards: 4, jesters: 4 };
export const EXPANDED_ROUNDS = 10;
/** No game has more rounds (and so no hand more cards) than this. */
export const MAX_ROUNDS = 20;
/** Stacked decks (EX10): how many decks there can be, and how many cards everybody plays to a trick. */
export const STACKED_DECKS = [2, 3] as const;
export const CARDS_PER_TRICK = 2;
/** Stacked decks have at most this many Sorcerers, and as many Jesters, however many decks there are (D-192). */
export const STACKED_SPECIALS = 4;

export const ORIGINAL_MIN_PLAYERS = 3;
export const ORIGINAL_MAX_PLAYERS = 6;
export const EXPANDED_MIN_PLAYERS = 7;
export const EXPANDED_MAX_PLAYERS = 12;

export function deckSize(spec: DeckSpec): number {
  return deckSuits(spec).length * spec.maxRank * (spec.decks ?? 1) + spec.wizards + spec.jesters;
}

/** Cards per colour (EX3): the host may choose from … to …. */
export const MIN_CARDS_PER_COLOUR = 5;
export const MAX_CARDS_PER_COLOUR = 30;

/**
 * "Balanced" expanded deck from the design notes (validated only for P = 7..12, H = 10):
 *   S = 4 + ceil((P − 6) / 4)    Sorcerers = Jesters = S
 *   R = ceil((10P − 2S) / C)     highest ordinary rank, C = number of colours (4, or more with EX2)
 */
export function balancedExpandedDeck(playerCount: number, colours = 4): DeckSpec {
  const s = 4 + Math.ceil((playerCount - 6) / 4);
  const r = Math.ceil((EXPANDED_ROUNDS * playerCount - 2 * s) / colours);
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
  /** Extra colours (EX2): white and/or black, added to the deck. */
  extraSuits?: ExtraSuit[];
  /** Cards per colour (EX3): ranks 1 … n in every colour instead of the mode's default. */
  cardsPerColour?: number;
  /** Original mode: this many Sorcerers in the deck instead of 4 (a boss's house rule, D-075). */
  wizards?: number;
  /** With the modifier `stacked` (EX10): 2 (default) or 3 decks in one. */
  decks?: number;
  /** Fewer rounds than the deck allows (default: all of them). */
  rounds?: number;
  /** Instead of `rounds`: how many tricks each round has, in this order, and so how many cards it deals (stacked decks: twice as many). */
  hands?: readonly number[];
};

/** How many cards everybody plays to a trick: one, or two with stacked decks (EX10). */
export const cardsPerTrick = (config: { modifiers?: Partial<Modifiers> | undefined }): number => (config.modifiers?.stacked ? CARDS_PER_TRICK : 1);
/** How many tricks there are to win in this round: the highest bid. */
export const tricksInRound = (config: Pick<GameConfig, 'hands'>, round: number): number => config.hands?.[round - 1] ?? round;
/** How many cards every player gets in this round. */
export const cardsInRound = (config: Pick<GameConfig, 'hands' | 'modifiers'>, round: number): number => tricksInRound(config, round) * cardsPerTrick(config);

/** The rounds a game may have: how many it gets by default, and the most the host may choose. */
export function roundLimits(options: Omit<ConfigOptions, 'rounds'>): { standard: number; most: number } {
  const c = createConfig(options);
  return { standard: c.rounds, most: Math.floor(Math.min(MAX_ROUNDS, Math.floor(c.deckSize / c.playerCount)) / cardsPerTrick(c)) };
}

export function createConfig(options: ConfigOptions): GameConfig {
  const { playerCount } = options;
  if (!Number.isInteger(playerCount)) throw new Error('playerCount must be an integer');
  const mode: GameMode =
    options.mode ?? (playerCount <= ORIGINAL_MAX_PLAYERS ? 'original' : 'expanded');

  let deck: DeckSpec;
  let preset: string;
  let rounds: number;

  // Extra colours (EX2) and cards per colour (EX3) change the deck; only then may original mode use another deck.
  const extra = options.extraSuits ?? [];
  if (extra.some((s) => !(EXTRA_SUITS as readonly string[]).includes(s)) || new Set(extra).size !== extra.length) {
    throw new Error('extra colours must be "white" and/or "black"');
  }
  const cpc = options.cardsPerColour;
  if (cpc !== undefined && (!Number.isInteger(cpc) || cpc < MIN_CARDS_PER_COLOUR || cpc > MAX_CARDS_PER_COLOUR)) {
    throw new Error(`cards per colour must be a whole number from ${MIN_CARDS_PER_COLOUR} to ${MAX_CARDS_PER_COLOUR}`);
  }
  // Stacked decks (EX10): every coloured card several times. Everybody needs two cards for every trick.
  const stacked = options.modifiers?.stacked ?? false;
  const decks = stacked ? (options.decks ?? STACKED_DECKS[0]) : 1;
  if (stacked && !(STACKED_DECKS as readonly number[]).includes(decks)) throw new Error('stacked decks are 2 or 3 decks');
  const perTrick = stacked ? CARDS_PER_TRICK : 1;
  const customDeck = extra.length > 0 || cpc !== undefined || options.wizards !== undefined;
  const withExtras = (d: DeckSpec): DeckSpec => ({ ...d, ...(extra.length ? { extraSuits: [...extra] } : {}), ...(stacked ? { decks, wizards: Math.min(d.wizards, STACKED_SPECIALS), jesters: Math.min(d.jesters, STACKED_SPECIALS) } : {}) });

  if (mode === 'original') {
    if (playerCount < ORIGINAL_MIN_PLAYERS || playerCount > ORIGINAL_MAX_PLAYERS) {
      throw new Error(`original mode supports ${ORIGINAL_MIN_PLAYERS}–${ORIGINAL_MAX_PLAYERS} players`);
    }
    if (options.deck || options.preset) throw new Error('original mode uses the fixed 60-card deck');
    deck = withExtras({ ...ORIGINAL_DECK, maxRank: cpc ?? ORIGINAL_DECK.maxRank, wizards: options.wizards ?? ORIGINAL_DECK.wizards });
    validateDeck(deck);
    preset = customDeck ? 'custom' : 'original';
    rounds = Math.floor(deckSize(deck) / playerCount / perTrick); // 60 cards: 20, 15, 12, 10
  } else {
    if (playerCount < EXPANDED_MIN_PLAYERS || playerCount > EXPANDED_MAX_PLAYERS) {
      throw new Error(`expanded mode supports ${EXPANDED_MIN_PLAYERS}–${EXPANDED_MAX_PLAYERS} players`);
    }
    rounds = EXPANDED_ROUNDS;
    if (options.deck) {
      deck = withExtras(options.deck);
      preset = 'custom';
    } else {
      preset = options.preset ?? 'balanced';
      if (preset === 'balanced') {
        deck = balancedExpandedDeck(playerCount, 4 + extra.length);
      } else if (playerCount === 12 && TWELVE_PLAYER_PRESETS[preset]) {
        deck = TWELVE_PLAYER_PRESETS[preset] as DeckSpec;
      } else {
        throw new Error(`unknown preset "${preset}" for ${playerCount} players`);
      }
      deck = withExtras({ ...deck, maxRank: cpc ?? deck.maxRank });
      if (customDeck || stacked) rounds = Math.floor(deckSize(deck) / playerCount / perTrick);
    }
    validateDeck(deck);
    if (deckSize(deck) < playerCount * rounds * perTrick) {
      throw new Error(`deck of ${deckSize(deck)} cards is too small for ${playerCount} × ${rounds}`);
    }
  }
  if (rounds < 1) throw new Error(`a deck of ${deckSize(deck)} cards is too small for ${playerCount} players`);
  // As many rounds as the deck allows, but no longer than the plain game unless asked for: a deck with more cards must
  // not turn an evening into a night (D-068).
  // Nobody ever holds more than MAX_ROUNDS cards: with stacked decks that is half as many rounds.
  const most = Math.min(rounds, Math.floor(MAX_ROUNDS / perTrick));
  rounds = Math.min(most, mode === 'original' ? Math.floor(deckSize(ORIGINAL_DECK) / playerCount) : EXPANDED_ROUNDS);
  if (options.rounds !== undefined) {
    if (!Number.isInteger(options.rounds) || options.rounds < 1 || options.rounds > most) {
      throw new Error(`rounds must be a whole number from 1 to ${most}`);
    }
    rounds = options.rounds;
  }
  const { hands } = options;
  if (hands) {
    if (options.rounds !== undefined) throw new Error('give either the rounds or the cards of each round');
    if (!hands.length || hands.length > MAX_ROUNDS || hands.some((n) => !Number.isInteger(n) || n < 1 || n > most)) {
      throw new Error(`every round deals a whole number of cards from 1 to ${most}`);
    }
    rounds = hands.length;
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
    ...(hands ? { hands: [...hands] } : {}),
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
      ...(options.modifiers?.wild ? { wild: true } : {}),
      ...(stacked ? { stacked: true } : {}),
    },
  };
}

function validateDeck(deck: DeckSpec): void {
  for (const k of ['maxRank', 'wizards', 'jesters'] as const) {
    const v = deck[k];
    if (!Number.isInteger(v) || v < 0) throw new Error(`deck.${k} must be a non-negative integer`);
  }
  if (deck.decks !== undefined && (!Number.isInteger(deck.decks) || deck.decks < 1 || deck.decks > 3)) throw new Error('deck.decks must be 1, 2 or 3');
  if (deck.maxRank < 1) throw new Error('deck.maxRank must be at least 1');
}
