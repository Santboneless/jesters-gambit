// A storm online: tables full of people whose lines break, who reload, sit there with two windows, fall asleep, are taken out, chat
// as fast as they can and send nonsense, while the server is stopped again and again. Every page keeps its own picture and checks
// after every message whether it fits what the others at the table have been told and what the rules promise (docs/SWARM.md, TEST-27).
// What the server thinks is not asked here (that is oracle.ts): this is only what players can notice.
import { chooseBotMove, chooseExtremeBotMove, createRng } from '@wizard/game-engine';
import type { BotLevel, ExtremeView, PlayerView } from '@wizard/game-engine';
import { BOT_DELAY, CHAT_BURST, CHAT_HISTORY, DEFAULT_SETTINGS, EMOTES, IDLE_AFTER_MS, ROUND_BREAK_MS, STAND_IN_AFTER_MS } from '@wizard/shared-types';
import type { AnyView, ChatEntry, ClientAction, ClientMessage, GameSettings, RoomView, ServerMessage } from '@wizard/shared-types';
import type { Line, World } from './world.ts';

export type Fault = { kind: string; at: number; table: string; detail: string };
type Rng = () => number;

/** What a table knows together: what anybody there has been told. */
type Told = { n: number; /** Which game of the evening. */ game: number; pub: string; at: number; view: AnyView; hands: Map<string, string[]> };

const PLAIN_KEYS = ['kind', 'config', 'wild', 'you', 'phase', 'round', 'handSize', 'tricks', 'players', 'currentPlayer', 'trump', 'currentTrick', 'lastTrick', 'hand', 'hiddenCount', 'othersHidden', 'mySideBet', 'originalBids', 'adjust', 'legalCardIds', 'history', 'duel', 'winner', 'teamScores', 'winnerTeam'];
const FATE_KEYS = ['kind', 'config', 'you', 'phase', 'round', 'players', 'currentPlayer', 'pool', 'magician', 'blackLeft', 'currentTrick', 'lastTrick', 'hand', 'legalCardIds', 'returnOptions', 'history', 'winners'];
const PRIVATE = new Set(['you', 'hand', 'hiddenCount', 'othersHidden', 'mySideBet', 'legalCardIds', 'returnOptions']);
const publicOf = (v: AnyView): string => JSON.stringify(v, (k, x: unknown) => (PRIVATE.has(k) ? undefined : x));
const cardsIn = (x: unknown): string[] => [...JSON.stringify(x).matchAll(/"id":"([A-Z]\d+[bc]?)"/g)].map((m) => m[1]!);

/** How long a bot takes for this move (rooms.ts and botDelay, said again from what a page sees). */
function botTime(v: AnyView): number {
  if (v.kind === 'extreme') {
    if (v.phase !== 'playing') return BOT_DELAY.bid;
    return BOT_DELAY.play + (v.currentTrick.length === 0 && v.lastTrick ? BOT_DELAY.afterTrick : 0);
  }
  if (v.phase === 'duel') return BOT_DELAY.callCoin + (v.duel?.tosses.length ? BOT_DELAY.afterToss : BOT_DELAY.coinStart);
  if (v.phase === 'adjustBids') return BOT_DELAY.bid;
  if (v.phase === 'playing') return BOT_DELAY.play + (v.currentTrick.length === 0 && v.lastTrick ? BOT_DELAY.afterTrick : 0);
  return (v.phase === 'bidding' ? BOT_DELAY.bid : BOT_DELAY.chooseTrump) + (v.players.every((p) => p.bid === null) ? BOT_DELAY.afterDeal : 0);
}

/** How far a game is, as a number that only grows. */
function whereIs(v: AnyView): number {
  const phase = ['predict', 'chooseTrump', 'bidding', 'adjustBids', 'playing', 'returnSeal', 'roundOver', 'duel', 'gameOver'].indexOf(v.phase);
  const tricks = v.players.reduce((n, p) => n + p.tricksWon, 0);
  const bids = v.kind === 'extreme' ? v.players.filter((p) => p.predicted).length : v.players.filter((p) => p.bid !== null).length + (v.adjust?.index ?? 0) + (v.duel?.tosses.length ?? 0);
  // A seal is given back after a trick and before the next card.
  const card = v.phase === 'returnSeal' ? -0.5 : v.currentTrick.length;
  return v.round * 1e6 + (tricks * 40 + card) * 100 + (v.phase === 'returnSeal' ? 4 : phase) * 10_000 + bids;
}

const NONSENSE: ((r: Rng) => string)[] = [
  () => '', () => '{', () => 'null', () => '[]', () => '42', () => '"start"', () => '{"t":null}', () => '{"t":"nope"}', () => '{"t":"__proto__"}',
  () => '{"t":"action"}', () => '{"t":"action","actionId":"","action":{"type":"play","cardId":"H1"}}',
  () => '{"t":"action","actionId":7,"action":{"type":"play","cardId":"H1"}}',
  () => `{"t":"action","actionId":"${'x'.repeat(65)}","action":{"type":"skipAdjust"}}`,
  (r) => `{"t":"action","actionId":"n${r()}","action":{"type":"play","cardId":{"id":"H1"}}}`,
  (r) => `{"t":"action","actionId":"n${r()}","action":{"type":"startNextRound"}}`,
  (r) => `{"t":"action","actionId":"n${r()}","action":{"type":"bid","bid":"3"}}`,
  (r) => `{"t":"action","actionId":"n${r()}","action":{"type":"predict","seals":[1,2,3]}}`,
  (r) => `{"t":"action","actionId":"n${r()}","action":{"type":"play","cardId":"H1"},"step":${JSON.stringify('9'.repeat(300))}}`,
  () => '{"t":"chat","text":["a"]}', () => `{"t":"chat","text":"${'z'.repeat(801)}"}`, () => '{"t":"emote","emote":"rude"}', () => '{"t":"emote","emote":"constructor"}',
  () => '{"t":"ready","ready":"yes"}', () => '{"t":"settings"}', () => '{"t":"settings","settings":{"preset":"balanced"}}', () => '{"t":"settings","settings":null}',
  () => '{"t":"addBot","level":"god"}', () => `{"t":"remove","playerId":"${'p'.repeat(41)}"}`, () => '{"t":"botFor","playerId":{}}', () => '{"t":"join","code":"ABCDEFGHIJK","name":"x"}',
  () => '{"t":"resume","token":123}', () => `{"t":"resume","token":"${'t'.repeat(101)}"}`, () => '{"t":"queue","key":"short","name":"x"}', () => '{"t":"ranking"}',
  () => JSON.stringify({ t: 'report', message: `\u0000\n${'r'.repeat(5000)}` }),
];
/** Well-formed, but wrong for whoever sends it (made for somebody whose turn it isn't). */
const FOUL = (r: Rng, others: string[], cards: string[]): object => {
  const other = others[Math.floor(r() * others.length)] ?? 'p_00000000';
  const card = cards[Math.floor(r() * cards.length)] ?? 'H1';
  const all: object[] = [
    { type: 'play', cardId: card, playerId: other }, { type: 'play', cardId: 'Q99' }, { type: 'bid', bid: 0, playerId: other }, { type: 'bid', bid: -1 }, { type: 'bid', bid: 1.5 },
    { type: 'bid', bid: 1e9, sideBet: { target: other, tricks: 0 } }, { type: 'bid', bid: 0, sideBet: { target: '__proto__', tricks: 0 } }, { type: 'chooseTrump', suit: 'black' },
    { type: 'skipAdjust' }, { type: 'adjustBid', target: other, delta: 1 }, { type: 'adjustBid', target: '__proto__', delta: 1 }, { type: 'callCoin', side: 'cap', playerId: other }, { type: 'takeMagician' },
    { type: 'predict', seals: { hearts: 99 } }, { type: 'predict', seals: { __proto__: 1, constructor: 1 } }, { type: 'returnSeal', seal: 'white' },
  ];
  return all[Math.floor(r() * all.length)]!;
};

