// How the bots play Sealed Fate (the second half of extreme.ts): they imagine deals of the cards they can't see and play
// them out. Predicting: in which colours do my tricks come, which seals round that cost the least, or the doomsayer?
// Playing: the card that leaves the fewest points. There is one strength, as in the web version, and every die is thrown in
// the same order as there.
namespace JestersGambit.Engine;

public static class SealedBot {
    const int Deals = 40, N = 5;

    /// <summary>A small copy of a round: a colour is its place in SealedGame.Colours (0 = Crimson), a card is colour × 16 + rank.</summary>
    sealed class World {
        public required int Players, Me, Lead, BlackLeft, Doomsayer;
        public required int[][] Hands, Seals;
        public required int[] Left, White, Black, Trick;
        /// <summary>How many cards lie in the trick.</summary>
        public required int Lie;
    }
    static int Code(Card c) => SealedGame.Of(c.Suit) * 16 + c.Rank;
    static bool Beats(int c, int best) => c >> 4 == best >> 4 ? c > best : c >> 4 == 0;

    /// <summary>Plays a world to its end: everyone wins the tricks they hold a seal for and ducks the rest. `tally` counts my tricks by the colour that was led.</summary>
    static void PlayOut(World w, int first, int[]? tally = null) {
        int n = w.Players, seat = (w.Lead + w.Lie) % n, forced = first;
        var trick = w.Trick;
        for (;;) {
            while (w.Lie < n) {
                var h = w.Hands[seat];
                int count = w.Left[seat], led = w.Lie > 0 ? trick[0] >> 4 : -1, best = w.Lie > 0 ? trick[0] : -1, pick = -1;
                for (int i = 1; i < w.Lie; i++) if (Beats(trick[i], best)) best = trick[i];
                if (forced >= 0) pick = Array.IndexOf(h, forced, 0, count);
                else {
                    bool follow = false;
                    if (led >= 0) for (int i = 0; i < count && !follow; i++) follow = h[i] >> 4 == led;
                    var seals = w.Seals[seat];
                    bool last = w.Lie == n - 1;
                    int win = -1, lose = -1, low = -1;
                    for (int i = 0; i < count; i++) {
                        int c = h[i], colour = c >> 4;
                        if (follow && colour != led) continue;
                        int rank = c & 15;
                        if (low < 0 || rank < (h[low] & 15)) low = i;
                        bool wins = best < 0 || Beats(c, best);
                        bool wanted = seat != w.Doomsayer && (seals[led < 0 ? colour : led] > 0 || (colour == 0 && seals[0] > 0));
                        if (wins && wanted) {
                            // Last to play: win as cheaply as possible; before that, to be safe, with the best card.
                            if (win < 0 || (last ? rank < (h[win] & 15) : rank > (h[win] & 15))) win = i;
                        } else if (!wins && (lose < 0 || rank > (h[lose] & 15))) lose = i;
                    }
                    pick = win >= 0 ? win : lose >= 0 ? lose : low;
                }
                forced = -1;
                trick[w.Lie++] = h[pick];
                h[pick] = h[count - 1];
                w.Left[seat]--;
                seat = (seat + 1) % n;
            }
            int at = 0;
            for (int i = 1; i < n; i++) if (Beats(trick[i], trick[at])) at = i;
            int winner = (w.Lead + at) % n, colourLed = trick[0] >> 4;
            if (tally is not null && winner == w.Me) tally[colourLed]++;
            if (winner != w.Doomsayer) {
                var seals = w.Seals[winner];
                if (seals[colourLed] > 0) seals[colourLed]--;
                else if (trick[at] >> 4 == 0 && seals[0] > 0) seals[0]--;
                else if (w.White[winner] > 0) w.White[winner]--;
                else if (w.BlackLeft > 0) { w.Black[winner]++; w.BlackLeft--; }
            }
            (w.Lead, w.Lie, seat) = (winner, 0, winner);
            if (w.Left[winner] == 0) return;
        }
    }

    /// <summary>The seals a hand is worth at first sight: high Crimson cards and the top cards of the other colours.</summary>
    static int[] Rough(int[] hand, int max) {
        var want = new int[N];
        foreach (int c in hand) if ((c & 15) >= (c >> 4 == 0 ? max - 4 : max - 1)) want[c >> 4]++;
        return want;
    }

