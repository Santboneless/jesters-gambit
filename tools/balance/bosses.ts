// Boss tuning: bots of each level stand in for the player and fight every boss, to set the life totals so that the
// bosses get harder one after another. A careful person plays somewhere between a medium and a hard bot.
//
//   node tools/balance/bosses.ts [fights=100] [boss id]
import { BOSSES, applyAction, battleBot, battlePlayers, battleStars, battleState, cardsPlayedThisRound, chooseBotMove, createBattle, createRng, currentPlayerId, getPlayerView, YOU_ID } from '@wizard/game-engine';
import type { Boss, BotLevel, GameState } from '@wizard/game-engine';

export function fight(boss: Boss, you: BotLevel, seed: number) {
  const rng = createRng(seed * 77 + 5);
  // The seats turn from fight to fight, as in the game.
  const players = battlePlayers(boss, 'You');
  const turn = seed % players.length;
  let s: GameState = createBattle(boss, 'You', seed, [...players.slice(turn), ...players.slice(0, turn)], (seed * 7) % players.length);
  const history: GameState['history'] = [];
  for (;;) {
    if (s.history.length) history.push(...s.history.splice(0));
    const b = battleState(boss, history);
    if (b.winner) return b;
    if (s.phase === 'roundOver') {
      const r = applyAction(s, { type: 'startNextRound' });
      if (!r.ok) throw new Error(r.error.message);
      s = r.state;
      continue;
    }
    const id = currentPlayerId(s)!;
    const seat = id === YOU_ID ? { level: you, persona: {} } : battleBot(boss, id);
    const move = chooseBotMove(getPlayerView(s, id), seat.level, { rng, seen: cardsPlayedThisRound(s), persona: seat.persona });
    const r = move && applyAction(s, { ...move, playerId: id });
    if (!r || !r.ok) throw new Error(`${boss.id}: illegal move ${JSON.stringify(move)} ${r && !r.ok ? r.error.message : ''}`);
    s = r.state;
  }
}

if (process.argv[1]?.endsWith('bosses.ts')) {
  const fights = Number(process.argv[2] ?? 100);
  console.log('| Boss | easy wins | medium wins | hard wins | rounds (med) | knock-outs (med) | stars when medium wins | hits per round you / boss |\n|---|---|---|---|---|---|---|---|');
  for (const boss of BOSSES) {
    if (process.argv[3] && !process.argv[3].split(',').includes(boss.id)) continue;
    const res = (['easy', 'medium', 'hard'] as const).map((l) => Array.from({ length: l === 'easy' ? Math.ceil(fights / 2) : fights }, (_, i) => fight(boss, l, 1000 + i)));
    const win = (r: (typeof res)[number]) => `${Math.round((100 * r.filter((b) => b.winner === 'you').length) / r.length)}%`;
    const m = res[1]!;
    const avg = (f: (b: (typeof m)[number]) => number, of = m) => of.reduce((a, b) => a + f(b), 0) / Math.max(1, of.length);
    const rounds = m.reduce((a, b) => a + b.blows.length, 0);
    console.log(`| ${boss.name} | ${win(res[0]!)} | ${win(m)} | ${win(res[2]!)} | ${avg((b) => b.blows.length).toFixed(1)} | ${Math.round(100 * avg((b) => (b.you === 0 || b.boss === 0 ? 1 : 0)))}% | ${avg(battleStars, m.filter((b) => b.winner === 'you')).toFixed(1)} | ${(m.reduce((a, b) => a + b.blows.reduce((x, y) => x + y.toBoss, 0), 0) / rounds).toFixed(0)} / ${(m.reduce((a, b) => a + b.blows.reduce((x, y) => x + y.toYou, 0), 0) / rounds).toFixed(0)} |`);
  }
}
