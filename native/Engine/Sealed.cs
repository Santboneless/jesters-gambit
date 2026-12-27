// Sealed Fate (extreme.ts, EX1): a game of its own. You predict how many tricks you win *and in which colours*, by taking
// seals; every trick you win lets you give one back, and what is left at the end of a round costs points. The fewest win.
// Rules: docs/RULES.md §10. Five colours, all cards are dealt, 15 to everybody; Crimson is always trump; no Sorcerers or
// Jesters, so following and winning a trick are those of Rules.cs.
//   Predict → Playing (⇄ GiveBack) → RoundOver → (next round) … → GameOver
// As in Game.cs every move gives a new state, players are their seat, and what isn't allowed throws a RuleException.
namespace JestersGambit.Engine;

/// <summary>A player's seals: the coloured ones, in the order of SealedGame.Colours; white jokers (any trick); black ones (penalties).</summary>
public sealed record Seals(int[] Colours, int White = 0, int Black = 0) {
    public static Seals None => new(new int[5]);
    public Seals Copy() => this with { Colours = [.. Colours] };
    public int Coloured => Colours.Sum();
    public int Count => Coloured + White + Black;
    public int Penalty => Coloured * SealedGame.PerColour + Black * SealedGame.PerBlack + White * SealedGame.PerWhite;
}

/// <summary>`Start`: what the doomsayer has before the black seals of the others come off.</summary>
public sealed record SealedConfig(int Players, int MaxRank, int Rounds, int Start) {
    public const int Least = 3, Most = 5, Standard = 7, Low = 5;
    /// <summary>3 players: 1–9 in every colour and 6 rounds; 4: 1–12 and 4 rounds; 5: 1–15 and 5 rounds.</summary>
    public static SealedConfig For(int players, int start = Standard) {
        if (players is < Least or > Most) throw new ArgumentException("Sealed Fate is for 3 to 5 players");
        if (start is < 4 or > 9) throw new ArgumentException("the doomsayer starts at 4 to 9");
        return new(players, players * 3, players == 3 ? 6 : players, start);
    }
}

public enum SealedPhase { Predict, Playing, GiveBack, RoundOver, GameOver }

public abstract record SealedMove {
    /// <summary>So many seals of each colour, in the order of SealedGame.Colours.</summary>
    public sealed record Predict(params int[] Seals) : SealedMove {
        public bool Equals(Predict? other) => other is not null && Seals.SequenceEqual(other.Seals);
        public override int GetHashCode() => Seals.Aggregate(0, HashCode.Combine);
    }
    public sealed record Doom : SealedMove;
    public sealed record Play(Card Card) : SealedMove;
    /// <summary>A colour, by its place in SealedGame.Colours, or SealedGame.White.</summary>
    public sealed record GiveBack(int Seal) : SealedMove;
    public sealed record Next : SealedMove;
}

/// <summary>A finished round, everything by seat. `Took`: the seals as they were right after the prediction.</summary>
public sealed record SealedRound(int Round, int? Doomsayer, Seals[] Took, Seals[] Left, int[] Won, int[] Penalty, int[] Totals);

public sealed class SealedGame {
    /// <summary>The five colours, trump first. The dice of the bots depend on this order.</summary>
    public static readonly Suit[] Colours = [Suit.Hearts, Suit.Diamonds, Suit.Spades, Suit.Clubs, Suit.Black];
    public const Suit Trump = Suit.Hearts;
    /// <summary>In the pool when a round begins; how many cards everybody gets; how many black seals there are in a round.</summary>
    static readonly int[] full = [5, 3, 3, 3, 3];
    public const int Cards = 15, BlackSeals = 6, White = 5;
    /// <summary>What a seal costs that is left at the end of a round.</summary>
    public const int PerColour = 2, PerBlack = 3, PerWhite = 4;
    public static int Of(Suit s) => Array.IndexOf(Colours, s);

