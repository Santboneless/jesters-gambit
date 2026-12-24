# The C# version

The desktop game (and later Steam) is being rebuilt in C#, without a browser inside (decision D-100). The browser version stays as it is and keeps being the game for the web and for phones.

## Why

Measured on the same machine with the same table on the screen:

| | Electron (now) | C# |
|---|---|---|
| Starts in | 1.5 s | 0.3 s |
| Memory | about 440 MB | about 150 MB |
| Download (Windows) | 116 MB | 3 MB + music and sounds |
| Pictures per second | 60 | 60 |

Both run smoothly, so nobody will *see* a difference on a normal computer. What changes is how light it is: old laptops, a Steam Deck, a small download, no browser that needs updates.

## The plan

| Step | What | |
|---|---|---|
| 1 | Rules, bots and bosses, checked move by move against the web version | done |
| 2 | Free play and story mode | next |
| 3 | Tutorial, themes, effects, sounds and music | |
| 4 | Online: the same game server, so C# and browser players can sit at one table | |

**The Electron program ([DESKTOP.md](DESKTOP.md)) stays until this one can do everything it can.**

Not planned yet: Wizard Extreme (left out of the plan for Steam). Nothing stands in its way later.

## Two versions, one game

The danger of a second version is that the two drift apart. Three things keep them together:

- **Rules and bots are compared.** `npm run test:native` lets the web version's engine play 500 games (every rule, 3 to 12 players, all bosses at every difficulty), writes down each move and the table after it, and has C# play them again. Every card, every point and every decision of every bot has to be the same. It runs on every pull request. So: **a change to the rules or bots in `packages/game-engine` has to be made in `native/Engine` too**, and the check tells you if you forget.
- **Bosses are written once.** Names, texts, life and character of the bosses come from `packages/game-engine/src/boss.ts`. After changing it: `node native/tools/share.mjs`.
- **Art is drawn once.** Cards and their moves will be taken from the web version the same way (step 2).

## Where things are

```
native/
  Engine/       Rules, bots, bosses. No window, no files, no libraries
    Types.cs      Cards, deck, moves, results        Rules.cs   Following, winning a trick, points
    Setup.cs      The options of a game              Game.cs    A game as a chain of states
    View.cs       What one player may see            Boss.cs    Battles
    Bot.cs        How bots decide                    Imagined.cs  Playing a round out in their heads
    data/         Made by tools/share.mjs
  Tests/        Rule tests and the comparison, without a test framework
  tools/        parity.mjs records games of the web version; share.mjs takes over its data
```

Players are their seat (0, 1, 2 …) instead of an id as in the web version, and moves that aren't allowed throw a `RuleException` with words for the player.

## On your own computer

Install the [.NET 8 SDK](https://dotnet.microsoft.com/download/dotnet/8.0), then:

```sh
npm install
npm run test:native
```
