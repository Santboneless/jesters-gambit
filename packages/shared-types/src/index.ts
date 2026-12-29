// WebSocket protocol shared by apps/server and apps/web.
// Transport: one WebSocket per browser tab at path /ws, JSON messages with a `t` tag.
// Rule of thumb: the server owns the GameState; clients only ever receive PlayerView.

import { cardsPerTrick, createConfig } from '@wizard/game-engine';
import type { BotLevel, CoinSide, ExtremeView, GameState, PlayerView, SideBet, Suit, TrumpRule } from '@wizard/game-engine';

/** What a client is shown: the classic game, or Sealed Fate (EX1, `kind: 'extreme'`). */
export type AnyView = PlayerView | ExtremeView;

export const WS_PATH = '/ws';
export const MAX_PLAYERS = 12;
export const MIN_PLAYERS = 3;
export const MAX_NAME_LENGTH = 20;
/** Pause after a round ends (the last card's show, then the scores) before the server deals the next round by itself. */
export const ROUND_BREAK_MS = 6000;

export type RoomCode = string; // e.g. "K7QF"

/** Bot pacing (ms), so people can follow what the bots do. Used by the server and solo mode. */
export const BOT_DELAY = {
  bid: 900, play: 1100, chooseTrump: 1000, afterTrick: 2000, afterDeal: 2400,
  /** A tie: calling the coin; extra wait before the first toss (the last trick, the final scores) and after each one (it turns and falls). */
  callCoin: 700, coinStart: 4000, afterToss: 3700,
};

/** Phases in which someone (a player or a bot) has to act. */
export function awaitsMove(g: GameState): boolean {
  return g.phase === 'bidding' || g.phase === 'playing' || g.phase === 'chooseTrump' || g.phase === 'duel' || g.phase === 'adjustBids';
}

/** Changes whenever the turn moves on (a new player, trick card, bid or toss). */
export function turnKey(g: GameState, playerId: string | null): string {
  const duel = g.duel ? g.duel.tosses.length : '';
  return `${g.round}|${g.phase}|${playerId}|${g.completedTricks.length}|${g.currentTrick.length}|${duel}|${g.adjust?.index ?? ''}`;
}

/** How long a bot waits before it moves, so people can follow what it does. */
export function botDelay(g: GameState): number {
  if (g.phase === 'duel') return BOT_DELAY.callCoin + (g.duel?.tosses.length ? BOT_DELAY.afterToss : BOT_DELAY.coinStart);
  if (g.phase === 'adjustBids') return BOT_DELAY.bid;
  let delay = g.phase === 'bidding' ? BOT_DELAY.bid : g.phase === 'playing' ? BOT_DELAY.play : BOT_DELAY.chooseTrump;
  if (g.phase === 'playing' && g.currentTrick.length === 0 && g.completedTricks.length > 0) delay += BOT_DELAY.afterTrick;
  if (g.phase !== 'playing' && Object.values(g.bids).every((b) => b === null)) delay += BOT_DELAY.afterDeal;
  return delay;
}
/** How long the game waits for a disconnected player before a bot plays for them. */
export const STAND_IN_AFTER_MS = 15_000;
/** Somebody who is there but doesn't move: after this long the host may let a bot play for them (D-156). Nothing happens by itself. */
export const IDLE_AFTER_MS = 30_000;
/** The level of the bot that stands in for a disconnected player. */
export const STAND_IN_LEVEL: BotLevel = 'medium';

export type RoomPlayer = {
  id: string;
  name: string;
  connected: boolean;
  isHost: boolean;
  /** Set for computer players: added by the host, or in a ranked match by the server (then its rating tells its strength). */
  bot: BotLevel | null;
  /** A bot is currently playing this player's turns: they are disconnected, or there but idle (D-156, ranked play). */
  standIn: boolean;
  /** Lobby: ready to start (bots always are). */
  ready: boolean;
  /** Lobby: someone who joined earlier already uses this name, so this player must rename before getting ready. */
  nameTaken: boolean;
};

