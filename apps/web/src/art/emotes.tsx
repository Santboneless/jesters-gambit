// The emotes (C01), drawn like the rest of the game: one character per pixel, "." = transparent.
import { useEffect, useRef } from 'react';
import type { Emote } from '@wizard/shared-types';
import { PALETTE } from './data.ts';
import type { Grid } from './data.ts';
import { ACT_MS, FACE, actCanvas, drawAct, portraitURL, stillOf } from './emoteacts.ts';
import { emoteSound } from '../fx/emotesounds.ts';
import { reducedMotion } from './motion.ts';
import { Sprite } from './Pixel.tsx';

export const EMOTE_INFO: Record<Emote, string> = {
  laugh: 'Haha!',
  love: 'Love it',
  wow: 'Wow!',
  think: 'Hmm…',
  cry: 'Oh no',
  angry: 'Grrr!',
  cheers: 'Cheers!',
  crown: 'Well played',
  sleep: 'Zzz…',
  sneaky: 'Heh heh…',
  scared: 'Eek!',
  sorry: 'Sorry!',
  nope: 'Nope',
  cool: 'Too easy',
  thanks: 'Thank you',
  fire: 'On fire!',
};

// (S, s and L are taken: Sprite paints those in a card's suit colour.)
const COLOURS = { ...PALETTE, A: '#4aa3df', F: '#d9512c', f: '#a5301a', U: '#c8352a', u: '#8e1f18', l: '#f08a7a' };

const HEAD: Grid = [
  '....KKKKK....',
  '..KKYYYYYKK..',
  '.KYYYYYYYYYK.',
  '.KYYYYYYYYYK.',
  'KYYYYYYYYYYYK',
  'KYYYYYYYYYYYK',
  'KYYYYYYYYYYYK',
  'KYYYYYYYYYYYK',
  'KYYYYYYYYYYYK',
  '.KYYYYYYYYYK.',
  '.KyYYYYYYYyK.',
  '..KKyyyyyKK..',
  '....KKKKK....',
];
/** Draws a face's features over the round head; `red` colours the head. */
function face(features: Grid, red = false): Grid {
  return HEAD.map((row, y) =>
    [...row].map((c, x) => {
      const over = features[y]?.[x] ?? '.';
      return over !== '.' ? over : red ? (c === 'Y' ? 'F' : c === 'y' ? 'f' : c) : c;
    }).join(''),
  );
}

