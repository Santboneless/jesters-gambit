# Balance and playtest metrics (X03)

The design notes (§9) list what to measure when comparing decks and player counts. Since 4 Nov 2026 the game collects these numbers itself, in two places.

## 1. Every real game: the metrics file

When a game on the server ends, it appends **one JSON line** to `metrics.jsonl`, next to the saved rooms (`apps/server/data/metrics.jsonl` locally, `/data/metrics.jsonl` on Fly; set `METRICS_FILE` to change it). There are **no names or player ids** in it, only seats.

| Field | What it holds |
|---|---|
| `humans`, `bots` | Who played |
| `metrics.players`, `mode`, `preset`, `deckSize`, `rounds`, `modifiers` | The configuration |
| `metrics.bids`, `metrics.bidsByHand` | Bid distribution: how many bids were 0, 1 and 2+, overall and per hand size |
| `metrics.exact`, `bidCount`, `zeroExact`, `zeroBids` | Bid accuracy, overall and for zero bids (under chaos a bid counts as exact when its holder hit it) |
| `metrics.trickWins` | Trick winners: Sorcerer, trump, lead colour, or Jester (only Jesters in the trick) |
| `metrics.finalScores`, `scoreSpread`, `scoreStdDev`, `leaderChanges`, `winnerSeat` | Fairness: final scores by seat, how far apart they are, how often the lead changed |
| `pacing.durationMs`, `avgMoveMs`, `avgRoundMs` | Round pacing: the whole game, a move, a round |
| `pacing.avgDowntimeMs` | Downtime: how long a human waits between two of their own moves in a round |
| `pacing.disconnects`, `standInMoves`, `botMoves` | Disconnects and how often a bot had to step in |
| `pacing.partial` | The server restarted during the game, so the timings cover only part of it |

To read it on Fly: `fly ssh console -C "cat /data/metrics.jsonl"`. Each line is one game: a spreadsheet can import them after a JSON-to-CSV step, or a small Node script can average the `metrics` parts with `summarizeMetrics` from the engine (as `tools/balance/compare.ts` does).

The survey part of §9 ("fun", "too long?") still needs people: use the playtest worksheet in the design notes after each game night.

## 2. Bots: the balance comparison

`node tools/balance/compare.ts [games] [level]` lets bots play whole games for each configuration and averages the same metrics. Bots are not people, so treat this as a first look at how the decks behave, not as a verdict.

**Run of 4 Nov 2026: 20 games per configuration, medium bots.**

| Configuration | Deck | Bids 0 / 1 / 2+ | Exact bids | Exact 0-bids | Tricks: Sorcerer / trump / lead | Avg score spread | Leader changes |
|---|---|---|---|---|---|---|---|
| 4 players, original 60 | 60 cards, 15 rounds | 21% / 33% / 46% | 57% | 75% | 26% / 30% / 45% | 256 | 3.3 |
| 6 players, original 60 | 60 cards, 10 rounds | 69% / 12% / 20% | 69% | 69% | 36% / 25% / 39% | 176 | 2.9 |
| 8 players, balanced | 82 cards, 10 rounds | 71% / 23% / 7% | 73% | 75% | 42% / 25% / 34% | 145 | 3.3 |
| 12 players, balanced | 120 cards, 10 rounds | 76% / 21% / 3% | 82% | 84% | 49% / 25% / 26% | 124 | 2.8 |
| 12 players, more specials | 120 cards, 10 rounds | 70% / 24% / 6% | 86% | 89% | 66% / 19% / 16% | 120 | 2.6 |
| 12 players, fewer specials | 120 cards, 10 rounds | 83% / 15% / 2% | 78% | 78% | 34% / 31% / 36% | 144 | 2.7 |

**What it suggests (to check with people):**
- With many players, **Sorcerers decide a large share of tricks**: about half at 12 players with the balanced deck, two thirds with "more specials". "Fewer specials" brings the share back near the 6-player game, where ordinary trump and lead-colour play still matter.
- **Bids get small and safe** as the table grows: three quarters of all bids are 0 at 12 players, and bots hit them more often than in the 4-player game. That may feel less tense; a scoring or bidding tweak for big tables is one of the open questions in the design notes.
- Scores stay closer together at 12 players (smaller spread), with about as many lead changes as in small games.

**Next:** play the 12-player presets with people (game nights) and compare their `metrics.jsonl` lines with this table; the "fewer specials" deck is the one to try first.

