// The Clockwork Court (D-084): loaded when a player first chooses it. Adds its characters' moves, effects and sounds to
// the game's, under "clockwork:…".
import type { Pack } from '../../art/theme.ts';
import { MOVES } from '../../art/moves.ts';
import { EFFECTS, QUAKE, SPRITES } from '../../fx/cardfx.ts';
import { LEVEL, SCORES } from '../../fx/cardsounds.ts';
import { BOSSES, STORY } from './bosses.ts';
import { CARDS, CODES, FIXED } from './cards.ts';
import * as fx from './effects.ts';
import * as machines from './machines.ts';
import { CLOCKWORK_MOVES } from './moves.ts';
import * as powers from './powers.ts';
import { TABLE } from './room.ts';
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

const tunes = { menu: { file: 'music-loop-clockwork', level: 0.45 }, game: { file: 'music-game-clockwork', level: 0.55 } };

export const PACK: Pack = { tunes, codes: CODES, fixed: FIXED, cards: CARDS, bosses: BOSSES, story: STORY, skin: { tower: TOWER, towerPalette: TOWER_PALETTE, cog: COG, emblem: EMBLEM, table: TABLE, brass: BRASS } };