const TRACE = Number(process.env.STORM_TRACE ?? 0);

// ---- a page ---------------------------------------------------------------------------------------

/** One window: a line, and everything it has been told. */
class Page {
  line: Line | null = null;
  open = false;
  /** The page is gone, or something in the world stopped it. */
  dead = false;
  frozen = false;
  /** Since when nothing has disturbed this line. */
  smoothSince = Infinity;
  joined = false;
  /** Which life of the server this line leads to. */
  life = 0;
  room: RoomView | null = null;
  game: Extract<ServerMessage, { t: 'game' }> | null = null;
  chat: ChatEntry[] | null = null;
  /** The moment before this one. */
  before: Told | null = null;
  /** How far the game was when it was told last (whereIs). */
  lastTold: { game: string; at: number } | null = null;
  /** Its seat: two windows of one person may have ended up on two. */
  id: string | null = null;
  code = '';
  heardAt = 0;
  tries = 0;
  /** What it sent and has no answer to: messages, oldest first, and moves. */
  waiting: { key: string; at: number }[] = [];
  moves = new Map<string, { fair: boolean; at: number }>();
  readonly who: Person;
  readonly nr: number;
  constructor(who: Person) { this.nr = who.s.next(); this.who = who; this.dial(); }

  private get s() { return this.who.table.storm; }
  /** What it hears is new, and not something that was held up on the way. */
  get prompt() { return this.smoothSince <= this.s.world.now(); }
  get live() { return !this.dead && !this.frozen && this.open && this.joined; }

  dial() {
    if (this.dead) return;
    const { world } = this.s;
    let mine: Line | null = null;
    const here = () => mine === null || mine === this.line;
    this.heardAt = world.now();
    this.life = this.s.life;
    this.frozen = false;
    mine = this.line = world.dial({
      open: () => {
        if (this.dead || !here()) return;
        this.open = true;
        this.tries = 0;
        this.smoothSince = world.now();
        if (this.who.token) this.send({ t: 'resume', token: this.who.token });
        else this.who.enter(this);
      },
      message: (raw) => { if (!this.dead && here()) this.hear(raw); },
      closed: () => { if (!this.dead && here()) this.lost(); },
    });
  }
  /** The line broke: a page comes back by itself, soon at first (connection.ts). */
  lost(after?: number) {
    this.line = null;
    this.open = this.joined = this.frozen = false;
    this.smoothSince = Infinity;
    this.waiting = [];
    this.moves.clear();
    this.who.seen();
    this.s.world.after(after ?? Math.min(5000, 500 * 2 ** this.tries++), () => { if (!this.line) this.dial(); });
  }
  /** Closed for good, as by a click on its cross. */
  shut(how: 'close' | 'cut' = 'close') {
    this.dead = true;
    this.open = this.joined = false;
    this.line?.[how]();
    this.who.pages = this.who.pages.filter((p) => p !== this);
    this.who.seen();
  }
  send(msg: ClientMessage | object) { this.raw(JSON.stringify(msg)); }
  /** STORM_TRACE=4: everything that table 4 says and hears. */
  private trace(way: string, text: string) {
    if (this.who.table.nr !== TRACE) return;
    const m = text.startsWith('{"t":"game"') ? `game ${/"step":"[^"]*"/.exec(text)?.[0] ?? 'none'}` : text.startsWith('{"t":"room"') ? `room ${(JSON.parse(text) as { room: RoomView }).room.players.map((p) => `${p.name}${p.isHost ? '*' : ''}${p.connected ? '' : ' away'}${p.standIn ? ' bot' : ''}${p.ready ? '+' : ''}`).join(', ')}` : text.slice(0, 160);
    console.log(`${(this.s.world.now() / 1000).toFixed(2)} ${this.who.name}/${this.nr} ${way} ${m}`);
  }
  raw(text: string) { this.trace(this.open ? '>' : 'x>', text); if (this.open) { this.line?.send(text); this.s.count.sent++; } }

  say(what: { text: string } | { emote: string }) {
    this.waiting.push({ key: 'text' in what ? what.text : `e:${what.emote}`, at: this.s.world.now() });
    this.send('text' in what ? { t: 'chat', ...what } : { t: 'emote', ...what });
  }
  act(action: object, fair: boolean, withStep: boolean, id = `${this.who.name}-${this.s.next()}`) {
    this.moves.set(id, { fair, at: this.s.world.now() });
    if (this.moves.size > 60) this.moves.delete(this.moves.keys().next().value!);
    this.send({ t: 'action', actionId: id, action, ...(withStep && this.game?.step ? { step: this.game.step } : {}) });
    return id;
  }

  private hear(raw: string) {
    this.trace(this.life === this.s.life ? '<' : 'x<', raw);
    // Held up on the way while the server was stopped: from another time.
    if (this.life !== this.s.life) return;
    const { who } = this;
    const { table } = who;
    this.s.count.heard++;
    this.s.count.bytes += raw.length;
    this.heardAt = this.s.world.now();
    const msg = JSON.parse(raw) as ServerMessage;
    if (!this.joined && !['joined', 'left', 'error', 'ping'].includes(msg.t)) table.fault('a page without a seat is told things', raw.slice(0, 200));
    switch (msg.t) {
      case 'ping': this.send({ t: 'pong' }); return;
      case 'joined':
        if (who.token === msg.token && who.id !== msg.playerId) table.fault('another seat than before', `${who.name}: ${who.id} → ${msg.playerId}`);
        if (!who.sit(this, msg.code, msg.playerId, msg.token)) { this.life = -1; this.line?.close(); this.lost(500); return; }
        this.joined = true;
        if (this.smoothSince < Infinity) this.smoothSince = Math.max(this.smoothSince, this.s.world.now());
        this.id = msg.playerId;
        this.code = msg.code;
        this.room = this.game = null; // until it is told again
        this.lastTold = this.before = null;
        this.chat = null;
        return;
      case 'left': who.gone(this); return;
      case 'room': { const before = this.room; this.room = msg.room; table.roomTold(this, msg.room, before); return; }
      case 'game': this.told(msg); return;
      case 'missed': this.s.count.missed++; return;
      case 'chatLog': table.logTold(this, msg.entries); this.chat = msg.entries; return;
      case 'chat': {
        const { entry } = msg;
        const last = this.chat?.at(-1)?.id ?? 0;
        if (this.chat && entry.id !== last + 1) table.fault('a message is missing or comes twice', `${who.name} had ${last}, got ${entry.id}`);
        this.chat = [...(this.chat ?? []), entry].slice(-CHAT_HISTORY);
        table.said(this, entry);
        if (entry.playerId === this.id) this.waiting = this.waiting.slice(this.waiting.findIndex((w) => w.key === (entry.text ?? `e:${entry.emote}`)) + 1);
        return;
      }
      case 'error': this.refused(msg); return;
      case 'queue': return;
      default: table.fault('an answer nobody asked for', raw.slice(0, 200));
    }
  }

