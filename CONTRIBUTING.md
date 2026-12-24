# Contributing

Welcome! This is a small hobby project run by friends, part-time. Read this page once, then the [roadmap](docs/ROADMAP.md) and the [rules reference](docs/RULES.md).

## Setup (≈ 10 minutes)

1. Install **Node.js 22.18 or newer** (LTS from nodejs.org) and **Git**.
2. Clone the repo and install:
   ```sh
   git clone https://github.com/Santboneless/wizard-online.git
   cd wizard-online
   npm install
   ```
3. Check everything works:
   ```sh
   npm test            # engine + server tests
   npm run typecheck   # TypeScript across all packages
   npm run test:e2e    # browser tests (first time only: npx playwright install chromium)
   npm run dev:server  # game server on :3001 (restarts on changes)
   npm run dev:web     # web app with hot reload → http://localhost:5173
   ```

### Browser tests, quickly

- Only the tests you need, by a word from their name: `npm run test:e2e -- -g "tutorial"`.
- Two tests run side by side; on a computer with more cores: `E2E_WORKERS=4 npm run test:e2e`.
- Games against bots run in fast time (`FAST`, `SLOW` in `e2e/game.spec.ts`; how: `e2e/speed.ts`, D-090). A new test that only has to get through a game should ask for it: `openPage(browser, {}, FAST)`. Leave it out when the test is about timing or animation, and in online games. When only one moment has to be seen, `setSpeed(page, 1)` before it brings back real time.

### Browser tests in Firefox and Safari

`npm run test:e2e` uses Chromium only (the engine of Chrome and Edge), to stay quick. CI runs every test in three engines, one job each (`e2e (chromium)`, `e2e (firefox)`, `e2e (webkit)`), so a pull request always tells you about the other two (D-105). To run them yourself:

```sh
npx playwright install firefox webkit   # first time only
npm run test:e2e:firefox
npm run test:e2e:webkit                 # Safari's engine
npm run test:e2e:all                    # all three
npm run test:e2e:webkit -- -g "tutorial"
```

- A test that fails in one engine only: first find out whether the game, the test or the engine is wrong. Players with that browser have the same problem if it is the game, so fix it there.
- `test.skip` for one engine only when the test can't work there at all, with a comment that says why.
- WebKit on Windows and Linux is Safari's engine, not Safari: try a new sound, full screen or touch feature on a real iPhone or Mac too.
- Playwright 1.56 stopped while unpacking the browsers on Node 26 (no error, it just never ends). If that happens to you, install them with the Node version CI uses (22).

## Where things live

| Path | What | Role |
|---|---|---|
| `packages/game-engine` | Pure rules: deck, deal, trump, legal plays, tricks, scoring, player views. No I/O, no randomness except the seeded RNG. | A |
| `packages/shared-types` | WebSocket message types shared by server and web | A + B |
| `apps/server` | Node + `ws`: rooms, sessions, authoritative state, reconnect, serves the web app | B |
| `apps/web` | React + Vite client: lobby, table, hand, bidding, scoreboard, How to play guide. `src/art/` pixel art + animation helpers, `src/fx/` sound, music and particles, `public/sounds/` audio files | C |
| `tools/` | Generators: `pixel-art/` (sprites → `art/data.ts`), `sounds/` (Kenney conversion), `music/` (the two music loops) | C + D |
| `docs/` | Rules, decisions, roadmap, backlog; original planning docs in `docs/planning/` | D |

## Roles

| Role | Domain | Person |
|---|---|---|
| A · Game / backend | Rules engine, scoring, validation | project owner (for now) |
| B · Multiplayer / platform | Rooms, sockets, reconnect, deployment | project owner (for now) |
| C · Frontend / interaction | Table, cards, lobby, status UI | project owner (for now) |
| D · Product / UX / QA | Requirements, wireframes, tests, playtests | project owner (for now) |

Ownership means you're responsible for getting it done, not that you have to write every line yourself.

## Workflow

1. Pick an issue from **Ready** on the project board and assign yourself. Take at most 1–2 at a time.
2. Branch from `main`: `feat/N01-room-protocol`, `fix/trick-winner-jester`, `docs/rules-q4`.
3. Keep PRs **small**: one work package, or one slice of one. Fill in the PR checklist.
4. CI must be green. Another person reviews. When working solo, CI is the reviewer and you re-read your own diff the next day.
5. Squash-merge into `main`, then move the issue to **Done**.

**Changing a game rule:** update `docs/RULES.md`, add a row to `docs/DECISIONS.md`, write or adjust the test, *then* change the engine.

## Definition of done (from the plan, §8)

- [ ] Every game-rule change has a deterministic test and at least one edge-case test.
- [ ] The server rejects illegal moves, duplicate actions, wrong turns and invalid bids without corrupting the room.
- [ ] No client ever receives an opponent's hidden cards, the seed or the deck order. Send `getPlayerView` only.
- [ ] Works in two browsers. Reconnect behaviour is documented.
- [ ] Usable at desktop and phone (320 px) widths. Keyboard focus works, and suits show a symbol as well as a colour.
- [ ] Reviewed by someone other than the author, when there is someone. Staging smoke test passes.
- [ ] Known limitations noted in the PR or the docs.

## Rhythm

- **Weekly 30-min sync:** demo something that works, name blockers, assign 1–2 tasks per person.
- **Mid-week:** async "done / next / blocked" comment on the board.
- **Every two weeks:** re-estimate the remaining work and update `docs/ROADMAP.md`.
