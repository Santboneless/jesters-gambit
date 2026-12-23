// The Clockwork Court's high cards 23, 24 and 26 to 30: the wonders and the powers of nature. Moves, effects, sounds and loudness of each, side by side
// (drawings: tools/pixel-art/clockwork_powers.py; helpers shared with the others in moves.ts, effects.ts and sounds.ts).
import type { Move } from '../../art/movekit.ts';
import type { Fx } from '../../fx/cardfx.ts';
import type { Snd } from '../../fx/cardsounds.ts';
import type { THINGS as Things } from './effects.ts';

export const MOVES: Record<string, Move> = {};
export const THINGS: typeof Things = {};
export const EFFECTS: Record<string, (f: Fx) => void> = {};
export const QUAKE: Record<string, 1 | 2> = {};
export const SOUNDS: Record<string, (s: Snd) => void> = {};
export const LEVELS: Record<string, number> = {};