export type GameSettings = {
  /** Deck preset for 12 players: "balanced" | "proportional" | "conservative". Ignored otherwise. */
  preset: string;
  forbidBidSumEqualsHandSize: boolean;
  trumpRule: TrumpRule;
  /** House rule: a player holding trump may play it instead of following the led colour. */
  mayTrumpInsteadOfFollowing: boolean;
  /** House rule: after a Sorcerer (or Jester) lead, the first coloured card sets the colour to follow. */
  colourAfterWizardLead: boolean;
  /** Experimental modifier EX4: half your cards are face down for you while bidding; the others see them. */
  halfBlind: boolean;
  /** Experimental modifier EX6: partners sit opposite each other; the team total wins (even player counts). */
  teams: boolean;
  /** Experimental modifier EX5: with your bid, optionally bet on another player's tricks. */
  sideBets: boolean;
  /** Experimental modifier EX7: after the bids, change another player's bid by k and your own by 2k. */
  doubleEdge: boolean;
  /** EX7 targeting rule: each player can be targeted at most once per round. */
  doubleEdgeOnce: boolean;
  /** Experimental modifier EX8: after the bids every hand, with its bid, passes to the left. */
  chaos: boolean;
  /** Experimental modifier EX9, the Jester's wheel: every round from the second draws one special rule. */
  wild: boolean;
  /** EX10, stacked decks: several decks in one, and everybody plays two cards to every trick. */
  stacked: boolean;
  /** How many decks that are: 2 or 3. */
  decks: number;
  /** EX2: 0 = the four colours, 1 = + white, 2 = + white and black. */
  extraColours: number;
  /** EX3: cards per colour, or null for the mode's default. */
  cardsPerColour: number | null;
  /** Fewer rounds than the deck allows, or null for all of them. */
  rounds: number | null;
  /** NEW-9: a short game of about a quarter of an hour. A number under `rounds` wins. */
  short: boolean;
  /** Which game the room plays: the classic one, or Sealed Fate (EX1, 3–5 players). */
  game: 'classic' | 'extreme';
  /** Sealed Fate variant: the doomsayer starts at 5 instead of 7 (easier, nearer to the published game's 4). */
  magicianStart5: boolean;
};

export const DEFAULT_SETTINGS: GameSettings = {
  preset: 'balanced',
  forbidBidSumEqualsHandSize: false,
  trumpRule: 'leadEachTrick',
  mayTrumpInsteadOfFollowing: true,
  colourAfterWizardLead: true,
  halfBlind: false,
  teams: false,
  sideBets: false,
  doubleEdge: false,
  doubleEdgeOnce: false,
  chaos: false,
  wild: false,
  stacked: false,
  decks: 2,
  extraColours: 0,
  cardsPerColour: null,
  rounds: null,
  short: false,
  game: 'classic',
  magicianStart5: false,
};

/** The deck options of the lobby settings, in the shape `createConfig` takes. */
export function deckOptions(s: Pick<GameSettings, 'extraColours' | 'cardsPerColour' | 'rounds' | 'decks'>) {
  return {
    decks: s.decks,
    ...(s.extraColours > 0 ? { extraSuits: (['white', 'black'] as const).slice(0, s.extraColours) as ('white' | 'black')[] } : {}),
    ...(s.cardsPerColour !== null ? { cardsPerColour: s.cardsPerColour } : {}),
    ...(s.rounds !== null ? { rounds: s.rounds } : {}),
  };
}

/** Roughly how many minutes a game takes: 6 s per bid, 3 s per card (`perTrick` from everybody), 2.3 s per trick, 8 s between rounds. */
export function gameMinutes(playerCount: number, rounds: number, perTrick = 1): number {
  const tricks = (rounds * (rounds + 1)) / 2;
  return (rounds * playerCount * 6 + tricks * playerCount * 3 * perTrick + tricks * 2.3 + rounds * 8) / 60;
}

/** A short game (NEW-9) stays below this many minutes, which the setup page then calls "about 15". */
const SHORT_GAME_MINUTES = 17;

type DeckChoice = Pick<GameSettings, 'extraColours' | 'cardsPerColour' | 'preset' | 'stacked' | 'decks'>;
/** The rounds of a full and of a short game with this deck and this many players. Throws if no such game exists. */
export function gameLengths(s: DeckChoice, playerCount: number): { full: number; short: number } {
  const config = createConfig({
    playerCount,
    modifiers: { stacked: s.stacked },
    ...(playerCount === 12 ? { preset: s.preset } : {}),
    ...deckOptions({ extraColours: s.extraColours, cardsPerColour: s.cardsPerColour, decks: s.decks, rounds: null }),
  });
  const full = config.rounds;
  let short = 1;
  while (short < full && gameMinutes(playerCount, short + 1, cardsPerTrick(config)) < SHORT_GAME_MINUTES) short++;
  return { full, short };
}

/** The rounds the settings ask for, or null for all of them: a number typed in wins over the short game. */
export function chosenRounds(s: DeckChoice & Pick<GameSettings, 'rounds' | 'short'>, playerCount: number): number | null {
  return s.rounds ?? (s.short ? gameLengths(s, playerCount).short : null);
}
// ---- chat and emotes (C01) ----------------------------------------------------------------------

