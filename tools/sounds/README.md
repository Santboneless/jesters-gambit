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

## Rank voices

Each card rank also has a short generated chiptune "voice" (`apps/web/src/fx/synth.ts`), timed to its move. It is plain code, so tune it there. The effects that go with the moves are in `apps/web/src/fx/cardfx.ts` (see `docs/DESIGN.md`).

| Rank | Voice |
|---|---|
| 1 Gnome | two tiny squeaks |
| 2 Goblin | cackle |
| 3 Peasant | soft thud |
| 4 Archer | bowstring + whoosh |
| 5 Monk | temple bell |
| 6 Witch | wobbly falling spell |
| 7 Knight | steel clank |
| 8 Crusader | heraldic call |
| 9 Troll | growl + stomp |
| 10 Necromancer | eerie sinking chord |
| 11 Queen | sparkling arpeggio |
| 12 King | brass fanfare |
| 13 Dragon | roar + fiery hiss |
| Wizard (Z) | thunderclap, rising spell, shimmering chord |
| Jester (N) | slide whistle, hat bells, wah-wah, honk |

Each suit shifts the voice to its own key and tints the effect. Ranks 14–27 (12-player decks) reuse the Troll…Dragon effects at a higher pitch.
