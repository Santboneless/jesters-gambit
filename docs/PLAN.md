# The plan: what is open, and how you can help

*Last updated: 24 December 2026.* What is already done is in the [progress log](ROADMAP.md#progress-log).

You don't have to write code to help. The biggest gap right now is **people playing**: computers have tested nearly everything, humans have not.

## How to take something

1. Pick a line below. **Size:** S = an evening, M = a weekend, L = several weekends (rough guesses).
2. Say that you have it, so nobody does it twice: open an [issue](https://github.com/Santboneless/wizard-online/issues) with the code in its title, for example `TEST-4: new player`, and assign yourself.
3. Testing: fill in the **Playtest** form when you open the issue. Coding: [CONTRIBUTING.md](../CONTRIBUTING.md) gets you started in about 10 minutes.
4. Done? Close the issue, or open a pull request that also takes the line out of this page.

**Only one hour?** Take TEST-1, TEST-2 or TEST-3. **First time in the code?** Take NEW-11: the numbers are counted in one small file, and the page shows how it should look.

## Where the game stands

| Version | State |
|---|---|
| **Browser** (`apps/web`, `apps/server`) | Complete: online rooms, solo, story mode, daily deal, tutorial, statistics, two themes, 3 to 12 players |
| **C# for the desktop** (`native/`) | Free play, story mode and tutorial, with sound and effects. Missing: steampunk theme, boss entrances, daily deal, statistics, online ([NATIVE.md](NATIVE.md)) |
| **C# for the desktop** (`native/`) | Free play and story mode with sound and effects. Missing: tutorial, steampunk theme, online ([NATIVE.md](NATIVE.md)) |
| **C# for the desktop** (`native/`) | Free play and story mode with sound and effects, both themes. Missing: tutorial, boss entrances, online ([NATIVE.md](NATIVE.md)) |
| **Electron for the desktop** (`desktop/`) | Complete. Stays until the C# version can do everything ([DESKTOP.md](DESKTOP.md)) |

Taken: **Martin** is working on bots that learn (NEW-6), and one of the friends on quick reactions for online games (NEW-12).

## Test: play it and tell us

No code needed. Write down what confused, bored or annoyed you, not only what broke.

| Code | What | Look for | You need | Size |
|---|---|---|---|---|
| **TEST-1** | **The C# version on your own PC** | Does it start, does it stutter, full screen, odd window sizes, a second monitor? So far it ran on very few real computers | Windows or Linux. Actions > *C# version* > newest run > Artifacts | S |
| **TEST-2** | **The sound** | C#: music too loud or too quiet against the cards? A sound that hurts, crackles or comes late? Browser: the heartbeat when your card is about to win one trick too many, and the new sounds of Wizard Extreme. All of it has been measured, hardly any of it listened to | Speakers and headphones | S |
| **TEST-3** | **A phone** | Anything cut off, too small or hard to hit, upright and sideways. Most wanted: **iPhone (Safari)**; the automatic tests know its engine, but no real phone | A phone | S |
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
| **FIX-6** | Split the biggest files | `styles.css` (2,100 lines), `game.spec.ts` (1,850) and `table.tsx` (1,050) cause conflicts as soon as several people work at once. Announce it first | M |
| **FIX-8** | Balance after the tests | Boss life in `boss.ts` (TEST-5), decks for big tables (TEST-8), modes nobody misses (TEST-7) | S each |
| **FIX-9** | Tidy up old branches | About 30 on GitHub are merged already and can go | S |

## Add: what is still missing

In the order that makes sense. The first two finish step 3 of the C# version; they can be done side by side.

| Code | What | Start here | Size |
|---|---|---|---|
| **NEW-10** | C#: the daily deal | The browser has it (`daily.ts`, D-109). The same date has to give the same cards and the same bots in both, or the results can't be compared: `npm run test:native` should check that. [Issue #28](https://github.com/Santboneless/wizard-online/issues/28) | M |
| **NEW-11** | C#: your own statistics | The browser has them (`stats.ts` in the engine, `statspage.tsx`, D-110). [Issue #29](https://github.com/Santboneless/wizard-online/issues/29) | S |
| **NEW-4** | Playing with a controller | Browser and C#. Arrows and one button already work everywhere (`keys.ts`, `Ui.cs`) | M |
| **NEW-5** | C#: online | The same server and messages as the browser (`packages/shared-types`), so both can sit at one table | L |
| **NEW-6** | Bots that learn | *Martin.* They have to decide the same in TypeScript and in C#: `npm run test:native` compares every move | L |
| **NEW-7** | Steampunk version of the music | Same tune and bars, other instruments: `tools/music/compose.py` | M |
| **NEW-8** | A third theme | After ASK-4. 15 characters with a scene, move, effect and sound each, a table and a room. Example: `themes/clockwork/`, `tools/pixel-art/` | L |

New ideas for the game itself (24 December):

| Code | What | Why | Size |
|---|---|---|---|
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
- A fixed address on the internet, if there isn't one yet ([DEPLOY_FREE.md](DEPLOY_FREE.md)).

## So that we don't get in each other's way

- One thing per branch and pull request, and small ones. The checks have to be green.
- **Rules and bots exist twice.** A change in `packages/game-engine` has to be made in `native/Engine` too; the check *native* tells you if you forget.
- **Art, effects and sounds exist once**, in the browser version. After a change run `node native/tools/bake.mjs` or `sounds.mjs`, so that C# gets them.
- A new rule or a changed one: first [RULES.md](RULES.md) and [DECISIONS.md](DECISIONS.md), then the code.
