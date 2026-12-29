// Computer players (bot.ts). They see what a person in their seat would see, and the hard one remembers the cards that
// were played in this round. Easy: rules of thumb, and often any card. Medium and hard: they imagine how the hidden cards
// could lie, play the round out, and take what is best on average; hard looks further and reads the bids.
namespace JestersGambit.Engine;

public enum Level { Easy, Medium, Hard }

/// <summary>A character for a bot: what it wants and how long it thinks. It never shows it any cards.</summary>
public sealed record Persona {
    /// <summary>Tricks added to its estimate before it bids: above 0 greedy, below 0 timid.</summary>
    public double Nerve { get; init; }
    /// <summary>Tries several bids in its head: this many imagined deals for each. 0: a rule of thumb.</summary>
    public int Sharp { get; init; }
    /// <summary>Always bids 0, or 1 if 0 is forbidden.</summary>
    public bool Zero { get; init; }
    /// <summary>What the points of others are worth to it, by player id: 1 as much as its own, −0.5 glad to see them lose.</summary>
    public IReadOnlyDictionary<string, double> Cares { get; init; } = new Dictionary<string, double>();
    /// <summary>Imagined deals for a move instead of the usual number.</summary>
    public int? Budget { get; init; }
    public static readonly Persona None = new();
}

public static class Bot {
    /// <summary>The bot's move, or null when it isn't its turn.</summary>
    public static Move? Choose(View v, Level level, Chance chance, Persona? character = null) {
        if (v.Turn != v.You) return null;
        var p = character ?? Persona.None;
        var seen = level == Level.Hard ? v.SeenCards : [];
        var k = new Knowledge(v, seen);
        switch (v.Phase) {
            case Phase.ChooseTrump: return new Move.ChooseTrump(BestSuit(v.Hand, v.Config.Deck.Suits, level == Level.Easy ? chance : null));
            case Phase.Bidding: {
                int bid = p.Sharp > 0 ? SharpBid(v, p, k, chance) : Bid(v, level, k, chance, p);
                return new Move.Bid(bid, v.Has(Mods.SideBets) ? SideBet(v, level, bid, k, chance, p) : null);
            }
            case Phase.Playing:
                return new Move.Play(level != Level.Easy && v.Legal.Count > 1 ? LookAhead(v, seen, chance, p.Budget ?? (level == Level.Hard ? 360 : 60), p) : Play(v, level, k, chance));
            case Phase.AdjustBids: return Adjust(v, level, chance, p);
            case Phase.Duel: return new Move.Call(chance() < .5 ? CoinSide.Crown : CoinSide.Cap);
            default: return null;
        }
    }
    static int Pick(Chance chance, int n) => (int)Math.Floor(chance() * n);

    // ---- what the bot knows about the cards it can't see ---------------------------------------------------
    sealed class Knowledge {
        /// <summary>How often each number card has been seen; with stacked decks there are several of each.</summary>
        readonly Dictionary<Card, int> known = [];
        readonly int maxRank, copies;
        public readonly int Unseen, HiddenWizards;
        public Knowledge(View v, IEnumerable<Card> seen) {
            // Half-blind: the others' hidden cards can be seen, so they count as known.
            List<Card> all = [.. v.Hand, .. seen, .. v.Table.Select(p => p.Card), .. v.OthersHidden.SelectMany(h => h)];
            if (v.Trump.Card is { } up) all.Add(up);
            foreach (var c in all) if (c.IsNumber) known[c with { Copy = 0 }] = known.GetValueOrDefault(c with { Copy = 0 }) + 1;
            maxRank = v.Config.Deck.MaxRank; copies = v.Config.Deck.Copies;
            Unseen = Math.Max(1, v.Config.Deck.Size - all.Count);
            HiddenWizards = Math.Max(0, v.Config.Deck.Wizards * copies - all.Count(c => c.Kind == Kind.Wizard));
        }
        public int Higher(Suit suit, int rank) {
            int n = 0;
            for (int r = rank + 1; r <= maxRank; r++) n += Math.Max(0, copies - known.GetValueOrDefault(Card.Number(suit, r)));
            return n;
        }
        public int InSuit(Suit suit) => Higher(suit, 0);
    }

