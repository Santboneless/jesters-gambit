// The weekly challenge (D-137): the same week and the same moves give the same game, the weeks go on over the end of a year,
// and the odd rules can be won with good play.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { chooseBotMove, createRng, currentPlayerId, getPlayerView } from '@wizard/game-engine';
import { better, play } from '../../../tools/balance/weekly.ts';
import { YOU, bidMet, daysBefore, localDay, newDaily, nextStep, readDays, resultOf, seedFrom, withGame, yourMove } from '../src/daily.ts';
import type { Daily, SavedDay } from '../src/daily.ts';
import { shareText } from '../src/sharetext.ts';
import { MIXES, OTHER_CARDS, handsOf, mixOf, mixTitle, mondayOf, newWeekly, resumeWeekly, weekCards, weekLabel, weekToPlay } from '../src/weekly.ts';

const MONDAY = '2026-12-21';
const weeksFrom = (monday: string, n: number) => Array.from({ length: n }, (_, i) => daysBefore(monday, -7 * i));
/** What is odd about a week, one by one. */
const partsOf = (monday: string): string[] => {
  const { modifiers, ...deck } = mixOf(monday).rules;
  return [...Object.keys(modifiers ?? {}), ...Object.entries(deck).map(([k, v]) => `${k} ${v}`)];
};

/** Every table of a week, from the deal to the result, with a bot in your seat. */
function tables(monday: string, name = 'Ana'): Daily[] {
  const all = [newWeekly(monday, name)];
  for (let d = all[0]!; d.game.phase !== 'gameOver'; all.push(d)) {
    assert.ok(all.length < 2000, 'the game does not end');
    if (currentPlayerId(d.game) !== YOU) { d = nextStep(d)!; continue; }
    const r = yourMove(d, chooseBotMove(getPlayerView(d.game, YOU), 'medium', { rng: createRng(all.length) })!);
    assert.ok(r.ok);
    d = r.daily;
  }
  return all;
}
const saved = (d: Daily): SavedDay => JSON.parse(JSON.stringify({ moves: d.moves, steps: d.steps })) as SavedDay;

test('weeks that nobody won get other cards, and keep their rules (#36)', () => {
  for (const monday of Object.keys(OTHER_CARDS)) {
    assert.equal(mondayOf(monday), monday);
    const { game } = newWeekly(monday, 'Ana');
    assert.notEqual(game.seed, seedFrom(`weekly ${monday}`));
    assert.deepEqual(game.config.hands, handsOf(monday));
  }
  assert.equal(newWeekly(MONDAY, 'Ana').game.seed, seedFrom(`weekly ${MONDAY}`));
});

describe('which week it is', () => {
  test("from Monday to Sunday, by the player's own calendar", () => {
    for (let i = 0; i < 7; i++) assert.equal(mondayOf(daysBefore(MONDAY, -i)), MONDAY);
    assert.equal(mondayOf('2026-12-20'), '2026-12-14');
    assert.equal(mondayOf(localDay(new Date(2026, 11, 27, 23, 59, 59))), MONDAY);
    assert.equal(mondayOf(localDay(new Date(2026, 11, 28, 0, 0, 0))), '2026-12-28');
    assert.equal(mondayOf('1969-12-28'), '1969-12-22', 'a clock that is wrong by a lot');
  });

  test('the end of a year is a week like any other, also in leap years and when the clocks change', () => {
    for (const day of ['2026-12-31', '2027-01-01', '2027-01-03']) assert.equal(mondayOf(day), '2026-12-28');
    assert.equal(weekLabel('2026-12-28'), '28 Dec to 3 Jan');
    assert.equal(weekLabel(MONDAY), '21 to 27 Dec');
    assert.equal(mondayOf('2028-03-01'), '2028-02-28');
    let monday = '';
    for (let i = 0; i < 366 * 6; i++) {
      const date = new Date(2026, 0, 1 + i, 12);
      const now = mondayOf(localDay(date));
      if (date.getDay() === 1) {
        assert.equal(now, localDay(date));
        if (monday) assert.equal(daysBefore(now, 7), monday);
        monday = now;
      } else if (monday) assert.equal(now, monday);
    }
  });

  test("in every time zone the new week begins at the player's own midnight, also where the clocks change just then", () => {
    const home = process.env.TZ;
    const offsets = new Set<number>();
    try {
      // Havana and Beirut change their clocks at midnight itself.
      for (const zone of ['Europe/Zurich', 'America/New_York', 'Asia/Kolkata', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'America/Havana', 'Asia/Beirut', 'Australia/Lord_Howe']) {
        process.env.TZ = zone;
        offsets.add(new Date(2027, 0, 4).getTimezoneOffset());
        for (let i = 0; i < 54; i++) {
          const midnight = new Date(2026, 11, 28 + 7 * i).getTime();
          const [before, after] = [localDay(new Date(midnight - 1)), localDay(new Date(midnight))];
          assert.equal(mondayOf(after), after, zone);
          assert.equal(mondayOf(before), daysBefore(after, 7), zone);
          assert.equal(daysBefore(after, 1), before, zone);
        }
      }
      // Havana has New York's winter time in older time zone data; since 2026f it stays an hour ahead of it.
      assert.ok(offsets.size >= 7, 'the zones were really used');
    } finally {
      if (home === undefined) delete process.env.TZ;
      else process.env.TZ = home;
    }
  });

  test('a game that goes on over Sunday midnight is finished first, and dropped a week later', () => {
    const begun: SavedDay = { moves: [0], steps: 9 };
    const done: SavedDay = { ...begun, result: { points: 0, hits: 0, rounds: 5 } };
    assert.equal(weekToPlay({}, '2026-12-30'), '2026-12-28');
    for (const day of ['2026-12-28', '2027-01-03']) assert.equal(weekToPlay({ [MONDAY]: begun }, day), MONDAY);
    assert.equal(weekToPlay({ [MONDAY]: begun }, '2027-01-04'), '2027-01-04');
    assert.equal(weekToPlay({ [MONDAY]: done }, '2026-12-28'), '2026-12-28');
    assert.equal(weekToPlay({ [MONDAY]: { moves: [], steps: 2 } }, '2026-12-28'), '2026-12-28'); // only looked at
    assert.equal(weekToPlay({ [MONDAY]: done, '2026-12-28': begun }, '2026-12-24'), MONDAY); // a clock set back
  });
});

