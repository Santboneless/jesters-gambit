// Which games can be set up: players, deck, length (config.ts).
namespace JestersGambit.Engine;

public sealed record Setup {
    public required int Players { get; init; }
    /// <summary>12 players: "balanced", "proportional" or "conservative".</summary>
    public string? Preset { get; init; }
    public Suit[] Extra { get; init; } = [];
    public int? CardsPerColour { get; init; }
    public int? Wizards { get; init; }
    public int? Rounds { get; init; }
    /// <summary>Instead of `Rounds`: how many cards each round deals, in this order.</summary>
    public int[]? Hands { get; init; }
    public bool ForbidEvenBids { get; init; }
    public TrumpRule TrumpRule { get; init; }
    public bool MayTrump { get; init; } = true;
    public bool ColourAfterWizard { get; init; } = true;
    public int FirstDealer { get; init; }
    public Mods Mods { get; init; }
    /// <summary>With Mods.Stacked: 2 or 3 decks in one.</summary>
    public int Decks { get; init; } = 2;

    public const int MaxRounds = 20, ExpandedRounds = 10, MinPlayers = 3, MaxPlayers = 12, MinCards = 5, MaxCards = 30, StackedCards = 2, StackedSpecials = 4;
    static readonly Deck Original = new(13, 4, 4);
    static readonly Dictionary<string, Deck> Twelve = new() { ["balanced"] = new(27, 6, 6), ["proportional"] = new(26, 8, 8), ["conservative"] = new(28, 4, 4) };

    /// <summary>The usual number of rounds, and the most this deck allows.</summary>
    public (int Standard, int Most) Limits() {
        var c = (this with { Rounds = null, Hands = null }).Build();
        return (c.Rounds, Math.Min(MaxRounds, c.Deck.Size / c.Players) / c.PerTrick);
    }

    /// <summary>Roughly how many minutes a game takes (gameMinutes in shared-types): 6 s per bid, 3 s per card, 2.3 s per trick, 8 s between rounds.</summary>
    public static double Minutes(int players, int rounds, int perTrick = 1) {
        double tricks = rounds * (rounds + 1) / 2;
        return (rounds * players * 6 + tricks * players * 3 * perTrick + tricks * 2.3 + rounds * 8) / 60;
    }
    /// <summary>The rounds of a short game with this deck, about a quarter of an hour (D-108).</summary>
    public int ShortRounds() {
        int full = Limits().Standard, n = 1;
        while (n < full && Minutes(Players, n + 1, (Mods & Mods.Stacked) != 0 ? StackedCards : 1) < 17) n++;
        return n;
    }

    public Config Build() {
        if (Players is < MinPlayers or > MaxPlayers) throw new ArgumentException($"{MinPlayers} to {MaxPlayers} players");
        if (CardsPerColour is < MinCards or > MaxCards) throw new ArgumentException($"{MinCards} to {MaxCards} cards per colour");
        if ((Mods & Mods.Teams) != 0 && Players % 2 != 0) throw new ArgumentException("teams need an even number of players");
        if (FirstDealer < 0 || FirstDealer >= Players) throw new ArgumentException("the first dealer must be a seat");
        // Stacked decks (EX10): every coloured card several times, but at most four Sorcerers and four Jesters (D-192). Everybody needs two cards for every trick.
        bool stacked = (Mods & Mods.Stacked) != 0;
        if (stacked && Decks is not (2 or 3)) throw new ArgumentException("stacked decks are 2 or 3 decks");
        int copies = stacked ? Decks : 1, perTrick = stacked ? StackedCards : 1;
        bool custom = Extra.Length > 0 || CardsPerColour is not null || Wizards is not null, big = Players > 6;
        Deck deck;
        string preset;
        int most;
        if (!big) {
            deck = new(CardsPerColour ?? Original.MaxRank, Wizards ?? Original.Wizards, Original.Jesters, Extra) { Copies = copies };
            preset = custom ? "custom" : "original";
            if (stacked) deck = Few(deck);
            most = deck.Size / Players / perTrick;
        } else {
            preset = Preset ?? "balanced";
            var d = preset == "balanced" ? Balanced(Players, 4 + Extra.Length) : Players == 12 && Twelve.TryGetValue(preset, out var t) ? t : throw new ArgumentException($"no deck \"{preset}\" for {Players} players");
            deck = new(CardsPerColour ?? d.MaxRank, d.Wizards, d.Jesters, Extra) { Copies = copies };
            if (stacked) deck = Few(deck);
            most = custom || stacked ? deck.Size / Players / perTrick : ExpandedRounds;
        }
        if (most < 1) throw new ArgumentException("too few cards for so many players");
        // Nobody ever holds more than MaxRounds cards: with stacked decks that is half as many rounds.
        most = Math.Min(most, MaxRounds / perTrick);
        // A bigger deck doesn't make the game longer by itself (D-068).
        int rounds = Rounds ?? Math.Min(most, big ? ExpandedRounds : Original.Size / Players);
        if (rounds < 1 || rounds > most) throw new ArgumentException($"1 to {most} rounds");
        if (Hands is { } h) {
            if (Rounds is not null) throw new ArgumentException("give either the rounds or the cards of each round");
            if (h.Length is 0 or > MaxRounds || h.Any(c => c < 1 || c > most)) throw new ArgumentException($"every round deals 1 to {most} cards");
            rounds = h.Length;
        }
        return new() {
            Hands = Hands, Players = Players, Expanded = big, Preset = preset, Deck = deck, Rounds = rounds, ForbidEvenBids = ForbidEvenBids, TrumpRule = TrumpRule,
            MayTrump = MayTrump, ColourAfterWizard = ColourAfterWizard, FirstDealer = FirstDealer, Mods = Mods,
        };
    }

    static Deck Few(Deck d) => d with { Wizards = Math.Min(d.Wizards, StackedSpecials), Jesters = Math.Min(d.Jesters, StackedSpecials) };
    static Deck Balanced(int players, int colours) {
        int s = 4 + (int)Math.Ceiling((players - 6) / 4.0);
        return new((int)Math.Ceiling((ExpandedRounds * players - 2 * s) / (double)colours), s, s);
    }
}
