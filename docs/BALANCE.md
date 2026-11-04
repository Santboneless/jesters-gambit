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
| `metrics.trickWins` | Trick winners: Wizard, trump, lead colour, or Jester (only Jesters in the trick) |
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

| Configuration | Deck | Bids 0 / 1 / 2+ | Exact bids | Exact 0-bids | Tricks: Wizard / trump / lead | Avg score spread | Leader changes |
|---|---|---|---|---|---|---|---|
| 4 players, original 60 | 60 cards, 15 rounds | 21% / 33% / 46% | 57% | 75% | 26% / 30% / 45% | 256 | 3.3 |
| 6 players, original 60 | 60 cards, 10 rounds | 69% / 12% / 20% | 69% | 69% | 36% / 25% / 39% | 176 | 2.9 |
| 8 players, balanced | 82 cards, 10 rounds | 71% / 23% / 7% | 73% | 75% | 42% / 25% / 34% | 145 | 3.3 |
| 12 players, balanced | 120 cards, 10 rounds | 76% / 21% / 3% | 82% | 84% | 49% / 25% / 26% | 124 | 2.8 |
| 12 players, more specials | 120 cards, 10 rounds | 70% / 24% / 6% | 86% | 89% | 66% / 19% / 16% | 120 | 2.6 |
| 12 players, fewer specials | 120 cards, 10 rounds | 83% / 15% / 2% | 78% | 78% | 34% / 31% / 36% | 144 | 2.7 |

**What it suggests (to check with people):**
- With many players, **Wizards decide a large share of tricks**: about half at 12 players with the balanced deck, two thirds with "more specials". "Fewer specials" brings the share back near the 6-player game, where ordinary trump and lead-colour play still matter.
- **Bids get small and safe** as the table grows: three quarters of all bids are 0 at 12 players, and bots hit them more often than in the 4-player game. That may feel less tense; a scoring or bidding tweak for big tables is one of the open questions in the design notes.
- Scores stay closer together at 12 players (smaller spread), with about as many lead changes as in small games.

**Next:** play the 12-player presets with people (game nights) and compare their `metrics.jsonl` lines with this table; the "fewer specials" deck is the one to try first.
