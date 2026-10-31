# Roadmap: solo edition

The full team plan is in `docs/planning/Wizard_Online_Project_Roadmap_and_Team_Plan.docx`. It assumes **4 people × 6–8 h/week for 16 weeks (~478 h)**. This page adapts it for **one person now, friends later**. The milestones, the scope gate and the definition of done stay exactly as in the plan. What changes is that milestones become **sequential gates instead of calendar weeks**.

## Honest capacity check

| | Hours (plan estimates + 20%) |
|---|---|
| MVP work packages (everything except X01–X03, P02) | ~385 h |
| Already covered on day 1: E01, E02, most of Q01, CI file, local demo | about −70 h |
| **Remaining to the original-rules beta (M5)** | **~300 h** |
| Expanded 7–12 mode (X01–X03) + pilot (P02) | ~95 h |

Working alone at 8 h/week, the plan's estimates put M5 about 35–40 weeks away. AI-assisted coding usually beats those estimates, so **re-estimate after M2 using your real pace** (roadmap §11: re-estimate every two weeks). Each friend who joins roughly divides the remaining time. The scope gate still applies: the 7–12 mode waits until the original game is reliable.

## Gates, in order

| Gate | Done when… | Status |
|---|---|---|
| **M0 · Scope locked** | RULES.md reviewed and open questions answered; repo on GitHub with CI green; project board created; first desktop + phone wireframe | 🟡 repo scaffolded; your review, GitHub and the wireframe are next |
| **M1 · Rules engine** | Deterministic deck/deal/bid/trick/score logic with edge-case tests | 🟢 implemented: 50 tests, full random games for 3–12 players. Still to do: your review against RULES.md, plus the remaining networking/UX cases (those belong to M4) |
| **M2 · Multiplayer shell** | Two browser tabs join one room by code, see the correct public state and take turns | 🟢 rooms, codes, invite link, lobby, server-authoritative state |
| **M3 · Complete match** | 3–6 guests finish a full match online with bidding, trumps, specials and score history | 🟡 works in automated 4-browser tests; **next: first real session with friends over the tunnel** ([PLAY_ONLINE.md](PLAY_ONLINE.md)) |
| **M4 · Reliability** | Reconnect, timeouts, invalid/duplicate action handling, automated browser test | 🟡 reconnect + duplicate handling done; turn timeouts and a CI browser test remain |
| **M5 · Original beta** | Friends play full 3–6-player games on a hosted build; P0 bugs fixed | ⚪ **scope gate**: if late, the 7–12 mode waits |
| **M6 · Expanded alpha** | 7–12 presets playable; adaptive table; balance metrics logged | ⚪ X01–X03. The engine already supports the presets |
| **M7 · Pilot release** | Hosted build, help page, known limitations, next-version backlog | ⚪ P02 |

## Your next sessions

1. **First game night (1 h).** Follow [PLAY_ONLINE.md](PLAY_ONLINE.md), play a full game with friends, and note everything confusing or broken in a "Progress log" line or GitHub issues.
2. **Review the rules (1 h).** Read `docs/RULES.md`, answer Q1–Q6, and the trump house rule is confirmed (D-010).
3. **Put it on GitHub (1 h).** Create the repo, push, confirm CI is green, and create the project board from `BACKLOG.md`.
4. **Wireframe, D01 (2 h).** Improve the table based on the friends' feedback; plan the 12-player layout.
5. **H01, durable rooms (2 h).** Rooms survive a server restart. This must be done before moving to a permanent host.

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
