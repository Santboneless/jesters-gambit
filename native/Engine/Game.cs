// A game as a chain of states: every move gives a new one (game.ts).
//   ChooseTrump → Bidding → AdjustBids → Playing → RoundOver → (next round) … → Duel on a tie → GameOver
// A state is never changed from outside. It knows everything; what a player may see is a View.
namespace JestersGambit.Engine;

public sealed partial class Game {
    public Config Config { get; private set; } = null!;
    public Player[] Players { get; private set; } = [];
    public uint Seed { get; private set; }
    public Phase Phase { get; private set; }
    public int Round { get; private set; }
    /// <summary>The cards everybody gets this round.</summary>
    public int Cards => Config.CardsIn(Round);
    /// <summary>The tricks there are to win this round: the highest bid. As many as cards, or half as many with stacked decks.</summary>
    public int ToWin => Config.TricksIn(Round);
    public int Dealer { get; private set; }
    int turn;
    public List<Card>[] Hands { get; private set; } = [];
    public List<Card> Stock { get; private set; } = [];
    public Trump Trump { get; private set; }
    public Wild? Wild { get; private set; }
    public int?[] Bids { get; private set; } = [];
    public int[] Won { get; private set; } = [];
    public List<Played> Table { get; private set; } = [];
    public int Leader { get; private set; }
    public List<Trick> Tricks { get; private set; } = [];
    public int[] Scores { get; private set; } = [];
    public List<RoundResult> History { get; private set; } = [];
    public Duel? Duel { get; private set; }
    /// <summary>Half-blind: the cards each player can't see in their own hand.</summary>
    public HashSet<Card>[] Hidden { get; private set; } = [];
    public SideBet?[] SideBets { get; private set; } = [];
    public int?[] OriginalBids { get; private set; } = [];
    /// <summary>Double-edged sword: who changes bids, in this order, and the changes so far.</summary>
    public int[]? AdjustOrder { get; private set; }
    int adjusted;
    /// <summary>How many have had the sword so far, while it goes round; otherwise nothing.</summary>
    internal string AdjustIndex => AdjustOrder is null ? "" : adjusted.ToString();
    public List<BidChange> Changes { get; private set; } = [];
    /// <summary>Chaos: whose hand a player holds, once the hands have passed to the left.</summary>
    public int[]? HandFrom { get; private set; }

    public const int HalfBlindMax = 3, DoubleEdgeFrom = 3;
    int N => Players.Length;
    public int Seats => Players.Length;
    /// <summary>Who must move, or null between rounds and at the end.</summary>
    public int? Turn => Phase is Phase.RoundOver or Phase.GameOver ? null : turn;
    /// <summary>The additional rules of this round: those of the game and the one from the wheel.</summary>
    public Mods Mods => Config.Mods | Wild switch { Engine.Wild.HalfBlind => Mods.HalfBlind, Engine.Wild.SideBets => Mods.SideBets, Engine.Wild.DoubleEdge => Mods.DoubleEdge, Engine.Wild.Chaos => Mods.Chaos, _ => 0 };
    bool Has(Mods m) => (Mods & m) != 0;

    Game() { }
    Game Copy() {
        var g = (Game)MemberwiseClone();
        g.Hands = [.. Hands.Select(h => new List<Card>(h))];
        g.Bids = [.. Bids]; g.Won = [.. Won]; g.Table = [.. Table]; g.Tricks = [.. Tricks]; g.Scores = [.. Scores]; g.History = [.. History];
        g.SideBets = [.. SideBets]; g.OriginalBids = [.. OriginalBids]; g.Changes = [.. Changes];
        return g;
    }

