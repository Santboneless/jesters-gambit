// What the recorded games can't show: moves that must be refused, and what a player may not see.
using JestersGambit.Engine;

namespace JestersGambit.Tests;

static class RuleTests {
    static Game New(int n = 4, Mods mods = 0, bool forbid = false, uint seed = 7, int? rounds = null) =>
        Game.Start(Enumerable.Range(0, n).Select(i => new Player($"p{i}", $"P{i}")), new Setup { Players = n, Mods = mods, ForbidEvenBids = forbid, Rounds = rounds }.Build(), seed);
    static Game Bot1(Game g) => g.Apply(g.Turn!.Value, Bot.Choose(new View(g, g.Turn.Value), Level.Medium, new Rng(g.Seed + (uint)g.Won.Sum()).Next)!);
    /// <summary>Bots play until this is true.</summary>
    static Game Until(Game g, Func<Game, bool> stop) {
        for (int i = 0; i < 20_000; i++) { if (stop(g)) return g; g = g.Turn is null ? g.Apply(-1, new Move.Next()) : Bot1(g); }
        throw new InvalidOperationException("never happened");
    }
    static void Refused(Game g, int seat, Move m, string why) {
        try { g.Apply(seat, m); } catch (RuleException e) { That(e.Message.Contains(why), $"refused with \"{e.Message}\", not \"{why}\""); return; }
        That(false, $"{m} was allowed");
    }
    static void That(bool ok, string what) { if (!ok) throw new InvalidOperationException(what); }