    /// <summary>How likely this card, played now, wins the trick.</summary>
    static double WinChance(Card card, IReadOnlyList<Played> trick, View v, Knowledge k, int handSize) {
        List<Played> after = [.. trick, new(v.You, card)];
        var trump = v.Trump.Suit;
        if (Rules.Winner(after, trump) != after.Count - 1) return 0;
        if (card.Kind == Kind.Wizard) return 1;
        // Everybody's cards that are still to come. With stacked decks one of them may be your own: it can't take the trick from you.
        int toPlay = (v.Seats - 1) * v.Config.PerTrick - after.Count(p => p.Seat != v.You);
        if (toPlay <= 0) return 1;
        if (card.Kind == Kind.Jester) return 0.02; // only if everybody plays a Jester
        var led = Rules.Led(after, v.Config.ColourAfterWizard) ?? card.Suit;
        int h = Math.Max(1, handSize);
        double Holds(int n) => 1 - Math.Pow(Math.Max(0, 1 - n / (double)k.Unseen), h); // an opponent holds one of n cards
        bool isTrump = card.Is(trump);
        double higher = Holds(isTrump || card.Suit == led ? k.Higher(card.Suit, card.Rank) : 0), wizard = Holds(k.HiddenWizards), ruff = 0;
        if (!isTrump && trump is { } t) {
            double has = Holds(k.InSuit(t)), isVoid = 1 - Holds(k.InSuit(led));
            ruff = v.Config.MayTrump ? has * (0.35 + 0.65 * isVoid) : has * isVoid;
        }
        // The others don't always want the trick, so a card that could beat it isn't always played.
        double beat = 1 - (1 - 0.85 * higher) * (1 - 0.9 * wizard) * (1 - 0.8 * ruff);
        return Math.Max(0, Math.Min(1, Math.Pow(1 - beat, toPlay)));
    }

    static Suit BestSuit(IReadOnlyList<Card> hand, Suit[] suits, Chance? any) {
        if (any is not null) return suits[Pick(any, suits.Length)];
        return suits.MaxBy(s => hand.Sum(c => c.Is(s) ? 4 + c.Rank : 0));
    }

    // ---- bidding -------------------------------------------------------------------------------------------
    // Tricks ≈ A · estimate + B · (tricks of the round ÷ players) + C, measured with thousands of games.
    const double A = 1.4, B = 0.6, C = -0.7;

    static double Estimate(View v, Knowledge k) {
        double sum = 0;
        foreach (var c in v.Hand) sum += WinChance(c, [], v, k, v.Cards);
        return sum + v.HiddenCount / (double)v.Seats; // a card you can't see is an average one
    }

    static int Bid(View v, Level level, Knowledge k, Chance chance, Persona p) {
        double est = Math.Max(0, A * Estimate(v, k) + B * (v.ToWin / (double)v.Seats) + C);
        if (level == Level.Hard) {
            // Do the others already claim more tricks than there are?
            int others = 0, claimed = 0;
            for (int s = 0; s < v.Seats; s++) if (s != v.You && v.Bids[s] is { } b) { others++; claimed += b; }
            double expected = v.ToWin * others / (double)v.Seats;
            if (others > 0) est += Math.Max(-0.5, Math.Min(0.5, (expected - claimed) * 0.25));
        }
        est += p.Nerve;
        int bid = p.Zero ? 0 : Rules.Round(Math.Max(0, est));
        if (level == Level.Easy && !p.Zero) {
            double r = chance();
            if (r < 0.3) bid--; else if (r > 0.75) bid++;
        }
        bid = Math.Max(0, Math.Min(v.ToWin, bid));
        if (bid != Forbidden(v)) return bid;
        if (bid - 1 < 0) return bid + 1;
        if (bid + 1 > v.ToWin) return bid - 1;
        return est >= bid ? bid + 1 : bid - 1;
    }

    /// <summary>The bid the last bidder may not make when the bids can't add up.</summary>
    public static int? Forbidden(View v) => v.Config.ForbidEvenBids && v.Bids.Count(b => b is not null) == v.Seats - 1 ? v.ToWin - v.Bids.Sum(b => b ?? 0) : null;

    // ---- playing by rules of thumb -------------------------------------------------------------------------
    /// <summary>How much it costs to spend a card.</summary>
    static int Value(Card c, Suit? trump) => c.Kind == Kind.Wizard ? 1000 : c.Kind == Kind.Jester ? -1 : (c.Is(trump) ? 100 : 0) + c.Rank;

