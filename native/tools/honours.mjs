// The achievements (D-131), the days in a row and the shared text (D-130), and the trick that decided a game (D-136) for
// parity.mjs: games of the web version looked at after every move, with all kinds of things saved before, and damaged saves.
// Tests/HonoursTests.cs looks at the same in C#, and has to find the same everywhere.
import { ACHIEVEMENTS, BOSSES, FOUND, DIFFICULTIES, EXTRA_MODES, KEEPSAKE_IDS, ROADS, ROAD_LEVELS, achieved, applyAction, applyExtremeAction, battleBot, battleDuel, battleStars, battleState, bossAt, catchUp, chooseBotMove, chooseExtremeBotMove, countGame, createBattle, createConfig, createExtremeConfig, createExtremeGame, createGame, createRng, currentPlayerId, extremeCurrentPlayer, gameWinner, getExtremeView, getPlayerView, nextBattleRound, nothingYet, readAchieved, readStats, roundSeed, turningPoint, wayTo, witness } from '../../packages/game-engine/src/index.ts';
import { YOU, localDay, newDaily, nextStep, readDays, resultOf, withGame, yourMove } from '../../apps/web/src/daily.ts';
import { coversFor } from '../../apps/web/src/coverlist.ts';
import { remember } from '../../apps/web/src/decided.ts';
import { shareText } from '../../apps/web/src/sharetext.ts';
import { readPlayed, streakOn, streakText, withDays } from '../../apps/web/src/streak.ts';

const IDS = ACHIEVEMENTS.map((a) => a.id);
/** What only a fight on the Road can prove. */
export const ON_THE_ROAD = ['single', 'norest', 'noshield', 'candle', 'coinsave', 'coinloss', 'times', 'thousand', 'alike', 'found'];
const MODES = Object.keys(EXTRA_MODES);
/** All there is to know about what somebody has. */
const all = (a, past) => `${JSON.stringify(a)}|${IDS.map((id) => { const w = wayTo(id, a, past); return w ? `${w.done}/${w.of}${w.left ? w.left.join() : ''}` : ''; }).join(';')}`;

