# The C# version

The desktop game (and later Steam) is being rebuilt in C#, without a browser inside (decision D-100). The browser version stays as it is and keeps being the game for the web and for phones.

## Why

Measured on the same machine, without a graphics card (that is why memory is high: a real one keeps the pictures itself):

| | Electron (now) | C# |
|---|---|---|
| First picture after | 1.5 s | 0.35 s |
| Memory after some rounds | about 520 MB | about 310 MB |
| Download (Windows) | 116 MB | about 10 MB, more than half of it music and sound |
| Pictures per second | 60 | 60 |

Both run smoothly, so nobody will *see* a difference on a normal computer. What changes is how light it is: old laptops, a Steam Deck, a small download, no browser that needs updates.

## The plan

| Step | What | |
|---|---|---|
| 1 | Rules, bots and bosses, checked move by move against the web version | done |
| 2 | Free play and story mode | done |
| 3 | Sound, music and the effects of the cards | done |
| | The second theme, the Clockwork Court | done |
| | Tutorial and How to play, the bosses' entrances | next |
| 4 | Online: the same game server, so C# and browser players can sit at one table | |

**The Electron program ([DESKTOP.md](DESKTOP.md)) stays until this one can do everything it can.**

Not planned yet: Wizard Extreme (left out of the plan for Steam). Nothing stands in its way later.

## Try it

**From GitHub:** Actions > **C# version** > the newest run > **Artifacts** at the bottom of the page: `Jesters-Gambit-Windows` (or `-Linux`). Unpack the ZIP and start `JestersGambit.exe`; there is nothing to install. Windows shows a blue warning because the file isn't signed: *More info* > *Run anyway*. On Linux, SDL2 has to be there: `sudo apt install libsdl2-2.0-0 libsdl2-ttf-2.0-0`.

It uses the same save file as the Electron program, so stars and progress are the same in both ([DESKTOP.md](DESKTOP.md) says where it lies). Don't run both at once.

What is there: the title page, free play with every option (3 to 12 players), the whole story with its ten bosses, dice, scoreboard, rules at hand, sound and music, the effects of every card, both themes (home page or Menu, also in the middle of a game), all shortcuts, full screen, any window shape. What is not there yet: the tutorial and How to play, the bosses' entrances, online.

## Two versions, one game

The danger of a second version is that the two drift apart. Three things keep them together:

- **Rules and bots are compared.** `npm run test:native` lets the web version's engine play 500 games (every rule, 3 to 12 players, all bosses at every difficulty), writes down each move and the table after it, and has C# play them again. Every card, every point and every decision of every bot has to be the same. It runs on every pull request. So: **a change to the rules or bots in `packages/game-engine` has to be made in `native/Engine` too**, and the check tells you if you forget.
- **Bosses are written once.** Names, texts, life and character of the bosses come from `packages/game-engine/src/boss.ts`. After changing it: `node native/tools/share.mjs`. The same command takes over who plays them in the Clockwork Court (`themes/clockwork/bosses.ts` → `costumes.json`).
- **Sounds are made once.** `node native/tools/sounds.mjs` does the same with the recordings, the cards' own sounds and the music: `sounds.bin` and `music.bin` (5.7 MB, D-104).
- **Art is drawn once.** `node native/tools/bake.mjs` opens the web app in a browser, lets it paint the cards, their moves, the room, the night and the icons, and packs all of it into `Game/data/art.bin` (0.5 MB). The effects of the cards are played there too, and what they throw when is written down in `effects.bin`. Run it after changing any of these.
- **Themes are files of their own** (D-115). `art.bin`, `effects.bin` and `sounds.bin` hold the Old Kingdom and what all themes share; `art-clockwork.bin` (0.7 MB), `effects-clockwork.bin` and `sounds-clockwork.bin` (1.1 MB) only what is different in the Clockwork Court; `looks.bin` what the themes are called. `bake.mjs` writes all of them, `bake.mjs clockwork` only that theme's; the sounds: `node native/tools/sounds.mjs clockwork`. A new theme of the web version needs these two commands and a line in `share.mjs`; nothing in C# knows the themes by name except the old one.

Is port 5198 taken? `PORT=5199 node native/tools/bake.mjs`. Art comes out the same every time; sounds differ in a few bits from one run to the next, so only commit them when they were changed.

## Where things are

```
native/
  Engine/       Rules, bots, bosses. No window, no files, no libraries
    Types.cs      Cards, deck, moves, results        Rules.cs   Following, winning a trick, points
    Setup.cs      The options of a game              Game.cs    A game as a chain of states
    View.cs       What one player may see            Boss.cs    Battles
    Bot.cs        How bots decide                    Imagined.cs  Playing a round out in their heads
    Costumes.cs   The bosses' names and words in another theme
    data/         Made by tools/share.mjs
  Game/         The program: window, screens, drawing
    Program.cs    The window, the loop, and the robot that plays for the tests
    Screens.cs    Title, solo, free play, story, a boss      Table.cs     The table: seats, cards, trump
    TableWords.cs What you can do, results, dice, menu       Fight.cs     Life bars and what a boss says
    Layout.cs     Who sits where (tablelayout.ts)            Wheel.cs     The turn wheel
    Ui.cs         Buttons, mouse and keyboard                Draw.cs      Pictures, paper, words
    Cards.cs      Card faces, characters that move           Art.cs       Unpacks art.bin
    Atlas.cs      Many small pictures on few textures        Particles.cs What flies about, on a grid of big pixels
    Effects.cs    What each card throws about, and when      Sound.cs     Sounds and music, mixed here
    Spoken.cs     Words that come letter by letter         Picker.cs     Where a theme is chosen
    Theme.cs      Which theme is worn, its colours and words, the sky and towers beside the pages
    Save.cs       The save file                              Sdl.cs       The functions of SDL2 it uses
    data/         Made by tools/bake.mjs and sounds.mjs, and the two fonts
  Tests/        Rule tests and the comparison, without a test framework; robot.txt: a visit to every screen
  tools/        parity.mjs records games of the web version; share.mjs, bake.mjs and sounds.mjs take over its data, art and sound
```

How a screen works: it is drawn from scratch for every picture, and drawing a button also asks whether it was pressed: `if (ui.Button("play", box, "Play")) …`. So there is no second copy of the state that could be out of date. The window is always 768 units high and at least 1366 wide, however many pixels that is, so everything grows with it.

Players are their seat (0, 1, 2 …) instead of an id as in the web version, and moves that aren't allowed throw a `RuleException` with words for the player.

## On your own computer

Install the [.NET 8 SDK](https://dotnet.microsoft.com/download/dotnet/8.0), then:

```sh
npm install
npm run test:native                  # the rules against the web version
dotnet run --project native/Game     # the game; Windows needs SDL2.dll and SDL2_ttf.dll beside the program
```

Two DLLs for Windows: from the releases of [SDL](https://github.com/libsdl-org/SDL/releases/tag/release-2.30.9) and [SDL_ttf](https://github.com/libsdl-org/SDL_ttf/releases/tag/release-2.22.0) (`win32-x64.zip`), into `native/Game/bin/Debug/net8.0/`.

**The robot.** `--robot native/Tests/robot.txt --shots pictures` lets the program play itself with a clock of its own and take pictures: every screen, a round with only the keyboard, all modes at once with six players, the dice, a whole battle, the other theme and back in the middle of a battle, some effects. `record NAME` in its script writes the sound into a WAV file. GitHub does this with every change, on Windows and Linux.
