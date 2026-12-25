# Free hosting: Render (or Koyeb)

This puts the game on a fixed address such as `https://jesters-gambit.onrender.com` without your PC and without a payment card. Everything happens in the browser: no command line, nothing to install.

**The catch:** free servers go to sleep when nobody plays. The first visit after a break wakes the server, which takes up to a minute on Render (a few seconds on Koyeb). While a game is open the server stays awake by itself: the browser answers the server's ping every 25 seconds.

For hosting from your own PC instead, see [PLAY_ONLINE.md](PLAY_ONLINE.md) (Cloudflare Tunnel). For an always-on paid server, see [DEPLOY.md](DEPLOY.md) (Fly.io, a few cents to ~2 USD a month).

## Before you start

- The code must be in a **GitHub repository** (it can be private). Render and Koyeb build the game from there, using the [Dockerfile](../Dockerfile) in the project root.
- Decide which **branch** to deploy. `main` is the default. To deploy another branch, change `branch: main` in [render.yaml](../render.yaml) (or change it later in the service's settings on Render).

## Option 1: Render (recommended)

Render reads [render.yaml](../render.yaml) (a "Blueprint") and sets everything up: one free web service in Frankfurt, built from the Dockerfile, with a health check on `/health`.

1. Go to <https://render.com> and click **Get Started**. Choose **GitHub** to sign up, and allow Render to read your repositories (you can limit it to this one repository).
2. In the Render dashboard click **New** (top right) → **Blueprint**.
3. Pick the repository. Render finds `render.yaml` and shows one service, **jesters-gambit** (free plan, Frankfurt). If the name is taken, Render asks you to change it; the name becomes part of the address.
4. Check the **branch** shown on that page, then click **Deploy Blueprint** (the button may say **Apply**).
5. Wait for the first build (about 3 to 5 minutes). Click the service to watch the log; when it shows `Jester's Gambit server running` and the status turns **Live**, it is ready.
6. Open the address at the top of the service page (`https://<name>.onrender.com`). Send that link to your friends, or create a room and use **Copy invite link** as usual.

**Updates:** what is merged into the chosen branch is deployed by itself (about 3 minutes), but only when all of GitHub's tests are green (D-155, about 7 minutes more): a merge that breaks something never reaches the players. A service that was made by hand, or before 25 December 2026, needs one click for that: **Settings** → **Auto-Deploy** → **After CI Checks Pass**. To stop deploying by itself, choose **Off** there, or set `autoDeployTrigger: off` in `render.yaml`; then deploy with **Manual Deploy** → **Deploy latest commit**.

### What the wake-up looks like

After 15 minutes without anyone connected, Render puts the service to sleep. The next person who opens the link sees a Render loading page for up to a minute, then the game appears. If the page was already open while the server slept, the home screen says **"Waking up the server… (free hosting can take up to a minute)"** and connects by itself as soon as the server is back. Nothing needs to be clicked.

### Limits of the free plan (checked December 2026; see render.com/pricing)

- **Sleep:** after 15 minutes without incoming requests or WebSocket messages. An open game counts as activity (see above), so a game in progress never falls asleep.
- **750 free hours per month** for all your free services together. One service that sleeps whenever nobody plays stays far below that.
- **No disk:** saved rooms (`rooms.json`, in `/tmp`) are lost when the service sleeps or is redeployed. That only affects rooms nobody is using: while anyone is connected the service stays awake and keeps them. Avoid pushing updates during a game night, since a redeploy restarts the server. **Ranked play's ratings go the same way** (`ratings.json`, beside the rooms): on the free plan everybody starts at 1200 again after every sleep. Fly.io keeps them ([DEPLOY.md](DEPLOY.md)).
- **Small machine** (0.1 CPU, 512 MB): plenty for a few rooms of friends.

## Option 2: Koyeb (alternative)

Koyeb's free instance sleeps after an hour without traffic and wakes within seconds, and has a Frankfurt region. It does not read `render.yaml`, so you fill in a few fields once.

1. Go to <https://www.koyeb.com> and sign up with **GitHub**.
2. Click **Create service** (or **Create Web Service**) → **GitHub**, allow access to the repository and select it, then choose the **branch**.
3. **Builder:** choose **Dockerfile** (the Dockerfile in the root of the repository; leave the path as it is).
4. **Instance:** choose the **Free** instance type. **Region:** **Frankfurt**.
5. **Ports / exposed port:** set the port to **8080**, protocol **HTTP**, path `/`. (The Dockerfile already makes the server listen on 8080 on all interfaces.)
6. **Health check:** HTTP on port **8080**, path `/health`.
7. **Environment variables:** add `ROOMS_FILE` = `/tmp/rooms.json` (the free instance has no volume).
8. Give the service a name and click **Deploy**. When the status is **Healthy**, open the `https://<name>-<org>.koyeb.app` address shown on the service page.

Limits (checked December 2026; see koyeb.com/pricing): one free instance per account with 512 MB of memory; it sleeps after 1 hour without traffic or open connections and wakes within seconds on the next visit; saved rooms and the ratings of ranked play are lost on sleep or redeploy, as on Render.

## Always on?

- **Oracle Cloud "Always Free"** gives a small virtual machine that never sleeps, but it needs a payment card to sign up and some Linux setup (install Node.js or Docker, open a port, add HTTPS). Worth it only if the wake-up time really bothers you.
- **Your own PC + Cloudflare Tunnel** is free and always on while the PC is: see [PLAY_ONLINE.md](PLAY_ONLINE.md).
- **Fly.io** keeps saved rooms on a volume and wakes in a few seconds, for a few cents a month: see [DEPLOY.md](DEPLOY.md).
