// Room + session management, independent of the transport so it can be unit-tested.
// The server is authoritative: GameState lives here and clients only get PlayerView.
//
// Behaviour for v1 (friends over a Cloudflare tunnel):
// - Rooms live in memory. Restarting the server ends all games.
// - Joining is only possible in the lobby; during a game, a player can come back with
//   their session token (automatic after a refresh) or by joining with the same name
//   while their seat is disconnected (e.g. switched device).
// - A disconnected player keeps their seat; the game waits for them.
//   The host can always end the game (back to lobby).
// - Lobby players who stay disconnected for LOBBY_GRACE_MS are removed.
// - Rooms with nobody connected for EMPTY_ROOM_TTL_MS are deleted.

import { randomBytes, randomInt } from 'node:crypto';
import { applyAction, createConfig, createGame, getPlayerView } from '@wizard/game-engine';
import type { Action, GameState, Suit } from '@wizard/game-engine';
import {
  DEFAULT_SETTINGS,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  ROUND_BREAK_MS,
} from '@wizard/shared-types';
import type {
  ClientAction,
  ClientMessage,
  ErrorReason,
  GameSettings,
  RoomView,
  ServerMessage,
} from '@wizard/shared-types';

export const LOBBY_GRACE_MS = 60_000;
export const EMPTY_ROOM_TTL_MS = 30 * 60_000;
export const MAX_ROOMS = 500;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const SUITS: readonly Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
const PRESETS = ['balanced', 'proportional', 'conservative'];

/** Anything that can receive server messages (a WebSocket in production, a stub in tests). */
export type Client = { send(msg: ServerMessage): void };

type Seat = {
  id: string;
  name: string;
  token: string;
  clients: Set<Client>;
  disconnectedAt: number | null;
  recentActionIds: string[];
};

type Room = {
  code: string;
  seats: Seat[];
  hostId: string;
  status: 'lobby' | 'inGame';
  settings: GameSettings;
  game: GameState | null;
  emptySince: number | null;
  /** When the next round is dealt automatically (during a round break). */
  nextRoundAt: number | null;
  cancelNextRound: (() => void) | null;
};

/** Runs `fn` after `ms`; returns a cancel function. Replaceable in tests. */
export type Scheduler = (fn: () => void, ms: number) => () => void;
const realScheduler: Scheduler = (fn, ms) => {
  const t = setTimeout(fn, ms);
  return () => clearTimeout(t);
};

type Session = { code: string; playerId: string };

export class RoomManager {
  private rooms = new Map<string, Room>();
  private byToken = new Map<string, Session>();
  private byClient = new Map<Client, Session>();
  private now: () => number;
  private log: (msg: string) => void;
  private schedule: Scheduler;
  private roundBreakMs: number;

  constructor(
    opts: { now?: () => number; log?: (msg: string) => void; schedule?: Scheduler; roundBreakMs?: number } = {},
  ) {
    this.now = opts.now ?? Date.now;
    this.log = opts.log ?? (() => {});
    this.schedule = opts.schedule ?? realScheduler;
    this.roundBreakMs = opts.roundBreakMs ?? ROUND_BREAK_MS;
  }

  get roomCount(): number {
    return this.rooms.size;
  }

  /** Entry point for every message. `raw` is untrusted input. */
  handle(client: Client, raw: unknown): void {
    const msg = parseMessage(raw);
    if (!msg) return sendError(client, 'BAD_MESSAGE', 'malformed message');
    switch (msg.t) {
      case 'create':
        return this.create(client, msg.name);
      case 'join':
        return this.join(client, msg.code, msg.name);
      case 'resume':
        return this.resume(client, msg.token);
      case 'leave':
        return this.leave(client);
      case 'settings':
        return this.updateSettings(client, msg.settings);
      case 'start':
        return this.start(client);
      case 'backToLobby':
        return this.backToLobby(client);
      case 'action':
        return this.action(client, msg.actionId, msg.action);
    }
  }

  disconnect(client: Client): void {
    const ctx = this.context(client);
    this.byClient.delete(client);
    if (!ctx) return;
    ctx.seat.clients.delete(client);
    if (ctx.seat.clients.size === 0) {
      ctx.seat.disconnectedAt = this.now();
      this.log(`[${ctx.room.code}] ${ctx.seat.name} disconnected`);
    }
    this.touchEmpty(ctx.room);
    this.broadcastRoom(ctx.room);
  }

  /** Call periodically: drops stale lobby seats and abandoned rooms. */
  sweep(): void {
    const t = this.now();
    for (const room of [...this.rooms.values()]) {
      if (room.status === 'lobby') {
        const stale = room.seats.filter((s) => s.disconnectedAt !== null && t - s.disconnectedAt > LOBBY_GRACE_MS);
        for (const seat of stale) this.removeSeat(room, seat);
      }
      if (this.rooms.has(room.code) && room.emptySince !== null && t - room.emptySince > EMPTY_ROOM_TTL_MS) {
        this.deleteRoom(room);
      }
    }
  }

