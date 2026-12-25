// Room + session management, independent of the transport so it can be unit-tested.
// The server is authoritative: GameState lives here and clients only get PlayerView.
//
// Behaviour for v1 (friends over a Cloudflare tunnel):
// - Rooms live in memory. Restarting the server ends all games.
// - Joining is only possible in the lobby; during a game, a player can come back with
//   their session token (automatic after a refresh) or by joining with the same name
//   while their seat is disconnected (e.g. switched device). After a lost line that takes SEAT_HELD_MS, so that
//   nobody gets the seat while its player is on the way back; whoever left by the menu can come back at once (D-129).
// - A disconnected player keeps their seat. When it is their turn, the game waits
//   STAND_IN_AFTER_MS, then a medium bot plays for them until they come back (D-020).
//   The host can always end the game (back to lobby). A host who leaves during a game, or is away for LOBBY_GRACE_MS,
//   hands the role to somebody who is there.
// - The host can add computer players ("bots", easy/medium/hard) in the lobby.
// - Names: two players may join with the same name, but the later one is flagged (nameTaken)
//   and must rename before they can get ready. The host can only start when every human is
//   ready. Renaming is only possible in the lobby (names are fixed during a game, which also
//   keeps "rejoin with the same name" unambiguous).
// - Lobby players who stay disconnected for LOBBY_GRACE_MS while somebody else is there are removed.
// - Rooms with nobody connected for EMPTY_ROOM_TTL_MS are deleted.

import { randomBytes, randomInt } from 'node:crypto';
import {
  ALL_SUITS,
  BOT_LEVELS,
  applyAction,
  applyExtremeAction,
  cardsPlayedThisRound,
  chooseBotMove,
  chooseExtremeBotMove,
  createConfig,
  createExtremeConfig,
  MAGICIAN_START,
  MAGICIAN_START_LOW,
  createExtremeGame,
  createGame,
  currentPlayerId,
  extremeCurrentPlayer,
  gameMetrics,
  getExtremeView,
  getPlayerView,
} from '@wizard/game-engine';
import type { Action, BotLevel, EngineError, ExtremeAction, ExtremeState, GameMetrics, GameState, Suit } from '@wizard/game-engine';
import {
  DEFAULT_SETTINGS,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  BOT_DELAY,
  awaitsMove,
  botDelay,
  chosenRounds,
  deckOptions,
  turnKey,
  ROUND_BREAK_MS,
  STAND_IN_AFTER_MS,
  STAND_IN_LEVEL,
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
/** So long nobody gets a seat by its name after a lost line: a page has tried four times by then, and no bot has played yet. */
export const SEAT_HELD_MS = 10_000;
export const EMPTY_ROOM_TTL_MS = 30 * 60_000;
export const MAX_ROOMS = 500;
/** Error reports logged per connection; more are ignored. */
export const MAX_REPORTS = 5;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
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
  /** Computer player of this level (no clients ever attach to it). */
  bot: BotLevel | null;
  /** A bot is currently playing for this disconnected human. */
  standIn: boolean;
  /** Lobby: ready to start. */
  ready: boolean;
  /** Rounds of this game in which a bot stood in for them (D-110). */
  botRounds: number[];
  /** They left the running game by the menu, and didn't only lose the line. */
  left?: boolean;
  /** The end of a game that they were away for, until they are back (D-129). */
  missed?: ServerMessage;
};

const BOT_NAMES = ['Gnome Gus', 'Grik the Goblin', 'Peasant Pip', 'Archer Ash', 'Brother Ambrose', 'Witch Wanda', 'Sir Kay', 'Crusader Cole', 'Troll Tor', 'Necro Nell', 'Queen Maud', 'King Ralf'];

type Room = {
  code: string;
  seats: Seat[];
  hostId: string;
  status: 'lobby' | 'inGame';
  settings: GameSettings;
  game: AnyGame | null;
  /** Names the running game for the players' statistics (D-110): random, says nothing about the cards. */
  gameId: string | null;
  emptySince: number | null;
  /** When the next round is dealt automatically (during a round break). */
  nextRoundAt: number | null;
  cancelNextRound: (() => void) | null;
  /** The pending bot move (a bot's turn, or standing in for a disconnected player). */
  cancelBot: (() => void) | null;
  /** Identifies the current turn, and when it started (for the stand-in wait). */
  turnKey: string;
  turnSince: number;
  /** Metrics (X03): every move of the running game, for pacing; reset when a game starts. */
  pace: Pace | null;
};

type PaceEvent = { t: number; seat: number; round: number; by: 'human' | 'bot' | 'standIn' };
type Pace = { startedAt: number; events: PaceEvent[]; disconnects: number; restored: boolean; recorded: boolean };

/** Pacing of one game (design notes §9: time per action, per round and for the game; downtime). */
export type PacingSummary = {
  durationMs: number;
  moves: number;
  botMoves: number;
  standInMoves: number;
  disconnects: number;
  avgMoveMs: number;
  avgRoundMs: number;
  /** Average time a human waits between two of their own moves in a round. */
  avgDowntimeMs: number;
  /** The server restarted during the game, so the timings only cover the part after it. */
  partial: boolean;
};

/** One finished game, as written to the metrics file: no names, seats only. */
export type GameRecord = { finishedAt: string; humans: number; bots: number; metrics: GameMetrics; pacing: PacingSummary };