    public static Game Start(IEnumerable<Player> players, Config config, uint seed) {
        Player[] p = [.. players];
        if (p.Length != config.Players) throw new ArgumentException($"the rules are for {config.Players} players, not {p.Length}");
        var g = new Game { Config = config, Players = p, Seed = seed, Scores = new int[p.Length], Dealer = (config.FirstDealer - 1 + p.Length) % p.Length };
        return g.Deal();
    }
    /// <summary>The same game with other rules from here on (a boss that rises again).</summary>
    public Game With(Mods more) { var g = Copy(); g.Config = Config with { Mods = Config.Mods | more }; return g; }
    /// <summary>The same game with other names at the table (another theme); everybody stays in their seat.</summary>
    public Game Named(Player[] players) { var g = Copy(); g.Players = players; return g; }
    /// <summary>The same table, but these players toss the coin for it (a drawn battle).</summary>
    public Game WithDuel(params int[] seats) { var g = Copy(); g.TossFor(seats); return g; }

    // ---- a round begins ---------------------------------------------------------------------------------
    Game Deal() {
        var g = Copy();
        g.Round++;
        g.Dealer = (g.Dealer + 1) % N;
        var deck = Config.Deck.Cards();
        new Rng(Rng.Mix(Seed, (uint)g.Round)).Shuffle(deck);
        g.Hands = [.. Players.Select(_ => new List<Card>(g.Cards))];
        int next = 0;
        for (int c = 0; c < g.Cards; c++) for (int k = 1; k <= N; k++) g.Hands[(g.Dealer + k) % N].Add(deck[next++]);
        g.Stock = deck[next..];
        g.Open(g.Spin(Wild));
        return g;
    }
    /// <summary>The cards are dealt: what is turned up, what is hidden, and who begins.</summary>
    void Open(Wild? wild, HashSet<Card>[]? hidden = null) {
        Bids = new int?[N]; SideBets = new SideBet?[N]; OriginalBids = new int?[N]; AdjustOrder = null; adjusted = 0; Changes = []; HandFrom = null;
        Won = new int[N]; Table = []; Tricks = [];
        Leader = (Dealer + 1) % N;
        Wild = wild;
        Hidden = hidden ?? Hide();
        Card? top = Round == Config.Rounds || Stock.Count == 0 ? null : Stock[0];
        Trump = top is { IsNumber: true } t ? new(t, t.Suit, false) : new(top, null, Config.TrumpRule == TrumpRule.LeadEachTrick);
        bool choose = top?.Kind == Kind.Wizard && Config.TrumpRule == TrumpRule.Standard;
        Phase = choose ? Phase.ChooseTrump : Phase.Bidding;
        turn = choose ? Dealer : Leader;
    }
    /// <summary>A scene of a lesson: the round these hands are for, with exactly these cards.</summary>
    internal static Game Scene(Player[] players, Config config, Card[][] hands, Card turnUp, Wild? wild, Card[][] hidden) {
        var deck = config.Deck.Cards();
        foreach (var c in hands.SelectMany(h => h).Append(turnUp)) if (!deck.Remove(c)) throw new ArgumentException($"{c} is dealt twice or not in the deck");
        var g = new Game { Config = config, Players = players, Seed = 1, Scores = new int[players.Length], Round = config.Hands is { } each ? Array.IndexOf(each, hands[0].Length / config.PerTrick) + 1 : hands[0].Length / config.PerTrick, Dealer = config.FirstDealer, Hands = [.. hands.Select(h => h.ToList())], Stock = [turnUp, .. deck] };
        g.Open(wild, [.. hidden.Select(h => h.ToHashSet())]);
        return g;
    }

