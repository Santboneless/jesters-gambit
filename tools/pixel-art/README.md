# Pixel art sources

The card figures, suit symbols, card-back emblem, castle tower, score shields and textures are all
pixel grids (one character per pixel) defined in Python and exported to the web app.

| File | What |
|---|---|
| `kit32.py` | Small drawing kit: shapes (ellipse, polygon, line, curve) to a letter grid, with automatic ink lines and light from the top left |
| `figures32.py` | The 32×32 card figures: ranks 1–30, Wizard, Jester |
| `scenery32.py` | Suit icons (18×18), card-back emblem, score shield and digits, d20, bot and dealer badges, castle tower |
| `textures.py` | Writes `apps/web/src/art/textures.css`: parchment, paper grain, felt, stars, battlements, card back, corner ornaments of the high cards |
| `export_ts.py` | Writes `apps/web/src/art/data.ts` |
| `preview.py` | Renders the figures, one row per suit, to a PNG for review: `python3 tools/pixel-art/preview.py out.png 14 30` |
| `sprites.py`, `figures_high.py` | The palette and suit colours (in use), and the original 16×16 figures (archive, no longer exported) |

Needs Python with `numpy` and `Pillow`. After changing a drawing, run:

```sh
python3 tools/pixel-art/export_ts.py
python3 tools/pixel-art/textures.py   # only if you changed textures
```

Materials (light / main / dark letters) are in `RAMP` in `kit32.py`.

Palette letters: `S`/`s`/`L` = suit main/dark/light (recoloured per suit), `K` outline, `k`/`h` skin,
`W` white, `Y`/`y` gold, `B`/`b` brown, `M`/`m` metal, `G`/`g` goblin green, `T`/`t` troll, `P`/`p` purple,
`D`/`d` dark cloth, `R` red, `O` orange, `.` transparent.
Added for the high figures 14–30 (D-055): `N`/`n` stone, `F` fire yellow (glow), `Q`/`q` sea teal (water,
scales), `E`/`e` bone and horn, `C`/`c` lion fur.

Ranks 14–30 follow the same rules as 1–13: a readable silhouette at 16×16 first, natural colours for the
body (fur, stone, scales, bone, fire, skin) and the suit colour on a clear secondary area of about 20–40%
(clothing, mane, wing feathers, robe, rune, sash, crest), so the four suits stay distinct. For creatures
with tricky outlines it helps to paint only the fills and add the `K` outline around them afterwards.

Design canvas with all boards (cards, suits, table, scoreboard): "Wizard Online – Card Designs" in the owner's claude.ai artifacts.
