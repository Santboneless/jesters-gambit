// Where an achievement can be had (D-208): the tables there are, day by day, week by week and boss by boss, must have room for it.
// That `witness` gives it there is proven in the engine (packages/game-engine/test/achievements.test.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACHIEVEMENTS, BOSSES, ROAD_FOLK, ROAD_LEVELS, battlePlayers, bossAt, cardsInRound, cardsPerTrick, createBattle, createRoadFight, roadBoss } from '@wizard/game-engine';
import type { GameConfig, Modifiers, Where } from '@wizard/game-engine';
import { daysBefore, newDaily } from '../src/daily.ts';
import { MIXES, mondayOf, newWeekly } from '../src/weekly.ts';

const days = Array.from({ length: 60 }, (_, i) => newDaily(daysBefore('2027-06-30', i), 'Ana').game.config);
const weeks = Array.from({ length: 24 * MIXES.length }, (_, i) => newWeekly(mondayOf(daysBefore('2029-06-30', 7 * i)), 'Ana').game.config);
const story = BOSSES.map((b) => createBattle(bossAt(b, 'medium'), 'Ana', 1, 0).config);
const road = ROAD_LEVELS.flatMap((level) => ROAD_FOLK.flatMap((id) => { const b = roadBoss(id, 5, [], level); return b ? [createRoadFight(b, battlePlayers(b, 'Ana'), 1, []).config] : []; }));

type Table = { seats: number; rounds: number; cards: number; tricks: number; mods: (keyof Modifiers)[]; high: number };
const look = (c: GameConfig): Table => {
  const cards = Math.max(...Array.from({ length: c.rounds }, (_, i) => cardsInRound(c, i + 1)));
  return { seats: c.playerCount, rounds: c.rounds, cards, tricks: cards / cardsPerTrick(c), mods: (Object.keys(c.modifiers ?? {}) as (keyof Modifiers)[]).filter((m) => m !== 'doubleEdgeOnce' && !!c.modifiers![m]), high: c.deck.maxRank };
};
/** What a table must have for it. Those that are missing here ask for nothing that any table lacks. */
const NEEDS: Partial<Record<(typeof ACHIEVEMENTS)[number]['id'], (t: Table) => boolean>> = {
  comeback: (t) => t.rounds >= 4 && !t.mods.includes('teams'), clean: (t) => t.rounds >= 4, crowd: (t) => t.seats >= 7, row: (t) => !t.mods.includes('teams') && !t.mods.includes('chaos'),
  zero: (t) => t.cards >= 8, five: (t) => t.tricks >= 5, all: (t) => t.cards >= 3, only: (t) => t.seats >= 4, everyone: (t) => t.seats >= 4 && t.cards >= 6, last: (t) => t.cards >= 5,
  bets: (t) => (t.mods.includes('sideBets') || t.mods.includes('wild')) && t.rounds >= 3, mix: (t) => t.mods.length >= 3, modes: (t) => t.mods.length > 0, robbed: (t) => t.high >= 13, giant: (t) => t.high >= 13, wedding: (t) => t.high >= 12,
};

test('there is a table for each of them wherever it is said to be, and none where a day or a week is left out', () => {
  const TABLES: Partial<Record<Where, readonly Table[]>> = { daily: days.map(look), weekly: weeks.map(look), story: story.map(look), road: road.map(look) };
  for (const [where, tables] of Object.entries(TABLES) as [Where, Table[]][]) {
    assert.ok(tables.length >= 15, where);
    for (const x of ACHIEVEMENTS.filter((a) => a.group === 'cards' || a.group === 'modes')) {
      const room = tables.some(NEEDS[x.id] ?? (() => true));
      if ((x.where as readonly Where[]).includes(where)) assert.ok(room, `${x.id}: ${where}`);
      // A battle isn't won on points, whoever sits there; and nobody is told how strong the bots of a day are.
      else if ((where === 'daily' || where === 'weekly') && x.id !== 'hard' && x.id !== 'sealed') assert.ok(!room, `${x.id}: not ${where}`);
    }
  }
});