    static Card Play(View v, Level level, Knowledge k, Chance chance) {
        Card[] legal = [.. v.Hand.Where(c => v.Legal.Contains(c))];
        if (legal.Length == 1) return legal[0];
        if (level == Level.Easy && chance() < 0.45) return legal[Pick(chance, legal.Length)];
        int need = (v.PlayBids[v.You] ?? 0) - v.Won[v.You], tricksLeft = (v.Hand.Count + v.Config.PerTrick - 1) / v.Config.PerTrick;
        var all = legal.Select(c => (C: c, P: WinChance(c, v.Table, v, k, tricksLeft - 1), V: Value(c, v.Trump.Suit))).ToArray();
        static Card Cheapest((Card C, double P, int V)[] xs) => xs.MinBy(x => x.V).C;
        static Card Priciest((Card C, double P, int V)[] xs) => xs.MaxBy(x => x.V).C;
        if (need > 0) {
            int strong = v.Hand.Count(c => WinChance(c, [], v, k, tricksLeft - 1) > 0.6);
            bool urgent = need >= tricksLeft || need > strong;
            var sure = all.Where(x => x.P >= 0.7).ToArray();
            if (sure.Length > 0 && (v.Table.Count > 0 || urgent || need >= strong)) return Cheapest(sure);
            var likely = all.Where(x => x.P >= 0.4).ToArray();
            if (urgent) return Priciest(likely.Length > 0 ? likely : all);
            var losers = all.Where(x => x.P < 0.15).ToArray();
            return Cheapest(losers.Length > 0 ? losers : all);
        }
        // No more tricks wanted: the highest card that should still lose.
        var safe = all.Where(x => x.P < 0.2).ToArray();
        if (safe.Length > 0) return v.Table.Count == 0 ? Cheapest(safe) : Priciest(safe);
        return all.MinBy(x => (x.P, x.V)).C;
    }

    // ---- looking ahead -------------------------------------------------------------------------------------
    /// <summary>What everybody's points are worth to this bot: its own, its partner's, and what its character cares about.</summary>
    static double[] Weights(View v, Persona p, double relative = 0) => [.. Enumerable.Range(0, v.Seats).Select(s =>
        s == v.You || (v.TeamOf(s) is { } t && t == v.TeamOf(v.You)) ? 1 : p.Cares.TryGetValue(v.Players[s].Id, out var c) ? c : -relative / Math.Max(1, v.Seats - 1))];
    static double Worth(double[] weight, int[] points) {
        double u = 0;
        for (int s = 0; s < points.Length; s++) u += weight[s] * points[s];
        return u;
    }

    static Card LookAhead(View v, IEnumerable<Card> seen, Chance chance, int budget, Persona p) {
        var world = new Imagined(v, seen, chance);
        Card[] legal = [.. v.Hand.Where(c => v.Legal.Contains(c))];
        int samples = Math.Max(4, budget / legal.Length);
        var totals = new double[legal.Length];
        int[] cards = [.. legal.Select(world.IndexOf)], goal = [.. v.PlayBids.Select(b => b ?? 0)], bids = [.. v.Bids.Select(b => b ?? 0)], won = new int[v.Seats], points = new int[v.Seats];
        var weight = Weights(v, p);
        for (int n = 0; n < samples; n++) {
            world.Deal();
            for (int i = 0; i < cards.Length; i++) {
                world.Play(goal, cards[i], won);
                world.Points(bids, won, v.MySideBet, points);
                totals[i] += Worth(weight, points);
            }
        }
        int best = 0;
        for (int i = 1; i < legal.Length; i++) {
            double d = totals[i] - totals[best];
            if (d > 0 || (d == 0 && Value(legal[i], v.Trump.Suit) < Value(legal[best], v.Trump.Suit))) best = i;
        }
        return legal[best];
    }

    /// <summary>What every card is worth in a fresh hand, to guess the bids of those who still have to bid.</summary>
    sealed class BidGuess(Imagined world, View v, Knowledge k) {
        readonly double[] worth = [.. world.Deck.Select(c => A * WinChance(c, [], v, k, v.Cards))];
        readonly double start = B * v.ToWin / v.Seats + C;
        /// <summary>The bids of the imagined deal: those on the table, `mine`, and a guess for the rest.</summary>
        public void Fill(int mine, int[] bids) {
            for (int s = 0; s < bids.Length; s++) {
                if (s == world.Me) bids[s] = mine;
                else if (v.Bids[s] is { } b) bids[s] = b;
                else {
                    double est = start;
                    for (int i = 0; i < world.HandSize[s]; i++) est += worth[world.Hands[s][i]];
                    bids[s] = Math.Max(0, Math.Min(v.ToWin, Rules.Round(est)));
                }
            }
        }
    }