const SPRITES: Record<Emote, Grid> = {
  laugh: face([
    '', '', '',
    '...KK...KK...',
    '..K..K.K..K..',
    '.............',
    '.AA.......AA.',
    '.AAKKKKKKKAA.',
    '...KWWWWWK...',
    '...KKUUUKK...',
    '....KKKKK....',
  ]),
  love: [
    '..KKK...KKK..',
    '.KUUUK.KUUUK.',
    'KUllUUKUUUUUK',
    'KUlUUUUUUUUUK',
    'KUUUUUUUUUUUK',
    'KUUUUUUUUUUuK',
    '.KUUUUUUUUuK.',
    '..KUUUUUUuK..',
    '...KUUUUuK...',
    '....KUUuK....',
    '.....KuK.....',
    '......K......',
  ],
  wow: face([
    '', '',
    '..KK.....KK..',
    '.............',
    '...KK...KK...',
    '...KK...KK...',
    '.............',
    '.....KKK.....',
    '....KUUUK....',
    '....KUUUK....',
    '.....KKK.....',
  ]),
  think: face([
    '', '',
    '.......KKK...',
    '..KKK........',
    '....K...K....',
    '....K...K....',
    '.............',
    '......KKKK...',
    '..KK.........',
    '.KkkKKK......',
    '.KkkkkkK.....',
    '..KkkkK......',
    '...KKK.......',
  ]),
  cry: face([
    '', '', '',
    '....K...K....',
    '..KK.....KK..',
    '..AA.....AA..',
    '..AA.....AA..',
    '..AA.KKK.AA..',
    '..AAK...KAA..',
    '..AA.....AA..',
  ]),
  angry: face([
    '', '',
    '..K.......K..',
    '..KK.....KK..',
    '...KK...KK...',
    '...WK...KW...',
    '.............',
    '....KKKKK....',
    '...KWKWKWK...',
    '...K.....K...',
  ], true),
  cheers: [
    '..KKKKKKK....',
    '.KWWWWWWWK...',
    'KWWwWWWwWWK..',
    'KWWWWWWWWWKK.',
    '.KWOWWOWOKYYK',
    '.KOOWOOOOK.YK',
    '.KOYOOYOOK.YK',
    '.KOYOOYOOK.YK',
    '.KOYOOYOOKYYK',
    '.KOOOOOOOKKK.',
    '.KbbbbbbbK...',
    '..KKKKKKK....',
  ],
  crown: [
    '......K......',
    '.....KUK.....',
    'K.....K.....K',
    'KK...KYK...KK',
    'KYK..KYK..KYK',
    'KYYKKYYYKKYYK',
    'KYYYYYYYYYYYK',
    'KYYUYYAYYUYyK',
    'KYYYYYYYYYYyK',
    'KyyyyyyyyyyyK',
    'KKKKKKKKKKKKK',
  ],
  sleep: face([
    '........AAAAA',
    '...........A.',
    '..........A..',
    '.........A...',
    '........AAAAA',
    '..K...K......',
    '...KKK...KKK.',
    '.............',
    '.............',
    '.....KKK.....',
    '.....KUK.....',
    '.....KKK.....',
  ]),
  sneaky: face([
    '', '', '',
    '..KK.....KK..',
    '...KKK.KKK...',
    '..KWWK.KWWK..',
    '...KK...KK...',
    '.............',
    '..K.......K..',
    '...KKKKKKK...',
    '....KWWWK....',
    '.....KKK.....',
  ]),
  scared: face([
    '', '',
    '..KKK...KKK..',
    '.KWWWK.KWWWK.',
    '.KWKWK.KWKWK.',
    '.KWWWK.KWWWK.',
    '..KKK...KKK..',
    'A...........A',
    'A..KKKKKKK..A',
    '...KWKWKWK...',
    '...KKKKKKK...',
  ]),
  sorry: face([
    '', '',
    '....K...K....',
    '..KK.....KK..',
    '..KKK...KKK..',
    '.KWWKK.KWWKK.',
    '.KWKKK.KWKKK.',
    '..KKK...KKK..',
    '.ll.......ll.',
    '.....KKK.....',
    '....K...K....',
  ]),
  nope: [
    '.KKK.....KKK.',
    'KUUUK...KUUUK',
    'KUllUK.KUUUUK',
    'KUUllUKUUUUK.',
    '.KUUUUUUUUK..',
    '..KUUUUUUK...',
    '...KUUUUUK...',
    '..KUUUUUUUK..',
    '.KUUUUKUUUUK.',
    'KUUUUK.KUUUUK',
    'KUUuK...KuUUK',
    'KuuK.....KuuK',
    '.KK.......KK.',
  ],
  cool: face([
    '', '', '',
    'KKKKKKKKKKKKK',
    '.KAKKKKKAKKK.',
    '.KKAKK.KKAKK.',
    '..KKK...KKK..',
    '.............',
    '.........K...',
    '...K....KK...',
    '....KKKKK....',
  ]),
  thanks: face([
    '', '', '',
    '..KKK...KKK..',
    '.K...K.K...K.',
    '.............',
    '.ll.....KK.KK',
    '...K...KUUKUU',
    '...KK..KUlUUU',
    '....KKKKUUUUU',
    '........KUUUK',
    '.........KUK.',
    '..........K..',
  ]),
  fire: [
    '......K......',
    '.....KUK.....',
    '.....KUUK....',
    '..K.KUUUUK...',
    '.KUKUUOUUK.K.',
    '.KUUUOOOUUKUK',
    'KUUUOOYOOUUUK',
    'KUUOOYYYOOUUK',
    'KUUOYYWYYOUUK',
    'KUUOYWWWYOUUK',
    '.KUUOYWYOUUK.',
    '..KKUUOUUKK..',
    '....KKKKK....',
  ],
};

/** An emote; without a label it is decoration (the text next to it says what it is). */
export function EmoteIcon({ emote, size = 26, label }: { emote: Emote; size?: number; label?: string }) {
  return <Sprite rows={SPRITES[emote]} size={size} palette={COLOURS} className="emote" {...(label ? { label } : {})} />;
}

/** An emote on its button: the face of the character who acts it. */
export function EmoteFace({ emote }: { emote: Emote }) {
  return <img src={portraitURL(emote)} width={FACE} height={FACE} alt="" className="emote" draggable={false} />;
}

/** One picture of the act, as large as the act: what the deck shows before you play it. */
export function EmoteStill({ emote }: { emote: Emote }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (g) drawAct(g, emote, stillOf(emote));
  }, [emote]);
  return <canvas ref={ref} {...actCanvas} className="emote acted" aria-hidden="true" />;
}

/** Only an emote's sound: in the lobby, where there are no seats and so no bubbles. */
export function EmoteVoice({ emote }: { emote: Emote }) {
  useEffect(() => emoteSound(emote), [emote]);
  return null;
}

/** An emote in a bubble, acted by its character; with reduced motion one picture of it, and its sound. `stay`: it isn't in a bubble that closes, so it ends on its picture. */
export function LiveEmote({ emote, label, stay = false }: { emote: Emote; label: string; stay?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g) return;
    // Picture and sound start together; a bubble that is replaced takes its sound along.
    const hush = emoteSound(emote, ref.current);
    if (reducedMotion()) {
      drawAct(g, emote, stillOf(emote));
      return hush;
    }
    const t0 = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      // It ends on its last moment: the bubble closes right after.
      const t = Math.min(1, Math.max(0, now - t0) / ACT_MS);
      drawAct(g, emote, stay && t === 1 ? stillOf(emote) : t);
      if (t < 1) raf = requestAnimationFrame(frame);
    };
    drawAct(g, emote, 0);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      hush();
    };
  }, [emote, stay]);
  return <canvas ref={ref} {...actCanvas} className="emote acted" role="img" aria-label={label} />;
}
