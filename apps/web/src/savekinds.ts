// The two kinds of games against bots that are kept (savegame.ts): free play and a battle of the story. The Solo page knows them
// too, to say what waits there, so nothing here is for the screen (D-107).
import {
  YOU_ID, applyAction, battleBot, battleDuel, battleState, bossAt, bossById, chooseBotMove, createBattle, createGame, currentPlayerId, getPlayerView, nextBattleRound,
} from '@wizard/game-engine';
import type { Action, Battle, Boss, BotLevel, Difficulty, GameConfig, GameState, Player, PlayerId, StoryBossId } from '@wizard/game-engine';
import { botDelay, turnKey } from '@wizard/shared-types';
import { botMove } from './daily.ts';
import type { Kind, Move, Table } from './savegame.ts';

const act = (g: GameState, id: PlayerId | null, move: Move) => applyAction(g, { ...move, ...(id === null ? {} : { playerId: id }) } as Action);
const quick = (g: GameState, id: PlayerId, rng: () => number) => chooseBotMove(getPlayerView(g, id), 'easy', { rng });

/** The rules as a whole (`config`), so whatever a game can be set up with is kept, also what comes later. */
export type FreeFrom = { players: readonly Player[]; levels: Readonly<Record<PlayerId, BotLevel>>; config: GameConfig; seed: number };
export type FreeTable = Table<FreeFrom, GameState>;
export const FREE: Kind<FreeFrom, GameState> = {
  key: 'jg-free',
  deal: ({ players, config, seed }) => createGame({ players: [...players], config, seed }),
  actor: currentPlayerId,
  over: (g) => g.phase === 'gameOver',
  apply: act,
  bot: (g, id, dice, from) => botMove(g, id, dice, from.levels[id] ?? 'medium'),
  quick,
  tried: 4, // the wheel turns from the second round on, the sword comes with the third
  place: turnKey,
  wait: botDelay,
};
/** Is there anything that would be lost? */
export const freeBegun = (g: GameState): boolean => g.round > 1 || g.bids[YOU_ID] != null;

export type BattleFrom = { boss: StoryBossId; level: Difficulty; name: string; dealer: number; seed: number };
/** `drawn`: you and the boss toss the coin for a draw (the card game may have a tie of its own: not that). */
export type Fight = { game: GameState; drawn: boolean };
export type BattleTable = Table<BattleFrom, Fight>;
/** As it plays at this difficulty. (Its names in the chosen theme are put on at the table.) */
export const bossOf = ({ boss, level }: BattleFrom): Boss => bossAt(bossById(boss), level);
export const battleOf = ({ game, drawn }: Fight, from: BattleFrom): Battle => battleState(bossOf(from), game.history, drawn ? (game.duel?.winner ?? null) : null);
export const BATTLE: Kind<BattleFrom, Fight> = {
  key: 'jg-story-battle',
  deal: (from) => ({ game: createBattle(bossOf(from), from.name, from.seed, from.dealer), drawn: false }),
  actor: ({ game }) => currentPlayerId(game),
  over: (s, from) => battleOf(s, from).winner !== null,
  apply(s, id, move, from) {
    const r = id === null && move.type === 'startNextRound' ? nextBattleRound(bossOf(from), s.game) : act(s.game, id, move);
    if (!r.ok) return r;
    const next = { ...s, game: r.state };
    // A draw: you and the boss toss the coin for it, at once.
    return { ok: true, state: !s.drawn && battleOf(next, from).draw ? { game: battleDuel(r.state), drawn: true } : next };
  },
  bot(s, id, dice, from) {
    const { level, persona } = battleBot(bossOf(from), id);
    return botMove(s.game, id, dice, level, persona);
  },
  quick: (s, id, rng) => quick(s.game, id, rng),
  tried: 4,
  more(from) {
    const { life, rounds, options, fierceFrom, drains, rises } = bossOf(from);
    return { life, rounds, options, fierceFrom, drains, rises };
  },
  place: (s, id) => turnKey(s.game, id),
  wait: (s) => botDelay(s.game),
};
export const battleBegun = (s: Fight): boolean => freeBegun(s.game);
