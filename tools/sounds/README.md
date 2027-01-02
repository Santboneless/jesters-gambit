# Sounds

The game's recorded sounds come from four free packs by **Kenney** (www.kenney.nl), licensed **CC0** (public domain):

| Pack | Used for |
|---|---|
| Casino Audio | card play, deal, shuffle, trick sweep, score chips |
| RPG Audio | coins (points scored), page turn (How to play) |
| Interface Sounds | button clicks, tick boxes, bids, errors, "your turn" |
| Music Jingles | round won or lost, first round, game over, trick won (8-bit and pizzicato) |

The converted files live in `apps/web/public/sounds/` and are committed (~190 KB). `CREDITS.md` there lists every file and its source.
The ZIPs themselves go in `sounds-incoming/`, which git ignores.

## Rebuild or swap a sound

1. Put the four `kenney_*.zip` files in `sounds-incoming/`.
2. Edit the mapping in `convert.sh` if you want a different source file.
3. Run `bash tools/sounds/convert.sh` from the repo root. You need ffmpeg (Windows: `winget install Gyan.FFmpeg`) and Git Bash or WSL.

To add a new sound name, add the file to `convert.sh`, then add the name to `FILES` (and optionally `LEVEL`) in `apps/web/src/fx/audio.ts`.

## Background music

"Tavern of Tricks", synthesised by `tools/music/layers.py` (Python 3 with numpy + scipy, plus ffmpeg). No samples. It is one
piece of 24 bars in 7/4 (106.8 s), in nine layers of the same length that the game fades in and out while it goes on (D-210):

| File | Layer |
|---|---|
| `music-keys.mp3`, `music-pad.mp3` | electric piano; soft synth with the hiss and crackle of a tape |
| `music-bass.mp3`, `music-drums.mp3` | round synth bass; the steady drive |
| `music-tune.mp3` | the lead: the old tune, then a new one that answers it |
| `music-tick.mp3` | the table: a clock, and a harp that remembers bits of the old tune |
| `music-story.mp3` | the story: both tunes on a music box and a flute |
| `music-boss.mp3`, `music-rage.mp3` | a fight: war drums, growl and horns; arpeggio and strings when somebody has little life left |

```
pip install numpy scipy
python tools/music/layers.py              # rewrites all layers
python tools/music/layers.py keys bass    # only these
python tools/music/layers.py --loud       # how loud each mix is, measured
node native/tools/sounds.mjs              # then the same for C#
```

Which layer plays where, and how loud, is the table in `apps/web/src/fx/score.ts`; where you are, every page and table says with
`useMusic` (C#: `Mood`). How much the music ducks under each effect is `DUCK` in `apps/web/src/fx/audio.ts`. In the browser's
console `__jgAudio()` shows the mood and the layers. `tools/music/compose.py` is the tune as it was first written; the bands of the
Clockwork Court (`clockwork.py`, `airship.py`) play that one, each in a lively and a calm version, which the same table mixes.

## The cards' sounds

Every character has its own sound, written as a small score in `apps/web/src/fx/cardsounds.ts` and made on the spot with
Web Audio (no files). Moves (`art/moves.ts`), effects (`fx/cardfx.ts`) and sound start together and use the same times:
`s.hit` is the blow and `s.f(0.3)` is 30 % of the show, so if you retime a move, the blow of its sound moves with it.

- **Toolbox:** `voice` (a throat with vowels, size and growl), `laugh`, `thud`, `debris`, `metal`, `bell`, `whoosh`, `fire`,
  `splash`, `bubbles`, `flap`, `zap`, `thunder`, `creak`, `choir`, `brass`, `run`, `glitter`, `coin`, `knock`, `noise`, `tone`.
- **Notes** are tuned to the music (D minor): `s.maj` and `s.min` are the roots of a chord that fits, a different one per suit.
- **Loudness:** `LEVEL` evens the cards out as a small speaker plays them (measured above 220 Hz): the Titan is about 5 dB
  louder than the Gnome, the Sorcerer loudest. The music dips while a card acts.
- The recorded slap of a played card is lined up with its landing (`SLAP` in `audio.ts`: when the slap comes in each file).
- With reduced motion the character stays in the card, but its sound still plays.