  private refused(msg: Extract<ServerMessage, { t: 'error' }>) {
    const { table } = this.who;
    this.s.errors.set(msg.code, (this.s.errors.get(msg.code) ?? 0) + 1);
    if (msg.message === 'server error') table.fault('the server made a mistake', JSON.stringify(msg));
    if (msg.code === 'CHAT_TOO_FAST') { this.waiting.shift(); return; }
    const move = msg.actionId ? this.moves.get(msg.actionId) : undefined;
    if (move?.fair && this.joined && msg.message !== 'no game in progress') table.fault('a fair move is refused', `${this.who.name}: ${msg.code} ${msg.message}; ${this.game?.step}`);
    this.who.refused(this, msg.code);
  }

  /** A picture of the game: it has to fit what the others were told, and may not go backwards. */
  private told(msg: Extract<ServerMessage, { t: 'game' }>) {
    const { who } = this;
    const { table } = who;
    const now = this.s.world.now();
    const before = this.game;
    this.game = msg;
    const v = msg.view;
    if (!v) { table.noGame(this); return; }
    if (v.you !== this.id) table.fault("somebody else's picture", `${who.name} is ${this.id}, told as ${v.you}`);
    const keys = v.kind === 'extreme' ? FATE_KEYS : PLAIN_KEYS;
    for (const k of Object.keys(v)) if (!keys.includes(k)) table.fault('a picture says more than it should', k);
    if (!msg.gameId || !msg.step) { table.fault('a picture without a name', JSON.stringify(msg).slice(0, 200)); return; }
    if ((v.phase === 'roundOver') !== (msg.nextRoundInMs !== undefined)) table.fault('the countdown to the next round is missing or wrong', `${v.phase} ${msg.nextRoundInMs}`);
    if (msg.nextRoundInMs !== undefined && (msg.nextRoundInMs < 0 || msg.nextRoundInMs > ROUND_BREAK_MS)) table.fault('the countdown to the next round is missing or wrong', String(msg.nextRoundInMs));
    if (v.history.length !== (v.phase === 'roundOver' || v.phase === 'gameOver' || v.phase === 'duel' ? v.round : v.round - 1)) table.fault('rounds are missing in the history', `${v.phase} round ${v.round}: ${v.history.length}`);
    // The rounds a bot played only grow within a game.
    if (before?.view && before.gameId === msg.gameId && before.botRounds!.some((r) => !msg.botRounds!.includes(r)) && this.lastTold) table.fault('a round a bot played is forgotten', who.name);
    const at = table.gameTold(this, msg, v);
    const place = whereIs(v);
    if (this.lastTold?.game === msg.gameId && place < this.lastTold.at) table.fault('the game goes backwards', `${who.name}: ${msg.step}`);
    this.before = at;
    this.lastTold = { game: msg.gameId, at: place };
    // Nobody is shown a card that is in somebody else's hand (as far as the others here know their own).
    const shown = new Set(cardsIn({ ...v, othersHidden: 0 }));
    const hand = v.hand.map((c) => c.id);
    for (const [id, theirs] of at.hands) if (id !== this.id && theirs.some((c) => shown.has(c))) table.fault("somebody else's cards", `${who.name} sees cards of ${id}`);
    const known = at.hands.get(this.id!);
    if (known && known.join() !== hand.join()) table.fault('two windows show different hands', `${who.name}: ${known.join()} / ${hand.join()}`);
    at.hands.set(this.id!, hand);
    const mine = v.players.find((p) => p.id === this.id);
    if (!mine || mine.handCount !== hand.length + (v.kind === 'extreme' ? 0 : v.hiddenCount)) table.fault('the hand has the wrong size', who.name);
    who.see(this, v, msg.step, now);
  }
}

// ---- a person -------------------------------------------------------------------------------------

export class Person {
  pages: Page[] = [];
  id: string | null = null;
  token: string | null = null;
  /** Why the key to the seat may not fit any more. */
  mayLose = false;
  /** Since when nobody of them has a line (game time), or null. */
  awaySince: number | null = 0;
  /** Doesn't touch anything until then. */
  asleepUntil = 0;
  private thinking = '';
  /** Moves of theirs that are on the way: the steps they were for. */
  readonly moved = new Set<string>();
  bursts = 0;
  /** When they last tried something that wasn't allowed; it may have become their turn on the way. */
  foulAt = -Infinity;
  /** A bot plays for them although they are there. */
  replaced = false;
  readonly table: Table;
  readonly r: Rng;
  name: string;
  constructor(table: Table, name: string, seed: number) { this.table = table; this.name = name; this.r = createRng(seed); }

  get s() { return this.table.storm; }
  get live(): Page | undefined { return this.pages.find((p) => p.live); }
  chance(p: number) { return this.r() < p; }
  pick<T>(xs: readonly T[]): T { return xs[Math.floor(this.r() * xs.length)]!; }

  /** Something about their lines changed. */
  seen() {
    const there = this.pages.some((p) => p.live);
    if (there) this.awaySince = null;
    else this.awaySince ??= this.s.world.now();
    this.table.lookAround();
  }
  sit(page: Page, code: string, id: string, token: string): boolean {
    // Two of them opened a room at the same moment: the second one goes to the first.
    if (this.table.code && this.table.code !== code && this.table.people.some((p) => p !== this && p.live)) { this.token = null; page.send({ t: 'leave' }); return false; }
    if (this.table.code !== code) this.table.newRoom(code);
    // A window of theirs that sits on another seat is closed: one person, one seat.
    if (id !== this.id) { this.id = id; for (const p of [...this.pages]) if (p !== page && p.id && p.id !== id) p.shut(); }
    this.token = token;
    this.mayLose = false;
    page.who.awaySince = null;
    if (this.pages.filter((p) => p.live).length + this.table.people.filter((p) => p !== this && p.live).length === 0) this.table.liveSince = this.s.world.now();
    if (this.table.people.every((p) => p === this || !p.live)) this.table.settled = this.s.world.now();
    // Their other windows know the new key too.
    this.s.world.after(0, () => this.seen());
    return true;
  }
  /** A page without a seat goes in by the front door. */
  enter(page: Page) {
    const { table } = this;
    if (table.closing) return;
    if (table.code) page.send({ t: 'join', code: table.code, name: this.name });
    else if (!table.opening) { table.opening = true; page.send({ t: 'create', name: this.name }); this.s.world.after(5000, () => { table.opening = false; }); }
  }
  gone(page: Page) {
    page.joined = false;
    page.room = page.game = null;
    this.token = null;
    this.seen();
  }
  refused(page: Page, code: string) {
    const { table } = this;
    if (code === 'SESSION_EXPIRED') {
      const away = this.awaySince === null ? 0 : this.s.world.now() - this.awaySince;
      if (!this.mayLose && away < 55_000 && !table.lossy) table.fault('the seat is gone without a reason', `${this.name}, away for ${Math.round(away / 1000)} s`);
      this.token = null;
    }
    if (code === 'ROOM_NOT_FOUND') table.lostRoom();
    if (code === 'NAME_TAKEN' || code === 'REMOVED') return;
  }

