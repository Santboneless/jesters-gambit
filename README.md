# Jester's Gambit

A trick-taking card game: say how many tricks you will win, and win exactly that many. In the tradition of *Oh Hell*, with Sorcerers that always win and Jesters that never do. Alone against bots and bosses, or with friends in a room of your own, for **3 to 6 players**, as an option up to **12**. It runs in the browser and as a program for Windows and Linux.

> Status: **friends beta, playable online and alone.** **Want to help?** [docs/PLAN.md](docs/PLAN.md) says what needs testing, fixing, adding and deciding, also for people who don't code.

## What's in it

**Alone**

- **Story mode:** a tale told by a book, in seventeen stops. At each one waits a boss with a strategy and mostly a rule of its own. Four difficulties.
- **The Road:** one life for 6, 9, 12 or 15 bosses, and a keepsake to choose before every fight. Whoever has walked all four finds one without an end.
- **Free play:** you against 2 to 11 bots (easy, medium or hard), by our base rules or with a twist: the Jester's wheel, half-blind bidding, side bets, absolute chaos, the double-edged sword, teams, stacked decks, a big table.
- **Sealed Fate:** a game of its own, with seals instead of bids. The fewest points win.
- **Today:** a daily deal of about 6 minutes and a weekly challenge with odd rules, the same cards for everybody.

**With friends**

- Rooms with a code and an invite link, every mode and option in the lobby, chat and emotes. Bots fill empty seats, and you are back at your table after a reload.
- Ranked play with Elo ratings. After two minutes of waiting, bots of about your strength fill the table.

**And around it**

- Two themes with characters, bosses, sounds and a tale of their own: **The Old Kingdom** and **The Clockwork Court**. All of it is pixel art, and every card comes to life when it is played.
- A tutorial you play, lessons and examples that play by themselves, 67 achievements, statistics.
- Mouse, touch, keyboard (with keys of your own) or controller, and a switch for less motion.

## Quick start

Requires Node.js ≥ 22.18.

```sh
npm install
npm test            # engine, server and web tests
npm run online      # build + start the game at http://localhost:3001
```

**Play with friends over the internet:** see [docs/PLAY_ONLINE.md](docs/PLAY_ONLINE.md) (Cloudflare Tunnel, about 5 minutes). For a permanent address, see [docs/DEPLOY_FREE.md](docs/DEPLOY_FREE.md) (free: Render or Koyeb, browser only) or [docs/DEPLOY.md](docs/DEPLOY.md) (Fly.io, always quick to wake).

**As a program for Windows or Linux** (no internet needed), there are two:

- **The C# version**, which is to become the real one for the desktop: everything but chat and emotes. GitHub > Actions > *CI* > the newest run on `main` > Artifacts > `Jesters-Gambit-Windows` or `Jesters-Gambit-Linux` (you have to be signed in). More in [docs/NATIVE.md](docs/NATIVE.md).
- **The browser version in a window** (Electron), until the C# one can do everything: [docs/DESKTOP.md](docs/DESKTOP.md).

## Structure

```
apps/
  web/              React + Vite client: home page, lobby, every way to play alone, the table
                    src/fx/ = sounds and effects · src/art/ = cards, bosses, places of the story
                    src/themes/ = The Clockwork Court, loaded when it is chosen
  server/           Node + ws server: rooms, sessions, reconnect, ranked play; serves the built web app
packages/
  game-engine/      Pure, deterministic rules, bots and bosses + tests (no dependencies)
  shared-types/     WebSocket protocol types shared by web and server
native/             The C# version: Engine (rules and bots again), Game, Tests, and tools that take art, texts and sounds over
desktop/            The browser version as a program (Electron): window, save file, a table for the same Wi-Fi
e2e/                Browser tests (Playwright)
tools/
  pixel-art/        Sources of all pictures, and what writes them into the game
  music/            compose.py, clockwork.py and airship.py make the music
  sounds/           How the Kenney sounds were picked and converted
  balance/          Thousands of bot games: modes, bosses, the Road, its keepsakes
  storm/            Many players at once on a server
  look/             Pictures of the game at many sizes
docs/
  PLAN.md           What is open and how to help
  SWARM.md          The same as jobs for many coding agents, ITEM-TESTS.md: odd bags of keepsakes to try
  RULES.md          Rules reference: the engine implements exactly this
  DECISIONS.md      What was decided, why, and what was rejected
  ROADMAP.md        Milestones and progress log
  BACKLOG.md        The first work packages
  DESIGN.md         How it looks and feels: table, menus, book, blows, sizes, colours
  BALANCE.md        What was measured: real games, modes, bosses, the Road
  NATIVE.md         The C# version: why, how it stays equal to the browser version
  DESKTOP.md        The Electron program, and what Steam needs on top
  PLAY_ONLINE.md    A game night from your PC via Cloudflare Tunnel
  DEPLOY_FREE.md    Free hosting on Render or Koyeb, step by step
  DEPLOY.md         Permanent hosting on Fly.io
  planning/         The original roadmap and notes for 7 to 12 players
```

## Engine in 10 lines

(The packages are still called `@wizard/…` inside the code, after the first working title. Nobody sees it in the game.)

```ts
import { createConfig, createGame, applyAction, getPlayerView } from '@wizard/game-engine';

const config = createConfig({ playerCount: 4 });          // 7–12 → expanded mode automatically
let state = createGame({ players, config, seed });        // seed: secret, server-side
const r = applyAction(state, { type: 'bid', playerId: 'p2', bid: 1 });
if (r.ok) state = r.state; else console.log(r.error.code); // e.g. NOT_YOUR_TURN
const view = getPlayerView(state, 'p2');                  // the only thing a client may receive
```

## Contributing

What there is to do: [docs/PLAN.md](docs/PLAN.md). How to work on the code: [CONTRIBUTING.md](CONTRIBUTING.md). For coding agents: [AGENTS.md](AGENTS.md).

## Rights note

A hobby project by friends, not connected with any publisher. The rules are those of a well-known family of card games; the name, the words, the art and the music are our own.

Not ours: the sound effects are by Kenney (CC0, `apps/web/public/sounds/CREDITS.md`), the font Alagard is by Hewett Tsoi and Pixelify Sans by Stefie Justprince (`apps/web/public/fonts/CREDITS.md`).

**There is no licence yet**, so all rights stay with the people who wrote it: read it, learn from it and play it, but ask before you use parts of it elsewhere. Pull requests are welcome.
