// The weekly challenge (D-137) for parity.mjs: weeks of the browser version, played move by move, and what it makes of saved
// data, also of damaged data. Tests/WeeklyTests.cs has to get the same everywhere, and works out every move of the bots itself.
import { chooseBotMove, createRng, getPlayerView, roundSeed, viewAdjustError } from '../../packages/game-engine/src/index.ts';
import { YOU, daysBefore, nextStep, readDays, resultOf, withGame, yourMove } from '../../apps/web/src/daily.ts';
import { shareText } from '../../apps/web/src/sharetext.ts';
import { MIXES, handsOf, mixOf, mixTitle, mondayOf, newWeekly, resumeWeekly, weekCards, weekLabel, weekToPlay } from '../../apps/web/src/weekly.ts';

const MONDAY = '2026-12-21';

/** How you play. The bots of both versions decide alike, so a good player here is one of them. */
const PLAYERS = {
  /** Whatever is allowed, with side bets and the sword as well. */
  any(v, dice) {
    const one = (list) => list[Math.floor(dice() * list.length)];
    const others = v.players.filter((p) => p.id !== YOU).map((p) => p.id);
    if (v.phase === 'bidding') {
      const side = v.config.modifiers?.sideBets || v.wild === 'sideBets';
      return { type: 'bid', bid: Math.floor(dice() * (v.handSize + 1)), ...(side && dice() < 0.7 ? { sideBet: { target: one(others), tricks: Math.floor(dice() * (v.handSize + 1)) } } : {}) };
    }
    if (v.phase === 'adjustBids') {
      const ways = others.flatMap((target) => [-3, -2, -1, 1, 2, 3].map((delta) => ({ type: 'adjustBid', target, delta }))).filter((a) => viewAdjustError(v, a.target, a.delta) === null);
      return ways.length === 0 || dice() < 0.3 ? { type: 'skipAdjust' } : one(ways);
    }
    return v.phase === 'duel' ? { type: 'callCoin', side: one(['crown', 'cap']) } : { type: 'play', cardId: one(v.legalCardIds) };
  },
  medium: (v, dice) => chooseBotMove(v, 'medium', { rng: dice }),
  hard: (v, dice) => chooseBotMove(v, 'hard', { rng: dice }),
};

const base64 = (text) => Buffer.from(text, 'utf8').toString('base64');
const kept = (d) => JSON.stringify(withGame({}, d));
/** The text to send, as the program has it: without an address. */
const share = (week, result, game) => shareText(week, result, game, '', null, `${weekLabel(week)}\n${mixTitle(mixOf(week))}`);

/** Your move, and another one if that isn't allowed: when the bids can't add up, somebody has to bid another number. */
function moved(d, how, dice) {
  for (let i = 0; i < 50; i++) {
    const move = PLAYERS[how](getPlayerView(d.game, YOU), dice);
    const r = yourMove(d, move);
    if (r.ok) return { d: r.daily, move };
  }
  throw new Error(`no move is allowed (${d.date})`);
}

/** Lines for games.txt: `W` a whole week, `WS` saved data and what comes of it. `tools`: describe, hash and moveCode of parity.mjs. */
export function* weeklyLines({ describe, hash, moveCode }) {
  // Seventeen months one after the other, over two ends of a year and a leap day: every kind of week five times, every order of rounds three times.
  const weeks = Array.from({ length: 75 }, (_, i) => daysBefore(MONDAY, -7 * i));
  const kinds = new Set();
  for (const [i, week] of weeks.entries()) {
    const how = ['any', 'hard', 'any', 'medium'][(i + Math.floor(i / 15)) % 4];
    const dice = createRng(roundSeed(137, i));
    let d = newWeekly(week, 'Ana');
    const words = ['W', week, d.game.seed, hash(d.game.players.map((p) => `${p.id}=${p.name}`).join(',')), hash([mixOf(week).name, handsOf(week), weekCards(week), weekLabel(week), ...mixOf(week).extra.flatMap((x) => [x.title, ...x.points])].join('|'))];
    for (;;) {
      // The table, and exactly what is saved.
      words.push(hash(`${describe(d.game, null)}|${kept(d)}`));
      if (d.game.phase === 'gameOver') break;
      const next = nextStep(d);
      if (next) { d = next; words.push('-'); continue; }
      const was = d.game;
      const mine = moved(d, how, dice);
      words.push(moveCode(was, mine.move));
      d = mine.d;
    }
    for (const m of d.moves) kinds.add(typeof m === 'number' ? 'bid' : / .* /.test(m) ? 'side bet' : / /.test(m) ? 'sword' : m === '-' ? 'no change' : 'card');
    words.push(hash(share(week, resultOf(d.game), d.game)));
    yield words.join(' ');
  }
  if (kinds.size < 5) throw new Error(`only these moves were recorded: ${[...kinds].join(', ')}`);

  // Saved data, whole and damaged, for one week of every kind: what is read, which week it is a week later, and how far the game gets with it.
  for (const [i, week] of weeks.slice(0, MIXES.length).entries()) {
    const dice = createRng(roundSeed(731, i));
    let d = newWeekly(week, 'Ana');
    /** Where the first bid, the first change of one and the first card stand. */
    const first = {};
    while (d.game.round < 3) {
      const next = nextStep(d);
      if (!next) first[d.game.phase] ??= d.moves.length;
      d = next ?? moved(d, 'any', dice).d;
    }
    const { moves, steps } = d;
    const text = (more) => JSON.stringify({ [week]: { moves, steps, ...more } });
    const saved = [
      kept(d), text({ result: { points: -10, hits: 3, rounds: 5 } }), text({ steps: 1e12 }), text({ steps: '9' }), text({ moves: [...moves, ...moves] }), text({ moves: [] }), '', 'null', `{"${week}":5}`,
      // Instead of one of these: another kind of move, a player who isn't there, yourself, numbers that are none or too many. Some of them make sense.
      ...Object.values(first).flatMap((at) => ['-', '', ' ', '1', 1, 0, 99, '1 bot1 1', '1 bot2 0 7', ' bot1 1', '1 bot1 ', '1  1', '1e0 bot1 1.0', '1.5 bot1 1', '1 bot1 1.5', '99 bot1 1', '1 bot1 99', '1 you 1', '1 nobody 1', '- 1', 'bot1', 'bot1 ', 'bot1 1', 'bot2 -1', 'bot3 1.0', 'bot3 2 9', 'bot1 0', 'bot1 x', 'bot1 99', 'you 1', 'nobody 1', null, {}].map((bad) => text({ moves: moves.with(at, bad) }))),
    ];
    for (const raw of new Set(saved)) {
      const all = readDays(raw);
      const on = resumeWeekly(week, 'Ana', all[week]);
      const later = daysBefore(week, -9);
      yield ['WS', week, base64(raw), hash(`${JSON.stringify(all)}|${weekToPlay(all, later)}|${weekToPlay(all, week)}|${mondayOf(later)}`), hash(`${describe(on.game, null)}|${JSON.stringify(on.moves)}|${on.steps}|${JSON.stringify(withGame(all, on))}`), hash(share(week, all[week]?.result ?? { points: 1, hits: 0, rounds: 5 }, on.game))].join(' ');
    }
  }
}
