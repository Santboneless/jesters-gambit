# Design notes: the "tavern table" layout (D-053)

The look stays the same (pixel-art cards, Alagard, parchment, wood and ink, sounds, particles, the turn
wheel); this is about layout, hierarchy and spacing. Code: `apps/web/src/shell.tsx` (shared pieces),
`table.tsx` (classic), `extreme.tsx` (Sealed Fate), `styles.css` (the "GAME SCREEN" section at the end).

## The game screen: one viewport

While a table is mounted, `useGameScreen()` puts `game-screen` on `<body>`: the page stops scrolling,
the parchment fills the whole window (`100dvh`, thin edge) and the castle towers are hidden (D-082).
The table is a CSS grid with one column and four rows:

```
┌ top bar ─────────────────────────────────────────────┐  auto: round · trump chip · bid meter · badges · teams · scoreboard, sound, Rules, Menu
│ arena: plates round the table, the trick, and in the  │  minmax(0, 1fr): takes what is left
│   middle the action bar: turn wheel, prompt, controls │  fixed height (D-085), lifted over your card (`--words-b`)
└ hand dock ────────────────────────────────────────────┘  auto: one overlapping row of cards
```
In lessons (and in small windows that aren't wide) the action bar has a row of its own between arena and hand (`.apart`).

**Lower windows on a computer** (521 to 760 px high: a browser that is not on full screen) show the same table, only smaller (D-174): `tableScale()` goes below 1,
and words, plates and cards shrink together. Never give them a layout of their own.

**Phones on their side** (up to 520 px high, at least 1.3 times as wide; D-141) have the same four parts, but
nothing stands above what it could stand beside (`lowLayout()` in `tablelayout.ts`, `low.css`, `LOW_QUERY` in `scale.ts`):

```
┌ top bar: one line ────────────────────────────────────┐
│ [plate][card]        [plate][card]        [card][plate] │  or the card below the plate, where that makes it bigger; many players: narrow plates without the shield
│  turn wheel   [your plate][your card][ the words     ]  │  one row, as high as your card; a panel (side bet, sword, seals) has the whole width and grows upwards
└ hand ─────────────────────────────────────────────────┘
```
The wheel is there if it has 205 px. In lessons your card moves to the left and the Jester has the rest of the row.

- **Round summary / game over** is an overlay over the arena only (`TableOverlay`), so the top bar and its
  Menu stay usable (it lies over action bar and empty hand too). The action bar hides while it shows.
  What there is to read goes into it as children and scrolls; buttons go into `foot` and are always in sight (D-127).
- **A panel in the action bar** (side bets, sword, seals) may grow as far as the top bar. When it needs more, `useBarOverflow()` sets
  `tight` (it takes the turn wheel's room and your card's), and then only the panel scrolls (D-127). After changes to any of this:
  `REACH=all npx playwright test -c e2e --project=chromium reach`; it plays every mode with 3 to 12 players in five windows.
- **Turn wheel** (D-054): centred directly above the prompt, in its own row of the action bar (74 px,
  kept while turns are played, so nothing jumps); it only exists while someone has to bid, play, choose
  trump or adjust bids, so it never shows over a summary or the coin. See "Turn wheel" below.
- **Hand dock**: cards are scaled with `--hand-zoom` (phones: × `--hand-boost`, up to 1.6 with five
  cards or fewer, never wider than the row; at least 64 px wide) and overlap just enough to fit:
  `margin-left: clamp(-cw × max-overlap, (100% − n × cw) / (n − 1), 10px)` with `cw = 150px × zoom` and
  `max-overlap` 0.7 (0.55 on touch screens). Past that the dock scrolls sideways with snap. Unplayable
  cards are darkened (not transparent, since they overlap). The dock glows gold on your move.
- **Sealed Fate in narrow windows** (`.two-rows`, D-106): 15 cards in two rows, the front one over the lower half of the other,
  no scrolling. The dock keeps the height of two rows for the whole round; the turn wheel gives up its room on phones up to 780 px high.
- **The coin** (D-161) has a stage of its own over the whole table; the bar at the top stays. See "The coin" below.
- **The connection banner** floats over the game instead of pushing it down.
- **End of a round**: the last trick is held until its last character is back in the card (1.7–2.3 s) ("Ana wins the trick · Round 3 results in a moment…")
  and swept like any other, then the summary pops in opaque (only the backdrop fades). After a reload it
  shows at once.

## Turn wheel (`turnwheel.tsx`, D-054)

Three fixed slots, as shares of the wheel's width: margin 2% · before 26% · gap 3% · **now 38%** · gap 3% ·
next 26% · margin 2%. The wheel is a reel: every seat sits on a strip in turn order at one slot pitch
(38/2 + 3 + 26/2 = 35% of the width), and the strip slides so names pass through the slots; a name's chip
width and font interpolate between the slot sizes, and past a side slot it shrinks into the rim with its
outer edge fixed, so no two chips ever overlap and none leaves the wheel (an e2e test checks this at
1366×768, 390×844 and 320×700 with 20-character names). Names tilt at most 5°.

Fitting: each name gets the largest font that fits its slot, from `--tw-font-now` (`--fs-l`, phones
`--fs-m`) or `--tw-font-side` (`--fs-m`, phones `--fs-s`) down to 12 px, measured on a canvas with the
chip's own font; below 12 px it is cut with "…" and the full name is the chip's title. Width 520 px
(phones 400 px), never wider than its slot; the rim and spokes turn with the reel as decoration.
"You" for yourself; gold-on-plum (red for you) for the player to act.

## The cards (D-061, D-064, D-065)

One picture fills the card (48×70 art pixels): a scene, and the character in front of it across the full width. On top:
a pennant in the suit's colour with the number and the suit icon (top left, so it shows in a fanned hand) and a ribbon
with the name. The sky and mist of a scene take the suit's colour (`air` tones), its props keep their own, and a light
haze sets it back behind the character. Everything is colour-swapped, so one drawing serves all six suits.

**Tiers.** `PixelCard` sets `data-tier` on ranks 14–30; the rest is CSS. A metal frame replaces the suit's: legendary
14–19 silver, mythic 20–25 gold (a shimmer sweeps over it on the table), divine 26–30 iridescent (its colours turn on the
table). A played high card lands with a small lift and a glow, stronger by tier.

**Coming to life.** `LivingCard` plays a show of 1.4–1.9 s as a card lands: the character steps out of the card, does the
one thing only it does, and goes back in. Each is a puppet of separate parts (head, jaw, arms, weapon, wings, tail) with
joints; `art/moves.ts` holds its move as keyframes per part: wind up slowly, strike fast (`!`), settle. No two characters
share a move: the King rises and points at you, the Queen snaps her fan open. In the card it is behind the number and
the name; out of it, it stands in front of the number (D-067). Nothing moves with reduced motion.

**Effects.** `fx/cardfx.ts` has one scripted effect per character, timed to its move (`hit` is the blow). Rules: same pixel
size as the character; ink outline, flat colours that cool down with age; start at the mouth, blade or hoof that causes it;
flashes, rings and explosions go *behind* the character, so its face stays readable. Fewer pieces on phones. Heavy hits
shake the table (`QUAKE`).

**Sound.** `fx/cardsounds.ts` has one score per character on the same clock as the move and the effects: what you see is
what you hear (the Hydra's three bites, the Archer's string and then the arrow hitting something off to the right). See
`tools/sounds/README.md`.

**Faces and arms (D-159, the owner's eye).** People have small eyes and a small mouth: a few dark pixels under a brow say more than
a white eye with a pupil, which soon looks like a doll. Arms start at a shoulder, bend at an elbow and end in a hand that does
something; a fist that floats beside a head looks wrong. A limb that goes up in a move is a part of its own with its joint at the shoulder
(`alt`), and what the hand holds follows the hand (the Peasant's fork in `moves.ts`).

## Boss battles (`boss.tsx`, D-070)

**The book** (`book.tsx`, `bookart.ts`, `bookplan.ts`, D-205): the tale is told in a book that fills the screen, a leather one with a clasp or one of brass with gears
that turn. On the left page lives the picture of the place (`art/placeart.ts`: back, others, lights, the boss, front, what is in the air; the layers come together when it
opens; the boss breathes and shows its own move once when the words are all there), on the right are its name and the words, letter by letter. One cell of the book is one pixel of
the picture, a whole number of device pixels. Upright phones have one page above the other. A press anywhere, Enter, Space or right: first the whole text, then the next page; left: back; *Skip* and
Escape shut it, and it counts as told. It opens by itself when there is something new: the world and the letter, `arrive` before you meet somebody, `after` when it is won (`tales.ts`). No piece is longer
than 45 words. **The shelf:** two books before anything has been told; opening one puts its look on. *The books* leads back to it, *The tale so far* to a list of everything told. With *less motion* nothing turns or moves.

Three screens. **The way** (`storypage.tsx`, `storypage.css`, D-196): the next stop, large, with its place and the one golden button, in sight at once in every window. Below it all stops in play order,
to the right, down and back to the left (6 in a row, 3 on a phone held upright), joined by a dotted path that turns red behind you: small windows on the places, with name and stars; beaten ones have a tick,
those to come have their shutters closed. In the story nobody is a card: a boss is its figure (`LivingFigure`, `MeetPlace`), also in the entrance and in *you against it*. Only the Sorcerer is called by cards, the ordinary ones of the deck.
**Meet:** the boss at its place, a press shows what it can do, a line in a speech bubble, how it plays, its own rule, life; the way back is at the top left. **Battle:**
the normal table with a strip under the top bar (`GameTable`'s `banner`): your life on the left, the boss's on the right,
its face between them. The boss's seat is right below the face, at the top of the table opposite you (D-072); its speech
bubble comes out beside that seat (on phones: below the face). Both bars empty towards the edges. The bars move only when the round's last trick has been swept; the
number floats up and a pale ghost shows what was lost. The boss speaks after every round (about 5 s; on phones
no greeting, because the bubble would cover the seats). `verdict` replaces the winner on points in the final ribbon.

**Only damage and your own score count** (D-197; `fightsum.ts` has the numbers and words, `fightresult.tsx` and `fight.css` what you see, `GameTable`'s `fight` switches it on, for the story and the Road alike; in C#
`FightWords.cs` and `FightPages.cs`). The *plates* of the others have a name, bid, tricks, turn, dealer and markers, but no shield and no "+30"; they are narrower by that (`shield` in `useSeating`), and the cards are bigger for it. Your own plate
keeps its shield. The boss's tag stands beside its bid. *After a round:* the ribbon with your bid, your tricks and your points; two big numbers, what the boss lost and what you lost; one line that says why it
hurt you ("Grik kept a bid of 3: 50 points against you."); and what came to your blow, one item each, with the same words as on the table before. *At the end:* the stars, what is left, your best blow, the bids you
kept, then the last round. *The scoreboard* (S) is the history of the fight: from the first lives every row leads to the lives after it, and a test adds it up. With a partner (Dax) both count by halves, and it says so wherever a number is a half;
the plates have a stripe in the colour of their life bar, and PARTNER or WITH DAX. Where the boss doesn't sit below its face (a partner sits there, or there are seven at the table) it speaks from its life bar (`boss-aside`).
Pictures of any boss at any moment, with what is covered or cut: `node tools/look/fights.mts <folder> bosses=king,demon moments=full,both`.

**Difficulty** (D-074): a row of four buttons on the list and before a battle; green, blue, red, purple. **The Sorcerer** (D-075):
purple instead of parchment (tile, life bar, glow). His entrance (`summon.tsx`, 5 s, a click skips to the end) is painted on
one coarse pixel grid: stars, magic circle, light, lightning; the cards and the character are the game's own.
The cards of all beaten bosses circle in two rings that turn against each other (ten outside, the rest inside, D-196). With reduced
motion only his card and words are shown.

**Rules at hand** (`ruletips.tsx`, D-076): chips with a pop-up below them, short points only. Hover opens, a click or tap pins,
Escape or a click elsewhere closes. On phones the Rules button is a "?" next to the menu.

## Tokens (`:root` in styles.css)

| Group | Tokens |
|---|---|
| Colours | `--ink` `--muted` `--paper` `--paper-light` `--cream` `--edge` `--gold` `--gold-light` `--gold-dark` `--wood` `--wood-hover` `--wood-dark` `--felt` `--felt-dark` `--plum` `--plum-light` `--night` `--red` `--crimson-dark` `--green` `--focus` |
| Spacing | `--sp-1` … `--sp-7` = 4 / 8 / 12 / 16 / 24 / 32 / 48 px |
| Shape | `--radius: 0` (pixel look); shadows `--shadow-drop`, `--shadow-drop-s`, `--shadow-soft` (hard, no blur) |
| Type | UI `--fs-s` 16, `--fs-m` 20, `--fs-l` 24 px; display `--fs-display-s` 32, `--fs-display-l` 44 px. Labels under 16 px use Pixelify Sans (Alagard is unreadable that small). |
| Stacking | `--z-table` 1 · `--z-hand` 10 · `--z-overlay` 30 · `--z-herald` 40 · `--z-modal` 80 · `--z-toast` 90 |
| Game sizes | `--hand-zoom`, `--trick-zoom` (on `.table.game`), `--seat-hw` / `--seat-hh` (half a plaque, on `.arena`) |

Buttons: `.primary` (gold, one per screen area) > default (wood) > `.ghost` (text-like); `.danger`.
On touch screens every control is at least 44 × 44 px.

## Seat placement

You sit at the near side of a big round table seen in perspective (D-089, D-091). `tablelayout.ts` has all the numbers, in px of
the arena; `useSeating()` in `shell.tsx` measures the arena and hands out a `Place` per player: the middle of the plate,
the middle of the card, and the card's zoom.

- **One rule, yours too:** a card lies on the table in front of its player: inside the rim, beside or below the plate,
  touching no other card (7 px apart, tilt included), nobody's nearer than yours. Yours is right in front of your hand.
  A browser test checks all of it for 3 to 12 players (the arena's `data-table` tells it where the table is).
- **The middle is free** for the turn wheel and the prompt (`words` in `tablelayout.ts`: how high, and how wide they may be).
- Turn order goes clockwise: up the left side, along the back, down the right side.
- **Depth:** what is nearer is bigger. The back row is smallest, then the sides, then your card.
- `ringLayout()` tries ways to sit round the table, from big cards to small ones, and takes the first that fits the rule. The
  words may take two shorter lines if that makes the cards clearly bigger.
- Phones on their side: `lowLayout()`, see above.
- Narrow windows with up to 5 players: `phoneLayout()`, a column per opponent. More players: `phoneCards()`, a strip of seat chips and
  a fixed place with a name for every card. Where that leaves cards too small to see (low windows), your card is the first in the row (`lowCards()`). (Made for upright phones, which now ask to be turned; it stays for narrow windows on a computer.)
- The "Winning" tag sits on the lower edge of the card, also in front of a character that is out of it, so that it covers nobody's plate
  and no face. During a trick it slides from card to card; "Wins!" appears on the winner's card at once.
- Flights are CSS (`card-in-depth`, `sweep-in-depth`): from the player's plate, small and tilted away, or big from your
  hand; an arc, and down onto the shadow. The whole trick leaves for the winner's plate, or towards you.
- `.trick` lies in front of plates and words, so cards fly over them; a panel that grows over the table (`.over`) lies in
  front of everything on it.

**How a bid stands** (`stakes.tsx`, D-105) lies behind the words of a plate (`.stake`) and never changes its size: yours
green when exactly reached, red with a heartbeat while your card is winning a trick you don't want, cracked when the bid is
lost; the others only green squares and the crack.

Plaques show: shield with the score, name (ellipsis), dealer coin, bot icon (level in its label),
team colour (left border + badge), bid/won pips (■ won toward the bid, □ still needed, red ✕ beyond
the bid; "won/bid" text above 6; screen readers get "bid 2 · won 1"), and the mode extras (half-blind
cards, side bet, chaos, double-edged sword). The active seat has a gold outline that pulses
(still with reduced motion); offline seats are dimmed with "offline".

## Buttons at the top, the Menu, the keyboard (D-098)

- **Top right** (`menu.tsx`): scoreboard, sound, Rules, Menu. What you look at during a game has a button; the Menu is for
  going on, starting again and leaving. New things that are rarely needed become a tile in its last row, not a fourth big button.
- **Keys** (`keys.ts`): a screen, table or dialog says `useKeys({ again: restart })`, by the name of the action (D-170); what opened last is asked first, and a dialog
  (`cover`) keeps keys from what lies below. Never add a `keydown` listener for a shortcut.
- **Choosing is not playing.** Numbers and arrows move the focus, Space or Enter presses (`tablekeys.ts`). New controls at the
  table need nothing but a place in the list `MOVES` there.
- What can't be undone asks once; the same key again says yes (`confirmKey` in `dialog.tsx`).
- Every shortcut stands on its button (`<KeyCap>`), in Settings under Keys, where there is a
  mouse; phones don't show them.
- **A controller** (D-117) presses these same keys (`controller.ts`; in C# `Controller.cs`), so a new screen works with it if it
  works with the keyboard. While one is used, `html.pad` is set: thicker frames, buttons instead of keys (`<PadButton>`), and the
  hints at the lower right (`controllerhints.tsx`). Name buttons by their place, never by a letter, colour or brand.

## Settings, and which key does what (D-170)

One dialog (`prefs.tsx`), the same from the home page and from the Menu of a running game. Four pages: **General** (your name, animations,
full screen), **Sound**, **Look** (theme, card back, tablecloth), **Keys**. What there is to set, its words and its place in the save are a
list, `prefslist.ts`, so that the C# version can use the same; what only a program can do is a page of its own there, *Graphics*, between
General and Sound. The dialog keeps its size, whatever page is open.

**Animations:** `jg-motion` is `all` or `less`; missing means "as this device says". In code: `reducedMotion()` or `useCalm()`; in the styles:
`:root.calm { … }`, never the browser's own media query, which knows nothing of the player's choice.

**The keys.** Every shortcut is an action with a name (`keymap.ts`). Screens listen to actions (`useKeys({ scores: … })`), buttons show them
(`<KeyCap of="scores" />`, `useShortcuts()` for titles and `aria-keyshortcuts`), so a key that somebody has changed is right everywhere.

| Action | Usual key | What it does |
|---|---|---|
| `left` `right` `up` `down` | `arrowleft` `arrowright` `arrowup` `arrowdown` | Choose the one beside it |
| `play` | `" "` (Space) | Play what is chosen, or go on |
| `power` | `p` | The Road: from one keepsake that can be pressed to the next |
| `chat` | `c` | The chat online, the emotes against bots |
| `scores` | `s` | Scoreboard |
| `rules` | `h` | Rules of this table |
| `again` | `r` | New game, restart the battle, start over (asks; the same key again says yes) |
| `leave` | `q` | Main menu (asks; the same key again says yes) |
| `settings` | `o` | Settings |
| `menuKeys` | `k` | Settings, at the keys |
| `sound` | `m` | Sound on or off, everywhere |
| `fullscreen` | `f` | Full screen, everywhere |
| `calm` | none | Less motion on or off, everywhere |

- **Saved** in `jg-keys` as a JSON object of the actions that differ from this table, for example `{"scores":"x","chat":"s"}`. The value is
  `KeyboardEvent.key` in lower case (`" "`, `"arrowleft"`, `"pageup"`, `"ü"`); `""` means no key.
- **Reading it:** what somebody chose goes before a usual key; no key does two things (the first in the table has it, the other one has none);
  whatever is damaged or not allowed counts as not there.
- **Always the same**, and never given to anything else: Esc (Menu, close, back), Enter (presses what is chosen), Tab, the digits (a bid or
  a card), the arrows (they choose, also when `left` … are on other keys as well). The browser keeps the F keys. `?` opens the rules
  as long as nothing else is on it.
- **A key that is taken** changes places: the other action gets the old key, or none if the old one was an arrow. The page says so.
- A controller presses actions, not keys (`pressKey('scores')`): what somebody does to their keyboard changes nothing there.

## The room (D-092, D-095)

`tablescene.tsx` puts one canvas behind everything, painted once per window size and theme in big pixels, and small canvases for
the few parts that move (fire, stars, gear, gauges). `room.ts` is the painter: things are put down as "material and brightness",
the lamps of the room add their light at the end, so wall, floor, rim and cloth share it. The table's ellipse says where your eye is
(height, horizon, scale), and everything in the room has a place in metres and is drawn from that eye: one vanishing point, things get
smaller with distance and fade into haze, the table throws a shadow on the floor. So a room fits every layout. The Old Kingdom has the castle hall (`oldhall.ts`), the Clockwork Court the boiler room
(`themes/clockwork/room.ts`); a look brings its own with `Pack.skin.table.room`.
- The room goes on behind the top bar, whose pieces are separate sheets of parchment (`.topbar`): twice as much room to see.
- Two lamps of different temperature, one at each side, with a place in the room, and a soft one over the middle of the table.
- Darker and calmer than the cards: nothing bright behind the plates at the far side, nothing small and busy anywhere.
- Moving parts are frames painted beforehand; they stop in a hidden tab and don't exist with reduced motion.

## Breakpoints

| Width / height | Layout |
|---|---|
| ≥ 1180 wide, > 768 high | the table grows with the window: `--s` (cards), `--t` (words, plates, panels), `scale.ts`; menus, dialogs and How to play with `--page` |
| 761 px high and more | the round table: plates along the edge, the words in the middle; ≤ 860 high smaller cards in boss battles |
| ≤ 760 high and ≥ 1.3 times as wide (`LOW_QUERY`) | the flat table (see above); words and plates down to 74 % of their size, but nothing you have to read under 12 px; the menus down to 82 % |
| the same, ≤ 520 high (phones on their side) | thinner frame, results beside headline and button, life bars on one line, menus without pictures; with a finger nothing is lower than 40 px |
| a finger, upright, < 700 wide | at a table: "Turn your phone sideways" (`turnphone.tsx`) |
| ≥ 700 wide, portrait, ≥ 900 high (tablets) | the round table with bigger cards |
| < 700 wide, or ≤ 520 high, and not wide (`COMPACT_QUERY`) | narrow windows: up to 5 players a column each, more as a scrolling strip of chips; the top bar has two lines |

**The top bar** has one line except in narrow windows. `useOneLine()` counts up `data-short` until everything fits: without the names of the teams' players (1), one mode and "+N" (2), without "over" and "under" (3), buttons without words (4), without the name of the trump colour (5), without the modes and with a letter for each team (6), and at last the teams' scores scroll (7). It only gets longer again with a new round or another window.

| Narrow windows | |
|---|---|
| ≤ 400 wide | Menu shows only its icon (its accessible name stays "Menu") |
| ≤ 360 wide | smallest cards (0.43 / 0.38); smaller round label, the trump chip without its mini card |

Menus keep the castle frame.

## The menus (D-207)

- **Home** (`online.tsx`, `homepanels.tsx`; in C# `Home.cs`): the hero, then three squares side by side: *Solo* (story mode, free play, the Road), *Today* (daily deal,
  weekly challenge) and *Multiplayer*. A line is a sign, a name and how it stands there: who comes next, the run under way, played or not, how long until the next
  one (`nextdeal.ts`). The lines of a square share its height. Without scrolling from 667 × 331 up; below 640 px one square under the other. The daily deal and the
  week stand here and nowhere else. With an invite link there is only a name and one button (D-143).
- **Free play** (`solomenu.tsx`, still `#solo`): the game, Sealed Fate, and the eight twists with their words; each leads to where it is set up.
- **Every page begins with `PageHead`** (`pagehead.tsx`; in C# `Head` and `Back` in `Screens.cs`): Back at the top left with an arrow, the name of the page beside it, then at most a few
  short things. It stays at the top while the page scrolls. Never a Back at the bottom. Esc and a controller's B do the same; the page says so itself, because it can mean more ("stop looking").
  Sentences about the page go below it (`.page-lead`); a short one in the head disappears where there is no room.
- What starts something is the one golden button, at the lower left; on setting-up pages its row stays in sight (`.setup-actions`).
- Setting up a game and the lobby have two columns down to 860 px. Lobby: your name and "I'm ready" come first, then the players and "Add a computer player", then the rules.
- **Achievements** (D-208): the text says what to do and nothing else. Where one can be had is data (`where`, `when` in `achievements.ts`), proven by tests, and stands in a small
  display beside the tile you point at, choose or tap (`TipItem` in `ruletips.tsx`). A secret one doesn't say where. The arrows go from one to the next; left and right on the parts turn the page.

## Future ideas (not done)

- Hover a seat to see that player's bids and points per round (a mini score sheet).
- Animate the pips when a trick is won (a pip filling in), and the bid meter when the last bid lands.
- A "last trick" peek button while playing (the previous trick is only named, not shown).
- 12 players on a 1366 × 768 screen: the cards of neighbouring seats on the sides still overlap (the
  inner ellipse is flat there); two card rings or a row per side would help.
- Remember the trump popover state.
- A felt colour per room (or per mode) and a seat-order preview in the lobby.

## The title page (D-093)

`intro.tsx` lies over the home page, which connects meanwhile (so a sleeping server wakes up): the name of the game, five cards
that come to life in turn, one button. The night behind it is painted by `skyline.ts`, one skyline per look, in big pixels; what
moves (stars, clouds, windows, flags, smoke) is drawn in steps of 80 ms and stands still with reduced motion.
- It comes once per visit (`sessionStorage`). Whoever comes with an invite link, to a running game or to a page of its own
  (`#free`, `#story`) goes straight there.
- Never played before (no lesson done, no name, no boss, no theme in this browser): the Jester greets you after the title and
  offers his tutorial, "I know the rules" skips it. With an invite link he makes the same offer in the lobby (`LobbyTip`).

## How to play (D-171)

`howto.tsx`, `howto.css`: nothing to study. The game in three pictures, two doors (watch a round, play the next lesson), the ten
lessons, a tile with *Watch* and *Play* for each mode, story mode and the Road, and the card *At a glance*. `onRules(place, lesson?)`
opens it at a place, or starts a lesson at once; from a running game it opens at the card. It lies over the page it was opened from,
so a set-up is still there afterwards, and after a lesson or an example you are back at the button you pressed. `Watch` and `Learn`
(`watch.tsx`) open an example or a lesson from any page.

## The tutorial (D-078)

The Jester teaches at the real table, from the action bar: his face (a crop of his card), a speech bubble, and a button when he
only explains. The bubble has a minimum height, so the table doesn't jump between sentences; no sentence is longer than 185
characters (tested), about six lines on a phone. He points with gold: an outline that pulses on a card, an arrow at a bid or
the trump chip. A move he doesn't accept shakes the bubble and turns it pink, and the text says why. While he talks, a finished
trick stays on the table. The turn wheel and the prompt are only back in the last scene, where the player is on their own.

## The small movements (D-159)

All in `feel.ts`, all with the browser's own animations, so that React draws nothing in between, and none of it with less motion.
`useDeal`: who gets a card when is `dealPlan` (a pure function; the sounds go by it, too). A copy of the card's back flies to each place
in a layer over the page, stands up on its edge, and the real card opens (`--at` in `.hand.dealing`). `takeFrom` and `useFromHand`: the
place where a card lay goes with it to the table. `useCloseUp`: cards slide from where they were. `leaveBehind`: what is taken off the
page stays as a picture for a moment, `inert`, without names or roles. The row of your hand reaches 26 px up into the table (`--head`),
because it scrolls and would cut off a card that rises; that strip lets every click through.

**A card pulled onto the table** (`drag.ts`, D-193): `useDrag(hand, turn)`, one line at each table. `turn` is a word for this moment of the
game, or null while you may not play; when it changes, the card is let go. A copy follows the pointer in `.drag-air`, the card itself keeps
its place, empty (`data-held`). `data-drop` on the table: let go now and it is played. Then the card is clicked, and `takeFrom` finds the copy.

## The keepsakes (D-160)

`art/thing.tsx` (`Thing`, `InRoom`) and `art/thing.css`; drawn by `tools/pixel-art/keepsakes.py`. A thing is 44×44 pixels and ends on its
picture, with its ink line all around, because it also stands in front of a room. Rooms are 136×48: the middle 88 are always seen, the rest
only on wide cards. `--px` says how large a pixel is there; whole numbers look best (half ones only on phones, whose screens are finer).
Small, it lies on a tile in the dark colour of its kind (`--deep`), at 44 px wherever there is room, which is one to one.
Words: `gain` has at most 26 characters (tested), so that it fits on one line; `when` goes on in the same sentence if it can.
A new keepsake needs an entry in `WRITTEN` (its numbers in `WORTH`), its rule in `roadRound`, and a drawing. One that can be there more than once has `most`, and its words count along: `{20}` in `gain` or `when` is multiplied by how many there are. `more` has other words from the second one on.

**How many (D-162):** gold at the upper left corner, ×2, everywhere (`Many`): on the tiles, on the buttons (how often it can still be pressed) and large in the picture of the choice, where the words say what all of them do together with the new one (*With the two you have: +60 damage*). The lower right corner is for how it stands: beads on the string, candles left, *zzz* for one that sleeps; what does nothing now is grey.

**The four roads** on the start page are four tiles side by side (two and two on upright phones), in the colours of the four difficulties, each with one small square for every boss: filled as far as you have been.

## The coin (D-161)

One coin decides everything that chance decides: draws (`CoinDraw` in `cointoss.tsx`) and Double or Nothing on the Road (`CoinBet`). Both stand on the
same stage over the table (`Stage`, D-182); only who has which side differs. Crown on one side, fool's cap on the other: 56×56 pixels, `tools/pixel-art/coin.py`, `art/coin.ts`.

- **How it moves is a function of time** (`coin.ts`), so tests look at every moment of it: up in the air, down on its edge, spinning slower and
  slower like the last clicks of a wheel of fortune, trembling on its edge, and over to the next side or back to the one before. `way` (0 to 3)
  only says how it gets there; nobody can tell from it. It is painted pixel by pixel, a millisecond a picture.
- **One speed** (D-182): 3 seconds with a heart that beats faster until the coin stands still, then 1.6 to see how it fell. What is at stake stands on both sides, and the side that is up grows, but only once the coin is slow enough to follow.
- **Nothing flickers** (D-102): turning over it stays below three times a second; what is faster is a blur as long as one half turn. A test
  measures how bright every picture is.
- **How it falls was decided before,** and is written down as soon as it is tossed. A reload in the middle changes nothing. Behind the stage the
  table waits with everything that would give it away: the life bars, the boss's last word, the game-over sign. Click, Space or Enter end the show.
- *Less motion:* no flight; after 0.7 seconds the side that is up lies there.
- In C#: `Coin.cs`, the same motion, and `CoinStage.cs`; the pictures come from `bake.mjs`, the five sounds (`coinNotes` in `fx/synth.ts`) from `sounds.mjs`.

## A blow in a fight (D-181, D-183, D-203, D-209)

`blow.tsx` (what you see), `force.ts` (how much of everything), `roadsum.ts` (when, and what is heard: pure functions, tested), `BattleView` and `BattleBar` in `boss.tsx` (how it lands); in C# `Engine/Force.cs` (both of those; `npm run test:native` compares 400 blows, `native/tools/blow.mjs`), `Blow.cs` and `Fight.cs`. In this order, and nothing on the page says before how it ends:

1. **The number** that your bid was worth, large in the middle of the table, for 0.6 seconds. A missed bid starts at 0.
2. **What did something brings its share:** the item hops in the bag, a copy of it with "+8" or "×2" flies into the number. What is added takes 0.15 seconds each, every × 0.43: the number swells, sparks fly,
   the table gets a small kick. With many of them all of it gets faster (`ADDS`, `TIMES`). His own missed bid is the first thing that is added, from his face, because it is
   multiplied with the rest (D-202); his stone, his guests and his fury come last. In the story too (D-197); half of your partner's points fly there from their plate.
   What it looks like goes by what it is: white, light, gold from 1,000, orange from 10,000, red from 100,000, molten metal from a million, a night with stars from a billion, dawn from a trillion (`heatOf`, `blow.css`).
   Before a huge one (from about 100,000 on) it holds its breath: the table gets darker, light runs into the number, and nothing is heard.
3. **Both blows land in the same moment:** yours on the boss's face, his on your bar, while whatever protects or heals you flies there from the bag. The world stands still for a moment (`stopOf`), his face pressed in and the sparks hanging in the air; then he is thrown back, the table shakes, rings, cracks, splinters, coins and stars burst out of him, both bars fall, and he speaks. The last blow bursts twice, the second time in slow motion.
4. **Then the results**, the end of the fight, its music, or the coin.

**One measure for all of it** (D-209, `forceOf`): the order of magnitude of the damage, 0.7 for 50, 5 for a million, 8 for a billion, and up to 1.2 more for the part of his life that it takes, which is what counts in the story. It has no end; what must have one on a screen comes closer to it all the time (`towards`). His blow on you goes by the part of your life (`painOf`).

| Damage | Highest note | The hit | Shakes at most | Stands still | Until the results |
|---|---|---|---|---|---|
| 50 | 490 Hz | −32 LUFS | 5 px, 0.3 s | 25 ms | as ever |
| 500 | 740 Hz | −30 | 11 px, 0.4 s | 54 ms | as ever |
| 5,000 | 1,170 Hz | −28 | 16 px, 0.5 s | 79 ms | as ever |
| 50,000 | 1,480 Hz | −28 | 21 px, 0.6 s | 99 ms | +0.1 s |
| 1 million | 2,350 Hz | −27 | 25 px, 0.6 s | 119 ms | +0.2 s |
| 50 million | 2,960 Hz | −24 | 30 px, 0.7 s | 140 ms | +0.3 s |
| 1 billion | 3,520 Hz | −24 | 33 px, 0.7 s | 151 ms | +0.3 s |
| 1 trillion | 4,700 Hz | −22 | 37 px, 0.8 s | 168 ms | +0.4 s |

The pixels are those of a screen 768 high, and whole ones (`fx/tremble.ts`; `Table.Shake`). While the table shakes the room behind it is a little larger, so that nothing shows at the edges. Whoever has clicked the blow away has the results already: then nothing shakes and nothing stands still, so no button moves. Everything that flies stays below 330 pieces, on a phone less. No ring is ever white, and the darkness comes and goes softly (D-102).

**What is heard** (D-203, D-209; `HIT_SOUNDS` in `force.ts`, made in `fx/synth.ts`, which one when: `score` and `landing` in `roadsum.ts`): a drum when the number is put down. From then on **the number has a note** in the music's own scale (`stepOf`): additions climb to it step by step; every × is a hammer, and the number runs up to its new note over all the steps between. Glass, softer the higher it is, and nothing in it above 7,000 Hz. A few bells at 100, 10,000 …, and a fanfare at a thousand, a million, a billion and a trillion, richer every time. Under three × and more something rises. His missed bid, his stone, the Bookworm and his fury each have a sound of their own; a wind while it flies. Then the hit, in ten sizes: deeper and wider, stones that fall from 500 on, glass out of the music's scale from a million; a fall when it was the last of it, which opens into the music's chord after a big one; a shield or something warm where you were protected or healed. In C# every size and octave is a clip of its own (`blow-0` to `blow-9`).

A click, Space or Enter lands it at once. What waits is `landed` in `BattleView`, and `blow` in `GameTable`: as long as it is there, no results. In C# `fight.Making` and `ResultsAt`. A round that was over
when the page was loaded, the coin and the hourglass, and *less motion* count nothing. The coach waits, too (`blowMs`). Everything that multiplies is one factor before anything is rounded, as in the rules
(`sums`): `node tools/balance/combos.ts sweep` compares it for all pairs.

## Examples that play by themselves (D-158)

`showcases.ts` in the engine is a list of scenes: the cards everybody has, and one beat after the other, either words of the Jester
(with a card, a bid or a player to point at) or a move. `showcase.tsx` plays them at the real table, so an example always looks like
the game of today, in the theme of whoever watches. The hand glides to what it presses, waits a moment, presses; with less motion it
is simply there. How long words stay depends on their length (`think`, `pause`, as in the tutorial). A new example: a scene in
`showcases.ts`, the tests say what is wrong with it, and a `WatchButton` where the question comes up. The modes with their signs, names and one
sentence each are in `modes.ts`; the signs and the hand are drawn in `tools/pixel-art/modes.mjs`.

## Trump and the card that is ahead (D-080, D-081)

Each new round: banner (1.6 s), card back (0.4 s), face with rays in the trump colour (1.8 s), flight to the chip (0.56 s), chip lights
up. The chip is hidden until then, so the eye follows the card; the words in the middle of the table wait until it flies. The "Winning" tag is a single element that moves from card to
card; it changes 0.7 s after a card is played, once the card has landed and its character has struck. Both respect reduced motion
(the card is shown without turning or flying; the tag doesn't move, it changes place).

## Big windows (D-082)

`s = min(width / 1180, height / 768)`, between 1 and 2.4 (1 below 1180 px wide or in portrait). Cards in the hand grow with s^1.2, cards on
the table with s^1.35 (two rows: s), words, seats and bars with 1 + 0.72 (s − 1). At 1366 x 768 nothing changes. The table is at most
2.15 times as wide as the window is high, so that on ultrawide screens the seats stay in sight of each other.

## Themes (D-084)
- `art/theme.ts` holds which look is worn (`jg-look` in localStorage, `<html data-look>`), loads a look's files on demand, and gives texts the right names (`say('a Sorcerer')`). `lookpicker.tsx` is the dialog.
- Card backs and tablecloths that players earn (D-133): `covers.ts` says which there are and what earns them, `coverpicker.tsx` shows them under the themes, `art/cover.ts` holds what is worn. A new one: a drawing in `tools/pixel-art/covers.mjs` and a line in `covers.ts`; `covers.test.ts` measures its contrast.
- `artKey(card)` is the key for everything about a character: `7` in the old kingdom, `clockwork:7` in the Clockwork Court. Pictures, moves, effects, sounds and loudness are looked up by it. No picture in the look: the old kingdom's key.
- `useClassicLook()` keeps the old cast while a screen is open (rules, tutorial). Cards whose id starts with `boss-` are drawn by the boss's costume (`Pack.bosses`, `inCostume(boss)`); a boss without one comes as itself, from the old kingdom.
- A look's `look.css` changes colours and pictures only, under `[data-look='…']`. Sizes and places stay the game's, so the layout tests hold for every look.
- New art: see `tools/pixel-art/README.md`.

## Boss entrance (D-086)
`bossentrance.tsx`: `BossEntrance` lies over the page while the boss's page is put in below (`onCover`), `Versus` does the same with the table. Their looks (palette, particles, frame) are by theme in the same file; styles in `bossentrance.css`. A boss of a new theme needs nothing here, and neither does a new boss: its card brings its character, its effects and its sound, and the colour of the card (`bossCard`) the wall, the banner and the light. Pictures of them: `node tools/look/entrances.mts <folder> bosses=demon,king,sorcerer`. The words move up on a low window, so that a greeting of two lines always fits. In C# a name of a length that no boss had before needs `node native/tools/entrances.mjs`.

## A steady table (D-085)
Rows of the table: top bar, (life bars), arena `1fr`, action bar `--bar-h`, hand. Only the arena takes what is left, so everything else must have a height that is known when the round starts. New things for the action bar: one line fits (`--line-h`); a line that some rule needs all the time gets `extra-line`; anything bigger simply grows upwards over the table (`useBarOverflow` gives it a background). Never let a phase, a hint or an empty hand change a row's height: `e2e` has a test for it.