    public SealedConfig Config { get; private init; } = null!;
    public Player[] Players { get; private init; } = [];
    readonly uint seed;
    public SealedPhase Phase { get; private set; }
    public int Round { get; private set; }
    public int Dealer { get; private set; }
    int turn;
    public List<Card>[] Hands { get; private set; } = [];
    public int[] Pool { get; private set; } = [];
    public Seals[] Seals { get; private set; } = [];
    /// <summary>What each player took, as soon as they have.</summary>
    public Seals?[] Took { get; private set; } = [];
    /// <summary>Who takes no seals this round and hopes that the others fail.</summary>
    public int? Doomsayer { get; private set; }
    public int BlackLeft { get; private set; }
    public List<Played> Table { get; private set; } = [];
    public int Leader { get; private set; }
    public Trick? LastTrick { get; private set; }
    public int[] Won { get; private set; } = [];
    /// <summary>What the winner of the last trick may choose from, when there is more than one way.</summary>
    public int[] Options { get; private set; } = [];
    public int[] Points { get; private set; } = [];
    public List<SealedRound> History { get; private set; } = [];
    public int Seats => Players.Length;
    /// <summary>Who must move, or null between rounds and at the end.</summary>
    public int? Turn => Phase is SealedPhase.RoundOver or SealedPhase.GameOver ? null : Phase == SealedPhase.GiveBack ? Leader : turn;

    SealedGame(uint seed) => this.seed = seed;
    SealedGame Copy() {
        var g = (SealedGame)MemberwiseClone();
        g.Hands = [.. Hands.Select(h => new List<Card>(h))];
        g.Pool = [.. Pool]; g.Seals = [.. Seals.Select(s => s.Copy())]; g.Took = [.. Took]; g.Table = [.. Table]; g.Won = [.. Won]; g.Points = [.. Points]; g.History = [.. History];
        return g;
    }

    public static SealedGame Start(IEnumerable<Player> players, SealedConfig config, uint seed) {
        Player[] p = [.. players];
        if (p.Length != config.Players) throw new ArgumentException($"the rules are for {config.Players} players, not {p.Length}");
        // Deal moves the dealer on: the last seat deals the first round, and the first seat begins.
        return new SealedGame(seed) { Config = config, Players = p, Dealer = p.Length - 2, Points = new int[p.Length] }.Deal();
    }

    /// <summary>A scene of a lesson: a first round with these cards, fewer than there are in a game.</summary>
    internal static SealedGame Scene(Player[] players, int dealer, Card[][] hands) {
        var g = Start(players, SealedConfig.For(players.Length), 1);
        if (hands.Any(h => h.Length != hands[0].Length) || hands.SelectMany(h => h).Distinct().Count() != hands.Sum(h => h.Length) || hands.SelectMany(h => h).Any(c => Of(c.Suit) < 0 || c.Rank > g.Config.MaxRank)) throw new ArgumentException("these cards can't be dealt");
        g.Hands = [.. hands.Select(h => h.ToList())];
        g.Dealer = dealer;
        g.turn = g.Leader = (dealer + 1) % players.Length;
        return g;
    }

    SealedGame Deal() {
        var g = Copy();
        int n = Seats;
        g.Round++;
        g.Dealer = (g.Dealer + 1) % n;
        var deck = new Deck(Config.MaxRank, 0, 0, Suit.Black).Cards();
        new Rng(Rng.Mix(seed, (uint)g.Round)).Shuffle(deck);
        g.Hands = [.. Enumerable.Range(0, n).Select(i => deck.GetRange(i * Cards, Cards))];
        g.Pool = [.. full];
        g.Seals = [.. Players.Select(_ => Engine.Seals.None)];
        g.Took = new Seals?[n];
        (g.Doomsayer, g.BlackLeft, g.Table, g.LastTrick, g.Won, g.Options) = (null, BlackSeals, [], null, new int[n], []);
        g.turn = g.Leader = (g.Dealer + 1) % n;
        g.Phase = SealedPhase.Predict;
        return g;
    }

    /// <summary>Follow the colour that was led if you can; otherwise anything.</summary>
    public List<Card> Legal(int seat) => Rules.Legal(Hands[seat], Table, Trump, false, true);