    /// <summary>The Jester's wheel: from round 2 one rule, never the same twice in a row, none that is on anyway.</summary>
    Wild? Spin(Wild? last) {
        if (!Config.Has(Mods.Wheel) || Round < 2) return null;
        var pool = Enum.GetValues<Wild>().Where(w => w != last && w switch {
            Engine.Wild.HalfBlind => !Config.Has(Mods.HalfBlind), Engine.Wild.SideBets => !Config.Has(Mods.SideBets), Engine.Wild.Chaos => !Config.Has(Mods.Chaos),
            Engine.Wild.DoubleEdge => !Config.Has(Mods.DoubleEdge) && ToWin >= DoubleEdgeFrom, _ => true,
        }).ToArray();
        return pool.Length == 0 ? null : pool[(int)Math.Floor(Stream(0x3117d, Round).Next() * pool.Length)];
    }
    /// <summary>A stream of chance of its own, so that the deals of a seed stay the same whatever else is drawn.</summary>
    Rng Stream(uint which, int n) => new(Rng.Mix(Rng.Mix(Seed, which), (uint)n));

    HashSet<Card>[] Hide() {
        int count = Math.Min(HalfBlindMax, Cards / 2);
        if (!Has(Mods.HalfBlind) || count == 0) return [.. Players.Select(_ => new HashSet<Card>())];
        var rng = Stream(0xb11d, Round);
        return [.. Hands.Select(h => { var ids = h.ToList(); rng.Shuffle(ids); return ids.Take(count).ToHashSet(); })];
    }

    // ---- moves --------------------------------------------------------------------------------------------
    /// <summary>The state after this move. Throws a RuleException, with words for the player, if it isn't allowed.</summary>
    public Game Apply(int seat, Move move) {
        if (Shown is not null) throw new InvalidOperationException("this game is on the server");
        if (move is Move.Next) return Phase == Phase.RoundOver ? Deal() : throw new RuleException("the round is not over");
        if (Turn != seat) throw new RuleException("not your turn");
        var g = Copy();
        switch (move, Phase) {
            case (Move.ChooseTrump m, Phase.ChooseTrump):
                if (!Config.Deck.Suits.Contains(m.Suit)) throw new RuleException("that colour is not in this deck");
                g.Trump = Trump with { Suit = m.Suit, LeadColour = false, ByDealer = true };
                g.Phase = Phase.Bidding;
                g.turn = Leader;
                break;
            case (Move.Bid m, Phase.Bidding): g.PlaceBid(seat, m); break;
            case (Move.Adjust m, Phase.AdjustBids):
                if (AdjustProblem(seat, m.Target, m.Delta, Bids, ToWin, Mods, Changes) is { } why) throw new RuleException(why);
                g.Bids[m.Target] += m.Delta;
                g.Bids[seat] += 2 * m.Delta;
                g.Changes.Add(new(seat, m.Target, m.Delta));
                g.NextAdjuster();
                break;
            case (Move.SkipAdjust, Phase.AdjustBids): g.NextAdjuster(); break;
            case (Move.Play m, Phase.Playing): g.PlayCard(seat, m.Card); break;
            case (Move.Call m, Phase.Duel): g.CallCoin(m.Side); break;
            default: throw new RuleException("not now");
        }
        return g;
    }

    void PlaceBid(int seat, Move.Bid m) {
        if (m.Tricks < 0 || m.Tricks > ToWin) throw new RuleException($"bid a number from 0 to {ToWin}");
        if (m.Side is { } side) {
            if (!Has(Mods.SideBets)) throw new RuleException("side bets are not on in this game");
            if (side.Target == seat || side.Target < 0 || side.Target >= N) throw new RuleException("a side bet is on another player at the table");
            if (side.Tricks < 0 || side.Tricks > ToWin) throw new RuleException($"a side bet is a number of tricks from 0 to {ToWin}");
        }
        bool last = Bids.Count(b => b is not null) == N - 1;
        if (Config.ForbidEvenBids && last && Bids.Sum(b => b ?? 0) + m.Tricks == ToWin) throw new RuleException($"the bids may not add up to {ToWin}");
        Bids[seat] = m.Tricks;
        SideBets[seat] = m.Side;
        if (!last) { turn = (turn + 1) % N; return; }
        OriginalBids = [.. Bids];
        if (Has(Mods.DoubleEdge) && ToWin >= DoubleEdgeFrom) {
            // Whoever bid last knew the most, so they swing first.
            AdjustOrder = [.. Enumerable.Range(0, N).Select(k => (Dealer + N - k) % N)];
            Phase = Phase.AdjustBids;
            turn = AdjustOrder[0];
        } else StartPlay();
    }

