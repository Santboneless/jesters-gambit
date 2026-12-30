// Looks over the server's shoulder while a storm goes on (storm.ts): after everything that happens, are its rooms in order, and
// does what it is about to send say more than that player may know? It reads, and changes nothing.
import type { RoomManager } from '../../apps/server/src/rooms.ts';
import type { Note } from './world.ts';

type Card = { id: string };
type Seat = { id: string; name: string; token: string; bot: string | null; standIn: boolean; clients: Set<unknown>; recentActionIds: string[]; botRounds: number[]; disconnectedAt: number | null };
type Game = { kind?: string; phase: string; seed: number; round: number; turnIndex: number; players: { id: string }[]; hands: Record<string, Card[]>; stock?: Card[]; hidden?: Record<string, string[]>; sideBets?: Record<string, unknown>; currentTrick: { card: Card }[]; pendingReturn?: { winner: string } | null };
type Room = { code: string; seats: Seat[]; hostId: string; status: string; game: Game | null; emptySince: number | null; nextRoundAt: number | null; cancelNextRound: unknown; cancelBot: unknown; chat: { id: number }[]; ranked: unknown; joins: number[] };
type Guts = {
  rooms: Map<string, Room>; byToken: Map<string, { code: string; playerId: string }>; byClient: Map<unknown, { code: string; playerId: string }>;
  gameMessage(room: Room, seat: Seat): object; handle(...a: unknown[]): void; disconnect(c: unknown): void; sweep(): void;
  schedule: (fn: () => void, ms: number) => () => void;
};

const MOVES = ['chooseTrump', 'bidding', 'adjustBids', 'playing', 'duel', 'predict', 'returnSeal'];

export function watchRooms(mgr: RoomManager, fault: Note): void {
  const m = mgr as unknown as Guts;

  // ---- what goes out ----
  const make = m.gameMessage.bind(mgr);
  m.gameMessage = (room, seat) => {
    const msg = make(room, seat);
    const g = room.game;
    if (g) {
      const text = JSON.stringify(msg);
      const said = new Set([...text.matchAll(/"id":"([A-Z]\d+[bc]?)"/g)].map((x) => x[1]!));
      const mine = new Set(g.hidden?.[seat.id] ?? []);
      for (const [id, hand] of Object.entries(g.hands)) {
        const down = new Set(g.hidden?.[id] ?? []);
        for (const c of hand) {
          const may = id === seat.id ? !mine.has(c.id) : down.has(c.id);
          if (!may && said.has(c.id)) fault('hidden cards are sent', `${room.code} ${seat.name} is told ${c.id} of ${id} in ${g.phase}`);
          if (id === seat.id && may && !said.has(c.id)) fault('a card of the hand is missing', `${room.code} ${seat.name} ${c.id}`);
        }
      }
      // The turned-up trump card is the only one of the pack that may be known.
      const up = (g as { trump?: { card: Card | null } }).trump?.card?.id;
      for (const c of g.stock ?? []) if (c.id !== up && said.has(c.id)) fault('cards of the pack are sent', `${room.code} ${c.id}`);
      if (/"(seed|stock|hands|hidden|token|sideBetsOf)":/.test(text) || text.includes(`:${g.seed},`)) fault('a secret is sent', `${room.code} ${text.slice(0, 200)}`);
      const view = (msg as { view: { history: unknown; mySideBet?: unknown } }).view;
      if (/"sideBets":\{/.test(JSON.stringify({ ...view, history: 0 }))) fault("somebody else's side bet is sent", room.code);
      if (JSON.stringify(view.mySideBet ?? null) !== JSON.stringify(g.sideBets?.[seat.id] ?? null)) fault('my side bet is wrong', room.code);
      for (const s of room.seats) if (text.includes(s.token)) fault('a key to a seat is sent', room.code);
    }
    return msg;
  };

  // ---- the rooms, after everything that happens ----
  const look = (what: string) => {
    const bad = (kind: string, room?: Room) => fault(kind, `${room?.code ?? ''} after ${what}: ${room ? JSON.stringify({ status: room.status, phase: room.game?.phase, host: room.hostId, seats: room.seats.map((s) => [s.id, s.bot ?? 'person', s.clients.size, s.standIn]) }) : ''}`);
    const keys = new Set<string>();
    for (const [code, r] of m.rooms) {
      if (r.code !== code) bad('a room under a wrong code', r);
      const people = r.seats.filter((s) => !s.bot);
      const there = r.seats.some((s) => s.clients.size > 0);
      if (there !== (r.emptySince === null)) bad('the time without anybody is wrong', r);
      if (people.length && !r.ranked && !people.some((s) => s.id === r.hostId)) bad('a room without a host', r);
      if (new Set(r.seats.map((s) => s.id)).size !== r.seats.length || r.seats.length > 12) bad('seats are wrong', r);
      if (r.chat.length > 100 || r.chat.some((e, i) => i > 0 && e.id !== r.chat[i - 1]!.id + 1)) bad('the chat has a gap or is too long', r);
      if ((r.status === 'inGame') !== (r.game !== null)) bad('in a game without a game', r);
      for (const s of r.seats) {
        keys.add(s.token);
        if (s.recentActionIds.length > 51 || (s.bot && s.clients.size)) bad('a seat keeps too much', r);
        if (s.clients.size > 0 !== (s.disconnectedAt === null) && !s.bot) bad('a seat is there and away', r);
        for (const c of s.clients) { const b = m.byClient.get(c); if (b?.code !== code || b.playerId !== s.id) bad('a line at a seat that is not its own', r); }
      }
      const g = r.game;
      if (!g) { if (r.cancelBot || r.nextRoundAt !== null) bad('a timer without a game', r); continue; }
      if (g.phase === 'roundOver') { if (r.nextRoundAt === null || !r.cancelNextRound) bad('nobody deals the next round', r); }
      else if (r.nextRoundAt !== null) bad('a round is dealt twice', r);
      if (MOVES.includes(g.phase)) {
        const actor = g.phase === 'returnSeal' ? g.pendingReturn!.winner : g.players[g.turnIndex]!.id;
        const s = r.seats.find((x) => x.id === actor);
        if (!s) bad('it is the turn of nobody', r);
        else if (there && (s.bot || s.standIn || s.clients.size === 0) && !r.cancelBot) bad('no bot is coming, and everybody waits', r);
        else if (!s.bot && !s.standIn && s.clients.size > 0 && r.cancelBot && !r.ranked) bad('a bot moves for somebody who is there', r);
      }
    }
    for (const [token, at] of m.byToken) if (!m.rooms.get(at.code)?.seats.some((s) => s.id === at.playerId && s.token === token)) fault("a key without a seat", `${at.code} after ${what}`);
    for (const at of m.byClient.values()) if (!m.rooms.get(at.code)?.seats.some((s) => s.id === at.playerId)) fault("a line without a seat", `${at.code} after ${what}`);
  };
  const wrap = <K extends 'handle' | 'disconnect' | 'sweep'>(k: K) => {
    const real = (m[k] as (...a: unknown[]) => void).bind(mgr);
    (m as unknown as Record<string, unknown>)[k] = (...a: unknown[]) => { real(...a); look(k === 'handle' ? String(a[1]).slice(0, 120) : k); };
  };
  wrap('handle'); wrap('disconnect'); wrap('sweep');
  const later = m.schedule;
  m.schedule = (fn, ms) => later(() => { fn(); look('a timer'); }, ms);
}