    /// <summary>
    /// Whose seals a prediction takes: the pool comes first; when a colour runs out, the other player who holds the most of it
    /// (the nearest to the left of `seat` on a tie), who gets a white seal instead. Null when the table hasn't enough of a colour.
    /// </summary>
    public static List<(int Colour, int From)>? Sources(IReadOnlyList<Seals> seals, int[] pool, int seat, int[] want) {
        int n = seals.Count;
        int[][] held = [.. seals.Select(s => (int[])[.. s.Colours])];
        var takes = new List<(int, int)>();
        for (int c = 0; c < Colours.Length; c++) for (int need = want[c] - pool[c]; need > 0; need--) {
            int best = -1;
            for (int k = 1; k < n; k++) { int s = (seat + k) % n; if (held[s][c] > (best < 0 ? 0 : held[best][c])) best = s; }
            if (best < 0) return null;
            held[best][c]--;
            takes.Add((c, best));
        }
        return takes;
    }

    public SealedGame Apply(int seat, SealedMove move) {
        if (move is SealedMove.Next) return Phase == SealedPhase.RoundOver ? Deal() : throw new RuleException("The round is not over.");
        if (Turn != seat) throw new RuleException("It is not your turn.");
        var g = Copy();
        switch (move) {
            case SealedMove.Predict p: g.Predict(seat, p.Seals); break;
            case SealedMove.Doom:
                if (Phase != SealedPhase.Predict) throw new RuleException("Nobody is predicting now.");
                if (Doomsayer is not null) throw new RuleException("The doomsayer is already taken this round.");
                (g.Doomsayer, g.Took[seat]) = (seat, Engine.Seals.None);
                g.Predicted();
                break;
            case SealedMove.Play p: g.Play(seat, p.Card); break;
            case SealedMove.GiveBack b:
                if (Phase != SealedPhase.GiveBack) throw new RuleException("There is nothing to give back now.");
                if (!Options.Contains(b.Seal)) throw new RuleException("You can't give back that seal for this trick.");
                g.Return(seat, b.Seal);
                (g.Options, g.Phase) = ([], SealedPhase.Playing);
                g.AfterTrick();
                break;
            default: throw new RuleException("That is not a move.");
        }
        return g;
    }

    void Predict(int seat, int[] want) {
        if (Phase != SealedPhase.Predict) throw new RuleException("Nobody is predicting now.");
        if (want.Length != Colours.Length || want.Any(n => n < 0)) throw new RuleException("Pick the seals you want.");
        if (want.Sum(n => (long)n) > Cards) throw new RuleException($"At most {Cards} seals.");
        var takes = Sources(Seals, Pool, seat, want) ?? throw new RuleException("There are not enough seals of that colour at the table.");
        for (int c = 0; c < Colours.Length; c++) { Pool[c] -= Math.Min(want[c], Pool[c]); Seals[seat].Colours[c] += want[c]; }
        foreach (var (c, from) in takes) { Seals[from].Colours[c]--; Seals[from] = Seals[from] with { White = Seals[from].White + 1 }; }
        Took[seat] = Seals[seat].Copy();
        Predicted();
    }
    void Predicted() {
        if (Took.All(t => t is not null)) (Phase, turn) = (SealedPhase.Playing, Leader);
        else turn = (turn + 1) % Seats;
    }

