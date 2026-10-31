## What & why
<!-- Work package ID (e.g. N01) and a one-line summary -->

## How to test
<!-- Steps or commands -->

## Checklist (definition of done)
- [ ] Rule changes: RULES.md + DECISIONS.md updated, deterministic test + edge-case test added
- [ ] Server rejects illegal / duplicate / out-of-turn actions without corrupting state
- [ ] No hidden info sent to clients (only `getPlayerView`)
- [ ] Tried in two browsers; works at phone width (320 px); keyboard focus OK
- [ ] `npm run check` passes
- [ ] Known limitations noted below

## Known limitations
