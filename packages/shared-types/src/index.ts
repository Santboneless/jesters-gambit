// Socket protocol shared by apps/server and apps/web.
// DRAFT for work package N01: refine when building the multiplayer shell (M2).
// Rule of thumb: the server owns the GameState; clients only ever receive PlayerView.

import type { Action, EngineError, PlayerView } from '@wizard/game-engine';

export type RoomCode = string; // e.g. "K7QF"

export type RoomPlayer = { id: string; name: string; connected: boolean; isHost: boolean };

export type RoomView = {
  code: RoomCode;
  players: RoomPlayer[];
  status: 'lobby' | 'inGame' | 'finished';
  settings: GameSettings;
};

export type GameSettings = {
  /** "original" for 3–6, "balanced" | "proportional" | "conservative" for 7–12. */
  preset: string;
  forbidBidSumEqualsHandSize: boolean;
};

/** Every game action carries a client-generated id so the server can drop duplicates (N03). */
export type ActionEnvelope = { actionId: string; action: Action };

export type ClientToServerEvents = {
  'room:create': (p: { name: string }, ack: (r: JoinResult) => void) => void;
  'room:join': (p: { code: RoomCode; name: string; sessionToken?: string }, ack: (r: JoinResult) => void) => void;
  'room:leave': () => void;
  'game:start': (settings: GameSettings) => void;
  'game:action': (envelope: ActionEnvelope) => void;
};

export type ServerToClientEvents = {
  'room:state': (room: RoomView) => void;
  'game:view': (view: PlayerView) => void;
  'game:error': (e: EngineError & { actionId?: string }) => void;
};

export type JoinResult =
  | { ok: true; code: RoomCode; playerId: string; sessionToken: string }
  | { ok: false; message: string };