    void Play(int seat, Card card) {
        if (Phase != SealedPhase.Playing) throw new RuleException("Nobody is playing a card now.");
        if (!Hands[seat].Contains(card)) throw new RuleException("That card is not in your hand.");
        if (!Legal(seat).Contains(card)) throw new RuleException("You must follow the colour that was led.");
        Hands[seat].Remove(card);
        Table.Add(new(seat, card));
        if (Table.Count < Seats) { turn = (turn + 1) % Seats; return; }
        int winner = Table[Rules.Winner(Table, Trump)].Seat;
        var options = Returns(winner, Table);
        LastTrick = new([.. Table], winner);
        Won[winner]++;
        Table = [];
        Leader = winner;
        if (options.Length > 1) { (Options, Phase) = (options, SealedPhase.GiveBack); return; }
        if (options.Length == 1) Return(winner, options[0]);
        else if (winner != Doomsayer && BlackLeft > 0) { Seals[winner] = Seals[winner] with { Black = Seals[winner].Black + 1 }; BlackLeft--; } // nothing fits
        AfterTrick();
    }
    /// <summary>
    /// What the winner may give back. Crimson led: a Crimson seal. A Crimson card that trumped another colour: that colour or
    /// Crimson. Otherwise the colour that was led. A white one always. The doomsayer gives back nothing.
    /// </summary>
    int[] Returns(int winner, IReadOnlyList<Played> trick) {
        if (winner == Doomsayer) return [];
        int led = Of(trick[0].Card.Suit), won = Of(trick.First(p => p.Seat == winner).Card.Suit);
        var mine = Seals[winner];
        return [.. (won == 0 && led != 0 ? (int[])[led, 0] : [led]).Where(c => mine.Colours[c] > 0), .. mine.White > 0 ? [White] : (int[])[]];
    }
    void Return(int seat, int seal) {
        if (seal == White) Seals[seat] = Seals[seat] with { White = Seals[seat].White - 1 };
        else { Seals[seat].Colours[seal]--; Pool[seal]++; }
    }
    void AfterTrick() {
        turn = Leader;
        if (Hands.Any(h => h.Count > 0)) return;
        int blacks = Enumerable.Range(0, Seats).Where(s => s != Doomsayer).Sum(s => Seals[s].Black);
        int[] penalty = [.. Enumerable.Range(0, Seats).Select(s => s == Doomsayer ? Math.Max(0, Config.Start - blacks) : Seals[s].Penalty)];
        Points = [.. Points.Zip(penalty, (a, b) => a + b)];
        History.Add(new(Round, Doomsayer, [.. Took.Select(t => t!)], [.. Seals.Select(s => s.Copy())], [.. Won], penalty, [.. Points]));
        Phase = Round >= Config.Rounds ? SealedPhase.GameOver : SealedPhase.RoundOver;
    }
    /// <summary>Those with the fewest points; several share it. Empty before the end.</summary>
    public int[] Winners { get { int best = Points.Min(); return Phase == SealedPhase.GameOver ? [.. Enumerable.Range(0, Seats).Where(s => Points[s] == best)] : []; } }
}

/// <summary>What one player sees. Seals are public, hands are not. The bots and the screen get only this.</summary>
public sealed class SealedView {
    public int You { get; }
    public SealedConfig Config { get; }
    public Player[] Players { get; }
    public SealedPhase Phase { get; }
    public int Round { get; }
    public int Dealer { get; }
    public int? Turn { get; }
    public int[] Pool { get; }
    public Seals[] Seals { get; }
    /// <summary>Who has predicted already.</summary>
    public bool[] Ready { get; }
    public int? Doomsayer { get; }
    public int BlackLeft { get; }
    public IReadOnlyList<Played> Table { get; }
    public Trick? LastTrick { get; }
    public int[] Won { get; }
    public int[] Points { get; }
    public int[] HandCounts { get; }
    public IReadOnlyList<Card> Hand { get; }
    /// <summary>What you may play now; empty when it isn't your turn.</summary>
    public IReadOnlyList<Card> Legal { get; }
    /// <summary>What you may give back now, when you have to choose.</summary>
    public int[] Options { get; }
    public IReadOnlyList<SealedRound> History { get; }
    public int[] Winners { get; }
    public int Seats => Players.Length;
    /// <summary>For whoever picks seals: where these would come from, or null when the table hasn't enough of them.</summary>
    public List<(int Colour, int From)>? Sources(int[] want) => SealedGame.Sources(Seals, Pool, You, want);

    public SealedView(SealedGame g, int you) {
        You = you; Config = g.Config; Players = g.Players; Phase = g.Phase; Round = g.Round; Dealer = g.Dealer; Turn = g.Turn; Pool = g.Pool; Seals = g.Seals; Ready = [.. g.Took.Select(t => t is not null)];
        Doomsayer = g.Doomsayer; BlackLeft = g.BlackLeft; Table = g.Table; LastTrick = g.LastTrick; Won = g.Won; Points = g.Points; HandCounts = [.. g.Hands.Select(h => h.Count)];
        Hand = [.. g.Hands[you]];
        Legal = g.Phase == SealedPhase.Playing && g.Turn == you ? g.Legal(you) : [];
        Options = g.Turn == you ? g.Options : [];
        History = g.History; Winners = g.Winners;
    }
}
