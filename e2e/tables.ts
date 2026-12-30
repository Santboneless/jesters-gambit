// Any moment of a game on the screen at once (TEST-31): the states are made here by the rules, turned into what one player may see
// (`getPlayerView`) and handed to the page as if a server had sent them. No game has to be played, no bot thinks, nothing times
// out: a table of twelve in the seventh trick takes a quarter of a second. tables.spec.ts uses it, and tools/look/tables.mts,
// which looks at every mode, every number of players and every window.
import type { Page } from '@playwright/test';
import { applyAction, applyExtremeAction, chooseBotMove, chooseExtremeBotMove, createConfig, createExtremeConfig, createExtremeGame, createGame, createRng, currentPlayerId, extremeCurrentPlayer, getExtremeView, getPlayerView, withDuel } from '@wizard/game-engine';
import type { Action, ConfigOptions, ExtremeAction, ExtremeState, GameState, Modifiers } from '@wizard/game-engine';
import { DEFAULT_SETTINGS } from '@wizard/shared-types';
import type { ServerMessage } from '@wizard/shared-types';

export type AnyState = GameState | ExtremeState;
export type Moment = { name: string; state: AnyState };

/** Bots' names as they are, and one that is as long as a name can be. */
const NAMES = ['Ana', 'Nell the Necromancer', 'Brother Ambrose', 'Maximiliane-Wilhelmi', 'Crusader Cole', 'Queen Maud', 'Dora', 'Emil the Unready', 'Fay', 'Gus', 'Hanna', 'Ivo'];
const seats = (n: number) => NAMES.slice(0, n).map((name, i) => ({ id: `p${i}`, name }));
export const YOU = 'p0';
const must = <T>(r: { ok: true; state: T } | { ok: false; error: { message: string } }): T => { if (!r.ok) throw new Error(r.error.message); return r.state; };

/** What somebody does here: like a medium bot, but with a side bet and with the sword wherever that is possible, because they take room. */
export function step(s: GameState): GameState {
  const id = currentPlayerId(s)!;
  if (s.phase === 'roundOver') return must(applyAction(s, { type: 'startNextRound' }));
  if (s.phase === 'duel') return must(applyAction(s, { type: 'callCoin', playerId: id, side: 'crown' }));
  if (s.phase === 'chooseTrump') return must(applyAction(s, { type: 'chooseTrump', playerId: id, suit: 'diamonds' }));
  const at = s.players.findIndex((p) => p.id === id);
  const next = s.players[(at + 1) % s.players.length]!.id;
  if (s.phase === 'adjustBids') for (const delta of [1, -1]) {
    const r = applyAction(s, { type: 'adjustBid', playerId: id, target: next, delta });
    if (r.ok) return r.state;
  }
  const move = chooseBotMove(getPlayerView(s, id), 'medium', { rng: createRng(s.round * 97 + at) })!;
  if (move.type !== 'bid') return must(applyAction(s, { ...move, playerId: id } as Action));
  const r = applyAction(s, { type: 'bid', playerId: id, bid: move.bid, sideBet: { target: next, tricks: 1 } });
  return r.ok ? r.state : must(applyAction(s, { type: 'bid', playerId: id, bid: move.bid }));
}
export function until(s: GameState, done: (s: GameState) => boolean): GameState {
  for (let i = 0; !done(s); i++) {
    if (i > 20_000 || s.phase === 'gameOver') throw new Error('it never came to that');
    s = step(s);
  }
  return s;
}

export type Table = Omit<ConfigOptions, 'playerCount' | 'modifiers'> & { modifiers?: Partial<Modifiers>; seed?: number };
export const newGame = (players: number, { seed = 7, ...options }: Table = {}): GameState => createGame({ players: seats(players), config: createConfig({ playerCount: players, ...options }), seed });

/** The moments of this round, from trump to the results, as Ana sees them. */
export function moments(game: GameState, round: number): Moment[] {
  const all: Moment[] = [];
  const add = (name: string, state: GameState) => { all.push({ name, state }); };
  let s = until(game, (x) => x.round === round);
  const mine = (x: GameState) => currentPlayerId(x) === YOU;
  if (s.phase === 'chooseTrump') { add(mine(s) ? 'trump' : 'trump-wait', s); s = until(s, (x) => x.phase === 'bidding'); }
  if (!mine(s)) add('bid-wait', s);
  s = until(s, (x) => x.bids[YOU] === null && mine(x));
  add('bid', s);
  s = until(s, (x) => x.phase !== 'bidding');
  if (s.phase === 'adjustBids') {
    add('sword-wait', s);
    s = until(s, (x) => x.phase !== 'adjustBids' || mine(x));
    if (s.phase === 'adjustBids') add('sword', s);
    s = until(s, (x) => x.phase !== 'adjustBids');
  }
  add('lead', s);
  // Every number of cards on the table, and both: your turn and not.
  const seen = new Set<string>();
  while (s.phase === 'playing') {
    const k = s.currentTrick.length;
    const what = `${k}-cards${mine(s) ? '-you' : ''}`;
    if (k && !seen.has(what)) { seen.add(what); add(what, s); }
    if (!k && s.completedTricks.length && !seen.has('trick')) { seen.add('trick'); add('trick', s); }
    s = step(s);
  }
  if (s.phase === 'roundOver') add('results', s);
  return all;
}
/** The last round's results, the coin (between two, and between all) and the end of the game. */
export function ends(game: GameState): Moment[] {
  let s = game;
  while (s.phase !== 'gameOver' && s.phase !== 'duel') s = step(s);
  const tie = (n: number): GameState => {
    const t = structuredClone(s);
    const tied = t.players.slice(0, n).map((p) => p.id);
    for (const p of t.players) t.scores[p.id] = t.history.at(-1)!.totals[p.id] = tied.includes(p.id) ? 60 : 10;
    return withDuel(t, tied);
  };
  const over = until(s.phase === 'gameOver' ? tie(2) : s, (x) => x.phase !== 'duel');
  return [...(game.config.modifiers?.teams ? [] : [{ name: 'coin-2', state: tie(2) }]), { name: 'coin-all', state: tie(s.players.length) }, { name: 'over', state: s.phase === 'gameOver' ? s : over }];
}

