// The achievements (D-131): which come by accident, which hardly ever? Bots of every strength play every mode to the end, and
// what they see goes through the code that awards them (`witness`), after every trick, round and game, as on the screen.
// Each game stands alone here (nothing was saved before it), so what takes several games (`modes`, `nine`, `sixteen`, `gold`,
// `hardway`, `revenge`, `found`) never comes: for those there is `node tools/balance/longway.ts`. `row` has a column of its own: how
// many games one player needs for ten in a row. OPEN=1: on the Road everything can be found that waits behind the four (D-177).
//
//   node tools/balance/achievements.ts [games=200] [mode, as a pattern] [level,level] [workers=4]
//
// The numbers: games in 1000 that bring it (a whole run on the Road). Against bots of medium strength, unless the name of the mode says otherwise.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import {
  ACHIEVEMENTS, BOSSES, DIFFICULTIES, ROAD_LEVELS, YOU_ID, achieved, applyAction, applyExtremeAction, battleBot, battleDuel, battlePlayers, battleStars, battleState, bossAt, cardsPlayedThisRound, chooseBotMove,
  chooseExtremeBotMove, createBattle, createConfig, createExtremeConfig, createExtremeGame, createGame, createRng, currentPlayerId, extremeCurrentPlayer, getExtremeView, getPlayerView, nextBattleRound,
  countGame, noStats, nothingYet, roadView, roundSeed, witness,
} from '@wizard/game-engine';
import type { AchievementId, BotLevel, ConfigOptions, GameState, Past, PlayerView, RoadLevel, Seen, Stats } from '@wizard/game-engine';
import { YOU, daysBefore, newDaily, nextStep, yourMove } from '../../apps/web/src/daily.ts';
import { battleOf, bossOf, fightId, runSeen } from '../../apps/web/src/road.ts';
import { newWeekly } from '../../apps/web/src/weekly.ts';
import { play as walk } from './road.ts';

const LEVELS: readonly BotLevel[] = ['easy', 'medium', 'hard'];
type Rules = Omit<ConfigOptions, 'playerCount' | 'firstDealer'>;
/** Looks at the table as it stands. */
type Look = (seen: Omit<Seen, 'id'>) => void;
type Mode = { name: string; play: (seed: number, level: BotLevel, look: Look) => void };

function free(name: string, count: number, rules: Rules = {}, others: BotLevel = 'medium'): Mode {
  return {
    name, play(seed, level, look) {
      const rng = createRng(roundSeed(seed, 5));
      const me = Math.floor(rng() * count);
      const players = Array.from({ length: count }, (_, i) => (i === me ? { id: YOU, name: 'You' } : { id: `bot${i}`, name: `B${i}`, bot: true as const }));
      let s = createGame({ players, config: createConfig({ ...rules, playerCount: count, firstDealer: Math.floor(rng() * count) }), seed });
      const bots = Array.from({ length: count - 1 }, () => others);
      for (;;) {
        look({ against: 'bots', bots, view: getPlayerView(s, YOU) });
        if (s.phase === 'gameOver') return;
        s = step(s, (id) => (id === YOU ? level : others), rng);
      }
    },
  };
}
function step(s: GameState, level: (id: string) => BotLevel, rng: () => number): GameState {
  const id = currentPlayerId(s);
  const r = applyAction(s, id ? { ...chooseBotMove(getPlayerView(s, id), level(id), { rng, seen: cardsPlayedThisRound(s) })!, playerId: id } : { type: 'startNextRound' });
  if (!r.ok) throw new Error(r.error.message);
  return r.state;
}

const sealed = (count: number): Mode => ({
  name: `Sealed Fate, ${count}`, play(seed, _, look) {
    const rng = createRng(roundSeed(seed, 5));
    let s = createExtremeGame({ players: Array.from({ length: count }, (_, i) => ({ id: i ? `bot${i}` : YOU, name: `P${i}` })), config: createExtremeConfig(count), seed });
    for (;;) {
      look({ against: 'bots', view: getExtremeView(s, YOU) });
      if (s.phase === 'gameOver') return;
      const id = extremeCurrentPlayer(s);
      const r = applyExtremeAction(s, id ? { ...chooseExtremeBotMove(getExtremeView(s, id), rng)!, playerId: id } : { type: 'startNextRound' });
      if (!r.ok) throw new Error(r.error.message);
      s = r.state;
    }
  },
});

