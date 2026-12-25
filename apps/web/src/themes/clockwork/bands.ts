// Who plays the music in the Clockwork Court (D-123, D-125): the first until the player chooses another in the sound panel.
// Every one of them needs its two files (tools/music), its music-….bin and its line in native/Game/Sound.cs.
import type { Band, Tunes } from '../../fx/audio.ts';

const played = (by: string): Tunes => ({ menu: { file: `music-loop-${by}`, level: 0.45 }, game: { file: `music-game-${by}`, level: 0.55 } });
export const BANDS: readonly Band[] = [
  { id: 'clockwork', name: 'Steam machine', tunes: played('clockwork') },
  { id: 'airship', name: 'Airship band', tunes: played('airship') },
];