/** Reactions shown over the sender's seat (drawings in apps/web/src/art). The first eight are everyone's deck to begin with. */
export const EMOTES = [
  'laugh', 'love', 'wow', 'think', 'cry', 'angry', 'cheers', 'crown',
  'sleep', 'sneaky', 'scared', 'sorry', 'nope', 'cool', 'thanks', 'fire',
] as const;
export type Emote = (typeof EMOTES)[number];
export const MAX_CHAT_LENGTH = 200;
/** Whether there is anything to see in a message: not only spaces, accents without a letter and signs that are invisible. */
export const isVisible = (text: string): boolean => /[^\s\p{Cc}\p{Cf}\p{Cs}\p{M}\p{Default_Ignorable_Code_Point}\u2800]/u.test(text);
/** A room remembers this many messages, for players who reconnect or join later. */
export const CHAT_HISTORY = 100;
/** Each player may send this many messages and emotes per CHAT_WINDOW_MS. */
export const CHAT_BURST = 6;
export const CHAT_WINDOW_MS = 8000;

/** One message. The name is the sender's at that moment, so it still reads right after they rename or leave. */
export type ChatEntry = {
  /** Counts up within the room. */
  id: number;
  playerId: string;
  name: string;
} & ({ text: string; emote?: undefined } | { emote: Emote; text?: undefined });

// ---- ranked play (R01) --------------------------------------------------------------------------

/** Everyone starts here. */
export const START_RATING = 1200;
/** Ranked matches have the standard rules and this many rounds, whether three or four play. */
export const RANKED_ROUNDS = 10;
/** Someone who is there but doesn't move: after this long a bot makes the move. */
export const RANKED_TURN_MS = 45_000;
/** The page warns when this much is left. */
export const RANKED_WARN_MS = 15_000;
/** After this many such turns in a row a bot takes over until they say that they are back. */
export const RANKED_MISSES = 2;
/** Whoever has waited this long for a match gets a table at once: bots of about their strength take the empty seats. */
export const RANKED_BOTS_AFTER_MS = 120_000;
/** The server remembers this many matches of each player. */
export const MAX_RANKED_HISTORY = 50;
/** The table of the best shows this many. */
export const LADDER_SIZE = 20;

/** One finished match of a player: the place, and the rating after it. */
export type RankedMatch = {
  at: number; place: number; of: number; rating: number; change: number;
  /** How many of the others were bots, if any. */
  bots?: number;
};
export type RankedProfile = {
  rating: number;
  best: number;
  games: number;
  wins: number;
  /** On this server's ladder; null before the first match. */
  place: number | null;
  /** Oldest first. */
  history: RankedMatch[];
};
export type LadderRow = { place: number; name: string; rating: number; games: number; wins: number; me: boolean };
/** How a match changed a rating (a bot's never changes). `absent`: a bot was playing for them at the end, so they were placed last. */
export type RankedResult = { playerId: string; place: number; before: number; after: number; absent: boolean };

export type RoomView = {
  code: RoomCode;
  players: RoomPlayer[];
  status: 'lobby' | 'inGame';
  settings: GameSettings;
  /** A ranked match: everyone's rating when it began, by player id, and what became of it. */
  ranked?: { ratings: Record<string, number>; results: RankedResult[] | null };
};

/** A game action as sent by a client. The server adds the playerId from the session. */
/** A move in the classic game, as a client sends it (the server adds the playerId). */
export type ClassicClientAction =
  | { type: 'chooseTrump'; suit: Suit }
  | { type: 'bid'; bid: number; sideBet?: SideBet | null }
  | { type: 'adjustBid'; target: string; delta: number }
  | { type: 'skipAdjust' }
  | { type: 'play'; cardId: string }
  | { type: 'callCoin'; side: CoinSide };
/** A move in Sealed Fate (EX1); `play` has the same shape as in the classic game. */
export type ExtremeClientAction =
  | { type: 'predict'; seals: Record<string, number> }
  | { type: 'takeMagician' }
  | { type: 'returnSeal'; seal: string }
  | { type: 'play'; cardId: string };
export type ClientAction = ClassicClientAction | ExtremeClientAction;