/** Lines for games.txt: `H`, and what was looked at as JSON. `tools`: hash and moveCode of parity.mjs. */
export function* honourLines({ hash, moveCode }, games = 420) {
  const dice = createRng(131);
  const any = (n) => Math.floor(dice() * n);
  const maybe = (p) => dice() < p;
  const line = (x) => `H ${JSON.stringify(x)}`;
  const earned = new Map(IDS.map((id) => [id, 0]));
  const kinds = { point: 0, saves: 0, breaks: 0, blameless: 0, teams: 0, none: 0 };

  /** What was saved before this game, sometimes nothing. Only what makes sense: what is damaged comes below. */
  function before() {
    const none = maybe(0.3);
    const row = none ? 0 : any(13);
    const tally = () => { const made = Array.from({ length: any(8) }, () => [any(2), 1 + any(3)]); const n = any(3); return { games: n, wins: any(n + 1), bids: made, bestRound: null, bestGame: null }; };
    const stats = JSON.stringify(none ? null : { ...(maybe(0.5) ? { bots: tally(), people: maybe(0.3) ? tally() : null, bosses: tally() } : {}), row, longestRow: row + any(2) });
    const most = maybe(0.3) ? 1 : 0.4; // all of them, or some
    const hard = most === 1 && maybe(0.5); // each of them on Hard as well
    const story = none ? {} : Object.fromEntries(BOSSES.filter((b) => !b.secret && maybe(most)).map((b) => [b.id, { stars: { ...Object.fromEntries(DIFFICULTIES.filter(() => maybe(0.5)).map((d) => [d, any(4)])), ...(hard ? { hard: 1 + any(3) } : {}) }, losses: any(9) }]));
    const best = none ? 0 : any(9);
    return { stats, story, streak: { now: any(best + 1), best }, days: none ? [] : Array.from({ length: any(3) }, () => ({ hits: any(5), rounds: 4 })), run: none ? 0 : any(11), walked: none ? [] : DIFFICULTIES.filter(() => maybe(0.15)), best: none ? {} : Object.fromEntries(ROAD_LEVELS.filter(() => maybe(0.3)).map((l) => [l, { bosses: any(25), points: any(14000) }])) };
  }
  const have = () => (maybe(0.6) ? nothingYet() : { have: Object.fromEntries(IDS.filter(() => maybe(0.2)).map((id) => [id, maybe(0.5) ? '' : 'older'])), modes: MODES.filter(() => maybe(0.75)), found: KEEPSAKE_IDS.filter(() => maybe(0.4)) });
  const read = (p) => ({ ...p, stats: readStats(p.stats) });

  /** One game from its first card to its last. `who`: a battle of the story against this boss, played as well as the recorder can. */
  function play(g, who = null, betting = false) {
    const boss = who ?? (g % 4 === 3 ? BOSSES[any(BOSSES.length)] : null);
    const level = who ? any(2) : any(4);
    const dealer = any(boss ? 4 : 3);
    const seed = any(2 ** 32);
    const n = maybe(0.1) ? 7 + any(2) : 3 + any(4);
    const m = { halfBlind: maybe(0.15), teams: n % 2 === 0 && maybe(0.25), sideBets: maybe(0.3), doubleEdge: maybe(0.15), doubleEdgeOnce: false, chaos: maybe(0.1), wild: maybe(0.25) };
    // Few cards make tricks full of Sorcerers or Jesters; many cards are needed for some bids.
    const few = !betting && maybe(0.35);
    if (betting) m.sideBets = true;
    const hands = few ? (n === 3 ? [9, 8, 9, 7] : [1 + any(3), 2, 1 + any(3), 2]) : betting ? [4, 5, 6, 5, 4, 6, 5, 6].map((c) => (n > 6 ? c - 1 : c)) : g % 5 === 0 && n < 7 ? [8, 6, 8].slice(any(2)) : Array.from({ length: 2 + any(5) }, () => 1 + any(6));
    const cards = few ? 5 : undefined;
    const bits = (m.halfBlind ? 1 : 0) | (m.teams ? 2 : 0) | (m.sideBets ? 4 : 0) | (m.doubleEdge ? 8 : 0) | (m.chaos ? 32 : 0) | (m.wild ? 64 : 0);
    let s = boss ? createBattle(bossAt(boss, DIFFICULTIES[level]), 'Ana', seed, dealer) : createGame({ players: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` })), config: createConfig({ playerCount: n, hands, modifiers: m, firstDealer: dealer, ...(cards ? { cardsPerColour: cards } : {}) }), seed });
    const you = boss ? 'you' : `p${any(n)}`;
    const against = boss ? 'bosses' : maybe(0.25) ? 'people' : 'bots';
    const bots = !boss && against === 'bots' && maybe(0.9) ? Array.from({ length: n - 1 }, () => (g % 2 ? 'hard' : ['easy', 'medium', 'hard'][any(3)])) : undefined;
    const botRounds = against === 'people' && maybe(0.4) ? [1 + any(4), 1 + any(6)] : undefined;
    const run = boss && !who && maybe(0.5) ? any(ROADS[DIFFICULTIES[level]].bosses) : null;
    const was = before();
    const past = read(was);
    let a = have();
    const kept = JSON.stringify(a);
    const mine = new Map();
    const steps = [];
    let drawn = false;
    for (let step = 0; ; step++) {
      const battle = boss ? battleState(bossAt(boss, DIFFICULTIES[level]), s.history, drawn ? (s.duel?.winner ?? null) : null) : null;
      const over = battle ? battle.winner !== null : s.phase === 'gameOver';
      const view = getPlayerView(s, you);
      const stars = battle && (over ? battleStars(battle) : null);
      const seen = {
        id: `g${g}`, against, view, ...(bots ? { bots } : {}), ...(botRounds ? { botRounds } : {}), 
        ...(battle ? { battle: { boss: boss.id, level: DIFFICULTIES[level], stars, ...(run === null ? { fight: battle } : { run: { beaten: run + (stars ? 1 : 0), life: battle.you } }) } } : {}),
      };
      const next = witness(a, seen, past);
      if (witness(next, seen, past) !== next) throw new Error(`game ${g}: looking twice adds something`);
      a = next;
      steps.push(hash(all(a, past)));
      past.stats = countGame(past.stats, { id: `g${g}`, against, you, config: s.config, history: s.history, won: over ? (battle ? battle.winner === 'you' : view.players.find((p) => p.id === you).team !== null ? view.winnerTeam === view.players.find((p) => p.id === you).team : gameWinner(s) === you) : null, ...(botRounds ? { botRounds } : {}) });
      if (g % 9 !== 8 || step % 7) remember(mine, view); // sometimes a trick is missed
      if (battle?.draw && !drawn) { drawn = true; s = battleDuel(s); steps.push('d'); continue; }
      if (over) break;
      if (s.phase === 'roundOver') {
        const r = boss ? nextBattleRound(bossAt(boss, DIFFICULTIES[level]), s) : applyAction(s, { type: 'startNextRound' });
        if (!r.ok) throw new Error(r.error.message);
        s = r.state;
        steps.push('n');
        continue;
      }
      const id = currentPlayerId(s);
      const v = getPlayerView(s, id);
      const jesters = s.phase === 'playing' ? s.hands[id].filter((c) => c.kind === 'jester') : [];
      const persona = boss && id !== 'you' ? battleBot(boss, id) : { level: 'easy' };
      const move = jesters.length && s.currentTrick.every((p) => p.card.kind === 'jester') && maybe(0.8) ? { type: 'play', cardId: jesters[0].id }
        : chooseBotMove(v, (who && id === 'you') || (betting && id === you) ? 'hard' : persona.level === 'hard' ? 'medium' : persona.level, { rng: dice, ...(persona.persona ? { persona: persona.persona } : {}) });
      steps.push(moveCode(s, move));
      const r = applyAction(s, { ...move, playerId: id });
      if (!r.ok) throw new Error(r.error.message);
      s = r.state;
    }
    const brought = achieved(a, `g${g}:${you}`);
    const point = boss ? null : turningPoint(getPlayerView(s, you), [...mine.values()]);
    const seat = (id) => s.players.findIndex((p) => p.id === id);
    if (!boss) {
      if (!point) kinds.none++; else { kinds.point++; kinds[point.how]++; if (!point.by) kinds.blameless++; if (m.teams) kinds.teams++; }
    }
    return { brought, text: line({
      k: 'game', g, ...(boss ? { boss: boss.id, level } : { n, bits, hands, cards: cards ?? null }), dealer, seed, you: seat(you), against: ['bots', 'people', 'bosses'].indexOf(against), bots: bots?.map((l) => ['easy', 'medium', 'hard'].indexOf(l)) ?? null, botRounds: botRounds ?? null,
      run, past: was, have: kept, steps: steps.join(' '), point: point && [point.round, point.trick, seat(point.bidder), point.how === 'saves' ? 1 : 0, point.by === null ? null : seat(point.by), point.card?.id ?? null, seat(point.instead)].join(),
    }) };
  }
  const count = (brought) => { for (const id of brought) earned.set(id, earned.get(id) + 1); };
  for (let g = 0; g < games; g++) { const { brought, text } = play(g); count(brought); yield text; }
  // What so few games hardly ever bring: battles until one does, and only that one is written down.
  let g = games;
  for (const [id, boss] of [['broth', 'witch'], ['heads', 'hydra'], ['fire', 'dragon'], ['sword', 'crusader'], ['mates', 'demon'], ['guests', 'king'], ['dry', 'lich'], ['encore', 'wizard'], ['secret', 'wizard'], ['hundred', 'jester'], ['promise', 'goblin'], ['quick', 'goblin'], ['thread', 'dragon'], ['revenge', 'goblin'], ['hardway', 'goblin'], ['bets', null]]) {
    for (let tries = 0; !earned.get(id); tries++) {
      if (tries > 300) throw new Error(`300 battles against ${boss} do not bring ${id}`);
      const { brought, text } = play(++g, BOSSES.find((b) => b.id === boss), !boss);
      if (brought.includes(id)) { count(brought); yield text; }
    }
  }

  // Sealed Fate has a table of its own: what counts of it, after every round.
  for (let g = 0; g < 12; g++) {
    const n = 3 + g % 2;
    let s = createExtremeGame({ players: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` })), config: createExtremeConfig(n), seed: any(2 ** 32) });
    const against = maybe(0.4) ? 'people' : 'bots';
    const botRounds = maybe(0.2) ? [1 + any(n)] : undefined;
    const was = before();
    const past = read(was);
    let a = have();
    const kept = JSON.stringify(a);
    const looks = [];
    for (;;) {
      const id = extremeCurrentPlayer(s);
      if (id === null) {
        const view = getExtremeView(s, 'p0');
        a = witness(a, { id: `s${g}`, against, view, ...(botRounds ? { botRounds } : {}) }, past);
        looks.push({ ended: s.phase === 'gameOver', winner: view.winners.includes('p0'), rounds: s.history.map((r) => [r.round, r.magician === 'p0' ? 1 : 0, Object.values(r.predicted.p0?.colours ?? {}).reduce((x, y) => x + y, 0), r.penalty.p0]), is: hash(all(a, past)) });
      }
      if (s.phase === 'gameOver') break;
      const r = applyExtremeAction(s, id === null ? { type: 'startNextRound' } : { ...chooseExtremeBotMove(getExtremeView(s, id), dice), playerId: id });
      if (!r.ok) throw new Error(r.error.message);
      s = r.state;
    }
    for (const id of achieved(a, `s${g}:p0`)) earned.set(id, earned.get(id) + 1);
    yield line({ k: 'sealed', g, against: against === 'people' ? 1 : 0, botRounds: botRounds ?? null, past: was, have: kept, looks });
  }
  // (What only a fight on the Road brings is compared there: road.mjs.)
  const never = [...earned].filter(([id, count]) => !count && !ON_THE_ROAD.includes(id) && !FOUND.includes(id)).map(([id]) => id);
  if (never.length || Object.values(kinds).some((count) => !count)) throw new Error(`not everything was seen: ${never.join()} ${JSON.stringify(kinds)}`);

  // What was kept, whole and damaged.
  const some = JSON.stringify({ have: { start: '', zero: 'mabc-1', dragon: 'later', 12: 'x', 3: '' }, modes: ['wild', 'chaos', 'unknown'] });
  const bad = [null, '', '{', 'null', '7', '"x"', '[]', '{}', '{"have":[]}', '{"have":["start"]}', '{"have":"start"}', '{"have":null,"modes":null}', '{"have":{"start":1,"win":null,"boss":["x"],"nine":"y"}}', '{"modes":{"0":"wild"}}', '{"modes":["extreme",3,null,"halfBlind","halfBlind"]}',
    '{"have":{"win":"a","start":"b","win":"c"}}', '{"have":{"win":"a","win":3}}', '{"have":{"07":"a","7":"b","-1":"c","1.5":"d","4294967295":"e","4294967294":"f","0":"g"}}', some, `${some} `, `\uFEFF${some}`, `${some}x`, '{"have":{"st\\u0061rt":"\\u0061\\n\\"<é"}}', '{"have":{"":""},"modes":[""],"more":1}', '{"have":{"friends":"g1","week":""},"found":["coin","spoon",3,"stone","coin"]}'];
  for (let i = 0; i < 300; i++) { const at = any(some.length); bad.push(some.slice(0, at) + (maybe(0.4) ? '' : '"{}[],:0123-.e x'[any(16)]) + some.slice(at + (maybe(0.5) ? 1 : 0))); }
  for (const raw of bad) {
    const was = before();
    const a = readAchieved(raw);
    const next = catchUp(a, read(was));
    yield line({ k: 'text', raw, past: was, is: hash(`${JSON.stringify(a)}|${all(next, read(was))}|${achieved(next, '').join()}|${achieved(a).join()}`) });
    const bosses = Object.entries(was.story).filter(([, b]) => Object.values(b.stars).some((x) => x > 0)).map(([id]) => id);
    const had = [...achieved(next), ...['daily', 'week', 'friends'].filter(() => maybe(0.2))];
    yield line({ k: 'covers', have: had, bosses, is: coversFor(new Set(had), new Set(bosses)).map((c) => c.id).join() });
  }

  // Days in a row: stretches that touch and overlap, and damaged ones.
  const day = (i) => localDay(new Date(2026, 11, 1 + i, 12));
  const odd = ['{"2026-12-24":3}', '{"2026-12-24":0,"2026-12-25":-1,"2026-12-26":1.5,"2026-12-27":"2","2026-12-28":2.0,"2026-12-29":1e2}', '{"2026-02-30":5,"2026-13-01":1,"26-12-01":1,"2026-12-1":2,"today":9,"":1}', '{"2026-12-01":40000,"2027-01-01":40001}', '{"2026-12-24":3,"2026-12-24":null}', '{"2026-12-24":null,"2026-12-24":2}', '', '{', '[]', '[3]', 'null', '7', '{"2028-02-29":1,"2028-03-01":1}'];
  for (let i = 0; i < 160; i++) {
    const raw = i < odd.length ? odd[i] : JSON.stringify(Object.fromEntries(Array.from({ length: any(5) }, () => [day(any(40)), 1 + any(6)])));
    const days = JSON.stringify(Object.fromEntries(Array.from({ length: any(6) }, () => [day(any(40)), { moves: [1], steps: 1, ...(maybe(0.7) ? { result: { points: 10, hits: 1, rounds: 4 } } : {}) }])));
    const played = withDays(readPlayed(raw), readDays(days));
    const on = day(any(42));
    const streak = streakOn(played, on);
    yield line({ k: 'streak', raw, days, on, is: `${JSON.stringify(played)}|${streak.now}|${streak.best}|${streakText(streak)}` });
  }

  // The text for the group chat: the game that counted, a game that isn't it, and no game at all.
  for (let i = 0; i < 24; i++) {
    const date = day(i * 3);
    let d = newDaily(date, 'Ana');
    while (d.game.phase !== 'gameOver') {
      const next = nextStep(d);
      if (next) { d = next; continue; }
      const v = getPlayerView(d.game, YOU);
      const r = yourMove(d, i % 2 ? chooseBotMove(v, 'medium', { rng: dice }) : v.phase === 'bidding' ? { type: 'bid', bid: Math.round(v.handSize / 4) } : v.phase === 'duel' ? { type: 'callCoin', side: 'crown' } : { type: 'play', cardId: v.legalCardIds[0] });
      if (!r.ok) throw new Error(r.error.message);
      d = r.daily;
    }
    const result = resultOf(d.game);
    const streak = i % 3 ? `${i} days in a row` : '';
    yield line({ k: 'share', date, days: JSON.stringify(withGame({}, d)), streak, is: [shareText(date, result, d.game, streak), shareText(date, result, null, streak), shareText(date, { ...result, points: result.points + 1 }, d.game), shareText(date, result, d.game, streak, null, 'week of 7 Dec\nOdd rules')] });
  }
}