  // ---- handlers -------------------------------------------------------------

  private create(client: Client, rawName: string): void {
    const name = cleanName(rawName);
    if (!name) return sendError(client, 'BAD_MESSAGE', 'please enter a name');
    if (this.rooms.size >= MAX_ROOMS) return sendError(client, 'SERVER_FULL', 'too many rooms, try later');
    this.detach(client);
    const code = this.newCode();
    const seat = this.newSeat(name);
    const room: Room = {
      code,
      seats: [seat],
      hostId: seat.id,
      status: 'lobby',
      settings: { ...DEFAULT_SETTINGS },
      game: null,
      emptySince: null,
      nextRoundAt: null,
      cancelNextRound: null,
    };
    this.rooms.set(code, room);
    this.log(`[${code}] created by ${name}`);
    this.attach(client, room, seat);
  }

  private join(client: Client, rawCode: string, rawName: string): void {
    const name = cleanName(rawName);
    if (!name) return sendError(client, 'BAD_MESSAGE', 'please enter a name');
    const room = this.rooms.get(rawCode.trim().toUpperCase());
    if (!room) return sendError(client, 'ROOM_NOT_FOUND', 'no room with that code');
    this.detach(client);

    if (room.status === 'inGame') {
      // Reclaim a disconnected seat by name (e.g. after switching device).
      const seat = room.seats.find((s) => s.clients.size === 0 && s.name.toLowerCase() === name.toLowerCase());
      if (!seat) return sendError(client, 'GAME_IN_PROGRESS', 'a game is in progress in this room');
      this.byToken.delete(seat.token);
      seat.token = newToken();
      this.log(`[${room.code}] ${name} reclaimed their seat`);
      return this.attach(client, room, seat);
    }

    if (room.seats.length >= MAX_PLAYERS) return sendError(client, 'ROOM_FULL', `rooms hold up to ${MAX_PLAYERS} players`);
    const seat = this.newSeat(uniqueName(name, room.seats.map((s) => s.name)));
    room.seats.push(seat);
    this.log(`[${room.code}] ${seat.name} joined (${room.seats.length})`);
    this.attach(client, room, seat);
  }

  private resume(client: Client, token: string): void {
    const session = this.byToken.get(token);
    const room = session && this.rooms.get(session.code);
    const seat = room?.seats.find((s) => s.id === session?.playerId);
    if (!room || !seat) {
      client.send({ t: 'left' });
      return sendError(client, 'SESSION_EXPIRED', 'that game is no longer available');
    }
    this.detach(client);
    if (seat.clients.size === 0) this.log(`[${room.code}] ${seat.name} reconnected`);
    this.attach(client, room, seat);
  }

  private leave(client: Client): void {
    const ctx = this.context(client);
    this.byClient.delete(client);
    client.send({ t: 'left' });
    if (!ctx) return;
    ctx.seat.clients.delete(client);
    if (ctx.room.status === 'lobby') {
      this.removeSeat(ctx.room, ctx.seat);
    } else {
      // Mid-game the seat stays (the game cannot continue without it); it shows as disconnected.
      if (ctx.seat.clients.size === 0) ctx.seat.disconnectedAt = this.now();
      this.touchEmpty(ctx.room);
      this.broadcastRoom(ctx.room);
    }
  }

  private updateSettings(client: Client, settings: GameSettings): void {
    const ctx = this.requireHost(client);
    if (!ctx) return;
    if (ctx.room.status !== 'lobby') return sendError(client, 'GAME_IN_PROGRESS', 'cannot change settings during a game');
    ctx.room.settings = settings;
    this.broadcastRoom(ctx.room);
  }

  private start(client: Client): void {
    const ctx = this.requireHost(client);
    if (!ctx) return;
    const { room } = ctx;
    if (room.status !== 'lobby') return sendError(client, 'GAME_IN_PROGRESS', 'the game already started');
    const n = room.seats.length;
    if (n < MIN_PLAYERS) return sendError(client, 'NOT_ENOUGH_PLAYERS', `need at least ${MIN_PLAYERS} players`);
    try {
      const config = createConfig({
        playerCount: n,
        ...(n === 12 ? { preset: room.settings.preset } : {}),
        forbidBidSumEqualsHandSize: room.settings.forbidBidSumEqualsHandSize,
        mayTrumpInsteadOfFollowing: room.settings.mayTrumpInsteadOfFollowing,
        trumpRule: room.settings.trumpRule,
        firstDealer: randomInt(n),
      });
      room.game = createGame({
        players: room.seats.map((s) => ({ id: s.id, name: s.name })),
        config,
        seed: randomInt(2 ** 32),
      });
    } catch (e) {
      return sendError(client, 'BAD_MESSAGE', (e as Error).message);
    }
    room.status = 'inGame';
    this.log(`[${room.code}] game started with ${n} players`);
    this.broadcastRoom(room);
    this.broadcastGame(room);
  }