  /** They see that a bot plays for them, and say after a while that they are back (or simply move when it is their turn). */
  wakeUp() {
    if (this.replaced) return;
    this.replaced = true;
    this.s.world.after(2000 + this.r() * 40_000, () => { this.asleepUntil = 0; if (!this.replaced) return; this.live?.send({ t: 'back' }); this.s.world.after(5000, () => { this.replaced = false; }); });
  }

  /** Looks at the table. If it is their turn, they think for a moment and move. */
  see(page: Page, v: AnyView, step: string, now: number) {
    if (v.currentPlayer !== page.id || this.thinking === step) return;
    this.thinking = step;
    if (this.chance(this.s.wild.sleep) && now > this.asleepUntil) this.asleepUntil = now + 20_000 + this.r() * 60_000;
    const think = this.asleepUntil > now ? this.asleepUntil - now : 250 + this.r() * (v.kind === 'extreme' ? 1500 : 3000);
    this.s.world.after(think, () => { if (this.thinking === step) this.move(step); });
  }
  private move(step: string, again = 0) {
    const open = this.pages.filter((p) => p.live && p.game?.step === step && p.game.view!.currentPlayer === p.id);
    const page = open.length ? this.pick(open) : undefined;
    if (!page) { if (this.thinking === step) this.thinking = ''; return; } // the next picture reminds them
    const v = page.game!.view!;
    if (v.currentPlayer !== page.id) return;
    // Now and then the wrong card first.
    if (this.chance(0.05)) {
      const wrong = v.phase === 'playing' ? v.hand.find((c) => !v.legalCardIds.includes(c.id)) : undefined;
      page.act(wrong ? { type: 'play', cardId: wrong.id } : { type: 'bid', bid: 99 }, false, true);
    }
    const action = this.choose(v);
    if (!action) { this.table.fault('nothing to choose from', `${this.name} in ${v.phase}`); return; }
    this.moved.add(step);
    if (this.moved.size > 20) this.moved.delete(this.moved.values().next().value!);
    const sent = this.s.world.now();
    const { life } = this.s;
    const smooth = page.smoothSince;
    const id = page.act(action, true, true);
    this.s.answers.start(this.table, step);
    if (this.chance(0.1)) page.act(action, true, true, id); // sent twice
    if (this.chance(0.1)) page.act(this.choose(v)!, true, true); // clicked twice
    if (open.length > 1 && this.chance(0.3)) open.find((p) => p !== page)!.act(this.choose(v)!, true, true); // and in the other window too
    if (this.chance(0.05)) { page.act(action, false, false); this.foulAt = sent; } // a program that doesn't say what it saw
    // No answer: once more, as anybody would.
    this.s.world.after(3000 + this.s.world.slack, () => {
      const p = page;
      if (this.thinking !== step || p.game?.step !== step) return;
      if (life === this.s.life && p.live && p.smoothSince === smooth && smooth <= sent) this.table.fault('a move gets no answer', `${this.name}: ${JSON.stringify(action)} at ${step}`);
      if (again < 5) this.move(step, again + 1);
    });
  }
  private choose(v: AnyView): ClientAction | null {
    return (v.kind === 'extreme' ? chooseExtremeBotMove(v as ExtremeView, this.r) : chooseBotMove(v as PlayerView, 'easy', { rng: this.r })) as ClientAction | null;
  }

  /** Something happens to them, or they do something, every so often. */
  live1() {
    const { s, table } = this;
    if (table.closing || s.calm) return;
    const page = this.pages.length ? this.pick(this.pages) : undefined;
    const roll = this.r();
    const w = s.wild;
    let sum = 0;
    const is = (p: number) => roll < (sum += p);
    if (!page) {
      this.open();
    } else if (is(0.14)) this.chat(page, 1);
    else if (is(0.04)) { this.chat(page, CHAT_BURST + 4); this.bursts++; }
    else if (is(0.06)) this.reload(page, 100 + this.r() * 1500);
    else if (is(0.05)) { s.count.lost++; page.line?.cut(); page.lost(this.r() < 0.6 ? undefined : this.r() * w.away); }
    else if (is(0.05) && !page.frozen) this.freeze(page);
    else if (is(0.05) && this.pages.length < 3 && this.token) { s.count.windows++; this.open(); }
    else if (is(0.05) && this.pages.length > 1) page.shut(this.chance(0.5) ? 'close' : 'cut');
    else if (is(0.02) && page.live) this.leave(page);
    else if (is(0.02) && page.live) { this.leaveAndForget(); }
    else if (is(0.08) && page.open) this.nonsense(page);
    else if (is(0.08) && page.live && page.game?.view) this.foul(page);
    s.world.after(2000 + this.r() * w.every * 2, () => this.live1());
  }
  open() { const p = new Page(this); this.pages.push(p); return p; }
  private chat(page: Page, n: number) {
    if (!page.live) return;
    for (let i = 0; i < n; i++) {
      const k = this.s.next();
      page.say(this.chance(0.6) ? { text: `${this.pick(['hm', 'nice', 'oh no', 'ha 🃏', '<b>?</b>', '"so"'])} #${k}` } : { emote: this.pick(EMOTES) });
      this.s.count.chat++;
    }
  }
  /** F5: a new page with the same key. */
  private reload(page: Page, ms: number) {
    this.s.count.reloads++;
    page.shut();
    this.s.world.after(ms, () => { if (!this.table.closing && this.pages.length < 3) this.open(); });
  }
  /** The line stands still. A short time: everything comes later. A long one: both sides give it up. */
  private freeze(page: Page) {
    this.s.count.frozen++;
    const ms = this.chance(0.5) ? 1000 + this.r() * 12_000 : 20_000 + this.r() * this.s.wild.away;
    page.frozen = true;
    page.smoothSince = Infinity;
    page.line?.freeze();
    const { line } = page;
    this.seen();
    this.s.world.after(ms, () => {
      if (page.dead || page.line !== line || !line) return;
      page.frozen = false;
      line.thaw();
      page.smoothSince = this.s.world.now() + 2000;
      this.seen();
      // As the page does after 75 s without a word.
      this.s.world.after(1000, () => { if (!page.dead && page.line === line && this.s.world.now() - page.heardAt > 75_000) { line.cut(); page.lost(); } });
    });
  }
  /** Leaves properly, and thinks better of it. */
  private leave(page: Page) {
    this.s.count.left++;
    this.mayLose = true;
    page.send({ t: 'leave' });
    this.s.world.after(1000 + this.r() * 30_000, () => { if (page.open && !page.joined && !this.token) this.enter(page); });
  }
  /** Another device: no key, only the name. */
  private leaveAndForget() {
    this.s.count.devices++;
    this.mayLose = true;
    for (const p of [...this.pages]) p.shut('cut');
    this.token = null;
    this.s.world.after(500 + this.r() * this.s.wild.away, () => { if (!this.table.closing && !this.pages.length) this.open(); });
  }
  private nonsense(page: Page) {
    this.s.count.nonsense++;
    const n = this.chance(0.15) ? 60 : 1;
    for (let i = 0; i < n; i++) page.raw(this.pick(NONSENSE)(this.r));
    if (this.chance(0.1)) { page.raw(JSON.stringify({ t: 'chat', text: 'x'.repeat(20_000) })); page.smoothSince = Infinity; } // the line is cut for it
    if (this.chance(0.2) && this.token) page.send({ t: 'resume', token: this.token });
  }
  private foul(page: Page) {
    this.s.count.foul++;
    const v = page.game!.view!;
    if (v.currentPlayer === page.id) return;
    this.foulAt = this.s.world.now();
    const others = v.players.map((p) => p.id).filter((x) => x !== page.id);
    page.act(FOUL(this.r, others, [...v.hand.map((c) => c.id), ...cardsIn(v.kind === 'classic' ? v.othersHidden : [])]), false, this.chance(0.5));
    if (page.room && !page.room.players.find((p) => p.id === this.id)?.isHost) {
      this.table.asked = this.s.world.now() + 1000;
      page.send(this.pick<object>([{ t: 'backToLobby' }, { t: 'start' }, { t: 'addBot', level: 'hard' }, { t: 'remove', playerId: others[0] }, { t: 'settings', settings: DEFAULT_SETTINGS }, { t: 'botFor', playerId: this.pick(others) }]));
      page.send(this.pick<object>([{ t: 'rename', name: 'Nobody' }, { t: 'ready', ready: false }, { t: 'back' }]));
    }
  }
}