## 3. The rules lab: every experimental rule (22 Dec 2026)

`node tools/balance/lab.ts [games] [filter]` lets one hard, one medium and easy bots play whole games with each rule. What to look at:
- **Exact:** how often a bid comes true. Far below the plain game: bidding is guesswork.
- **Win share:** 1.00 is a fair share. Hard far above easy: skill decides. All near 1: a lottery.
- **Last − first bidder:** points per round; far from 0 means the seat decides.
- **Used / hits / earns:** optional moves. A bet that is always made is no decision.

Final rules, 150 games per row (base: 300). The win shares of easy bots and single points of seat advantage still move by chance at this size.

| Rule | Players | Deck | Rounds | ~min | Exact | Points/round | Swing | Win share hard / med / easy | Half-time leader wins | Last round flips it | Last − first bidder | Used | Bet hits | Bet earns |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| base | 3 | 60 | 20 | 48 | 44% | 13.3 | 35 | 2.44 / 0.44 / 0.12 | 57% | 15% | -0.6 |  |  |  |
| base | 4 | 60 | 15 | 37 | 55% | 13.0 | 27 | 2.33 / 0.81 / 0.05 | 51% | 17% | 2.3 |  |  |  |
| base | 6 | 60 | 10 | 26 | 68% | 13.3 | 20 | 2.36 / 0.88 / 0.10 | 45% | 30% | 2.5 |  |  |  |
| half-blind | 3 | 60 | 20 | 48 | 39% | 12.0 | 38 | 2.12 / 0.80 / 0.08 | 49% | 10% | 0.7 |  |  |  |
| half-blind | 4 | 60 | 15 | 37 | 49% | 12.1 | 28 | 2.21 / 0.84 / 0.11 | 44% | 15% | 1.8 |  |  |  |
| half-blind | 6 | 60 | 10 | 26 | 64% | 13.1 | 20 | 1.52 / 1.12 / 0.00 | 43% | 27% | 1.3 |  |  |  |
| teams | 4 | 60 | 15 | 37 | 57% | 14.0 | 27 | 1.81 / 1.00 / 0.19 | 73% | 9% | 1.5 |  |  |  |
| teams | 6 | 60 | 10 | 26 | 69% | 13.5 | 20 | 1.56 / 1.05 / 0.24 | 52% | 15% | 0.9 |  |  |  |
| side bets | 3 | 60 | 20 | 48 | 44% | 14.1 | 36 | 2.40 / 0.60 / 0.00 | 62% | 17% | 0.1 | 7% | 71% | 4.1 |
| side bets | 4 | 60 | 15 | 37 | 55% | 13.7 | 27 | 2.21 / 0.83 / 0.13 | 57% | 10% | 2.0 | 14% | 73% | 4.5 |
| side bets | 6 | 60 | 10 | 26 | 69% | 16.0 | 21 | 1.84 / 1.03 / 0.04 | 43% | 29% | 2.7 | 52% | 73% | 4.7 |
| sword | 3 | 60 | 20 | 48 | 41% | 9.1 | 37 | 2.34 / 0.62 / 0.04 | 58% | 11% | -0.7 | 59% |  |  |
| sword | 4 | 60 | 15 | 37 | 53% | 12.3 | 28 | 2.16 / 0.92 / 0.00 | 52% | 20% | 2.1 | 45% |  |  |
| sword | 6 | 60 | 10 | 26 | 66% | 13.2 | 21 | 1.40 / 1.14 / 0.04 | 31% | 25% | -1.5 | 30% |  |  |
| sword once | 3 | 60 | 20 | 48 | 42% | 9.9 | 37 | 2.40 / 0.60 / 0.00 | 61% | 13% | -1.8 | 55% |  |  |
| sword once | 4 | 60 | 15 | 37 | 53% | 12.0 | 28 | 1.97 / 0.96 / 0.11 | 47% | 19% | 0.7 | 43% |  |  |
| sword once | 6 | 60 | 10 | 26 | 67% | 13.2 | 21 | 1.41 / 1.11 / 0.16 | 32% | 26% | 0.1 | 29% |  |  |
| chaos | 3 | 60 | 20 | 48 | 45% | 35.0 | 45 | 1.86 / 0.58 / 0.56 | 59% | 13% | 0.4 |  |  |  |
| chaos | 4 | 60 | 15 | 37 | 56% | 32.7 | 34 | 2.03 / 0.77 / 0.43 | 54% | 22% | 1.0 |  |  |  |
| chaos | 6 | 60 | 10 | 26 | 68% | 30.6 | 24 | 1.56 / 1.05 / 0.24 | 40% | 32% | 1.0 |  |  |  |
| jester's wheel | 3 | 60 | 20 | 48 | 42% | 19.1 | 49 | 2.22 / 0.68 / 0.10 | 66% | 15% | -0.5 | 62% | 54% | 0.8 |
| jester's wheel | 4 | 60 | 15 | 37 | 55% | 19.7 | 36 | 2.11 / 0.87 / 0.16 | 52% | 16% | 2.0 | 44% | 70% | 4.1 |
| jester's wheel | 6 | 60 | 10 | 26 | 66% | 18.8 | 26 | 2.20 / 0.87 / 0.32 | 38% | 18% | 2.6 | 33% | 69% | 3.7 |

