# Sound credits

All recorded sounds in this folder come from **Kenney** (www.kenney.nl) and are released under
**Creative Commons Zero (CC0)**: http://creativecommons.org/publicdomain/zero/1.0/
Credit is not required, but we give it gladly. Thank you, Kenney!

They were converted from OGG to mono 96 kbps MP3 and peak-normalised. The shuffle was also trimmed to 1.6 s.
The conversion commands are in `tools/sounds/README.md`.

| File | Source pack | Original file |
|---|---|---|
| play-1…4.mp3 | Casino Audio 1.1 | card-place-1…4.ogg |
| deal-1…3.mp3 | Casino Audio 1.1 | card-slide-1, 3, 5.ogg |
| shuffle.mp3 | Casino Audio 1.1 | card-shuffle.ogg (trimmed) |
| sweep.mp3 | Casino Audio 1.1 | card-fan-1.ogg |
| chip-1, chip-2.mp3 | Casino Audio 1.1 | chips-stack-1, 3.ogg |
| dice-shake.mp3 | Casino Audio 1.1 | dice-shake-1.ogg |
| dice-1, dice-2.mp3 | Casino Audio 1.1 | dice-throw-1, 3.ogg |
| coins.mp3 | RPG Audio | handleCoins.ogg |
| page.mp3 | RPG Audio | bookFlip1.ogg |
| click.mp3 | Interface Sounds | click_002.ogg |
| toggle.mp3 | Interface Sounds | toggle_001.ogg |
| select.mp3 | Interface Sounds | select_002.ogg |
| error.mp3 | Interface Sounds | error_004.ogg |
| turn.mp3 | Interface Sounds | pluck_001.ogg |
| round-good.mp3 | Music Jingles | 8-Bit jingles/jingles_NES12.ogg |
| round-bad.mp3 | Music Jingles | 8-Bit jingles/jingles_NES11.ogg |
| round-start.mp3 | Music Jingles | 8-Bit jingles/jingles_NES05.ogg |
| game-over.mp3 | Music Jingles | 8-Bit jingles/jingles_NES13.ogg |
| trick-won.mp3 | Music Jingles | Pizzicato jingles/jingles_PIZZI02.ogg |

The music, "Tavern of Tricks", is original and made for this game; it belongs to the project. One tune in six
arrangements, all synthesised without samples:
- `music-loop.mp3`: the menus (`tools/music/compose.py`)
- `music-game.mp3`: at the table
- `music-loop-clockwork.mp3`, `music-game-clockwork.mp3`: the same two for the Clockwork Court (`tools/music/clockwork.py`)
- `music-loop-airship.mp3`, `music-game-airship.mp3`: and once more, played by the airship's band (`tools/music/airship.py`)

The cards' own sounds (one per character, plus the Sorcerer and the Jester) are not files.
They are generated live by `apps/web/src/fx/cardsounds.ts`.
