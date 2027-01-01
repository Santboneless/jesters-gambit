// Plays games with the web version's rules and bots, and writes down every move and what the table looked like after it.
// Tests/Parity.cs plays the same games in C# and must get the same everywhere, including what each bot decides.
//   node native/tools/parity.mjs [games] [views.txt] > games.txt        node native/tools/parity.mjs --show 12 34   (game 12, step 34)
import { closeSync, openSync, writeSync } from 'node:fs';
import { applyAction, battleBot, battleDuel, battleStars, battleState, bossAt, BOSSES, cardsPlayedThisRound, chooseBotMove, countGame, createBattle, createConfig, createGame, createRng, currentPlayerId, DIFFICULTIES, freeAdvice, gameWinner, getPlayerView, LESSONS, nextBattleRound, noStats, roundSeed, startLesson } from '../../packages/game-engine/src/index.ts';
import { blowLines } from './blow.mjs';
import { dailyLines } from './daily.mjs';
import { roadLines } from './road.mjs';
import { weeklyLines } from './weekly.mjs';
import { honourLines } from './honours.mjs';
import { wayLines } from './way.mjs';
import { bookLines } from './book.mjs';
import { sealedLines } from './sealed.mjs';
import { showLines } from './showcases.mjs';

const show = process.argv[2] === '--show' ? process.argv.slice(3).map(Number) : null;
const games = show ? show[0] + 1 : Number(process.argv[2] ?? 300);
// What the server would send to one player at some of these moments (Tests/OnlineTests.cs).
const views = !show && process.argv[3] ? openSync(process.argv[3], 'w') : null;

const SUITS = ['hearts', 'diamonds', 'clubs', 'spades', 'white', 'black'];
const WILD = ['halfBlind', 'sideBets', 'doubleEdge', 'chaos', 'doublePoints'];
const PHASES = ['chooseTrump', 'bidding', 'adjustBids', 'playing', 'roundOver', 'duel', 'gameOver'];
const seatIn = (s) => (id) => s.players.findIndex((p) => p.id === id);
const opt = (x) => (x === null || x === undefined ? '-' : x);

/** Everything about the table, in one line; Describe() in Parity.cs writes the same. */
function describe(s, battle) {
  const seat = seatIn(s);
  const by = (r) => s.players.map((p) => opt(r?.[p.id])).join(',');
  const last = s.history.at(-1);
  const turn = currentPlayerId(s);
  const v = turn ? getPlayerView(s, turn) : null;
  return [
    PHASES.indexOf(s.phase), s.round, s.dealerIndex, turn === null ? '-' : seat(turn),
    s.players.map((p) => s.hands[p.id].map((c) => c.id).join(' ')).join('/'), s.stock.length, s.stock.slice(0, 3).map((c) => c.id).join(' '),
    opt(s.trump.card?.id), s.trump.suit ? SUITS.indexOf(s.trump.suit) : '-', s.trump.eachTrickLead ? 1 : 0, s.wild ? WILD.indexOf(s.wild) : '-',
    by(s.bids), by(s.tricksWon), s.currentTrick.map((p) => seat(p.playerId) + p.card.id).join(' '), s.completedTricks.length, by(s.scores),
    s.players.map((p) => (s.hidden?.[p.id] ?? []).slice().sort().join(' ')).join('/'),
    s.players.map((p) => { const b = s.sideBets?.[p.id]; return b ? `${seat(b.target)}:${b.tricks}` : '-'; }).join(','),
    s.players.map((p) => { const h = s.handFrom?.[p.id]; return h ? seat(h) : '-'; }).join(','),
    (s.adjust?.changes ?? []).map((c) => `${seat(c.by)}>${seat(c.target)}:${c.delta}`).join(' '),
    last ? [last.round, by(last.bids), by(last.tricksWon), by(last.scoreDelta), by(last.totals), s.players.map((p) => { const b = last.sideBets?.[p.id]; return b ? b.points : '-'; }).join(',')].join(';') : '-',
    s.duel ? [s.duel.callers.map(seat).join(' '), s.duel.others.map(seat).join(' '), s.duel.tosses.map((t) => `${t.call === 'crown' ? 0 : 1}${t.result === 'crown' ? 0 : 1}${(t.call === t.result ? t.callers : t.others).length}`).join(' ')].join(';') : '-',
    v ? v.legalCardIds.join(' ') : '-', v ? v.players.map((p) => opt(p.playBid)).join(',') : '-', v ? [v.winner].map((w) => (w ? seat(w) : '-')) : opt(getPlayerView(s, null).winner && seat(getPlayerView(s, null).winner)),
    battle ? [battle.you, battle.boss, battle.winner === null ? '-' : battle.winner === 'you' ? 1 : 0, battle.draw ? 1 : 0, battle.risen ? 1 : 0, battleStars(battle), battle.blows.map((b) => `${b.toBoss}.${b.toYou}.${b.healed}.${b.bounced ?? 0}.${b.stomped ?? 0}.${b.shamed ?? 0}.${b.slip ?? 0}`).join(' ')].join(';') : '-',
  ].join('|');
}
function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
function moveCode(s, m) {
  const seat = seatIn(s);
  switch (m.type) {
    case 'chooseTrump': return `t${SUITS.indexOf(m.suit)}`;
    case 'bid': return `b${m.bid}${m.sideBet ? `:${seat(m.sideBet.target)}:${m.sideBet.tricks}` : ''}`;
    case 'play': return `p${m.cardId}`;
    case 'callCoin': return `c${m.side === 'crown' ? 0 : 1}`;
    case 'adjustBid': return `a${seat(m.target)}:${m.delta}`;
    default: return 's';
  }
}