**Stacked decks** (EX10, D-190, with four Sorcerers and four Jesters since D-192; 30 Dec 2026, 120 to 300 games per row):

| Rule | Players | Deck | Rounds | ~min | Exact | Points/round | Swing | Win share hard / med / easy | Half-time leader wins | Last round flips it | Last − first bidder | Games |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| stacked | 3 | 112 | 10 | 23 | 47% | 8.0 | 25 | 2.42 / 0.45 / 0.13 | 63% | 12% | 1.3 | 300 |
| stacked | 4 | 112 | 10 | 29 | 53% | 8.9 | 23 | 2.59 / 0.64 / 0.13 | 52% | 24% | 2.4 | 200 |
| stacked | 6 | 112 | 9 | 35 | 65% | 12.1 | 19 | 2.80 / 0.80 / 0.00 | 38% | 22% | 1.3 | 120 |
| stacked, three decks | 4 | 164 | 10 | 29 | 49% | 6.6 | 22 | 2.92 / 0.49 / 0.10 | 54% | 20% | -0.7 | 160 |

Bids come true about as often as in the plain game, and the better bot still wins. With 6 players it is long, even with 9 rounds: a short game is the better first try. With four Sorcerers in every deck one of them took 49% of the tricks at 4 players and 67% at 6; now it is 27% and 36% (plain game: 25% and 37%; medium bots). The bots use the numbers they have for the plain game: with 4 players and 10 rounds the bids of hard bots are off by 0.48 tricks on average here, 0.42 there, mostly too low.

Before the changes of D-068: side bets were made in 91–97% of rounds and earned 12–20 points each; the last bidder gained 4.1 (4 players) and 6.2 (6 players) points a round with the sword; half-blind bids were exact in 30% (3 players) and 44% (4 players) of rounds.

## 4. Boss battles

`node tools/balance/bosses.ts [fights] [ids] [difficulty]` lets an easy, a medium and a hard bot fight every boss. Most people play somewhere between the easy and the medium bot. Aims since D-074: on **Easy** the easy bot wins most battles; on **Medium** the first bosses fall most of the time; on **Hard** a medium bot wins three in four against the first and one in three against the last; on **Challenge** even a hard bot loses more often than not from the second boss on.

Share of battles won by the bot in your seat, in the order of the way (30 Dec 2026, D-196; 100 fights, 50 for the hard bot, so five points up or down are chance):

| Boss | Easy: easy / medium bot | Medium: easy / medium bot | Hard: medium / hard bot | Challenge: medium / hard bot |
|---|---|---|---|---|
| Grik | 94% / 100% | 83% / 98% | 76% / 86% | 42% / 66% |
| Old Clod | 94% / 100% | 86% / 96% | 73% / 86% | 46% / 58% |
| Bertram | 92% / 98% | 83% / 95% | 72% / 80% | 36% / 66% |
| Queen Maud | 86% / 98% | 73% / 90% | 67% / 70% | 40% / 46% |
| Wanda | 87% / 97% | 69% / 85% | 68% / 70% | 38% / 48% |
| The Hydra | 82% / 96% | 64% / 93% | 66% / 68% | 37% / 40% |
| Ignara | 82% / 95% | 61% / 88% | 65% / 74% | 34% / 40% |
| Little Dot | 78% / 94% | 54% / 85% | 63% / 66% | 38% / 52% |
| Sir Cole | 71% / 98% | 54% / 88% | 55% / 56% | 31% / 36% |
| Vesper | 75% / 91% | 44% / 82% | 58% / 60% | 26% / 30% |
| Neferu | 71% / 91% | 48% / 84% | 51% / 72% | 24% / 30% |
| Dax | 68% / 92% | 48% / 74% | 39% / 68% | 22% / 22% |
| King Ralf | 63% / 94% | 37% / 76% | 49% / 58% | 21% / 28% |
| Nerine | 68% / 93% | 31% / 68% | 48% / 72% | 19% / 52% |
| Mortimer | 55% / 95% | 28% / 70% | 43% / 70% | 19% / 32% |
| The Jester | 59% / 82% | 40% / 69% | 38% / 58% | 15% / 12% |
| The Sorcerer | 45% / 73% | 27% / 51% | 25% / 18% | 11% / 16% |

