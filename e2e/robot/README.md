# The robot that walks the Road

It plays whole runs of [the Road](../../docs/DECISIONS.md) in a real browser, with a real mouse, and looks after every step whether everything is right. All of it comes from one number: the same seed walks the same road again, step by step.

```
npm run build:web
node e2e/robot/walk.ts easy 1                    one run on the easy road, seed 1
node e2e/robot/walk.ts all 10 --pick             ten on each of the four, chosen so that together they meet as much as possible (about 25 minutes)
node e2e/robot/walk.ts endless 3                 three on the endless road
node e2e/robot/walk.ts hard --seeds=12,40        these two
node e2e/robot/walk.ts hard --seeds=12 --until=88 --show     stops before step 88, with the window open: to look at a fault
node e2e/robot/walk.ts all 200 --dry             without a browser, a tenth of a second for each: how far do they come, what do they meet?
```

| Option | |
|---|---|
| `--out=folder` | a picture of every fault, and `report.json` |
| `--window=844x390`, `--look=clockwork` | otherwise both depend on the seed (four windows, two themes) |
| `--browsers=1` | otherwise two at once |
| `--speed=1` | as fast as a person sees it; otherwise forty times that, without animations ([speed.ts](../speed.ts)) |
| `--motion` | with all animations and entrances (still forty times as fast, unless you say `--speed`) |
| `--url=http://localhost:5173` | a game that is running already, otherwise it starts a server of its own (`E2E_PORT`) |
| `--seed=100`, `--of=400` | the first seed, and how many `--pick` chooses from |

It ends with 1 if there was a fault. A line beginning with `!` names the road, the seed, the step and what the robot had just done.

**What it does.** With an odd seed it has walked all four roads before, so everything can be found. Three of four runs it plays well (as the bots of `tools/balance/road.ts`, or nobody would see the later bosses), the others by chance. It takes any keepsake, uses whatever can be used now and then for no reason, also the Spyglass while the others think, bets on the coin and turns the hourglass. In every tenth step it loads the page again, and sometimes it changes the theme, stops for today and comes back, opens something and closes it again, or starts over.

**What it checks after every step.** The page shows what the rules say: your cards, the cards on the table, bids, tricks and points of everybody, trump, what may be played, both lives (the bar and the number beside it), the keepsakes with their marks, and what can be used. The results of a round add up to the new life. The same is written down in the storage. A reload brings back the same table. Nothing in the console, no missing file, no `NaN` or `undefined` in the words. Every button can be reached by the mouse, and nobody waits for more than ten seconds (more than five minutes of the game's time).

**What it doesn't see:** whether an animation is right (without `--motion` there are none), sounds, whether something looks good, and faults in the rules themselves, because it takes them from the same functions as the game (what every keepsake does: `packages/game-engine/test/road.test.ts`).

**The parts.** `brain.ts` decides and knows how it has to look. It knows nothing about browsers, so something else can be its hands, a `?robot` inside the game for example. `hands.ts` reads the page and presses. `walk.ts` is the command. `e2e/robot.spec.ts` walks one short road with the browser tests, so that the robot keeps working.

**Pictures of every page.** `node e2e/robot/pages.ts --out=folder` leads straight to 40 moments of the Road (a choice with ×6, every boss's page with fifteen things in the bag, the longest results, the ends), takes a picture of each in four windows and both themes, and lists what is cut off, lies on something else, sticks out over the paper, is smaller than 12 px, or is a button below the edge. Words after the command choose pages (`choose- meet-wizard`); `--windows=390x844`, `--looks=clockwork`; `--words` writes down what the results say. A minute and a half. Not everything on its list is a fault: look at the picture.