describe('what a week is made of', () => {
  test('for 30 weeks nothing comes back soon: 15 weeks between two of a kind, and never the same rules two weeks running', () => {
    const weeks = weeksFrom(MONDAY, 200);
    weeks.forEach((monday, i) => {
      if (!i) return;
      const before = partsOf(weeks[i - 1]!);
      assert.deepEqual(partsOf(monday).filter((p) => before.includes(p)), [], `${monday}: ${mixOf(monday).name}`);
      assert.notDeepEqual(handsOf(monday), handsOf(weeks[i - 1]!));
      const last = weeks.slice(Math.max(0, i - 14), i).map((w) => mixOf(w).name);
      assert.ok(!last.includes(mixOf(monday).name));
    });
    const kinds = weeks.map((w) => `${mixOf(w).name} ${handsOf(w)}`);
    assert.equal(new Set(kinds.slice(0, 120)).size, 120);
    assert.equal(new Set(weeks.map((w) => newWeekly(w, 'Ana').game.seed)).size, 200);
  });

  test('one or two odd rules, and only some that go together', () => {
    assert.equal(new Set(MIXES.map((m) => m.name)).size, MIXES.length);
    for (const { name, rules, extra } of MIXES) {
      const { wild, teams, chaos, doubleEdge, halfBlind } = rules.modifiers ?? {};
      const deck = [rules.cardsPerColour, rules.extraSuits, rules.forbidBidSumEqualsHandSize].filter(Boolean).length;
      const parts = Object.keys(rules.modifiers ?? {}).length + deck;
      assert.ok(parts === 1 || parts === 2, name);
      assert.ok(!teams, name);
      assert.ok(!wild || parts === 1, name);
      assert.ok(!chaos || !(doubleEdge || halfBlind), name);
      assert.ok(!halfBlind || !rules.extraSuits, name);
      assert.equal(extra.length, deck, `${name}: the table has no chip for the deck, so it has to be explained`);
      assert.ok(name.length <= 45, `${name}: has to fit into its panel on the solo page (measured with the longest in e2e/saves.spec.ts)`);
    }
  });

  test('five rounds, 3 to 7 cards, the biggest at the end; every order comes once in 24 weeks', () => {
    const weeks = weeksFrom(MONDAY, 24).map(handsOf);
    for (const cards of weeks) {
      assert.deepEqual([...cards].sort(), [3, 4, 5, 6, 7]);
      assert.equal(cards.at(-1), 7);
    }
    assert.equal(new Set(weeks.map(String)).size, 24);
    assert.equal(weekCards(MONDAY), `${handsOf(MONDAY).slice(0, 4).join(', ')} and 7 cards`);
    assert.equal(handsOf('1969-12-22').length, 5);
  });

  test('another game than the daily deal of its Monday', () => {
    assert.notEqual(newWeekly(MONDAY, 'Ana').game.seed, newDaily(MONDAY, 'Ana').game.seed);
  });

  test('pinned, so that an update never changes a week by accident', () => {
    const { game: g } = newWeekly(MONDAY, 'Ana');
    assert.deepEqual(
      { rules: mixOf(MONDAY).name, hands: g.config.hands, seed: g.seed, table: g.players.map((p) => p.name) },
      { rules: 'big deck', hands: [3, 5, 6, 4, 7], seed: 3262036932, table: ['Ana', 'Grik the Goblin', 'Troll Tor', 'Crusader Cole'] },
    );
    // Nor which rules come when: the first weeks of 2027.
    assert.deepEqual(weeksFrom('2027-01-04', 4).map((w) => mixOf(w).name), ['six colours and side bets', "bids can't add up", 'side bets and absolute chaos', 'half-blind bidding, small deck']);
  });
});

