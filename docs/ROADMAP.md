# Roadmap: solo edition

> **What is open now is in [PLAN.md](PLAN.md).** This page keeps the way here: the gates (last updated in November), the ideas behind the experimental rules and, at the end, the [progress log](#progress-log).

The full team plan is in `docs/planning/Project_Roadmap_and_Team_Plan.docx`. It assumes **4 people × 6–8 h/week for 16 weeks (~478 h)**. This page adapts it for **one person now, friends later**. The milestones, the scope gate and the definition of done stay exactly as in the plan. What changes is that milestones become **sequential gates instead of calendar weeks**.

## Honest capacity check

| | Hours (plan estimates + 20%) |
|---|---|
| MVP work packages (everything except X01–X03, P02) | ~385 h |
| Already covered on day 1: E01, E02, most of Q01, CI file, local demo | about −70 h |
| **Remaining to the original-rules beta (M5)** | **~300 h** |
| Expanded 7–12 mode (X01–X03) + pilot (P02) | ~95 h |

Working alone at 8 h/week, the plan's estimates put M5 about 35–40 weeks away. AI-assisted coding usually beats those estimates, so **re-estimate after M2 using your real pace** (roadmap §11: re-estimate every two weeks).

> **Re-estimate, 31 Oct:** the real pace is far ahead of the plan: M1 and M2 are done, and M3 and M4 are mostly done after three days. What remains before M5 is about 15–20 h: score history, turn timer, a CI browser test, durable rooms and hosting. Each friend who joins roughly divides the remaining time. The scope gate still applies: the 7–12 mode waits until the original game is reliable.

## Where we are (31 October 2026)

In three days the project went from an empty repo to a friends beta that has been playtested online. Most of M0–M4 is done; what is left before the beta gate (M5) is mostly about reliability and hosting, not features.

**Done so far**

| Area | What works today |
|---|---|
| Rules engine | Deck, deal, trump, bids, legal plays, tricks and scoring for 3–12 players, plus the bots; seeded, deterministic, zero dependencies; **80 tests** |
| Base rules | Our own (D-077): lead colour per trick when there is no trump (D-010), trump instead of following (D-013), colour after a Sorcerer lead (D-025), any bid. Each can be changed for a game under Additional game modes and options, plus a choice of three 12-player decks |
| Online play | Room codes + invite link, lobby with name changes and an "I'm ready" check (D-026), host start/end, server-authoritative state (clients only see their own hand), auto-reconnect and seat reclaim, duplicate-action guard, keep-alive; one port for Cloudflare Tunnel; **20 server tests** |
| Pacing | The finished trick stays on the table ~2 s, and nobody can play during it; double clicks are ignored; bids unlock after the deal; the server deals the next round itself after a **6 s** countdown (D-016) |
| Look | Alagard pixel font (D-028); pixel-art medieval cards (Gnome … Dragon, Sorcerer Z, Jester N), castle-and-parchment table, score shields; responsive for desktop, tablet and phone (D-014) |
| Animations | Card play, trick hold + sweep, deal, trump flip, round banner, round-end ribbon, score count-up with +/− bubbles; reduce-motion respected |
| Sound | Kenney CC0 effects; a chiptune voice and a particle effect for every rank; big Sorcerer and Jester moments; two original music loops (menu "Tavern of Tricks", table "Counting Tricks") that duck under the effects; mute, volume and music controls (D-015, D-017, D-018) |
| Help | "How to play": a **tutorial you play** (seven scenes at the real table, D-078), the illustrated rules (10 chapters) and a page on the additional modes and options (12 chapters with examples); reachable from home, setup screens, lobby and the in-game Menu (D-051); rules on hover or tap in every game (D-076) |
| Setup and menus | The base game in three lines, everything else behind one "Additional game modes and options" button (D-047, D-077); one in-game Menu (resume, new game, scoreboard, sound, main menu) and in-game dialogs instead of browser pop-ups (D-049, D-050) |
| Bots | Easy / medium / hard computer players: add them to a room, play **solo vs bots**, and a medium bot stands in for anyone disconnected for 15 s on their turn (D-024) |
| Project | Named **Jester's Gambit**; on GitHub (`Santboneless/jesters-gambit`) with CI workflow, issue/PR templates, decision log (D-001…D-051), backlog, hosting guide |

**Not done yet (most important first):** the first deploy to the permanent host (H02, ready to go: `docs/DEPLOY.md`).

## Gates, in order

| Gate | Done when… | Status |
|---|---|---|
| **M0 · Scope locked** | RULES.md reviewed and open questions answered; repo on GitHub with CI green; project board created; first desktop + phone wireframe | 🟡 repo on GitHub with CI workflow; design done and built in (pixel art, responsive table). Q1–Q6 answered and the name chosen (Jester's Gambit) on 1 Nov. Remaining: create the project board, check CI is green |
| **M1 · Rules engine** | Deterministic deck/deal/bid/trick/score logic with edge-case tests | 🟢 68 tests, full random games for 3–12 players, both house rules. Remaining: your review against RULES.md |
| **M2 · Multiplayer shell** | Two browser tabs join one room by code, see the correct public state and take turns | 🟢 rooms, codes, invite link, lobby, server-authoritative state |
| **M3 · Complete match** | 3–6 guests finish a full match online with bidding, trumps, specials and score history | 🟢 full games played with friends over the tunnel; their feedback led to the animations, pacing and sound work. Score history (F04) and the tie-break (F06, a coin toss since D-161) done on 3 Nov. Remaining: play one full game with friends on the new build |
| **M4 · Reliability** | Reconnect, timeouts, invalid/duplicate action handling, automated browser test | 🟢 reconnect, seat reclaim, duplicate handling, server-run round breaks and misclick guards done (15 server tests). Bot stand-in for absent players done (B01). Browser tests in CI done (Q02): online game with a bot, a server crash + reconnect, solo at 320 px |
| **M5 · Original beta** | Friends play full 3–6-player games on a hosted build; P0 bugs fixed | 🟡 H01 (durable rooms) done; H02 is ready to deploy (Dockerfile, `fly.toml`, `docs/DEPLOY.md`): needs the Fly account and the first `fly deploy`. **Scope gate**: if late, the 7–12 mode waits |
| **M6 · Expanded alpha** | 7–12 presets playable; adaptive table; balance metrics logged | 🟡 the engine and the lobby already support 7–12 players and the three 12-player decks, playable solo (Big table) and online. Phone layout for 7–12 done (X02, D-035). Balance metrics logged per game and a bot comparison (X03, `docs/BALANCE.md`). Figures for ranks 14–30 done (D01). Remaining: playtests with people |
| **M7 · Pilot release** | Hosted build, help page, known limitations, next-version backlog | ⚪ P02 |
| **M8 · Experimental modifiers** | The modifiers in [Experimental features](#experimental-features-after-m5) can be switched on in the lobby, combine as listed, and have engine tests | ⚪ ideas only. Same scope gate: nothing here starts before M5 |

## What is next

In [PLAN.md](PLAN.md): what needs testing, fixing, adding and deciding, and how to take something.

## Working solo: lightweight routine

- **Weekly (15 min):** update the board, write one line in "Progress log" below, and pick at most two tasks for next week.
- **Still use branches and PRs**, even alone. CI acts as your reviewer, and the habit is already in place when friends join.
- **Every two weeks:** re-estimate the remaining work and update the gate table above.
- **Freeze features** for the week before you invite friends to a test session.

## When friends join

1. Send them [PLAN.md](PLAN.md), and `CONTRIBUTING.md` if they write code. Setup takes about 10 minutes.
2. Give each person one role from the plan (A game/backend, B multiplayer/platform, C frontend, D product/UX/QA) and update the table in `CONTRIBUTING.md`. A good first handoff is **C (frontend)** or **B (multiplayer)**, because the package boundaries keep their work separate from yours.
3. Start the weekly 30-minute sync from the plan (§11) and the mid-week async update in the issues.

## Experimental features (after M5)

Optional rules the host turns on in the lobby. Think of them as **modifiers**: each is off by default, and they can be stacked unless the table below says otherwise. Sealed Fate (EX1) is the exception: it is a separate game mode. Status for all: ⚪ idea. Hours are rough guesses, before AI speed-up.

### Shared foundation (EX0, ~8 h, do first)

> **Mostly done 4 Nov 2026** (D-036, D-039): modifiers in config and lobby settings, separate RNG streams, privacy in the view, explicit steps after the bids (`afterBids` → `adjustBids` → `startPlay`), a round result that explains every point. Not done: a general scoring-breakdown type shared by all modes.

Every modifier needs the same plumbing, so build it once:

- **Config:** add `modifiers` to `GameConfig` / `ConfigOptions` (`packages/game-engine/src/types.ts`, `config.ts`). `createConfig` validates the combinations (for example: teams need an even player count).
- **Lobby settings:** extend `GameSettings` + `DEFAULT_SETTINGS` (`packages/shared-types/src/index.ts`), the settings validation in `parseMessage` and the `createConfig` call in `apps/server/src/rooms.ts`, and the settings UI in `apps/web/src/online.tsx`.
- **Round pipeline:** today `startRound → bidding → playing → finishRound` in `game.ts` is hard-wired. Turn it into explicit steps (deal → hide → bid → adjust bids → reveal → pass cards → play → score) so modifiers can hook in. New phases go in `Phase`, and new actions go in `Action` / `ClientAction` and `parseMessage`.
- **Scoring breakdown:** `RoundResult` gets a per-source breakdown (own bid, side bet, bonus, chaos), so the round summary in `table.tsx` can explain every point.
- **Privacy:** `getPlayerView` (`view.ts`) is the only place that decides what a client sees. Half-blind and secret side bets both depend on it, so add a test per modifier proving that nothing leaks.
- **Randomness:** any extra random choice (for example, which cards are hidden) uses its own stream derived from `roundSeed`, so the existing deal shuffle and seeded tests stay the same.

### Compatibility

- **Sealed Fate (EX1)** is its own mode and combines with nothing.
- **EX2–EX8** all combine with each other, in both original (3–6) and expanded (7–12) mode.
- **Teams (EX6)** need an even number of players. **Double edge (EX7)** is skipped in rounds 1 and 2.

Order inside a round when several are on: deal → hide (half-blind) → bids + side bets → double edge → reveal (half-blind) → cards pass left (chaos) → play → score.

### Owner decisions before coding

> **Owner check:** whoever implements these modifiers decides each point below *before* starting the matching feature. Tick the box, write the choice and log it in `docs/DECISIONS.md`.

- [x] **Card id clash (EX2).** White would use `W`, but Wizards already have the ids `W1`–`W4`. Choice: **rename Wizard/Jester ids to Z/N; white W, black B** (Martin, 4 Nov, D-041).
- [x] **Hard-coded four colours (EX1, EX2).** `SUITS` is a fixed 4-tuple, `deckSize` uses `4 * maxRank`, `balancedExpandedDeck` divides by 4, and the trump picker in `table.tsx` lists four suits. Choice: **the suit list is part of `DeckSpec` (`extraSuits`, `deckSuits`)** (Martin, 4 Nov, D-041).
- [x] **Custom deck in original mode (EX2, EX3).** `createConfig` currently refuses any non-standard deck in original mode. Choice: **allowed only when EX2/EX3 is on** (Martin, 4 Nov, D-041).

### EX1 · Sealed Fate, separate mode (~30 h)

> **Built 4 Nov 2026** (D-044, D-045): solo against bots and in online rooms (choose it in the lobby).

After a published card game by Stefan Dorra. **You predict how many tricks you win and in which colours.** The prediction is a set of coloured seals, and you have to get rid of them. **Fewest penalty points wins.**

- **Cards:** 5 colours (yellow, blue, purple, green, red), 1–15 each, no Wizards or Jesters. **Red is always trump.** 3 players use 1–9 of each colour, 4 players use 1–12, 5 players use all 75. Everyone gets 15 cards. 3–5 players.
- **Prediction (clockwise from the dealer's left):** either take seals in the colours of the tricks you expect to win (pool: 5 red, 3 each of the other colours), or take the **doomsayer** (only one player per round; that player takes no seals). Taking nothing means predicting 0. If a colour runs out in the pool, you take that seal from another player, who gets a **white joker seal** in return.
- **Play:** you must follow the led colour if you can. Otherwise you may discard or trump with red. Highest red wins, else highest card of the led colour. The winner immediately returns one seal of the led colour. If red was led, it must be a red seal; if a red card overtrumped another colour, the winner may return red *or* the led colour. A white seal may be returned for any trick. If the winner can't return a matching seal, they take a **black seal** (max 6 per round; after that, nobody takes one). The doomsayer returns nothing and never takes black seals.
- **Penalties:** coloured seal left = 2, black = 3, white = 4. The doomsayer gets 4 minus the total number of black seals the others took (minimum 0). Optional lobby variant: start the doomsayer at 5.
- **Length:** as many rounds as players (6 rounds with 3 players).
- *Example:* Peter ends with one yellow seal and one black seal: 2 + 3 = 5 penalty points.

**Code:** this is a second game, not a modifier. Add `mode: 'extreme'` with its own `ExtremeState`, actions (`predict { seals }`, `takeBlackMagician`, `returnSeal { colour }` when there is a red/led-colour choice), view and table component. You can reuse `legalPlays` (trump = red, `mayTrumpInsteadOfFollowing: false`) and `trickWinnerIndex` from `rules.ts`, because with no Wizards or Jesters they already behave correctly. The suit type has to allow five colours (see EX2). The scoreboard must sort lowest-first.

### EX2 · Extra colours: white and black (~8 h)

> **Built 4 Nov 2026** (D-041): Pearl (white) and Onyx (black), experimental and off by default.

The host adds **0, 1 or 2** extra colours (white, black) to the deck. They behave exactly like the four normal colours: they can be led, must be followed, and can be the trump when turned up. More cards means more possible rounds: by default `floor(deck / players)`, and the **host can choose to play fewer rounds**.

- *Example:* 4 players, both colours added, 13 cards per colour: 6 × 13 + 4 Wizards + 4 Jesters = 86 cards → up to 21 rounds.

**Code:** `SUITS` is a fixed 4-tuple used throughout. `DeckSpec` needs a suit list (or `extraSuits`), and these must follow it: `createDeck`, `SUIT_LETTER` / `cardLabel` symbols, `sortHand`, `deckSize` (currently `4 * maxRank`), `balancedExpandedDeck` (divides by 4), `chooseTrump` validation, and the trump picker in `table.tsx`. **Card id clash:** white would get the letter `W`, but Wizards already use `W1`–`W4` (see [Owner decisions](#owner-decisions-before-coding)). `config.rounds` becomes host-selectable (1 to `floor(deck / players)`). The "no turn-up in the final round" rule in `determineTrump` stays.

### EX3 · Cards per colour (~4 h)

> **Built 4 Nov 2026** (D-041), together with a choice of fewer rounds for any game.

The host sets how many cards each colour has (today it is 13), with the same round rule as EX2: default `floor(deck / players)`, and the host may pick fewer. It stacks with EX2.

- *Example:* 3 players, 10 cards per colour: 4 × 10 + 8 = 48 cards → up to 16 rounds.

**Code:** `DeckSpec.maxRank` already exists, but original mode refuses a custom deck (`createConfig` throws "original mode uses the fixed 60-card deck"). Allow it when the modifier is on, and keep the check that the deck has at least `players × rounds` cards.

### EX4 · Half-blind bidding (~12 h)

> **Built 4 Nov 2026** (D-036), ahead of the scope gate at Martin's request; off by default. It brought the shared mode UI (header badge, a seat `extra` slot, `MiniCard`, face-down cards in the hand) that EX5–EX8 can reuse.

During bidding, **you can't see half your hand, but you can see the hidden half of everyone else's**. In round *r*, each player has `floor(r / 2)` cards hidden at random. Your visible cards are sorted on the left, and your hidden cards lie face down on the right. The other players see your hidden cards (and you see theirs). After the last bet, the other players' cards disappear, your hidden cards are revealed, and your hand is sorted again.

- **Edge cases:** in round 1 nothing is hidden and you see no one's cards. In odd rounds the extra card stays visible (round 3: 2 visible, 1 hidden; round 5: 3 visible, 2 hidden).
- *Example, round 2:* you see your left card, your right card is face down. You see each opponent's hidden card (their right one). You bid, then everything flips back to normal.

**Code:** add `hidden: Record<PlayerId, string[]>` to `GameState`, chosen at deal time with a separate RNG stream. In `getPlayerView`, your own hidden cards become face-down placeholders (`hand` needs a hidden-card variant, or add a separate `hiddenCount`), and add `othersHidden: Record<PlayerId, Card[]>` while the phase is `bidding`. In `table.tsx`, call `sortHand` on the visible cards only and add the face-down cards on the right, unsorted. Clear `hidden` when the reveal step runs.

### EX5 · Bonus side bet (~10 h)

> **Built 4 Nov 2026** (D-038), experimental and off by default. Bots don't side bet.

When you bid, you may also **bet on how many tricks one other player will win**. You choose accept or decline, then the player, then the number. Side bets are **secret until the round summary**. Your own bid scores exactly as now. The side bet scores with the same formula (exact: 20 + 10 per trick, otherwise −10 per trick of difference). **Both exact: +20 bonus.**

- *Example, round 3:* you bid 1 for yourself and 0 on Anna.
  - You win 2, Anna wins 0: −10 + 20 = **+10**.
  - You win 1, Anna wins 0: +30 + 20 + 20 (bonus) = **+70**.
  - You win 0, Anna wins 1: −10 − 10 = **−20**.

**Code:** extend the `bid` action with an optional `sideBet: { target, tricks }` (engine `Action`, `ClientAction`, `parseMessage`). Add `sideBets` to `GameState`. `getPlayerView` shows only your own side bet until `roundOver`. Validate: target ≠ you, 0 ≤ tricks ≤ round. `finishRound` adds the side-bet score and bonus to the breakdown. The bid panel in `table.tsx` gets an accept/decline step, a player picker and number buttons.

### EX6 · Teams (~6 h)

> **Built 4 Nov 2026** (D-037), experimental and off by default. Tied teams toss the coin, and their players stand together (D-161).

**Even player counts only.** You play with the player sitting opposite you: seat *i* is paired with seat *i + n/2* (4 players: 1 & 3, 2 & 4; 6 players: 1 & 4, 2 & 5, 3 & 6). Everyone still bids and scores individually. **The team score is the sum, and the highest team wins.** Partners can't see each other's cards.

- *Example:* P1 scores +20 and P3 scores −10 → team +10.

**Code:** add `teams: boolean` to the config, and make `createConfig` reject odd player counts. Add `team` to `PublicPlayer` in `view.ts`. Add team totals to `RoundResult` / the scoreboard, and rank the final screen by team. **Decided:** with half-blind on, you see your partner's hidden cards like everyone else's.

### EX7 · Double-edged sword (~12 h)

> **Built 4 Nov 2026** (D-040), experimental and off by default. Bots always decline.

After all bids are placed, each player in bidding order may **change one other player's bid by any amount *k*, which changes their own bid by 2*k*** (in the same direction). They can also decline. The host picks the targeting rule in the lobby: a player can be **targeted any number of times**, or **at most once per round**. Each change is checked against the bids as they stand at that moment.

- **Edge cases:** no bid may go below 0 or above the hand size (for the target *and* for you), so a change that breaks either is refused. Not available in rounds 1 and 2. The "bids may not add up to the hand size" house rule only applies to the original bids.
- *Example, round 4:* P1 bids 0, P2 bids 1, P3 bids 2. P1 gives P2 +1 → P1 2, P2 2, P3 2.
- *Example, round 5:* P1 bids 3, P2 bids 2. P1 gives P2 −1 → P1 1, P2 1.

**Code:** new phase `adjustBids` between `bidding` and `playing`. Actions: `adjustBid { target, delta }` and `skipAdjust`. A setting `doubleEdgeTargets: 'unlimited' | 'oncePerTarget'`. Keep `originalBids` next to `bids` so the summary shows both. `table.tsx` gets an accept/decline button, a player picker and a ±k stepper that only allows valid values.

### EX8 · Absolute chaos (~10 h)

> **Built 4 Nov 2026** (D-040), experimental and off by default. With side bets, "your bid exact" means the holder of your cards hit it.

You bid on your own cards. Then **every hand passes to the left**: you play the cards of the player on your right, and **the bid goes with the cards**. Who scores depends on how the new holder did against the original bid:

- **Exact:** bidder *and* holder both get the points (20 + 10 per trick).
- **Fewer tricks than bid:** the **bidder** gets −10 per missing trick, and the holder gets 0.
- **More tricks than bid:** the **holder** gets −10 per extra trick, and the bidder gets 0.

So each round, everyone scores twice: once as the bidder (your cards, played by your left neighbour) and once as the holder (your right neighbour's cards and bid).

- *Example, round 2:* P1 bids 1, and P2 plays P1's cards. P2 wins 0 → P1 −10. P2 wins 1 → P1 +30 and P2 +30. P2 wins 2 → P2 −10, P1 0. At the same time, P2 is scored the same way on P2's own bid, which P3 plays.

**Code:** at the start of `playing`, rotate `hands` one seat (seat *i* → seat *i + 1*, matching the engine's "left = next seat"). Store `bidOfHand: Record<holder, bidder>` so the view can show which bid each player is playing. `finishRound` applies the three-way rule above. **Decided:** with side bets on, a side bet predicts the target *player's* tricks, whichever hand they play. With half-blind on, the reveal happens before the pass, so the cards you receive are fully visible.

## Progress log

| Date | Gate | What happened |
|---|---|---|
| 2026-10-29 | M0/M1 | Monorepo scaffolded; rules engine + 50 tests; local pass-and-play demo; docs (RULES, DECISIONS, BACKLOG, CONTRIBUTING) |
| 2026-10-29 | M2/M3 | Trump house rule (each trick's lead colour when no trump is turned up). Online play: rooms, lobby, reconnect, one-port server for Cloudflare Tunnel. 61 engine + 13 server tests; 4-browser game verified |
| 2026-10-31 | D01/F02 | Pixel-art medieval design (cards, suits, castle table, score shields) built into the game; responsive for desktop, tablet and phone; 4-browser game and 12-player practice verified |
| 2026-10-31 | F02/F04 | Playtest feedback: animations (card play, finished trick held then swept, deal, trump flip, round start banner, round-end ribbon, score count-up with +/− deltas, summary rows); bigger trump panel under the scoreboard. Honours reduce-motion |
| 2026-10-31 | D02 | Illustrated "How to play" guide: 9 chapters with 14 live examples drawn from the real game components; opens from home, lobby and practice without dropping the connection; examples verified against the rules engine |
| 2026-10-31 | F01 | Lobby/practice rules are now all tick boxes with on/off explanations (the trump-rule dropdown became a tick box; the 12-player deck is a 3-option tick choice) |
| 2026-10-31 | F05 | Sound and particles: Kenney CC0 sounds (card play, shuffle/deal, trick sweep, coins, jingles); a generated chiptune voice and a pixel particle effect for every rank, from the Gnome's dirt puff to the Dragon's fire (the table shakes for the Troll and the Dragon); mute and volume button. Tested in practice and in a 3-browser online game |
| 2026-10-31 | F02/F04 | Playtest fixes: nobody can play while the finished trick is still on the table, and double clicks are ignored; the server deals the next round itself after a 5 s countdown (no more one-player "Deal" button); bigger Wizard (lightning, magic circle) and Jester (confetti cannons, juggling) effects and sounds |
| 2026-10-31 | F05 | Round break shortened to 5 s. Background music: an original 90 s looping track generated in code (`tools/music/compose.py`), with its own on/off + volume in the speaker menu |
| 2026-10-31 | F05 | Calm "thinking" music at the table (cross-fades with the menu music); the music now steps aside for card and round sounds (own output, EQ dip, ducking) |
| 2026-10-31 | all | Docs brought up to date: "Where we are" summary, gate statuses, next sessions and backlog statuses refreshed |
| 2026-11-01 | M0/M1 | Rule questions Q1–Q6 answered: bid-sum rule stays off by default; no last-trick review; rank display for 7–12 deferred; a bot will stand in for absent players (and later a solo mode); ties for first are settled by a d20 dice duel; working title kept while a name is chosen (D-019…D-022). New backlog items B01, B02, F06 |
| 2026-11-01 | M4/B01/B02 | Name chosen: Jester's Gambit. Bots: easy/medium/hard (shared engine module, simulated to check that hard > medium > easy); hosts can add bots in the lobby; a medium bot stands in for a player disconnected 15 s on their turn; new solo mode "Play vs bots". 75 engine + 19 server tests |
| 2026-11-01 | fixes | Playtest fixes: sound menu (no more accidental 0 %, "tap anywhere for sound" hint, louder music), lobby names (same-name players must rename) and an **I'm ready** step before the host can start, solo names no longer leak into online play, and the "Colour after a Wizard lead" house rule with a "Follow ⟨colour⟩" marker on the table (D-025…D-027). 80 engine + 20 server tests |
| 2026-11-01 | fixes | Music now starts on the first click anywhere (it stayed at 0 until a slider moved). New font **Alagard** for all text, sizes raised for readability, checked on desktop and phone (D-028, D-029) |
| 2026-11-03 | B02 | Solo mode: the next round starts when you press **Next round** instead of after a countdown (D-030) |
| 2026-11-03 | F04 | Score sheet: a button on the table opens the full round-by-round history (bid / won, points, running total, trump suit); it opens by itself at game over. Checked in solo on desktop and phone |
| 2026-11-03 | F06 | Dice duel for ties for first place: guesses 1–20 in turn, a seeded d20, rotating first guesser, winner only (D-031); bots and stand-ins guess too. 85 engine + 20 server tests; a forced 3-way duel checked in the browser on desktop and phone |
| 2026-11-03 | H01 | Durable rooms: every room is saved to a JSON file a moment after each change and reloaded on start; players resume with their token (D-032). 25 server tests; a hard-killed server came back with the same room, the same views and a playable game |
| 2026-11-03 | Q02 | Browser tests (Playwright) in CI: an online game with two browsers and a bot, a server crash and automatic reconnect mid-game, solo at 320 px. Before that, a manual run of everything built so far (online game, restart, full practice game) found no bugs |
| 2026-11-04 | D02/O02 | Keyboard play check: focus now follows your turn for keyboard players (D-034), clearer card focus ring, a keyboard-only browser test; the server logs rejected moves. All tests run muted (Chrome `--mute-audio` plus the game's own sound off). 85 engine + 26 server + 3 browser tests |
| 2026-11-04 | X02 | 7–12 players on a phone: compact seat chips, small trick cards and a one-line trump panel, so a 12-player table fits one 375 px screen down to your hand (D-035). Checked at 320 px, 375 px and desktop, through a full round with its summary; new browser test |
| 2026-11-04 | EX4 | Half-blind bidding built as the first experimental modifier, with a shared UI for special modes: header badge, per-seat extras with mini cards (the cards that player can't see), face-down cards in your hand that flip on reveal; works on phone chips (D-036). 92 engine + 27 server + 5 browser tests |
| 2026-11-04 | EX5/EX6 | Side bets and teams built as experimental modifiers on the shared mode UI: team badges and a team score strip, a side-bet picker in the bid panel with a marker on the target's seat and a summary column (D-037, D-038). Fixed a wide round summary spilling out of the table on phones. 98 engine + 27 server + 6 browser tests |
| 2026-11-04 | EX0/EX7/EX8 | Round flow refactored (bids → double-edged sword → reveal → hands pass → play); double-edged sword and absolute chaos built with their own panels, seat labels and summary columns; every modifier combines (bots play whole games with all of them on) (D-039, D-040). 109 engine + 27 server + 7 browser tests |
| 2026-11-04 | EX2/EX3 | Owner decisions answered (Wizard/Jester ids Z/N; colours in the deck spec; custom deck only with the modifier). Extra colours Pearl and Onyx with new suit art, cards per colour, fewer rounds for any game; How-to-play gained the dice duel and the special modes (D-041). 114 engine + 28 server + 8 browser tests |
| 2026-11-04 | X03 | Playtest metrics from the design notes: computed by the engine, one anonymous line per finished game in `metrics.jsonl` (with pacing), and a bot comparison of six deck configurations. Bots suggest Wizards decide about half the tricks at 12 players (two thirds with "more specials"); try "fewer specials" with people first (D-042, `docs/BALANCE.md`). 118 engine + 30 server tests |
| 2026-11-04 | D01 | Figures for ranks 14–30, from Griffin to Titan, with fitting voices and effects; the placeholder is gone from the 12-player decks (D-043) |
| 2026-11-04 | EX1 | Sealed Fate playable solo against 2–4 bots: seals, white jokers, black seals, the doomsayer, penalties; own table and home-page entry (D-044). 128 engine tests, 9 browser tests |
| 2026-11-04 | EX1/O02 | Sealed Fate in online rooms: game choice in the lobby; bots, stand-ins, reconnects and restarts work as in the classic game. Uncaught browser errors now reach the server log (D-045). 128 engine + 34 server + 10 browser tests |
| 2026-11-04 | EX1 | Sealed Fate on phones (compact seats, the seal picker on the first screen) and with the keyboard (focus follows your turn: Take, give back, play) |
| 2026-11-04 | F06 | Merged `tie-diceroll` into the latest work: the spot-on dice duel stays, the closest-number variant is dropped; the duel now uses real dice sounds (D-046) |
| 2026-11-04 | UI | Cleaner setup and game screens: base rules on show and the rest behind "Experimental game modes" (D-047); practice mode removed (D-048); in-game dialogs replace the browser's confirm/prompt (D-049); one Menu button in games with Resume, New game (solo), Scoreboard, Sound, How to play and Main menu, and the bots pause while it is open (D-050); the rules guide split into the base game and an experimental page with examples (D-051). Checked at 1280 px and 390 px; 128 engine + 34 server + 10 browser tests |
| 2026-11-06 | UI | Turn wheel: when the turn passes, a small wheel above the prompt rotates to the player to act and shows who was before and who is next, then fades (D-052). Classic and Sealed Fate, desktop and phone (down to 320 px); 10 browser tests |
| 2026-11-03 | H02 | Hosting prepared: Dockerfile, `fly.toml` (Frankfurt, one machine, rooms volume, sleeps when idle), a CI job that builds the image and calls `/health`, and `docs/DEPLOY.md`. The image's runtime stage was mirrored locally (production install, serves the app, survives a hard restart); the first real deploy is still to do (D-033) |
| 2026-12-21 | UI | "Tavern table" redesign (D-053): the game fits one screen at 1366×768 and 390×844 with seats around an oval table in turn order, a top bar with trump chip and bid meter, the turn wheel in the action bar, a hand dock and the round summary as an overlay; Sealed Fate on the same layout; design tokens; new home, two-column solo setup and lobby; your-turn tab title online. `docs/DESIGN.md`. 128 engine + 35 server + 15 browser tests |
| 2026-12-21 | H02 | Free hosting prepared: `render.yaml` (Render free web service, Frankfurt) and `docs/DEPLOY_FREE.md` (Render, Koyeb as the alternative, browser only). The browser now answers the server's ping, so an open game keeps a free server awake; a slow first connection shows "Waking up the server…". The image was not built here (Docker Hub unreachable); its run stage was checked by hand with PORT=10000 |
| 2026-12-22 | UI | Polish round 2. Turn wheel with three fixed slots that fit 20-character names, centred above the prompt (D-054). High cards 14–30: all 17 figures redrawn, tier frames (legendary / mythic / divine), a particle effect and a sound of their own for each, a row of them in the rules (D-055). Fixes: TURN tab and round points on the plaque's top edge, trick labels inside the card, bigger hand cards on phones when few are left, seat strip snaps and fades, rounder table on portrait tablets, a clean hand-off from the last trick to the round summary, lobby with "your name + ready" first. 128 engine + 35 server + 18 browser tests |
| 2026-12-22 | D01 | 32×32 art for the whole game (D-057): figures, suit icons, shields, card back, castle, textures, badges and d20; Phoenix, Unicorn, Sphinx and Basilisk redrawn first (D-056) |
| 2026-12-22 | D01 | All 32 characters redrawn from scratch for 32×32, each with its own pose or scene (D-058); played cards no longer overlap at any table size (D-059), with a browser test |
| 2026-12-22 | D01 | Ten characters redrawn after the owner's reference pictures: Goblin, Archer, Monk, Knight, Crusader, Queen, Griffin, Golem, Hydra, Phoenix (D-060) |
| 2026-12-22 | D01 | Full-card art with a scene for every character (D-061); characters step out of the card and act when played (D-062); new music, one theme in two arrangements with recorded instruments (D-063). New browser test for the card show |
| 2026-12-22 | D01 | All 32 characters rebuilt as puppets with a signature move each, a new Dragon (D-064); a new effects engine timed to the moves (D-065); music back in the original style with a matching table version (D-066) |
| 2026-12-22 | D01 | New sounds for all 32 cards, timed to their moves; characters pass in front of the card number; cards of a finished trick no longer replay their show (D-067) |
| 2026-12-22 | M8 | Experimental rules tested in bot games and retuned: side bets ±10, sword from the last bidder, at most 3 hidden cards, deck no longer sets the length, the doomsayer of Sealed Fate at 7 (D-068, D-071); new: the Jester's wheel, a special rule per round (D-069); bots play every rule. Boss battles: nine solo opponents with life bars, stars and house rules (D-070). 156 engine, 36 server, 25 browser tests |
| 2026-12-23 | B03/F01 | Bosses made easier and seated opposite the player (D-072); home page split into Solo (story mode or free play) and Multiplayer (D-073). 157 engine, 36 server, 25 browser tests |
| 2026-12-23 | B03/B04/F01 | Story mode: four difficulties, dice for draws, Restart battle, Wanda always bids 0, a secret tenth boss with his own entrance (D-074, D-075); rules on hover or tap in every game (D-076); fixed: old life-loss numbers were shown again at the end of a round. 163 engine, 36 server, 27 browser tests |
| 2026-12-23 | D02/F01/B03 | A tutorial you play behind "How to play" (D-078); our rules are the base game and everything else sits under "Additional game modes and options" (D-077); the Wizard's second life brings chaos, and he is now harder than the Jester at every difficulty (D-079). 174 engine, 36 server, 29 browser tests |
| 2026-12-23 | F02/D01 | Trump comes up in the middle of the table every round and flies to its place (D-080); the card that is winning the trick carries a tag (D-081). 174 engine, 36 server, 31 browser tests |
| 2026-12-23 | D01/F02 | The game fills the window on big screens and grows with it, full-screen switch (D-082); trump is a small picture of the card (D-083). 174 engine, 36 server, 33 browser tests |
| 2026-12-23 | D01/F01 | Themes: the Clockwork Court (steampunk) with 15 new characters, their moves, effects and sounds, its own table, page and towers; chosen on the home page or in the game's Menu (D-084). 174 engine, 36 server, 34 browser tests |
| 2026-12-23 | F02 | Fix from playing: the table keeps its size for a whole round (D-085); story mode wears the chosen theme. 174 engine, 36 server, 36 browser tests |
| 2026-12-23 | B03/D01 | Boss entrance and versus screen (D-086); ten steampunk story bosses, four new cards 17, 18, 21, 25 (D-087). 174 engine, 36 server, 37 browser tests |
| 2026-12-23 | D01/F02 | The Clockwork Court's high cards 14 to 30 (D-088); the table in perspective with every card beside its player, cards that fly in depth (D-089). 174 engine, 36 server, 41 browser tests |
| 2026-12-23 | Q02 | Browser tests several times faster: fast time for games against bots, two tests at once (D-090). 174 engine, 36 server, 41 browser tests |
| 2026-12-23 | F02/D01 | Every card in front of its player for 3 to 12 players, turn wheel and prompt in the middle of the table (D-091); a room round the table for each theme (D-092). 174 engine, 36 server, 43 browser tests |
| 2026-12-24 | D01/D02/EX | Title page and the Jester's welcome, How to play as one page with a button for every chapter (D-093); a lesson for each additional mode (D-094); the rooms farther away and seen through the table's camera (D-095); the table says why a trick is won (D-096). 187 engine, 36 server, 49 browser tests |
| 2026-12-24 | D-097 | The game as a program for Windows and Linux (`desktop/`, `docs/DESKTOP.md`): offline, a save file, a table for friends on the same Wi-Fi; built and played through once by GitHub Actions. The base for a Steam version |
| 2026-12-24 | D-098 | Scoreboard and sound have their own buttons at the top of the table, the Menu is down to three buttons and four small tiles, and the whole game can be played with the keyboard, with shortcuts to restart, leave and more. 53 browser tests |
| 2026-12-24 | D-099 | The Jester (and the bosses) speak word by word, and his bubble is never empty while he waits for the cards. 54 browser tests |
| 2026-12-24 | D-100 | The desktop game in C#, step 1 of 4: rules, bots and bosses in `native/`, the same as the web version move by move over 1,233 recorded games and 290,000 moves (`npm run test:native`, also on every pull request). Plan in `docs/NATIVE.md` |
| 2026-12-24 | D-101 | The desktop game in C#, step 2 of 4: free play with every option and the whole story mode can be played, with mouse or keyboard, in any window shape. No sound yet. Built for Windows and Linux on GitHub, where it plays itself once through |
| 2026-12-24 | D-102, D-103 | After the first test of the C# version, in both versions: portraits of the bosses, life bars that crumble instead of flashing, words letter by letter, a turn wheel that stays, numbers to type in, the scoreboard with the players at the side. 55 browser tests |
| 2026-12-24 | D-104 | The desktop game in C#, step 3a: sound, music and the effects of all 32 cards, taken over from the web version; a sound panel and the M key |
| 2026-12-24 | – | [PLAN.md](PLAN.md): what is open for testers, coders and deciders, with a Playtest form for issues; the outdated to-do list on this page is gone |
| 2026-12-24 | D-105 | The drama of the bid, in the browser and in C#: green plate, heartbeat, crack, "Bid made!". 56 browser tests |
| 2026-12-24 | D-106 | Sealed Fate feels like the other table: a finished trick is held and goes to its winner, dealing, cards and results can be heard, and on phones all 15 cards are in sight in two rows. 58 browser tests |
| 2026-12-24 | D-107 | The first page loads less: main script 865 → 605 KB (compressed 300 → 210 KB); modes, table and How to play are loaded when they are opened, with a way to try again if that fails. 187 engine, 36 server, 58 browser tests |
| 2026-12-24 | NEW-9 | A short game of about 15 minutes with one click, in free play (browser and C#) and in the lobby (D-108). 187 engine, 37 server, 56 browser tests |
| 2026-12-24 | D-109 | A daily deal in Solo (NEW-10): the same cards against the same bots for everybody on the same date, counted once, with a line to copy for the group chat. In the browser and in C#, where the same day is the same game: `npm run test:native` plays sixty recorded days again |
| 2026-12-24 | NEW-11, D-110 | Your own statistics from the home page: games, wins, bids that come true, best round and game, longest row, against bots, people and bosses; every round counted once, kept on the device. In the browser and in C#, counted the same (compared on every pull request) |
| 2026-12-24 | FIX-5 | Less motion in the C# version, with a switch and as Windows is set (D-111). Checked by comparing pictures 0.4 s apart: title, boss, bidding, cards on the table and results stand still |
| 2026-12-24 | D-113 | The browser tests also run in Firefox and WebKit (Safari's engine), one CI job each; three faults found that way are fixed, all in WebKit: places of zoomed cards, rules on hover, the frame round the table. 187 engine, 36 server, 55 browser tests in three engines |
| 2026-12-24 | NEW-1, D-114 | The desktop game in C#, step 3b: the Jester's welcome, the seven lessons, a lesson for each mode and How to play, with words shared from the web version |
| 2026-12-24 | D-115 | The desktop game in C#: the second theme, the Clockwork Court, with its cards, effects, sounds, room, page, story bosses and words; chosen on the home page or in the Menu, also in the middle of a game. The robot visits it too |
| 2026-12-24 | D-116 | The desktop game in C#: the bosses' entrances, you against the boss, and the Wizard's own entrance with his second life, with sound; any key or click skips them (NEW-3) |
| 2026-12-24 | D-117 | Playing with a controller, in the browser and in C#: menus, setup, a whole game, the Menu and long pages without mouse or keyboard, with hints that name the buttons. Tested with pretended controllers only; somebody with a real one should try it. 59 browser tests |
| 2026-12-24 | D-118 | Fifteen branches of one day joined and fitted to each other: teaching pages keep the old cards in every theme, entrances in the theme's names, less motion everywhere, the day's deal once in the statistics. 201 engine, 39 server, 13 web, 77 browser tests |
| 2026-12-24 | D-120 | The desktop game in C#, online, part 1: the messages of the game server and the line to it, which comes back by itself. No page uses it yet. `npm run test:native` compares 2,000 views of the server and plays whole games with browser players at a real server that is killed in between |
| 2026-12-24 | D-120 | The desktop game in C#, online, part 2: open a room, join one with its code or an invite link, and the room itself: names, ready, bots, all the rules. No button leads there until the table is done. A robot walks through these pages at a real server |
| 2026-12-24 | D-120 | The desktop game in C#, online, part 3: the table. *Play online* on the Solo page; browser and C# players at one table, with everything the table does against bots; back in your seat after a lost line or after closing the program; statistics; "Playing online" in How to play. The robot plays a whole game at a real server, on GitHub also with the finished programs |
| 2026-12-24 | D-122 | The daily deal takes about 6 minutes instead of a quarter of an hour: four rounds of 3 to 8 cards, another mix every day, the biggest at the end. Any game can now deal any number of cards in any round. Measured in BALANCE.md §5; browser and C# play the same |
| 2026-12-24 | D-123 | Steampunk music (NEW-7): in the Clockwork Court a steam engine, gears and forge hammers play the bars of the old music, low brass marches the tune; at the table the same hall at night. Changes over in the middle of the bar, in the browser and in C# |
| 2026-12-24 | D-124 | Ready to be public: the repository is called jesters-gambit, the mode with the seals Sealed Fate and its odd one out the doomsayer (Martin's names); README without other people's brand names, tests that may only read. New: [AGENTS.md](../AGENTS.md), how a coding agent works here without getting in anybody's way |
| 2026-12-24 | D-125 | A second steampunk band: in the Clockwork Court you choose in the sound panel between the steam machine and a small band in an airship's saloon (barrel organ, cornets, guitar, double bass, music box, a ticking clock). Browser and C#. Nobody has listened to it yet |
| 2026-12-24 | FIX-12, FIX-13, D-126 | Two faults of the game server: joining twice in a row (a quick double click) no longer leaves a second you who holds your name and is never ready; and a damaged saved room no longer keeps the server from starting, it is put aside in a file of its own and all others come back. 201 engine, 52 server tests |
| 2026-12-24 | D-119 | Safari's engine, second part: "Try again" after a page that didn't load, the controller's hints when the mouse takes over, and cards that no longer stay lifted after a tap. The browser tests are steadier on a busy computer. 81 browser tests in three engines |
| 2026-12-24 | NEW-13, D-121 | The desktop game in C#: the bosses' entrances in the Clockwork Court's own clothes, with brass plates, gears, steam and their own sounds, as in the browser. The robot takes pictures of them; the Old Kingdom's are unchanged |
| 2026-12-25 | D-129 | Online on bad lines (TEST-13): an odd address no longer ends the server; a second click on a slow line no longer plays a second card; the page notices a dead line; every tab keeps its own seat, and leaving means leaving; an invitation still works when its host looked away for a minute; somebody takes over when the host leaves; a killed server loses hardly anything any more. Browser and C#. 10 server tests and 6 browser tests more |
| 2026-12-25 | D-127 | Nothing is cut off any more: bid panels, results and the end of a game can be read and pressed in every window from 320 px, with 3 to 12 players and every additional mode. The buttons at the end of a round or game always stand in sight; on phones the results show every column, and the cards of the trick can be seen in low windows too. A new browser test measures all of it in five windows |
| 2026-12-25 | TEST-12 (2, 4, 5), D-128 | Small and low phones: the dice duel can be played with a finger at 320x568 and 844x390 (and with 12 players), nothing covers the played cards when the phone lies on its side, also with chaos, the Jester's wheel, teams and bosses, and in the lessons the Jester no longer covers what he explains. At 320 px cards are no longer drawn in giant size when a mode is on. New tests: `e2e/phones.spec.ts` |
| 2026-12-25 | D-141 | Every window people really play in. Small laptops (the browser's bars leave 580 to 730 px) have a flat table with cards nearly twice as big, where before the words fell apart; phones lie on their side and have the same table, upright they ask to be turned; the top bar keeps to one line in every mode; the prediction of Sealed Fate stays in the window; results with 12 players without scrolling; menus and panels grow on big monitors. Also "Doomsayer" in the results, longer names on the plates (browser and C#). All open pull requests of 24 December and Torvikat's repairs of the night are joined in it. 162 browser tests, in Chromium only; no real phone yet |
| 2026-12-25 | – | The desktop game in C#, looked at from the first page to the last, in every mode, with 3 to 12 players, at sizes from 800 × 500 to 2560 × 1440. Repaired: "Next round" and "Play again" lay below the window with twelve players and chaos; in late rounds with a side bet and half-blind cards the question for your bid lay behind the bar at the top; six teams lay on the bids; the dice duel of a full table covered the top bar and changed its size with every turn; and small things. The robot now looks in every picture whether something can't be reached or lies on something else |
| 2026-12-25 | D-130 | The daily deal counts your days in a row and your longest streak, also from days played before, and has a text to share: points, place, a sign for every round, the streak, nothing about the cards. Phones open their own window for sharing. A proposal; browser only |
| 2026-12-25 | D-131 | 27 achievements on this device, three of them secret: shown quietly with the results of a game, all of them under Statistics with how far you are; older saves count for what they prove. A sign of our own for each. A proposal; browser only |
| 2026-12-25 | D-133 | Six card backs and four tablecloths that you earn with achievements and beaten bosses, chosen under Theme, in both themes; older saves have theirs at once. Drawn by our own tool, cards as readable as before (measured). A proposal; browser only |
| 2026-12-25 | D-134 | Boss run, under Story mode: the bosses one after another on Medium, and the first lost battle ends it. Best and last run are kept; it goes on after a reload, which saves nobody from a loss. Three more achievements. A proposal; browser only |
| 2026-12-25 | D-136 | After a game one line says which trick decided it ("Round 7, Ana's Jester breaks Ben's bid"), and a button shows it again on the table, card by card. Free play, daily deal and online; only what everybody saw; without such a trick nothing is said. A proposal; browser only |
| 2026-12-25 | D-140 | Looked at the night's features together, as a player: at the end of a game stars, run and achievements come before the points, the shared text stands with the results, and a line says which card back or cloth you can put on now. Solo fits a laptop's window, Back stays in sight on the statistics page. With full storage a boss run no longer stops after its first win; every page opens with damaged saves (tested) |
| 2026-12-25 | TEST-12 (8 to 10, 12 to 15, 17), D-132 | Team names and scores can be read; a wrong room code says so under the field; the boss no longer covers "Victory!"; "I'm ready" is light green; the Theme dialog opens at its top and the arrows find the other theme; menus fill a large screen; nothing sticks out at 320 px. The host is told when it is up to them to get ready, grey bids say that the side bet needs a number (also in C#), "You win" instead of "You wins", and How to play says 3 to 12 players. The shaky keyboard test pressed its Tabs before the page was there: it waits now |
| 2026-12-25 | D-148 | The game has a public home: this repository, a copy of the private one with the whole history and without private addresses. The tests on GitHub run again |
| 2026-12-25 | D-145 | Safari's engine: the menus fill big screens and no longer stick out on phones on their side, and long names stay on small cards. The seven browser tests that failed in WebKit pass; the one for online statistics no longer depends on the dice |
| 2026-12-25 | JOIN-1, D-149 to D-152 | **Martin's work is in:** chat in the lobby and at the table, sixteen emotes acted by the cards' characters (against bots too, and they answer), messages read aloud, and ranked play with Elo ratings, a ladder and bots that fill the table after two minutes |
| 2026-12-25 | CHAT-1 to CHAT-6, D-153 | The chat repaired before anybody had to suffer it: writing never plays a card, a message on a dead line goes out later, new messages in the lobby are noticed, bubbles cover neither the question nor the results, a muted player stays muted, and on a phone on its side there is room to read. 7 new browser tests and 4 for the server |
| 2026-12-25 | Found on the way | An invite link still opens the right room when the browser remembers a table that is gone; before, its code vanished and *Join* stayed grey. A mistake in one room's timer is written down and no longer stops the server for everybody. GitHub's Firefox has a mouse and a sound output now, so that what depends on them is really tested. The WebKit of Playwright 1.56 crashed by itself in long animations (an "invalid opcode" in its own library, in 6 of 20 runs, on `main` too); with 1.66.1 not once in 24 |
| 2026-12-25 | D-155 (after D-135) | **Nobody waits for the big tests any more:** a push to a pull request is tested in about two minutes instead of 13 to 19, with one quick browser test for every part of the game. Everything, in three browsers and on Windows and Linux, runs after the merge into `main` or by hand, in parts side by side. Torvikat's groundwork, the owner's rule |
| 2026-12-25 | D-154 | **The card with the Z is the Sorcerer,** in the browser and in C#: cards, rules, lessons, messages, the secret last boss and what he shouts. It still has the letter Z, and nothing plays differently; games and progress that were saved go on. Martin's work. The basilisk of the story is called Vesper. The daily deal has the emotes too |
| 2026-12-25 | D-142 | Online: a flickering line no longer holds up the bots; the others wait at most 35 s instead of 65 for somebody whose line is dead; an invitation leads to its room although you have a seat in another one, with one click back |
| 2026-12-25 | D-144 | Can everybody play? Suit signs told apart without colour, a whole game by screen reader, words and focus frame with enough contrast, menus that follow larger text, high contrast and less motion. Tests measure it. Browser only; no real screen reader tried |
| 2026-12-25 | D-143 | The first five minutes: "Deal me in" brings somebody who knows such games to a short first game against two easy bots, 4 clicks to the first card instead of 7; the tutorial ends with the same game; an invitation asks only for a name; the lessons can be played while you wait, and the game calls you to the table when it starts. Browser only |
| 2026-12-25 | D-137 | Weekly challenge, in the daily deal's panel: one game a week with odd rules made from the additional modes, the same for everybody, five rounds. The rules are explained before the first cards; the first game counts. 15 kinds of weeks, measured with bots. One achievement. A proposal; browser only |
| 2026-12-25 | D-130 to D-144 joined | Torvikat's new things to play for, together with chat, emotes and ranked play. Tried: every new page and end of a game at 1366 × 625, 844 × 390 and 667 × 331, in both themes. Better now: the solo page calls the *Weekly challenge* by its name; a shared result ends with the game's address; on phones *Fight* stays in sight during a run, and the sign no longer covers the stars. New test: all 15 kinds of weeks are played to their end, with everything in reach in five windows |
| 2026-12-25 | D-156, after a fuzz test | About 1,500 random games against a second set of rules, 5,000 games with garbage and restarts at the server, 10,000 random clicks, 130 broken saves, and 330 tables in odd moments: no crash, no stuck game. Six faults, all repaired: the host can remove a person from the lobby and let a bot play for somebody who doesn't move (browser and C#); one visitor can't fill the server any more; the dice duel is one panel again; the notes under the names can be read, also with bots' long names; in Sealed Fate the question no longer covers what the others have; twelve players in six teams fit a phone. New tests put any moment of a game on a real table (`e2e/crowded.spec.ts`) |
| 2026-12-25 | D-157 | **The Road,** in place of the boss run: ten bosses with one life, and before every fight one of three keepsakes, 32 in all, from the War Horn to the Crown. Pictures for all of them, a coin that flies, the Crown as a card of its own with move, effect and sound. Measured with thousands of bot runs (BALANCE §9). Browser only; nobody but bots and tests has played it yet |
| 2026-12-25 | D-158 | **Better menus, examples that play by themselves, more lessons.** The Solo page shows every way to play with a picture or a sign, and the seven additional modes one click from an example, a lesson or a game with them. Eleven examples at the real table (*Watch*), four new lessons, the Jester's hints on your first Road, new chapters in How to play. Repaired on the way: keepsakes were hard to read under the mouse; the towers beside How to play hung in the air on large screens; "No room with that code" was half out of sight on small windows. Browser only; nobody new to the game has tried it yet |
| 2026-12-26 | D-159, FIX-15 | **Polish.** The Road can be started over at any time. Cards are really dealt, fly from where they lay, and lean towards the mouse; results, dialogs and pages come and go softly. The characters' moves cost half, so that weak computers drop fewer frames (measured in turns against the version before: a third to a half fewer pieces of work over 20 ms). Six cards drawn anew, in both versions, the Peasant from scratch; three more were tried and taken back. Whoever comes back in the middle of a round isn't told any more that a new one begins, and a name of one long word no longer pushes the totals out of the results. Nobody has listened to the new rhythm of the deal yet |
| 2026-12-26 | D-160 | **The keepsakes of the Road, drawn and written anew.** 32 pictures in the quality of the cards, five rooms they stand in, and words that say first what you get and then when. New everywhere they appear: the choice, the start page, at the table, in the results, in the tips and in How to play. And two things that made `main` red now and then after #13: the suit signs on small cards have a clearer rim (gold was right at the limit of what is readable without colours), and a long side bet no longer pushes the totals out of the results on the narrowest phones |
| 2026-12-26 | D-161 | **One coin, and two ways to sweat.** *Double or Nothing* on the Road has a stage of its own: both stakes in big numbers, a heart that beats faster and faster, a coin that spins slower and slower and trembles on its edge before it falls. And ties for first place are settled with the same coin instead of the 20-sided die, in every kind of game, in the browser and in C#: one toss for two players (about 6 seconds instead of most of a minute), four at most for twelve. The dice, their panel and their 70 rules of layout are gone |
| 2026-12-26 | D-162 | **Four roads and five more bosses.** The Road can be walked on Easy (6 bosses), Medium (9), Hard (12) and Challenge (15), each with a best of its own; the further you get, the harder they hit. New on the Road: Queen Maud, Old Clod the Golem, Little Dot the Kraken, Bertram the Giant and Nerine the Siren, with other names, words and pictures in the Clockwork Court. 13 new keepsakes (45 now), from the Whetstone to the Weathercock, and most of them can be found again and add up. Two achievements for whoever gets to the end. Bots that choose well walk a whole road in 73, 48, 26 and 13 of 100 runs. Repaired on the way: in the Clockwork Court the page of Number Thirteen said on the Road that its steam starts in round 5; it is round 3 there |
| 2026-12-27 | after #17 | **Tips that stay, and no page that changes another.** Going from one keepsake to the next, the words stay open and only change; until now each one closed, waited and faded in again, and in the list of all 45 the first one lay on the rows below. The buttons beside the hand and the trump card work the same way, and the keyboard opens them too (`tipstate.ts`). And two more class names like the one that had stacked the bids (#17): after a visit to the Road the progress bars of the achievements stood 62 px too far to the right; Ranked play and the cards in How to play shared one as well, which could not be seen yet. A new test gives every page the stylesheets of all the others, and nothing may change (`styles.spec.ts`; on the version with the stacked bids it fails at the table, in How to play and on the statistics) |
| 2026-12-27 | TEST-20 to 26, D-164 to D-166 | **Seven agents looked for faults, and most of what they found is repaired.** *Whole roads:* a robot walks them in the browser with the mouse and checks every step (`e2e/robot`); every boss and all 45 keepsakes met; offers no longer tremble under the mouse, long ways stay on their paper. *Keepsakes:* a second Wide Sleeve or Handful of Sand brings new cards, and Pinch of Salt, Black Cat, Steady Hand and Bear Hug do what they say, also under chaos. *New bosses:* the Giant's page says what his steps cost at this place, the Weathercock shows all five colours on a phone, what sleeps is said in words. *Coin:* round again with less motion, lies there as soon as you skip it, survives a double click, says who is offline. *Saves:* story mode in two tabs no longer loses stars, and an old tab no longer destroys what a newer version saved. *Weekly challenge:* every week to the end of 2027 can be finished in every time zone; eight bids fit in one line on small phones. *Achievements:* all 33 can be earned; an online game that ended without you brings them too, also when your line died unnoticed, and the results still name them after a reload |
| 2026-12-27 | D-167 | **The C# version has caught up.** The Road on all four levels with its 15 bosses, 45 keepsakes, powers and *Double or Nothing*; the weekly challenge; Sealed Fate with its lessons; achievements, card backs and tablecloths, days in a row, the trick that decided a game; a Settings page with the picture, movement, sound and your own keys; the new Solo page. Made by six agents side by side, and compared with the browser move by move: whole roads on every level with every offer and every saved text, 75 weeks, games of Sealed Fate and evenings of achievements. The Windows program is now there for download as soon as it has started once, before the long test. *Not tested:* a real Windows computer (TEST-40), a real controller; the new sounds were measured, not listened to. |
| 2026-12-27 | #32, #34, #35 | **Three faults the testers found, repaired in both versions.** An open game of yesterday or last week is no longer lost behind today's when that was only looked at. In teams both winners of the coin toss get *Pure skill*, *They did their best* counts only bots you play against, and two seats of one table in two tabs no longer share their news. A screen reader hears which keepsake sleeps when the cards are dealt. A test of time zones knows that Havana stays an hour ahead of New York in new data (2026f). |
| 2026-12-27 | NEW-20 | **Examples that play by themselves, and a short How to play, in C# too.** All eleven examples (the game, a boss battle, the Road, every mode, Sealed Fate) play at the real table with the Jester's words, a hand that presses, and a bar to stop, go back and go on. How to play has three pages: the game, the modes, and all rules at a glance; everything on it can be watched or played, the long chapters are gone. Every example comes to the same table as in the browser after each of its 180 steps. *Not tested:* the sound by ear, and Watch from an online lobby. |
| 2026-12-27 | D-170 to D-172 | **Clearer menus.** Settings in one place, from the home page and from a running game, with keys you can choose yourself and *less motion* as a choice. Achievements and statistics have a page each. How to play is new: watch it or play it, and one card with the rules at a glance; the Road has a lesson. Every mode has its full name everywhere, better signs, and says what it is when you point at it; a click leads straight to a game with it. While you set up a game nothing jumps any more. And a page left open over midnight names the new deal and the new week (#33). In Safari, How to play can be scrolled when it is opened from a running game; it never could. Not tried by hand: a real controller, a real phone |
| 2026-12-27 | #36, D-173 | **22 questions answered.** What the testers of the Road, the coin, the weeks and the achievements had asked the owner is built, in both versions: the Crown is yours under chaos too, the umbrella no longer wets the net, Old Clod feels his own mistakes, six weeks up to the end of 2028 get cards that can be won, achievements count what you said yourself, and the words say what happens. C# comes to the same in 91 comparisons. *Not tested:* a real browser without storage, a screen reader. |
| 2026-12-27 | D-174, D-175 | **The table looks the same in every window on a computer.** A browser that isn't on full screen shows the full-screen table, only smaller: wheel, words, plates and cards are where they always are. In fights the cards on the table are bigger. In C# the players' plates go back to their usual size when the cards of half-blind are gone. *Not tested:* Brave itself, a real laptop. |
| 2026-12-28 | D-176 to D-179 | **The Road goes on.** The Spyglass looks at another hand in every round. Everything that hits is added up and then multiplied, and you can watch the damage climb keepsake by keepsake. Behind the end of each road wait three new, stronger keepsakes, twelve in all. Every fight gives points; the ten best runs have a list, and a run can be sent to friends. Whoever has walked all four roads finds a fifth one without an end. And in the browser a keepsake no longer lands a second time when the mouse leaves it: the test for it fails with the old page. All of it in C# too, compared in 80 runs with 22,000 steps. *Not tested:* how it feels, the sound by ear, a person past the fifteenth boss. |
| 2026-12-29 | D-180 to D-182 | **Blows that land.** After a round the damage climbs, every × flies into it and shakes it, and then it hits the boss, who is thrown back before his life falls; then he hits back. Stars on the Road are for the points of a whole run now, not for single bosses. A draw and Double or Nothing are the same toss of the same coin. All of it in C# too. On the way: whoever came back to a room that was gone could still be "invited" to it (the red test in Safari's engine), and rounds on the Road don't count to 12 any more in C#. *Not tested:* listened to (the three new sounds are only measured), a real Safari, a real controller. |
| 2026-12-29 | D-183 | **Nothing gives the result away.** After a round the blow is made in the middle of the table, every keepsake brings its share from the bag, then both are hit at once, and only then the results come. In C# too. A list of about a hundred odd bags to try, twelve jobs for a swarm of agents ([ITEM-TESTS.md](ITEM-TESTS.md)), and a tool that tries all 1,596 pairs in seconds (`tools/balance/combos.ts`). It found that the climbing number could be 1 or 2 beside the truth on its way, that the Bookworm couldn't bite Old Clod, and that Nerine's text forgot two items: all repaired. *Not tested:* by ear, on a real Windows computer. |
| 2026-12-29 | EX10, D-190 | **Stacked decks**, a new mode: two or three decks in one, everybody plays two cards to a trick, and of equal cards the first counts. For free play and rooms, in the browser and in C#, with a lesson, an example to watch and bots that know it. *Not tested:* played by people; in C# the screens were looked at on one computer, with another text library in the place of SDL2_ttf. |