export function pacingSummary(pace: Pace, endAt: number): PacingSummary {
  const ev = pace.events;
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);
  const moveGaps: number[] = [];
  const rounds = new Map<number, { first: number; last: number }>();
  const lastBySeat = new Map<number, PaceEvent>();
  const downtime: number[] = [];
  ev.forEach((e, i) => {
    const prev = ev[i - 1];
    if (prev && prev.round === e.round) moveGaps.push(e.t - prev.t);
    const r = rounds.get(e.round);
    rounds.set(e.round, r ? { first: r.first, last: e.t } : { first: e.t, last: e.t });
    const mine = lastBySeat.get(e.seat);
    if (e.by === 'human' && mine && mine.round === e.round) downtime.push(e.t - mine.t);
    lastBySeat.set(e.seat, e);
  });
  return {
    durationMs: endAt - pace.startedAt,
    moves: ev.length,
    botMoves: ev.filter((e) => e.by === 'bot').length,
    standInMoves: ev.filter((e) => e.by === 'standIn').length,
    disconnects: pace.disconnects,
    avgMoveMs: avg(moveGaps),
    avgRoundMs: avg([...rounds.values()].map((r) => r.last - r.first)),
    avgDowntimeMs: avg(downtime),
    partial: pace.restored,
  };
}

/** What is saved of a room (H01): everything except live connections and pending timers. */
export type RoomSnapshot = {
  code: string;
  hostId: string;
  status: 'lobby' | 'inGame';
  settings: GameSettings;
  game: AnyGame | null;
  /** Missing in rooms saved before D-110, as are the `botRounds` below: such a game isn't in the statistics. */
  gameId?: string | null;
  /** The round break was running: the next round is dealt again after a fresh break. */
  roundBreak: boolean;
  /** For how long nobody has been there. Not the time of day: the hours in which the server is off don't count. */
  emptyMs?: number;
  seats: { id: string; name: string; token: string; bot: BotLevel | null; ready: boolean; recentActionIds: string[]; botRounds?: number[] }[];
};

// ---- either game: the classic one or Sealed Fate (EX1) --------------------------------------
// The room logic (turns, bots, round breaks, saving) is the same for both; these few functions pick
// the right engine.
type AnyGame = GameState | ExtremeState;
const isExtreme = (g: AnyGame): g is ExtremeState => (g as ExtremeState).kind === 'extreme';
const viewOf = (g: AnyGame, id: string) => (isExtreme(g) ? getExtremeView(g, id) : getPlayerView(g, id));
const actorOf = (g: AnyGame) => (isExtreme(g) ? extremeCurrentPlayer(g) : currentPlayerId(g));
function applyAny(g: AnyGame, a: Action | ExtremeAction): { ok: true; state: AnyGame } | { ok: false; error: EngineError } {
  return isExtreme(g) ? applyExtremeAction(g, a as ExtremeAction) : applyAction(g, a as Action);
}
const extremeMoves = (g: ExtremeState) => g.phase === 'predict' || g.phase === 'playing' || g.phase === 'returnSeal';
function extremeDelay(g: ExtremeState): number {
  if (g.phase !== 'playing') return BOT_DELAY.bid;
  return g.currentTrick.length === 0 && g.lastTrick ? BOT_DELAY.play + BOT_DELAY.afterTrick : BOT_DELAY.play;
}
const extremeKey = (g: ExtremeState, id: string | null) =>
  `x|${g.round}|${g.phase}|${id}|${g.currentTrick.length}|${Object.values(g.tricksWon).reduce((a, b) => a + b, 0)}`;

/**
 * What is wrong with a saved room, or null (FIX-13). Tries once what the server is going to do with it: show everybody
 * the game, deal the next round, let a bot move. Damage that shows only then would stop the server, in a timer.
 */
