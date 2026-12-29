// What one player sees (view.ts). Bots and the screen get only this, so nobody can peek by mistake.
namespace JestersGambit.Engine;

public sealed class View {
    public int You { get; }
    public Config Config { get; }
    public Mods Mods { get; }
    public Wild? Wild { get; }
    public Player[] Players { get; }
    public Phase Phase { get; }
    public int Round { get; }
    /// <summary>The cards everybody got this round. Not always as many as the round's number (Config.Hands).</summary>
    public int Cards { get; }
    /// <summary>The tricks there are to win this round: the highest bid.</summary>
    public int ToWin { get; }
    public int Dealer { get; }
    public int? Turn { get; }
    public Trump Trump { get; }
    public IReadOnlyList<Played> Table { get; }
    public Trick? LastTrick { get; }
    public IReadOnlyList<Card> SeenCards { get; }
    /// <summary>Your cards; half-blind only those you can see.</summary>
    public IReadOnlyList<Card> Hand { get; }
    public int HiddenCount { get; }
    /// <summary>Half-blind: the cards the others can't see in their own hands, by seat.</summary>
    public IReadOnlyList<Card>[] OthersHidden { get; init; }
    public int[] HandCounts { get; }
    public int?[] Bids { get; }
    /// <summary>The bid each player plays for: under chaos the one that came with the cards.</summary>
    public int?[] PlayBids { get; }
    public int[] Won { get; }
    public int[] Scores { get; }
    public int[]? HandFrom { get; }
    public SideBet? MySideBet { get; }
    public int?[] OriginalBids { get; }
    public bool Adjusting { get; }
    public IReadOnlyList<BidChange> Changes { get; }
    /// <summary>The cards you may play now; empty when it isn't your turn.</summary>
    public IReadOnlyList<Card> Legal { get; }
    public IReadOnlyList<RoundResult> History { get; }
    public Duel? Duel { get; }
    public int? Winner { get; }
    public int[]? TeamScores { get; }
    public int? WinningTeam { get; }
    public int Seats => Players.Length;
    public bool Has(Mods m) => (Mods & m) != 0;
    public int? TeamOf(int seat) => TeamScores is null ? null : seat % (Seats / 2);
    public string? AdjustProblem(int target, int delta) => Game.AdjustProblem(You, target, delta, Bids, ToWin, Mods, Changes);

    public View(Game g, int you) {
        You = you; Config = g.Config; Mods = g.Mods; Wild = g.Wild; Players = g.Players; Phase = g.Phase; Round = g.Round; Cards = g.Cards; ToWin = g.ToWin; Dealer = g.Dealer; Turn = g.Turn; Trump = g.Trump;
        Table = g.Table; LastTrick = g.Tricks.Count > 0 ? g.Tricks[^1] : null; SeenCards = [.. g.Tricks.SelectMany(t => t.Cards.Select(p => p.Card))];
        Hand = [.. g.Hands[you].Where(c => !g.Hidden[you].Contains(c))];
        HiddenCount = g.Shown?.FaceDown ?? g.Hands[you].Count - Hand.Count;
        OthersHidden = [.. Enumerable.Range(0, g.Seats).Select(s => (IReadOnlyList<Card>)(s == you ? [] : g.Hands[s].Where(c => g.Hidden[s].Contains(c)).ToList()))];
        HandCounts = g.Shown?.Cards ?? [.. g.Hands.Select(h => h.Count)];
        Bids = g.Bids; Won = g.Won; Scores = g.Scores; HandFrom = g.HandFrom;
        PlayBids = [.. Enumerable.Range(0, g.Seats).Select(s => g.Bids[g.HandFrom?[s] ?? s])];
        MySideBet = g.SideBets[you]; OriginalBids = g.OriginalBids; Adjusting = g.Phase == Phase.AdjustBids; Changes = g.Changes;
        Legal = g.Phase == Phase.Playing && g.Turn == you ? g.LegalCards(you) : [];
        History = g.History; Duel = g.Duel; Winner = g.Winner; TeamScores = g.TeamScores; WinningTeam = g.WinningTeam;
    }
}
