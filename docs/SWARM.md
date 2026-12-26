# The swarm list: what many agents can test and build at once

*26 December 2026.* A lot is new since yesterday, and most of it was only played by its makers. This page is made for somebody with several coding agents: every line is one job for one agent, and jobs of different blocks don't touch the same files.

**New in the last 24 hours:** the Road with four levels, 15 bosses and 45 keepsakes that add up (#11, #14, #16; D-157 to D-162) · the coin instead of the dice, Double or Nothing (#15) · weekly challenge, achievements, card backs (#3) · new menus, examples that play by themselves, more lessons (#12) · smoother moves (#13) · chat, emotes, ranked play (#6) · taking somebody out of a room, a bot for somebody who sleeps (#10). In C#: nearly all of it, on the branch `native-road`.

## Start (5 minutes)

Give this to the agent that leads the others:

> Read AGENTS.md and docs/SWARM.md of github.com/Santboneless/jesters-gambit. You lead several agents. Take the blocks A, B and C from the top, one line for each agent, each with a clone (or git worktree) and a branch of its own from the newest `main`. Before an agent starts, open an issue with its code in the title, e.g. "TEST-20: whole roads", so that nobody does it twice, and look first whether there is one. Collect what they find, throw out what is there twice, and tell me at the end: what is broken, what you repaired (pull requests), what is a matter of taste for the owner.

And this to every agent:

> Your job is **TEST-20** from docs/SWARM.md. Read AGENTS.md first. Make every fault happen twice before you believe it, and make sure that your own script isn't the cause. One issue for each fault, with the form *Bug*: what a player notices, the steps, the window, a picture. Small and clear faults you repair yourself afterwards, all of this job in **one** branch and one pull request with a test for each; what is big or a matter of taste stays an issue.

- **Browser:** `npm ci`, `npm run build:web`, then own scripts with Playwright; [e2e/road.spec.ts](../e2e/road.spec.ts) and [e2e/crowded.spec.ts](../e2e/crowded.spec.ts) show how a test sets the seed, the save (`localStorage`) and skips animations (`SKIP`). `npm run dev:web` needs a port of its own for each agent (`-- --port 5301`).
- **Rules alone** (thousands of games in a minute): `packages/game-engine`, `tools/balance/road.ts`, `tools/balance/weekly.ts`.
- **C#:** .NET 8, `dotnet build -c Release native/Game -p:PublishAot=false`, and the robot that plays and takes pictures ([NATIVE.md](NATIVE.md)).
- **Windows to look at:** 1366 × 625, 1366 × 768, 1536 × 730, 1920 × 950, 2560 × 1300, and 844 × 390 and 667 × 331 with touch. Always both themes. Look at the pictures, don't only measure them.
- CI on a branch is short; the big run is only for `main` (D-155). Run what your change can break on your own computer.

**Taken at the moment, please leave alone:** the Solo page, the set-up page, How to play, a settings page and key bindings (`clear-menus`) · tips and the table's CSS (`fix-table-layout`) · everything in `native/` except what block D says (`native-road` and its helpers) · `night/*` (Torvikat).

## A. Stress: does it break?

| Code | Job | How, and when it is done |
|---|---|---|
| **TEST-20** | **Whole roads in the browser** | A robot plays 10 runs on each of the four levels with the mouse: any keepsake, powers at any moment, Double or Nothing, hourglass, a reload in every tenth step, the theme changed in the middle, *Start over* and *Stop for today*. After every step: no error in the console, the life in the bars is what the results say, after a reload the table is the same card by card, nobody waits for ever |
| **TEST-21** | **Every keepsake does what it says** | All 45 alone, each as often as it can be stacked, and 300 random bags of 5 to 15: the words on the item against what happens in `roadRound` and `roadBattle` (`packages/game-engine/src/road.ts`) and against the line under the results. Most wanted: two or three that are strange together (Safety Net with Paper Sword, Umbrella with Pot Lid, Candle with the coin or the hourglass, Crown with Sleeve, Fingers, Sand or Weathercock, everything against the Siren) |
| **TEST-22** | **The five new bosses** | Queen Maud, Old Clod, Little Dot, Bertram, Nerine in both themes, 30 fights each: is their rule on the page the rule at the table? Dot's fifth colour (black) in every place that shows a colour: trump, "follow", the hand's order, scoreboard, results. The Siren's *zzz* at the right item |
| **TEST-23** | **The coin** | Ties with 3 to 12 players, in teams, online with some of them gone, in the daily deal and the weekly challenge; a click in every moment of the fall; a reload while it is in the air; less motion |
| **TEST-24** | **Saves** | Every `jg-…` in the storage: broken, half, from last week's version, from the future, full storage, private window, two tabs with the same run, the clock set back. Nobody may lose a run, an achievement or a day in a row, and no page may stay white |
| **TEST-25** | **A year of weekly challenges** | Every week from now to the end of 2027: does it start, can it be played to its end, how long does it take, does it fit the window? Midnight on Sunday, change to summer time, other time zones, a reload in the middle |
| **TEST-26** | **Achievements** | Can each of the 33 really be earned, only once, and is it said only once? Which ones come by accident, which ones never? Card backs that you get for them: right everywhere, also for the others online |
| **TEST-27** | **An hour of storm online** | 12 rooms with 3 to 12 players against a real server: lost lines, reloads, two tabs, somebody taken out, a bot for a sleeper who comes back, chat and emotes as fast as the server allows, a restart of the server in the middle. Memory and answers stay the same; nobody is stuck |
| **TEST-28** | **Ranked play** | 200 matches of bots and people who leave, come back, lose the line at the last card: ratings add up, nobody waits for ever in the search |
| **TEST-29** | **Lessons and examples** | Every lesson to its end with every wrong move on the way; every example watched to its end, stopped in every scene, with another window size and theme in the middle |
| **TEST-30** | **The bots** | 2 000 games for each mode: does a bot ever make a move that looks silly (a Sorcerer thrown away, its bid broken for nothing)? Collect the twenty silliest with their seeds |

## B. Look: is it beautiful, clear, in its place?

For every job: pictures of all windows and both themes, then a list with *what, where, why it is a problem, a proposal*, the worst first. Nothing on this list is repaired without a picture before and after.

| Code | Job | Look for |
|---|---|---|
| **TEST-31** | **The table, everywhere** | Every mode, 3 to 12 players, every phase (trump, bids, 1 to 12 cards on the table, results, coin). Measure: does anything lie on something else, is any text cut or smaller than 12 px, does anything move or change its size during a round (D-085)? On the 26th one wrong class name moved the whole table (#17): look for more of that kind, names of classes that two pages use |
| **TEST-32** | **The Road from start to end** | The four levels, the choice (also with ×2 to ×6), the way with 15 faces, the boss's page, a table with 15 items and 7 powers, long results with many items, the end. Do you know at every moment what to do, what an item does, and why you lost that much life? |
| **TEST-33** | **Movement** | Film the deal, a card played, a trick taken, the results counting up, items and tips under the mouse, the coin, entrances: 30 pictures a second, side by side. What jumps, starts again, stops too early, comes too late, overlaps? With *less motion* nothing may be missing |
| **TEST-34** | **Slow computers** | Processor slowed down 4 and 6 times: every page and a whole round. Which single piece of work takes longer than 80 ms, which movement gets below 30 pictures a second, does memory grow in two hours? |
| **TEST-35** | **All pictures beside each other** | 30 ranks, Sorcerer, Jester, Crown and 45 items in both themes at the size at which they are really seen. The five weakest of each, and why (outline, light, shape at first sight, faces and arms). Read *Faces and arms* and *The keepsakes* in [DESIGN.md](DESIGN.md) first: the owner likes some old drawings better than newer ones. Only a list; drawing comes after his yes |
| **TEST-36** | **Words** | Every text in the game once: spelling, the same name for the same thing everywhere, sentences that are too long for their place, numbers that don't fit the rules |
| **TEST-37** | **Without a mouse** | Keyboard alone, a controller (pretended), a screen reader: every page and a whole road. Can you reach everything, do you always see where you are, does Esc lead one step back everywhere? |
| **TEST-38** | **Safari and Firefox** | The new pages (Road, weekly, achievements, coin) in `webkit` and `firefox`: pictures against Chromium |

## C. Build: free now

One pull request each. Ask the owner first where it says so.

| Code | Job | Start here, and when it is done |
|---|---|---|
| **NEW-16** | A free game and a story battle survive a reload | The Road, the daily deal and the weekly challenge do it already: seed and moves are saved and played again (`apps/web/src/road.ts`, `daily.ts`) |
| **NEW-17** | Drag a card onto the table | It follows the mouse or the finger, legal ones only, and flies back if you let go over your hand. Click, tap and keys stay as they are |
| **NEW-22** | What an item did, shown and not only written | After a round the items that did something light up one after the other, and their numbers fly at the boss (or at you). Together under 2 seconds, a click ends it, quiet for less motion. `Result` in `roadpage.tsx`. *Show the owner a film before the pull request* |
| **NEW-23** | Your roads in numbers | On the statistics page: roads walked, how far on each level, which boss ended them most often, the items you took most and won with most. `stats.ts`, `road.ts`; the same storage has to work for C# |
| **NEW-24** | Tools for testers | `?robot` in a development build: the game plays itself with a seed, at any speed, and shows every error. It makes half of block A shorter |
| **FIX-14** | The upright phone layout | Nobody plays upright any more; see [the plan](PLAN.md#for-your-agent) |
| **FIX-16** | The first look at the table | No single piece of work over 80 ms when a game opens; see [the plan](PLAN.md#for-your-agent) |
| **FIX-17** | Balance of the Road | Only after TEST-21: `tools/balance/road.ts each` for every item. Aims: no item is taken always or never, no boss ends more than a fifth of the runs, a run of bots that choose well ends well in about 75, 50, 25 and 12 of 100 (now 73, 48, 26, 13). Write the numbers into [BALANCE.md](BALANCE.md) |

## D. The C# version (branch `native-road`, soon in `main`)

| Code | Job | How |
|---|---|---|
| **TEST-40** | On a real Windows computer | Actions > *C# version* > newest run on `native-road` > `Jesters-Gambit-Windows`: starts, full screen, a second monitor, other scaling (125 %, 150 %), sleep and wake, unplugged headphones, a controller. An hour of play: does it stutter, does memory grow? |
| **TEST-41** | Beside the browser | Every page and the same moments at the table in both, with the same seed and save, side by side: what is missing, what looks worse? The list goes into one issue |
| **TEST-42** | Whole roads, weeks and Sealed Fate by the robot | 20 roads on each level, 60 weeks, 100 games of Sealed Fate, both themes, five window sizes. The robot finds buttons outside the window and things that lie on each other by itself |
| **TEST-43** | One save for two programs | Play in turns in the Electron version and in C# with the same save file: runs, achievements, weeks, statistics stay whole |
| **NEW-14** | Chat, emotes and ranked play in C# | `native/Engine/Wire.cs`, `native/Game/OnlineTable.cs`; the browser's `chatstate.tsx` shows what to keep in mind (D-153) |

## When it is done

Tick nothing off here: close the issue. The lead agent sends one summary: broken and repaired, broken and open, matters of taste with pictures, and what nobody could test. A line leaves this page with the pull request that finishes it.