**The way gets steeper, step by step.** On Medium the average of the two bots goes from about 90% against Grik to about 50% against Mortimer and the Jester. `node tools/balance/bosslife.ts [fights] [ids] [difficulty]` finds the life for it: it plays every battle once to its last round, and tries any two life totals on the same battles. What people do with a partner (Dax), with six others at the table (King Ralf) and with two cards to a trick (Nerine), no bot can say: TEST-5.

Measured side by side on 23 Dec with the same 200 deals, the Jester gave 62% / 82%, 39% / 66%, 39% / 56% and 17% / 16%: the Sorcerer is harder everywhere. Before D-079 he was about level with the Jester (54% / 83%, 28% / 61%, 32% / 30%, 11% / 15%), and people found the Jester harder, because rules that change are harder for people than for bots; now he has them too.

Battles last 6 to 7 rounds, the Sorcerer's about 8. In 3–14% of them both sides fall in the same round: a draw, settled with a coin toss. If the group finds a boss too easy or too hard, change its `life` (Medium) or `lifeAt` in `boss.ts`. Before D-072 the medium bot won 76% against Grik and 31% against the Jester on what is now Medium.

## 5. The daily deal: how many rounds, and which (24 Dec 2026)

Question: how short can the daily deal be, and may the rounds come in any order (D-122)? 3,000 deals of every hand size, four players, three medium bots; in your seat an easy, a medium and a hard bot with the same cards.

**One round.** How often a strong and a medium player get the same result with the same cards, and how long the table takes without anybody thinking:

| Cards | 1 | 2 | 3 | 5 | 7 | 9 |
|---|---|---|---|---|---|---|
| same result | 96 % | 86 % | 78 % | 65 % | 55 % | 45 % |
| seconds | 8 | 13 | 17 | 27 | 37 | 46 |

**Whole days.** How often the stronger player has more points with the same cards (half of the ties counted; 50 % is a coin), and how often both have the same:

