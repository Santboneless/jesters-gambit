// "Deal the cards I can't see at random, play the round to its end, what happens?" (sim.ts). Bots ask this hundreds of
// times for a move, so cards are small numbers here and nothing is allocated. It is built from a View: a bot never knows
// more than a player in its seat.
namespace JestersGambit.Engine;

sealed class Imagined {
    const int WizardSuit = -1, JesterSuit = -2;
    public readonly int N, Me;
    /// <summary>So many cards make a trick: one from everybody, or two with stacked decks.</summary>
    readonly int full;
    readonly View view;
    readonly Chance chance;
    readonly sbyte[] suit;
    readonly byte[] rank;
    readonly short[] cost;
    readonly Dictionary<Card, int> index = [];
    readonly int trump;
    readonly bool mayTrump, afterWizard, chaos;
    readonly int[] unseen, missing;
    readonly int[][] known;
    public readonly List<Card> Deck;
    /// <summary>The hands of the deal that is imagined now, by the seat they were dealt to.</summary>
    public readonly int[][] Hands;
    public readonly int[] HandSize;
    readonly int[][] play;
    readonly int[] left;

    public Imagined(View v, IEnumerable<Card> seen, Chance chance) {
        view = v; this.chance = chance; N = v.Seats; Me = v.You; full = N * v.Config.PerTrick;
        Deck = [.. v.Config.Deck.Cards()];
        // A card that isn't in the deck (the Crown of the Road, D-157) joins it once this bot has seen it.
        var met = seen as IReadOnlyCollection<Card> ?? [.. seen];
        foreach (var c in v.Hand.Concat(met).Concat(v.Table.Select(p => p.Card)).Concat(v.OthersHidden.SelectMany(h => h)))
            if (!Deck.Contains(c)) Deck.Add(c);
        var suits = v.Config.Deck.Suits;
        trump = v.Trump.Suit is { } t ? Array.IndexOf(suits, t) : -9;
        mayTrump = v.Config.MayTrump; afterWizard = v.Config.ColourAfterWizard; chaos = v.Has(Mods.Chaos);
        suit = new sbyte[Deck.Count]; rank = new byte[Deck.Count]; cost = new short[Deck.Count];
        for (int i = 0; i < Deck.Count; i++) {
            var c = Deck[i];
            index[c] = i;
            suit[i] = (sbyte)(c.IsNumber ? Array.IndexOf(suits, c.Suit) : c.Kind == Kind.Wizard ? WizardSuit : JesterSuit);
            rank[i] = (byte)(c.IsNumber ? c.Rank : 0);
            cost[i] = (short)(c.Kind == Kind.Wizard ? 1000 : c.Kind == Kind.Jester ? -1 : c.Rank + (suit[i] == trump ? 100 : 0));
        }
        known = [.. Enumerable.Range(0, N).Select(s => (int[])[.. (s == Me ? v.Hand : v.OthersHidden[s]).Select(c => index[c])])];
        missing = [.. Enumerable.Range(0, N).Select(s => Math.Max(0, v.HandCounts[s] - known[s].Length))];
        var used = known.SelectMany(k => k).Concat(met.Select(c => index[c])).Concat(v.Table.Select(p => index[p.Card])).ToHashSet();
        if (v.Trump.Card is { } up) used.Add(index[up]);
        unseen = [.. Enumerable.Range(0, Deck.Count).Where(i => !used.Contains(i))];
        int most = v.HandCounts.Max() + 1;
        Hands = [.. Enumerable.Range(0, N).Select(_ => new int[most])];
        play = [.. Enumerable.Range(0, N).Select(_ => new int[most])];
        HandSize = new int[N]; left = new int[N];
    }

    public int IndexOf(Card c) => index[c];

    /// <summary>Another way the unseen cards could lie.</summary>
    public void Deal() {
        int need = missing.Sum();
        for (int i = 0; i < need && i < unseen.Length; i++) {
            int j = i + (int)Math.Floor(chance() * (unseen.Length - i));
            (unseen[i], unseen[j]) = (unseen[j], unseen[i]);
        }
        int at = 0;
        for (int s = 0; s < N; s++) {
            var h = Hands[s];
            int n = 0;
            foreach (int c in known[s]) h[n++] = c;
            for (int i = 0; i < missing[s]; i++) h[n++] = unseen[at++];
            HandSize[s] = n;
        }
    }

