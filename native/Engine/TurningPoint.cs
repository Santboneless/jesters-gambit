// The trick that decided a game (turningpoint.ts, D-136). It goes by what everybody at the table saw: the cards that were
// played, the bids and the points.
//
// It asks of every trick: what if its winning card hadn't been there, and the next best had won? The rest of the game stays
// as it was. A trick stands out only if somebody else would have won the game then, and if a bid came true or broke in this
// very trick, so that there is something to see. If there is none, the game had no such trick, and nothing is said.
namespace JestersGambit.Engine;

/// <summary>The tricks of one round, as far as they were seen. One that wasn't is null.</summary>
public sealed record RoundSeen(int Round, Suit? Trump, IReadOnlyList<Trick?> Tricks);

/// <summary>
/// `Trick`: which one of the round, from 0. `Bidder`: whose bid came true (`Saves`) or broke in it. `Card`, `By`: the card that did
/// it, and who played it; null: the bidder had to win a trick too many, and no single card is to blame. `Instead`: who would
/// have won the game otherwise (in teams: one of the team).
/// </summary>
public sealed record TurningPoint(int Round, int Trick, int Bidder, bool Saves, int? By, Card? Card, int Instead) {
    /// <summary>What a round would have brought this player if the tricks had been won like this.</summary>
    public static int PointsWith(RoundResult r, int[] won, int seat) {
        int points = Rules.Score(r.Bids[seat], won[seat]) + (r.SideBets?[seat] is { } b ? Rules.SideBetScore(b.Bet.Tricks, won[b.Bet.Target]) : 0);
        return r.Wild == Wild.DoublePoints ? points * 2 : points;
    }
    /// <summary>All tricks of the round, or null if there is a hole in it or if its result says something else: then it can't be told.</summary>
    static Trick[]? AllTricks(RoundSeen seen, RoundResult r) {
        var won = new int[r.Won.Length];
        foreach (var t in seen.Tricks) { if (t is null) return null; won[t.Winner]++; }
        return won.SequenceEqual(r.Won) ? [.. seen.Tricks.Select(t => t!)] : null;
    }
    sealed record Effect(int Bidder, bool Saves, int? By, Card? Card);

    /// <summary>The bids that came true or broke in this trick, by the winning card (number `at`; without it, number `after` would have won) or because nobody beat it.</summary>
    static List<Effect> Effects(Trick t, int at, int after, int[] before, int left, RoundResult r) {
        int winner = t.Winner, next = t.Cards[after].Seat;
        var card = t.Cards[at].Card;
        var found = new List<Effect>();
        // Its winner needed this one and every trick after it, and got them.
        if (Rules.Stands(r.Bids[winner], before[winner], left) == Stand.Short && r.Won[winner] == r.Bids[winner]) found.Add(new(winner, true, winner, card));
        // One more than was bid, and it stayed at this one. A Jester that left the trick to them is the culprit.
        if (before[winner] == r.Bids[winner] && r.Won[winner] == r.Bids[winner] + 1) {
            int jester = card.IsNumber ? Array.FindLastIndex(t.Cards, c => c.Card.Kind == Kind.Jester) : -1;
            // Those before the winning card count only if there is nothing else before it; and the last one of all counts.
            while (jester >= 0 && !(t.Cards[jester].Card.Kind == Kind.Jester && (jester > at || t.Cards[..at].All(c => c.Card.Kind == Kind.Jester)))) jester--;
            found.Add(jester >= 0 ? new(winner, false, t.Cards[jester].Seat, t.Cards[jester].Card) : new(winner, false, null, null));
        }
        // The other one needed this trick and every one after it, and got all but this.
        if (Rules.Stands(r.Bids[next], before[next], left) == Stand.Short && Rules.Stands(r.Bids[next], before[next], left + 1) != Stand.Short && r.Won[next] == r.Bids[next] - 1) found.Add(new(next, false, winner, card));
        // The other one had all they wanted and was about to get the round's last trick too, until it was taken from them.
        if (left == 0 && before[next] == r.Bids[next] && r.Won[next] == r.Bids[next] && at > after) found.Add(new(next, true, winner, card));
        return found;
    }

