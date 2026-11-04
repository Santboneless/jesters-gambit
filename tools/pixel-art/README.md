# Pixel art sources

The card figures, suit symbols, card-back emblem, castle tower, score shields and textures are all
pixel grids (one character per pixel) defined in Python and exported to the web app.

| File | What |
|---|---|
| `sprites.py` | 16×16 figures for ranks 1–13, Wizard, Jester, 9×9 suit icons, card-back emblem, palettes |
| `figures_high.py` | 16×16 figures for ranks 14–30 (Griffin … Titan), merged into `sprites.FIGURES` |
| `preview.py` | Renders all figures, one row per suit, to a PNG for review: `python3 tools/pixel-art/preview.py out.png 14 30` |
| `scenery.py` | Castle tower generator, score shield + 3×5 pixel digits (also used for the design canvas) |
| `export_ts.py` | Writes `apps/web/src/art/data.ts` |
| `textures.py` | Writes `apps/web/src/art/textures.css` (parchment edge, paper speckles, stars, battlements) |

Edit a sprite in `sprites.py` (rows must keep the same length), then run:

```sh
python3 tools/pixel-art/export_ts.py
python3 tools/pixel-art/textures.py   # only if you changed textures
```

Palette letters: `S`/`s`/`L` = suit main/dark/light (recoloured per suit), `K` outline, `k`/`h` skin,
`W` white, `Y`/`y` gold, `B`/`b` brown, `M`/`m` metal, `G`/`g` goblin green, `T`/`t` troll, `P`/`p` purple,
`D`/`d` dark cloth, `R` red, `O` orange, `.` transparent.

Design canvas with all boards (cards, suits, table, scoreboard): "Wizard Online – Card Designs" in the owner's claude.ai artifacts.
