# Pixel art sources

The card figures, suit symbols, card-back emblem, castle tower, score shields and textures are all
pixel grids (one character per pixel) defined in Python and exported to the web app.

| File | What |
|---|---|
| `kit.py` | Drawing kit of the card figures: shapes painted as volumes in five tones per material, light from the top left, coloured contours, one ink outline |
| `figures32.py` | The 32×32 card figures: ranks 1–30, Wizard, Jester (D-058) |
| `kit32.py` | The older, simpler kit, still used by `scenery32.py` |
| `scenery32.py` | Suit icons (18×18), card-back emblem, score shield and digits, d20, bot and dealer badges, castle tower |
| `textures.py` | Writes `apps/web/src/art/textures.css`: parchment, paper grain, felt, stars, battlements, card back, corner ornaments of the high cards |
| `export_ts.py` | Writes `apps/web/src/art/data.ts` |
| `preview.py` | Renders the figures, one row per suit, to a PNG for review: `python3 tools/pixel-art/preview.py out.png 14 30` |
| `sprites.py`, `figures_high.py` | The palette and suit colours (in use), and the original 16×16 figures (archive, no longer exported) |

Needs Python with `numpy`, `scipy` and `Pillow`. After changing a drawing, run:

```sh
python3 tools/pixel-art/export_ts.py
python3 tools/pixel-art/textures.py   # only if you changed textures
```

Card figures: materials are in `RAMPS` in `kit.py` (deep, shade, main, light, highlight). Their letters are
assigned automatically; the suit's seven tones are `α`–`η`, and `suit_tones()` must match `suitVars()` in
`apps/web/src/art/Pixel.tsx`. Each figure should read at the size of a played card (about 45 px): one clear
pose, a large head or action, and the suit colour on clothing, wings, mane or background.

Scenery and the archived figures use fixed letters (light / main / dark in `RAMP` in `kit32.py`): `S`/`s`/`L` = suit main/dark/light (recoloured per suit), `K` outline, `k`/`h` skin,
`W` white, `Y`/`y` gold, `B`/`b` brown, `M`/`m` metal, `G`/`g` goblin green, `T`/`t` troll, `P`/`p` purple,
`D`/`d` dark cloth, `R` red, `O` orange, `.` transparent.
Added for the high figures 14–30 (D-055): `N`/`n` stone, `F` fire yellow (glow), `Q`/`q` sea teal (water,
scales), `E`/`e` bone and horn, `C`/`c` lion fur.

Design canvas with all boards (cards, suits, table, scoreboard): "Wizard Online – Card Designs" in the owner's claude.ai artifacts.