// ---- a table --------------------------------------------------------------------------------------

export class Table {
  code: string | null = null;
  opening = false;
  closing = false;
  /** Real pages come to this table too (pages.ts): nobody throws them out. */
  guests = false;
  /** The server was killed a moment ago: the last things may be lost. */
  lossy = false;
  people: Person[] = [];
  bots = 0;
  /** Everything told in the running life of the server, by game and step. */
  private known = new Map<string, Told>();
  private order = 0;
  now: Told | null = null;
  private gameId = '';
  private old: Map<string, Told> | null = null;
  private chatKnown = new Map<number, string>();
  private lastChat = 0;
  private chatAt = 0;
  /** How windows differed when they were compared last. */
  private apart: string[] = [];
  private times = new Map<string, number[]>();
  /** Since when somebody has been there without a break. */
  liveSince: number | null = null;
  private stuck = '';
  private actorAt = 0;
  private actorHow = '';
  private hostHow = '';
  private hostAt = 0;
  private helpAt = 0;
  settled = 0;
  games = 0;
  lobbySince = 0;
  private calmTicks = 0;
  private set = false;
  /** When somebody last asked for a bot for one of them. */
  asked = -Infinity;
  private wantRemove = false;
  readonly storm: Storm;
  readonly nr: number;
  readonly r: Rng;
  constructor(storm: Storm, nr: number, seats: number, seed: number) {
    this.storm = storm;
    this.nr = nr;
    this.r = createRng(seed);
    const people = Math.max(2, Math.min(seats, 2 + Math.floor(this.r() * (seats - 1))));
    for (let i = 0; i < people; i++) this.people.push(new Person(this, `${'ABCDEFGHIJKL'[i]}${nr}`, seed * 131 + i));
    this.bots = seats - people;
  }
  get seats() { return this.people.length + this.bots; }
  fault(kind: string, detail: string) { this.storm.fault(kind, `${detail}`, `${this.nr} ${this.code ?? '-'}`); }
  private get t() { return this.storm.world.now(); }
  chance(p: number) { return this.r() < p; }

  begin() {
    this.lobbySince = this.t;
    this.people.forEach((p, i) => this.storm.world.after(i === 0 ? 0 : 500 + p.r() * 6000, () => { if (!p.pages.length) p.open(); }));
    for (const p of this.people) this.storm.world.after(8000 + p.r() * 10_000, () => p.live1());
    this.tick();
  }
  newRoom(code: string) {
    this.code = code;
    this.opening = false;
    this.known.clear(); this.old = null; this.now = null; this.order = 0;
    this.chatKnown.clear(); this.lastChat = 0; this.times.clear();
    this.lobbySince = this.t; this.set = false;
    this.storm.count.rooms++;
  }
  lostRoom() { if (!this.people.some((p) => p.token)) this.code = null; }
  /** The server is gone; what comes next may be a little older. */
  serverGone(kind: 'kill' | 'soft') {
    this.old = new Map(this.known);
    this.known.clear();
    this.lossy = kind === 'kill';
    this.liveSince = null;
    this.gameId = ''; // it may come back a step earlier
    this.times.clear();
    for (const p of this.people) if (kind === 'kill') p.mayLose = true;
    this.storm.world.after(20_000, () => { this.lossy = false; });
    this.settled = this.t;
  }

