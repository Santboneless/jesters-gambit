# Decision log

Add a row whenever a decision would surprise someone joining the project later. Newest at the bottom. Game-balance decisions for the 7–12 player mode also go in the design notes (`docs/planning/Wizard_Player_Expansion_Design_Notes.docx`, §10).

| # | Date | Decision | Why / follow-up | By |
|---|---|---|---|---|
| D-001 | 2026-10-29 | TypeScript monorepo with **npm workspaces**: `apps/web`, `apps/server`, `packages/game-engine`, `packages/shared-types` | Follows the roadmap (§2). npm workspaces need no extra tool, so it's one less thing for friends to install. | owner |
| D-002 | 2026-10-29 | The game engine has **zero runtime dependencies**. It is tested with Node's built-in `node:test` and shipped as TypeScript source (no build step). | Pure and deterministic, so it runs the same in the browser, on the server and in tests. Requires Node ≥ 22.18. | owner |
| D-003 | 2026-10-29 | The engine uses only **erasable TS syntax** (no `enum`/`namespace`) and imports with `.ts` extensions | Lets Node run the source directly; `erasableSyntaxOnly` enforces it | owner |
| D-004 | 2026-10-29 | Each round is shuffled from a **seeded RNG** derived from a per-game seed. The seed is server-secret. | Reproducible bugs and replays. The server must create the seed with `crypto.randomInt` and must never send it to clients. | owner |
| D-005 | 2026-10-29 | The server sends clients only `getPlayerView(state, playerId)`, never the raw `GameState` | Hidden-information rule (roadmap §8). A test checks that no opponent card leaks. | owner |
| D-006 | 2026-10-29 | Neutral suits ♥♦♣♠ with ranks 1..N; card ids look like `H13`, `W2`, `J4` | Avoids the original artwork, and suits show a symbol as well as a colour | owner |
| D-007 | 2026-10-29 | Expanded mode: 10 rounds, **no trump in round 10** even when cards remain undealt | Design notes §6 house rule, chosen for consistency | owner |
| D-008 | 2026-10-29 | The "bids may not sum to hand size" rule exists as an **option, off by default** | Not part of the baseline rules. See RULES.md Q1. | to confirm |