describe('the game', () => {
  // One week of every kind.
  const games = weeksFrom(MONDAY, MIXES.length).map((monday) => [monday, tables(monday)] as const);

  test('the same moves give the same game, and one that was left goes on where it stood, with every kind of rules', () => {
    for (const [monday, all] of games) {
      assert.deepEqual(resumeWeekly(monday, 'Ana', saved(all.at(-1)!)), all.at(-1), mixOf(monday).name);
      for (const d of all.filter((_, i) => i % 7 === 0)) assert.deepEqual(resumeWeekly(monday, 'Ana', saved(d)), d);
      assert.deepEqual(all.at(-1)!.game.history.map((h) => Object.values(h.tricksWon).reduce((a, b) => a + b)), handsOf(monday));
    }
    // Side bets and sword have moves that a daily deal doesn't know. All of them were there, and are kept.
    const moves = games.flatMap(([, all]) => all.at(-1)!.moves).map(String);
    for (const kind of [/^\d+$/, /^\d+ bot\d \d+$/, /^bot\d -?\d+$/, /^-$/]) assert.ok(moves.some((m) => kind.test(m)), String(kind));
    const all = Object.fromEntries(games.map(([monday, g]) => [monday, saved(g.at(-1)!)]));
    assert.deepEqual(readDays(JSON.stringify(all)), all);
  });

  test('damaged moves: on from the last one that makes sense', () => {
    for (const [monday, all] of games) {
      const { moves, steps } = saved(all.at(-1)!);
      for (const nonsense of ['no such card', '1 nobody 2', '- 1', -3]) {
        const d = resumeWeekly(monday, 'Ana', { moves: [...moves.slice(0, 4), nonsense, ...moves.slice(5)], steps });
        assert.deepEqual(d.moves, moves.slice(0, 4), `${mixOf(monday).name}: ${nonsense}`);
      }
    }
  });

  test('the first result counts; under chaos a bid came true if whoever played it made it so', () => {
    const [monday, all] = games.find(([w]) => mixOf(w).name === 'absolute chaos')!;
    const end = all.at(-1)!;
    const { history } = end.game;
    const left = end.game.players[(end.game.players.findIndex((p) => p.id === YOU) + 1) % 4]!.id;
    assert.deepEqual(history.map(bidMet), history.map((h) => h.tricksWon[left] === h.bids[YOU]));
    const result = resultOf(end.game);
    const first = { points: 1, hits: 0, rounds: 5 };
    assert.deepEqual(withGame({}, end)[monday]!.result, result);
    assert.deepEqual(withGame({ [monday]: { moves: [], steps: 0, result: first } }, end)[monday]!.result, first);
    const text = shareText(monday, result, end.game, '', null, `${weekLabel(monday)}\n${mixTitle(mixOf(monday))}`).split('\n');
    assert.equal(text[0], `Jester's Gambit, ${weekLabel(monday)}`);
    assert.equal(text[1], 'Absolute chaos');
    assert.match(text[2]!, new RegExp(`^${result.points} points?, (1st|2nd|3rd|4th) of 4$`));
    assert.equal(text[3], `${history.map((h) => (bidMet(h) ? '✅' : '❌')).join('')} ${result.hits} of 5 bids`);
    assert.equal(text.length, 4);
  });

  test("bids can't add up: whoever bids last is refused one number, and the text says so", () => {
    const week = weeksFrom(MONDAY, 15).find((w) => mixOf(w).rules.forbidBidSumEqualsHandSize)!;
    for (const h of tables(week).at(-1)!.game.history) assert.notEqual(Object.values(h.bids).reduce((a, b) => a + b), Object.values(h.tricksWon).reduce((a, b) => a + b));
  });
});

test('fair: in the next 60 weeks good play pays, nobody sits there for hours, and no kind of week is a lottery', () => {
  const kinds = new Map<string, number>();
  let sum = 0;
  const weeks = weeksFrom(MONDAY, 60);
  for (const monday of weeks) {
    const [weak, good] = [play(monday, 'easy', mixOf(monday)), play(monday, 'medium', mixOf(monday))];
    // It is over a hundred cards and the dice: the average is what counts, but no single week may get out of hand.
    assert.ok(good.minutes < 12, `${monday}: ${good.minutes} minutes`);
    const b = better(good.game, weak.game);
    sum += b;
    kinds.set(mixOf(monday).name, (kinds.get(mixOf(monday).name) ?? 0) + b);
  }
  assert.ok(sum / weeks.length > 0.65, `the better player has more points in ${sum} of ${weeks.length} weeks`);
  assert.ok([...kinds.values()].every((n) => n > 0), JSON.stringify([...kinds]));
});
