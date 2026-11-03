# Backlog

Work-package IDs match the team plan (§6), so each row can become one GitHub issue (title `[ID] name`, labels = role + milestone). Hours are the plan's estimates. Owner is **you** until friends join; the role letter shows who would take it over.

Status: ✅ done · 🟡 in progress / needs review · ⚪ not started

| ID | Work package | Role | Hours | Depends on | Gate | Status | Acceptance criteria |
|---|---|---|---|---|---|---|---|
| P01 | Scope + rules checklist | D | 10 | – | M0 | ✅ | Q1–Q6 answered on 2026-11-01 (RULES.md "Decided questions", D-019…D-022). Name chosen: Jester's Gambit (D-023). 3-way ties: the duel decides only the winner (D-031) |
| D01 | Wireframes + base design tokens | D | 18 | P01 | M0 | 🟡 | Pixel card set, castle table and score shields designed on the design canvas and built into the game (D-014). Remaining: figures for ranks 14–27, a more compact 12-player phone layout |
| E01 | Deal/trump/trick/scoring core | A | 28 | P01 | M1 | ✅ | `packages/game-engine`; RULES.md reference cases R1–R12 pass |
| E02 | Legal moves + state-transition guards | A | 20 | E01 | M1 | ✅ | R13: every illegal action rejected with a code; input state never mutated |
| Q01 | Unit tests / rule edge matrix | A+D | 18 | E02 | M1 | 🟡 | 68 engine tests: deck, specials, follow-suit, trump (both house rules), bidding/scoring rows of the test matrix covered. Remaining: review, plus extra cases found while playtesting |
| N01 | Room event protocol + authoritative state | B | 24 | E01 | M2 | ✅ | Server holds `GameState` per room; clients receive only `getPlayerView`; protocol in `packages/shared-types` |
| N02 | Lobby codes, invite, join/leave | B | 18 | N01 | M2 | ✅ | Four-letter room code + link; host starts the game; join/leave updates everyone |
| F01 | Guest lobby + settings UI | C | 18 | D01, N02 | M2 | ✅ | Enter name, create/join, choose preset (original / 7–12 presets); every house rule is a tick box with an on/off explanation; guests see the host's choices read-only; players can rename in the lobby, same-name clashes must be resolved, and everyone presses "I'm ready" before the host can start (D-026) |
| F02 | Cards + table + current-trick UI | C | 32 | D01, E01 | M3 | ✅ | Pixel cards, castle/parchment frame, responsive desktop/tablet/phone; animations (card play, trick hold + sweep, deal, trump flip, round banners, score count-up with deltas); larger trump panel under the scoreboard; misclick guards: no play while the last trick is on the table, double clicks ignored (D-016) |
| F03 | Bid dialog + legal-play indicators | C | 18 | F02, E02 | M3 | ✅ | Bid buttons (forbidden bid disabled under the house rule), legal cards highlighted |
| F04 | Scoreboard + round transitions | C | 16 | F02, E01 | M3 | ✅ | Round summary + final ranking; automatic next round after a 5 s countdown (D-016); a **Score sheet** button on the table shows every round so far (bid / won, points, running total, trump), and it opens by itself at game over |
| N03 | Reconnect, duplicate actions, disconnect | B | 20 | N01 | M4 | ✅ | Done: token reconnect, reclaim by name, duplicate `actionId` ignored, keep-alive; the server runs the round break (a refresh keeps the countdown); absent players get a bot stand-in (B01) |
| O01 | CI, staging, deployment | B | 18 | N01 | M4 | 🟡 | Repo on GitHub with the CI workflow. Remaining: confirm CI is green; one staging deploy (e.g. Render/Fly/Railway for the server, static host for the web app) |
| O02 | Error logs, ops, session health | B | 12 | O01 | M4 | 🟡 | Done: `/health`; the server logs room created/closed, joins, disconnects and game start. Remaining: log rejected actions; basic error reporting |
| Q02 | Full-match E2E + user test sessions | D+all | 30 | F01–F04 | M4–M5 | 🟡 | Done: Playwright browser tests in CI (`e2e/`, `npm run test:e2e`): two players + a bot play online through two rounds with a hand-privacy check and the score sheet, the server is crashed and restarted mid-game and both pages reconnect with the same cards; solo vs bots at 320 px with no sideways scroll. Each test starts its own real server. Remaining: keep a short notes log per game night |
| D02 | Accessibility + onboarding | C+D | 20 | M3 | M5 | 🟡 | Done: illustrated "How to play" guide (home, lobby, practice), reduced motion, focus states. Remaining: full keyboard play check |
| X01 | Expanded deck configuration + tests | A | 18 | E01, M5 | M6 | 🟡 | Engine presets + lobby selection (12 players) done; playable in practice; ranks 14–27 reuse the strongest sounds/effects. Remaining: balance logging hooks |
| X02 | 7–12-player adaptable table | C+D | 24 | F02, X01 | M6 | ⚪ | Readable at 12 players on desktop and phone |
| X03 | Playtest metrics + balance comparison | D+A | 24 | X01, X02 | M6 | ⚪ | Metrics from design notes §9 exported per game |
| H01 | Durable room snapshots (survive restart/deploy) | B | 8 | N01 | before permanent host | ✅ | Every room is saved to one JSON file (`ROOMS_FILE`, default `apps/server/data/rooms.json`) ~0.3 s after a change (temp file + rename) and on shutdown; reloaded on start. Players resume with their token; a running round break restarts; lobby seats get the usual 60 s grace; a broken file is set aside. 5 server tests + a hard-kill restart check (D-032) |
| H02 | Permanent hosting (Fly.io / Railway) + fixed URL | B | 6 | H01, O01 | M5 | 🟡 | Done: `Dockerfile` (one image: web app + server, rooms on `/data`), `fly.toml` (Frankfurt, one machine, 1 GB volume, sleeps when idle, `/health` check), CI builds the image and calls `/health`, step-by-step guide in `docs/DEPLOY.md` (D-033). Remaining: the owner creates the Fly account and runs the first `fly deploy`; optional own domain |
| B01 | Bot stand-in for absent players | A+B | 10 | N03 | M4 | ✅ | After 15 s on a disconnected player's turn a medium bot plays for them; seat shows "BOT PLAYING"; hands back on reconnect; pauses when nobody is connected; host can also add easy/medium/hard bots in the lobby. Engine + server tests (D-024) |
| B02 | Solo mode against bots | A+C | 8 | B01 | M5+ | ✅ | Home page "Play vs bots": 2–11 bots, one level for all, house rules as tick boxes; runs in the browser; same bot pacing and automatic round breaks as online |
| F06 | Tie-break dice duel | A+C | 6 | E01, F04 | M3 | ✅ | Engine `duel` phase: distinct guesses 1–20, seeded d20, first guesser rotates every roll, winner only (D-031); 5 engine tests. UI: dice-duel panel with a 1–20 picker (taken numbers disabled), tumbling d20 + sound, missed rolls, winner highlighted and named in the game-over ribbon; bots guess too |
| F05 | Sound + particle effects | C | 12 | F02 | M3 | ✅ | Card play, deal, trick win/sweep, round end, score and game-over sounds; one voice and one particle effect per rank (+ Wizard, Jester); mute/volume control remembered per browser; reduce-motion respected (D-015); looping background music with its own volume (D-017); a calm second track at the table that cross-fades with the menu music and ducks under the effects (D-018) |
| P02 | Pilot checklist, docs, feedback triage | D+all | 12 | M5, M6 | M7 | ⚪ | Release checklist, known limitations, next-version backlog |

## Ideas parked (not in scope, from the plan)

Accounts, public matchmaking, native apps, AI opponents, spectator mode, ranked play, custom card art, monetisation.
