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

### Your e-mail address

Every commit carries one, and everybody can read it here. On GitHub under *Settings > Emails*, turn on *Keep my email addresses private* and *Block command line pushes that expose my email*. The page shows you an address that ends in `users.noreply.github.com`; tell Git to use it: `git config --global user.email "…"`.

### You had the old repository

Until 25 December 2026 we worked in a private repository with another name. This one has the same history without private e-mail addresses, so **every commit has a new number**, and an old clone doesn't fit any more.

- Clone this repository anew, and **never push a branch from your old folder**: the old history would come with it.
- Unfinished branches were brought over under their old names. A branch that is missing, or got new commits since, comes over like this, in the new clone:
  ```sh
  git fetch ../wizard-online main my-branch:old-my-branch     # the path of your old folder
  git rebase --onto origin/main $(git merge-base FETCH_HEAD old-my-branch) old-my-branch
  git log --format='%ae %ce' origin/main..                    # only noreply addresses? Then:
  git push origin old-my-branch:my-branch
  ```
- Pull requests and issues stayed behind. A number up to 58 in the notes and commit messages means one of the old repository.

### Browser tests, quickly

- Only the tests you need, by a word from their name: `npm run test:e2e -- -g "tutorial"`.
- Two tests run side by side; on a computer with more cores: `E2E_WORKERS=4 npm run test:e2e`.
- Tests that aren't about an animation skip all of them, and the pauses of the bots too: `openPage(browser, {}, SKIP)` (`e2e/speed.ts`, D-112). That is the choice for a new test. `FAST` and `SLOW` play every animation, only faster: for tests that look at one. Leave the speed out when the test is about timing, and in online games (the server keeps real time). To look at a table in the middle of a skipped game: `stopAt`, just before that moment. When only one moment has to be seen, `setSpeed(page, 1)` before it brings back real time.

### Browser tests in Firefox and Safari

`npm run test:e2e` uses Chromium only (the engine of Chrome and Edge), to stay quick. GitHub runs them in Firefox and WebKit too, but only after the merge into `main`, or when you start it by hand (D-113, D-155). So if your change could look or behave differently in another browser, run them yourself:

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
2. Branch from `main`: `fix-2-control-characters`, `new-3-boss-entrances`, `docs/rules-q4`.
3. One work package for each PR, or one slice of a large one; bundle small things. Try what your change can break on your own computer, open the PR, and fill in the checklist.
4. CI must be green. Another person reviews. When working solo, CI is the reviewer and you re-read your own diff the next day.
5. Merge into `main`, close the issue, and take the line out of the plan. Look back seven minutes later: is `main` still green?

### What GitHub tests, and when

Short tests on the way, everything on `main` (D-155). The tests are free since the repository is public, so what counts is how long somebody waits:

| | What runs | Takes about |
|---|---|---|
| Every push to a pull request | Types, unit tests, build | 1 min |
| … if the browser version changed (`apps`, `packages`, `e2e`) | also the short browser tests: about 40 with the tag `@quick`, at least one for every part of the game, in Chromium | 2 min |
| … if rules, server, shared texts or C# changed | also C# against TypeScript | 2 min |
| … if only documents changed | Nothing but the look at what changed | 15 s |
| **After a merge into `main`** | **Everything:** all browser tests in Chromium, Firefox and Safari's engine, the finished programs for Windows and Linux (C# and Electron), the server's image | 7 min |
| By hand: *Actions > CI > Run workflow*, choose the branch | Everything | 7 min |
| A pull request that changes the tests' own rules (`.github/workflows`, `.github/checks`) | Everything | 7 min |

They run side by side, so the times don't add up.

- **The price:** a fault that only Firefox, Safari or a slow animation shows may be in `main` for a while before somebody knows. So start everything by hand before you merge something big, and repair a red `main` before anything else.
- **Players needn't notice:** Render can wait for green tests before it puts a new `main` online ([DEPLOY_FREE.md](docs/DEPLOY_FREE.md)).
- **A new test** gets the tag `@quick` only if nothing else touches that part of the game and it takes less than 6 seconds.
- A commit with `[skip ci]` in its message starts nothing at all.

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