    public static readonly (string Name, Action Run)[] All = [
        ("only the player whose turn it is may move", () => {
            var g = New();
            Refused(g, (g.Turn!.Value + 1) % 4, new Move.Bid(0), "not your turn");
            Refused(g, g.Turn.Value, new Move.Play(g.Hands[g.Turn.Value][0]), "not now");
            Refused(g, -1, new Move.Next(), "not over");
        }),
        ("how a bid stands: open, exactly reached, one too many, out of reach", () => {
            foreach (var (bid, won, left, stand) in ((int, int, int, Stand)[])[(2, 1, 1, Stand.Open), (2, 2, 3, Stand.Exact), (0, 0, 5, Stand.Exact), (1, 1, 0, Stand.Exact), (0, 1, 4, Stand.Over), (3, 1, 1, Stand.Short), (1, 0, 0, Stand.Short)])
                That(Rules.Stands(bid, won, left) == stand, $"bid {bid}, won {won}, {left} left: {Rules.Stands(bid, won, left)}");
        }),
        ("a short game has as many rounds as in the web version (D-108)", () => {
            // The numbers of the server's test: about a quarter of an hour, and no more than a small deck allows.
            int Short(int n, int? per = null) => new Setup { Players = n, CardsPerColour = per }.ShortRounds();
            That(Short(3) == 10 && Short(4) == 9 && Short(5) == 8 && Short(6) == 7, $"3 to 6 players: {Short(3)}, {Short(4)}, {Short(5)}, {Short(6)}");
            That(Short(6, 5) == 4, $"6 players with 5 cards per colour: {Short(6, 5)}");
        }),
        ("a bid lies between 0 and the cards in hand", () => {
            var g = New();
            Refused(g, g.Turn!.Value, new Move.Bid(-1), "0 to 1");
            Refused(g, g.Turn.Value, new Move.Bid(2), "0 to 1");
        }),
        ("the last bidder can't make the bids add up", () => {
            var g = Until(New(forbid: true), x => x.Phase == Phase.Bidding && x.Round == 3 && x.Bids.Count(b => b is not null) == 3 && x.Bids.Sum(b => b ?? 0) <= 3);
            int last = g.Turn!.Value, bad = 3 - g.Bids.Sum(b => b ?? 0);
            That(Bot.Forbidden(new View(g, last)) == bad, "the bot knows which bid");
            Refused(g, last, new Move.Bid(bad), "add up");
        }),
        ("stacked decks: two cards from everybody to a trick, bids up to the tricks, and of equal cards the first one counts (EX10)", () => {
            foreach (int n in (int[])[3, 4, 7, 12]) foreach (int decks in (int[])[2, 3]) {
                var c = new Setup { Players = n, Mods = Mods.Stacked, Decks = decks }.Build();
                var all = c.Deck.Cards();
                That(all.Count == c.Deck.Size && all.Distinct().Count() == all.Count && all.Select(x => x.Id).Distinct().Count() == all.Count, $"{n} players, {decks} decks: a card twice");
                That(all.All(x => Card.Parse(x.Id) == x), "a card is read as it was written");
                That(c.CardsIn(c.Rounds) == 2 * c.Rounds && c.CardsIn(c.Rounds) <= 20 && c.CardsIn(c.Rounds) * n <= c.Deck.Size, $"{c.Rounds} rounds with {n} players");
            }
            var g = Until(New(3, Mods.Stacked), x => x.Phase == Phase.Bidding && x.Round == 2);
            That(g.Hands.All(h => h.Count == 4) && g.ToWin == 2, "four cards and two tricks");
            Refused(g, g.Turn!.Value, new Move.Bid(3), "from 0 to 2");
            var half = Until(g, x => x.Table.Count == 3);
            That(half.Tricks.Count == 0 && half.Turn == half.Table[0].Seat, "once more round the table");
            Played Lay(int seat, string card) => new(seat, Card.Parse(card));
            That(Rules.Winner([Lay(0, "H2"), Lay(1, "H13b"), Lay(2, "H13"), Lay(0, "D1"), Lay(1, "D2"), Lay(2, "D3")], Suit.Spades) == 1, "of two Dragons the first");
            That(Rules.Winner([Lay(0, "S13b"), Lay(1, "Z2"), Lay(2, "Z1"), Lay(0, "S13"), Lay(1, "D2"), Lay(2, "D3")], Suit.Spades) == 1, "of two Sorcerers the first");
        }),
        ("colours must be followed, and cards must be yours", () => {
            var g = Until(New(), x => x.Phase == Phase.Playing && x.Table.Count > 0 && x.LegalCards(x.Turn!.Value).Count < x.Hands[x.Turn.Value].Count);
            int s = g.Turn!.Value;
            var bad = g.Hands[s].First(c => !g.LegalCards(s).Contains(c));
            Refused(g, s, new Move.Play(bad), "follow the colour");
            Refused(g, s, new Move.Play(g.Hands[(s + 1) % 4][0]), "not in your hand");
        }),
        ("side bets need their rule, and another player", () => {
            var g = New();
            Refused(g, g.Turn!.Value, new Move.Bid(0, new(0, 0)), "not on");
            g = New(mods: Mods.SideBets);
            Refused(g, g.Turn!.Value, new Move.Bid(0, new(g.Turn.Value, 0)), "another player");
        }),
        ("a tie of two is one toss, and only the first of them calls", () => {
            var g = New().WithDuel(0, 2);
            Refused(g, 2, new Move.Call(CoinSide.Crown), "not your turn");
            var (crown, cap) = (g.Apply(0, new Move.Call(CoinSide.Crown)), g.Apply(0, new Move.Call(CoinSide.Cap)));
            That(crown.Phase == Phase.GameOver && cap.Phase == Phase.GameOver && crown.Winner != cap.Winner, "one toss, and the call counts");
            That(crown.Duel!.Tosses[0].Result == cap.Duel!.Tosses[0].Result, "the coin falls as it falls");
        }),
        ("a move never changes the table before it", () => {
            var g = Until(New(mods: Mods.Chaos | Mods.DoubleEdge | Mods.HalfBlind | Mods.SideBets), x => x.Phase == Phase.Playing && x.Round == 5);
            string All() => string.Join("|", g.Hands.Select(h => string.Join(" ", h))) + string.Join(",", g.Bids) + string.Join(",", g.Won) + string.Join(" ", g.Table) + g.Tricks.Count + g.History.Count;
            var before = All();
            Until(g, x => x.Round == 8);
            That(All() == before, "it did");
        }),
        ("a player sees neither other hands nor, half-blind, all of their own", () => {
            var g = Until(New(mods: Mods.HalfBlind), x => x.Phase == Phase.Bidding && x.Round == 6);
            var v = new View(g, 1);
            That(v.HiddenCount == 3 && v.Hand.Count == 3 && !v.Hand.Any(g.Hidden[1].Contains), "own hidden cards");
            That(v.OthersHidden[1].Count == 0 && v.OthersHidden[2].Count == 3, "the others' hidden cards");
        }),
        ("bosses at every difficulty can be played to an end", () => {
            foreach (var b in Bosses.All) foreach (var d in Enum.GetValues<Difficulty>()) {
                var boss = b.At(d);
                var battle = new Battle(boss, Battle.Players(boss, "Ana"), []);
                That(battle.BossLife == boss.Life.Boss && battle.Won is null && boss.Lines["greet"].Length > 0, boss.Name);
            }
        }),
        ("Nerine has stacked decks in the story and her lullaby on the Road, in every theme", () => {
            var (here, there) = (Bosses.ById("siren"), Bosses.OnRoad("siren"));
            That(here.Mods == Mods.Stacked && !here.Lulls && there.Mods == 0 && there.Lulls, "her rules");
            foreach (var look in (string[])["medieval", "clockwork"]) {
                That(here.Dress(look).Twists[0].Title == "Stacked decks" && there.Dress(look).Twists[0].Title != "Stacked decks", look);
                That(here.Dress(look).Strategy != there.Dress(look).Strategy, look);
            }
        }),
        ("Dax plays two against two, King Ralf's table has seven seats", () => {
            That(string.Join(" ", Battle.Players(Bosses.ById("demon"), "Ana").Select(p => p.Id)) == "you boss mate head2", "Dax's table");
            That(string.Join(" ", Battle.Players(Bosses.ById("king"), "Ana").Select(p => p.Id)) == "you guest1 guest2 guest3 boss guest4 guest5", "the banquet");
            That(Bosses.ById("demon").Dress("clockwork").Mate is { } c && c != Bosses.ById("demon").Mate, "the partner has no costume");
        }),
        ("another theme gives the bosses other names and words, and nothing else", () => {
            foreach (var b in Bosses.All) {
                var hard = b.At(Difficulty.Hard);
                var c = hard.Dress("clockwork");
                That(c.Name != b.Name && c.Lines.Keys.Order().SequenceEqual(b.Lines.Keys.Order()), $"{b.Id} has no costume");
                That(c.Heads.Length == b.Heads.Length && c.Bystanders.Length == b.Bystanders.Length && c.Twists.Select(t => t.Modifier).SequenceEqual(b.Twists.Select(t => t.Modifier)), $"{b.Id}: other seats or rules");
                That(c with { Name = b.Name, Title = b.Title, Strategy = b.Strategy, Twists = b.Twists, Heads = b.Heads, HeadTag = b.HeadTag, Bystanders = b.Bystanders, Mate = b.Mate, Lines = b.Lines, Rise = b.Rise, She = b.She, Slept = b.Slept } == hard, $"{b.Id} plays differently");
                That(c.Dress("medieval") == hard && b.Dress("no such theme") == b, $"{b.Id} does not come back");
            }
        }),
    ];
}
