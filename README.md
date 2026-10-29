# Wizard Online *(working title)*

A browser-based, real-time, room-code multiplayer trick-taking game that follows Wizard-style rules for **3–6 players**, plus an experimental **7–12 player** mode.

> Status: **playable online (friends beta)**: rooms, lobby, reconnect, full games for 3–12 players. See [docs/ROADMAP.md](docs/ROADMAP.md).

## Quick start

Requires Node.js ≥ 22.18.

```sh
npm install
npm test            # engine + server tests
npm run online      # build + start the game at http://localhost:3001
```

**Play with friends over the internet:** see [docs/PLAY_ONLINE.md](docs/PLAY_ONLINE.md) (Cloudflare Tunnel, about 5 minutes).

## Structure

```
apps/
  web/              React + Vite client: home, lobby, table, practice mode
  server/           Node + ws server: rooms, sessions, reconnect; serves the built web app
packages/
  game-engine/      Pure, deterministic rules engine + tests (zero dependencies)
  shared-types/     WebSocket protocol types shared by web and server
docs/
  RULES.md          Rules reference: the engine implements exactly this
  DECISIONS.md      Decision log
  ROADMAP.md        Milestone gates, solo plan, progress log
  BACKLOG.md        Work packages (P01…X03) with acceptance criteria
  PLAY_ONLINE.md    Hosting a game night from your PC via Cloudflare Tunnel
  planning/         Original roadmap + 7–12 player design notes (.docx)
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

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Rights note

This is a fan implementation of publicly known game mechanics, with original neutral card visuals. The "Wizard" name, rulebook text and official artwork belong to their owners. Review rights before any public release (see the roadmap's risk table).
