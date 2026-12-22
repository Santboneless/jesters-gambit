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

"The Jester's Gambit": one original theme in two arrangements, written and mixed by `tools/music/compose.py`
(Python 3 with numpy + scipy, plus ffmpeg). It plays recorded instruments from the VSCO 2 Community Edition (CC0),
downloaded on first use into `tools/music/.samples`.

| File | Plays | Arrangement |
|---|---|---|
| `music-loop.mp3` | home, lobby, solo setup | `menu()`: a lively tavern band |
| `music-game.mp3` | at the game table | `game()`: the same tune, calm and sparse |

```
pip install numpy scipy
python tools/music/compose.py             # rewrites both files
python tools/music/compose.py --wav DIR   # also writes WAV files to listen to
```

Both have the same bars and chords at the same time, so the game fades from one to the other on the beat. How loud the
music is next to the effects, and how much it ducks under each effect, is set in `TRACKS` and `DUCK` in
`apps/web/src/fx/audio.ts`. Chords: `PROG`/`CH`; tune: `TUNE_A`, `TUNE_B`, `SONG_C`, `TURN`; how loud each instrument is:
`gain` in the two functions and `LOUD`. Keep 36 bars at 96 BPM = 90 s (or change `MUSIC_LOOP` in `audio.ts`).

## Rank voices and particles

Each card rank also has a short generated chiptune "voice" (`apps/web/src/fx/synth.ts`) and a pixel particle effect (`apps/web/src/fx/particles.ts`). Both are plain code, so tune them there:

| Rank | Voice | Particles |
|---|---|---|
| 1 Gnome | two tiny squeaks | dirt puff |
| 2 Goblin | cackle | green sparks |
| 3 Peasant | soft thud | straw |
| 4 Archer | bowstring + whoosh | arrow streaks |
| 5 Monk | temple bell | golden halo |
| 6 Witch | wobbly falling spell | purple bubbles |
| 7 Knight | steel clank | metal sparks |
| 8 Crusader | heraldic call | white cross flash |
| 9 Troll | growl + stomp | dust clouds, table shakes |
| 10 Necromancer | eerie sinking chord | dark wisps |
| 11 Queen | sparkling arpeggio | gems |
| 12 King | brass fanfare | gold coins |
| 13 Dragon | roar + fiery hiss | fire burst, table shakes hard |
| Wizard (Z) | thunderclap, rising spell, shimmering chord | screen flash, lightning from the sky, spinning magic circle, starburst, "WIZARD!"; the card swells and glows |
| Jester (N) | slide whistle, hat bells, wah-wah, honk | confetti cannons from both corners, juggling balls, rainbow rings, "HA HA!"; the card wobbles |

Each suit shifts the voice to its own key and tints the effect. Ranks 14–27 (12-player decks) reuse the Troll…Dragon effects at a higher pitch.