    /// <summary>
    /// The trick without which somebody else would have won, and by the widest margin; the later in the game, the more it counts,
    /// because less could still happen after it. Null if there is none, or if it wasn't seen.
    /// </summary>
    public static TurningPoint? Of(View v, IEnumerable<RoundSeen> seen) {
        if (v.Phase != Phase.GameOver || v.Winner is not { } top) return null;
        // Teams win together. A side is a seat, or a team.
        int SideOf(int seat) => v.TeamOf(seat) ?? seat;
        int[] sides = [.. Enumerable.Range(0, v.Seats).Select(SideOf).Distinct()];
        int winners = SideOf(top);
        TurningPoint? best = null;
        long most = 0;
        foreach (var s in seen) {
            // Chaos: a bid and the cards for it belong to two people there, and "Ben's bid" would be neither's.
            if (v.History.FirstOrDefault(h => h.Round == s.Round) is not { Chaos: null } r || AllTricks(s, r) is not { } tricks) continue;
            var before = new int[v.Seats];
            for (int i = 0; i < tricks.Length; i++) {
                var t = tricks[i];
                int at = Rules.Winner(t.Cards, s.Trump);
                int[] rest = [.. Enumerable.Range(0, t.Cards.Length).Where(k => k != at)];
                int after = rest[Rules.Winner([.. rest.Select(k => t.Cards[k])], s.Trump)], next = t.Cards[after].Seat;
                // Stacked decks: the winner's other card would have won it as well. Then this trick decided nothing.
                if (next == t.Winner) { before[next]++; continue; }
                int[] won = [.. r.Won];
                won[t.Winner]--; won[next]++;
                int Gain(int seat) => PointsWith(r, won, seat) - r.Delta[seat];
                int Sum(int side) => Enumerable.Range(0, v.Seats).Where(p => SideOf(p) == side).Sum(p => v.Scores[p] + Gain(p));
                int rival = sides.Where(x => x != winners).MaxBy(Sum), ahead = Sum(rival) - Sum(winners); // how far somebody else would be
                long weight = (long)ahead * (v.History.Count + s.Round);
                if (ahead > 0 && (best is null || weight >= most)) {
                    // What the trick was worth to this bidder's side in the race between the winner and that other one.
                    int Told(int seat) => SideOf(seat) is var side && side == winners ? -Gain(seat) : side == rival ? Gain(seat) : 0;
                    if (Effects(t, at, after, before, tricks.Length - i - 1, r).MaxBy(e => Told(e.Bidder)) is { } e && Told(e.Bidder) > 0)
                        (most, best) = (weight, new(s.Round, i, e.Bidder, e.Saves, e.By, e.Card, Enumerable.Range(0, v.Seats).First(p => SideOf(p) == rival)));
                }
                before[t.Winner]++;
            }
        }
        return best;
    }
}

/// <summary>
/// What is remembered of a game for the trick that decided it (decided.ts), and the table as it stood then. A view has only the
/// last finished trick, so they are written down as they come. The same view twice changes nothing.
/// </summary>
public sealed class Memory {
    public sealed class Kept { public required View View; public readonly List<Trick?> Tricks = []; }
    readonly SortedDictionary<int, Kept> rounds = [];
    public void Look(View v) {
        int done = v.Won.Sum();
        // A round that begins, perhaps of a new game at the same table.
        if (done == 0) foreach (int r in rounds.Keys.Where(r => r >= v.Round).ToArray()) rounds.Remove(r);
        rounds.TryGetValue(v.Round, out var now);
        if (v.Phase == Phase.Playing) { if (now is null) rounds[v.Round] = now = new() { View = v }; else now.View = v; }
        if (now is null || done == 0 || v.LastTrick is not { } trick) return;
        while (now.Tricks.Count < done) now.Tricks.Add(null);
        now.Tricks[done - 1] = trick;
    }
    public Kept this[int round] => rounds[round];
    public TurningPoint? Point(View v) => TurningPoint.Of(v, rounds.Select(r => new RoundSeen(r.Key, r.Value.View.Trump.Suit, r.Value.Tricks)));
}
