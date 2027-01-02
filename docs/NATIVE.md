# The C# version

The desktop game (and later Steam) is being rebuilt in C#, without a browser inside (decision D-100). The browser version stays as it is and keeps being the game for the web and for phones.

## Why

Measured on the same machine, without a graphics card (that is why memory is high: a real one keeps the pictures itself):

| | Electron (now) | C# |
|---|---|---|
| First picture after | 1.5 s | 0.35 s |
| Memory after some rounds | about 520 MB | about 310 MB |
| Download (Windows) | 116 MB | about 30 MB, most of it music and sound |
| Pictures per second | 60 | 60 |

Both run smoothly, so nobody will *see* a difference on a normal computer. What changes is how light it is: old laptops, a Steam Deck, a small download, no browser that needs updates.

## The plan

| Step | What | |
|---|---|---|
| 1 | Rules, bots and bosses, checked move by move against the web version | done |
| 2 | Free play and story mode | done |
| 3 | Sound, music and the effects of the cards | done |
| | Tutorial and How to play, the second theme (the Clockwork Court), the bosses' entrances, the daily deal, your statistics, less motion, playing with a controller | done |
| 4 | Online: the same game server, so C# and browser players can sit at one table | done |
| 5 | The Road, the weekly challenge, Sealed Fate, achievements, card backs, days in a row, Settings with your own keys | done (D-167, D-168) |

**The Electron program ([DESKTOP.md](DESKTOP.md)) stays until this one can do everything it can.**

Still missing: chat and emotes when you play online (NEW-14 in [the plan](PLAN.md)).

## Try it

**From GitHub:** Actions > **CI** > the newest run on `main` > **Artifacts** at the bottom of the page: `Jesters-Gambit-Windows` (or `-Linux`), the small ones of about 10 MB. They are kept for 14 days. To make new ones: Actions > **C# version** > *Run workflow* (about 7 minutes). Unpack the ZIP and start `JestersGambit.exe`; there is nothing to install. Windows shows a blue warning because the file isn't signed: *More info* > *Run anyway*. On Linux, SDL2 has to be there: `sudo apt install libsdl2-2.0-0 libsdl2-ttf-2.0-0`.

It uses the same save file as the Electron program, so stars, progress and statistics are the same in both ([DESKTOP.md](DESKTOP.md) says where it lies). Don't run both at once. Only a game that is on stays in the program it was begun in (D-194).

What is there: the title page and the Jester's welcome, the tutorial, lessons for each mode, for the first boss and for playing well, examples that play by themselves (*Watch*), How to play with both of them, free play with every option (3 to 12 players), a short game with one click, the whole story with its seventeen bosses, their entrances and its tale, the four roads with their 15 bosses, all keepsakes and *Double or Nothing*, the daily deal, the weekly challenge, Sealed Fate with its lessons, achievements with the card backs and tablecloths they bring, days in a row, the trick that decided a game, your statistics, the coin toss, scoreboard, rules at hand, sound and music, the effects of every card, both themes, Settings (picture, movement, sound, your own keys; also in the middle of a game), playing with a controller, online with friends in the browser or in this program (*Play online* on the home page), ranked play there with your rating, its chart and the ladder, full screen, any window shape, and *Less motion* (in the Settings): nothing shakes, flies or flickers. Until you choose, it is as Windows is set (*Accessibility > Visual effects*). What is not there: Sealed Fate online (alone against bots it is); a room that is set to it says so.

## Two versions, one game
The danger of a second version is that the two drift apart. These things keep them together:

- **Rules and bots are compared.** `npm run test:native` lets the web version's engine play 500 games (every rule, 3 to 12 players, all bosses at every difficulty), writes down each move and the table after it, and has C# play them again. Every card, every point and every decision of every bot has to be the same. It runs on every pull request. So: **a change to the rules or bots in `packages/game-engine` has to be made in `native/Engine` too**, and the check tells you if you forget.
- **The daily deal is compared too** (D-109), because everybody has to get the same game on the same day, in the browser or here. `tools/daily.mjs` records sixty days for the same check, some with a coin toss. C# works out seats, cards and every move of the bots itself, writes the same text into the save file, and goes on from the middle; damaged save data has to lead to the same table as in the browser.
- **The Road, the week, Sealed Fate and the achievements are compared as well** (D-167): `tools/road.mjs` lets bots walk whole roads on all four levels and stretches of the endless one (every fight, every offer, every number a keepsake gives, and the text in the save file after each fight), `tools/weekly.mjs` plays 91 weeks, `tools/sealed.mjs` whole games of Sealed Fate, `tools/honours.mjs` evenings of achievements, streaks and deciding tricks. C# has to come to the same. `packages/game-engine/src/road.ts` belongs to `Engine/Road.cs` and `RoadRun.cs`, `weekly.ts` to `Weekly.cs`, `extreme.ts` to `Sealed.cs` and `SealedBot.cs`, `achievements.ts` to `Achievements.cs`.
- **Statistics are counted the same** (D-110). The same command compares them after every one of these games, and over whole evenings with many games: left early, looked at twice, gone on with later, from zero, and with a damaged save file. What `packages/game-engine/src/stats.ts` counts, `native/Engine/Stats.cs` has to count too.
- **Online, both speak the same language** (D-120). The messages are those of `packages/shared-types`. While the 500 games are recorded, about 2,000 times what the server would send to one player is written down too, and C# has to make the same table out of it, with nothing on it that this player may not know. The same messages are then changed in about 40,000 ways (values gone, wrong or enormous): each has to be refused, or be something the table can show. Then `node native/tools/online.mjs` starts the real server on your computer: three tables with C# players and others who speak like the browser play whole games there, and in the middle the server is killed and started again. With `--game` the game itself does the same: its robot opens a room, plays, loses the line, is closed and started again, and finds its seat. On GitHub the finished programs for Windows and Linux do that on every pull request that touches them or the server. **So a change to a message or to `PlayerView` has to be made in `Wire.cs` or `Seen.cs` too.** A new kind of message is ignored until C# knows it.
- **Ranked play is the server's** (D-150). C# only shows it: `Ranked.cs` has what the server tells and who you are there, `RankedPage.cs` the page, `OnlineTable.cs` what a ranked table has besides the usual one. There are no accounts. For each server the program makes up one long random key and keeps it in the save file (`jg-ranked-keys`, the same as in the browser, so the Electron program's rating is yours here too). It goes to that server only, and **must never be shown or written into the log**. `online.mjs` plays two ranked matches as well: ten rounds with C# and browser players, where one leaves and comes back, and one against bots, where two turns run out.
- **A game against bots goes on after the program was closed**, as in the browser after a reload (D-191, D-194): free play, battles of the story and Sealed Fate, one of each. `Engine/Kept.cs` writes down where the game comes from and every move, and plays them again; `Game/KeptGames.cs` has the buttons and the question. **Whatever you give to a new game beside its `Config` also has to go into its origin** (`FreeGame`, `StoryBattle`, `SealedFate`), or it is gone after closing. Moves, statistics, achievements and the result of a battle go into the save file in one piece (`Save.Together`), so a game counts once, whenever the program is killed.
- **Bosses are written once.** Names, texts, life and character of the bosses come from `packages/game-engine/src/boss.ts`. After changing it: `node native/tools/share.mjs`. The same command takes over who plays them in the Clockwork Court (`themes/clockwork/bosses.ts` → `costumes.json`).
- **Lessons and How to play are written once.** The same script takes the lessons from `packages/game-engine/src/tutorial.ts` the examples from `showcases.ts`, and the words and signs of How to play and of the Jester's welcome from `howto.tsx` and `intro.tsx`: `lessons.json`, `showcases.json` and `guide.json`. It reads the page itself (`tools/words.mjs`), so there is nothing to keep in step by hand, and it stops when the page is built in another way. How each example stands after every step is compared like the games (`tools/showcases.mjs`). **So after changing a lesson, an example or How to play: `node native/tools/share.mjs`**, or the check on GitHub fails.
- **Art is drawn once.** `node native/tools/bake.mjs` opens the web app in a browser, lets it paint the cards, their moves, the room, the night and the icons, and packs all of it into `Game/data/art.bin` (0.5 MB). The effects of the cards are played there too, and what they throw when is written down in `effects.bin`. Run it after changing any of these.
- **Sounds are made once.** `node native/tools/sounds.mjs` does the same with the recordings, the cards' own sounds and the music: `sounds.bin` and `music.bin` (15 MB, D-104): the nine layers of the music, and how loud each of them is in which mood (D-210). `Sound.Mood` says where you are. `node native/tools/entrances.mjs` records the sounds of the entrances the same way, into a file of their own: `entrances.bin` (0.4 MB, D-116).
- **Themes are files of their own** (D-115). `art.bin`, `effects.bin`, `book.bin` (the pictures of its book, D-205) and `sounds.bin` hold the Old Kingdom and what all themes share; `art-clockwork.bin` (0.7 MB), `effects-clockwork.bin`, `sounds-clockwork.bin` (1.1 MB), `entrances-clockwork.bin` (0.1 MB), and `music-clockwork.bin` and `music-airship.bin` (its two bands, 4.4 MB each, D-123, D-125) only what is different in the Clockwork Court; `looks.bin` what the themes are called. `bake.mjs` writes all of them, `bake.mjs clockwork` only that theme's; the sounds: `node native/tools/sounds.mjs clockwork`, or only one band's music: `… sounds.mjs clockwork airship`; the entrances: `node native/tools/entrances.mjs clockwork`. Who can play in which theme is a list at the top of `Sound.cs`; a test of the web app compares it with the browser's (`themes/clockwork/bands.ts`). A new theme of the web version needs these commands, a line in `share.mjs`, and what stands round its bosses (`Scenery` in `Entrance.cs`); apart from that and the list, nothing in C# knows the themes by name except the old one.

