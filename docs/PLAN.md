# The plan: what is open, and how you can help

*Last updated: 26 December 2026.* What is already done is in the [progress log](ROADMAP.md#progress-log).

You don't have to write code to help. The biggest gap right now is **people playing**: computers have tested nearly everything, humans have not.

## How to take something

1. Pick a line below. **Size:** S = an evening, M = a weekend, L = several weekends (rough guesses).
2. Say that you have it, so nobody does it twice: open an [issue](https://github.com/Santboneless/jesters-gambit/issues) with the code in its title, for example `TEST-4: new player`, and assign yourself.
3. Testing: fill in the **Playtest** form when you open the issue. Coding: [CONTRIBUTING.md](../CONTRIBUTING.md) gets you started in about 10 minutes.
4. Done? Close the issue, or open a pull request that also takes the line out of this page.

**What comes first (26 December):** polish. The features are there; now their rough edges: what looks weak, feels stiff, confuses. Everything has to work **on a computer** first; phones play **on their side** (D-141).

**Several agents at once?** [SWARM.md](SWARM.md) is made for that: what to stress, look at and build right now, one job for each agent, with the text to copy.

**Only one hour?** Take TEST-1, TEST-2 or TEST-3. **You have a coding agent (Claude Code, Codex, …)?** Give it something from [For your agent](#for-your-agent): there is a text to copy.

## Where the game stands

| Version | State |
|---|---|
| **Browser** (`apps/web`, `apps/server`) | Complete: online rooms, solo, story mode, daily deal, tutorial, statistics, two themes, 3 to 12 players |
| **C# for the desktop** (`native/`) | Everything: free play, story mode with entrances, daily deal, tutorial, statistics, both themes, and online with friends in the browser. Missing: Sealed Fate (ASK-3) ([NATIVE.md](NATIVE.md)) |
| **Electron for the desktop** (`desktop/`) | Complete. Stays until the C# version can do everything ([DESKTOP.md](DESKTOP.md)) |

**Taken, or waiting to be merged** (26 December): **the C# version gets the Road, the weekly challenge, Sealed Fate, achievements and settings** on `native-road` (NEW-15, NEW-18, NEW-20, NEW-21); **clearer menus, settings, a new How to play** on `clear-menus` (D-170 to D-172, waiting to be merged after `fix-table-layout`); **the table and its tips** on `fix-table-layout`. **Torvikat** works on `night/speed`, `night/rivals` and `night/calm-end`. **The card with the Z is called Sorcerer now** (D-154): if your branch is older, join `main` and run `npm test`, which finds every place where players would still read the old name.

## Test: play it and tell us

No code needed. Write down what confused, bored or annoyed you, not only what broke.

| Code | What | Look for | You need | Size |
|---|---|---|---|---|
| **TEST-1** | **The C# version on your own PC** | Does it start, does it stutter, full screen, odd window sizes, a second monitor? So far it ran on very few real computers | Windows or Linux. Actions > *CI* > newest run on `main` > Artifacts > `Jesters-Gambit-Windows` | S |
| **TEST-15** | **Chat, emotes and ranked play** | An evening online: do you notice a message, is a bubble ever in the way, are the voices that read messages aloud nice or a nuisance? A ranked match from the search to the new rating, with friends and against bots | 2 to 4 people, some with sound | S |
| **TEST-16** | **The Road, and the other new reasons to play** | (The owner after four roads: great, and not one of them walked to its end yet. Since then there are four roads, D-162: bots that choose well get to the end in 73, 48, 26 and 13 of 100.) Two or three roads, each on another difficulty: which keepsakes do you always take, which never, is there a pair that wins by itself, and is a stack of one thing better than a mixed bag? Which of the five new bosses is unfair, which one boring? Did you want another go? Is a fight too long, does the difficulty rise as it should ([BALANCE.md](BALANCE.md) §9)? Then this week's challenge. Do the achievements please you or get in the way at the end of a game? | One person, an evening | S |
| **TEST-17** | **Does it feel good?** | Play a few rounds with the mouse: is the deal too quick or too slow, does a card answer when you point at it, does anything stutter or stand still? And the cards themselves: which one do you like least? | One person, 20 min, best an old laptop | S |
| **TEST-2** | **The sound** | C#: music too loud or too quiet against the cards? A sound that hurts, crackles or comes late? Browser: the heartbeat when your card is about to win one trick too many, the new sounds of Sealed Fate, and the steampunk music (theme *The Clockwork Court*, menu and table). All of it has been measured, hardly any of it listened to | Speakers and headphones | S |
| **TEST-3** | **A phone, on its side** | Does it ask to be turned when you hold it upright at a table, and does everything fit once you have? Every mode, 3 to 12 players, with Safari's bars and without. On Android: does *Turn it for me* work? Most wanted: **iPhone (Safari)**; the automatic tests know its engine, but no real phone | A phone | S |
| **TEST-14** | **Your own computer's window** | Just play in the browser as you always have it open: bars, bookmarks, zoom, two windows side by side. Is a text too small, a card too small, anything covered? Say how big the window is (type `innerWidth + 'x' + innerHeight` into the console, or send a picture) | A laptop or a very big screen | S |
| **TEST-4** | **Somebody who never played** | Give them the title page and say nothing. Where do they get stuck? Can they play after the tutorial? Do they find the examples (*Watch*), are those too fast or too slow, and which mode do they want to try afterwards (D-158)? | A patient friend, 30 min | S |
| **TEST-5** | **Boss battles** | Which boss, which difficulty, won or lost, and did it feel fair? The aims are in [BALANCE.md](BALANCE.md) §4; so far only bots have fought all of them often | Story mode, 10 min a battle | M |
| **TEST-6** | **A game night with 3 to 6** | A whole online game: waiting times, understanding whose turn it is, somebody reloading in the middle or losing the connection | 3 to 6 people, 45 min | S |
| **TEST-7** | **The additional modes** | One mode an evening: the wheel, half-blind, teams, side bets, the sword, chaos. Fun, or only complicated? Which would you miss? | 4 people | M |
| **TEST-8** | **A big table with 7 to 12** | Too long? Too many bids of 0? Bots say Sorcerers win half of the tricks with 12 players: try the deck with fewer specials too | 7 or more people | M |
| **TEST-9** | **Sealed Fate** | Is the doomsayer worth 7 points a real choice? (ASK-2) | 3 to 5 people | S |
| **TEST-10** | **A table on the same Wi-Fi** | *Open a table* in the Electron version, the others join with the link. Does Windows let them in? | 2 computers, Actions > *Desktop* | S |
| **TEST-11** | **A real controller** | Only pretended ones have been tried so far. Can you play a whole round without mouse and keyboard, in the browser and in C#? Do the pictures of the buttons fit yours? | Any controller, or a Steam Deck | S |

## Fix: what is there but not good enough

| Code | What | Why, and where | Size |
|---|---|---|---|
| **FIX-8** | Balance after the tests | Boss life in `boss.ts` (TEST-5), decks for big tables (TEST-8), modes nobody misses (TEST-7) | S each |

## For your agent

A coding agent can do these from the beginning to the end; you read the result and say whether it feels right. [AGENTS.md](../AGENTS.md) tells it how we work (Claude Code reads it by itself). Copy this, with a code from the table:

> Work on **FIX-14** from docs/PLAN.md of this repository. Read AGENTS.md first. Check on GitHub that nobody has it, and ask me before you write there. When you are done, open a pull request, tell me what you could not test, and what I should look at myself.

**One agent, one line, one branch.** Lines in the same block touch the same files: take the next one only when the last one is merged.

| Code | What | Start here, and when it is done | Size |
|---|---|---|---|
| | **Looking for trouble** (report only, one issue for each bug) | | |
| **TEST-12** | Every page like a curious person | *Done once in the night to the 25th (D-127, D-128, D-132, D-141); again after every big change.* All pages and modes at what browsers really leave: 1366 × 625, 1280 × 585, 1536 × 730, 1920 × 950, 2560 × 1300, and 844 × 390 and 667 × 331 with touch; both themes, keyboard alone, less motion. Pictures, and look at them | M |
| **TEST-13** | Online under bad conditions | 4 to 12 people against a real server for an hour: lost lines, reloads, slow answers, restarts, two tabs. Does anybody get stuck, does memory grow? *Much of it is done (D-129); what is left is real people and real lines* | M |
| | **Tidy up** | | |
| **FIX-14** | The upright phone layout | Nobody plays on an upright phone any more; the layout is left only for narrow windows on a computer (`phoneLayout`, `phoneCards`, `COMPACT_QUERY`, about 250 lines of CSS). One simple layout is enough there. Done when the tests at 390 × 844 and 320 × 568 are still green with half of the code | M |
| **FIX-16** | The first look at the table | Opening a game holds a slow computer once for about 230 ms, just before the first deal. About 90 of them are the picture of the room (`paintScene` in `room.ts`), about 70 the first drawing of the table by React. Paint the room in pieces, or while the player is still choosing. Done when no single piece of work at the start takes longer than 80 ms | M |
| | **Bigger** | | |
| **FIX-6** | Split the biggest files | Only when no pull request is open; nothing may look or play differently | M |
| **NEW-14** | Chat, emotes and ranked play in C# | The messages are read in `native/Engine/Wire.cs`; today they are left alone there. The browser's `chatstate.tsx` shows what has to be kept in mind (D-153) | L |
| **NEW-15** | The new reasons to play in C# | Weekly challenge, achievements, card backs, streak and shared text, the deciding trick. Rules and saves are pure functions with tests (`weekly.ts`, `achievements.ts`, `streak.ts`); the save file is shared already. After ASK-8 | L |
| **NEW-16** | A free game and a story battle survive a reload | The daily deal, the weekly challenge and the Road are saved after every move and go on (`daily.ts`, `road.ts`: the moves are kept and played again). Free play and the story are gone when the page is loaded again | M |
| **NEW-17** | Drag a card onto the table | Today a card is played with a click, a tap or a key; dragging does nothing. The card follows the finger, legal ones only, and flies back if it is let go over your hand | M |
| **NEW-18** | The Road in C# | `packages/game-engine/src/road.ts` and `roadbosses.ts` with their tests, then the pages (`roadstart.tsx`, `roadpage.tsx`, `keepsakes.tsx`; the pictures: `art/keepsakes.ts`, D-160). The bots there already know a card that isn't in the deck (`Imagined.cs`). For Double or Nothing the coin is there (`Coin.cs`), only its slow toss isn't. The Crown is left out of `bake.mjs` and `sounds.mjs` until then: take the two filters away, and give it a place in the other theme. Wait until TEST-16 says which keepsakes stay | L |
| **NEW-19** | The Road, next stretch | After TEST-16, one at a time: two ways to choose from after every fight, ordinary opponents between the bosses, a road of the day that is the same for everybody, more keepsakes (`WRITTEN` in `road.ts`; measure with `tools/balance/road.ts each`) and more bosses (`roadbosses.ts`) | M each |
| **NEW-20** | The examples, the new lessons, the new Solo page, How to play and Settings with your own keys (D-170 to D-172) in C# | Scenes and words are plain data (`SHOWCASES` in `packages/game-engine/src/showcases.ts`, `TRICK_LESSONS` and `BATTLE_LESSON` in `tutorial.ts`); `share.mjs` can write them as it does the other lessons. The hand is `tools/pixel-art/modes.mjs`. After TEST-4 and NEW-18 | L |
| **NEW-21** | The small movements in C# | The deal, the card that flies from its place, the hand that closes up, the lean under the mouse (`feel.ts` in the browser, D-159). `dealPlan` there says who gets a card when | M |

What agents can't do: hear whether a sound is nice, feel whether a boss is fair, notice that a joke is stale. For that there are the tests above, and you.

## Add: what is still missing

All four steps of the C# version are done. Before it replaces the Electron program: TEST-1 and ASK-3.

| Code | What | Start here | Size |
|---|---|---|---|
| **NEW-6** | Bots that learn | *Dropped* on 24 December: tried on the branch `Martin`, and its owner decided against them. Please don't start again without asking | L |
| **NEW-8** | A third theme | After ASK-4. 15 characters with a scene, move, effect and sound each, a table and a room. Example: `themes/clockwork/`, `tools/pixel-art/` | L |

Later, for a version on Steam: achievements, inviting friends through Steam, the rights to names and font. The list is in [DESKTOP.md](DESKTOP.md#what-steam-needs-on-top).

## Decide: questions for the group

Answer in an issue or in our chat. The answer goes into [DECISIONS.md](DECISIONS.md).

| Code | Question |
|---|---|
| **ASK-1** | Scoreboard: best player first (as now), or always in the order of the seats? |
| **ASK-2** | Sealed Fate: should the doomsayer start at 7 points (as now, because at 4 the bots took it nearly every time) or at 5? *Martin* |
| **ASK-3** | Does Sealed Fate belong in the C# version at all? |
| **ASK-4** | The next theme: **Neon City** (night, rain, holograms), **Midnight Ball** (haunted, funny), **Sunken Kingdom** (under water) or **Royal Kitchen** (food at war)? |
| **ASK-7** | Ranked play keeps its ratings in a file beside the rooms. The free server has no disk, so they are gone whenever it falls asleep. Is that fine for now, or shall they live somewhere else (Fly.io for a few cents a month, or a small free database)? |
| **ASK-6** | Should your own chat messages be read aloud to you as well? And should the emotes be played by the Clockwork Court's own characters in its theme? |
| **ASK-8** | Which of the new things to play for stay (TEST-16), and should the C# version get them too? |
| **ASK-9** | Somebody who follows an invitation presses *Join* and then *I'm ready*. One button for both? (It would change D-026) |

## Only the owner (Santboneless)

- *Done on 25 December:* the repository is public (D-148). The old one stays private, as an archive of its issues and pull requests.
- **Render waits for green tests** (D-155): on Render, *Settings > Auto-Deploy > After CI Checks Pass*. Then a merge that breaks something never reaches the players.
- Decide about a licence. Without one everybody may look, but nobody may use anything. That is the safe choice as long as a sale on Steam is possible.
- Invite everybody who wants to push branches (*Settings > Collaborators*).
- A fixed address on the internet, if there isn't one yet ([DEPLOY_FREE.md](DEPLOY_FREE.md)).

## So that we don't get in each other's way

- One thing per branch and pull request, and small ones. The checks have to be green.
- **Rules and bots exist twice.** A change in `packages/game-engine` has to be made in `native/Engine` too; the check *native* tells you if you forget.
- **Art, effects and sounds exist once**, in the browser version. After a change run `node native/tools/bake.mjs` or `sounds.mjs`, so that C# gets them.
- A new rule or a changed one: first [RULES.md](RULES.md) and [DECISIONS.md](DECISIONS.md), then the code.
