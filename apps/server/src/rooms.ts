// Room + session management, independent of the transport so it can be unit-tested.
// The server is authoritative: GameState lives here and clients only get PlayerView.
//
// Behaviour for v1 (friends over a Cloudflare tunnel):
// - Rooms live in memory. Restarting the server ends all games.
// - Joining is only possible in the lobby; during a game, a player can come back with
//   their session token (automatic after a refresh) or by joining with the same name
//   while their seat is disconnected (e.g. switched device).
// - A disconnected player keeps their seat. When it is their turn, the game waits
//   STAND_IN_AFTER_MS, then a medium bot plays for them until they come back (D-020).
//   The host can always end the game (back to lobby). A host who leaves during a game, or is away for LOBBY_GRACE_MS,
//   hands the role to somebody who is there.
// - Somebody who is there but doesn't move holds everybody up. Nothing happens by itself (people think, or fetch a drink), but after
//   IDLE_AFTER_MS the host can let a bot play for them until they are back, and in the lobby take them out of the room (D-156).
// - The host can add computer players ("bots", easy/medium/hard) in the lobby.
// - Names: two players may join with the same name, but the later one is flagged (nameTaken)
//   and must rename before they can get ready. The host can only start when every human is
//   ready. Renaming is only possible in the lobby (names are fixed during a game, which also
//   keeps "rejoin with the same name" unambiguous).
// - Lobby players who stay disconnected for LOBBY_GRACE_MS are removed. The room stays, also without any seat, so that
//   the invitation goes on working (D-129); whoever comes first is its host.
// - Rooms with nobody connected for EMPTY_ROOM_TTL_MS are deleted. One page can open MAX_CREATES rooms in CREATE_WINDOW_MS, and if
//   there are MAX_ROOMS, a new one takes the place of the one that has been empty the longest (D-156).
// - Chat and emotes (C01) go to everyone in the room. The room keeps the last CHAT_HISTORY messages
//   until it closes; what people write is never put in the server log.
// - Ranked play (R01): people wait in a queue, and three or four with similar ratings get a room of their own that is in
//   the game at once. Nobody is its host, the rules are fixed, and nobody can join by code. Only the
//   same browser gets a seat back. A turn has a time limit; whoever is played by a bot at the end is placed last.
// - After RANKED_BOTS_AFTER_MS without a table, bots with ratings of their own take the empty seats (D-151). They are
//   opponents (`seat.bot`), not to be confused with a bot that stands in for a player (`seat.standIn`). Such a match goes
//   on when all its people have left, so leaving doesn't get anybody out of losing it.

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
  deckSize,
  extremeCurrentPlayer,
  gameWinner,
  gameMetrics,
  getExtremeView,
  getPlayerView,
  withDuel,
} from '@wizard/game-engine';
import type { Action, BotLevel, EngineError, ExtremeAction, ExtremeState, GameMetrics, GameState, Player, Suit } from '@wizard/game-engine';
import {
  CHAT_BURST,
  CHAT_HISTORY,
  CHAT_WINDOW_MS,
  DEFAULT_SETTINGS,
  EMOTES,
  LADDER_SIZE,
  MAX_CHAT_LENGTH,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  BOT_DELAY,
  awaitsMove,
  botDelay,
  chosenRounds,
  deckOptions,
  isVisible,
  turnKey,
  RANKED_BOTS_AFTER_MS,
  RANKED_MISSES,
  RANKED_ROUNDS,
  RANKED_TURN_MS,
  RANKED_WARN_MS,
  IDLE_AFTER_MS,
  ROUND_BREAK_MS,
  STAND_IN_AFTER_MS,
  STAND_IN_LEVEL,
} from '@wizard/shared-types';
import type {
  ChatEntry,
  ClientAction,
  ClientMessage,
  Emote,
  ErrorReason,
  GameSettings,
  RankedResult,
  RoomView,
  ServerMessage,
} from '@wizard/shared-types';
import { RANKED_SEATS, RatingBook, botFor, isRankKey, levelNow, pickTable, pickWithBots, places, rankId } from './ratings.ts';
import type { BotMix, Waiting } from './ratings.ts';

