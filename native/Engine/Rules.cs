// The rules of a trick and of the points, without any state.
namespace JestersGambit.Engine;

/// <summary>It needs more; it is exactly reached, and one more would break it; it was one too many; there are not enough tricks left.</summary>
public enum Stand { Open, Exact, Over, Short }

public static class Rules {
    /// <summary>The colour to follow, or null while anything goes.</summary>
    public static Suit? Led(IReadOnlyList<Played> trick, bool colourAfterWizard) {
        foreach (var p in trick) {
            if (p.Card.Kind == Kind.Jester) continue;
            if (p.Card.Kind == Kind.Wizard) {
                if (colourAfterWizard) continue;
                return null;
            }
            return p.Card.Suit;
        }
        return null;
    }

    /// <summary>Sorcerers and Jesters always; otherwise follow if you can, or play trump where that is allowed.</summary>
    public static List<Card> Legal(IReadOnlyList<Card> hand, IReadOnlyList<Played> trick, Suit? trump, bool mayTrump, bool colourAfterWizard) {
        var led = Led(trick, colourAfterWizard);
        if (led is null || !hand.Any(c => c.Is(led))) return [.. hand];
        return hand.Where(c => !c.IsNumber || c.Suit == led || (mayTrump && c.Is(trump))).ToList();
    }

    /// <summary>
    /// Which card of the trick wins: the first Sorcerer; the first Jester if there are only Jesters; else the highest trump, or
    /// the highest card of the led colour.
    /// </summary>
    public static int Winner(IReadOnlyList<Played> trick, Suit? trump) {
        for (int i = 0; i < trick.Count; i++) if (trick[i].Card.Kind == Kind.Wizard) return i;
        var led = Led(trick, false);
        if (led is null) return 0;
        int best = -1, most = -1;
        for (int i = 0; i < trick.Count; i++) {
            var c = trick[i].Card;
            int score = !c.IsNumber ? -1 : c.Is(trump) ? 1000 + c.Rank : c.Suit == led ? c.Rank : -1;
            if (score > most) (best, most) = (i, score);
        }
        return best;
    }

    /// <summary>Exactly right: 20 + 10 for each trick. Otherwise −10 for each trick you were off.</summary>
    /// <summary>How a bid stands while cards are played, with `left` tricks still to come (bidState in rules.ts).</summary>
    public static Stand Stands(int bid, int won, int left) => won > bid ? Stand.Over : bid - won > left ? Stand.Short : won == bid ? Stand.Exact : Stand.Open;
    public static int Score(int bid, int won) => bid == won ? 20 + 10 * won : -10 * Math.Abs(bid - won);

    /// <summary>Chaos: the holder played the bidder's cards for the bidder's bid.</summary>
    public static (int Bidder, int Holder) ChaosScore(int bid, int won) =>
        won == bid ? (Score(bid, bid), Score(bid, bid)) : won < bid ? (Score(bid, won), 0) : (0, Score(bid, won));

    public const int SideBetStake = 10;
    public static int SideBetScore(int bet, int won) => bet == won ? SideBetStake : -SideBetStake;
    /// <summary>JavaScript's Math.round: halves go up, below zero too.</summary>
    internal static int Round(double x) => (int)Math.Floor(x + 0.5);
    internal static long Whole(double x) => (long)Math.Floor(x + 0.5);
}
