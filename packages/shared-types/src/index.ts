// WebSocket protocol shared by apps/server and apps/web.
// Transport: one WebSocket per browser tab at path /ws, JSON messages with a `t` tag.
// Rule of thumb: the server owns the GameState; clients only ever receive PlayerView.

import type { PlayerView, Suit, TrumpRule } from '@wizard/game-engine';

export const WS_PATH = '/ws';
export const MAX_PLAYERS = 12;
export const MIN_PLAYERS = 3;
export const MAX_NAME_LENGTH = 20;
/** Pause after a round ends (scores on screen) before the server deals the next round by itself. */
export const ROUND_BREAK_MS = 5000;

export type RoomCode = string; // e.g. "K7QF"

export type RoomPlayer = { id: string; name: string; connected: boolean; isHost: boolean };

export type GameSettings = {
  /** Deck preset for 12 players: "balanced" | "proportional" | "conservative". Ignored otherwise. */
  preset: string;
  forbidBidSumEqualsHandSize: boolean;
  trumpRule: TrumpRule;
  /** House rule: a player holding trump may play it instead of following the led colour. */
  mayTrumpInsteadOfFollowing: boolean;
};

export const DEFAULT_SETTINGS: GameSettings = {
  preset: 'balanced',
  forbidBidSumEqualsHandSize: false,
  trumpRule: 'leadEachTrick',
  mayTrumpInsteadOfFollowing: true,
};

export type RoomView = {
  code: RoomCode;
  players: RoomPlayer[];
  status: 'lobby' | 'inGame';
  settings: GameSettings;
};

/** A game action as sent by a client. The server adds the playerId from the session. */
export type ClientAction =
  | { type: 'chooseTrump'; suit: Suit }
  | { type: 'bid'; bid: number }
  | { type: 'play'; cardId: string };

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
  /** `actionId` is unique per action so the server can drop duplicates. */
  | { t: 'action'; actionId: string; action: ClientAction };

export type ErrorReason =
  | 'BAD_MESSAGE'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'GAME_IN_PROGRESS'
  | 'SESSION_EXPIRED'
  | 'NOT_IN_ROOM'
  | 'NOT_HOST'
  | 'NOT_ENOUGH_PLAYERS'
  | 'SERVER_FULL'
  // engine errors pass through with their own codes (NOT_YOUR_TURN, MUST_FOLLOW_SUIT, …)
  | (string & {});

export type ServerMessage =
  | { t: 'joined'; code: RoomCode; playerId: string; token: string }
  | { t: 'room'; room: RoomView }
  /**
   * `view` is null while the room is in the lobby.
   * `nextRoundInMs`: during a round break, how long until the server deals the next round.
   */
  | { t: 'game'; view: PlayerView | null; nextRoundInMs?: number }
  | { t: 'error'; code: ErrorReason; message: string; actionId?: string }
  /** Sent when the client should forget its session (left the room, room closed). */
  | { t: 'left' }
  /** Keep-alive so tunnels / proxies don't close idle connections. */
  | { t: 'ping' };
