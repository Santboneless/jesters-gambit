# Contributing

Welcome! This is a small hobby project run by friends, part-time. **What there is to do is in [the plan](docs/PLAN.md)**, also for people who don't write code. If you do, read this page once, then the [rules reference](docs/RULES.md).

## Setup (≈ 10 minutes)

1. Install **Node.js 22.18 or newer** (LTS from nodejs.org) and **Git**.
2. Clone the repo and install:
   ```sh
   git clone https://github.com/Santboneless/jesters-gambit.git
   cd jesters-gambit
   npm install
   ```
3. Check everything works:
   ```sh
   npm test            # engine, server and web tests
   npm run typecheck   # TypeScript across all packages
   npm run test:e2e    # browser tests (first time only: npx playwright install chromium)
   npm run dev:server  # game server on :3001 (restarts on changes)
   npm run dev:web     # web app with hot reload → http://localhost:5173
   ```

### Browser tests, quickly

- Only the tests you need, by a word from their name: `npm run test:e2e -- -g "tutorial"`.
- Two tests run side by side; on a computer with more cores: `E2E_WORKERS=4 npm run test:e2e`.
- Tests that aren't about an animation skip all of them, and the pauses of the bots too: `openPage(browser, {}, SKIP)` (`e2e/speed.ts`, D-112). That is the choice for a new test. `FAST` and `SLOW` play every animation, only faster: for tests that look at one. Leave the speed out when the test is about timing, and in online games (the server keeps real time). To look at a table in the middle of a skipped game: `stopAt`, just before that moment. When only one moment has to be seen, `setSpeed(page, 1)` before it brings back real time.

### Browser tests in Firefox and Safari

`npm run test:e2e` uses Chromium only (the engine of Chrome and Edge), to stay quick. GitHub runs them in Firefox and WebKit too, but only when `staging` goes into `main` (D-113, D-135). So if your change could look or behave differently in another browser, run them yourself:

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
| `native/` | The C# version for the desktop: `Engine` (the same rules), `Game` (window, drawing, sound), `tools` (takes art, sounds and bosses over from the web). See [NATIVE.md](docs/NATIVE.md) | A + C |
| `desktop/` | The web app packed as a program with Electron. See [DESKTOP.md](docs/DESKTOP.md) | B |
| `tools/` | Generators: `pixel-art/` (sprites → `art/data.ts`), `sounds/` (Kenney conversion), `music/` (the music, one script for each band) | C + D |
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

1. Pick something from [the plan](docs/PLAN.md), open an issue with its code (`FIX-2: …`) and assign yourself. Take at most 1–2 at a time.
2. Branch from `staging`: `fix-2-control-characters`, `new-3-boss-entrances`, `docs/rules-q4`. (As long as there is no `staging` on GitHub, read `main`.)
3. One work package for each PR, or one slice of a large one; bundle small things. Run all tests on your own computer, then open the PR **into `staging`** and fill in the checklist.
4. CI must be green. Another person reviews. When working solo, CI is the reviewer and you re-read your own diff the next day.
5. Merge into `staging`, close the issue, and take the line out of the plan.
6. When there is something worth playing, somebody opens a PR from `staging` into `main`. It tests everything; `main` is what players get.

### What GitHub tests, and when

The repository has a limited number of minutes on GitHub every month, for all of us together; each job is rounded up to a whole minute, and a minute of Windows counts for more than one of Linux. On 24 December 2026 a single day used up 1,400. So GitHub tests little on the way and everything once (D-135):

| Pull request | What runs | Minutes for each push |
|---|---|---|
| Only documents changed | Nothing but the look at what changed | 1 |
| Into `staging`: tools, unit tests, the Electron program | Types, unit tests, build | 1 to 2 |
| … the browser version (`apps`, `packages`, `e2e`, lock file) | also the browser tests in Chromium | 7 to 9 |
| … the C# version | Types, unit tests, build, C# against TypeScript | 3 to 4 |
| … rules, server or texts that both versions share | all of that | 9 to 11 |
| **From `staging` into `main`** | Everything: also Firefox, WebKit, the finished C# programs for Windows and Linux, the server's image | about 45 |
| A quick repair straight into `main` | As into `staging` | as above |
| With the label `full-test`, whatever it changes | Everything | about 45 |
| A draft | Nothing, until it is *ready for review* | 0 |

A check called `result` sums it up. After a merge nothing runs again. *Desktop* (Electron) runs by itself in addition when its own few files changed. Everything by hand: *Actions > CI > Run workflow*, and choose the branch.

What that asks of everybody:

- **The whole tests run on your own computer first** (`npm run check`, `npm run test:e2e`, and `npm run test:native` if rules, shared texts or C# changed). GitHub confirms, it doesn't search.
- **Push when it is finished**, not after every commit. A new push stops the run before it, but the minutes until then are gone.
- **Bundle small things**: three little repairs in one PR cost a third.
- **Open the PR from `staging` into `main` late, or as a draft.** While it is open and ready, every merge into `staging` is a push to it and tests everything again.
- Merge it with a **merge commit**, not with *Squash*, so that both branches keep the same history. After a quick repair into `main`, merge `main` back into `staging`.
- A last commit with `[skip ci]` in its message (or a squashed one that contains such messages) starts nothing at all, and then `result` never comes. Push another commit without it.

What runs when is decided in `.github/checks/choose.mjs`; the table beside it (`choose.test.mjs`) is part of `npm test`.

**Changing a game rule:** update `docs/RULES.md`, add a row to `docs/DECISIONS.md`, write or adjust the test, *then* change the engine, in `packages/game-engine` and in `native/Engine`. `npm run test:native` (needs the .NET 8 SDK) checks that both still play the same.

## Definition of done (from the plan, §8)

- [ ] Every game-rule change has a deterministic test and at least one edge-case test.
- [ ] The server rejects illegal moves, duplicate actions, wrong turns and invalid bids without corrupting the room.
- [ ] No client ever receives an opponent's hidden cards, the seed or the deck order. Send `getPlayerView` only.
- [ ] Works in two browsers. Reconnect behaviour is documented.
- [ ] Usable on a computer (also with 600 px of height) and on a phone on its side; menus at 320 px. Keyboard focus works, and suits show a symbol as well as a colour.
- [ ] Reviewed by someone other than the author, when there is someone. Staging smoke test passes.
- [ ] Known limitations noted in the PR or the docs.

## Rhythm

- **Weekly 30-min sync:** demo something that works, name blockers, assign 1–2 tasks per person.
- **Mid-week:** async "done / next / blocked" comment in your issue.
- **After a game night:** one Playtest issue per person, while it is fresh.
- **Every two weeks:** go through `docs/PLAN.md` together: what is done, what is new, what comes first.
