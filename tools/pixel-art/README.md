# Pixel art sources

The card figures, suit symbols, card-back emblem, castle tower, score shields and textures are all
pixel grids (one character per pixel) defined in Python and exported to the web app.

| File | What |
|---|---|
| `kit.py` | Drawing kit of the cards: shapes painted as volumes in five tones per material, light from the top left, coloured contours, one ink outline |
| `characters.py` | The characters: ranks 1–30, Sorcerer, Jester, each a puppet of parts. `a.part(name, x, y)` starts a part with its joint; `on` is the part it hangs from, `tip` makes it bend (tails, hair, necks), `alt` draws something only a move shows (an open mouth, an opened fan) |
| `scenes.py` | The place behind each character: full-card backgrounds, 48×70 |
| `clockwork.py`, `clockwork_scenes.py` | The Clockwork Court (D-084): characters and scenes of the steampunk theme, same kit |
| `clockwork_machines.py`, `clockwork_powers.py` and their `_scenes.py` | Its high cards 14 to 30 (17, 18, 21, 25 are in `clockwork.py`) |
| `bosses_clockwork.py` | The seventeen bosses of the Clockwork Court as they are, without a card (D-204): each begins with its card's puppet and gets clothes, things and one strong colour of its own. `pix` stamps single pixels, `windkey` puts a key in somebody's back. Part names and joints stay the card's. Look: `figures.py`; write: `export_bosses.py clockwork` |
| `clockwork_skin.py` | Its table, page, chimneys and cogs: writes `skin.ts` and `textures.css` in `apps/web/src/themes/clockwork/` |
| `places_clockwork.py` | The 26 pictures of its story book (`places_kit.py`, 136×96, D-205). The colours of the whole journey stand together at the top (`ramp`): one palette and one light for each place. Tools: `bands` for calm skies (little dithering keeps the file small), `shine` and `swap` for the light of a lamp, `ob` for things with an outline, `ink` for the front layer. Look: `python3 tools/pixel-art/places_kit.py out.png goblin,by 5 clockwork`; write: `export_places.py clockwork` |
| `export_cards.py` | Writes `apps/web/src/art/cards.ts` (characters and scenes); with a theme's name its `themes/<theme>/cards.ts` |
| `figures.py`, `bosses.py` | The bosses as they are, without a card (D-204): clothes, things and colours of their own on the joints of their card, so that `moves.ts` fits both. `python3 tools/pixel-art/figures.py out.png goblin,queen 6` shows the card beside the figure; `export_bosses.py [clockwork]` writes `figures.ts`. Where a face is: `boss-<id>` in `apps/web/src/art/portraits.ts` |
| `places_kit.py`, `places.py` | The pictures of the story book (136×96, D-205), a back and a front layer with the boss between them. `places.py`: the Old Kingdom's 26, with tools of their own (`grade` for skies, `light`, `leafage`, `grass`, `card`, `candle`, `carved` for a character in stone). Every picture has a palette (`ramp`), one light and one mood; a boss stands before something of another colour than itself. Look: `python3 tools/pixel-art/places_kit.py out.png goblin,by 5` |
| `export_places.py` | Writes `apps/web/src/art/places.ts`; then `node native/tools/bake.mjs` |
| `kit32.py` | The older, simpler kit, still used by `scenery32.py` |
| `scenery32.py` | Suit icons (18×18), card-back emblem, score shield and digits, bot and dealer badges, castle tower |
| `kit.mjs` | The shapes and materials of `kit32.py` in JavaScript, for the files that end in `.mjs`: they run without installing anything |
| `covers.mjs` | The card backs that players earn (48×70) and the emblems of the tablecloths (32×32, D-133): `node tools/pixel-art/covers.mjs [sheet.html]` writes `apps/web/src/art/covers.ts`. A cloth's colours and weave are in `apps/web/src/covers.ts` |
| `coin.py` | The two sides of the coin (56×56, D-161), with the same kit; how it turns is `apps/web/src/coin.ts` |
| `keepsakes.py` | The keepsakes of the Road (44×44) and the five rooms they stand in (136×48, D-160), with the kit of the characters: `python3 tools/pixel-art/keepsakes.py [sheet.png [names…]]` writes `apps/web/src/art/keepsakes.ts`, and sheets to look at (`ZOOM=8` for large ones) |
| `crownsign.mjs` | The Crown alone, 20×20, for the corner of its card: writes `apps/web/src/art/crownsign.ts` |
| `modes.mjs` | The signs of the modes (24×24) and the hand of the examples (D-158): writes `apps/web/src/art/modesigns.ts` and, for the home page, `homesigns.ts` |
| `signs.mjs` | The signs of the achievements (18×18, D-131): `node tools/pixel-art/signs.mjs [sheet.html]` writes `apps/web/src/art/signs.ts`, and a sheet to look at |
| `textures.py` | Writes `apps/web/src/art/textures.css`: parchment, paper grain, felt, stars, battlements, card back, corner ornaments of the high cards |
| `export_ts.py` | Writes `apps/web/src/art/data.ts` |
| `preview.py` | Renders whole cards, one row per suit, to a PNG for review: `python3 tools/pixel-art/preview.py out.png 14,20,30` (scale and theme may follow: `… 1,wizard 3 clockwork`) |
| `sprites.py`, `figures_high.py` | The palette and suit colours (in use), and the original 16×16 figures (archive, no longer exported) |

Needs Python with `numpy`, `scipy` and `Pillow`. After changing a drawing, run:

```sh
python3 tools/pixel-art/export_cards.py  # characters and scenes
python3 tools/pixel-art/export_cards.py clockwork   # the same for the steampunk theme
python3 tools/pixel-art/export_bosses.py  # the bosses without a card (or: … clockwork)
python3 tools/pixel-art/clockwork_skin.py           # its table, page and chimneys
python3 tools/pixel-art/export_places.py # the pictures of the story book
python3 tools/pixel-art/export_places.py clockwork  # the pictures of its story book
python3 tools/pixel-art/export_ts.py     # icons, shields, castle
python3 tools/pixel-art/textures.py   # only if you changed textures
```

Card figures: materials are in `RAMPS` in `kit.py` (deep, shade, main, light, highlight). Their letters are
assigned automatically; the suit's tones are `α`–`ν` (0–6 for figures, `air` for skies and mist), and `suit_tones()` must match `suitTones()` in
`apps/web/src/art/cardart.ts`. Each figure should read at the size of a played card (about 45 px): one clear
pose, a large head or action, and the suit colour on clothing, wings, mane or background.

Coordinates are units: 0–32 is the width of a card, 1.5 pixels each. Draw wings and tails on past the edge: the card
hides them until the character leaps out. Parts used first lie at the back. How each one moves is in
`apps/web/src/art/moves.ts`, by part name and in the same units; the sparks that go with it are in `apps/web/src/fx/cardfx.ts`.

Scenery and the archived figures use fixed letters (light / main / dark in `RAMP` in `kit32.py`): `S`/`s`/`L` = suit main/dark/light (recoloured per suit), `K` outline, `k`/`h` skin,
`W` white, `Y`/`y` gold, `B`/`b` brown, `M`/`m` metal, `G`/`g` goblin green, `T`/`t` troll, `P`/`p` purple,
`D`/`d` dark cloth, `R` red, `O` orange, `.` transparent.
Added for the high figures 14–30 (D-055): `N`/`n` stone, `F` fire yellow (glow), `Q`/`q` sea teal (water,
scales), `E`/`e` bone and horn, `C`/`c` lion fur.

The first designs (cards, suits, table, scoreboard) were drawn on a canvas outside the repository.