  private backToLobby(client: Client): void {
    const ctx = this.requireHost(client);
    if (!ctx) return;
    this.clearRoundBreak(ctx.room);
    ctx.room.status = 'lobby';
    ctx.room.game = null;
    for (const s of ctx.room.seats) s.recentActionIds = [];
    this.broadcastRoom(ctx.room);
    this.broadcastGame(ctx.room);
  }

  private action(client: Client, actionId: string, action: ClientAction): void {
    const ctx = this.context(client);
    if (!ctx) return sendError(client, 'NOT_IN_ROOM', 'join a room first', actionId);
    const { room, seat } = ctx;
    if (!room.game) return sendError(client, 'WRONG_PHASE', 'no game in progress', actionId);

    if (seat.recentActionIds.includes(actionId)) return; // duplicate (e.g. resent after reconnect)
    seat.recentActionIds.push(actionId);
    if (seat.recentActionIds.length > 50) seat.recentActionIds.shift();

    const full: Action = { ...action, playerId: seat.id };
    const result = applyAction(room.game, full);
    if (!result.ok) return sendError(client, result.error.code, result.error.message, actionId);
    room.game = result.state;
    if (room.game.phase === 'roundOver') this.startRoundBreak(room);
    this.broadcastGame(room);
  }

  /** Round over: everyone sees the scores for a while, then the server deals the next round itself. */
  private startRoundBreak(room: Room): void {
    this.clearRoundBreak(room);
    room.nextRoundAt = this.now() + this.roundBreakMs;
    room.cancelNextRound = this.schedule(() => {
      room.cancelNextRound = null;
      room.nextRoundAt = null;
      if (!room.game || room.game.phase !== 'roundOver' || !this.rooms.has(room.code)) return;
      const r = applyAction(room.game, { type: 'startNextRound' });
      if (!r.ok) return;
      room.game = r.state;
      this.broadcastGame(room);
    }, this.roundBreakMs);
  }

  private clearRoundBreak(room: Room): void {
    room.cancelNextRound?.();
    room.cancelNextRound = null;
    room.nextRoundAt = null;
  }

  // ---- helpers --------------------------------------------------------------

  private attach(client: Client, room: Room, seat: Seat): void {
    this.byToken.set(seat.token, { code: room.code, playerId: seat.id });
    seat.clients.add(client);
    seat.disconnectedAt = null;
    room.emptySince = null;
    this.byClient.set(client, { code: room.code, playerId: seat.id });
    client.send({ t: 'joined', code: room.code, playerId: seat.id, token: seat.token });
    this.broadcastRoom(room);
    const view = room.game ? getPlayerView(room.game, seat.id) : null;
    client.send(room.nextRoundAt !== null ? { t: 'game', view, nextRoundInMs: Math.max(0, room.nextRoundAt - this.now()) } : { t: 'game', view });
  }

  /** If this connection was attached to a seat (switching rooms), release it. */
  private detach(client: Client): void {
    if (this.byClient.has(client)) this.disconnect(client);
  }

  private context(client: Client): { room: Room; seat: Seat } | null {
    const session = this.byClient.get(client);
    const room = session && this.rooms.get(session.code);
    const seat = room?.seats.find((s) => s.id === session?.playerId);
    return room && seat ? { room, seat } : null;
  }

  private requireHost(client: Client): { room: Room; seat: Seat } | null {
    const ctx = this.context(client);
    if (!ctx) {
      sendError(client, 'NOT_IN_ROOM', 'join a room first');
      return null;
    }
    if (ctx.room.hostId !== ctx.seat.id) {
      sendError(client, 'NOT_HOST', 'only the host can do that');
      return null;
    }
    return ctx;
  }

  private removeSeat(room: Room, seat: Seat): void {
    room.seats = room.seats.filter((s) => s !== seat);
    this.byToken.delete(seat.token);
    for (const c of seat.clients) {
      this.byClient.delete(c);
      c.send({ t: 'left' });
    }
    this.log(`[${room.code}] ${seat.name} left`);
    if (room.seats.length === 0) return this.deleteRoom(room);
    if (room.hostId === seat.id) {
      const next = room.seats.find((s) => s.clients.size > 0) ?? room.seats[0]!;
      room.hostId = next.id;
    }
    this.touchEmpty(room);
    this.broadcastRoom(room);
  }

