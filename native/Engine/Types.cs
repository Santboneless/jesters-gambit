// What a game is made of. The rules are those of docs/RULES.md; packages/game-engine is the same engine for the web
// version, and both must always play the same (Tests/Parity.cs).
namespace JestersGambit.Engine;

public enum Kind { Number, Wizard, Jester }
/// <summary>The four colours, and the two extra ones of bigger decks.</summary>
public enum Suit { Hearts, Diamonds, Clubs, Spades, White, Black }

public readonly record struct Card(Kind Kind, Suit Suit, int Rank) {
    /// <summary>The Crown (D-157): a trump above every other card, only on the Road, and only one.</summary>
    public bool IsCrown { get; private init; }
    public static Card Crown(Suit suit, int rank) => new(Kind.Number, suit, rank) { IsCrown = true };
    public static Card Number(Suit suit, int rank) => new(Kind.Number, suit, rank);
    /// <summary>Stacked decks (EX10): 0 for the first deck; 1 and 2 are the same card of the second and third one.</summary>
    public int Copy { get; init; }
    /// <summary>Only for the picture: whoever this card stands for is no card but the boss with this number, counted from 1 (Story.CardOf). 0 in every game.</summary>
    public byte Boss { get; init; }
    /// <summary>For Sorcerers and Jesters `n` only tells them apart.</summary>
    public static Card Wizard(int n) => new(Kind.Wizard, 0, n);
    public static Card Jester(int n) => new(Kind.Jester, 0, n);
    public bool IsNumber => Kind == Kind.Number;
    public bool Is(Suit? suit) => Kind == Kind.Number && Suit == suit;
    /// <summary>"H13", "W5" (white 5), "Z2" (Sorcerer), "N4" (Jester); "H13b" and "H13c" in the second and third of stacked decks.</summary>
    public string Id => IsCrown ? "crown" : (Kind switch { Kind.Wizard => 'Z', Kind.Jester => 'N', _ => "HDCSWB"[(int)Suit] }) + Rank.ToString() + (Copy switch { 1 => "b", 2 => "c", _ => "" });
    public static Card Parse(string id) {
        int copy = id[^1] switch { 'b' => 1, 'c' => 2, _ => 0 }, n = int.Parse(id.AsSpan(1, id.Length - (copy > 0 ? 2 : 1)));
        return (id[0] switch { 'Z' => Wizard(n), 'N' => Jester(n), var c => Number((Suit)"HDCSWB".IndexOf(c), n) }) with { Copy = copy };
    }
    /// <summary>In your hand: by colour and rank; Sorcerers first, Jesters last.</summary>
    public int Order => Kind switch { Kind.Wizard => -100 + Rank, Kind.Jester => 100_000 + Rank, _ => (int)Suit * 1000 + Rank } * 3 + Copy;
    public override string ToString() => Id;
}

/// <summary>A player. Everywhere else players are their seat: 0, 1, 2 … clockwise.</summary>
public sealed record Player(string Id, string Name, bool Bot = false);

/// <summary>Ranks 1 to MaxRank in every colour, and the special cards.</summary>
public sealed record Deck(int MaxRank, int Wizards, int Jesters, params Suit[] Extra) {
    public Suit[] Suits { get; } = [Suit.Hearts, Suit.Diamonds, Suit.Clubs, Suit.Spades, .. Extra];
    /// <summary>Stacked decks (EX10): every coloured card is there this many times. Sorcerers and Jesters are not multiplied.</summary>
    public int Copies { get; init; } = 1;
    public int Size => Suits.Length * MaxRank * Copies + Wizards + Jesters;
    public List<Card> Cards() {
        var cards = new List<Card>(Size);
        foreach (var s in Suits) for (int r = 1; r <= MaxRank; r++) cards.Add(Card.Number(s, r));
        int one = cards.Count;
        for (int copy = 1; copy < Copies; copy++) for (int i = 0; i < one; i++) cards.Add(cards[i] with { Copy = copy });
        for (int i = 1; i <= Wizards; i++) cards.Add(Card.Wizard(i));
        for (int i = 1; i <= Jesters; i++) cards.Add(Card.Jester(i));
        return cards;
    }
}

/// <summary>Additional rules a game can have. See RULES.md for each of them. Stacked: several decks in one, and two cards from everybody to every trick (EX10).</summary>
[Flags] public enum Mods { None = 0, HalfBlind = 1, Teams = 2, SideBets = 4, DoubleEdge = 8, DoubleEdgeOnce = 16, Chaos = 32, Wheel = 64, Stacked = 128 }
/// <summary>What the Jester's wheel can land on, in the order of the web version (the dice depend on it).</summary>
public enum Wild { HalfBlind, SideBets, DoubleEdge, Chaos, DoublePoints }

