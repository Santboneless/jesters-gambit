// Which layers of the music play where (D-210). The layers of a band are the same piece with the same bars, so the music never
// stops or starts again: a change of mood only makes some louder and others quieter. Nothing in here knows about sound; audio.ts
// plays it, and the C# version reads the same table out of its music files (native/tools/sounds.mjs).

/** Where you are. */
export type Place = 'menu' | 'story' | 'road' | 'table' | 'boss';
/** At a table: bids and choices, the tricks, and the results between the rounds. */
export type Moment = 'calm' | 'play' | 'rest';
export const MOODS = ['menu', 'story', 'road', 'table-calm', 'table-play', 'table-rest', 'table-last', 'boss-calm', 'boss-play', 'boss-rest', 'boss-low-calm', 'boss-low'] as const;
export type Mood = (typeof MOODS)[number];

/** `tight`: a game's last round, or somebody in a fight has little life left. */
export function moodOf(place: Place, moment: Moment = 'play', tight = false): Mood {
  if (place === 'table') return tight && moment === 'play' ? 'table-last' : `table-${moment}`;
  if (place !== 'boss') return place;
  return !tight || moment === 'rest' ? `boss-${moment}` : moment === 'calm' ? 'boss-low-calm' : 'boss-low';
}

/** One file of a band, and how loud it is in which mood (silent where it isn't named). `wide`: in stereo. */
export type Layer = { file: string; wide: boolean; at: Partial<Record<Mood, number>> };
/** `loop`: seconds; `beat`: a change that makes the music stronger waits for the next one. */
export type Score = { loop: number; beat: number; layers: readonly Layer[] };

type Name = 'keys' | 'pad' | 'bass' | 'drums' | 'tune' | 'tick' | 'story' | 'boss' | 'rage';
// How loud they are together was measured (tools/music/layers.py --loud): a table stays below the cards, a fight above a table.
const LAYERED: Record<Mood, Partial<Record<Name, number>>> = {
  menu: { keys: 0.83, pad: 0.39, bass: 0.57, drums: 0.57, tune: 0.55 },
  story: { keys: 0.31, pad: 0.7, story: 0.7 },
  road: { keys: 0.75, pad: 0.54, bass: 0.54, drums: 0.3, tick: 0.28 },
  'table-calm': { keys: 0.56, pad: 0.62, bass: 0.22, tick: 0.4 },
  'table-play': { keys: 0.6, pad: 0.6, bass: 0.5, drums: 0.36, tick: 0.36 },
  'table-rest': { keys: 0.67, pad: 0.54, bass: 0.37 },
  'table-last': { keys: 0.69, pad: 0.57, bass: 0.69, drums: 0.53, tick: 0.38 },
  'boss-calm': { keys: 0.45, pad: 0.49, bass: 0.4, drums: 0.78, boss: 0.71 },
  'boss-play': { keys: 0.39, pad: 0.32, bass: 0.39, drums: 1.1, boss: 1.22 },
  'boss-rest': { keys: 0.61, pad: 0.61, bass: 0.49, drums: 0.43 },
  'boss-low-calm': { keys: 0.4, pad: 0.43, bass: 0.4, drums: 0.86, boss: 0.86, rage: 0.49 },
  'boss-low': { keys: 0.3, pad: 0.3, bass: 0.36, drums: 1.09, boss: 1.16, rage: 0.75, tune: 0.61 },
};
const LAYER_NAMES: readonly Name[] = ['keys', 'pad', 'bass', 'drums', 'tune', 'tick', 'story', 'boss', 'rage'];
const WIDE: readonly Name[] = ['keys', 'pad'];
/** 24 bars of 7/4. */
export const TAVERN: Score = {
  loop: 106.8, beat: 106.8 / 168,
  layers: LAYER_NAMES.map((n) => ({ file: `music-${n}`, wide: WIDE.includes(n), at: Object.fromEntries(MOODS.flatMap((m) => (LAYERED[m][n] ? [[m, LAYERED[m][n]]] : []))) })),
};

/** A band with two arrangements of one tune, a lively and a calm one (D-063): 36 bars of 4/4. A fight takes some of the lively one to the table. */
export const arranged = (lively: string, calm: string): Score => ({
  loop: 90, beat: 90 / 144,
  layers: [
    { file: lively, wide: true, at: { menu: 0.45, story: 0.16, road: 0.36, 'table-last': 0.14, 'boss-calm': 0.24, 'boss-play': 0.42, 'boss-rest': 0.16, 'boss-low-calm': 0.36, 'boss-low': 0.52 } },
    { file: calm, wide: true, at: { story: 0.42, road: 0.2, 'table-calm': 0.48, 'table-play': 0.55, 'table-rest': 0.48, 'table-last': 0.52, 'boss-calm': 0.4, 'boss-play': 0.26, 'boss-rest': 0.44, 'boss-low-calm': 0.3, 'boss-low': 0.2 } },
  ],
});