  private deleteRoom(room: Room): void {
    this.clearRoundBreak(room);
    for (const seat of room.seats) {
      this.byToken.delete(seat.token);
      for (const c of seat.clients) {
        this.byClient.delete(c);
        c.send({ t: 'left' });
      }
    }
    this.rooms.delete(room.code);
    this.log(`[${room.code}] closed`);
  }

  private touchEmpty(room: Room): void {
    const anyone = room.seats.some((s) => s.clients.size > 0);
    room.emptySince = anyone ? null : (room.emptySince ?? this.now());
  }

  private broadcastRoom(room: Room): void {
    const view: RoomView = {
      code: room.code,
      status: room.status,
      settings: room.settings,
      players: room.seats.map((s) => ({
        id: s.id,
        name: s.name,
        connected: s.clients.size > 0,
        isHost: s.id === room.hostId,
      })),
    };
    for (const seat of room.seats) for (const c of seat.clients) c.send({ t: 'room', room: view });
  }

  private broadcastGame(room: Room): void {
    for (const seat of room.seats) {
      if (seat.clients.size === 0) continue;
      const view = room.game ? getPlayerView(room.game, seat.id) : null;
      const msg: ServerMessage =
        room.nextRoundAt !== null ? { t: 'game', view, nextRoundInMs: Math.max(0, room.nextRoundAt - this.now()) } : { t: 'game', view };
      for (const c of seat.clients) c.send(msg);
    }
  }

  private newSeat(name: string): Seat {
    const seat: Seat = {
      id: `p_${randomBytes(4).toString('hex')}`,
      name,
      token: newToken(),
      clients: new Set(),
      disconnectedAt: null,
      recentActionIds: [],
    };
    return seat;
  }

  private newCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < 4; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      if (!this.rooms.has(code)) return code;
    }
  }
}

function newToken(): string {
  return randomBytes(18).toString('base64url');
}

function sendError(client: Client, code: ErrorReason, message: string, actionId?: string): void {
  client.send(actionId ? { t: 'error', code, message, actionId } : { t: 'error', code, message });
}

export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME_LENGTH);
}

function uniqueName(name: string, taken: string[]): string {
  const lower = new Set(taken.map((t) => t.toLowerCase()));
  if (!lower.has(name.toLowerCase())) return name;
  for (let i = 2; ; i++) {
    const candidate = `${name.slice(0, MAX_NAME_LENGTH - 3)} ${i}`;
    if (!lower.has(candidate.toLowerCase())) return candidate;
  }
}

// ---- input validation ---------------------------------------------------------

const isStr = (v: unknown, max = 200): v is string => typeof v === 'string' && v.length <= max;

export function parseMessage(raw: unknown): ClientMessage | null {
  let m: unknown = raw;
  if (typeof raw === 'string') {
    try {
      m = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!m || typeof m !== 'object') return null;
  const o = m as Record<string, unknown>;
  switch (o.t) {
    case 'create':
      return isStr(o.name) ? { t: 'create', name: o.name } : null;
    case 'join':
      return isStr(o.code, 10) && isStr(o.name) ? { t: 'join', code: o.code, name: o.name } : null;
    case 'resume':
      return isStr(o.token, 100) ? { t: 'resume', token: o.token } : null;
    case 'leave':
    case 'start':
    case 'backToLobby':
      return { t: o.t };
    case 'settings': {
      const s = o.settings as Record<string, unknown> | undefined;
      if (!s || typeof s !== 'object') return null;
      if (!isStr(s.preset) || !PRESETS.includes(s.preset)) return null;
      if (typeof s.forbidBidSumEqualsHandSize !== 'boolean') return null;
      if (s.trumpRule !== 'leadEachTrick' && s.trumpRule !== 'standard') return null;
      if (typeof s.mayTrumpInsteadOfFollowing !== 'boolean') return null;
      return {
        t: 'settings',
        settings: {
          preset: s.preset,
          forbidBidSumEqualsHandSize: s.forbidBidSumEqualsHandSize,
          trumpRule: s.trumpRule,
          mayTrumpInsteadOfFollowing: s.mayTrumpInsteadOfFollowing,
        },
      };
    }
    case 'action': {
      if (!isStr(o.actionId, 64) || o.actionId.length === 0) return null;
      const a = o.action as Record<string, unknown> | undefined;
      if (!a || typeof a !== 'object') return null;
      let action: ClientAction | null = null;
      if (a.type === 'bid' && typeof a.bid === 'number') action = { type: 'bid', bid: a.bid };
      else if (a.type === 'play' && isStr(a.cardId, 10)) action = { type: 'play', cardId: a.cardId };
      else if (a.type === 'chooseTrump' && SUITS.includes(a.suit as Suit)) action = { type: 'chooseTrump', suit: a.suit as Suit };
      return action ? { t: 'action', actionId: o.actionId, action } : null;
    }
    default:
      return null;
  }
}