    void NextAdjuster() {
        if (++adjusted < N) turn = AdjustOrder![adjusted];
        else StartPlay();
    }

    /// <summary>Hidden cards are turned over, hands pass to the left under chaos, and the first trick begins.</summary>
    void StartPlay() {
        Hidden = [.. Players.Select(_ => new HashSet<Card>())];
        AdjustOrder = null;
        if (Has(Mods.Chaos)) {
            Hands = [.. Enumerable.Range(0, N).Select(s => Hands[(s + N - 1) % N])];
            HandFrom = [.. Enumerable.Range(0, N).Select(s => (s + N - 1) % N)];
        }
        Phase = Phase.Playing;
        turn = Leader;
    }

    public List<Card> LegalCards(int seat) => Rules.Legal(Hands[seat], Table, Trump.Suit, Config.MayTrump, Config.ColourAfterWizard);

    void PlayCard(int seat, Card card) {
        if (!Hands[seat].Contains(card)) throw new RuleException("that card is not in your hand");
        if (!LegalCards(seat).Contains(card)) throw new RuleException(Config.MayTrump && Trump.Suit is not null ? "follow the colour, play a trump, or play a Sorcerer or Jester" : "follow the colour, or play a Sorcerer or Jester");
        Hands[seat].Remove(card);
        Table.Add(new(seat, card));
        // Once round the table; with stacked decks once more.
        if (Table.Count < N * Config.PerTrick) { turn = (turn + 1) % N; return; }
        int winner = Table[Rules.Winner(Table, Trump.Suit)].Seat;
        Tricks.Add(new([.. Table], winner));
        Won[winner]++;
        Table = [];
        Leader = turn = winner;
        if (Tricks.Count == ToWin) Finish();
    }

    // ---- points -------------------------------------------------------------------------------------------
    void Finish() {
        (int AsBidder, int AsHolder)[]? chaos = null;
        if (HandFrom is not null) {
            chaos = new (int, int)[N];
            for (int holder = 0; holder < N; holder++) {
                int bidder = HandFrom[holder];
                var (b, h) = Rules.ChaosScore(Bids[bidder]!.Value, Won[holder]);
                chaos[bidder].AsBidder = b;
                chaos[holder].AsHolder = h;
            }
        }
        var delta = new int[N];
        (SideBet, int)?[]? bets = null;
        for (int s = 0; s < N; s++) {
            delta[s] = chaos is null ? Rules.Score(Bids[s]!.Value, Won[s]) : chaos[s].AsBidder + chaos[s].AsHolder;
            if (SideBets[s] is { } bet) {
                int points = Rules.SideBetScore(bet.Tricks, Won[bet.Target]);
                (bets ??= new (SideBet, int)?[N])[s] = (bet, points);
                delta[s] += points;
            }
            if (Wild == Engine.Wild.DoublePoints) delta[s] *= 2;
            Scores[s] += delta[s];
        }
        History.Add(new() {
            Round = Round, Dealer = Dealer, Trump = Trump.Suit, Wild = Wild, Bids = [.. Bids.Select(b => b!.Value)], Won = [.. Won], Delta = delta, Totals = [.. Scores], SideBets = bets,
            OriginalBids = Changes.Count > 0 ? [.. OriginalBids.Select(b => b!.Value)] : null, Changes = Changes.Count > 0 ? [.. Changes] : null, HandFrom = HandFrom, Chaos = chaos,
        });
        if (Round < Config.Rounds) { Phase = Phase.RoundOver; return; }
        // Teams: the best team wins; tied teams send all their players to the coin.
        var teams = TeamScores;
        int ScoreOf(int s) => teams is null ? Scores[s] : teams[TeamOf(s)];
        int best = Enumerable.Range(0, N).Max(ScoreOf);
        int[] tied = [.. Enumerable.Range(0, N).Where(s => ScoreOf(s) == best).OrderBy(s => Players[s].Bot)]; // people call the coin before bots do
        if ((teams?.Count(t => t == best) ?? tied.Length) < 2) { Phase = Phase.GameOver; return; }
        TossFor(tied);
    }

