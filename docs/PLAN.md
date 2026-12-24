# The plan: what is open, and how you can help

*Last updated: 24 December 2026.* What is already done is in the [progress log](ROADMAP.md#progress-log).

You don't have to write code to help. The biggest gap right now is **people playing**: computers have tested nearly everything, humans have not.

## How to take something

1. Pick a line below. **Size:** S = an evening, M = a weekend, L = several weekends (rough guesses).
2. Say that you have it, so nobody does it twice: open an [issue](https://github.com/Santboneless/wizard-online/issues) with the code in its title, for example `TEST-4: new player`, and assign yourself.
3. Testing: fill in the **Playtest** form when you open the issue. Coding: [CONTRIBUTING.md](../CONTRIBUTING.md) gets you started in about 10 minutes.
4. Done? Close the issue, or open a pull request that also takes the line out of this page.

**Only one hour?** Take TEST-1, TEST-2 or TEST-3. **First time in the code?** Take FIX-1, FIX-2 or NEW-9.

## Where the game stands

| Version | State |
|---|---|
| **Browser** (`apps/web`, `apps/server`) | Complete: online rooms, solo, story mode, tutorial, two themes, 3 to 12 players |
| **C# for the desktop** (`native/`) | Free play and story mode with sound and effects. Missing: tutorial, steampunk theme, boss entrances, online ([NATIVE.md](NATIVE.md)) |
| **Electron for the desktop** (`desktop/`) | Complete. Stays until the C# version can do everything ([DESKTOP.md](DESKTOP.md)) |

Taken: **Martin** is working on bots that learn (NEW-6), and one of the friends on quick reactions for online games (NEW-12).

## Test: play it and tell us

No code needed. Write down what confused, bored or annoyed you, not only what broke.

| Code | What | Look for | You need | Size |
|---|---|---|---|---|
| **TEST-1** | **The C# version on your own PC** | Does it start, does it stutter, full screen, odd window sizes, a second monitor? So far it ran on very few real computers | Windows or Linux. Actions > *C# version* > newest run > Artifacts | S |
| **TEST-2** | **The sound of the C# version** | Music too loud or too quiet against the cards? A sound that hurts, crackles or comes late? It has only been measured, hardly listened to | Speakers and headphones | S |
| **TEST-3** | **A phone** | Anything cut off, too small or hard to hit, upright and sideways. Most wanted: **iPhone (Safari)**; the automatic tests only know Chrome | A phone | S |
| **TEST-4** | **Somebody who never played** | Give them the title page and say nothing. Where do they get stuck? Can they play after the tutorial? | A patient friend, 30 min | S |
| **TEST-5** | **Boss battles** | Which boss, which difficulty, won or lost, and did it feel fair? The aims are in [BALANCE.md](BALANCE.md) §4; so far only bots have fought all of them often | Story mode, 10 min a battle | M |
| **TEST-6** | **A game night with 3 to 6** | A whole online game: waiting times, understanding whose turn it is, somebody reloading in the middle or losing the connection | 3 to 6 people, 45 min | S |
| **TEST-7** | **The additional modes** | One mode an evening: the wheel, half-blind, teams, side bets, the sword, chaos. Fun, or only complicated? Which would you miss? | 4 people | M |
| **TEST-8** | **A big table with 7 to 12** | Too long? Too many bids of 0? Bots say Wizards win half of the tricks with 12 players: try the deck with fewer specials too | 7 or more people | M |
| **TEST-9** | **Wizard Extreme** | Is the black magician worth 7 points a real choice? (ASK-2) | 3 to 5 people | S |
| **TEST-10** | **A table on the same Wi-Fi** | *Open a table* in the Electron version, the others join with the link. Does Windows let them in? | 2 computers, Actions > *Desktop* | S |

## Fix: what is there but not good enough

| Code | What | Why, and where | Size |
|---|---|---|---|
| **FIX-1** | Update the `ws` package | `npm audit` reports a serious hole: a stranger could fill the server's memory. `npm audit fix`, then run the tests. **Before the game stands on a public address** | S |
| **FIX-2** | Two invisible characters in `rooms.ts` | Line 329 has raw control characters inside a regular expression, so search tools skip the file. Write them as `\x00-\x1f` | S |
| **FIX-3** | Run the browser tests in Firefox and Safari too | They only run in Chrome (`e2e/playwright.config.ts`). Expect to find real differences | M |
| **FIX-4** | Wizard Extreme feels unfinished | No sounds for dealing, landing cards and results; a finished trick vanishes instead of going to its winner; small hand on phones (`extreme.tsx`, compare `table.tsx`) | M |
| **FIX-5** | Less motion in the C# version | The browser version calms down if your system asks for it; the C# version always shakes and throws particles. Needs a switch | S |
| **FIX-6** | Split the biggest files | `styles.css` (2,050 lines), `game.spec.ts` (1,500) and `table.tsx` (1,150) will cause conflicts as soon as several people work at once. Announce it first | M |
| **FIX-7** | Load the page faster | The main script is 865 KB (300 KB packed). Story mode, tutorial and Wizard Extreme could load when they are opened | M |
| **FIX-8** | Balance after the tests | Boss life in `boss.ts` (TEST-5), decks for big tables (TEST-8), modes nobody misses (TEST-7) | S each |
| **FIX-9** | Tidy up old branches | About 30 on GitHub are merged already and can go | S |

## Add: what is still missing

In the order that makes sense. The first three finish step 3 of the C# version; they can be done side by side.

| Code | What | Start here | Size |
|---|---|---|---|
| **NEW-1** | C#: tutorial and How to play | Texts and cards exist: `tutorial.ts`, `rules.tsx`. Share them as data, as with the bosses (`native/tools/share.mjs`) | L |
| **NEW-2** | C#: the steampunk theme | Art, effects and sounds exist: teach `bake.mjs` and `sounds.mjs` a second look | M |
| **NEW-3** | C#: the bosses' entrances, and the Wizard's | `bossentrance.tsx`, `summon.tsx` | M |
| **NEW-4** | Playing with a controller | Browser and C#. Arrows and one button already work everywhere (`keys.ts`, `Ui.cs`) | M |
| **NEW-5** | C#: online | The same server and messages as the browser (`packages/shared-types`), so both can sit at one table | L |
| **NEW-6** | Bots that learn | *Martin.* They have to decide the same in TypeScript and in C#: `npm run test:native` compares every move | L |
| **NEW-7** | Steampunk version of the music | Same tune and bars, other instruments: `tools/music/compose.py` | M |
| **NEW-8** | A third theme | After ASK-4. 15 characters with a scene, move, effect and sound each, a table and a room. Example: `themes/clockwork/`, `tools/pixel-art/` | L |

New ideas for the game itself (24 December). Each has an issue with where to start and when it is done:

| Code | What | Why | Size |
|---|---|---|---|
| **NEW-9** | A short game with one click, about 15 minutes ([#27](https://github.com/Santboneless/wizard-online/issues/27)) | A full game takes four players over half an hour. Fewer rounds are possible, but hidden in the options | S |
| **NEW-10** | A daily deal: the same cards against the same bots for everybody ([#28](https://github.com/Santboneless/wizard-online/issues/28)) | Something to compare in the chat without being online together | M |
| **NEW-11** | Your own statistics ([#29](https://github.com/Santboneless/wizard-online/issues/29)) | After the ten bosses nothing remembers how you are doing | M |
| **NEW-12** | Quick reactions online: a few faces to tap | *Taken by one of the friends.* No words between players in the game so far | M |

Later, for a version on Steam: achievements, inviting friends through Steam, the rights to names and font. The list is in [DESKTOP.md](DESKTOP.md#what-steam-needs-on-top).

## Decide: questions for the group

Answer in an issue or in our chat. The answer goes into [DECISIONS.md](DECISIONS.md).

| Code | Question |
|---|---|
| **ASK-1** | Scoreboard: best player first (as now), or always in the order of the seats? |
| **ASK-2** | Wizard Extreme: should the black magician start at 7 points (as now, because at 4 the bots took it nearly every time) or at 5? *Martin* |
| **ASK-3** | Does Wizard Extreme belong in the C# version at all? |
| **ASK-4** | The next theme: **Neon City** (night, rain, holograms), **Midnight Ball** (haunted, funny), **Sunken Kingdom** (under water) or **Royal Kitchen** (food at war)? |

## Only the owner (Santboneless)

- Invite everybody who wants to help: the repository is private (*Settings > Collaborators*).
- A fixed address on the internet, if there isn't one yet ([DEPLOY_FREE.md](DEPLOY_FREE.md)); FIX-1 first.

## So that we don't get in each other's way

- One thing per branch and pull request, and small ones. The checks have to be green.
- **Rules and bots exist twice.** A change in `packages/game-engine` has to be made in `native/Engine` too; the check *native* tells you if you forget.
- **Art, effects and sounds exist once**, in the browser version. After a change run `node native/tools/bake.mjs` or `sounds.mjs`, so that C# gets them.
- A new rule or a changed one: first [RULES.md](RULES.md) and [DECISIONS.md](DECISIONS.md), then the code.