  // ---- what is told ----
  roomTold(page: Page, room: RoomView, before: RoomView | null) {
    const me = room.players.find((p) => p.id === page.id);
    if (room.code !== page.code) this.fault('another room', `${room.code}`);
    if (!me) this.fault('a room without my seat', page.who.name);
    else if (!me.connected) this.fault('I am here, and the room says I am not', page.who.name);
    else if (me.standIn) {
      const was = before?.players.find((p) => p.id === page.id);
      if (was?.connected && !was.standIn && this.t - this.asked > 5000 + this.storm.world.slack && page.smoothSince < this.t - 3000) this.fault('a bot plays for somebody who is there, and nobody asked for it', page.who.name);
      page.who.wakeUp();
    } else page.who.replaced = false;
    if (room.players.filter((p) => p.isHost).length !== 1) this.fault('not one host', JSON.stringify(room.players));
    if (page.who.token && JSON.stringify(room).includes(page.who.token)) this.fault('a key is told', '');
    if (page.prompt) this.watchActor(room);
  }
  noGame(page: Page) {
    if (page.room?.status !== 'lobby') this.fault('in a game without a picture', page.who.name);
    if (this.now) { this.now = null; this.lobbySince = this.t; this.set = false; this.wantRemove = !this.guests && this.chance(0.25); }
  }
  gameTold(page: Page, msg: Extract<ServerMessage, { t: 'game' }>, v: AnyView): Told {
    const key = `${msg.gameId}|${msg.step}`;
    const pub = publicOf(v);
    const had = this.known.get(key);
    if (had) {
      if (had.pub !== pub) this.fault('two people at one table see different games', `${msg.step}: ${firstDifference(had.pub, pub)}`);
      return had;
    }
    if (msg.gameId !== this.gameId) this.games++;
    const at: Told = { n: ++this.order, game: this.games, pub, at: this.t, view: v, hands: new Map() };
    const was = this.now;
    // After a restart: a moment that somebody has seen before, or the next one.
    if (this.old) {
      const olds = [...this.old].sort(([, a], [, b]) => a.game - b.game || whereIs(a.view) - whereIs(b.view)).map(([k]) => k);
      const i = olds.indexOf(key);
      if (i >= 0) {
        if (this.old.get(key)!.pub !== pub) this.fault('the game comes back changed', firstDifference(this.old.get(key)!.pub, pub));
        const back = olds.length - 1 - i;
        this.storm.back.push(back);
        if (back > 0 && !this.lossy) this.fault('a restart loses moves', `${back} steps`);
        if (back > 2) this.fault('a crash loses more than the last moment', `${back} steps`);
      } else if (olds.length && !olds.at(-1)!.startsWith(`${msg.gameId}|`) && this.old.size > 1) this.storm.count.otherGame++;
      this.old = null;
      this.settled = this.t;
    } else if (was && page.lastTold && page.game && page.before === was) this.mover(page, was, v);
    if (was && !this.old && this.known.size) this.storm.pace(this, was, this.t);
    this.known.set(key, at);
    if (this.known.size > 400) this.known.delete(this.known.keys().next().value!);
    // Something held up on the way isn't where the game is now.
    if (was && was.view.round && this.gameId === msg.gameId && whereIs(v) < whereIs(was.view)) return at;
    this.gameId = msg.gameId!;
    this.now = at;
    this.stuck = '';
    this.actorHow = '';
    this.storm.answers.stop(this, was ? stepName(was) : '');
    if (page.room) this.watchActor(page.room);
    this.storm.phases.set(v.phase, (this.storm.phases.get(v.phase) ?? 0) + 1);
    return at;
  }
  /** The game went on: did whoever was to move do that, or a bot that was allowed to? */
  private mover(page: Page, was: Told, v: AnyView) {
    const id = was.view.currentPlayer;
    const p = this.people.find((x) => x.id === id);
    if (!p || v.round < was.view.round) return;
    const seat = page.room?.players.find((x) => x.id === id);
    if (!seat || seat.standIn || seat.bot) return;
    const step = [...this.known].find(([, t]) => t === was)?.[0].split('|').slice(1).join('|');
    if (step !== undefined && this.t - p.foulAt > 2000 && !p.moved.has(step)) this.fault('somebody else moves for them', `${p.name} at ${step}`);
  }
  logTold(page: Page, log: ChatEntry[]) {
    const last = log.at(-1)?.id ?? 0;
    log.forEach((e, i) => { if (i && e.id !== log[i - 1]!.id + 1) this.fault('the chat comes back with a gap', `${log[i - 1]!.id}, ${e.id}`); });
    if (log.length !== Math.min(CHAT_HISTORY, last)) this.fault('the chat comes back too short or too long', `${log.length} of ${last}`);
    // Somebody with a quicker line may have heard one more already.
    if (last < this.lastChat && page.prompt && this.t - this.chatAt > this.storm.world.slack) {
      if (!this.lossy) this.fault('messages are gone', `${last} of ${this.lastChat}`);
      else this.storm.count.chatLost += this.lastChat - last;
      for (const id of [...this.chatKnown.keys()]) if (id > last) this.chatKnown.delete(id);
      this.lastChat = last;
    }
    for (const e of log) this.sameChat(e);
  }
  said(page: Page, e: ChatEntry) {
    if (this.chatKnown.has(e.id)) { this.sameChat(e); return; }
    this.sameChat(e);
    const p = this.people.find((x) => x.id === e.playerId);
    if (p && p.name !== e.name && !page.room?.players.some((x) => x.id === e.playerId && x.name === e.name)) this.fault('a message under a wrong name', `${e.name} is ${p.name}`);
    if (!page.prompt) { this.times.delete(e.playerId); return; } // held up on the way: nobody knows when it was said
    const times = [...(this.times.get(e.playerId) ?? []), this.t].slice(-CHAT_BURST - 1);
    this.times.set(e.playerId, times);
    if (times.length > CHAT_BURST && page.smoothSince < this.t - 9000 && times.at(-1)! - times[0]! < 8000 - this.storm.world.slack - 200) this.fault('more messages than allowed', `${e.name}: ${times.length} in ${Math.round(times.at(-1)! - times[0]!)} ms`);
  }
  private sameChat(e: ChatEntry) {
    const text = JSON.stringify(e);
    const had = this.chatKnown.get(e.id);
    if (had === undefined) { this.chatAt = this.t; this.chatKnown.set(e.id, text); this.lastChat = Math.max(this.lastChat, e.id); if (this.chatKnown.size > 300) this.chatKnown.delete(this.chatKnown.keys().next().value!); } else if (had !== text) this.fault('two people read different messages', `${had} / ${text}`);
  }

  // ---- how long everybody waits ----
  lookAround() {
    if (this.people.some((p) => p.live)) this.liveSince ??= this.t;
    else this.liveSince = null;
  }
  private watchActor(room: RoomView) {
    const id = this.now?.view.currentPlayer;
    const p = id ? room.players.find((x) => x.id === id) : undefined;
    const how = p ? `${id}|${p.connected}|${p.standIn}` : '';
    const host = room.players.find((x) => x.isHost);
    const hosting = `${host?.id}|${host?.connected}`;
    if (hosting !== this.hostHow) { this.hostHow = hosting; this.hostAt = this.t; }
    if (how !== this.actorHow) { this.actorHow = how; this.actorAt = this.t; }
  }
  /** How long this moment may last at most from now on, and why. */
  private limit(room: RoomView): { until: number; why: string } | null {
    const { now } = this;

    if (!now || this.liveSince === null) return null;
    const v = now.view;
    const seen = Math.max(now.at, this.liveSince, this.settled);
    if (v.phase === 'gameOver') return null;
    if (v.phase === 'roundOver') return { until: seen + ROUND_BREAK_MS, why: 'round break' };
    const p = room.players.find((x) => x.id === v.currentPlayer);
    if (!p) return null;
    if (p.bot) return { until: seen + botTime(v), why: 'bot' };
    if (p.standIn) return { until: Math.max(seen, this.actorAt) + botTime(v), why: 'stand-in' };
    if (!p.connected) return { until: Math.max(seen, this.actorAt) + STAND_IN_AFTER_MS + 1000, why: 'away' };
    const them = this.people.find((x) => x.id === p.id);
    // There, awake, with a line: they move by themselves. With a dead line the server gives them up after 20 s, and a bot comes 15 s later.
    // Whoever could ask for a bot has only just come (back).
    const helper = this.people.some((x) => x.live && x !== them);
    if (!helper) this.helpAt = this.t;
    // Nobody else is there who could ask for a bot, or the host's line is down just now: then it may take longer.
    const host = room.players.find((x) => x.isHost);
    if (!helper || !host?.connected) return null;
    const line = them?.live ? 0 : 20_000 + STAND_IN_AFTER_MS;
    return { until: Math.max(seen, this.actorAt, this.hostAt, this.helpAt) + Math.max(line, IDLE_AFTER_MS + 25_000), why: 'person' };
  }
  waits(): { ms: number; why: string } | null {
    const page = this.people.flatMap((p) => p.pages).find((x) => x.live && x.prompt && x.room);
    if (page) this.watchActor(page.room!);
    const l = page ? this.limit(page.room!) : null;
    return l && { ms: this.t - l.until, why: l.why };
  }

