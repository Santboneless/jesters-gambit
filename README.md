# Jester's Gambit

A trick-taking card game in the browser, with friends in a room of your own or alone against bots: say how many tricks you will win, and win exactly that many. In the tradition of *Oh Hell*, with Sorcerers that always win and Jesters that never do. For **3–6 players**, as an option **7–12**.

> Status: **playable online (friends beta), playtested with friends.** **Want to help?** [docs/PLAN.md](docs/PLAN.md) says what needs testing, fixing, adding and deciding, also for people who don't code.

**What's in it:** room codes and invite links · chat and emotes · ranked matches with Elo ratings (after two minutes of waiting, bots of about your strength fill the table) · bots (easy/medium/hard) to fill seats, stand in for disconnected players, or play solo against (free play) · story mode: a tale in seventeen stops, at each a boss with a strategy and most with a rule of their own, four difficulties · the Road: 6 to 15 bosses with one life, and a keepsake to choose before every fight · a daily deal of about 6 minutes, the same cards for everybody · a calm lobby: our base rules, and one menu with every additional mode and option · full games for 3–6 players (7–12 as an option) · reconnect after a refresh · pixel-art medieval cards and a table in perspective, and a steampunk theme (every player picks their own) · animations, a sound and a particle effect for every rank · an original tune in an arrangement for the menu and one for the table, in both themes · a title page where the Jester welcomes new players · a tutorial you play, with a lesson for every additional mode, examples that play by themselves, and all the rules on one illustrated page · an in-game menu · playable with the keyboard alone, with shortcuts.

## Quick start

Requires Node.js ≥ 22.18.

```sh
npm install
npm test            # engine, server and web tests
npm run online      # build + start the game at http://localhost:3001
```

**Play with friends over the internet:** see [docs/PLAY_ONLINE.md](docs/PLAY_ONLINE.md) (Cloudflare Tunnel, about 5 minutes). For a permanent address, see [docs/DEPLOY_FREE.md](docs/DEPLOY_FREE.md) (free: Render or Koyeb, browser only) or [docs/DEPLOY.md](docs/DEPLOY.md) (Fly.io, always quick to wake).

**As a program for Windows or Linux** (no internet needed): see [docs/DESKTOP.md](docs/DESKTOP.md).

## Structure

```
apps/
  web/              React + Vite client: home, lobby, solo (free play, story mode), table, menu
                    src/fx/ = sounds, card sounds and effects · public/sounds/ = Kenney CC0 sounds
                    src/themes/ = other looks than the medieval one, loaded when chosen
  server/           Node + ws server: rooms, sessions, reconnect; serves the built web app
packages/
  game-engine/      Pure, deterministic rules engine + tests (zero dependencies)
  shared-types/     WebSocket protocol types shared by web and server
native/             The C# version for the desktop, being built (docs/NATIVE.md)
desktop/            The program for Windows and Linux (Electron): window, save file, a table for the same Wi-Fi
docs/
  PLAN.md           What is open and how to help
  RULES.md          Rules reference: the engine implements exactly this
  DECISIONS.md      Decision log
  ROADMAP.md        Milestone gates, solo plan, progress log
  BACKLOG.md        Work packages (P01…X03) with acceptance criteria
  PLAY_ONLINE.md    Hosting a game night from your PC via Cloudflare Tunnel
  DESIGN.md         Game-screen layout, design tokens, seat placement maths, breakpoints
  DEPLOY_FREE.md    Free hosting on Render (render.yaml in the root) or Koyeb, step by step in the browser
  DESKTOP.md        The program: how to get and build it, and what Steam needs on top
  NATIVE.md         The C# version: why, the plan, how it stays equal to the web version
  DEPLOY.md         Permanent hosting on Fly.io (Dockerfile + fly.toml in the root)
  BALANCE.md        Playtest metrics (one line per game) and the bot balance comparison, the rules lab, boss tuning
  planning/         Original roadmap + 7–12 player design notes (.docx)
tools/
  pixel-art/        Sprite sources and the generators for the cards, the themes and art/data.ts
  sounds/           How the Kenney sounds were picked and converted
  music/            compose.py makes the music (both arrangements), clockwork.py and airship.py the two steampunk versions
```

## Engine in 10 lines

```ts
import { createConfig, createGame, applyAction, getPlayerView } from '@wizard/game-engine';

const config = createConfig({ playerCount: 4 });          // 7–12 → expanded mode automatically
let state = createGame({ players, config, seed });        // seed: secret, server-side
const r = applyAction(state, { type: 'bid', playerId: 'p2', bid: 1 });
if (r.ok) state = r.state; else console.log(r.error.code); // e.g. NOT_YOUR_TURN
const view = getPlayerView(state, 'p2');                  // the only thing a client may receive
```

## Contributing

What there is to do: [docs/PLAN.md](docs/PLAN.md). How to work on the code: [CONTRIBUTING.md](CONTRIBUTING.md).

## Rights note

A hobby project by friends, not connected with any publisher. The rules are those of a well-known family of card games; the name, the words, the art and the music are our own. *Wizard* and *Wizard Extreme* are names of card games that belong to their owners; here a Sorcerer is only a character on a card.

Not ours: the sound effects are by Kenney (CC0, `apps/web/public/sounds/CREDITS.md`), the font Alagard is by Hewett Tsoi and Pixelify Sans by Stefie Justprince (`apps/web/public/fonts/CREDITS.md`).

**There is no licence yet**, so all rights stay with the people who wrote it: read it, learn from it and play it, but ask before you use parts of it elsewhere. Pull requests are welcome.
