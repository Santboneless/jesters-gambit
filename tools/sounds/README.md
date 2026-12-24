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

"Tavern of Tricks": one original tune in two arrangements, synthesised by `tools/music/compose.py`
(Python 3 with numpy + scipy, plus ffmpeg). No samples.

| File | Plays | Arrangement |
|---|---|---|
| `music-loop.mp3` | home, lobby, solo setup | `menu()`: swung drums, walking bass, electric piano, lute, a warbling synth lead |
| `music-game.mp3` | at the game table | `table()`: soft pads, harp, tick-tock, deep bass, a music box with bits of the tune |

```
pip install numpy scipy
python tools/music/compose.py             # rewrites both files
python tools/music/compose.py --wav DIR   # also writes WAV files to listen to
```

Both have the same bars and chords at the same time, so the game fades from one to the other on the beat. How loud the
music is next to the effects, and how much it ducks under each effect, is set in `TRACKS` and `DUCK` in
`apps/web/src/fx/audio.ts`. Chords: `PROG`/`CHORDS`; tune: `MELODY`; how loud each instrument is: the numbers in `menu()`
and `table()`. Keep 36 bars at 96 BPM = 90 s (or change `MUSIC_LOOP` in `audio.ts`).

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
