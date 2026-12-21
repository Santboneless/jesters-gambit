# Permanent hosting on Fly.io (H02)

> **Free alternative (no payment card):** [DEPLOY_FREE.md](DEPLOY_FREE.md) (Render or Koyeb; the server sleeps when nobody plays).

This puts the game on a fixed address such as `https://jesters-gambit.fly.dev`, running all the time, without your PC. The tunnel setup in [PLAY_ONLINE.md](PLAY_ONLINE.md) still works for quick local games.

**What runs:** one small machine in Frankfurt with the [Dockerfile](../Dockerfile) image. It serves the web app and the game server on one port. Saved rooms (H01) live on a 1 GB volume at `/data`, so games survive deploys and restarts. The machine sleeps when nobody is connected and wakes on the next visit (a few seconds). Configuration: [fly.toml](../fly.toml).

**Cost (check fly.io/pricing, prices change):** a `shared-cpu-1x` machine with 256 MB that sleeps most of the week, plus a 1 GB volume, is usually a few cents to about 2 USD a month. Fly asks for a payment card when you sign up.

## One-time setup (Windows, about 15 minutes)

1. Create an account at <https://fly.io> and add a payment card.
2. Install the Fly command-line tool in PowerShell, then close and reopen PowerShell:
   ```powershell
   iwr https://fly.io/install.ps1 -useb | iex
   ```
3. Log in (opens the browser):
   ```powershell
   fly auth login
   ```
4. In the project folder, pick a unique app name. `jesters-gambit` may be taken; if so, edit `app = "…"` in `fly.toml` first. Then create the app from the existing config, without deploying yet:
   ```powershell
   fly launch --copy-config --no-deploy
   ```
   Answer **No** if it offers a database or Redis.
5. Create the volume for saved rooms, in the same region as the app:
   ```powershell
   fly volumes create rooms --region fra --size 1
   ```
6. Deploy:
   ```powershell
   fly deploy
   ```
   Fly builds the image on its own servers, so you don't need Docker on your PC.
7. Open the game: `fly open`. Check it's healthy: `https://<app>.fly.dev/health` shows `{"ok":true,…}`.

## Updating

From the project folder, on the branch you want to publish:

```powershell
fly deploy
```

Games in progress continue: the server saves the rooms on shutdown, the new version loads them, and the players' pages reconnect by themselves.

## Useful commands

| Command | What it does |
|---|---|
| `fly logs` | Live server log (rooms created, joins, disconnects) |
| `fly status` | Is the machine running or sleeping |
| `fly ssh console -C "cat /data/rooms.json"` | Look at the saved rooms (contains hidden cards and tokens: don't share) |
| `fly ssh console -C "cat /data/metrics.jsonl"` | Playtest metrics, one line per finished game, no names (see `docs/BALANCE.md`) |
| `fly scale count 1` | Keep exactly one machine. **Never run two**: rooms live in a single server process |
| `fly certs add game.example.com` | Use your own domain (then add the DNS records it prints) |

## Rules for this setup

- **Exactly one machine.** Two machines would each have their own rooms, and friends could end up on different ones.
- **Keep the volume.** Deleting it (`fly volumes destroy`) deletes the saved rooms; new rooms are fine afterwards.
- **Before going public:** the trademark/domain check for "Jester's Gambit" and the rights review from the roadmap still apply.