function damageOf(snap: RoomSnapshot): string | null {
  try {
    const texts = [snap.code, snap.hostId, ...snap.seats.flatMap((s) => [s.id, s.name, s.token])];
    if (!texts.every((x) => typeof x === 'string')) return 'its code or something of a seat is missing';
    const g = snap.game;
    if (!g) return null;
    for (const s of snap.seats) viewOf(g, s.id);
    if (g.phase === 'roundOver') applyAny(g, { type: 'startNextRound' });
    const id = actorOf(g);
    if (id && isExtreme(g)) chooseExtremeBotMove(getExtremeView(g, id));
    else if (id && !isExtreme(g)) chooseBotMove(getPlayerView(g, id), STAND_IN_LEVEL, { seen: cardsPlayedThisRound(g) });
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** Names a moment of the game: another one as soon as somebody has moved. */
const stepOf = (g: AnyGame): string => (isExtreme(g) ? extremeKey(g, actorOf(g)) : turnKey(g, actorOf(g)));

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
  private reports = new WeakMap<Client, number>();
  private now: () => number;
  private log: (msg: string) => void;
  private schedule: Scheduler;
  private roundBreakMs: number;
  private onChange: () => void;
  private onGameOver: (record: GameRecord) => void;

  constructor(
    opts: {
      now?: () => number;
      log?: (msg: string) => void;
      schedule?: Scheduler;
      roundBreakMs?: number;
      /** Called after any change worth saving (see `snapshot`). */
      onChange?: () => void;
      /** Metrics (X03): called once when a game ends, with its anonymous record. */
      onGameOver?: (record: GameRecord) => void;
    } = {},
  ) {
    this.now = opts.now ?? Date.now;
    this.log = opts.log ?? (() => {});
    this.schedule = opts.schedule ?? realScheduler;
    this.roundBreakMs = opts.roundBreakMs ?? ROUND_BREAK_MS;
    this.onChange = opts.onChange ?? (() => {});
    this.onGameOver = opts.onGameOver ?? (() => {});
  }

  /** Every room, ready to be saved. */
  snapshot(): RoomSnapshot[] {
    return [...this.rooms.values()].map((r) => ({
      code: r.code,
      hostId: r.hostId,
      status: r.status,
      settings: r.settings,
      game: r.game,
      gameId: r.gameId,
      roundBreak: r.nextRoundAt !== null,
      emptyMs: r.emptySince === null ? 0 : this.now() - r.emptySince,
      seats: r.seats.map((s) => ({ id: s.id, name: s.name, token: s.token, bot: s.bot, ready: s.ready, recentActionIds: s.recentActionIds, botRounds: s.botRounds })),
    }));
  }

  /**
   * Bring back saved rooms after a restart. Nobody is connected yet: every human counts as
   * disconnected from now, so clients that reconnect with their token get their seat back, lobby
   * seats are dropped after the usual grace period, and bots wait until someone is back.
   * Returns the damaged rooms, which stay out.
   */
  restore(snapshots: RoomSnapshot[]): RoomSnapshot[] {
    const t = this.now();
    const damaged: RoomSnapshot[] = [];
    for (const snap of snapshots) {
      const damage = damageOf(snap);
      if (damage !== null) {
        damaged.push(snap);
        this.log(`[${snap?.code ?? '?'}] damaged, not restored: ${damage}`);
        continue;
      }
      if (this.rooms.has(snap.code)) continue;
      const room: Room = {
        code: snap.code,
        hostId: snap.hostId,
        status: snap.status,
        settings: { ...DEFAULT_SETTINGS, ...snap.settings },
        game: snap.game ? (isExtreme(snap.game) ? snap.game : { ...snap.game, duel: snap.game.duel ?? null }) : null,
        gameId: snap.gameId ?? null,
        seats: snap.seats.map((s) => ({
          ...s,
          botRounds: s.botRounds ?? [],
          clients: new Set<Client>(),
          disconnectedAt: s.bot ? null : t,
          standIn: false,
        })),
        emptySince: t - (snap.emptyMs ?? 0),
        nextRoundAt: null,
        cancelNextRound: null,
        cancelBot: null,
        turnKey: '',
        turnSince: t,
        pace: snap.status === 'inGame' ? { startedAt: t, events: [], disconnects: 0, restored: true, recorded: false } : null,
      };
      this.rooms.set(room.code, room);
      for (const seat of room.seats) if (!seat.bot) this.byToken.set(seat.token, { code: room.code, playerId: seat.id });
      if (snap.roundBreak && room.game?.phase === 'roundOver') this.startRoundBreak(room);
    }
    if (snapshots.length) this.log(`restored ${snapshots.length - damaged.length} room(s)`);
    return damaged;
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
        return this.action(client, msg.actionId, msg.action, msg.step);
      case 'rename':
        return this.rename(client, msg.name);
      case 'ready':
        return this.setReady(client, msg.ready);
      case 'addBot':
        return this.addBot(client, msg.level);
      case 'removeBot':
        return this.removeBot(client, msg.playerId);
      case 'report':
        return this.report(client, msg.message);
      case 'pong':
        return; // keep-alive (B1): the message itself is the point, nothing to do
    }
  }

  /** Error reporting (O02): log a client's uncaught error, at most a few per connection. */
  private report(client: Client, message: string): void {
    const n = (this.reports.get(client) ?? 0) + 1;
    this.reports.set(client, n);
    if (n > MAX_REPORTS) return;
    const ctx = this.context(client);
    this.log(`[client error]${ctx ? ` [${ctx.room.code}] ${ctx.seat.name}:` : ''} ${message.replace(/[\x00-\x1f]/g, ' ')}`);
  }

  disconnect(client: Client): void {
    const ctx = this.context(client);
    this.byClient.delete(client);
    if (!ctx) return;
    ctx.seat.clients.delete(client);
    if (ctx.seat.clients.size === 0) {
      ctx.seat.disconnectedAt = this.now();
      if (ctx.room.status === 'inGame' && ctx.room.pace) ctx.room.pace.disconnects += 1;
      this.log(`[${ctx.room.code}] ${ctx.seat.name} disconnected`);
    }
    this.touchEmpty(ctx.room);
    this.broadcastRoom(ctx.room);
    this.scheduleBot(ctx.room);
  }

  /** Call periodically: drops stale lobby seats and abandoned rooms. */
  sweep(): void {
    const t = this.now();
    for (const room of [...this.rooms.values()]) {
      // Nobody waits for anybody in an empty lobby: the seats and the invitation stay as long as the room.
      if (room.status === 'lobby' && room.emptySince === null) {
        const stale = room.seats.filter((s) => s.disconnectedAt !== null && t - s.disconnectedAt > LOBBY_GRACE_MS);
        for (const seat of stale) this.removeSeat(room, seat);
      }
      const host = room.seats.find((s) => s.id === room.hostId);
      if (room.status === 'inGame' && host && host.disconnectedAt !== null && t - host.disconnectedAt > LOBBY_GRACE_MS && this.passHost(room)) this.broadcastRoom(room);
      if (this.rooms.has(room.code) && room.emptySince !== null && t - room.emptySince > EMPTY_ROOM_TTL_MS) {
        this.deleteRoom(room);
      }
    }
  }

  // ---- handlers -------------------------------------------------------------

  private create(client: Client, rawName: string): void {
    const name = cleanName(rawName);
    if (!name) return sendError(client, 'BAD_MESSAGE', 'please enter a name');
    if (this.rooms.size >= MAX_ROOMS) this.dropEmptiest();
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
      gameId: null,
      emptySince: null,
      nextRoundAt: null,
      cancelNextRound: null,
      cancelBot: null,
      turnKey: '',
      turnSince: 0,
      pace: null,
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
    // Sent twice (a quick double click): they sit here already, and a second seat would leave a ghost in the first (FIX-12).
    const here = this.context(client);
    if (here?.room === room) {
      if (room.status === 'lobby') this.rename(client, name);
      return this.attach(client, room, here.seat);
    }
    this.detach(client);

    if (room.status === 'inGame') {
      // Reclaim a disconnected seat by name (e.g. after switching device).
      const seat = room.seats.find((s) => !s.bot && s.clients.size === 0 && s.name.toLowerCase() === name.toLowerCase());
      if (!seat) return sendError(client, 'GAME_IN_PROGRESS', 'a game is in progress in this room');
      const wait = seat.left ? 0 : (seat.disconnectedAt ?? 0) + SEAT_HELD_MS - this.now();
      if (wait > 0) return sendError(client, 'GAME_IN_PROGRESS', `${seat.name} has only just lost the connection. If that is you, try again in ${Math.ceil(wait / 1000)} seconds`);
      this.byToken.delete(seat.token);
      seat.token = newToken();
      this.log(`[${room.code}] ${name} reclaimed their seat`);
      return this.attach(client, room, seat);
    }

    if (room.seats.length >= MAX_PLAYERS) return sendError(client, 'ROOM_FULL', `rooms hold up to ${MAX_PLAYERS} players`);
    // Same name as someone already here? They still join; the clash is shown and must be resolved.
    const seat = this.newSeat(name);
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
    // Leaving counts for all of their tabs and devices: one left open would hold the seat, and the table would wait for it.
    for (const c of ctx.seat.clients) {
      this.byClient.delete(c);
      c.send({ t: 'left' });
      sendError(c, 'LEFT_ELSEWHERE', 'you left this room in another window');
    }
    ctx.seat.clients.clear();
    if (ctx.room.status === 'lobby') {
      this.removeSeat(ctx.room, ctx.seat);
    } else {
      // Mid-game the seat stays (the game cannot continue without it); it shows as disconnected.
      ctx.seat.disconnectedAt = this.now();
      ctx.seat.left = true;
      // Nor does a tab whose line is down just now sit down again by itself.
      this.byToken.delete(ctx.seat.token);
      ctx.seat.token = newToken();
      if (ctx.room.hostId === ctx.seat.id) this.passHost(ctx.room);
      this.touchEmpty(ctx.room);
      this.broadcastRoom(ctx.room);
      this.scheduleBot(ctx.room);
    }
  }

  private rename(client: Client, rawName: string): void {
    const ctx = this.context(client);
    if (!ctx) return sendError(client, 'NOT_IN_ROOM', 'join a room first');
    if (ctx.room.status !== 'lobby') return sendError(client, 'GAME_IN_PROGRESS', 'names can only be changed in the lobby');
    const name = cleanName(rawName);
    if (!name) return sendError(client, 'BAD_MESSAGE', 'please enter a name');
    if (name === ctx.seat.name) return;
    this.log(`[${ctx.room.code}] ${ctx.seat.name} is now called ${name}`);
    ctx.seat.name = name;
    ctx.seat.ready = false;
    this.broadcastRoom(ctx.room);
  }

  private setReady(client: Client, ready: boolean): void {
    const ctx = this.context(client);
    if (!ctx) return sendError(client, 'NOT_IN_ROOM', 'join a room first');
    if (ctx.room.status !== 'lobby') return;
    if (ready && nameClashes(ctx.room.seats).has(ctx.seat)) {
      return sendError(client, 'NAME_TAKEN', `someone here is already called ${ctx.seat.name}: change your name first`);
    }
    ctx.seat.ready = ready;
    this.broadcastRoom(ctx.room);
  }

  private addBot(client: Client, level: BotLevel): void {
    const ctx = this.requireHost(client);
    if (!ctx) return;
    const { room } = ctx;
    if (room.status !== 'lobby') return sendError(client, 'GAME_IN_PROGRESS', 'bots can only be added in the lobby');
    if (room.seats.length >= MAX_PLAYERS) return sendError(client, 'ROOM_FULL', `rooms hold up to ${MAX_PLAYERS} players`);
    const taken = room.seats.map((s) => s.name);
    const free = BOT_NAMES.filter((n) => !taken.includes(n));
    const name = uniqueName(free[randomInt(free.length || 1)] ?? 'Bot', taken);
    const seat = this.newSeat(name);
    seat.bot = level;
    seat.ready = true;
    room.seats.push(seat);
    this.log(`[${room.code}] bot ${name} (${level}) added`);
    this.broadcastRoom(room);
  }

  private removeBot(client: Client, playerId: string): void {
    const ctx = this.requireHost(client);
    if (!ctx) return;
    const { room } = ctx;
    if (room.status !== 'lobby') return sendError(client, 'GAME_IN_PROGRESS', 'bots can only be removed in the lobby');
    const seat = room.seats.find((s) => s.id === playerId && s.bot);
    if (!seat) return sendError(client, 'BAD_MESSAGE', 'no such bot');
    this.removeSeat(room, seat);
  }

  private updateSettings(client: Client, settings: GameSettings): void {
    const ctx = this.requireHost(client);
    if (!ctx) return;
    if (ctx.room.status !== 'lobby') return sendError(client, 'GAME_IN_PROGRESS', 'cannot change settings during a game');
    ctx.room.settings = settings;
    // New rules: everyone confirms again.
    for (const s of ctx.room.seats) if (!s.bot) s.ready = false;
    this.broadcastRoom(ctx.room);
  }

  private start(client: Client): void {
    const ctx = this.requireHost(client);
    if (!ctx) return;
    const { room } = ctx;
    if (room.status !== 'lobby') return sendError(client, 'GAME_IN_PROGRESS', 'the game already started');
    const n = room.seats.length;
    if (n < MIN_PLAYERS) return sendError(client, 'NOT_ENOUGH_PLAYERS', `need at least ${MIN_PLAYERS} players`);
    const taken = nameClashes(room.seats);
    if (taken.size > 0) return sendError(client, 'NAME_TAKEN', 'two players have the same name; one of them must change it');
    const waiting = room.seats.filter((s) => !s.bot && !s.ready);
    if (waiting.length > 0) return sendError(client, 'NOT_READY', `waiting for ${waiting.map((s) => s.name).join(', ')} to be ready`);
    try {
      if (room.settings.game === 'extreme') {
        room.game = createExtremeGame({
          players: room.seats.map((s) => ({ id: s.id, name: s.name })),
          config: createExtremeConfig(n, room.settings.magicianStart5 ? MAGICIAN_START_LOW : MAGICIAN_START),
          seed: randomInt(2 ** 32),
        });
      } else {
      // Rooms saved by an older server may miss newer settings.
      const s = { ...DEFAULT_SETTINGS, ...room.settings };
      const config = createConfig({
        playerCount: n,
        ...(n === 12 ? { preset: room.settings.preset } : {}),
        forbidBidSumEqualsHandSize: room.settings.forbidBidSumEqualsHandSize,
        mayTrumpInsteadOfFollowing: room.settings.mayTrumpInsteadOfFollowing,
        colourAfterWizardLead: room.settings.colourAfterWizardLead,
        trumpRule: room.settings.trumpRule,
        ...deckOptions({ extraColours: s.extraColours, cardsPerColour: s.cardsPerColour, rounds: chosenRounds(s, n) }),
        modifiers: {
          halfBlind: room.settings.halfBlind,
          teams: room.settings.teams,
          sideBets: room.settings.sideBets,
          doubleEdge: room.settings.doubleEdge,
          doubleEdgeOnce: room.settings.doubleEdgeOnce,
          chaos: room.settings.chaos,
          wild: room.settings.wild ?? false,
        },
        firstDealer: randomInt(n),
      });
      room.game = createGame({
        players: room.seats.map((s) => ({ id: s.id, name: s.name })),
        config,
        seed: randomInt(2 ** 32),
      });
      }
    } catch (e) {
      return sendError(client, 'BAD_MESSAGE', (e as Error).message);
    }
    room.status = 'inGame';
    room.gameId = randomBytes(9).toString('base64url');
    for (const s of room.seats) s.botRounds = [];
    room.pace = { startedAt: this.now(), events: [], disconnects: 0, restored: false, recorded: false };
    this.log(`[${room.code}] game started with ${n} players`);
    this.broadcastRoom(room);
    this.broadcastGame(room);
  }

  private backToLobby(client: Client): void {
    const ctx = this.requireHost(client);
    if (!ctx) return;
    this.clearRoundBreak(ctx.room);
    for (const s of ctx.room.seats) {
      if (ctx.room.game && ctx.room.gameId && !s.bot && s.clients.size === 0) {
        s.missed = { t: 'missed', view: viewOf(ctx.room.game, s.id), gameId: ctx.room.gameId, botRounds: s.botRounds };
      }
      s.standIn = false;
      s.ready = s.bot !== null;
    }
    ctx.room.status = 'lobby';
    ctx.room.game = null;
    for (const s of ctx.room.seats) s.recentActionIds = [];
    this.broadcastRoom(ctx.room);
    this.broadcastGame(ctx.room);
  }

  private action(client: Client, actionId: string, action: ClientAction, step?: string): void {
    const ctx = this.context(client);
    if (!ctx) return sendError(client, 'NOT_IN_ROOM', 'join a room first', actionId);
    const { room, seat } = ctx;
    if (!room.game) return sendError(client, 'WRONG_PHASE', 'no game in progress', actionId);

    if (seat.recentActionIds.includes(actionId)) return; // duplicate (e.g. resent after reconnect)
    seat.recentActionIds.push(actionId);
    if (seat.recentActionIds.length > 50) seat.recentActionIds.shift();

    // Meant for an earlier table (a second click before the answer to the first): the picture of this one is on its way.
    if (step !== undefined && step !== stepOf(room.game)) return this.log(`[${room.code}] ignored ${action.type} from ${seat.name}: too late`);

    const result = applyAny(room.game, { ...action, playerId: seat.id } as Action | ExtremeAction);
    if (!result.ok) {
      // Rejected moves are normal now and then (a late click); many in a row point to a client bug.
      this.log(`[${room.code}] rejected ${action.type} from ${seat.name}: ${result.error.code}`);
      return sendError(client, result.error.code, result.error.message, actionId);
    }
    this.moved(room, seat, 'human', result.state);
  }

  /** A move was accepted: store the new state, note it for the metrics, and tell everyone. */
  private moved(room: Room, seat: Seat, by: PaceEvent['by'], next: AnyGame): void {
    const round = room.game?.round ?? next.round;
    room.game = next;
    room.pace?.events.push({ t: this.now(), seat: room.seats.indexOf(seat), round, by });
    if (next.phase === 'roundOver') this.startRoundBreak(room);
    if (next.phase === 'gameOver') this.recordGame(room);
    this.broadcastGame(room);
  }

  /** Metrics (X03): one anonymous record per finished game. */
  private recordGame(room: Room): void {
    // Metrics cover the classic game (design notes §9); Sealed Fate has its own measures, not defined yet.
    if (!room.game || isExtreme(room.game) || !room.pace || room.pace.recorded) return;
    room.pace.recorded = true;
    const bots = room.seats.filter((s) => s.bot).length;
    this.onGameOver({
      finishedAt: new Date(this.now()).toISOString(),
      humans: room.seats.length - bots,
      bots,
      metrics: gameMetrics(room.game),
      pacing: pacingSummary(room.pace, this.now()),
    });
    this.log(`[${room.code}] game over; metrics recorded`);
  }

  // ---- bots -----------------------------------------------------------------

  /**
   * After every change: if the player to act is a bot, or a disconnected human, schedule a bot
   * move. Bots move after a short, readable delay; a disconnected human gets STAND_IN_AFTER_MS
   * from the start of their turn (or from when they dropped) before a medium bot plays for them.
   */
  private scheduleBot(room: Room): void {
    room.cancelBot?.();
    room.cancelBot = null;
    const g = room.game;
    if (room.status !== 'inGame' || !g || !(isExtreme(g) ? extremeMoves(g) : awaitsMove(g))) return;
    const id = actorOf(g);
    const seat = room.seats.find((s) => s.id === id);
    if (!id || !seat) return;
    const key = isExtreme(g) ? extremeKey(g, id) : turnKey(g, id);
    if (key !== room.turnKey) {
      room.turnKey = key;
      room.turnSince = this.now();
    }
    const away = !seat.bot && seat.clients.size === 0;
    if (!seat.bot && !away) return;
    // Nobody is watching (everyone disconnected): pause until someone comes back.
    if (!room.seats.some((s) => s.clients.size > 0)) return;
    let delay = isExtreme(g) ? extremeDelay(g) : botDelay(g);
    if (away && !seat.standIn) {
      const since = Math.max(room.turnSince, seat.disconnectedAt ?? 0);
      delay = Math.max(delay, since + STAND_IN_AFTER_MS - this.now());
    }
    room.cancelBot = this.schedule(() => {
      room.cancelBot = null;
      this.botMove(room, id);
    }, delay);
  }

  private botMove(room: Room, playerId: string): void {
    const g = room.game;
    if (!g || actorOf(g) !== playerId || !this.rooms.has(room.code)) return;
    const seat = room.seats.find((s) => s.id === playerId);
    if (!seat) return;
    const away = !seat.bot && seat.clients.size === 0;
    if (!seat.bot && !away) return;
    const move = isExtreme(g)
      ? chooseExtremeBotMove(getExtremeView(g, playerId))
      : chooseBotMove(getPlayerView(g, playerId), seat.bot ?? STAND_IN_LEVEL, { seen: cardsPlayedThisRound(g) });
    const result = move && applyAny(g, { ...move, playerId } as Action | ExtremeAction);
    if (!result || !result.ok) {
      this.log(`[${room.code}] bot move failed for ${seat.name}: ${result ? result.error.code : 'no move'}`);
      return;
    }
    // The dice after the last round are luck, not play.
    if (away && g.phase !== 'duel' && !seat.botRounds.includes(g.round)) seat.botRounds.push(g.round);
    if (away && !seat.standIn) {
      seat.standIn = true;
      this.log(`[${room.code}] a bot is playing for ${seat.name}`);
      this.broadcastRoom(room);
    }
    this.moved(room, seat, seat.bot ? 'bot' : 'standIn', result.state);
  }

  /** Round over: everyone sees the scores for a while, then the server deals the next round itself. */
  private startRoundBreak(room: Room): void {
    this.clearRoundBreak(room);
    room.nextRoundAt = this.now() + this.roundBreakMs;
    room.cancelNextRound = this.schedule(() => {
      room.cancelNextRound = null;
      room.nextRoundAt = null;
      if (!room.game || room.game.phase !== 'roundOver' || !this.rooms.has(room.code)) return;
      const r = applyAny(room.game, { type: 'startNextRound' });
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
    // The first one back in an empty lobby: from now on somebody waits for the others.
    if (room.status === 'lobby' && room.emptySince !== null) for (const s of room.seats) if (s.disconnectedAt !== null) s.disconnectedAt = this.now();
    seat.clients.add(client);
    seat.disconnectedAt = null;
    seat.left = false;
    const wasStoodIn = seat.standIn;
    seat.standIn = false;
    if (wasStoodIn) this.log(`[${room.code}] ${seat.name} is back; their bot steps aside`);
    room.emptySince = null;
    this.byClient.set(client, { code: room.code, playerId: seat.id });
    client.send({ t: 'joined', code: room.code, playerId: seat.id, token: seat.token });
    this.broadcastRoom(room);
    client.send(this.gameMessage(room, seat));
    if (seat.missed) client.send(seat.missed);
    delete seat.missed;
    this.scheduleBot(room); // cancels a pending stand-in move for this player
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
    if (!room.seats.some((s) => !s.bot)) return this.deleteRoom(room);
    if (room.hostId === seat.id) {
      const next = room.seats.find((s) => !s.bot && s.clients.size > 0) ?? room.seats.find((s) => !s.bot)!;
      room.hostId = next.id;
    }
    this.touchEmpty(room);
    this.broadcastRoom(room);
  }

  /** The host is gone during a game: somebody who is here takes over, or nobody could start another one (D-129). */
  private passHost(room: Room): boolean {
    const next = room.seats.find((s) => !s.bot && s.clients.size > 0);
    if (next) room.hostId = next.id;
    return next !== undefined;
  }

  /** The server is full: the room that nobody has been in for longest goes, unless its people may be back in a moment. */
  private dropEmptiest(): void {
    let oldest: Room | null = null;
    for (const r of this.rooms.values()) if (r.emptySince !== null && (!oldest || r.emptySince < oldest.emptySince!)) oldest = r;
    if (oldest && this.now() - oldest.emptySince! > LOBBY_GRACE_MS) this.deleteRoom(oldest);
  }

  private deleteRoom(room: Room): void {
    this.clearRoundBreak(room);
    room.cancelBot?.();
    room.cancelBot = null;
    for (const seat of room.seats) {
      this.byToken.delete(seat.token);
      for (const c of seat.clients) {
        this.byClient.delete(c);
        c.send({ t: 'left' });
      }
    }
    this.rooms.delete(room.code);
    this.log(`[${room.code}] closed`);
    this.onChange();
  }

  private touchEmpty(room: Room): void {
    const anyone = room.seats.some((s) => s.clients.size > 0);
    room.emptySince = anyone ? null : (room.emptySince ?? this.now());
  }

  private broadcastRoom(room: Room): void {
    const clashes = nameClashes(room.seats);
    // A player whose name clashes can't stay ready (e.g. an earlier player renamed to their name).
    for (const s of clashes) s.ready = false;
    const view: RoomView = {
      code: room.code,
      status: room.status,
      settings: room.settings,
      players: room.seats.map((s) => ({
        id: s.id,
        name: s.name,
        connected: s.bot !== null || s.clients.size > 0,
        isHost: s.id === room.hostId,
        bot: s.bot,
        standIn: s.standIn,
        ready: s.ready,
        nameTaken: clashes.has(s),
      })),
    };
    for (const seat of room.seats) for (const c of seat.clients) c.send({ t: 'room', room: view });
    this.onChange();
  }

  private broadcastGame(room: Room): void {
    for (const seat of room.seats) {
      if (seat.clients.size === 0) continue;
      const msg = this.gameMessage(room, seat);
      for (const c of seat.clients) c.send(msg);
    }
    this.scheduleBot(room);
    this.onChange();
  }

  /** The game as this seat may see it. */
  private gameMessage(room: Room, seat: Seat): ServerMessage {
    return {
      t: 'game',
      view: room.game ? viewOf(room.game, seat.id) : null,
      ...(room.nextRoundAt !== null ? { nextRoundInMs: Math.max(0, room.nextRoundAt - this.now()) } : {}),
      ...(room.game && room.gameId ? { gameId: room.gameId, botRounds: seat.botRounds } : {}),
      ...(room.game ? { step: stepOf(room.game) } : {}),
    };
  }

  private newSeat(name: string): Seat {
    const seat: Seat = {
      id: `p_${randomBytes(4).toString('hex')}`,
      name,
      token: newToken(),
      clients: new Set(),
      disconnectedAt: null,
      recentActionIds: [],
      bot: null,
      standIn: false,
      ready: false,
      botRounds: [],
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

/**
 * Seats whose name (ignoring case) is already used by a seat that joined earlier.
 * The earliest one keeps the name; every later one is a clash.
 */
function nameClashes(seats: readonly Seat[]): Set<Seat> {
  const seen = new Set<string>();
  const clashes = new Set<Seat>();
  for (const s of seats) {
    const key = s.name.toLowerCase();
    if (seen.has(key)) clashes.add(s);
    else seen.add(key);
  }
  return clashes;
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
    case 'pong':
      return { t: o.t };
    case 'addBot':
      return BOT_LEVELS.includes(o.level as BotLevel) ? { t: 'addBot', level: o.level as BotLevel } : null;
    case 'removeBot':
      return isStr(o.playerId, 40) ? { t: 'removeBot', playerId: o.playerId } : null;
    case 'report':
      return typeof o.message === 'string' ? { t: 'report', message: o.message.slice(0, 300) } : null;
    case 'rename':
      return isStr(o.name) ? { t: 'rename', name: o.name } : null;
    case 'ready':
      return typeof o.ready === 'boolean' ? { t: 'ready', ready: o.ready } : null;
    case 'settings': {
      const s = o.settings as Record<string, unknown> | undefined;
      if (!s || typeof s !== 'object') return null;
      if (!isStr(s.preset) || !PRESETS.includes(s.preset)) return null;
      if (typeof s.forbidBidSumEqualsHandSize !== 'boolean') return null;
      if (s.trumpRule !== 'leadEachTrick' && s.trumpRule !== 'standard') return null;
      if (typeof s.mayTrumpInsteadOfFollowing !== 'boolean') return null;
      // Older clients don't send this field: fall back to the default.
      const colourAfterWizardLead = typeof s.colourAfterWizardLead === 'boolean' ? s.colourAfterWizardLead : DEFAULT_SETTINGS.colourAfterWizardLead;
      const halfBlind = typeof s.halfBlind === 'boolean' ? s.halfBlind : DEFAULT_SETTINGS.halfBlind;
      const teams = typeof s.teams === 'boolean' ? s.teams : DEFAULT_SETTINGS.teams;
      const sideBets = typeof s.sideBets === 'boolean' ? s.sideBets : DEFAULT_SETTINGS.sideBets;
      const flag = (k: 'doubleEdge' | 'doubleEdgeOnce' | 'chaos' | 'wild' | 'short' | 'magicianStart5') => (typeof s[k] === 'boolean' ? (s[k] as boolean) : DEFAULT_SETTINGS[k]);
      if (s.game !== undefined && s.game !== 'classic' && s.game !== 'extreme') return null;
      // Deck options: small whole numbers or null (the engine checks the ranges when the game starts).
      const int = (v: unknown, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : null);
      if (s.extraColours !== undefined && int(s.extraColours, 2) === null) return null;
      if (s.cardsPerColour !== undefined && s.cardsPerColour !== null && int(s.cardsPerColour, 99) === null) return null;
      if (s.rounds !== undefined && s.rounds !== null && int(s.rounds, 99) === null) return null;
      return {
        t: 'settings',
        settings: {
          preset: s.preset,
          forbidBidSumEqualsHandSize: s.forbidBidSumEqualsHandSize,
          trumpRule: s.trumpRule,
          mayTrumpInsteadOfFollowing: s.mayTrumpInsteadOfFollowing,
          colourAfterWizardLead,
          halfBlind,
          teams,
          sideBets,
          doubleEdge: flag('doubleEdge'),
          doubleEdgeOnce: flag('doubleEdgeOnce'),
          chaos: flag('chaos'),
          wild: flag('wild'),
          game: (s.game as 'classic' | 'extreme' | undefined) ?? 'classic',
          magicianStart5: flag('magicianStart5'),
          extraColours: (s.extraColours as number | undefined) ?? 0,
          cardsPerColour: (s.cardsPerColour as number | null | undefined) ?? null,
          rounds: (s.rounds as number | null | undefined) ?? null,
          short: flag('short'),
        },
      };
    }
    case 'action': {
      if (!isStr(o.actionId, 64) || o.actionId.length === 0) return null;
      if (o.step !== undefined && !isStr(o.step)) return null;
      const a = o.action as Record<string, unknown> | undefined;
      if (!a || typeof a !== 'object') return null;
      let action: ClientAction | null = null;
      if (a.type === 'bid' && typeof a.bid === 'number') {
        const sb = a.sideBet as Record<string, unknown> | null | undefined;
        if (sb === undefined || sb === null) action = { type: 'bid', bid: a.bid };
        else if (typeof sb === 'object' && isStr(sb.target, 40) && typeof sb.tricks === 'number') {
          action = { type: 'bid', bid: a.bid, sideBet: { target: sb.target, tricks: sb.tricks } };
        }
      }
      else if (a.type === 'play' && isStr(a.cardId, 10)) action = { type: 'play', cardId: a.cardId };
      else if (a.type === 'duelGuess' && typeof a.guess === 'number') action = { type: 'duelGuess', guess: a.guess };
      else if (a.type === 'adjustBid' && isStr(a.target, 40) && typeof a.delta === 'number') action = { type: 'adjustBid', target: a.target, delta: a.delta };
      else if (a.type === 'skipAdjust') action = { type: 'skipAdjust' };
      // Sealed Fate (EX1)
      else if (a.type === 'takeMagician') action = { type: 'takeMagician' };
      else if (a.type === 'returnSeal' && isStr(a.seal, 10)) action = { type: 'returnSeal', seal: a.seal };
      else if (a.type === 'predict' && a.seals && typeof a.seals === 'object') {
        const seals = a.seals as Record<string, unknown>;
        if (Object.keys(seals).length <= 6 && Object.entries(seals).every(([k, v]) => isStr(k, 10) && typeof v === 'number')) {
          action = { type: 'predict', seals: seals as Record<string, number> };
        }
      }
      else if (a.type === 'chooseTrump' && ALL_SUITS.includes(a.suit as Suit)) action = { type: 'chooseTrump', suit: a.suit as Suit };
      return action ? { t: 'action', actionId: o.actionId, action, ...(o.step !== undefined ? { step: o.step } : {}) } : null;
    }
    default:
      return null;
  }
}