export const LOBBY_GRACE_MS = 60_000;
/** So many new people may sit down in one room within this time. */
export const MAX_JOINS = 40;
export const JOIN_WINDOW_MS = 60_000;
export const EMPTY_ROOM_TTL_MS = 30 * 60_000;
export const MAX_ROOMS = 500;
/** So many rooms may one connection open within this time. */
export const MAX_CREATES = 10;
export const CREATE_WINDOW_MS = 10 * 60_000;
/** On a full server a game nobody is at keeps its room at least this long: they may be on their way back. */
export const EMPTY_GAME_KEPT_MS = 5 * 60_000;
/** Whoever looks for a ranked match again this soon after their line was lost goes on waiting where they were. */
export const PLACE_KEPT_MS = 60_000;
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
  /** Computer player of this level (no clients ever attach to it). In a ranked match `Ranked.bots` says how it plays. */
  bot: BotLevel | null;
  /** A bot is currently playing for this human, who is disconnected or doesn't move. */
  standIn: boolean;
  /** Lobby: ready to start. */
  ready: boolean;
  /** Rounds of this game in which a bot stood in for them (D-110). */
  botRounds: number[];
  /** The end of a game that they were away for, until they are back (D-129). */
  missed?: ServerMessage;
  /** When this player's latest chat messages were sent (for the rate limit). */
  chatTimes: number[];
  /** Ranked: who this is in the rating book. */
  rankId: string | null;
  /** Ranked: turns in a row that ran out of time. */
  misses: number;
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
  /** Ranked: the turn that has had its extra time for somebody who came back. */
  extendedTurn?: string;
  /** When somebody came back to a table where nobody was: bots begin their pause then, so that there is something to see. */
  seenSince?: number;
  /** Metrics (X03): every move of the running game, for pacing; reset when a game starts. */
  pace: Pace | null;
  /** The latest messages and emotes, oldest first. */
  chat: ChatEntry[];
  /** When somebody new sat down lately. */
  joins: number[];
  ranked: Ranked | null;
  /** The server was restarted and none of the players has come back yet: the table waits for them. */
  restored: boolean;
};
/**
 * A ranked match: its own id (a match is rated once), the names (at the table two Sams are Sam and Sam 2) and
 * ratings at the start by seat, how its bots play (missing in matches saved before there were any), and the outcome.
 */
type Ranked = { match: string; names: Record<string, string>; ratings: Record<string, number>; bots?: Record<string, BotMix>; results: RankedResult[] | null };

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
  seats: { id: string; name: string; token: string; bot: BotLevel | null; ready: boolean; recentActionIds: string[]; botRounds?: number[]; rankId?: string | null; standIn?: boolean }[];
  /** Missing in rooms saved before there was a chat. */
  chat?: ChatEntry[];
  ranked?: Ranked | null;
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

/** A game saved before ties were settled with the coin (D-161), when there were dice for it: whoever was still tied tosses now. */
function tossed(g: GameState): GameState {
  const duel = g.duel as (GameState['duel'] & { rolls?: unknown }) | null | undefined;
  if (!duel || duel.tosses) return { ...g, duel: duel ?? null };
  return g.phase === 'duel' ? withDuel(g, duel.players) : { ...g, duel: { players: duel.players, callers: [], others: [], tosses: [], winner: duel.winner } };
}

/**
 * A game with stacked decks from the day before D-192, when every deck brought its own Sorcerers and Jesters: it is played to its
 * end with as many as it began with. With only four of them the cards would run out in its last round.
 */
function wholeDeck(g: GameState): GameState {
  const { deck } = g.config;
  const was = { ...deck, wizards: deck.wizards * (deck.decks ?? 1), jesters: deck.jesters * (deck.decks ?? 1) };
  return deckSize(deck) !== g.config.deckSize && deckSize(was) === g.config.deckSize ? { ...g, config: { ...g.config, deck: was } } : g;
}

/**
 * What is wrong with a saved room, or null (FIX-13). Tries once what the server is going to do with it: show everybody
 * the game, deal the next round, let a bot move. Damage that shows only then would stop the server, in a timer.
 */