for (let g = 0; g < games; g++) {
  const pick = createRng(roundSeed(77, g));
  const any = (n) => Math.floor(pick() * n);
  const maybe = (p) => pick() < p;
  const seed = Math.floor(pick() * 4294967296);
  let s;
  let bot;
  let boss = null;
  let head;
  if (g % 3 === 2) {
    // All of them, one after the other, and then again at the next difficulty: 204 games see everything once.
    const b = Math.floor(g / 3) % BOSSES.length;
    const d = Math.floor(g / 3 / BOSSES.length) % 4;
    const dealer = any(4);
    boss = bossAt(BOSSES[b], DIFFICULTIES[d]);
    s = createBattle(boss, 'Ana', seed, dealer);
    head = `B ${BOSSES[b].id} ${d} ${dealer}`;
    bot = (id) => (id === 'you' ? { level: 'medium', persona: undefined } : battleBot(boss, id));
  } else {
    const n = maybe(0.8) ? 3 + any(4) : 7 + any(6);
    const m = { halfBlind: maybe(0.2), teams: n % 2 === 0 && maybe(0.25), sideBets: maybe(0.2), doubleEdge: maybe(0.25), chaos: maybe(0.2), wild: maybe(0.3) };
    m.doubleEdgeOnce = m.doubleEdge && maybe(0.5);
    m.stacked = maybe(0.25);
    const decks = maybe(0.3) ? 3 : 2;
    const extra = maybe(0.15) ? (maybe(0.5) ? ['white'] : ['white', 'black']) : [];
    const cpc = maybe(0.15) ? 10 + any(9) : undefined;
    const o = { forbid: maybe(0.3), std: maybe(0.35), trump: !maybe(0.25), after: !maybe(0.25), dealer: any(n), preset: n === 12 && !extra.length && !cpc ? ['balanced', 'proportional', 'conservative'][any(3)] : undefined };
    const options = { playerCount: n, forbidBidSumEqualsHandSize: o.forbid, trumpRule: o.std ? 'standard' : 'leadEachTrick', mayTrumpInsteadOfFollowing: o.trump, colourAfterWizardLead: o.after, firstDealer: o.dealer, modifiers: m, decks, ...(extra.length ? { extraSuits: extra } : {}), ...(cpc ? { cardsPerColour: cpc } : {}), ...(o.preset ? { preset: o.preset } : {}) };
    const all = createConfig(options).rounds;
    // One game in eight deals any number of cards in any order, as the daily deal does (D-122).
    const hands = maybe(0.125) ? Array.from({ length: 4 }, () => 1 + any(Math.min(all, 9))) : null;
    const rounds = Math.min(all, maybe(0.3) ? all : 4 + any(5));
    s = createGame({ players: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` })), config: createConfig({ ...options, ...(hands ? { hands } : { rounds }) }), seed });
    const levels = s.players.map(() => ['easy', 'medium', 'hard'][any(3)]);
    const bits = (m.halfBlind ? 1 : 0) | (m.teams ? 2 : 0) | (m.sideBets ? 4 : 0) | (m.doubleEdge ? 8 : 0) | (m.doubleEdgeOnce ? 16 : 0) | (m.chaos ? 32 : 0) | (m.wild ? 64 : 0) | (m.stacked ? 128 : 0);
    head = `F ${n} ${bits} ${hands ? hands.join() : rounds} ${o.dealer} ${o.forbid ? 1 : 0}${o.std ? 1 : 0}${o.trump ? 1 : 0}${o.after ? 1 : 0} ${extra.length} ${cpc ?? '-'} ${o.preset ?? '-'} ${levels.map((l) => l[0]).join('')} ${decks}`;
    bot = (id) => ({ level: levels[s.players.findIndex((p) => p.id === id)], persona: undefined });
  }
  const steps = [];
  let drawn = false;
  let stats = noStats();
  for (let step = 0; ; step++) {
    let battle = boss ? battleState(boss, s.history, drawn ? (s.duel?.winner ?? null) : null) : null;
    // Looked at after every move, as a page would: the last word of the line is what the statistics say in the end.
    const you = boss ? 'you' : 'p0';
    const won = boss ? (battle.winner === null ? null : battle.winner === 'you') : s.phase === 'gameOver' ? gameWinner(s) === you : null;
    stats = countGame(stats, { id: 'g', against: boss ? 'bosses' : 'bots', you, config: s.config, history: s.history, won });
    const text = describe(s, battle);
    if (show && show[1] === step && g === show[0]) { console.log(head, seed, `\n${text}`); process.exit(); }
    steps.push(hash(text));
    // Moments that are rare more often, with luck of its own: the games stay the same.
    const often = s.phase === 'duel' || s.phase === 'adjustBids' || s.phase === 'gameOver' ? 0.15 : s.phase === 'chooseTrump' || s.phase === 'roundOver' || Object.values(s.hidden ?? {}).some((h) => h.length) ? 0.05 : 0.01;
    if (views && createRng(roundSeed(seed, 9000 + step))() < often) {
      const seat = (g + step) % s.players.length;
      writeSync(views, `${g} ${step} ${seat} ${JSON.stringify({ t: 'game', view: getPlayerView(s, s.players[seat].id), gameId: `g${g}`, botRounds: [step], ...(s.phase === 'roundOver' ? { nextRoundInMs: 5999.5 } : {}) })}\n`);
    }
    if (battle?.draw && !drawn) { drawn = true; s = battleDuel(s); steps.push('d'); continue; }
    if (battle && battle.winner !== null) break;
    if (s.phase === 'gameOver') break;
    if (s.phase === 'roundOver') {
      const r = boss ? nextBattleRound(boss, s) : applyAction(s, { type: 'startNextRound' });
      if (!r.ok) throw new Error(r.error.message);
      s = r.state;
      steps.push('n');
      continue;
    }
    const id = currentPlayerId(s);
    const { level, persona } = bot(id);
    const move = chooseBotMove(getPlayerView(s, id), level, { rng: createRng(roundSeed(seed, 5000 + step)), seen: cardsPlayedThisRound(s), ...(persona ? { persona } : {}) });
    steps.push(moveCode(s, move));
    const r = applyAction(s, { ...move, playerId: id });
    if (!r.ok) throw new Error(`${r.error.message} (game ${g}, step ${step})`);
    s = r.state;
  }
  if (!show) console.log(`${head} ${seed} ${steps.join(' ')} ${hash(JSON.stringify(stats))}`);
}

// The last lesson, which you play your own way: every bid, and what the Jester says to it after every move.
if (!show) for (let i = 0; i < 48; i++) {
  let s = startLesson(LESSONS.find((l) => l.free));
  const steps = [];
  for (let step = 0; ; step++) {
    steps.push(hash(freeAdvice(s)));
    const id = currentPlayerId(s);
    if (id === null) break;
    const level = ['easy', 'medium', 'hard'][i % 3];
    const move = s.phase === 'bidding' && id === 'you' ? { type: 'bid', bid: i % 6 } : chooseBotMove(getPlayerView(s, id), level, { rng: createRng(roundSeed(i, step)), seen: cardsPlayedThisRound(s) });
    steps.push(moveCode(s, move));
    const r = applyAction(s, { ...move, playerId: id });
    if (!r.ok) throw new Error(`${r.error.message} (lesson ${i}, step ${step})`);
    s = r.state;
  }
  console.log(`L ${steps.join(' ')}`);
}
if (views) closeSync(views);
// The daily deal (D-109), always the same days.
if (!show) for (const line of dailyLines({ describe, hash, moveCode })) console.log(line);
// The Road (D-157): whole runs.
if (!show) for (const line of roadLines({ describe, hash, moveCode })) console.log(line);
// The weekly challenge (D-137): more than a year of it.
if (!show) for (const line of weeklyLines({ describe, hash, moveCode })) console.log(line);
// The achievements, days in a row and the trick that decided a game (D-131, D-130, D-136).
if (!show) for (const line of honourLines({ hash, moveCode })) console.log(line);
// How far the story is, and its tale (D-196, D-198).
if (!show) for (const line of await wayLines({ hash })) console.log(line);
// The story book, and how the story begins anew (D-205, D-206).
if (!show) for (const line of await bookLines()) console.log(line);
// Sealed Fate: whole games.
if (!show) for (const line of sealedLines({ hash })) console.log(line);
// The examples that play by themselves (D-158): how the table stands after every step of them.
if (!show) for (const line of showLines({ describe, hash })) console.log(line);
// Blows in a fight (D-209): their time, their sounds and what flies.
if (!show) for (const line of blowLines()) console.log(line);
