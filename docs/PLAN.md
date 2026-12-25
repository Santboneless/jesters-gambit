# The plan: what is open, and how you can help

*Last updated: 25 December 2026.* What is already done is in the [progress log](ROADMAP.md#progress-log).

You don't have to write code to help. The biggest gap right now is **people playing**: computers have tested nearly everything, humans have not.

## How to take something

1. Pick a line below. **Size:** S = an evening, M = a weekend, L = several weekends (rough guesses).
2. Say that you have it, so nobody does it twice: open an [issue](https://github.com/Santboneless/jesters-gambit/issues) with the code in its title, for example `TEST-4: new player`, and assign yourself.
3. Testing: fill in the **Playtest** form when you open the issue. Coding: [CONTRIBUTING.md](../CONTRIBUTING.md) gets you started in about 10 minutes.
4. Done? Close the issue, or open a pull request that also takes the line out of this page.

**What comes first (25 December):** every feature has to work **on a computer**, in the browser and in C#, before anything new is added. Phones play **on their side** (D-141).

**Only one hour?** Take TEST-1, TEST-2 or TEST-3. **You have a coding agent (Claude Code, Codex, …)?** Give it something from [For your agent](#for-your-agent): there is a text to copy.

## Where the game stands

| Version | State |
|---|---|
| **Browser** (`apps/web`, `apps/server`) | Complete: online rooms, solo, story mode, daily deal, tutorial, statistics, two themes, 3 to 12 players |
| **C# for the desktop** (`native/`) | Everything: free play, story mode with entrances, daily deal, tutorial, statistics, both themes, and online with friends in the browser. Missing: Sealed Fate (ASK-3) ([NATIVE.md](NATIVE.md)) |
| **Electron for the desktop** (`desktop/`) | Complete. Stays until the C# version can do everything ([DESKTOP.md](DESKTOP.md)) |

**Taken, or waiting to be merged** (25 December): the branch `together-2` joins all open pull requests of the 24th, Torvikat's repairs of the night (`night/repairs`, `night/f-small`) and the new layout for low windows and phones (D-141). **Martin** has chat, emotes and ranked play on his branch `Martin` and works on bots that learn (NEW-6). **Torvikat** has more from the same night, not yet pull requests: new things to play for (`night/features`: the daily deal's streak and a text to share, 27 achievements, card backs and tablecloths to earn, a run against all bosses), the trick that decided a game (`night/k-replay`), and cheaper tests on GitHub (`night/i-checks`). They fit onto `together-2`: apart from the notes, a line or two collide in `keys.ts`, `main.tsx` and `table.tsx`.

## Test: play it and tell us

No code needed. Write down what confused, bored or annoyed you, not only what broke.

| Code | What | Look for | You need | Size |
|---|---|---|---|---|
| **TEST-1** | **The C# version on your own PC** | Does it start, does it stutter, full screen, odd window sizes, a second monitor? So far it ran on very few real computers | Windows or Linux. Actions > *C# version* > newest run > Artifacts (none there? *Run workflow*) | S |
| **TEST-2** | **The sound** | C#: music too loud or too quiet against the cards? A sound that hurts, crackles or comes late? Browser: the heartbeat when your card is about to win one trick too many, the new sounds of Sealed Fate, and the steampunk music (theme *The Clockwork Court*, menu and table). All of it has been measured, hardly any of it listened to | Speakers and headphones | S |
| **TEST-3** | **A phone, on its side** | Does it ask to be turned when you hold it upright at a table, and does everything fit once you have? Every mode, 3 to 12 players, with Safari's bars and without. On Android: does *Turn it for me* work? Most wanted: **iPhone (Safari)**; the automatic tests know its engine, but no real phone | A phone | S |
| **TEST-14** | **Your own computer's window** | Just play in the browser as you always have it open: bars, bookmarks, zoom, two windows side by side. Is a text too small, a card too small, anything covered? Say how big the window is (type `innerWidth + 'x' + innerHeight` into the console, or send a picture) | A laptop or a very big screen | S |
| **TEST-4** | **Somebody who never played** | Give them the title page and say nothing. Where do they get stuck? Can they play after the tutorial? | A patient friend, 30 min | S |
| **TEST-5** | **Boss battles** | Which boss, which difficulty, won or lost, and did it feel fair? The aims are in [BALANCE.md](BALANCE.md) §4; so far only bots have fought all of them often | Story mode, 10 min a battle | M |
| **TEST-6** | **A game night with 3 to 6** | A whole online game: waiting times, understanding whose turn it is, somebody reloading in the middle or losing the connection | 3 to 6 people, 45 min | S |
| **TEST-7** | **The additional modes** | One mode an evening: the wheel, half-blind, teams, side bets, the sword, chaos. Fun, or only complicated? Which would you miss? | 4 people | M |
| **TEST-8** | **A big table with 7 to 12** | Too long? Too many bids of 0? Bots say Wizards win half of the tricks with 12 players: try the deck with fewer specials too | 7 or more people | M |
| **TEST-9** | **Sealed Fate** | Is the doomsayer worth 7 points a real choice? (ASK-2) | 3 to 5 people | S |
| **TEST-10** | **A table on the same Wi-Fi** | *Open a table* in the Electron version, the others join with the link. Does Windows let them in? | 2 computers, Actions > *Desktop* | S |
| **TEST-11** | **A real controller** | Only pretended ones have been tried so far. Can you play a whole round without mouse and keyboard, in the browser and in C#? Do the pictures of the buttons fit yours? | Any controller, or a Steam Deck | S |

## Fix: what is there but not good enough

| Code | What | Why, and where | Size |
|---|---|---|---|
| **FIX-8** | Balance after the tests | Boss life in `boss.ts` (TEST-5), decks for big tables (TEST-8), modes nobody misses (TEST-7) | S each |
| **FIX-9** | Tidy up old branches | About 30 on GitHub are merged already and can go | S |

## For your agent

A coding agent can do these from the beginning to the end; you read the result and say whether it feels right. [AGENTS.md](../AGENTS.md) tells it how we work (Claude Code reads it by itself). Copy this, with a code from the table:

> Work on **CHAT-2** from docs/PLAN.md of this repository. Read AGENTS.md first. Check on GitHub that nobody has it, and ask me before you write there. When you are done, open a pull request, tell me what you could not test, and what I should look at myself.

**One agent, one line, one branch.** Lines in the same block touch the same files: take the next one only when the last one is merged.

| Code | What | Start here, and when it is done | Size |
|---|---|---|---|
| | **Chat, emotes and ranked play** (branch `Martin`; ask Martin first, he may want his agent to do them) | | |
| **JOIN-1** | Join the branch `Martin` with `main` | First of all. About 20 files collide, D-101 to D-104 exist twice (Martin's get new numbers), and `main` knows hand sizes that aren't the round's number (D-122). Done when all tests of both are green | M |
| **CHAT-1** | While you write, the keys belong to you | Arrow keys in the text box play cards. [The report](planning/chat-and-emotes-test.md) has steps, causes and ideas for all six; done when a test presses these keys | S |
| **CHAT-2** | The chat on a phone held sideways | 12 to 45 px are left for the messages. That is now the only way a phone plays (D-141), so this comes right after CHAT-1. Tests with `hasTouch` at 844 × 390 and 667 × 331 | S |
| **CHAT-3** | Whose bubble is it, and what does it cover? | With 6 or more players on a phone it can point at the wrong one | S |
| **CHAT-4** | No message gets lost, and you notice new ones | Dead line, lobby, an open chat in the next game | S |
| **CHAT-5** | Muted stays muted | After leaving and coming back, and with two tabs | S |
| **CHAT-6** | The chat on the server | Speed limit, invisible messages, names that look the same | S |
| | **Looking for trouble** (report only, one issue for each bug) | | |
| **TEST-12** | Every page like a curious person | *Done once in the night to the 25th (D-127, D-128, D-132, D-141); again after every big change.* All pages and modes at what browsers really leave: 1366 × 625, 1280 × 585, 1536 × 730, 1920 × 950, 2560 × 1300, and 844 × 390 and 667 × 331 with touch; both themes, keyboard alone, less motion. Pictures, and look at them | M |
| **TEST-13** | Online under bad conditions | 4 to 12 people against a real server for an hour: lost lines, reloads, slow answers, restarts, two tabs. Does anybody get stuck, does memory grow? *Much of it is done (D-129); what is left is real people and real lines* | M |
| | **Tidy up** | | |
| **FIX-14** | The upright phone layout | Nobody plays on an upright phone any more; the layout is left only for narrow windows on a computer (`phoneLayout`, `phoneCards`, `COMPACT_QUERY`, about 250 lines of CSS). One simple layout is enough there. Done when the tests at 390 × 844 and 320 × 568 are still green with half of the code | M |
| | **Bigger** | | |
| **FIX-6** | Split the biggest files | Only when no pull request is open; nothing may look or play differently | M |
| **NEW-14** | Chat and emotes in C# | After JOIN-1. The messages are read in `Wire.cs` | L |

What agents can't do: hear whether a sound is nice, feel whether a boss is fair, notice that a joke is stale. For that there are the tests above, and you.

## Add: what is still missing

All four steps of the C# version are done. Before it replaces the Electron program: TEST-1 and ASK-3.

| Code | What | Start here | Size |
|---|---|---|---|
| **NEW-6** | Bots that learn | *Martin.* They have to decide the same in TypeScript and in C#: `npm run test:native` compares every move | L |
| **NEW-8** | A third theme | After ASK-4. 15 characters with a scene, move, effect and sound each, a table and a room. Example: `themes/clockwork/`, `tools/pixel-art/` | L |

New ideas for the game itself (24 December). The short game, the daily deal and the statistics are done:

| Code | What | Why | Size |
|---|---|---|---|
| **NEW-12** | Quick reactions online: a few faces to tap | *Done on the branch `Martin`*, with chat and sixteen emotes, tested on 24 December: [what is still wrong](planning/chat-and-emotes-test.md) | M |

Later, for a version on Steam: achievements, inviting friends through Steam, the rights to names and font. The list is in [DESKTOP.md](DESKTOP.md#what-steam-needs-on-top).

## Decide: questions for the group

Answer in an issue or in our chat. The answer goes into [DECISIONS.md](DECISIONS.md).

| Code | Question |
|---|---|
| **ASK-1** | Scoreboard: best player first (as now), or always in the order of the seats? |
| **ASK-2** | Sealed Fate: should the doomsayer start at 7 points (as now, because at 4 the bots took it nearly every time) or at 5? *Martin* |
| **ASK-3** | Does Sealed Fate belong in the C# version at all? |
| **ASK-4** | The next theme: **Neon City** (night, rain, holograms), **Midnight Ball** (haunted, funny), **Sunken Kingdom** (under water) or **Royal Kitchen** (food at war)? |
| **ASK-5** | The card with the Z: **Wizard** (as now, and what the owner prefers) or **Sorcerer** (as on Martin's branch, further away from the published game)? Before JOIN-1, because it is in every text |
| **ASK-6** | Should your own chat messages be read aloud to you as well? And should the emotes be played by the Clockwork Court's own characters in its theme? |

## Only the owner (Santboneless)

- **Going public** (free tests): **not by switching this repository over.** Private e-mail addresses are in its history, and GitHub keeps them in old pull requests even after a clean-up (issue #53). Better: merge what is open, make a cleaned copy of the history, and publish that as a new repository `jesters-gambit`; this one stays private. Issue #53 has the steps and what everybody has to answer first.
- **Create the branch `staging`** (D-135), so that GitHub's minutes last: (1) on the repository's page open the list of branches, type `staging`, *Create branch staging from main*; (2) *Settings > General > Default branch*: `staging`, so that new pull requests go there by themselves; (3) *Issues > Labels > New label*: `full-test`; (4) change open pull requests from `main` to `staging` (*Edit* beside the title). Once the repository is public (or with GitHub Pro): *Settings > Rules > Rulesets*, for `main` and `staging`: a pull request is needed, and the check `result` has to be green.
- Decide about a licence. Without one everybody may look, but nobody may use anything. That is the safe choice as long as a sale on Steam is possible.
- Invite everybody who wants to push branches (*Settings > Collaborators*).
- A fixed address on the internet, if there isn't one yet ([DEPLOY_FREE.md](DEPLOY_FREE.md)).

## So that we don't get in each other's way

- One thing per branch and pull request, and small ones. The checks have to be green.
- **Rules and bots exist twice.** A change in `packages/game-engine` has to be made in `native/Engine` too; the check *native* tells you if you forget.
- **Art, effects and sounds exist once**, in the browser version. After a change run `node native/tools/bake.mjs` or `sounds.mjs`, so that C# gets them.
- A new rule or a changed one: first [RULES.md](RULES.md) and [DECISIONS.md](DECISIONS.md), then the code.
