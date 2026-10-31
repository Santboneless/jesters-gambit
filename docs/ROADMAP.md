# Roadmap: solo edition

The full team plan is in `docs/planning/Wizard_Online_Project_Roadmap_and_Team_Plan.docx`. It assumes **4 people × 6–8 h/week for 16 weeks (~478 h)**. This page adapts it for **one person now, friends later**. The milestones, the scope gate and the definition of done stay exactly as in the plan. What changes is that milestones become **sequential gates instead of calendar weeks**.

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
| Rules engine | Deck, deal, trump, bids, legal plays, tricks and scoring for 3–12 players; seeded, deterministic, zero dependencies; **68 tests** |
| House rules (tick boxes in the lobby) | Lead colour per trick when there is no trump (D-010, on by default), trump instead of following (D-013, on), bids can't add up (D-008, off), choice of three 12-player decks |
| Online play | Room codes + invite link, lobby, host start/end, server-authoritative state (clients only see their own hand), auto-reconnect and seat reclaim, duplicate-action guard, keep-alive; one port for Cloudflare Tunnel; **15 server tests** |
| Pacing | The finished trick stays on the table ~2 s, and nobody can play during it; double clicks are ignored; bids unlock after the deal; the server deals the next round itself after a **5 s** countdown (D-016) |
| Look | Pixel-art medieval cards (Gnome … Dragon, Wizard Z, Jester N), castle-and-parchment table, score shields; responsive for desktop, tablet and phone (D-014) |
| Animations | Card play, trick hold + sweep, deal, trump flip, round banner, round-end ribbon, score count-up with +/− bubbles; reduce-motion respected |
| Sound | Kenney CC0 effects; a chiptune voice and a particle effect for every rank; big Wizard and Jester moments; two original music loops (menu "Tavern of Tricks", table "Counting Tricks") that duck under the effects; mute, volume and music controls (D-015, D-017, D-018) |
| Help | Illustrated "How to play" guide with 9 chapters and 14 live examples, reachable from home, lobby and practice |
| Practice | Pass-and-play on one screen for 3–12 players, same rules and table |
| Project | On GitHub (`Santboneless/wizard-online`) with CI workflow, issue/PR templates, decision log (D-001…D-018), backlog, hosting guide |

**Not done yet (most important first):** answer the rule questions Q1–Q6 · full score history across rounds (F04) · turn timer / auto-play for absent players (N03, Q4) · a browser test in CI (Q02) · durable rooms (H01), then a permanent host (H02) · the 12-player table on phones (X02) and figures for ranks 14–27 (D01).

## Gates, in order

| Gate | Done when… | Status |
|---|---|---|
| **M0 · Scope locked** | RULES.md reviewed and open questions answered; repo on GitHub with CI green; project board created; first desktop + phone wireframe | 🟡 repo on GitHub with CI workflow; design done and built in (pixel art, responsive table). Remaining: answer Q1–Q6 in RULES.md, create the project board, check CI is green |
| **M1 · Rules engine** | Deterministic deck/deal/bid/trick/score logic with edge-case tests | 🟢 68 tests, full random games for 3–12 players, both house rules. Remaining: your review against RULES.md |
| **M2 · Multiplayer shell** | Two browser tabs join one room by code, see the correct public state and take turns | 🟢 rooms, codes, invite link, lobby, server-authoritative state |
| **M3 · Complete match** | 3–6 guests finish a full match online with bidding, trumps, specials and score history | 🟡 full games played with friends over the tunnel; their feedback led to the animations, pacing and sound work. Remaining: **full score history across rounds** (F04) |
| **M4 · Reliability** | Reconnect, timeouts, invalid/duplicate action handling, automated browser test | 🟡 reconnect, seat reclaim, duplicate handling, server-run round breaks and misclick guards done (15 server tests). Remaining: turn timer (Q4), a browser test in CI |
| **M5 · Original beta** | Friends play full 3–6-player games on a hosted build; P0 bugs fixed | ⚪ needs H01 (durable rooms) + H02 (permanent host). **Scope gate**: if late, the 7–12 mode waits |
| **M6 · Expanded alpha** | 7–12 presets playable; adaptive table; balance metrics logged | ⚪ the engine and the lobby already support 7–12 players and the three 12-player decks, playable in practice. Remaining: X02 phone layout, ranks 14–27 art, X03 metrics |
| **M7 · Pilot release** | Hosted build, help page, known limitations, next-version backlog | ⚪ P02 |

## Your next sessions

1. **Commit and push this week's work (15 min).** Sound, music, pacing fixes and docs are in your folder but not yet committed. Check that CI is green on GitHub.
2. **Next game night (1 h).** Try the new pacing, sounds and music with friends; note the music/effects balance and anything confusing, in GitHub issues or the progress log.
3. **Review the rules (1 h).** Read `docs/RULES.md` and answer Q1–Q6 (ties, absent players, …). This closes M0 and M1.
4. **Score history, F04 (2 h).** A table of every round's bids and points, so M3 is complete.
5. **Turn timer, N03 (2–3 h).** What happens when someone stays away (Q4): wait, auto-play or skip.
6. **H01, durable rooms (2 h).** Rooms survive a server restart; required before a permanent host (H02).
7. **Then the 7–12 mode:** the 12-player phone layout (X02) and figures for ranks 14–27.

## Working solo: lightweight routine

- **Weekly (15 min):** update the board, write one line in "Progress log" below, and pick at most two tasks for next week.
- **Still use branches and PRs**, even alone. CI acts as your reviewer, and the habit is already in place when friends join.
- **Every two weeks:** re-estimate the remaining work and update the gate table above.
- **Freeze features** for the week before you invite friends to a test session.

## When friends join

1. Send them `CONTRIBUTING.md`. Setup takes about 10 minutes.
2. Give each person one role from the plan (A game/backend, B multiplayer/platform, C frontend, D product/UX/QA) and update the table in `CONTRIBUTING.md`. A good first handoff is **C (frontend)** or **B (multiplayer)**, because the package boundaries keep their work separate from yours.
3. Start the weekly 30-minute sync from the plan (§11) and the mid-week async update on the board.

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
