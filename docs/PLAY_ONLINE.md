# Play online with friends (your PC + Cloudflare Tunnel)

> For a permanent address that doesn't need your PC, see [DEPLOY_FREE.md](DEPLOY_FREE.md) (free: Render or Koyeb) or [DEPLOY.md](DEPLOY.md) (Fly.io).

The game server runs on your computer. Cloudflare Tunnel gives it a public `https://…trycloudflare.com` link that your friends open in their browser. Nothing to install for them, and no router or firewall changes for you.

## One-time setup (Windows)

1. Install **Node.js 22.18+** (LTS) from <https://nodejs.org>.
2. Install **cloudflared**. In PowerShell:
   ```powershell
   winget install --id Cloudflare.cloudflared
   ```
   Close and reopen PowerShell afterwards so the command is found.
3. In the project folder:
   ```powershell
   cd path\to\jesters-gambit
   npm install
   ```
   Run `npm install` again whenever dependencies change (e.g. after pulling an update that touches a `package.json`).

## Each game night

Open **two** PowerShell windows in the project folder.

**Window 1: the game server**
```powershell
npm run online
```
This builds the web app and starts the server at <http://localhost:3001>. Leave it running. You'll see log lines when people join, disconnect or reconnect.

**Window 2: the tunnel**
```powershell
cloudflared tunnel --url http://127.0.0.1:3001
```
After a few seconds it prints a box with a link like `https://some-random-words.trycloudflare.com`.

Then:
1. Open that link yourself, enter your name and click **Create room**.
2. Click **Copy invite link** and send it to your friends (WhatsApp, Discord…). The room code is in the link.
3. When everyone is in the lobby (3–12 players), choose the rules. Everyone presses **I'm ready** (a player whose name is already taken must change it first), then click **Start game**.

To stop, press `Ctrl+C` in both windows.

## Good to know

- **The link changes every time** you start the tunnel. Send the new one each game night. A fixed link needs a free Cloudflare account and a domain; that can come later.
- **Your PC must stay on and awake** during the game. Check the Windows sleep settings.
- **Refresh or lost connection:** the page reconnects automatically and the player gets their seat and cards back. If someone is offline on their turn for 15 seconds, a medium bot plays for them ("BOT PLAYING") until they return.
- **Not enough friends?** The host can add bots (easy, medium or hard) in the lobby. Bots also run without a tunnel: *Play solo* → *Free play* on the home page is a solo game in the browser.
- **Chat and emotes:** in the lobby and, during a game, behind the **Chat** button (top right, or the C key). Messages also pop up at the player's seat. The room keeps the last 100, so someone who joins later or refreshes can read them; they are saved with the room (`rooms.json`) but never written to the server log. There are 16 emotes; **Deck**, beside the emotes, is where you pick the eight on your buttons.
- **Chat aloud:** messages are read aloud and emotes have sounds. **Options** in the chat turns either off, sets how loud the voice is, and mutes players one by one; that only counts for you, on that device, and the muted player isn't told. Only voices installed on the device read, so no message is sent to a speech service; without one the reading is simply unavailable.
- **Ranked play:** *Ranked play* on the home page. Everybody who wants to play presses **Find a match**; with three or four looking, the match starts by itself within a minute. If that doesn't happen for two minutes, bots of about your strength take the empty seats, so you can also play alone. They are marked as bots, and the match counts. Ratings are saved in `ratings.json` next to `rooms.json`: keep that file if you move the server. A rating belongs to the browser it was won in.
- **Switched device (e.g. laptop → phone)?** Open the invite link, enter **the same name**, click **Join**. That reclaims the offline seat.
- **Someone is there but doesn't play?** After half a minute the host sees *Let a bot play* beside "Waiting for …". They get the seat back with *I'm back*. In the lobby the host can remove them.
- **Someone has to leave for good?** The host opens **Menu → End game for everyone** to return everyone to the lobby. Any player can leave with **Menu → Main menu**; a bot plays their seat until they rejoin with the same name.
- **Two games:** in the lobby everyone plays the base game unless the host changes something; everything else (modifiers, deck and length, and the **Sealed Fate** game for 3–5 players) is under **Additional game modes and options**.
- **Restarting the server keeps the games.** Rooms are saved to `apps/server/data/rooms.json` (or the file named by `ROOMS_FILE`) a moment after every change and loaded again on start; the pages reconnect by themselves and everyone gets their seat back. Only the tunnel link changes if you restart the tunnel too. The file contains the hidden cards and session tokens, so don't share it.
- **Rounds move on by themselves:** 6 seconds after a round's last card the server deals the next round; in between you see the scores. Nobody needs to click.
- **Sound and music:** the speaker button (top right, in a game too) mutes the game and sets the sound and music volumes; each player's choice is saved in their own browser. Browsers stay silent until the first click or tap.
- **New players:** the **How to play** button (home, lobby and the in-game Menu) opens a five-minute tutorial you play, and the illustrated rules, without leaving the room.
- **Practice alone:** *Play solo* on the home page.
- The trycloudflare.com quick tunnel is meant for testing. It's fine for friends, but there's no uptime guarantee. The plan for a permanent setup is in `docs/ROADMAP.md`.

## Developing (hot reload)

```powershell
npm run dev:server   # window 1: server on :3001, restarts on code changes
npm run dev:web      # window 2: web app on http://localhost:5173 (forwards /ws to the server)
```
To try multiplayer locally, open several browser windows. Use a private window for each extra player, because normal windows of one browser share the saved session.

## Troubleshooting

| Problem | Fix |
|---|---|
| `cloudflared` is not recognized | Reopen PowerShell after installing, or run `winget install --id Cloudflare.cloudflared` again |
| Page says "Web app not built yet" | Run `npm run online` (it builds first), or `npm run build:web` |
| `EADDRINUSE` | Something already uses port 3001: close the other server window, or run `$env:PORT=3002; npm run online` and point the tunnel at 3002 |
| Friends see "Connection lost, reconnecting…" forever | Check that both windows are still running; if the tunnel restarted, the link changed |
| `node` errors about TypeScript / `.ts` files | Node is too old: install Node 22.18 or newer (`node -v`) |