/** The same for Sealed Fate. */
export function fateMoments(players: number, round: number): Moment[] {
  let s = createExtremeGame({ players: seats(players), config: createExtremeConfig(players), seed: 3 });
  const go = () => {
    if (s.phase === 'roundOver') { s = must(applyExtremeAction(s, { type: 'startNextRound' })); return; }
    const id = extremeCurrentPlayer(s)!;
    s = must(applyExtremeAction(s, { ...chooseExtremeBotMove(getExtremeView(s, id), createRng(s.round * 31 + Object.values(s.hands).flat().length))!, playerId: id } as ExtremeAction));
  };
  while (s.round < round) go();
  const all: Moment[] = [];
  const seen = new Set<string>();
  while (s.phase !== 'roundOver' && s.phase !== 'gameOver') {
    const you = extremeCurrentPlayer(s) === YOU ? '-you' : '';
    const what = `${s.phase === 'playing' ? `${s.currentTrick.length}-cards` : s.phase}${you}`;
    if (!seen.has(what)) { seen.add(what); all.push({ name: what, state: s }); }
    go();
  }
  all.push({ name: s.phase === 'gameOver' ? 'over' : 'results', state: s });
  return all;
}

/** Instead of a line to the server: `__push` says what the server says. */
export async function installPretended(page: Page): Promise<void> {
  await page.addInitScript(() => {
    class Line extends EventTarget {
      static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
      readyState = 0;
      onopen: (() => void) | null = null;
      onmessage: ((e: { data: string }) => void) | null = null;
      onclose: (() => void) | null = null;
      constructor() {
        super();
        (window as unknown as { __push: unknown }).__push = (all: unknown[]) => { for (const m of all) this.onmessage?.({ data: JSON.stringify(m) }); };
        Promise.resolve().then(() => { this.readyState = 1; this.onopen?.(); });
        // Without a word from the server for 75 seconds (two, with SKIP) the page would think that the line is dead.
        setInterval(() => { if (this.readyState === 1) this.onmessage?.({ data: '{"t":"ping"}' }); }, 10_000);
      }
      send() { /* nobody listens */ }
      close() { this.readyState = 3; }
    }
    (window as unknown as { WebSocket: unknown }).WebSocket = Line;
  });
}
const isFate = (s: AnyState): s is ExtremeState => 'kind' in s;

/** Shows this moment. `fresh`: the table is laid anew, as after a reload; without it the game goes on from what is there. `away`: these people have lost their line. */
export async function show(page: Page, state: AnyState, { fresh = true, bots = true, you = YOU, away = [] as readonly string[] } = {}): Promise<void> {
  const room: ServerMessage = { t: 'room', room: {
    code: 'LOOK', status: 'inGame', settings: { ...DEFAULT_SETTINGS, game: isFate(state) ? 'extreme' : 'classic' },
    players: state.players.map((p, i) => ({ id: p.id, name: p.name, connected: !away.includes(p.id), isHost: !i, bot: i && bots ? 'medium' : null, standIn: false, ready: true, nameTaken: false })),
  } };
  const game: ServerMessage = { t: 'game', view: isFate(state) ? getExtremeView(state, you) : getPlayerView(state, you), gameId: 'look', step: String(Math.random()), ...(state.phase === 'roundOver' ? { nextRoundInMs: 6000 } : {}) };
  await page.waitForFunction(() => '__push' in window); // the page has called its server
  await page.evaluate(async ([fresh, msgs]) => {
    const push = (window as unknown as { __push: (m: readonly unknown[]) => void }).__push;
    if (fresh) {
      push([{ t: 'game', view: null }]);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    push(msgs);
  }, [fresh, [{ t: 'joined', code: 'LOOK', playerId: you, token: 't' } satisfies ServerMessage, room, game]] as const);
  await settle(page);
}

/** Until the table stands still: the trump card is in its chip, the words of a new round are gone, and nothing has moved for four frames. */
export async function settle(page: Page): Promise<void> {
  await page.waitForFunction(() => document.querySelector('.table.game') && !document.querySelector('.herald, .trump-reveal, .trump-spot.waiting, .dealing, .deal-back'), null, { polling: 'raf', timeout: 20_000 });
  await page.evaluate(async () => {
    await document.fonts.ready;
    const where = () => [...document.querySelectorAll('.arena, .topbar > *, .seat, .trick figure, .action-main, .overlay-panel, .hand .cardbtn, .prompt button, .coin-half li')].map((e) => Object.values(e.getBoundingClientRect().toJSON()).join()).join('|');
    for (let same = 0, last = '', i = 0; same < 4 && i < 200; i++) {
      await new Promise(requestAnimationFrame);
      const now = where();
      same = now === last ? same + 1 : 0;
      last = now;
    }
  });
}
