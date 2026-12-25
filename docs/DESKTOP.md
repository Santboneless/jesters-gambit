# The program for Windows and Linux

The same game as in the browser, as a program you download. It needs no internet: solo, story mode, the tutorial and a table for friends on the same Wi-Fi all run on the player's computer. It was made as the base for a Steam version (decision D-097); a lighter version in C# is being built to take its place ([NATIVE.md](NATIVE.md)). Until that one can do everything, this is the desktop game.

## Get it

**From GitHub:** Actions > **CI** > the newest run on `main` > **Artifacts** at the bottom of the page: `Electron-Windows` or `Electron-Linux`. To make a new one: Actions > **Desktop** > *Run workflow* (about 5 minutes). GitHub keeps the files for 5 days.

- **Windows:** `Jesters-Gambit-Setup-….exe`. It installs for the current user and puts a shortcut on the desktop.
- **Linux:** `Jesters-Gambit-….AppImage`. Make it executable and start it.

**Windows shows a blue warning** ("Windows protected your PC") because the file isn't signed: *More info* > *Run anyway*. A signature costs money every year; games installed by Steam don't show it.

**On your own computer**, from the root of the repo:

```sh
npm install
npm install --prefix desktop     # once; downloads Electron
npm run desktop                  # builds the game and opens the window
npm run dist --prefix desktop    # packs it for the system you are on, into desktop/release
```

## Playing with friends

| | How |
|---|---|
| Same Wi-Fi | *Open a table* and send the link. Friends open it in a browser or paste it into their program. Windows asks once whether the game may use the network: allow it for private networks |
| Far away | One of you hosts the game online as before ([PLAY_ONLINE.md](PLAY_ONLINE.md), [DEPLOY_FREE.md](DEPLOY_FREE.md)). Paste the invite link into the program, or only the address: it is remembered |

If you build the program with `VITE_GAME_SERVER=https://…` set, it knows your server from the start.

If the program is closed in the middle of a game at its own table, *Back to your table* opens it again, with everyone's seats.

## Where things are

Windows: `%APPDATA%\JestersGambit`, Linux: `~/.config/JestersGambit`.

| File | What it is |
|---|---|
| `save.json` | Progress, stars, lessons, name, sound, theme. `save.json.backup` is the copy from the last start |
| `window.json` | Size and place of the window |
| `table/rooms.json` | Games at your own table |
| `game.log` | What went wrong, if something did |

Progress made in a browser stays in that browser; the program starts fresh.

## How it is built

```
desktop/
  src/main.ts        The window, full screen, the page's address jg://game/, start and end
  src/preload.ts     The bridge: the only things the page may ask the program for
  src/save.ts        The save file
  src/table.ts       The game server of apps/server, inside the program
  build.mjs          Builds the web app and copies it here; bundles src/
  electron-builder.yml   How it is packed
  build/             The icon and the script that draws it
  test/smoke.mjs     Plays the whole program once through; also on every build on GitHub
```

- The web app is not changed for the program. What differs goes through one file, `apps/web/src/platform.ts`: saves, full screen, quitting, opening a table.
- `desktop/` is not one of the npm workspaces. The normal checks, the web server and its Docker image never download Electron (about 100 MB).
- The page can't reach the computer: no Node in it, its own files only, nothing from other websites. Links open in the player's browser.

Tests: `npm test --prefix desktop` (on Linux without a screen: `xvfb-run -a npm test --prefix desktop`).

## What Steam needs on top

Ready: a program that works offline, a save file in one fixed place, a window with full screen, the font inside the game, builds for Windows and Linux.

| Still to do | Where |
|---|---|
| **Rights and names first**: the names of the game, of Sealed Fate and of the Sorcerer are ours (D-124, D-154); check that they are free, and get written permission for the Alagard font (phase 1 of the Steam plan) | everywhere |
| A Steam developer account and the $100 fee; that gives the app number everything below needs | Steamworks |
| Start Steam's part of the program (for Electron there is `steamworks.js`) | `main.ts` |
| Achievements. They can be worked out from the save: bosses beaten, stars, lessons | next to `save.ts` |
| Steam Cloud: only a setting, pointing at `save.json` | Steamworks |
| Inviting friends through Steam instead of a link | `table.ts`, `connection.ts` |
| The Steam Deck (1280 × 800): the layout fits and a controller works (D-117), but nobody has tried it on one, and names can't be typed with a controller | `controller.ts` |
| Uploading: the unpacked folder (`desktop/release/win-unpacked`), not the installer | Steam's upload tool |

None of these are in the code yet, because nothing of them can be tested without the account.

A Mac version is not prepared: it needs an Apple developer account ($99 a year) and a Mac to test on.
