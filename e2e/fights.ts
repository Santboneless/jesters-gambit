// A battle of the story, played to any moment by bots, and how it is written down so that a page loaded with it goes straight to
// its table (savegame.ts). fights.spec.ts uses it, and tools/look/fights.mts, which looks at every boss in every window.
import { YOU_ID, cardsPlayedThisRound, chooseBotMove, createRng, currentPlayerId, getPlayerView } from '@wizard/game-engine';
import type { Difficulty, GameState, StoryBossId } from '@wizard/game-engine';
import { BATTLE, battleOf } from '../apps/web/src/savekinds.ts';
import type { BattleTable } from '../apps/web/src/savekinds.ts';
import { begin, isOver, nextStep, write, yourMove } from '../apps/web/src/savegame.ts';
import type { Move } from '../apps/web/src/savegame.ts';

export type Stop = (t: BattleTable) => boolean;
export const yours = (g: GameState): boolean => currentPlayerId(g) === YOU_ID;
/** `before`: as it stood before your last move, and the card you played then. A battle that is over isn't kept, so its end has to be played in the page. */
export type Played = { table: BattleTable; before: { table: BattleTable; card: string | null } | null };
/** `well`: you play as a hard bot would, or else you bid everything and play the first card. */
export function battleAt(boss: StoryBossId, stop: Stop, { level = 'medium', seed = 5, well = true, name = 'Ana', dealer = 1 }: { level?: Difficulty; seed?: number; well?: boolean; name?: string; dealer?: number } = {}): Played | null {
  let before: Played['before'] = null;
  let t = begin(BATTLE, { boss, level, name, dealer, seed });
  while (!stop(t)) {
    if (isOver(BATTLE, t)) return null;
    const next = nextStep(BATTLE, t);
    if (next) { t = next; continue; }
    const g = t.state.game;
    const v = getPlayerView(g, YOU_ID);
    const most = v.tricks ?? v.handSize;
    const mine: Move | null = !well && g.phase === 'bidding' ? { type: 'bid', bid: most } as Move : !well && g.phase === 'playing' ? { type: 'play', cardId: v.legalCardIds[0] } as Move
      : chooseBotMove(v, 'hard', { rng: createRng(g.round * 31 + v.hand.length), seen: cardsPlayedThisRound(g) });
    let r = yourMove(BATTLE, t, mine!);
    if (!r.ok && g.phase === 'bidding') r = yourMove(BATTLE, t, { type: 'bid', bid: most - 1 } as Move);
    if (!r.ok) throw new Error(r.error.message);
    before = { table: t, card: g.phase === 'playing' ? (r.table.moves.at(-1) as unknown as { cardId: string }).cardId : null };
    t = r.table;
  }
  return { table: t, before };
}
/** The first of many battles that comes to this. */
export function findBattle(boss: StoryBossId, stop: Stop, more: Parameters<typeof battleAt>[2] = {}, tries = 60): Played {
  for (let seed = 1; seed <= tries; seed++) { const t = battleAt(boss, stop, { ...more, seed }); if (t) return t; }
  throw new Error(`${boss}: it never came to that`);
}
/** What the browser remembers: the battle, and that this tab sits at its table. */
export const stored = (t: BattleTable): { local: Record<string, string>; tab: Record<string, string> } => ({ local: { [BATTLE.key]: write(BATTLE, t) }, tab: { [`${BATTLE.key}-sat`]: t.id } });

const g = (t: BattleTable) => t.state.game;
export const fightOf = (t: BattleTable) => battleOf(t.state, t.from);
/** Between two rounds, and nothing is decided. */
export const between: Stop = (t) => g(t).phase === 'roundOver' && !fightOf(t).winner && !fightOf(t).draw;
export const MOMENTS: Record<string, Stop> = {
  bid: (t) => g(t).round === 4 && g(t).phase === 'bidding' && yours(g(t)),
  play: (t) => g(t).round === 4 && g(t).phase === 'playing' && yours(g(t)) && g(t).completedTricks.length > 0,
  // Everybody's card is on the table but yours.
  full: (t) => g(t).round === Math.min(7, g(t).config.rounds) && g(t).phase === 'playing' && yours(g(t)) && g(t).currentTrick.length >= g(t).players.length * (g(t).config.modifiers?.stacked ? 2 : 1) - 1,
  bidlast: (t) => g(t).round === Math.min(7, g(t).config.rounds) && g(t).phase === 'bidding' && yours(g(t)),
  round: (t) => between(t) && g(t).round === 3,
  both: (t) => between(t) && fightOf(t).blows.at(-1)!.toYou > 0 && fightOf(t).blows.at(-1)!.toBoss > 0,
  rule: (t) => { const b = fightOf(t).blows.at(-1); return between(t) && !!b && !!(b.bounced || b.stomped || b.shamed || b.healed); },
  won: (t) => fightOf(t).winner === 'you',
  lost: (t) => fightOf(t).winner === 'boss',
};
