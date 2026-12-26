// Records how the web version counts your statistics (packages/game-engine/src/stats.ts): games, what a device looked at
// one after the other, and what it had saved after every look. Tests/StatsTests.cs counts the same in C# and must have
// saved the same, letter by letter.   node native/tools/stats.mjs > stats.txt
import { applyAction, battleDuel, battleState, BOSSES, bossAt, chooseBotMove, countGame, createBattle, createConfig, createGame, createRng, currentPlayerId, DIFFICULTIES, fromZero, gameWinner, getPlayerView, nextBattleRound, OPPONENTS, readStats, roundSeed, sumTallies } from '../../packages/game-engine/src/index.ts';

const pick = createRng(110);
const any = (n) => Math.floor(pick() * n);
const maybe = (p) => pick() < p;
const out = (x) => console.log(JSON.stringify(x));

/** Bots play it to the end. `won`: for each seat, whether it has won. */
function play(g) {
  const boss = g % 3 === 2 ? bossAt(BOSSES[g / 3 % BOSSES.length | 0], DIFFICULTIES[any(4)]) : null;
  const n = 3 + any(4);
  // Every kind of game that is left out comes up for certain, the rest by chance.
  const m = { halfBlind: maybe(0.2), teams: g % 12 === 1, sideBets: maybe(0.2), doubleEdge: maybe(0.2), doubleEdgeOnce: false, chaos: g % 12 === 3, wild: g % 3 === 0 || maybe(0.2) };
  const count = m.teams ? 4 : n;
  let s = boss ? createBattle(boss, 'Ana', any(2 ** 32), any(4)) : createGame({ players: Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: `P${i}` })), config: createConfig({ playerCount: count, modifiers: m, rounds: 3 + any(8) }), seed: any(2 ** 32) });
  let winner = null;
  for (let drawn = false; ;) {
    const battle = boss && battleState(boss, s.history, drawn ? (s.duel?.winner ?? null) : null);
    if (battle?.draw && !drawn) { drawn = true; s = battleDuel(s); continue; }
    if (battle && battle.winner !== null) { winner = battle.winner; break; }
    if (s.phase === 'gameOver') { winner = gameWinner(s); break; }
    const id = currentPlayerId(s);
    const r = s.phase === 'roundOver' ? (boss ? nextBattleRound(boss, s) : applyAction(s, { type: 'startNextRound' })) : applyAction(s, { ...chooseBotMove(getPlayerView(s, id), 'easy', { rng: pick }), playerId: id });
    if (!r.ok) throw new Error(r.error.message);
    s = r.state;
  }
  const by = (r) => s.players.map((p) => r[p.id]);
  const teams = s.config.modifiers?.teams ?? false;
  out({ game: s.players.map((p) => p.id), teams, rounds: s.history.map((r) => [r.round, by(r.bids), by(r.tricksWon), by(r.scoreDelta), by(r.totals), r.chaos ? 1 : 0]) });
  return { players: s.players.map((p) => p.id), boss: !!boss, history: s.history, config: s.config, winner };
}
const games = Array.from({ length: 160 }, (_, g) => play(g));

let stats;
const now = () => ({ is: JSON.stringify(stats), all: JSON.stringify(sumTallies(OPPONENTS.map((o) => stats[o]))) });
function read(saved) { stats = readStats(saved); out({ read: saved, ...now() }); }
function zero() { stats = fromZero(stats); out({ zero: true, ...now() }); }
function look(g, id, seat, rounds, ended, against, botRounds) {
  const { players, history, config, winner } = games[g];
  const won = ended ? winner === players[seat] : null;
  const after = countGame(stats, { id, against, you: players[seat], config, history: history.slice(0, rounds), won, ...(botRounds ? { botRounds } : {}) });
  const same = after === stats;
  stats = after;
  out({ look: g, id, seat, rounds, won, against: OPPONENTS.indexOf(against), ...(botRounds ? { bot: botRounds } : {}), same, ...now() });
}
/** One evening on a device: games round by round or all at once, left early, looked at again, older ones gone on with, from zero. */
function evening(looks) {
  const open = [];
  for (let i = 0; i < looks; i++) {
    if (!open.length || maybe(0.15)) {
      const g = any(games.length);
      const { players, boss, history } = games[g];
      const seat = boss ? players.indexOf('you') : any(players.length);
      open.push({ g, id: `g${any(1e9).toString(36)}`, seat, at: 0, against: boss ? 'bosses' : maybe(0.4) ? 'people' : 'bots', bots: maybe(0.2) ? history.map((r) => r.round).filter(() => maybe(0.4)) : undefined });
      if (maybe(0.1)) open.push({ ...open.at(-1), seat: (seat + 1) % players.length }); // two seats of one table on one device
    }
    const o = open[maybe(0.6) ? open.length - 1 : any(open.length)];
    const all = games[o.g].history.length;
    if (maybe(0.1)) o.at = Math.max(0, o.at - 1); // a server that crashed plays the round again
    else if (!maybe(0.25)) o.at = maybe(0.1) ? all : Math.min(all, o.at + 1); // or the same view once more
    look(o.g, o.id, o.seat, o.at, o.at === all && maybe(0.7), o.against, o.bots);
    if (maybe(0.02)) zero();
    if (maybe(0.05)) read(JSON.stringify(stats));
  }
}

