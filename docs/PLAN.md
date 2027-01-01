# The plan: what is open, and how you can help

*Last updated: 30 December 2026.* What is already done is in the [progress log](ROADMAP.md#progress-log).

You don't have to write code to help. The biggest gap right now is **people playing**: computers have tested nearly everything, humans have not.

## How to take something

1. Pick a line below. **Size:** S = an evening, M = a weekend, L = several weekends (rough guesses).
2. Say that you have it, so nobody does it twice: open an [issue](https://github.com/Santboneless/jesters-gambit/issues) with the code in its title, for example `TEST-4: new player`, and assign yourself.
3. Testing: fill in the **Playtest** form when you open the issue. Coding: [CONTRIBUTING.md](../CONTRIBUTING.md) gets you started in about 10 minutes.
4. Done? Close the issue, or open a pull request that also takes the line out of this page.

**What comes first (26 December):** polish. The features are there; now their rough edges: what looks weak, feels stiff, confuses. Everything has to work **on a computer** first; phones play **on their side** (D-141).

**Several agents at once?** [SWARM.md](SWARM.md) is made for that, and [ITEM-TESTS.md](ITEM-TESTS.md) for the 57 items of the Road: what to stress, look at and build right now, one job for each agent, with the text to copy.

**Only one hour?** Take TEST-1, TEST-2 or TEST-3. **You have a coding agent (Claude Code, Codex, …)?** Give it something from [For your agent](#for-your-agent): there is a text to copy.

## Where the game stands

| Version | State |
|---|---|
| **Browser** (`apps/web`, `apps/server`) | Complete: online rooms, solo, story mode, daily deal, tutorial, statistics, two themes, 3 to 12 players |
| **C# for the desktop** (`native/`) | Nearly everything: free play, story mode, **the Road**, daily deal, weekly challenge, Sealed Fate, tutorial, achievements, statistics, Settings with your own keys, both themes, online with friends in the browser, and ranked play. Missing: chat and emotes online (NEW-14) ([NATIVE.md](NATIVE.md)) |
| **Electron for the desktop** (`desktop/`) | Complete. Stays until the C# version can do everything ([DESKTOP.md](DESKTOP.md)) |

### To everybody who works on the game: new in `main` since the 29th of December

Join `main` into your branch before you go on. Five things came in (details: the last rows of the [progress log](ROADMAP.md#progress-log)):

- **Stacked decks, a new mode** (EX10, D-190, [RULES.md](RULES.md) §9): two or three decks in one, and everybody plays **two cards to a trick**. So a round's number is no longer always the number of cards, and a trick no longer always has one card from everybody. In your code ask `cardsInRound`, `tricksInRound` and `cardsPerTrick` (C#: `CardsIn`, `TricksIn`, `PerTrick`), or `view.tricks`, instead of counting with `round`; and look for a card on the table by the card, not by its player. The copies are called `H13b` and `H13c`; since the 30th only the coloured cards have copies, and there are four Sorcerers and four Jesters at most (D-192). There are eight additional modes now: a page that lists them needs room for eight.
- **A game against bots goes on after a reload** (NEW-16, D-191): free play, story battles and Sealed Fate. They run through `useSavedGame` (`usesave.tsx`, `savegame.ts`). Whatever you give to `createGame` beside `config` also has to go into `FreeFrom` (`savekinds.ts`), or it is gone after a reload. The C# version does the same after it was closed, with a save of its own (`Kept.cs`, `KeptGames.cs`, D-194).
- **Ranked play in C#** (the first half of NEW-14). Chat and emotes are still missing there. Whoever takes them will work in `Wire.cs`, `Online.cs` and `OnlineTable.cs`, which have changed.
- **Story mode is a journey** (D-196 to D-200, [RULES.md](RULES.md) §11): sixteen stops and the Sorcerer, two new bosses, a tale, and help after five lost battles. **A fight shows damage and your own score, no table of points** (`fightsum.ts`, `fightresult.tsx`; C#: `FightPages.cs`): a test that looks for `.summary` in a fight looks in vain. **No achievement may need other people, the daily deal or the weekly challenge**; a new one needs a `group`, a sign and a proof in both languages.
- **Nine faults repaired** in the browser and on the server, among them: *Leave* works without a connection, two settings changed quickly both count, *Find another match* no longer leads back to the old one, and three pages fit on small phones.

And since then, on the 1st of January: **the story is a book, and nobody in it is a card** (D-204 to D-206). A boss's picture comes from `figures.ts`, a place from `places.ts`; both are written by `tools/pixel-art` (`export_bosses.py`, `export_places.py`), and `native/tools/bake.mjs` takes them to C#. **Every page begins with `PageHead`** (D-207): a new page gets its Back there, and nowhere else. **An achievement says in `where` where it can be had** (D-208), not in its text.

After a change to the modes, lessons or achievements run both `node native/tools/share.mjs` and `node native/tools/badges.mjs`, and commit what they write. **Please try:** Stacked decks with real people (TEST-7), above all with 5 or 6 players. By our estimate a full game with 6 takes about 35 minutes then; is that too long?

**Taken, or waiting to be merged** (30 December): **the testers' second wave together with `main`** (`join-swarm`: `swarm/wave-2`, `test-27` and `test-29` to `test-31` are in it; go on from `main` after its merge, not from those branches). **Torvikat** works on `night/speed`, `night/rivals` and `night/calm-end`. **The card with the Z is called Sorcerer now** (D-154): if your branch is older, join `main` and run `npm test`, which finds every place where players would still read the old name.

## Test: play it and tell us

No code needed. Write down what confused, bored or annoyed you, not only what broke.

| Code | What | Look for | You need | Size |
|---|---|---|---|---|
| **TEST-1** | **The C# version on your own PC** | Does it start, does it stutter, full screen, odd window sizes, a second monitor? So far it ran on very few real computers | Windows or Linux. Actions > *CI* > newest run on `main` > Artifacts > `Jesters-Gambit-Windows` | S |
| **TEST-15** | **Chat, emotes and ranked play** | An evening online: do you notice a message, is a bubble ever in the way, are the voices that read messages aloud nice or a nuisance? A ranked match from the search to the new rating, with friends and against bots | 2 to 4 people, some with sound | S |
| **TEST-16** | **The Road, and the other new reasons to play** | (The owner after four roads: great, and not one of them walked to its end yet. Since then there are four roads, D-162: bots that choose well get to the end in 70, 51, 29 and 14 of 100, and with everything found in 73, 49, 37 and 30.) Two or three roads, each on another difficulty: which keepsakes do you always take, which never, is there a pair that wins by itself, and is a stack of one thing better than a mixed bag? Which of the five new bosses is unfair, which one boring? Did you want another go? Walk one to its end: do the three new keepsakes behind it change how you play? And on the endless road (all four walked first): is it still fun after twenty bosses, and which bag got you there? Is a fight too long, does the difficulty rise as it should ([BALANCE.md](BALANCE.md) §9)? Then this week's challenge. Do the achievements please you or get in the way at the end of a game? | One person, an evening | S |
| **TEST-17** | **Does it feel good?** | Play a few rounds with the mouse: is the deal too quick or too slow, does a card answer when you point at it, does anything stutter or stand still? And the cards themselves: which one do you like least? | One person, 20 min, best an old laptop | S |
| **TEST-2** | **The sound** | C#: music too loud or too quiet against the cards? A sound that hurts, crackles or comes late? Browser: the heartbeat when your card is about to win one trick too many, the new sounds of Sealed Fate, **the sounds of the damage on the Road** (D-203: do the steps up and the hammer build tension, or are they too much after ten rounds? And since D-209: do millions feel like millions, and is the shaking ever too much?), the steampunk music (theme *The Clockwork Court*), and **the new music in layers** (D-210: from the menu into the story, a fight and back, is there ever a break? Does the old tune still feel natural in 7/4? Are the horns in a fight strong enough, and is a table calm enough to think?). All of it has been measured, hardly any of it listened to | Speakers and headphones | S |
| **TEST-3** | **A phone, on its side** | Does it ask to be turned when you hold it upright at a table, and does everything fit once you have? Every mode, 3 to 12 players, with Safari's bars and without. On Android: does *Turn it for me* work? Most wanted: **iPhone (Safari)**; the automatic tests know its engine, but no real phone | A phone | S |
| **TEST-14** | **Your own computer's window** | Just play in the browser as you always have it open: bars, bookmarks, zoom, two windows side by side. Is a text too small, a card too small, anything covered? Say how big the window is (type `innerWidth + 'x' + innerHeight` into the console, or send a picture) | A laptop or a very big screen | S |
| **TEST-4** | **Somebody who never played** | Give them the title page and say nothing. Where do they get stuck? Can they play after the tutorial? Do they find the examples (*Watch*), are those too fast or too slow, and which mode do they want to try afterwards (D-158)? | A patient friend, 30 min | S |
| **TEST-5** | **Boss battles** | Which boss, which difficulty, won or lost, and did it feel fair? The aims are in [BALANCE.md](BALANCE.md) §4; so far only bots have fought all of them often. **New and never fought by a human:** Dax (do you and your partner feel like a team?), King Ralf (is a round with seven too long?) and Nerine with stacked decks. And the book the tale is told in: too much to read, or do you want more? Do you look at the pictures or skip? Does anybody look wrong to you (34 figures, 52 pictures)? | Story mode, 10 min a battle | M |
| **TEST-6** | **A game night with 3 to 6** | A whole online game: waiting times, understanding whose turn it is, somebody reloading in the middle or losing the connection | 3 to 6 people, 45 min | S |
| **TEST-7** | **The additional modes** | One mode an evening: the wheel, half-blind, teams, side bets, the sword, chaos, **stacked decks** (new: is a trick of two cards each too long with 6 players?). Fun, or only complicated? Which would you miss? | 4 people | M |
| **TEST-8** | **A big table with 7 to 12** | Too long? Too many bids of 0? Bots say Sorcerers win half of the tricks with 12 players: try the deck with fewer specials too | 7 or more people | M |
| **TEST-9** | **Sealed Fate** | Is the doomsayer worth 7 points a real choice? (ASK-2) | 3 to 5 people | S |
| **TEST-10** | **A table on the same Wi-Fi** | *Open a table* in the Electron version, the others join with the link. Does Windows let them in? | 2 computers, Actions > *Desktop* | S |
| **TEST-11** | **A real controller** | Only pretended ones have been tried so far. Can you play a whole round without mouse and keyboard, in the browser and in C#? Do the pictures of the buttons fit yours? | Any controller, or a Steam Deck | S |

## Fix: what is there but not good enough

| Code | What | Why, and where | Size |
|---|---|---|---|
| **FIX-8** | Balance after the tests | Boss life in `boss.ts` (TEST-5), decks for big tables (TEST-8), modes nobody misses (TEST-7) | S each |
| **FIX-18** | Firefox froze in a test | Seen only by a test at forty times the speed, with sound, in about one of fifteen battles, also on `main` before the new story; never without sound (24 of 24), never in Chromium or WebKit. The page stops answering a moment after a round has ended, and no call to the sound is open. Has anybody seen it while playing? Then it is urgent. If not: Firefox's own profiler on `e2e/saves.spec.ts` (*two windows*) with the sound switched on again | M |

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
| **FIX-14** | The upright phone layout | Nobody plays on an upright phone any more; the layout is left only for narrow windows on a computer (`phoneLayout`, `phoneCards`, `COMPACT_QUERY`, about 250 lines of CSS). One simple layout is enough there. Done when the tests at 390 × 844 and 320 × 568 are still green with half of the code. (With every mode at once the notes on the plates reach under the words when your hand is empty, and the plates change from a strip to places on the table in the middle of a round) | M |
| **FIX-16** | The first look at the table | Opening a game holds a slow computer once for about 230 ms, just before the first deal. About 90 of them are the picture of the room (`paintScene` in `room.ts`), about 70 the first drawing of the table by React. Paint the room in pieces, or while the player is still choosing. Done when no single piece of work at the start takes longer than 80 ms | M |
| | **Bigger** | | |
| **FIX-6** | Split the biggest files | Only when no pull request is open; nothing may look or play differently | M |
| **NEW-14** | Chat and emotes in C# | The messages are read in `native/Engine/Wire.cs`; today they are left alone there. The browser's `chatstate.tsx` shows what has to be kept in mind (D-153) | L |
| **NEW-19** | The Road, next stretch | After TEST-16, one at a time: two ways to choose from after every fight, ordinary opponents between the bosses, a road of the day that is the same for everybody (with the points of D-178 friends could compare it), an online list of the best runs (needs a server that keeps something: today it forgets everything when it restarts), more keepsakes (`WRITTEN` in `road.ts`; measure with `tools/balance/road.ts each`) and more bosses (`roadbosses.ts`) | M each |
| **NEW-21** | The small movements in C# | The deal, the card that flies from its place, the hand that closes up, the lean under the mouse (`feel.ts` in the browser, D-159), and a card pulled onto the table (`drag.ts`, D-193). `dealPlan` there says who gets a card when | M |

What agents can't do: hear whether a sound is nice, feel whether a boss is fair, notice that a joke is stale. For that there are the tests above, and you.

## Add: what is still missing

The C# version can do nearly everything now. Before it replaces the Electron program: TEST-1 and NEW-14.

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
| **ASK-4** | The next theme: **Neon City** (night, rain, holograms), **Midnight Ball** (haunted, funny), **Sunken Kingdom** (under water) or **Royal Kitchen** (food at war)? |
| **ASK-7** | Ranked play keeps its ratings in a file beside the rooms. The free server has no disk, so they are gone whenever it falls asleep. Is that fine for now, or shall they live somewhere else (Fly.io for a few cents a month, or a small free database)? |
| **ASK-6** | Should your own chat messages be read aloud to you as well? And should the emotes be played by the Clockwork Court's own characters in its theme? |
| **ASK-8** | Which of the new things to play for stay (TEST-16)? |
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