    /// <summary>
    /// Plays the imagined deal to the end of the round. Everybody follows one simple plan: win tricks cheaply while short of
    /// the bid, then get rid of dangerous cards. `first`: the card this bot plays now (−1: the round begins with the leader).
    /// `bids`: by the seat that plays for them. The tricks go to `won`.
    /// </summary>
    public void Play(int[] bids, int first, int[] won) {
        // While bidding under chaos, a seat will play the cards dealt to the seat before it.
        int pass = chaos && view.Phase != Phase.Playing ? N - 1 : 0, all = 0;
        for (int s = 0; s < N; s++) {
            int from = (s + pass) % N;
            Array.Copy(Hands[from], play[s], HandSize[from]);
            left[s] = HandSize[from];
            won[s] = view.Won[s];
            all += left[s];
        }
        int count = 0, best = -1, bestSeat = -1, led = -1, seat;
        bool free = false;
        void Put(int s, int c) {
            int cs = suit[c];
            if (best < 0 || Beats(c, best)) { best = c; bestSeat = s; }
            if (led < 0) {
                if (cs >= 0) led = cs;
                else if (cs == WizardSuit && !afterWizard) free = true;
            }
            count++;
        }
        foreach (var p in view.Table) Put(p.Seat, index[p.Card]);
        if (first >= 0) {
            seat = Me;
            var h = play[seat];
            int at = Array.IndexOf(h, first, 0, left[seat]);
            Array.Copy(h, at + 1, h, at, --left[seat] - at);
            all--;
            Put(seat, first);
            seat = (seat + 1) % N;
        } else seat = view.Phase == Phase.Playing ? view.Turn ?? 0 : (view.Dealer + 1) % N;

        while (true) {
            if (count == full) {
                won[bestSeat]++;
                seat = bestSeat;
                count = 0; best = -1; bestSeat = -1; led = -1; free = false;
                if (all == 0) return;
            }
            var h = play[seat];
            int n = left[seat], follow = -1, pick = -1, pickCost = 0, low = -1, lowCost = 9999;
            bool want = bids[seat] > won[seat];
            if (led >= 0 && !free) for (int i = 0; i < n; i++) if (suit[h[i]] == led) { follow = led; break; }
            for (int i = 0; i < n; i++) {
                int c = h[i], cs = suit[c];
                if (follow >= 0 && cs >= 0 && cs != follow && !(mayTrump && cs == trump)) continue;
                int v = cost[c];
                if (v < lowCost) { lowCost = v; low = i; }
                if (count == 0) {
                    // Leading: the best card if tricks are wanted, else the lowest.
                    if (want && (pick < 0 || v >= pickCost)) { pick = i; pickCost = v; }
                } else {
                    bool wins = Beats(c, best);
                    if (want ? wins && (pick < 0 || v < pickCost) : !wins && (pick < 0 || v >= pickCost)) { pick = i; pickCost = v; }
                }
            }
            if (pick < 0) pick = low;
            int card = h[pick];
            h[pick] = h[n - 1];
            left[seat]--;
            all--;
            Put(seat, card);
            seat = seat + 1 == N ? 0 : seat + 1;
        }
    }

    /// <summary>Does card c, played later, beat the card that is winning the trick?</summary>
    bool Beats(int c, int best) {
        int a = suit[c], b = suit[best];
        if (b == WizardSuit || a == JesterSuit) return false;
        if (a == WizardSuit || b == JesterSuit) return true;
        return a == b ? rank[c] > rank[best] : a == trump;
    }

    /// <summary>Everybody's points. `bids` by the seat that made them, `won` by the seat that played. `bet`: this bot's own.</summary>
    public void Points(int[] bids, int[] won, SideBet? bet, int[] points) {
        if (chaos) {
            Array.Clear(points);
            for (int bidder = 0; bidder < N; bidder++) {
                int holder = (bidder + 1) % N;
                var (b, h) = Rules.ChaosScore(bids[bidder], won[holder]);
                points[bidder] += b;
                points[holder] += h;
            }
        } else for (int s = 0; s < N; s++) points[s] = Rules.Score(bids[s], won[s]);
        if (bet is { } x) points[Me] += Rules.SideBetScore(x.Tricks, won[x.Target]);
    }

    /// <summary>Bids by the seat that plays for them, from bids by the seat that made them.</summary>
    public void PlayedBy(int[] bids, int[] by) { for (int s = 0; s < N; s++) by[s] = chaos ? bids[(s + N - 1) % N] : bids[s]; }
}