for (let i = 0; i < 25; i++) { read(null); evening(80); }
// Every game once to its end, more of them than there is room for.
read(null);
games.forEach((g, i) => look(i, `n${i}`, g.boss ? g.players.indexOf('you') : 0, g.history.length, true, g.boss ? 'bosses' : 'bots'));
const full = JSON.stringify(stats);
look(159, 'n159', games[159].boss ? games[159].players.indexOf('you') : 0, games[159].history.length, true, 'bots');
look(0, 'n0', 0, games[0].history.length, true, 'bots'); // forgotten by now: it counts again

// Damaged data, older data, data of others: read, and counted on.
const some = JSON.stringify({ ...stats, counted: stats.counted.slice(-3) });
const odd = ['null', '-1', '-0', '2.5', '3.0', '1e2', '1e999', '-1e999', '4503599627370496', '9007199254740992', '"x"', '"7"', '""', '{}', '[]', '[[4,5]]', '[7,9]', '{"0":2,"1":5}', 'true', 'false', '{"id":"q"}', '[null]'];
const bad = [null, '', ' ', '{', 'null', '7', '[]', '"x"', 'undefined', 'NaN', '{}', '{"bots":3,"counted":{"a":1},"row":"x"}', '\uFEFF{"row":3}', ' {"row":3} ', '{"row":3,}', '{"row":3} x', "{'row':3}", '{"row":03}', '{"row":3,"row":5}', '{"longestRow":2,"row":5}', '{"\\u0072ow":4}',
  '{"bots":{"games":2,"wins":9,"bids":[[5,3],null,[1,"x"],[-1,2]],"bestRound":-10,"bestGame":1e999},"row":4,"counted":[null,{"id":3},{"id":"g1:me","rounds":2.5}]}',
  `{"bots":{"bids":${JSON.stringify(Array.from({ length: 30 }, (_, i) => [i, 2 * i]))}}}`, '{"counted":[{"id":"n5:p0","rounds":1},{"id":"n5:p0","rounds":2,"over":true},{"id":"n6:p0","over":1}]}', '{"counted":[[],{"id":"","rounds":1e3}],"bots":[],"people":{"bids":{"0":[1,1]}}}'];
for (const value of odd) for (const at of ['"bots":(?={)', '"games":', '"wins":', '"bids":(?=\\[)', '"bids":\\[', '"bestRound":', '"bestGame":', '"row":', '"longestRow":', '"counted":(?=\\[)', '"id":', '"rounds":', '"over":']) {
  // The value after this name is another one; what comes after a list or an object stays behind and often spoils the whole text.
  bad.push(some.replace(new RegExp(`(${at})("[^"]*"|\\[\\d+,\\d+\\]|[-\\w.]+|(?=[[{]))`), (_, name) => name + value + (/\(\?=/.test(at) ? ',"old":' : '')));
}
for (let i = 0; i < 400; i++) { // letters lost, doubled or changed
  const at = any(some.length);
  bad.push(some.slice(0, at) + (maybe(0.4) ? '' : maybe(0.5) ? some[at] + some[at] : '"{}[],:0123456789-.e x'[any(22)]) + some.slice(at + 1));
}
for (let i = 0; i < 40; i++) bad.push(full.slice(0, any(full.length)));
bad.forEach((text, i) => {
  read(text);
  const g = i % games.length;
  look(g, `n${g}`, games[g].boss ? games[g].players.indexOf('you') : 0, games[g].history.length, true, OPPONENTS[i % 3]);
});