export type ClientMessage =
  | { t: 'create'; name: string }
  | { t: 'join'; code: RoomCode; name: string }
  /** Reconnect after a refresh / network drop with the token from `joined`. */
  | { t: 'resume'; token: string }
  | { t: 'leave' }
  /** Host only. */
  | { t: 'settings'; settings: GameSettings }
  /** Host only. Starts a game with everyone in the room (3–12 players). */
  | { t: 'start' }
  /** Host only, after a game: back to the lobby (players can join again). */
  | { t: 'backToLobby' }
  /** Lobby only: change your own name (e.g. to resolve a clash). Clears your "ready". */
  | { t: 'rename'; name: string }
  /** Lobby only: ready / not ready. Refused while your name clashes with an earlier player's. */
  | { t: 'ready'; ready: boolean }
  /** Host only, in the lobby: add a computer player / remove one. */
  | { t: 'addBot'; level: BotLevel }
  | { t: 'removeBot'; playerId: string }
  /** Host only, in the lobby: take a person out of the room (D-156). They can come back with the invitation. */
  | { t: 'remove'; playerId: string }
  /**
   * During a game: a bot plays for the player everybody has been waiting for (IDLE_AFTER_MS) until they are back (D-156). From the
   * host; if it is the host who doesn't move, from anybody, and whoever says it is the host then. Not in a ranked match.
   */
  | { t: 'botFor'; playerId: string }
  /** To everyone in the room, in the lobby or during a game. */
  | { t: 'chat'; text: string }
  | { t: 'emote'; emote: Emote }
  /** Ranked play: your rating and the ladder. `key`: this browser's secret, which stands for the player (at least 32 characters). */
  | { t: 'ranking'; key: string }
  /** Look for a ranked match, or go back to the one you are in the middle of. */
  | { t: 'queue'; key: string; name: string }
  | { t: 'unqueue' }
  /** A bot has taken over because you didn't move; you are there again. */
  | { t: 'back' }
  /** Error reporting (O02): an uncaught error in the page, so the server log shows client crashes. */
  | { t: 'report'; message: string }
  /**
   * Keep-alive reply to the server's `ping`. Free hosts (Render) only count *inbound* traffic as
   * activity, so an open game must send something back to keep the service awake. Ignored by the server.
   */
  | { t: 'pong' }
  /**
   * `actionId` is unique per action so the server can drop duplicates. `step`: the one of the `game` message that was on
   * the screen; a move meant for an earlier table is ignored (D-129). Optional: older programs don't send it.
   */
  | { t: 'action'; actionId: string; action: ClientAction; step?: string };

export type ErrorReason =
  | 'BAD_MESSAGE'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'GAME_IN_PROGRESS'
  | 'SESSION_EXPIRED'
  | 'NOT_IN_ROOM'
  | 'NOT_HOST'
  | 'NOT_ENOUGH_PLAYERS'
  | 'NOT_READY'
  | 'NAME_TAKEN'
  | 'SERVER_FULL'
  | 'LEFT_ELSEWHERE'
  /** The host took you out of the room. */
  | 'REMOVED'
  /** So many rooms opened by one page: no more for a while. */
  | 'TOO_MANY_ROOMS'
  /** Too many chat messages in a short time; the message was not sent. */
  | 'CHAT_TOO_FAST'
  /** So many people come and go in this room that nobody new gets in for a moment. */
  | 'ROOM_BUSY'
  // engine errors pass through with their own codes (NOT_YOUR_TURN, MUST_FOLLOW_SUIT, …)
  | (string & {});

export type ServerMessage =
  | { t: 'joined'; code: RoomCode; playerId: string; token: string }
  | { t: 'room'; room: RoomView }
  /**
   * `view` is null while the room is in the lobby.
   * `nextRoundInMs`: during a round break, how long until the server deals the next round.
   * `turnEndsInMs`: in a ranked match, how long the player to act has left.
   * `gameId`: a random name for this game, the same after a reload or a server restart; `botRounds`: the rounds in
   * which a bot played for you. Both are for your own statistics (D-110).
   * `step`: names this moment of the game; it goes back with your move.
   */
  | { t: 'game'; view: AnyView | null; nextRoundInMs?: number; turnEndsInMs?: number; gameId?: string; botRounds?: number[]; step?: string }
  /** After coming back to the lobby: the end of the game that went on without you, for your statistics (D-129). */
  | { t: 'missed'; view: AnyView; gameId: string; botRounds: number[] }
  /** The room's recent messages, sent when a client joins or reconnects; replaces what it had. */
  | { t: 'chatLog'; entries: ChatEntry[] }
  /** A new message or emote (the sender gets it too). */
  | { t: 'chat'; entry: ChatEntry }
  | { t: 'error'; code: ErrorReason; message: string; actionId?: string }
  /** Ranked play. `inMatch`: a match of yours is still going on. */
  | { t: 'ranking'; me: RankedProfile; ladder: LadderRow[]; players: number; inMatch: boolean }
  /**
   * You are looking for a match, together with this many others; null: not any more.
   * `bots`: if no table comes about before, bots of this rating take the empty seats in so many milliseconds.
   */
  | { t: 'queue'; others: number | null; bots?: { inMs: number; rating: number } }
  /** Sent when the client should forget its session (left the room, room closed). */
  | { t: 'left' }
  /** Keep-alive so tunnels / proxies don't close idle connections. */
  | { t: 'ping' };