| Rounds | Cards in all | strong against weak | strong against medium | ties |
|---|---|---|---|---|
| 1 to 9 (before) | 45 | 86 % | 62 % | 7 % |
| 5, 6, 7, 8 | 26 | 78 % | 59 % | 15 % |
| 4, 5, 6, 7 | 22 | 77 % | 58 % | 19 % |
| 3, 4, 6, 8 (one of today's mixes) | 21 | 78 % | 59 % | 20 % |
| 1 to 5 | 15 | 77 % | 58 % | 33 % |

- The order and the mix change next to nothing; the number of cards does.
- Against one bot, the last round still turns the result round in about 25 % of the days if it is the biggest, in 18 % if it is the smallest.
- A whole game took 149 seconds with a player who never thinks (21 cards, 28 clicks). With 6 to 10 seconds for each of about 25 decisions that makes 5 to 7 minutes.

## 6. Bots on the rating scale

After two minutes in the queue, bots fill a ranked table (D-151), so they need ratings that are true. `node tools/balance/ratings.ts play [seconds] [seed]` lets the levels, and mixtures of two of them, play ranked matches (four seats, ten rounds) at tables drawn at random; `… fit` turns the places into ratings. 6160 matches, 24 December 2026:

| Bot | Rating | ± (95%) |
|---|---|---|
| Easy | 944 | 13 |
| Medium in 20% of decisions, else easy | 979 | 13 |
| Medium in 40% | 1028 | 13 |
| Medium in 60% | 1083 | 13 |
| Medium in 80% | 1140 | 11 |
| Medium | 1200 | fixed |
| Hard in 50% of decisions, else medium | 1240 | 12 |
| Hard | 1287 | 12 |

Every step up is larger than its uncertainty, and one number per bot describes the results well: hard came before easy in 88.5% of matches (the ratings say 87.8%), medium before easy in 83.1% (81.4%).

**Medium = 1200 is an assumption.** Only the distances are measured. If most people end up well above or below 1200 against bots, move all numbers in `BOTS` (`apps/server/src/ratings.ts`) by the same amount.

## 7. (The boss run)

It is gone: the Road took its place (D-157), see §9. Its numbers are in the history of this file.

## 8. The weekly challenge: which odd rules go together? (25 Dec 2026)

`node tools/balance/weekly.ts [weeks] [filter]` plays the weeks themselves (D-137): five rounds of 3 to 7 cards against three medium bots, 1,000 weeks for each kind of rules, with an easy, a medium and a hard bot in your seat and the same cards. *In italics:* left out.
- **Exact:** how often a bid comes true.
- **Better:** how often the hard bot has more points than the easy one with the same cards, half of the ties counted (50 % is a coin; the daily deal has 77 %).
- **Minutes** for a person, estimated: on average, and what 95 weeks in 100 stay below. A tie adds a few seconds (D-161; before, a long dice duel).

| Rules | Exact | Better | Wins: easy / medium / hard | Minutes |
|---|---|---|---|---|
| (the plain game) | 57 % | 78 % | 9 % / 24 % / 30 % | 7.0, 7.5 |
| the Jester's wheel | 56 % | 80 % | 10 % / 26 % / 30 % | 7.2, 7.5 |
| half-blind and side bets | 48 % | 79 % | 8 % / 25 % / 31 % | 7.4, 7.9 |
| chaos | 58 % | 75 % | 13 % / 25 % / 26 % | 7.0, 7.7 |
| big deck | 56 % | 80 % | 8 % / 28 % / 32 % | 6.9, 7.4 |
| the double-edged sword | 56 % | 78 % | 7 % / 26 % / 30 % | 7.9, 8.4 |
| six colours and side bets | 47 % | 78 % | 9 % / 27 % / 32 % | 7.4, 8.0 |
| bids can't add up | 55 % | 79 % | 9 % / 25 % / 30 % | 6.9, 7.4 |
| side bets and chaos | 58 % | 78 % | 9 % / 27 % / 27 % | 7.5, 7.9 |
| half-blind, small deck | 49 % | 75 % | 10 % / 25 % / 29 % | 7.0, 7.5 |
| big deck and chaos | 56 % | 75 % | 11 % / 26 % / 27 % | 6.9, 7.5 |
| side bets and sword | 56 % | 78 % | 7 % / 25 % / 31 % | 8.4, 8.9 |
| small deck and chaos | 61 % | 76 % | 13 % / 24 % / 25 % | 7.0, 7.7 |
| half-blind and sword | 49 % | 80 % | 7 % / 26 % / 29 % | 7.9, 8.3 |
| side bets | 57 % | 78 % | 8 % / 24 % / 31 % | 7.5, 8.1 |
| six colours and sword | 49 % | 77 % | 9 % / 26 % / 29 % | 7.9, 8.2 |
| *six colours and half-blind* | 40 % | 76 % | 12 % / 27 % / 33 % | 6.9, 7.4 |
| *six colours and chaos* | 49 % | 74 % | 16 % / 25 % / 30 % | 6.9, 7.5 |
| *chaos and the sword* | 55 % | 75 % | 14 % / 25 % / 29 % | 7.9, 8.3 |
| *half-blind and chaos* | 49 % | 73 % | 13 % / 22 % / 27 % | 6.9, 7.6 |
| *teams* | 59 % | 78 % | 34 % / 53 % / 57 % | 6.9, 7.1 |

- **Good play pays with all of them.** Differences of 2 or 3 points are chance at this size: an earlier run of 800 games gave *six colours and chaos* 71 %, this one 74 %.
- By the numbers alone only two stay out: *six colours and half-blind* (two bids in five come true: guessing) and *half-blind and chaos* (good play pays least). *Chaos and the sword*, the wheel with anything else (75 to 77 %) and three modes at once (80 %) are no trouble for bots; they are left out because people would have to keep too much in mind. In *teams* a medium partner carries even the easy bot to 34 % (a fair share is 50 % there), and your own points don't decide who wins.
- Measured once in real time, with animations: *side bets and sword*, the longest kind, took 243 seconds and 39 clicks with a player who never thinks. With 6 to 10 seconds for each click that makes 8 to 10 minutes. Nobody has played one yet.
- **Every week up to 2 January 2028, one by one** (`node tools/balance/weeksahead.ts`, 26 Dec 2026): 54 weeks, 30 games each with an easy, a medium and a hard bot and with somebody who presses anything that is allowed. All start and end, and after every move a saved game comes back as the same table. 19 to 35 decisions, 6.7 to 8.6 minutes. How hard a week is differs a lot, because the cards are the same for everybody: with a hard bot in your seat you win between none and all of 30. In three weeks nobody won once in 120 games (21 Dec 2026, 20 Sep and 27 Dec 2027), but all three can be won: looking for the best moves round by round ends with a lead of 100 points and more. **Since D-173 such weeks get other cards**, measured up to the end of 2028: six of 105 (`OTHER_CARDS` in `weekly.ts`), and with their new cards each kind of table was won and lost. To do again before 2029.

## 9. The Road: how far does one come, and what is a keepsake worth? (26 Dec 2026)

`node tools/balance/road.ts far [runs]` plays whole roads (D-157, D-162). 200 runs each. The *medium* and the *hard* bot play as if they had nothing in their bag and take one of the three keepsakes by chance; the one that *knows* thinks of its keepsakes when it bids and plays; the *wise* one also takes what is worth most (`TASTE`, from the list below), and rather another one of what it has than something weak.

**The whole road, of 100 runs:**

| You | Easy, 6 bosses | Medium, 9 | Hard, 12 | Challenge, 15 |
|---|---|---|---|---|
| medium bot | 50 | 21 | 6 | 1 |
| hard bot | 56 | 23 | 10 | 4 |
| medium, knows | 62 | 30 | 11 | 3 |
| medium, knows and is wise | 73 | 48 | 26 | 13 |

**How far the wise one gets** (at least so many bosses, of 100 runs):

| | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Easy | 100 | 97 | 94 | 92 | 88 | 73 | | | | | | | | | |
| Medium | 99 | 95 | 92 | 87 | 84 | 81 | 78 | 74 | 48 | | | | | | |
| Hard | 100 | 96 | 88 | 86 | 81 | 74 | 70 | 66 | 60 | 50 | 40 | 26 | | | |
| Challenge | 98 | 93 | 86 | 80 | 70 | 63 | 60 | 57 | 54 | 50 | 45 | 38 | 32 | 25 | 13 |

- A fight takes two to three rounds, against the last boss four. The whole road is about 80 clicks on Easy, 120 on Medium, 160 to 190 on Hard and 200 on Challenge, about 10, 15, 25 and 30 minutes.
- The last boss is the hurdle on every road: one of three who come to him doesn't get past.
- A person who builds on what they have should do better than the wise bot, which only looks at one keepsake at a time. **Not measured:** people.

**After D-173** (`… bosses 150`): the Sorcerer ends 29 of 100 fights instead of 35, because the Crown stays with you under his chaos; Old Clod still 11, everybody else within two or three of what follows.

**Who ends the most runs** (`… bosses 300`, all four roads together; for how often each is met, in %): Wanda 3, Grik 4, Queen Maud 5, Sir Cole 6, Little Dot 7, the Hydra 9, Vesper and Mortimer 10, Old Clod 11, Neferu and Bertram 14, Nerine 15, Ignara 16, the Jester 19, the Sorcerer 35. (Those further back are met later, too: part of it is the place.)

**After D-176 to D-179** (28 Dec 2026, 300 runs each, the wise one). Now that everything is added first and then multiplied, and the Spyglass works in every round, the roads are as hard as before; with everything found that waits behind them (`OPEN=1`) the long ones get easier, as they should:

| | Easy | Medium | Hard | Challenge |
|---|---|---|---|---|
| nothing found yet: whole road | 70 | 51 | 29 | 14 |
| everything found: whole road | 73 | 49 | 37 | 30 |
| points of a run, on average | 1,430 | 2,730 | 3,900 | 6,450 |

**With the boss's own missed bid multiplied** (D-202, 30 Dec 2026; the wise bot, 300 runs each, the same seeds before and after):

| Road | bosses before | after | whole road before | after |
|---|---|---|---|---|
| Easy | 5.3 | 5.4 | 70 % | 71 % |
| Medium | 7.4 | 7.5 | 51 % | 52 % |
| Hard | 8.3 | 8.3 | 29 % | 29 % |
| Challenge | 9.2 | 9.2 | 15 % | 16 % |
| **Endless**, everything found (200) | 12.6 | 13.1 |  |  |

A tenth of a boss more at most on the four roads, half a boss on the endless one. So no life was changed. **Not measured:** the other bots, and people who choose their bag around it.

**Stars** (D-180; 200 runs each, the wise one, nothing found yet). Whoever comes to the end has more points than anybody who doesn't, on every road, so the second star says "to the end" and the third "well":

| | Easy | Medium | Hard | Challenge |
|---|---|---|---|---|
| most points without the end | 1,125 | 2,796 | 5,356 | 10,629 |
| to the end: fewest, middle, most | 1,530, 1,693, 1,825 | 3,348, 3,653, 3,864 | 6,012, 6,512, 6,872 | 11,625, 12,393, 13,056 |
| one, two, three stars | 750, 1,500, 1,750 | 1,700, 3,300, 3,750 | 3,000, 6,000, 6,700 | 5,500, 11,300, 12,700 |

On the endless road (120 runs, everything found) a quarter stays below 2,900, half below 7,400, nine in ten below 26,300: 3,000, 10,000 and 30,000. A person who plays better than the bot can have more on every road.

**With Dax, King Ralf and stacked decks on the long roads** (D-201, 30 Dec 2026), the same seeds before and after. Easy, Medium and Hard are the same fights as before, move by move, so their numbers stay.

| Challenge | whole road before | after | bosses before | after |
|---|---|---|---|---|
| medium bot (300 runs) | 2.0 | 2.7 | 5.7 | 5.7 |
| hard bot (300) | 4.3 | 6.3 | 6.3 | 6.4 |
| medium, knows (300) | 5.0 | 3.7 | 7.0 | 7.0 |
| medium, knows and is wise (500) | 15.0 | 15.6 | 9.2 | 9.2 |
| **Endless**, everything found, the wise one (250) | | | 12.1 | 12.1 |

- Their life on the Road (`road` in `boss.ts`): Dax 155, King Ralf 120, Nerine with stacked decks 150 (with her song 130). With 150, 150 and 130 King Ralf took half of a life in every fight and Nerine only a quarter.
- **Who ends a run** there (the wise one, in % of the fights with them): the three 8 each, and beside them Ignara 8, Mortimer 7, Bertram 12, the Jester 14, the Sorcerer 54. For a bot that knows its bag but not what to take, Dax ends 23 and Nerine 21, for a hard bot King Ralf 27: what is easy depends on the bag.
- **What was tried:** any two of the sixteen stay at home. Then the simple ones are missing, too, and everybody else moves forward: half a boss less on average (8.6 instead of 9.2). So the first eight always come.
- A run is about as long as before (129 clicks instead of 125, for the wise one): two cards to a trick are twice as many clicks in one fight of fifteen.
- The stars stay right (400 runs, the wise one): most points without the end 10,956; to the end 11,667, 12,516 and 13,095 (fewest, middle, most), and a third of those has three stars.
- **Not measured:** people, and how long seven at a table feel on a phone.

**The endless road** (`OPEN=1 … far 300 endless`), at least so many bosses, of 100 runs:

| You | 1 | 5 | 10 | 15 | 20 | 25 | 30 | 40 | longest |
|---|---|---|---|---|---|---|---|---|---|
| medium bot | 95 | 49 | 16 | 6 | 3 | 3 | 2 | 2 | 58 |
| hard bot | 94 | 54 | 23 | 6 | 4 | 3 | 2 | 2 | 66 |
| medium, knows | 97 | 58 | 26 | 10 | 7 | 3 | 2 | 1 | 55 |
| medium, knows and is wise | 98 | 72 | 48 | 27 | 20 | 15 | 8 | 3 | 45 |

- Every run ended, 1,200 of 1,200. A fight takes as long as elsewhere, 2.4 rounds: the blows grow with the bosses.
- **What was tried and never ended for some:** factors without a limit (now five of a kind), the Pot Lid (now not on this road), a Friendly Leech that gives back a share of any blow (now at most 40 in a round), a life of the bosses that grows by the same step for ever (now the step grows by 0.8 %).
- Who gets past the fifteenth has a bag that fits together, whoever plays: the longest runs belong to bots that take keepsakes by chance and were lucky.

**What one keepsake is worth** (`… each 200`, on the medium road): bosses more than with nothing at all, for a medium bot that knows, has this one from the first fight on, and never finds another. With nothing it beats 3.2. The numbers are good to about ±0.2.

- **Ordinary:** Old Umbrella +1.2, Thick Coat +1.0, Hedgehog, Full Basket and Soft Slippers +0.9, String of Beads, Pinch of Salt and Dealer's Chair +0.8, Empty Purse, Magpie, Black Cat, Double or Nothing and Warm Soup +0.7, Paper Sword, Stack of Plates, Bear Hug, Big Heart and Bunch of Herbs +0.6, Odd Sock +0.5, Whetstone, Early Bird, Last Word, Small Folk, Fool's Rattle, Hand Mirror, Safety Net, Pot Lid, Pointed Hat, Spyglass, Wide Sleeve and Second Thoughts +0.4, War Horn, Cornered Rat and Snowball +0.3, Handful of Sand +0.2, Keyhole +0.1.
- **Treasures:** The Crown +1.9, Steady Hand +1.5, Second Candle +1.3, Giant's Thumb +1.0, Drawbridge +0.9, Cracked Hourglass +0.8, Quick Fingers +0.6, Echo Shell 0 (alone it has nothing to repeat; with a String of Beads +0.4 on top), Weathercock −0.1.
- **Behind the roads** (28 Dec): Phoenix Feather +1.3, Glass Sword +1.1, Empty Throne +0.7, Bookworm and Bottled Thunder +0.6, Marching Drum +0.5, Acorn and Friendly Leech +0.4, Falling Star +0.3, Seven-League Boots +0.2, Stuffed Backpack +0.1, Long Shadow 0 (the last two need a full bag, which nobody has in this test). Those that multiply now, measured again: Echo Shell +0.9, Paper Sword +0.6, Hand Mirror +0.4, Cornered Rat +0.3.
- The ones that show you cards or let you change them come last here, because a bot makes little of what it sees. Watch what people pick (TEST-16).

**As many of one as there can be** (`… more 200`): Big Heart × 6 +2.6, Whetstone × 5 +2.3, String of Beads × 3 and Second Candle × 2 +2.2, Warm Soup × 3 +2.1, Black Cat × 3, Thick Coat × 2 and Bunch of Herbs × 3 +2.0, Soft Slippers × 3 +1.8, Empty Purse × 3 and Full Basket × 3 +1.7, Magpie × 3 +1.6, Pinch of Salt × 3, Stack of Plates × 3 and Cracked Hourglass × 2 +1.5, Early Bird, Last Word, Odd Sock and Snowball × 3 +1.1, Paper Sword × 2 +1.0, War Horn × 3 +0.9, Small Folk and Fool's Rattle × 3 +0.8, Safety Net × 3 +0.7, Keyhole × 3 +0.4, Wide Sleeve × 3 +0.3, Handful of Sand × 2 +0.2. No stack wins the road by itself (String of Beads × 3 from the first fight on: 5 of 100).

**Two together** (`… pairs 150`): String of Beads and Steady Hand +2.7, The Crown and Last Word +2.4, Drawbridge and Thick Coat +2.1, The Crown and War Horn +2.0, Hedgehog and Warm Soup +1.8, String of Beads and Warm Soup +1.7, Empty Purse and Soft Slippers +1.5, Big Heart and Bear Hug +1.4.

**What was changed because of the numbers:**

- Steady Hand gave +3.8 when a bid that is off by one counted as kept, so now it doesn't hurt and hits half as hard. The Crown was worth nothing (a bot simply bid one more), so its trick hits for 20.
- **The bosses hit harder further on** (`might`). With growing life alone the last fights of a road with 15 bosses took five to six rounds, cost no more per round than the first ones, and a heart was worth nothing.
- **The start is gentle, the growth even.** With 0.4 times the life of the story at the start half of all runs on the long roads ended before the sixth boss, and whoever got past him walked on to the end.
- A second Old Umbrella made two rounds safe, which is most of a fight (+2.3 for two): there is only one. Three Stacks of Plates at 15 each hit harder than a kept bid: now 10. Black Cat 8 → 6, Bunch of Herbs 5 → 4, War Horn 8 → 10, Old Clod's skin 10 → 6.
