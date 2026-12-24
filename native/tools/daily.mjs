// The daily deal (D-109) for parity.mjs: days of the browser version, played move by move, and what it makes of saved data,
// also of damaged data. Tests/DailyTests.cs has to get the same everywhere, and works out every move of the bots itself.
import { chooseBotMove, createRng, getPlayerView, roundSeed } from '../../packages/game-engine/src/index.ts';
import { YOU, dayToPlay, localDay, newDaily, nextStep, readDays, resultLine, resultOf, resumeDaily, withGame, yourMove } from '../../apps/web/src/daily.ts';

/** With the simple player this day ends in a dice duel between you and a bot (apps/web/test/daily.test.ts). */
const TIE = '2027-02-04';
const EVE = '2026-12-24';

/** How you play. simple: a fair share of the tricks, the first card allowed, the lowest number left for the die. */
const PLAYERS = {
  simple(v) {
    const taken = Object.values(v.duel?.guesses ?? {});
    return v.phase === 'bidding' ? { type: 'bid', bid: Math.round(v.handSize / 4) }
      : v.phase === 'duel' ? { type: 'duelGuess', guess: [1, 2, 3, 4].find((n) => !taken.includes(n)) }
      : { type: 'play', cardId: v.legalCardIds[0] };
  },
  any(v, dice) {
    const one = (list) => list[Math.floor(dice() * list.length)];
    const taken = Object.values(v.duel?.guesses ?? {});
    return v.phase === 'bidding' ? { type: 'bid', bid: Math.floor(dice() * (v.handSize + 1)) }
      : v.phase === 'duel' ? { type: 'duelGuess', guess: one(Array.from({ length: 20 }, (_, i) => i + 1).filter((n) => !taken.includes(n))) }
      : { type: 'play', cardId: one(v.legalCardIds) };
  },
  hard: (v, dice) => chooseBotMove(v, 'hard', { rng: dice }),
};

const base64 = (text) => Buffer.from(text, 'utf8').toString('base64');
const kept = (d) => JSON.stringify(withGame({}, d));

/** Lines for games.txt: `D` a whole day, `S` saved data and what comes of it. `tools`: describe, hash and moveCode of parity.mjs. */
export function* dailyLines({ describe, hash, moveCode }) {
  // From New Year's Eve over the end of a year, the day that a leap year has more, and a year that begins with it.
  const dates = [EVE, TIE, '2028-02-29', '2028-03-01', ...Array.from({ length: 36 }, (_, i) => localDay(new Date(2026, 11, 20 + i, 12))), ...Array.from({ length: 20 }, (_, i) => localDay(new Date(2027, i, 7 * i + 3, 12)))];
  let duels = 0;
  for (const [i, date] of dates.entries()) {
    const how = i < 2 ? 'simple' : ['any', 'hard', 'simple'][i % 3];
    const dice = createRng(roundSeed(109, i));
    let d = newDaily(date, 'Ana');
    const words = ['D', date, d.game.seed, hash(d.game.players.map((p) => `${p.id}=${p.name}`).join(','))];
    for (;;) {
      // The table, and exactly what is saved.
      words.push(hash(`${describe(d.game, null)}|${kept(d)}`));
      if (d.game.phase === 'gameOver') break;
      const next = nextStep(d);
      if (next) { d = next; words.push('-'); continue; }
      const move = PLAYERS[how](getPlayerView(d.game, YOU), dice);
      words.push(moveCode(d.game, move));
      const r = yourMove(d, move);
      if (!r.ok) throw new Error(`${r.error.message} (${date})`);
      d = r.daily;
    }
    if (d.game.duel?.players.includes(YOU)) duels++;
    if (date === TIE && !d.game.duel?.players.includes(YOU)) throw new Error(`${TIE} no longer ends in a dice duel with you: pick another day`);
    words.push(hash(resultLine(date, resultOf(d.game))));
    yield words.join(' ');
  }
  if (duels === 0) throw new Error('no dice duel was recorded');

  // Saved data, whole and damaged: what is read, whose turn it is on the next day, and how far the game gets with it.
  let d = newDaily(EVE, 'Ana');
  while (d.game.round < 3) d = nextStep(d) ?? yourMove(d, PLAYERS.simple(getPlayerView(d.game, YOU))).daily;
  const { moves, steps } = d;
  const day = (more) => JSON.stringify({ [EVE]: { moves, steps, ...more } });
  const result = { points: -10, hits: 3, rounds: 4 };
  const saved = [
    kept(d), day({ result }), ...[0, -5, 1e12, 1.5, '9', null].map((s) => day({ steps: s })),
    // A move that is not possible, of the wrong kind, too many, or none at all.
    ...['no such card', '', 'Z', 'H99', '1', 1, 99, -1, 1.5, 1e10, null, true, [], {}].flatMap((bad) => [5, 6, 7].map((at) => day({ moves: moves.with(at, bad) }))),
    day({ moves: [...moves, ...moves] }), day({ moves: [] }), day({ moves: '?' }), day({ moves: { 0: 1 } }),
    '', '{', 'null', '7', '"x"', 'true', '[]', '[1,2]', `{"${EVE}":null}`, `{"${EVE}":5}`, `{"${EVE}":[]}`, '{"2026-13-24":{"moves":[],"steps":0}}', '{"today":{"moves":[],"steps":0}}', '{"2026-12-24 ":{"moves":[0],"steps":0}}',
    `{"${EVE}":{"moves":[0,"x",null,1],"steps":"9","result":{"points":"many"}}}`, `{"${EVE}":{"moves":"?","result":{"points":-10,"hits":3,"rounds":4}}}`, `{"${EVE}":{"moves":[0],"steps":2.0,"result":{"points":1.5,"hits":3,"rounds":4}}}`,
    `{"${EVE}":{"moves":[0],"result":7}}`, `{"${EVE}":{"moves":[0],"result":[1,2,3]}}`, `{"${EVE}":{"moves":[1]},"${EVE}":null}`, `{"${EVE}":{"moves":[1]},"${EVE}":{"moves":[0]}}`,
    `{"2026-12-23":{"moves":[1],"steps":3},"${EVE}":{"moves":[0],"steps":1},"2026-12-25":{"moves":[],"steps":4}}`,
    JSON.stringify(withGame(Object.fromEntries(Array.from({ length: 80 }, (_, i) => [localDay(new Date(2026, 7, i + 1, 12)), { moves: [i % 2], steps: i }])), d)),
  ];
  // Written a little differently in C#, so only what comes of it is compared: half a character, and a number with an exponent.
  const odd = [`{"${EVE}":{"moves":["\\ud800",0]}}`, `{"\\ud800":1,"${EVE}":{"moves":[0]}}`, `{"${EVE}":{"moves":[0,1e300]}}`, `{"${EVE}":{"moves":[1e999,0],"steps":1e999}}`];
  for (const raw of [...saved, ...odd]) {
    const days = readDays(raw);
    const on = resumeDaily(EVE, 'Ana', days[EVE]);
    yield ['S', base64(raw), odd.includes(raw) ? '-' : hash(`${JSON.stringify(days)}|${dayToPlay(days, '2026-12-25')}|${dayToPlay(days, EVE)}`), hash(`${describe(on.game, null)}|${JSON.stringify(on.moves)}|${on.steps}|${JSON.stringify(withGame(days, on))}`)].join(' ');
  }
}