    void TossFor(int[] seats) {
        var (callers, others) = Halves(seats, 0);
        Duel = new(seats, callers, others, [], null);
        Phase = Phase.Duel;
        turn = callers[0];
    }
    /// <summary>Who stands with whom at the next toss. Two just face each other. More are split by lot into two halves, and the half of the first in the list calls. The players of a team always stand together.</summary>
    (int[] Callers, int[] Others) Halves(int[] left, int tosses) {
        int[][] sides = InTeams && left.Length > 2 ? [.. left.GroupBy(TeamOf).Select(t => t.ToArray())] : [.. left.Select(s => new[] { s })];
        if (sides.Length > 2) Stream(0x1075, tosses + 1).Shuffle(sides);
        var half = sides.Take(sides.Length / 2).SelectMany(s => s).ToHashSet();
        int[] a = [.. left.Where(half.Contains)], b = [.. left.Where(s => !half.Contains(s))];
        return half.Contains(left[0]) ? (a, b) : (b, a);
    }

    public bool InTeams => Config.Has(Mods.Teams);
    public int TeamOf(int seat) => seat % (N / 2);
    /// <summary>The total of each team, or null when everybody plays alone.</summary>
    public int[]? TeamScores => InTeams ? [.. Enumerable.Range(0, N / 2).Select(t => Scores[t] + Scores[t + N / 2])] : null;
    public int? WinningTeam => Phase != Phase.GameOver || TeamScores is not { } t ? null : Duel?.Winner is { } w ? TeamOf(w) : Array.IndexOf(t, t.Max());
    /// <summary>Who has won, at the end of the game (of a team: its first player).</summary>
    public int? Winner => Phase != Phase.GameOver ? null : Duel is not null ? Duel.Winner : WinningTeam ?? Array.IndexOf(Scores, Scores.Max());

    void CallCoin(CoinSide call) {
        var d = Duel!;
        var toss = new Toss(d.Callers, d.Others, call, Stream(0xc014, d.Tosses.Length + 1).Next() < .5 ? CoinSide.Crown : CoinSide.Cap);
        int[] left = toss.Left;
        // One player, or one team, is left.
        bool decided = left.Length == 1 || InTeams && left.Select(TeamOf).Distinct().Count() == 1;
        var (callers, others) = decided ? ([], []) : Halves(left, d.Tosses.Length + 1);
        Duel = d with { Callers = callers, Others = others, Tosses = [.. d.Tosses, toss], Winner = decided ? left[0] : null };
        if (decided) Phase = Phase.GameOver; else turn = callers[0];
    }

    /// <summary>Double-edged sword: why this change isn't possible, or null if it is.</summary>
    internal static string? AdjustProblem(int by, int target, int delta, IReadOnlyList<int?> bids, int most, Mods mods, IEnumerable<BidChange> changes) {
        if (target < 0 || target >= bids.Count || target == by) return "pick another player at the table";
        if (delta == 0) return "the change must be a number other than 0";
        int theirs = (bids[target] ?? 0) + delta, mine = (bids[by] ?? 0) + 2 * delta;
        if (theirs < 0 || theirs > most) return $"their bid would become {theirs}; bids stay between 0 and {most}";
        if (mine < 0 || mine > most) return $"your bid would become {mine}; bids stay between 0 and {most}";
        if ((mods & Mods.DoubleEdgeOnce) != 0 && changes.Any(c => c.Target == target)) return "that player has already been targeted this round";
        return null;
    }
}