const deal = (kind: 'daily' | 'weekly'): Mode => ({
  name: kind, play(seed, level, look) {
    const rng = createRng(roundSeed(seed, 5));
    let d = kind === 'daily' ? newDaily(daysBefore('2060-01-05', seed), 'You') : newWeekly(daysBefore('2060-01-05', 7 * seed), 'You');
    for (;;) {
      const over = d.game.phase === 'gameOver';
      look({ against: 'bots', view: getPlayerView(d.game, YOU) });
      if (over) return;
      const next = nextStep(d);
      if (next) { d = next; continue; }
      const r = yourMove(d, chooseBotMove(getPlayerView(d.game, YOU), level, { rng, seen: cardsPlayedThisRound(d.game) })!);
      if (!r.ok) throw new Error(r.error.message);
      d = r.daily;
    }
  },
});

/** As `BattleView` shows it (boss.tsx): over as soon as it is decided. */
const shown = (view: PlayerView, over: boolean, drawn: boolean): PlayerView => (over && view.phase !== 'playing' ? { ...view, phase: 'gameOver', duel: drawn ? view.duel : null } : view);

const story = (at: (typeof DIFFICULTIES)[number]): Mode[] => BOSSES.map((b) => ({
  name: `boss ${b.id}, ${at}`, play(seed, level, look) {
    const boss = bossAt(b, at);
    const rng = createRng(roundSeed(seed, 5));
    let s = createBattle(boss, 'You', seed, Math.floor(rng() * battlePlayers(boss, 'You').length));
    let drawn = false;
    for (;;) {
      let now = battleState(boss, s.history, drawn ? (s.duel?.winner ?? null) : null);
      if (now.draw && !drawn) { drawn = true; s = battleDuel(s); now = battleState(boss, s.history, null); }
      const over = now.winner !== null;
      look({ against: 'bosses', view: shown(getPlayerView(s, YOU_ID), over, drawn), battle: { boss: b.id, level: at, stars: over ? battleStars(now) : null, fight: now } });
      if (over) return;
      const id = currentPlayerId(s);
      const who = id && id !== YOU_ID ? battleBot(boss, id) : { level, persona: {} };
      const r = id ? applyAction(s, { ...chooseBotMove(getPlayerView(s, id), who.level, { rng, seen: cardsPlayedThisRound(s), persona: who.persona })!, playerId: id }) : nextBattleRound(boss, s);
      if (!r.ok) throw new Error(r.error.message);
      s = r.state;
    }
  },
}));

const road = (at: RoadLevel): Mode => ({
  name: `Road, ${at}`, play(seed, level, look) {
    walk({ player: { level, knows: level !== 'easy', wise: level !== 'easy' }, road: at, open: !!process.env['OPEN'] }, seed, (f) => {
      const b = battleOf(f);
      const over = b.winner !== null;
      look({
        against: 'bosses', view: shown(roadView(getPlayerView(f.game, YOU_ID), f.game, f.run.kit, f.spied), over, f.drawn),
        battle: { boss: bossOf(f.run)!.id, level: at === 'endless' ? 'challenge' : at, stars: over ? battleStars(b) : null, fight: b, run: runSeen(f) }, ...{ fight: fightId(f.run) },
      });
    });
  },
});

export const MODES: readonly Mode[] = [
  ...[3, 4, 5, 6, 7, 8, 10, 12].map((n) => free(`free, ${n}`, n)),
  free('free, 4 vs easy', 4, {}, 'easy'), free('free, 4 vs hard', 4, {}, 'hard'),
  free('free, 4, short (7 rounds)', 4, { rounds: 7 }), free('free, 3, first game (5 rounds)', 3, { rounds: 5 }, 'easy'),
  free("bids can't add up", 4, { forbidBidSumEqualsHandSize: true }), free('trump from the deck', 4, { trumpRule: 'standard' }),
  free('must follow', 4, { mayTrumpInsteadOfFollowing: false }), free('no colour after a Sorcerer', 4, { colourAfterWizardLead: false }),
  free('six colours', 4, { extraSuits: ['white', 'black'] }), free('small deck', 4, { cardsPerColour: 8 }), free('big deck', 4, { cardsPerColour: 20 }),
  free('half-blind', 4, { modifiers: { halfBlind: true } }), free('side bets', 4, { modifiers: { sideBets: true } }), free('sword', 4, { modifiers: { doubleEdge: true } }),
  free('sword, once', 4, { modifiers: { doubleEdge: true, doubleEdgeOnce: true } }), free('chaos', 4, { modifiers: { chaos: true } }), free('wheel', 4, { modifiers: { wild: true } }), free('three modes', 4, { modifiers: { sideBets: true, doubleEdge: true, wild: true } }), free('stacked', 4, { modifiers: { stacked: true } }),
  free('teams, 4', 4, { modifiers: { teams: true } }), free('teams, 6', 6, { modifiers: { teams: true } }),
  ...[3, 4, 5].map(sealed), deal('daily'), deal('weekly'), ...DIFFICULTIES.flatMap(story), ...ROAD_LEVELS.map(road),
];

