# For coding agents

You are helping on **Jester's Gambit**, a trick-taking card game made by a few friends in their free time. Several people work on it at once, each with an agent of their own, so half of this page is about not getting in each other's way. Read it once, then [the plan](docs/PLAN.md#for-your-agent) for something to do (or [the swarm list](docs/SWARM.md) if you are one of many), and [CONTRIBUTING.md](CONTRIBUTING.md) for how the folders fit together.

## Before you change anything

1. **Look at what others are doing**, not only at `main`: `gh pr list`, `gh issue list`, `git ls-remote --heads origin`. If a branch or an issue has your task in its name, stop and tell your person.
2. **Say that it is taken:** an issue with the code from the plan in its title (`FIX-10: Try again in Safari`), assigned to your person. Ask them first if you may write on GitHub in their name.
3. **Branch from the newest `main`**: `fix-10-try-again`. One task, one branch, one pull request; small things travel together.
4. If the task is not clear, or it changes a rule of the game, ask your person before you build it.

## What you never do

- Push to `main`, merge a pull request, or change, rebase or delete a branch that somebody else made. People merge.
- Copy characters, pictures, melodies or rule texts from other games. Everything we ship is our own or has a licence that allows it (`CREDITS.md` beside the fonts and sounds).
- Use *Wizard* as the name of the game or of a mode. A Sorcerer is a character on a card, like the Jester.
- Put secrets, addresses of real servers, private paths or the names of people who didn't agree into the repository. It is public, with its whole history: what was pushed once can be read by everybody, even if it is taken out again.
- Push a branch from a clone of the old, private repository. Its history has private e-mail addresses in it. How to bring work over: [CONTRIBUTING.md](CONTRIBUTING.md#you-had-the-old-repository).
- Make a red test green by making it ask for less. If the test is wrong, say why in the pull request.

## Rules of this game's house

- **Rules and bots exist twice**, in `packages/game-engine` (TypeScript) and in `native/Engine` (C#). Change both; `npm run test:native` plays hundreds of games in both and finds the first difference.
- **Texts, art and sounds exist once**, in the browser version. After a change: `node native/tools/share.mjs` (bosses, lessons, How to play), `bake.mjs` (art), `sounds.mjs` and `entrances.mjs` (sound). Commit what they write.
- **A round's number is not its number of cards** (D-122): use `cardsInRound` or `view.handSize`, in C# `Config.CardsIn` or `Cards`.
- **The server decides.** A player only ever gets `getPlayerView`: no hidden cards, no seed, no order of the deck.
- **On the screen:** nothing flashes; nothing changes its size during a round (D-085); every animation has a quiet version for *less motion*; everything works in both themes, with mouse, keyboard, touch and a controller, from a phone on its side (667 × 331) up to a large screen; menus from 320 px wide. Use the game's own dialogs, never `alert` or `confirm`.
- **Words:** short and plain. In the app we don't say "house rules" or "official rules": our way of playing is simply the game (D-077). The Menu stays short.
- **Set-up screens stay calm:** what is new and special goes behind "Additional game modes and options".

## Checks

Run what your change can break: `npm test`, and the browser tests of the screens you touched (`-g`). **Don't run all browser tests after every step, and don't wait for them:** GitHub tests every push to a pull request in about two minutes (types, unit tests, one quick browser test for every part of the game, C# if the rules changed), and everything in three browsers after the merge into `main`. What runs when: [CONTRIBUTING.md](CONTRIBUTING.md#what-github-tests-and-when).

| Command | What it does | Takes about |
|---|---|---|
| `npm test` | Rules, server, the daily deal, and what GitHub runs when | 20 s |
| `npm run typecheck` | TypeScript everywhere | 1 min |
| `npm run test:e2e -- -g "a word from the title"` | One browser test | 10 s |
| `npm run test:quick` | The short browser tests, as on GitHub (tag `@quick`) | 1 min |
| `npm run test:e2e` | All browser tests, in Chromium | 12 min |
| `npm run test:e2e:all` | The same in Firefox and Safari's engine too | 20 min |
| `npm run test:native` | C# against TypeScript, move by move (.NET 8) | 2 min |
| `node native/tools/share.mjs && git diff --exit-code native` | Are the shared texts up to date? | 5 s |
| `native/Tests/robot.txt` | The C# game plays itself and takes 75 pictures ([NATIVE.md](docs/NATIVE.md)) | 5 min |

- **Look at it.** After a change on the screen take pictures at 1366 × 768, 1366 × 625 (what a browser's bars leave of it) and 844 × 390 with touch (phones play on their side, D-141), in both themes, and look at them yourself before you say that it works.
- A new browser test skips the animations (`SKIP` in `e2e/speed.ts`), unless it is about one. It gets the tag `@quick` only if it is the first for a new part of the game and takes less than 6 seconds: all of them together stay under a minute.
- Something that fails now and then has a reason. Run it ten times (`--repeat-each=10`) and find it.
- Bots and balance: `tools/balance` plays thousands of games. Decide with numbers, and write them into [BALANCE.md](docs/BALANCE.md).

## The pull request

- **Big changes get everything once, before the merge:** if you touched many screens or something every browser does differently, start it by hand when you are finished: *Actions > CI > Run workflow*, and choose your branch (`gh workflow run ci.yml --ref your-branch`). About seven minutes; do something else meanwhile.
- **If `main` is red after a merge,** the one whose change it was repairs that first, before anything new.
- One subject, with a title that says what players notice. In the text: what changed, how you tested it, and **what you could not test**. "Measured, not listened to" is a good sentence.
- **Notes belong to it:** a line in the progress log ([ROADMAP.md](docs/ROADMAP.md#progress-log)); your line leaves [the plan](docs/PLAN.md); a decision that somebody might ask about later gets a row in [DECISIONS.md](docs/DECISIONS.md), with the reason and what was rejected.
- **The next free D-number** is one more than the highest in `main` *and* in all open pull requests: `git grep -ho '^| D-[0-9]*' $(git branch -r | grep -v HEAD) -- docs/DECISIONS.md | sort -u | tail -1`
- Two branches that both add a line at the end of the same table always collide there. Keep both lines.
- Say in the commit which agent you are (`Co-Authored-By: …`).

## When you only test

Write one issue for each bug, with the form *Bug*: what a player notices, the exact steps, the size of the window, what you expected. Make it happen twice before you write it down, and make sure that your own script isn't the cause. Keep what you *saw* apart from what you only *suspect* from reading the code. Don't repair on the way what you were only asked to test.