  // ---- what they do together, once a second ----
  private tick() {
    if (this.closing) return;
    this.storm.world.after(700 + this.r() * 600, () => this.tick());
    const late = this.waits();
    if (late && late.ms > this.storm.world.slack + 600 && this.stuck !== late.why) {
      this.stuck = late.why;
      this.fault(`everybody waits too long (${late.why})`, `${Math.round(late.ms)} ms over; ${stepName(this.now!)}; ${JSON.stringify(this.people.map((p) => [p.name, p.id, p.pages.length, !!p.live, Math.round(p.asleepUntil)]))}`);
    }
    for (const p of this.people) for (const page of p.pages) this.answers(page);
    this.calm();
    // Whoever has no seat tries again; so does whoever sits in front of a closed door.
    for (const p of this.people) {
      const page = p.pages.find((x) => x.open && !x.frozen);
      if (page && !page.joined && !p.token && this.t - page.smoothSince > 2000 && this.chance(0.2)) p.enter(page);
    }
    const hosting = this.people.flatMap((p) => p.pages).find((p) => p.live && p.room?.players.find((x) => x.id === p.who.id)?.isHost);
    const actor = this.now?.view.currentPlayer;
    const anybody = (this.people.find((p) => p.live && p.id !== actor) ?? this.people.find((p) => p.live))?.live;
    const room = (hosting ?? anybody)?.room;
    if (!room) return;
    if (room.status === 'lobby') this.lobby(room, hosting);
    else this.playing(room, hosting, anybody);
  }
  private answers(page: Page) {
    const t = this.t;
    const head = page.waiting[0];
    if (head && page.live && page.smoothSince <= head.at && t - head.at > 3000 + this.storm.world.slack) { this.fault('a message gets no answer', `${page.who.name}: ${head.key}`); page.waiting = []; }
    if (page.joined && page.live && t - page.heardAt > 26_000 + this.storm.world.slack && page.smoothSince < t - 30_000) { this.fault('the server says nothing', page.who.name); page.heardAt = t; }
    if (page.joined && page.live && page.smoothSince < t - 3000 && (!page.room || !page.game || !page.chat)) this.fault('a page without a picture', page.who.name);
  }
  /** When nothing has come for a moment, all windows show the same. */
  private calm() {
    const pages = this.people.flatMap((p) => p.pages).filter((p) => p.live && p.smoothSince < this.t - 3000);
    if (pages.length < 2 || pages.some((p) => this.t - p.heardAt < this.storm.world.slack)) return;
    this.storm.count.compared++;
    const [a, ...rest] = pages;
    const apart: [string, string][] = [];
    for (const b of rest) {
      if (JSON.stringify(a!.room) !== JSON.stringify(b.room)) apart.push(['two windows show different rooms', firstDifference(JSON.stringify(a!.room), JSON.stringify(b.room))]);
      if (a!.game?.step !== b.game?.step) apart.push(['two windows show different moments', `${a!.game?.step} / ${b.game?.step}`]);
      if (JSON.stringify(a!.chat) !== JSON.stringify(b.chat)) apart.push(['two windows show different chats', `${a!.chat?.at(-1)?.id} / ${b.chat?.at(-1)?.id}`]);
    }
    // Once may be a message that is still on its way; the same difference a second later is one that stays.
    for (const [kind, what] of apart) if (this.apart.includes(kind + what)) this.fault(kind, what);
    this.apart = apart.map(([kind, what]) => kind + what);
  }
  private lobby(room: RoomView, host: Page | undefined) {
    // With everybody there, a game begins within a minute.
    this.calmTicks = room.players.every((p) => p.connected) && this.people.every((p) => p.live) ? this.calmTicks + 1 : 0;
    if (this.calmTicks > 60) { this.calmTicks = 0; this.fault('the lobby never starts', JSON.stringify(room.players)); }
    for (const p of this.people) {
      const page = p.live;
      const me = page?.room?.players.find((x) => x.id === p.id);
      if (!page || !me || page.room!.status !== 'lobby') continue;
      // The seat they had before may still be there under their name, for a minute after its line broke.
      if (me.nameTaken) { if (this.chance(0.15)) p.name = `${p.name.slice(0, 6)}.${this.storm.next()}`; page.send({ t: 'rename', name: p.name }); }
      else if (me.name !== p.name) page.send({ t: 'rename', name: p.name });
      else if (this.chance(0.02) && !this.set) page.send({ t: 'rename', name: this.people[0]!.name });
      else if (!me.ready && this.set && this.chance(0.7)) page.send({ t: 'ready', ready: true });
    }
    if (!host) return;
    const bots = room.players.filter((p) => p.bot);
    const here = room.players.filter((p) => !p.bot);
    if (this.wantRemove) {
      const other = here.find((p) => p.id !== host.who.id && p.connected);
      if (!other) return;
      this.wantRemove = false;
      this.storm.count.removed++;
      const who = this.people.find((p) => p.id === other.id);
      if (who) who.mayLose = true;
      host.send({ t: 'remove', playerId: other.id });
      return;
    }
    // Somebody who came back with another device has left an empty seat behind: the host takes it out.
    const ghost = here.find((p) => !p.connected && !p.ready);
    if (ghost && !this.guests && this.chance(0.05)) {
      const who = this.people.find((p) => p.id === ghost.id);
      if (who) who.mayLose = true;
      host.send({ t: 'remove', playerId: ghost.id });
      return;
    }
    if (!this.set) { this.set = true; host.send({ t: 'settings', settings: this.rules() }); return; }
    if (bots.length > this.bots) { host.send({ t: 'removeBot', playerId: bots[0]!.id }); return; }
    if (bots.length < this.bots && room.players.length < 12) { host.send({ t: 'addBot', level: (['easy', 'medium', 'hard'] as BotLevel[])[Math.floor(this.r() * (this.seats > 8 ? 2 : 3))] }); return; }
    if (this.guests && here.length === this.people.length && this.t - this.lobbySince < 25_000) return; // a moment for guests
    // Everybody is here, or they have waited long enough for the others.
    if (here.length < this.people.length && this.t - this.lobbySince < 40_000) return;
    if (room.players.length < 3) { host.send({ t: 'addBot', level: 'easy' }); return; }
    if (room.players.every((p) => p.ready && !p.nameTaken)) {
      const s = room.settings;
      const n = room.players.length;
      if (s.teams && n % 2) this.set = false;
      else if (s.game === 'extreme' && n > 5) this.set = false;
      else if (this.t - this.lobbySince > 200_000) { this.set = false; this.lobbySince = this.t - 100_000; } else host.send({ t: 'start' });
    }
  }
  private rules(): GameSettings {
    const n = this.seats;
    const on = (p: number) => this.chance(p);
    const rounds = on(0.35) ? 1 : on(0.6) ? 2 + Math.floor(this.r() * 4) : null;
    return {
      ...DEFAULT_SETTINGS, rounds, short: rounds === null && on(0.7),
      forbidBidSumEqualsHandSize: on(0.3), trumpRule: on(0.4) ? 'standard' : 'leadEachTrick', mayTrumpInsteadOfFollowing: on(0.5), colourAfterWizardLead: on(0.5),
      halfBlind: on(0.3), teams: n % 2 === 0 && on(0.25), sideBets: on(0.35), doubleEdge: on(0.3), doubleEdgeOnce: on(0.3), chaos: on(0.3), wild: on(0.3),
      extraColours: on(0.2) ? 1 : 0, cardsPerColour: (rounds ?? 1) === 1 && on(0.4) ? 5 + Math.floor(this.r() * 12) : null, stacked: on(0.35), decks: on(0.3) ? 3 : 2, game: n <= 5 && on(0.25) ? 'extreme' : 'classic', magicianStart5: on(0.5),
    };
  }
  private playing(room: RoomView, host: Page | undefined, anybody: Page | undefined) {
    const { now } = this;
    if (!now) return;
    if (now.view.phase === 'gameOver') {
      if (this.t - now.at < 6000 || this.chance(0.7)) return;
      this.storm.count.games++;
      if (!this.guests && this.chance(0.12)) { this.allLeave(); return; }
      host?.send({ t: 'backToLobby' });
      return;
    }
    if (host && this.chance(0.0008)) { this.storm.count.ended++; host.send({ t: 'backToLobby' }); return; }
    const actor = room.players.find((p) => p.id === now.view.currentPlayer);
    if (!actor || actor.bot || !actor.connected || actor.standIn) return;
    const waited = this.t - Math.max(now.at, this.settled);
    const asks = actor.isHost ? anybody : host;
    if (!asks || asks.who.id === actor.id) return;
    if (waited > IDLE_AFTER_MS + this.storm.world.slack || this.chance(0.004)) { this.storm.count.botFor++; this.asked = this.t; asks.send({ t: 'botFor', playerId: actor.id }); }
  }
  /** The evening is over; the same people open a new table. */
  private allLeave() {
    this.storm.count.closed++;
    for (const p of this.people) {
      p.mayLose = true;
      const page = p.pages.find((x) => x.live);
      if (page) page.send({ t: 'leave' });
      for (const x of [...p.pages]) if (x !== page) x.shut();
      p.token = null;
    }
    this.code = null;
    this.now = null;
    this.lobbySince = this.t;
  }
  /** For good: some say goodbye, the others are just gone. */
  close() {
    this.closing = true;
    for (const p of this.people) for (const page of [...p.pages]) {
      if (p.chance(0.4)) page.send({ t: 'leave' });
      page.shut(p.chance(0.5) ? 'close' : 'cut');
    }
  }
}