    /// <summary>The move of the player whose view this is, or null when it isn't their turn.</summary>
    public static SealedMove? Choose(SealedView v, Chance rng) {
        if (v.Turn != v.You) return null;
        // The first that is offered is coloured, if one fits: the white one stays for a trick that no coloured seal fits.
        if (v.Phase == SealedPhase.GiveBack) return new SealedMove.GiveBack(v.Options[0]);
        int n = v.Seats, me = v.You, max = v.Config.MaxRank;
        int[] mine = [.. v.Hand.Select(Code)], table = [.. v.Table.Select(p => Code(p.Card))];
        var seen = new HashSet<int>(mine.Concat(table));
        var pool = new List<int>();
        for (int c = 0; c < N; c++) for (int r = 1; r <= max; r++) if (!seen.Contains(c * 16 + r)) pool.Add(c * 16 + r);
        int[][] Deal() {
            for (int i = pool.Count - 1; i > 0; i--) { int j = (int)Math.Floor(rng() * (i + 1)); (pool[i], pool[j]) = (pool[j], pool[i]); }
            int at = 0;
            var hands = new int[n][];
            for (int s = 0; s < n; s++) if (s == me) hands[s] = mine; else { hands[s] = [.. pool.GetRange(at, v.HandCounts[s])]; at += v.HandCounts[s]; }
            return hands;
        }
        int lead = v.Table.Count > 0 ? v.Table[0].Seat : v.Phase == SealedPhase.Predict ? (v.Dealer + 1) % n : me;
        World Base(int[][] hands) {
            var trick = new int[n];
            table.CopyTo(trick, 0);
            return new() {
                Players = n, Me = me, Lead = lead, BlackLeft = v.BlackLeft, Doomsayer = v.Doomsayer ?? -1, Trick = trick, Lie = table.Length,
                Hands = [.. hands.Select(h => (int[])h.Clone())], Left = [.. hands.Select(h => h.Length)], Seals = [.. v.Seals.Select(s => (int[])s.Colours.Clone())], White = [.. v.Seals.Select(s => s.White)], Black = [.. v.Seals.Select(s => s.Black)],
            };
        }
        // What this world costs me in the end.
        int Cost(World w) {
            if (w.Doomsayer != me) return w.Seals[me].Sum() * SealedGame.PerColour + w.Black[me] * SealedGame.PerBlack + w.White[me] * SealedGame.PerWhite;
            return Math.Max(0, v.Config.Start - (w.Black.Sum() - w.Black[me]));
        }

        if (v.Phase == SealedPhase.Predict) {
            int[][][] deals = [.. Enumerable.Range(0, Deals).Select(_ => Deal())];
            // The others who are still to predict take what their imagined hand looks like.
            World Ready(int[][] hands) {
                var w = Base(hands);
                for (int s = 0; s < n; s++) if (s != me && !v.Ready[s]) w.Seals[s] = Rough(hands[s], max);
                return w;
            }
            int[] atTable = [.. Enumerable.Range(0, N).Select(c => v.Pool[c] + v.Seals.Where((_, s) => s != me).Sum(s => s.Colours[c]))];
            int[] Clip(IEnumerable<int> want) => [.. want.Select((x, c) => Math.Max(0, Math.Min(x, atTable[c])))];
            double Average(int[] want, int[]? tally = null) {
                int sum = 0;
                foreach (var hands in deals) {
                    var w = Ready(hands);
                    w.Seals[me] = [.. want];
                    PlayOut(w, -1, tally);
                    sum += Cost(w);
                }
                return sum / (double)Deals;
            }
            // From first sight, look where the tricks really came from, then feel around for something better.
            var best = Clip(Rough(mine, max));
            var tally = new int[N];
            double bestCost = Average(best, tally);
            var natural = Clip(tally.Select(x => Rules.Round(x / (double)Deals)));
            double cost = Average(natural);
            if (cost < bestCost) (best, bestCost) = (natural, cost);
            for (int step = 0; step < 3; step++) {
                var (next, nextCost) = (best, bestCost);
                for (int c = 0; c < N; c++) foreach (int by in (int[])[-1, 1]) {
                    var want = Clip(best.Select((x, i) => i == c ? x + by : x));
                    if (want[c] == best[c]) continue;
                    double k = Average(want);
                    if (k < nextCost) (next, nextCost) = (want, k);
                }
                if (next == best) break;
                (best, bestCost) = (next, nextCost);
            }
            if (v.Doomsayer is null) {
                int sum = 0;
                foreach (var hands in deals) {
                    var w = Ready(hands);
                    w.Doomsayer = me;
                    w.Seals[me] = new int[N];
                    PlayOut(w, -1);
                    sum += Cost(w);
                }
                if (sum / (double)Deals < bestCost) return new SealedMove.Doom();
            }
            return new SealedMove.Predict(best);
        }

        Card[] legal = [.. v.Hand.Where(v.Legal.Contains)];
        if (legal.Length == 1) return new SealedMove.Play(legal[0]);
        var totals = new int[legal.Length];
        for (int i = 0; i < Deals; i++) {
            var hands = Deal();
            for (int k = 0; k < legal.Length; k++) {
                var w = Base(hands);
                PlayOut(w, Code(legal[k]));
                totals[k] += Cost(w);
            }
        }
        return new SealedMove.Play(legal[Array.IndexOf(totals, totals.Min())]);
    }
}
