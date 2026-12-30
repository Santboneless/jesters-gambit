// Finds the life totals of the story's bosses. How a battle goes doesn't depend on the life (only the Sorcerer's second one
// does), so the bots play every battle to its last round once, and then any two life totals can be tried on the same battles.
//
//   node tools/balance/bosslife.ts [fights=200] [boss ids] [difficulty=medium] [your life, e.g. 200,230,260]
//
// Prints, for each of your life totals, which life of the boss lets a medium bot win so many battles.
import { fileURLToPath } from 'node:url';
import { BOSSES, DIFFICULTIES, YOU_ID, applyAction, battleBot, battlePlayers, battleState, bossAt, cardsPlayedThisRound, chooseBotMove, createBattle, createRng, currentPlayerId, getPlayerView } from '@wizard/game-engine';
import type { Boss, BotLevel, GameState, Persona, RoundResult } from '@wizard/game-engine';

/** A battle to its very last round, whatever happens to anybody's life. `seats`: other bots than the battle's own, to compare them. */
export function wholeBattle(boss: Boss, you: BotLevel, seed: number, seats: Partial<Record<string, { level: BotLevel; persona: Persona }>> = {}): RoundResult[] {
  const rng = createRng(seed * 77 + 5);
  let s: GameState = createBattle(boss, 'You', seed, seed % battlePlayers(boss, 'You').length);
  const history: RoundResult[] = [];
  for (;;) {
    if (s.history.length) history.push(...s.history.splice(0));
    if (history.length >= boss.rounds) return history;
    if (s.phase === 'roundOver') {
      // What the Sorcerer brings along when he rises: as if it were always after half of the rounds.
      const extra = boss.rises && s.round >= boss.rounds / 2 - 1 ? boss.rises.modifiers : undefined;
      const r = applyAction(extra ? { ...s, config: { ...s.config, modifiers: { ...s.config.modifiers!, ...extra } } } : s, { type: 'startNextRound' });
      if (!r.ok) throw new Error(r.error.message);
      s = r.state;
      continue;
    }
    const id = currentPlayerId(s)!;
    const { level, persona } = seats[id] ?? (id === YOU_ID ? { level: you, persona: {} } : battleBot(boss, id));
    const r = applyAction(s, { ...chooseBotMove(getPlayerView(s, id), level, { rng, seen: cardsPlayedThisRound(s), persona })!, playerId: id });
    if (!r.ok) throw new Error(`${boss.id}: ${r.error.message}`);
    s = r.state;
  }
}
/** The share of these battles that you win with this much life on both sides. A draw is half a win. */
export function winsWith(boss: Boss, battles: readonly RoundResult[][], life: Boss['life']): number {
  const b = { ...boss, life };
  return battles.reduce((n, h) => { const { winner } = battleState(b, h); return n + (winner === 'you' ? 1 : winner ? 0 : 0.5); }, 0) / battles.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const fights = Number(process.argv[2] ?? 200);
  const only = process.argv[3]?.split(',');
  const difficulty = DIFFICULTIES.find((d) => d === process.argv[4]) ?? 'medium';
  const yours = process.argv[5]?.split(',').map(Number);
  for (const boss of BOSSES.map((b) => bossAt(b, difficulty))) {
    if (only?.[0] && !only.includes(boss.id)) continue;
    const [easy, medium] = (['easy', 'medium'] as const).map((l) => Array.from({ length: fights }, (_, i) => wholeBattle(boss, l, 1000 + i)));
    const show = (life: Boss['life']) => `${Math.round(100 * winsWith(boss, medium!, life))}% (${Math.round(100 * winsWith(boss, easy!, life))}%)`;
    console.log(`${boss.name}: ${boss.life.you} / ${boss.life.boss} → ${show(boss.life)}`);
    for (const you of yours ?? []) console.log(`  ${you}: ${[80, 95, 110, 125, 140, 155, 170, 185, 200, 215, 230, 260, 300].map((b) => `${b} ${show({ you, boss: b })}`).join(', ')}`);
  }
}