const past = (stats: Stats = noStats()): Past => ({ stats, story: {}, streak: { now: 0, best: 0 }, days: [] });
type Row = { games: number; got: Partial<Record<AchievementId, number>>; /** The game in which ten bids in a row were there first; and how often that happened. */ career: number[] };

/** These games of one mode. */
function many(mode: Mode, level: BotLevel, games: number): Row {
  const row: Row = { games, got: {}, career: [] };
  let [stats, since] = [noStats(), 0];
  for (let g = 0; g < games; g++) {
    let a = nothingYet();
    let last: Omit<Seen, 'id'> | null = null;
    let key = '';
    mode.play(g + 1, level, (seen) => {
      // The screen looks when one of these has changed (achievements.tsx).
      const v = seen.view;
      const now = [v.phase, v.round, v.lastTrick?.cards.map((c) => c.card.id).join() ?? '', v.history.length, seen.battle?.stars, seen.battle?.run?.beaten, (seen as { fight?: string }).fight].join('|');
      if (now === key) return;
      key = now;
      last = seen;
      a = witness(a, { id: `g${g}`, ...seen }, past());
    });
    for (const id of achieved(a)) row.got[id] = (row.got[id] ?? 0) + 1;
    since++;
    const end = last! as Omit<Seen, 'id'>;
    if (end.view.kind !== 'extreme') stats = countGame(stats, { id: `g${g}`, against: end.against, you: end.view.you!, config: end.view.config, history: end.view.history, won: end.view.winner === end.view.you });
    if (stats.longestRow >= 10) { row.career.push(since); [stats, since] = [noStats(), 0]; }
  }
  return row;
}

if (!isMainThread) {
  parentPort!.on('message', ([i, level, games]: [number, BotLevel, number]) => parentPort!.postMessage(many(MODES[i]!, level, games)));
} else if (process.argv[1]?.endsWith('achievements.ts')) {
  const games = Number(process.argv[2] ?? 200);
  const filter = new RegExp(process.argv[3] ?? '.');
  const levels = (process.argv[4]?.split(',') ?? LEVELS) as BotLevel[];
  const jobs = MODES.flatMap((m, i) => (filter.test(m.name) ? levels.filter((l) => !(m.name.startsWith('Sealed') && l !== levels[0])).map((l) => [i, l] as const) : []));
  const done = new Map<string, Row>();
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(jobs.length, Number(process.argv[5] ?? 4)) }, () => new Promise<void>((finished, failed) => {
    const w = new Worker(new URL(import.meta.url));
    const give = () => { const job = jobs[next++]; if (job) w.postMessage([...job, games]); else void w.terminate().then(() => finished()); return job; };
    let job = give();
    w.on('error', failed);
    w.on('message', (row: Row) => { done.set(job!.join(), row); process.stderr.write(`${done.size}/${jobs.length} ${MODES[job![0]]!.name}, ${job![1]}\n`); job = give(); });
  })));
  const ids = ACHIEVEMENTS.map((a) => a.id);
  // With so many of them a list is easier to read than a table: LIST=1 shows, for every one, where it comes how often.
  if (process.env['LIST']) {
    for (const id of ids) {
      const where = jobs.map(([i, level]) => [`${MODES[i]!.name}${levels.length > 1 ? ` (${level})` : ''}`, Math.round((1000 * (done.get(`${i},${level}`)!.got[id] ?? 0)) / games)] as const).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
      console.log(`${id}: ${where.slice(0, 8).map(([name, n]) => `${name} ${n}`).join(', ') || '-'}`);
    }
    process.exit(0);
  }
  console.log(`| Mode | you | ${ids.join(' | ')} | games to ten in a row |\n|${'---|'.repeat(ids.length + 3)}`);
  for (const [i, level] of jobs) {
    const { got, career } = done.get(`${i},${level}`)!;
    console.log(`| ${MODES[i]!.name} | ${level} | ${ids.map((id) => (got[id] ? Math.round((1000 * got[id]) / games * 10) / 10 : '')).join(' | ')} | ${career.length ? (career.reduce((a, b) => a + b, 0) / career.length).toFixed(1) : ''} |`);
  }
}