const stepName = (t: Told): string => {
  const v = t.view;
  return `round ${v.round} ${v.phase} ${v.currentPlayer} trick ${v.currentTrick.length}`;
};
export function firstDifference(a: string, b: string): string {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return `…${a.slice(Math.max(0, i - 60), i + 80)}… / …${b.slice(Math.max(0, i - 60), i + 80)}…`;
}

/** How long answers take, in real time. */
class Answers {
  readonly ms: number[] = [];
  private from = new Map<Table, number>();
  start(t: Table, _step: string) { if (!this.from.has(t)) this.from.set(t, performance.now()); }
  stop(t: Table, _was: string) { const f = this.from.get(t); if (f !== undefined) { this.ms.push(performance.now() - f); this.from.delete(t); } }
}

// ---- the storm ------------------------------------------------------------------------------------

export type StormOptions = {
  seed: number;
  /** How many seats each table has. */
  tables: number[];
  /** Game time in ms. */
  ms: number;
  /** About how often the server stops, in game time; 0: never. */
  restartEvery: number;
  /** How wild it is: how often something happens to somebody (ms), how long they stay away (ms), how likely they doze off at their turn. */
  wild?: { every: number; away: number; sleep: number };
  onFault?: (f: Fault) => void;
};

export class Storm {
  readonly faults: Fault[] = [];
  readonly kinds = new Map<string, number>();
  readonly count = { sent: 0, heard: 0, bytes: 0, games: 0, rooms: 0, ended: 0, closed: 0, chat: 0, reloads: 0, lost: 0, frozen: 0, windows: 0, left: 0, devices: 0, removed: 0, botFor: 0, nonsense: 0, foul: 0, missed: 0, compared: 0, chatLost: 0, otherGame: 0, kills: 0, softs: 0 };
  readonly errors = new Map<string, number>();
  readonly phases = new Map<string, number>();
  /** In which phase each table was when the server stopped. */
  readonly hit = new Map<string, number>();
  /** After each restart, how many steps behind what people had seen each table came back. */
  readonly back: number[] = [];
  /** The longest each kind of wait went past its limit (ms; below 0: never). */
  readonly over = new Map<string, number>();
  readonly answers = new Answers();
  readonly tables: Table[];
  readonly wild: { every: number; away: number; sleep: number };
  /** When the server was stopped last. */
  stoppedAt = -Infinity;
  /** How often the server has been stopped. */
  life = 0;
  calm = false;
  private n = 0;
  private readonly r: Rng;
  readonly world: World;
  readonly opts: StormOptions;
  constructor(world: World, opts: StormOptions) {
    this.world = world;
    this.opts = opts;
    this.wild = opts.wild ?? { every: 20_000, away: 50_000, sleep: 0.02 };
    this.r = createRng(opts.seed);
    this.tables = opts.tables.map((n, i) => new Table(this, i + 1, n, opts.seed * 1009 + i * 17));
  }
  next() { return ++this.n; }
  fault(kind: string, detail: string, table = '') {
    const n = (this.kinds.get(kind) ?? 0) + 1;
    this.kinds.set(kind, n);
    if (n > 25) return;
    const f = { kind, at: Math.round(this.world.now()), table, detail: detail.slice(0, 900) };
    this.faults.push(f);
    this.opts.onFault?.(f);
  }
  pace(table: Table, _was: Told, _now: number) {
    const w = table.waits();
    if (w) this.over.set(w.why, Math.max(this.over.get(w.why) ?? -Infinity, Math.round(w.ms)));
  }

  async run(): Promise<void> {
    const { world, opts } = this;
    const t0 = world.now();
    this.tables.forEach((t, i) => world.after(i * 300, () => t.begin()));
    if (opts.restartEvery) world.after(opts.restartEvery * 0.7, () => this.strike());
    await world.run(t0 + opts.ms);
    // Everybody goes; what is left closes by itself after half an hour.
    this.calm = true;
    for (const t of this.tables) t.close();
  }
  /** The server stops, if possible in the middle of something it hasn't been stopped in yet. */
  private strike(tries = 0) {
    const { world, opts } = this;
    if (this.calm) return;
    const phases = this.tables.map((t) => t.now?.view.phase ?? 'lobby');
    const rare = phases.some((p) => ['duel', 'roundOver', 'chooseTrump', 'adjustBids', 'returnSeal', 'predict'].includes(p) && (this.hit.get(p) ?? 0) < 4);
    if (!rare && tries < 200) { world.after(200, () => this.strike(tries + 1)); return; }
    for (const p of phases) this.hit.set(p, (this.hit.get(p) ?? 0) + 1);
    const kind = this.r() < 0.6 ? 'kill' : 'soft';
    this.count[kind === 'kill' ? 'kills' : 'softs']++;
    this.life++;
    this.stoppedAt = world.now();
    for (const t of this.tables) t.serverGone(kind);
    world.restart(kind);
    world.after(opts.restartEvery * (0.6 + this.r() * 0.8), () => this.strike());
  }
  report() {
    const ms = [...this.answers.ms].sort((a, b) => a - b);
    const q = (p: number) => Math.round((ms[Math.min(ms.length - 1, Math.floor(p * ms.length))] ?? 0) * 10) / 10;
    const tally = (xs: number[]) => Object.fromEntries([...new Set(xs)].sort((a, b) => a - b).map((x) => [x, xs.filter((y) => y === x).length]));
    return {
      faults: Object.fromEntries(this.kinds), count: this.count, errors: Object.fromEntries(this.errors), phases: Object.fromEntries(this.phases), stoppedIn: Object.fromEntries(this.hit),
      stepsLost: tally(this.back), mostOverTheLimit: Object.fromEntries(this.over), answersMs: { n: ms.length, median: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1) },
    };
  }
}