function damageOf(snap: RoomSnapshot): string | null {
  try {
    const texts = [snap.code, snap.hostId, ...snap.seats.flatMap((s) => [s.id, s.name, s.token])];
    if (!texts.every((x) => typeof x === 'string')) return 'its code or something of a seat is missing';
    const g = snap.game && !isExtreme(snap.game) ? wholeDeck(snap.game) : snap.game;
    if (!g) return null;
    for (const s of snap.seats) viewOf(g, s.id);
    const dealt = g.phase === 'roundOver' && applyAny(g, { type: 'startNextRound' });
    if (dealt && dealt.ok) for (const s of snap.seats) viewOf(dealt.state, s.id);
    const id = actorOf(g);
    if (id && isExtreme(g)) chooseExtremeBotMove(getExtremeView(g, id));
    else if (id && !isExtreme(g)) chooseBotMove(getPlayerView(g, id), STAND_IN_LEVEL, { seen: cardsPlayedThisRound(g) });
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** What is left of these moments: none older than `ms`, and none in the future, if the computer's clock was set back. */
const recent = (times: readonly number[], now: number, ms: number): number[] => times.filter((x) => x <= now && now - x < ms);

/** The saved messages that are whole. */
function chatOf(raw: unknown): ChatEntry[] {
  if (!Array.isArray(raw)) return [];
  return (raw as ChatEntry[]).filter((e) => e && Number.isInteger(e.id) && typeof e.playerId === 'string' && typeof e.name === 'string'
    && (typeof e.text === 'string' || EMOTES.includes(e.emote as Emote))).slice(-CHAT_HISTORY);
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
  /** When each connection sent its latest chat messages. */
  private chatTimes = new WeakMap<Client, number[]>();
  /** When each connection opened its latest rooms. */
  private creates = new WeakMap<Client, number[]>();
  private now: () => number;
  private log: (msg: string) => void;
  private schedule: Scheduler;
  private roundBreakMs: number;
  private maxRooms: number;
  private idleAfterMs: number;
  private rankedBotsAfterMs: number;
  private onChange: () => void;
  private onGameOver: (record: GameRecord) => void;
  readonly ratings: RatingBook;
  /** Looking for a ranked match, by player in the rating book. */
  private queue = new Map<string, Waiting & { client: Client; name: string }>();
  /** Whose line was lost while they were looking: since when they had been, and when it was lost. */
  private lostPlaces = new Map<string, { since: number; at: number }>();
  private cancelMatching: (() => void) | null = null;

  constructor(
    opts: {
      now?: () => number;
      log?: (msg: string) => void;
      schedule?: Scheduler;
      roundBreakMs?: number;
      maxRooms?: number;
      idleAfterMs?: number;
      rankedBotsAfterMs?: number;
      /** Called after any change worth saving (see `snapshot`). */
      onChange?: () => void;
      /** Metrics (X03): called once when a game ends, with its anonymous record. */
      onGameOver?: (record: GameRecord) => void;
      ratings?: RatingBook;
    } = {},
  ) {
    this.now = opts.now ?? Date.now;
    this.log = opts.log ?? (() => {});
    this.schedule = opts.schedule ?? realScheduler;
    this.roundBreakMs = opts.roundBreakMs ?? ROUND_BREAK_MS;
    this.maxRooms = opts.maxRooms ?? MAX_ROOMS;
    this.idleAfterMs = opts.idleAfterMs ?? IDLE_AFTER_MS;
    this.rankedBotsAfterMs = opts.rankedBotsAfterMs ?? RANKED_BOTS_AFTER_MS;
    this.onChange = opts.onChange ?? (() => {});
    this.onGameOver = opts.onGameOver ?? (() => {});
    this.ratings = opts.ratings ?? new RatingBook();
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
      seats: r.seats.map((s) => ({ id: s.id, name: s.name, token: s.token, bot: s.bot, ready: s.ready, recentActionIds: s.recentActionIds, botRounds: s.botRounds, rankId: s.rankId, standIn: s.standIn })),
      chat: r.chat,
      ranked: r.ranked,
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
        game: snap.game ? (isExtreme(snap.game) ? snap.game : wholeDeck(tossed(snap.game))) : null,
        gameId: snap.gameId ?? null,
        seats: snap.seats.map((s) => ({
          ...s,
          botRounds: s.botRounds ?? [],
          clients: new Set<Client>(),
          disconnectedAt: s.bot ? null : t,
          // Or whoever had left a ranked match would no longer be last, if the server stops just before the end is rated.
          standIn: s.standIn === true,
          chatTimes: [],
          rankId: s.rankId ?? null,
          misses: 0,
        })),
        emptySince: t - (snap.emptyMs ?? 0),
        nextRoundAt: null,
        cancelNextRound: null,
        cancelBot: null,
        turnKey: '',
        turnSince: t,
        pace: snap.status === 'inGame' ? { startedAt: t, events: [], disconnects: 0, restored: true, recorded: false } : null,
        chat: chatOf(snap.chat),
        joins: [],
        ranked: snap.ranked ?? null,
        restored: true,
      };
      this.rooms.set(room.code, room);
      for (const seat of room.seats) if (!seat.bot) this.byToken.set(seat.token, { code: room.code, playerId: seat.id });
      if (snap.roundBreak && room.game?.phase === 'roundOver') this.startRoundBreak(room);
      this.settle(room);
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
      case 'remove':
        return this.removePerson(client, msg.playerId);
      case 'botFor':
        return this.botFor(client, msg.playerId);
      case 'chat':
        return this.chat(client, { text: cleanChat(msg.text) });
      case 'emote':
        return this.chat(client, { emote: msg.emote });
      case 'ranking':
        return this.ranking(client, msg.key);
      case 'queue':
        return this.enqueue(client, msg.key, msg.name);
      case 'unqueue':
        return this.dequeue(client);
      case 'back':
        return this.back(client);
      case 'report':
        return this.report(client, msg.message);
      case 'pong':
        return; // keep-alive (B1): the message itself is the point, nothing to do
    }
  }

  /** Chat (C01): a message or an emote, to everyone in the room including the sender's other tabs. */
  private chat(client: Client, what: { text: string } | { emote: Emote }): void {
    const ctx = this.context(client);
    if (!ctx) return sendError(client, 'NOT_IN_ROOM', 'join a room first');
    if ('text' in what && !what.text) return;
    const { room, seat } = ctx;
    const t = this.now();
    // Counted for the seat (several tabs) and for the connection (leaving and coming back gives you a new seat).
    seat.chatTimes = recent(seat.chatTimes, t, CHAT_WINDOW_MS);
    const line = recent(this.chatTimes.get(client) ?? [], t, CHAT_WINDOW_MS);
    if (Math.max(seat.chatTimes.length, line.length) >= CHAT_BURST) return sendError(client, 'CHAT_TOO_FAST', 'slow down a little: that message was not sent');
    seat.chatTimes.push(t);
    this.chatTimes.set(client, [...line, t]);
    const entry: ChatEntry = { id: (room.chat.at(-1)?.id ?? 0) + 1, playerId: seat.id, name: seat.name, ...what };
    room.chat.push(entry);
    if (room.chat.length > CHAT_HISTORY) room.chat.shift();
    for (const s of room.seats) for (const c of s.clients) c.send({ t: 'chat', entry });
    this.onChange();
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
    for (const w of this.queue.values()) if (w.client === client) this.lostPlaces.set(w.id, { since: w.since, at: this.now() });
    this.dequeue(client);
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
    for (const [id, p] of this.lostPlaces) if (t - p.at > PLACE_KEPT_MS) this.lostPlaces.delete(id);
    for (const room of [...this.rooms.values()]) {
      if (room.status === 'lobby') {
        const stale = room.seats.filter((s) => s.disconnectedAt !== null && t - s.disconnectedAt > LOBBY_GRACE_MS);
        for (const seat of stale) this.removeSeat(room, seat, true);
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
    const made = recent(this.creates.get(client) ?? [], this.now(), CREATE_WINDOW_MS);
    if (made.length >= MAX_CREATES) return sendError(client, 'TOO_MANY_ROOMS', 'you have opened many rooms just now: try again in a few minutes');
    if (!this.makeSpace()) return sendError(client, 'SERVER_FULL', 'too many rooms, try later');
    this.creates.set(client, [...made, this.now()]);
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
      chat: [],
      joins: [],
      ranked: null,
      restored: false,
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
    if (room.ranked) return sendError(client, 'RANKED_ROOM', 'that is a ranked match: only its players can come back, with Play ranked');

    if (room.status === 'inGame') {
      // Reclaim a disconnected seat by name (e.g. after switching device).
      const seat = room.seats.find((s) => !s.bot && s.clients.size === 0 && s.name.toLowerCase() === name.toLowerCase());
      if (!seat) return sendError(client, 'GAME_IN_PROGRESS', 'a game is in progress in this room');
      this.detach(client);
      this.byToken.delete(seat.token);
      seat.token = newToken();
      this.log(`[${room.code}] ${name} reclaimed their seat`);
      return this.attach(client, room, seat);
    }

    if (room.seats.length >= MAX_PLAYERS) return sendError(client, 'ROOM_FULL', `rooms hold up to ${MAX_PLAYERS} players`);
    // Nobody comes and goes this often by hand: a script would get round the chat's speed limit with ever new seats.
    room.joins = recent(room.joins, this.now(), JOIN_WINDOW_MS);
    if (room.joins.length >= MAX_JOINS) return sendError(client, 'ROOM_BUSY', 'too many people are coming and going there: try again in a minute');
    room.joins.push(this.now());
    this.detach(client); // only now: a room that takes nobody in doesn't cost the seat they have
    // Same name as someone already here? They still join; the clash is shown and must be resolved.
    const seat = this.newSeat(name);
    if (!room.seats.some((s) => !s.bot)) room.hostId = seat.id;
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
    delete ctx.seat.missed; // their line works, so they saw the end of the last game
    this.broadcastRoom(ctx.room);
  }

  private addBot(client: Client, level: BotLevel): void {
    const ctx = this.requireHost(client);
    if (!ctx) return;
    const { room } = ctx;
    if (room.status !== 'lobby') return sendError(client, 'GAME_IN_PROGRESS', 'bots can only be added in the lobby');
    if (room.seats.length >= MAX_PLAYERS) return sendError(client, 'ROOM_FULL', `rooms hold up to ${MAX_PLAYERS} players`);
    const name = botName(room.seats.map((s) => s.name));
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

  /** The lobby's host takes somebody out, for example a person who has gone away without getting ready (D-156). */
  private removePerson(client: Client, playerId: string): void {
    const ctx = this.requireHost(client);
    if (!ctx) return;
    const { room } = ctx;
    if (room.status !== 'lobby') return sendError(client, 'GAME_IN_PROGRESS', 'players can only be removed in the lobby');
    const seat = room.seats.find((s) => s.id === playerId && !s.bot && s !== ctx.seat);
    if (!seat) return; // they have just left by themselves
    const theirs = [...seat.clients];
    this.removeSeat(room, seat);
    for (const c of theirs) sendError(c, 'REMOVED', 'the host took you out of the room (the invitation still works)');
  }

  /** Everybody waits for somebody who is there but doesn't move: a bot plays for them until they are back (D-156). */
  private botFor(client: Client, playerId: string): void {
    const ctx = this.context(client);
    if (!ctx) return sendError(client, 'NOT_IN_ROOM', 'join a room first');
    const { room, seat } = ctx;
    const g = room.game;
    if (!g || room.ranked) return sendError(client, 'WRONG_PHASE', 'that is not possible now');
    if (room.hostId !== seat.id && room.hostId !== playerId) return sendError(client, 'NOT_HOST', 'only the host can do that');
    const late = room.seats.find((s) => s.id === playerId);
    // They have moved in the meantime, or are away, and then a bot takes over by itself.
    if (!late || late === seat || late.bot || actorOf(g) !== late.id || isAway(late)) return;
    this.watchTurn(room);
    if (this.now() - room.turnSince < this.idleAfterMs) return sendError(client, 'NOT_YET', `${late.name} still has a moment to think`);
    late.standIn = true;
    if (room.hostId === late.id) room.hostId = seat.id;
    this.log(`[${room.code}] ${late.name} doesn't move; a bot is playing for them`);
    this.broadcastRoom(room);
    this.scheduleBot(room);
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
    if (room.ranked) return;
    if (n < MIN_PLAYERS) return sendError(client, 'NOT_ENOUGH_PLAYERS', `need at least ${MIN_PLAYERS} players`);
    const taken = nameClashes(room.seats);
    if (taken.size > 0) return sendError(client, 'NAME_TAKEN', 'two players have the same name; one of them must change it');
    const waiting = room.seats.filter((s) => !s.bot && !s.ready);
    if (waiting.length > 0) return sendError(client, 'NOT_READY', `waiting for ${waiting.map((s) => s.name).join(', ')} to be ready`);
    try {
      this.deal(room);
    } catch (e) {
      return sendError(client, 'BAD_MESSAGE', (e as Error).message);
    }
    this.log(`[${room.code}] game started with ${n} players`);
    this.broadcastRoom(room);
    this.broadcastGame(room);
  }

  /** Creates the room's game and puts the room into it. Throws if the settings don't fit the number of players. */
  private deal(room: Room): void {
    const n = room.seats.length;
    const players = room.seats.map((s): Player => ({ id: s.id, name: s.name, ...(s.bot ? { bot: true } : {}) }));
    const seed = randomInt(2 ** 32);
    // Rooms saved by an older server may miss newer settings.
    const o = { ...DEFAULT_SETTINGS, ...room.settings };
    if (o.game === 'extreme') {
      room.game = createExtremeGame({ players, config: createExtremeConfig(n, o.magicianStart5 ? MAGICIAN_START_LOW : MAGICIAN_START), seed });
    } else {
      const config = createConfig({
        playerCount: n,
        ...(n === 12 ? { preset: o.preset } : {}),
        forbidBidSumEqualsHandSize: o.forbidBidSumEqualsHandSize,
        mayTrumpInsteadOfFollowing: o.mayTrumpInsteadOfFollowing,
        colourAfterWizardLead: o.colourAfterWizardLead,
        trumpRule: o.trumpRule,
        ...deckOptions({ extraColours: o.extraColours, cardsPerColour: o.cardsPerColour, decks: o.decks, rounds: chosenRounds(o, n) }),
        modifiers: {
          halfBlind: o.halfBlind,
          teams: o.teams,
          sideBets: o.sideBets,
          doubleEdge: o.doubleEdge,
          doubleEdgeOnce: o.doubleEdgeOnce,
          chaos: o.chaos,
          wild: o.wild,
          stacked: o.stacked,
        },
        firstDealer: randomInt(n),
      });
      room.game = createGame({ players, config, seed });
    }
    room.status = 'inGame';
    room.gameId = randomBytes(9).toString('base64url');
    room.turnKey = ''; // the last game may have been ended in the very same turn
    for (const s of room.seats) s.botRounds = [];
    room.pace = { startedAt: this.now(), events: [], disconnects: 0, restored: false, recorded: false };
  }

  private backToLobby(client: Client): void {
    const ctx = this.requireHost(client);
    if (!ctx || ctx.room.status === 'lobby') return; // sent twice: whoever is ready again already stays so
    this.clearRoundBreak(ctx.room);
    for (const s of ctx.room.seats) {
      // For everybody, also those who seem to be here: a line that died is noticed late. Gone as soon as they are ready again.
      if (ctx.room.game && ctx.room.gameId && !s.bot) {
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
    this.isBack(room, seat);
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
    if (this.settle(room)) this.broadcastRoom(room);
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
    this.watchTurn(room);
    const away = isAway(seat);
    if (!seat.bot && !away && !room.ranked) return;
    // Nobody is watching (everyone disconnected): pause until someone comes back. Not in a ranked match with bots.
    if (!room.seats.some((s) => s.clients.size > 0) && (room.restored || !room.ranked?.bots)) return;
    // From the start of the turn, not from now: somebody whose line comes and goes would hold the bots up (D-142).
    const began = Math.max(room.turnSince, room.seenSince ?? 0);
    let delay = Math.max(0, began + (isExtreme(g) ? extremeDelay(g) : botDelay(g)) - this.now());
    // Ranked: someone who is there, but has only so long to move.
    if (!seat.bot && !away) delay = Math.max(0, room.turnSince + RANKED_TURN_MS - this.now());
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
    const away = isAway(seat);
    const late = !seat.bot && !away;
    if (late && !room.ranked) return;
    const mix = room.ranked?.bots?.[seat.id];
    const move = isExtreme(g)
      ? chooseExtremeBotMove(getExtremeView(g, playerId))
      : chooseBotMove(getPlayerView(g, playerId), mix ? levelNow(mix) : (seat.bot ?? STAND_IN_LEVEL), { seen: cardsPlayedThisRound(g) });
    const result = move && applyAny(g, { ...move, playerId } as Action | ExtremeAction);
    if (!result || !result.ok) {
      this.log(`[${room.code}] bot move failed for ${seat.name}: ${result ? result.error.code : 'no move'}`);
      return;
    }
    // A bot plays for them, or moved for them because their time was up. The coin after the last round is luck, not play.
    if (!seat.bot && g.phase !== 'duel' && !seat.botRounds.includes(g.round)) seat.botRounds.push(g.round);
    if (late) {
      seat.misses += 1;
      this.log(`[${room.code}] ${seat.name} ran out of time`);
    }
    if ((away && !seat.standIn) || seat.misses >= RANKED_MISSES) {
      seat.standIn = true;
      seat.misses = 0;
      this.log(`[${room.code}] a bot is playing for ${seat.name}`);
      this.broadcastRoom(room);
    }
    this.moved(room, seat, seat.bot ? 'bot' : 'standIn', result.state);
  }

  /** Notes when a new turn begins. */
  private watchTurn(room: Room): void {
    const g = room.game;
    if (!g) return;
    const id = actorOf(g);
    const key = isExtreme(g) ? extremeKey(g, id) : turnKey(g, id);
    if (key === room.turnKey) return;
    room.turnKey = key;
    room.turnSince = this.now();
  }

  /** What a page needs to count down: to the next round, and in a ranked match to the end of the turn. */
  private clocks(room: Room): { nextRoundInMs?: number; turnEndsInMs?: number } {
    const g = room.game;
    const actor = g && !isExtreme(g) && awaitsMove(g) && room.seats.find((s) => s.id === actorOf(g));
    return {
      ...(room.nextRoundAt !== null ? { nextRoundInMs: Math.max(0, room.nextRoundAt - this.now()) } : {}),
      ...(room.ranked && actor && !actor.bot && !isAway(actor) ? { turnEndsInMs: Math.max(0, room.turnSince + RANKED_TURN_MS - this.now()) } : {}),
    };
  }

  // ---- ranked play (R01) ------------------------------------------------------

  private ranking(client: Client, key: string): void {
    const id = rankId(key);
    const { rows, players } = this.ratings.top(LADDER_SIZE, id);
    client.send({ t: 'ranking', me: this.ratings.profile(id), ladder: rows, players, inMatch: this.runningMatch(id) !== null });
  }

  /** The seat of a player in a ranked match that isn't over. */
  private runningMatch(id: string): { room: Room; seat: Seat } | null {
    for (const room of this.rooms.values()) {
      if (!room.ranked || room.game?.phase === 'gameOver') continue;
      const seat = room.seats.find((s) => s.rankId === id);
      if (seat) return { room, seat };
    }
    return null;
  }

  private enqueue(client: Client, key: string, rawName: string): void {
    const name = cleanName(rawName);
    if (!name) return sendError(client, 'BAD_MESSAGE', 'please enter a name');
    if (this.byClient.has(client)) this.leave(client);
    const id = rankId(key);
    const running = this.runningMatch(id);
    if (running) return this.attach(client, running.room, running.seat);
    // The same browser in a second window: the newer one waits.
    const before = this.queue.get(id);
    if (before && before.client !== client) before.client.send({ t: 'queue', others: null });
    for (const [other, w] of this.queue) if (w.client === client) this.queue.delete(other);
    const lost = this.lostPlaces.get(id);
    this.lostPlaces.delete(id);
    const kept = lost && this.now() - lost.at <= PLACE_KEPT_MS ? lost : null;
    this.queue.set(id, { id, client, name, rating: this.ratings.ratingOf(id), since: before?.since ?? kept?.since ?? this.now() });
    this.queueChanged();
  }

  private dequeue(client: Client): void {
    for (const [id, w] of this.queue) {
      if (w.client !== client) continue;
      this.queue.delete(id);
      client.send({ t: 'queue', others: null });
      this.queueChanged();
    }
  }

  /** Who gets a table now: people among themselves if possible, otherwise with bots. */
  private nextTable(): string[] | null {
    if (this.rooms.size >= this.maxRooms && !this.oldestEmpty()) return null;
    const queue = [...this.queue.values()];
    return pickTable(queue, this.now()) ?? pickWithBots(queue, this.now(), this.rankedBotsAfterMs);
  }

  /** Makes every table that is possible now, tells the others how things stand, and looks again in a second. */
  private queueChanged(): void {
    this.cancelMatching?.();
    this.cancelMatching = null;
    for (let ids; (ids = this.nextTable()); ) this.openRanked(ids);
    const queue = [...this.queue.values()];
    if (queue.length === 0) return;
    // They would all sit at the same table.
    const inMs = Math.max(0, Math.min(...queue.map((w) => w.since)) + this.rankedBotsAfterMs - this.now());
    const bots = queue.length < RANKED_SEATS ? { bots: { inMs, rating: botAmong(queue).rating } } : {};
    for (const w of queue) w.client.send({ t: 'queue', others: queue.length - 1, ...bots });
    this.scheduleMatching();
  }

  private scheduleMatching(): void {
    this.cancelMatching = this.schedule(() => {
      this.cancelMatching = null;
      if (this.nextTable()) this.queueChanged();
      else if (this.queue.size > 0) this.scheduleMatching();
    }, 1000);
  }

  private openRanked(ids: readonly string[]): void {
    this.makeSpace();
    const people = ids.map((id) => this.queue.get(id)!);
    for (const id of ids) this.queue.delete(id);
    const seats: Seat[] = [];
    const taken = () => seats.map((s) => s.name);
    for (const p of people) seats.push({ ...this.newSeat(uniqueName(p.name, taken())), rankId: p.id, ready: true });
    const names = Object.fromEntries(seats.map((s, i) => [s.id, people[i]!.name]));
    const ratings = Object.fromEntries(seats.map((s, i) => [s.id, people[i]!.rating]));
    // Three people play among themselves; with fewer, bots make it four.
    const bots: Record<string, BotMix> = {};
    if (seats.length < MIN_PLAYERS) {
      const { rating, ...mix } = botAmong(people);
      while (seats.length < RANKED_SEATS) {
        const seat: Seat = { ...this.newSeat(botName(taken())), bot: mix.weaker, ready: true };
        seats.push(seat);
        bots[seat.id] = mix;
        ratings[seat.id] = rating;
      }
    }
    const filled = seats.length - people.length;
    // Seats in a random order: who sits before whom matters.
    for (let i = seats.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [seats[i], seats[j]] = [seats[j]!, seats[i]!];
    }
    const room: Room = {
      code: this.newCode(),
      seats,
      hostId: '',
      status: 'lobby',
      settings: { ...DEFAULT_SETTINGS, rounds: RANKED_ROUNDS },
      game: null,
      gameId: null,
      emptySince: null,
      nextRoundAt: null,
      cancelNextRound: null,
      cancelBot: null,
      turnKey: '',
      turnSince: 0,
      pace: null,
      chat: [],
      joins: [],
      ranked: { match: randomBytes(9).toString('base64url'), names, ratings, ...(filled ? { bots } : {}), results: null },
      restored: false,
    };
    this.deal(room);
    this.rooms.set(room.code, room);
    this.log(`[${room.code}] ranked match with ${people.length} players${filled ? ` and ${filled} bots` : ''}`);
    for (const p of people) this.attach(p.client, room, seats.find((s) => s.rankId === p.id)!);
  }

  /** The match is over: places and new ratings, once. */
  private settle(room: Room): boolean {
    const g = room.game;
    if (!room.ranked || room.ranked.results || !g || isExtreme(g) || g.phase !== 'gameOver') return false;
    // The coin is luck, not play: whoever played all their cards and is gone while it is tossed was there to the end.
    const absent = (s: Seat) => s.standIn && s.botRounds.includes(g.round);
    const place = places(room.seats.map((s) => ({ id: s.id, score: g.scores[s.id] ?? 0, absent: absent(s) })), gameWinner(g));
    const { match, names, ratings } = room.ranked;
    const changes = this.ratings.record(match, this.now(), room.seats.map((s) => (s.bot ? { bot: ratings[s.id]!, place: place.get(s.id)! } : { id: s.rankId!, name: names[s.id]!, place: place.get(s.id)! })));
    room.ranked.results = room.seats
      .map((s, i) => ({ playerId: s.id, place: place.get(s.id)!, absent: absent(s), ...changes[i]! }))
      .sort((a, b) => a.place - b.place);
    this.log(`[${room.code}] ranked match rated`);
    return true;
  }

  private back(client: Client): void {
    const ctx = this.context(client);
    if (!ctx || !this.isBack(ctx.room, ctx.seat)) return;
    this.broadcastGame(ctx.room); // with the time that is left
  }

  /** Someone who had run out of time shows that they are there. */
  private isBack(room: Room, seat: Seat): boolean {
    seat.misses = 0;
    if (!seat.standIn) return false;
    seat.standIn = false;
    this.giveTime(room, seat);
    this.log(`[${room.code}] ${seat.name} is back; their bot steps aside`);
    this.broadcastRoom(room);
    this.scheduleBot(room); // the bot's pending move is off
    return true;
  }

  /** Whoever comes back in the middle of their turn has a moment to look at it: once, or a page that is loaded again and again would stop the clock. */
  private giveTime(room: Room, seat: Seat): void {
    if (!room.ranked || !room.game || actorOf(room.game) !== seat.id) return;
    if (room.extendedTurn === room.turnKey) return; // once in a turn, or a line that comes and goes would hold the table up
    const since = this.now() - RANKED_TURN_MS + RANKED_WARN_MS;
    if (since <= room.turnSince) return;
    room.extendedTurn = room.turnKey;
    room.turnSince = since;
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
    const wasHere = seat.clients.size > 0;
    seat.clients.add(client);
    seat.disconnectedAt = null;
    const wasStoodIn = seat.standIn;
    this.watchTurn(room);
    if (!wasHere) this.giveTime(room, seat);
    seat.standIn = false;
    seat.misses = 0;
    if (wasStoodIn) this.log(`[${room.code}] ${seat.name} is back; their bot steps aside`);
    if (room.emptySince !== null) room.seenSince = this.now();
    room.emptySince = null;
    room.restored = false;
    this.dequeue(client);
    this.byClient.set(client, { code: room.code, playerId: seat.id });
    client.send({ t: 'joined', code: room.code, playerId: seat.id, token: seat.token });
    client.send({ t: 'chatLog', entries: room.chat });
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

  /** `keep`: the room stays when nobody is left in it. */
  private removeSeat(room: Room, seat: Seat, keep = false): void {
    room.seats = room.seats.filter((s) => s !== seat);
    this.byToken.delete(seat.token);
    for (const c of seat.clients) {
      this.byClient.delete(c);
      c.send({ t: 'left' });
    }
    this.log(`[${room.code}] ${seat.name} left`);
    const people = room.seats.some((s) => !s.bot);
    if (!people && !keep) return this.deleteRoom(room);
    if (people && room.hostId === seat.id) {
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

  /** The room that a full server can do without: a lobby with nobody in it, or a game that nobody has come back to. */
  private oldestEmpty(): Room | null {
    const t = this.now();
    const empty = [...this.rooms.values()].filter((r) => r.emptySince !== null
      && (r.status === 'lobby' || (t - r.emptySince >= EMPTY_GAME_KEPT_MS && !(r.ranked && r.game?.phase !== 'gameOver'))));
    const order = (r: Room) => (r.status === 'lobby' ? 0 : 1);
    return empty.sort((a, b) => order(a) - order(b) || a.emptySince! - b.emptySince!)[0] ?? null;
  }

  /** Room for one more, if there can be. */
  private makeSpace(): boolean {
    if (this.rooms.size < this.maxRooms) return true;
    const oldest = this.oldestEmpty();
    if (oldest) this.deleteRoom(oldest);
    return oldest !== null;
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
      ...(room.ranked ? { ranked: { ratings: room.ranked.ratings, results: room.ranked.results } } : {}),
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
    this.watchTurn(room);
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
      ...this.clocks(room),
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
      chatTimes: [],
      rankId: null,
      misses: 0,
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

/** The bot for a table with these people: as strong as they are on average. */
const botAmong = (people: readonly Waiting[]) => botFor(people.reduce((sum, p) => sum + p.rating, 0) / people.length);

function botName(taken: string[]): string {
  const free = BOT_NAMES.filter((n) => !taken.includes(n));
  return uniqueName(free[randomInt(free.length || 1)] ?? 'Bot', taken);
}

/** Nobody at the seat, or somebody who has stopped moving (ranked). */
const isAway = (s: Seat): boolean => !s.bot && (s.clients.size === 0 || s.standIn);

function newToken(): string {
  return randomBytes(18).toString('base64url');
}

function sendError(client: Client, code: ErrorReason, message: string, actionId?: string): void {
  client.send(actionId ? { t: 'error', code, message, actionId } : { t: 'error', code, message });
}

export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // Nothing invisible: "Sam" and "Sam" with a hidden sign could sit side by side, and one pass for the other.
  const name = raw.normalize('NFC').replace(/[^\S ]/gu, ' ').replace(HIDDEN, '').replace(/[\s\u2800]+/gu, ' ').trim();
  return clip(name, MAX_NAME_LENGTH);
}

/**
 * A chat message on one line. Besides control characters it loses the invisible marks that turn the
 * reading direction around, which could make a message garble the text next to it.
 */
export function cleanChat(raw: string): string {
  const text = raw
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ')
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return isVisible(text) ? clip(text, MAX_CHAT_LENGTH) : '';
}
/** Signs nobody sees, on their own. (In a message some of them hold an emoji together, so there they stay.) */
const HIDDEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}]/gu;
const letters = new Intl.Segmenter('en', { granularity: 'grapheme' });
/** The first `n` characters of what people see: a flag or a family at the limit isn't cut in half, and fits or stays out. */
function clip(text: string, n: number): string {
  if ([...text].length <= n) return text;
  let out = '';
  let used = 0;
  for (const { segment } of letters.segment(text)) {
    used += [...segment].length;
    if (used > n) break;
    out += segment;
  }
  return out.trim();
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
    const candidate = `${clip(name, MAX_NAME_LENGTH - 3)} ${i}`;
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
    case 'unqueue':
    case 'back':
      return { t: o.t };
    case 'ranking':
      return isRankKey(o.key) ? { t: 'ranking', key: o.key } : null;
    case 'queue':
      return isRankKey(o.key) && isStr(o.name) ? { t: 'queue', key: o.key, name: o.name } : null;
    case 'addBot':
      return BOT_LEVELS.includes(o.level as BotLevel) ? { t: 'addBot', level: o.level as BotLevel } : null;
    case 'removeBot':
    case 'remove':
    case 'botFor':
      return isStr(o.playerId, 40) ? { t: o.t, playerId: o.playerId } : null;
    case 'chat':
      return isStr(o.text, 4 * MAX_CHAT_LENGTH) ? { t: 'chat', text: o.text } : null;
    case 'emote':
      return EMOTES.includes(o.emote as Emote) ? { t: 'emote', emote: o.emote as Emote } : null;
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
      const flag = (k: 'doubleEdge' | 'doubleEdgeOnce' | 'chaos' | 'wild' | 'stacked' | 'short' | 'magicianStart5') => (typeof s[k] === 'boolean' ? (s[k] as boolean) : DEFAULT_SETTINGS[k]);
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
          stacked: flag('stacked'),
          decks: s.decks === 3 ? 3 : DEFAULT_SETTINGS.decks,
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
      else if (a.type === 'callCoin' && (a.side === 'crown' || a.side === 'cap')) action = { type: 'callCoin', side: a.side };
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