    /// <summary>Tries the bids around its estimate on the same imagined deals.</summary>
    static int SharpBid(View v, Persona p, Knowledge k, Chance chance) {
        var world = new Imagined(v, [], chance);
        var guess = new BidGuess(world, v, k);
        double est = Math.Max(0, A * Estimate(v, k) + B * v.ToWin / v.Seats + C) + p.Nerve;
        int mid = Math.Max(0, Math.Min(v.ToWin, Rules.Round(est)));
        var forbidden = Forbidden(v);
        int[] options = [.. Enumerable.Range(mid - 2, 5).Where(b => b >= 0 && b <= v.ToWin && b != forbidden)];
        var totals = new double[options.Length];
        var weight = Weights(v, p);
        int[] won = new int[v.Seats], points = new int[v.Seats], bids = new int[v.Seats], by = new int[v.Seats];
        for (int n = 0; n < p.Sharp; n++) {
            world.Deal();
            guess.Fill(0, bids);
            for (int i = 0; i < options.Length; i++) {
                bids[world.Me] = options[i];
                world.PlayedBy(bids, by);
                world.Play(by, -1, won);
                world.Points(bids, won, null, points);
                totals[i] += Worth(weight, points);
            }
        }
        int best = 0;
        for (int i = 1; i < options.Length; i++) if (totals[i] > totals[best]) best = i;
        return options[best];
    }

    static SideBet? SideBet(View v, Level level, int bid, Knowledge k, Chance chance, Persona p) {
        if (level == Level.Easy) {
            // Now and then, on somebody who has already bid, taking their word for it.
            int[] done = [.. Enumerable.Range(0, v.Seats).Where(s => s != v.You && v.Bids[s] is not null)];
            int at = Pick(chance, done.Length);
            return at < done.Length && chance() < 0.35 ? new(done[at], v.Bids[done[at]]!.Value) : null;
        }
        var world = new Imagined(v, [], chance);
        var guess = new BidGuess(world, v, k);
        int samples = level == Level.Hard ? 160 : 50;
        var often = new int[v.Seats, v.ToWin + 1];
        int[] won = new int[v.Seats], bids = new int[v.Seats], by = new int[v.Seats];
        for (int i = 0; i < samples; i++) {
            world.Deal();
            guess.Fill(bid, bids);
            world.PlayedBy(bids, by);
            world.Play(by, -1, won);
            for (int s = 0; s < v.Seats; s++) often[s, won[s]]++;
        }
        SideBet? best = null;
        int most = 3 * samples; // it has to be clearly good
        for (int s = 0; s < v.Seats; s++) {
            if (s == v.You || (p.Cares.TryGetValue(v.Players[s].Id, out var c) && c > 0)) continue;
            for (int t = 0; t <= v.ToWin; t++) {
                int worth = 0;
                for (int w = 0; w <= v.ToWin; w++) worth += often[s, w] * Rules.SideBetScore(t, w);
                if (worth > most) { most = worth; best = new(s, t); }
            }
        }
        return best;
    }

    /// <summary>Double-edged sword: changes a bid only if that helps it clearly more than it helps the others.</summary>
    static Move Adjust(View v, Level level, Chance chance, Persona p) {
        if (level == Level.Easy) return new Move.SkipAdjust();
        var world = new Imagined(v, [], chance);
        var options = new List<(int Seat, int Delta)>();
        for (int s = 0; s < v.Seats; s++) foreach (int d in (int[])[-2, -1, 1, 2]) if (v.AdjustProblem(s, d) is null) options.Add((s, d));
        if (options.Count == 0) return new Move.SkipAdjust();
        int samples = level == Level.Hard ? 120 : 40;
        var totals = new double[options.Count];
        double stay = 0;
        var weight = Weights(v, p, 1);
        int[] won = new int[v.Seats], points = new int[v.Seats], bids = [.. v.Bids.Select(b => b ?? 0)], by = new int[v.Seats];
        double TryOut() {
            world.PlayedBy(bids, by);
            world.Play(by, -1, won);
            world.Points(bids, won, v.MySideBet, points);
            return Worth(weight, points);
        }
        for (int n = 0; n < samples; n++) {
            world.Deal();
            stay += TryOut();
            for (int i = 0; i < options.Count; i++) {
                var (s, d) = options[i];
                bids[s] += d; bids[world.Me] += 2 * d;
                totals[i] += TryOut();
                bids[s] -= d; bids[world.Me] -= 2 * d;
            }
        }
        int best = -1;
        double most = stay + 3 * samples;
        for (int i = 0; i < totals.Length; i++) if (totals[i] > most) { most = totals[i]; best = i; }
        return best < 0 ? new Move.SkipAdjust() : new Move.Adjust(options[best].Seat, options[best].Delta);
    }
}
