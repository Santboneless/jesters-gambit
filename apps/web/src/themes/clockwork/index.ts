// The Clockwork Court (D-084): loaded when a player first chooses it. Adds its characters' moves, effects and sounds to
// the game's, under "clockwork:…".
import type { Pack } from '../../art/theme.ts';
import type { TableLook } from '../../tablescene.tsx';
import { MOVES } from '../../art/moves.ts';
import { EFFECTS, QUAKE, SPRITES } from '../../fx/cardfx.ts';
import { LEVEL, SCORES } from '../../fx/cardsounds.ts';
import { BOSSES, STORY } from './bosses.ts';
import { CARDS, CODES, FIXED } from './cards.ts';
import * as fx from './effects.ts';
import * as machines from './machines.ts';
import { CLOCKWORK_MOVES } from './moves.ts';
import * as powers from './powers.ts';
import { BRASS, COG, EMBLEM, TOWER, TOWER_PALETTE } from './skin.ts';
import { LEVELS, SOUNDS } from './sounds.ts';
import './look.css';

const named = <T,>(all: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(all).map(([id, v]) => [`clockwork:${id}`, v]));
Object.assign(MOVES, named(CLOCKWORK_MOVES));
Object.assign(SPRITES, fx.THINGS);
Object.assign(EFFECTS, named(fx.CLOCKWORK_EFFECTS));
Object.assign(QUAKE, named(fx.CLOCKWORK_QUAKE));
Object.assign(SCORES, named(SOUNDS));
Object.assign(LEVEL, named(LEVELS));
for (const high of [machines, powers]) {
  Object.assign(MOVES, named(high.MOVES));
  Object.assign(SPRITES, high.THINGS);
  Object.assign(EFFECTS, named(high.EFFECTS));
  Object.assign(QUAKE, named(high.QUAKE));
  Object.assign(SCORES, named(high.SOUNDS));
  Object.assign(LEVEL, named(high.LEVELS));
}

/** Green leather, quilted, in a rim of riveted brass, on iron plates. */
const TABLE: TableLook = {
  cloth: ['#122725', '#1a3633', '#234842', '#2e5b52', '#3b7064'], weave: 'quilt', thread: '#c98a2b',
  rim: ['#4a2812', '#8a551c', '#c98a2b', '#f0bd45'], studs: ['#e6a52c', '#fff2b0'],
  floor: ['#100c14', '#1b1820', '#26232d', '#34303b'], ground: 'plates',
};
export const PACK: Pack = { codes: CODES, fixed: FIXED, cards: CARDS, bosses: BOSSES, story: STORY, skin: { tower: TOWER, towerPalette: TOWER_PALETTE, cog: COG, emblem: EMBLEM, table: TABLE, brass: BRASS } };