Is port 5198 taken? `PORT=5199 node native/tools/bake.mjs`. Art comes out the same every time; sounds differ in a few bits from one run to the next, so only commit them when they were changed.

## Where things are

```
native/
  Engine/       Rules, bots, bosses, and the line to the game server. No window, no files, no libraries
    Types.cs      Cards, deck, moves, results        Rules.cs   Following, winning a trick, points
    Setup.cs      The options of a game              Game.cs    A game as a chain of states
    View.cs       What one player may see            Boss.cs    Battles
    Lessons.cs    The Jester's lessons                 Showcases.cs  The examples that play by themselves (showcases.ts)
    Bot.cs        How bots decide                    Imagined.cs  Playing a round out in their heads
    Costumes.cs   The bosses' names and words in another theme
    Journey.cs    How far the story is, the help after five lost battles, the tale (story.ts, tales.ts, tale.ts)
    Daily.cs      The daily deal: a game from a date, and what is kept of it (daily.ts)
    Kept.cs       A game against bots, written down so that it goes on later (savegame.ts, savekinds.ts, savesealed.ts)
    Weekly.cs     The weekly challenge: a daily deal with the odd rules of its week (weekly.ts)
    Road.cs       The Road: keepsakes and what they do, who stands where, a fight (road.ts, roadbosses.ts)
    RoadRun.cs    A run, and how it is kept               Sealed.cs   Sealed Fate (extreme.ts); SealedBot.cs, SealedLessons.cs
    Stats.cs      Your statistics: what counts, once      Achievements.cs  What good and funny play can bring
    Streak.cs     Days in a row, the text to send          TurningPoint.cs  The trick that decided a game
    Options.cs    What is chosen before a game, alone or as host of a room
    Wire.cs       What the game server and a player say to each other, and invite links
    Seen.cs       A game as the server shows it to one player
    Connection.cs The line to the server: opened again when it is lost
    data/         Made by tools/share.mjs
  Game/         The program: window, screens, drawing
    Program.cs    The window, the loop, and the robot that plays for the tests
    StoryPages.cs The way of the story (storypage.tsx)
    Book.cs       The book and its shelf (book.tsx); BookArt.cs: covers, paper, leaves; PlaceArt.cs: the living pictures. Numbers: Engine, from bookplan.ts
    Home.cs       The first page, and free play with its twists (homepanels.tsx, solomenu.tsx)
    Screens.cs    Title, setting up a game, a boss           Table.cs     The table: seats, cards, trump
    TableWords.cs What you can do, results, coin, menu       Fight.cs     Life bars and what a boss says
    Stakes.cs     How the bids stand: glow, heartbeat, crack
    Layout.cs     Who sits where (tablelayout.ts)            Wheel.cs     The turn wheel
    Coin.cs       The coin, how it turns (coin.ts)              CoinStage.cs  Its stage: draws, and Double or Nothing
    FightPages.cs The results of a fight and its rounds, FightWords.cs: the words and numbers of them (fightresult.tsx, fightsum.ts)
    Blow.cs       The blow after a round: counted, multiplied, thrown (blow.tsx); how much of everything and when: Engine/Force.cs (D-209)
    Ui.cs         Buttons, mouse and keyboard                Draw.cs      Pictures, paper, words
    Cards.cs      Card faces, characters that move           Art.cs       Unpacks art.bin
    Atlas.cs      Many small pictures on few textures        Particles.cs What flies about, on a grid of big pixels
    Effects.cs    What each card throws about, and when      Sound.cs     Sounds and music, mixed here
    Tutor.cs      The Jester teaching at the table           Guide.cs     How to play: an example and a lesson for everything
    Watch.cs      An example at the table: the hand, the bar to stop and go back; the "Watch" button
    Welcome.cs    The Jester meets somebody new              Spoken.cs    Words that come letter by letter
    Cover.cs      What lies over a page for a while, and the grid it is painted on
    Entrance.cs   A boss's entrance, you against it          Summon.cs    The Sorcerer's entrance, and his second life
    Theme.cs      Which theme is worn, its colours and words, the sky and towers beside the pages
    Picker.cs     Where a theme is chosen                    DailyDeal.cs The daily deal: table, line to copy
    Statistics.cs The page with your numbers               Controller.cs Its buttons as keys of Ui.cs
    RoadPages.cs  The Road: which of the five, your best runs, the choice before a fight, what stands on its boss's page
    RoadTable.cs  A fight on the Road: what you carry, what you can use, what a round did
    Keepsakes.cs  Their pictures, tiles and tips           WeeklyChallenge.cs  The week: the page before it, and its table
    SealedTable.cs  Sealed Fate's own table; SealedWords.cs its bar, results and Menu; SealedTutor.cs its lessons
    KeptGames.cs  Games that wait for you: "Go on playing", and the question before a new one
    Honours.cs    Achievements, card backs, tablecloths, days in a row, the deciding trick
    Settings.cs   What everybody can choose for themselves  Shortcut.cs   The keys, and which ones you chose
    Online.cs     The way into a room, and the room        OnlineTable.cs The table when the moves come from a server
    RankedPage.cs Ranked play: your rating, looking for a match, the ladder
    Save.cs       The save file                              Sdl.cs       The functions of SDL2 it uses
    data/         Made by tools/bake.mjs, sounds.mjs, entrances.mjs and share.mjs, and the two fonts
  Tests/        Rule tests, every lesson played in every way it can go, and the comparison, without a test framework; robot.txt: a visit to every screen
  tools/        parity.mjs, daily.mjs, weekly.mjs, road.mjs, sealed.mjs, honours.mjs and stats.mjs record what the web version does; online.mjs plays at a real server; share.mjs, bake.mjs, badges.mjs, cloths.mjs, sounds.mjs and entrances.mjs take over its data, art and sound
                (browser.mjs opens the web app for them, words.mjs reads its pages, qoa.mjs packs sounds)
```

