// Who plays the music in the Clockwork Court (D-123, D-125): the first until the player chooses another in the sound panel.
// Every one of them needs its two files (tools/music), its music-….bin and its line in native/Game/Sound.cs.
import type { Band } from '../../fx/audio.ts';
import { arranged } from '../../fx/score.ts';

const played = (by: string) => arranged(`music-loop-${by}`, `music-game-${by}`);
export const BANDS: readonly Band[] = [
  { id: 'clockwork', name: 'Steam machine', score: played('clockwork') },
  { id: 'airship', name: 'Airship band', score: played('airship') },
];