/// <summary>What happens when a Sorcerer, a Jester or nothing is turned up: every trick's lead colour, or the usual way.</summary>
public enum TrumpRule { LeadEachTrick, Standard }

public sealed record Config {
    public required int Players { get; init; }
    public bool Expanded { get; init; }
    public string Preset { get; init; } = "original";
    public required Deck Deck { get; init; }
    public required int Rounds { get; init; }
    /// <summary>Another number of tricks for every round, e.g. 5, 3, 6, 8 (the daily deal, D-122). Null: round r has r tricks.</summary>
    public int[]? Hands { get; init; }
    /// <summary>How many cards everybody plays to a trick: one, or two with stacked decks.</summary>
    public int PerTrick => Has(Mods.Stacked) ? Setup.StackedCards : 1;
    /// <summary>How many tricks there are to win in this round: the highest bid.</summary>
    public int TricksIn(int round) => Hands is { } h && round >= 1 && round <= h.Length ? h[round - 1] : round;
    /// <summary>How many cards every player gets in this round.</summary>
    public int CardsIn(int round) => TricksIn(round) * PerTrick;
    public bool ForbidEvenBids { get; init; }
    public TrumpRule TrumpRule { get; init; }
    public bool MayTrump { get; init; } = true;
    public bool ColourAfterWizard { get; init; } = true;
    public int FirstDealer { get; init; }
    public Mods Mods { get; init; }
    public bool Has(Mods m) => (Mods & m) != 0;
}

/// <summary>Trump of a round. LeadColour: none; in each trick the colour that is led is the one to beat.</summary>
public readonly record struct Trump(Card? Card, Suit? Suit, bool LeadColour, bool ByDealer = false);
public readonly record struct Played(int Seat, Card Card);
public sealed record Trick(Played[] Cards, int Winner);
public readonly record struct BidChange(int By, int Target, int Delta);
public readonly record struct SideBet(int Target, int Tricks);

/// <summary>A finished round, everything by seat.</summary>
public sealed record RoundResult {
    public required int Round { get; init; }
    public required int Dealer { get; init; }
    public Suit? Trump { get; init; }
    public Wild? Wild { get; init; }
    public required int[] Bids { get; init; }
    public required int[] Won { get; init; }
    public required int[] Delta { get; init; }
    public required int[] Totals { get; init; }
    public (SideBet Bet, int Points)?[]? SideBets { get; init; }
    public int[]? OriginalBids { get; init; }
    public BidChange[]? Changes { get; init; }
    /// <summary>Chaos: whose hand each player held, and the points of each as bidder and as holder.</summary>
    public int[]? HandFrom { get; init; }
    public (int AsBidder, int AsHolder)[]? Chaos { get; init; }
    /// <summary>Did they miss the bid they played for? Under chaos that is the one that came with their cards. (Their points don't say it: a side bet or somebody else's cards count there, too.)</summary>
    public bool Missed(int seat) => Bids[HandFrom?[seat] ?? seat] != Won[seat];
}

/// <summary>The two sides of the coin: a crown, and a fool's cap.</summary>
public enum CoinSide { Crown, Cap }
/// <summary>One toss: who stood together, what the first of the callers called for all of them, and how the coin fell.</summary>
public readonly record struct Toss(int[] Callers, int[] Others, CoinSide Call, CoinSide Result) { public int[] Left => Call == Result ? Callers : Others; public int[] Out => Call == Result ? Others : Callers; }
/// <summary>A tie for first place: the players stand in two halves, one calls a side of the coin for theirs, and the half that is wrong is out, until one is left (D-161). Two players: one toss. Once it is decided, both halves are empty.</summary>
public sealed record Duel(int[] Players, int[] Callers, int[] Others, Toss[] Tosses, int? Winner);

public enum Phase { ChooseTrump, Bidding, AdjustBids, Playing, RoundOver, Duel, GameOver }

/// <summary>A move. Next deals the next round.</summary>
public abstract record Move {
    public sealed record ChooseTrump(Suit Suit) : Move;
    public sealed record Bid(int Tricks, SideBet? Side = null) : Move;
    public sealed record Play(Card Card) : Move;
    public sealed record Call(CoinSide Side) : Move;
    public sealed record Adjust(int Target, int Delta) : Move;
    public sealed record SkipAdjust : Move;
    public sealed record Next : Move;
}

/// <summary>A move that isn't allowed, with the reason for the player.</summary>
public sealed class RuleException(string why) : Exception(why);