How a screen works: it is drawn from scratch for every picture, and drawing a button also asks whether it was pressed: `if (ui.Button("play", box, "Play")) …`. So there is no second copy of the state that could be out of date. The window is always 768 units high and at least 1366 wide, however many pixels that is, so everything grows with it.

**Entrances** (`Cover`) lie over the page and take mouse and keyboard for themselves. The page beneath changes while it is covered, so nothing jumps when it comes to light. `Cover.Wanted` is the one place that decides whether they are played at all. Without them you go straight to the page or the table. What stands round a boss goes with the theme: `Scenery` in `Entrance.cs` has the same numbers as `FLAVOURS` in the browser's `bossentrance.tsx`, so change both (D-121).

Players are their seat (0, 1, 2 …) instead of an id as in the web version, and moves that aren't allowed throw a `RuleException` with words for the player.

## On your own computer

Install the [.NET 8 SDK](https://dotnet.microsoft.com/download/dotnet/8.0), then:

```sh
npm install
npm run test:native                  # the rules against the web version, and online at a server on this computer
node native/tools/online.mjs --game native/Game/bin/Debug/net8.0/JestersGambit.exe --shots FOLDER    # the robot on the online pages (Tests/robot-online.txt) and in ranked play (robot-ranked.txt; only one of them: --only robot-ranked.txt)
dotnet run --project native/Game     # the game; Windows needs SDL2.dll and SDL2_ttf.dll beside the program
```

Two DLLs for Windows: from the releases of [SDL](https://github.com/libsdl-org/SDL/releases/tag/release-2.30.9) and [SDL_ttf](https://github.com/libsdl-org/SDL_ttf/releases/tag/release-2.22.0) (`win32-x64.zip`), into `native/Game/bin/Debug/net8.0/`.

**The robot.** `--robot native/Tests/robot.txt --shots pictures` lets the program play itself with a clock of its own and take pictures: every screen, a round with only the keyboard, another with only a controller, all modes at once with six players and with twelve, the coin, a boss's entrance and you against it, a whole battle, the Sorcerer's entrance, a daily deal over midnight, the statistics, less motion, the other theme with an entrance of its own and back in the middle of a battle, some effects, somebody new with the Jester, How to play. `lesson ID` starts a lesson and `learn NAME` does what the Jester asks to its end, with a picture whenever he has spoken: `known; lesson sword; learn look`. `watch ID` opens an example (`watch road mine`: with your own hands), and `see NAME` lets it play to its end, with pictures of his words and of the hand. `date 2026-12-24` sets the day of the daily deal, and what is copied stays with the robot instead of going to your clipboard. `beaten` marks all bosses but the last one as beaten, so that the Sorcerer comes; it only works with a save file of its own (set `JESTERS_GAMBIT_DATA` to an empty folder, always a good idea with the robot). `road LEVEL BOSSES LIFE KEEPSAKE,KEEPSAKE SEED` begins a fight on the Road with that bag, and `walk NAME` plays the rest of a run. `story BOSS LEVEL` begins a battle of the story (`story king hard`) and `enters BOSS` lets a boss make its entrance, whether or not they are open. `calm` and `calm off` are less motion. `save KEY TEXT` and `saved KEY TEXT` write into the save file and look into it, `bound ACTION KEY` asks which key an action has. `restart` is the program killed and started again, with only what is in the save file; `mark` remembers how the table stands, `same` makes sure that it stands like that again, `once` that one more game was counted, and `gone ID` that something isn't there. `forget` throws the waiting games away. `record NAME` in its script writes the sound into a WAV file. `on StatsPage` makes sure which page this is, and `until sword:none|card:*` waits for one of several things, `until part:clock` for a big part of the table. In every picture the robot also looks whether something that can be pressed lies outside of the window or under something else, and whether the big parts of the table (`Table.Parts`: the bar at the top, the words, the turn wheel, the results, the dice) lie on each other; then it says `WRONG …` and ends with an error. That is why its visit includes the fullest table there is, twelve players with everything on, and the longest words, three players with nineteen cards and a side bet. GitHub does this with every change, on Windows and Linux.
