// A game as the server shows it to one player (PlayerView in packages/game-engine/src/view.ts). It becomes a Game like any
// other, so that the table needs no second set of eyes, but it holds only what this player may know: of the others' cards
// how many there are, and no seed and no stock. Nobody can move in it; that happens on the server (Wire.cs).
using System.Text.Json;

namespace JestersGambit.Engine;

public sealed partial class Game {
    /// <summary>Only in a game that was sent: how many cards each player holds, and how many of yours lie face down for you.</summary>
    public (int[] Cards, int FaceDown)? Shown { get; private init; }

    static readonly string[] phases = ["chooseTrump", "bidding", "adjustBids", "playing", "roundOver", "duel", "gameOver"], wilds = ["halfBlind", "sideBets", "doubleEdge", "chaos", "doublePoints"];
    internal static readonly string[] SuitNames = ["hearts", "diamonds", "clubs", "spades", "white", "black"];
    /// <summary>The names of the modes, in the order of `Mods`.</summary>
    internal static readonly string[] ModNames = ["halfBlind", "teams", "sideBets", "doubleEdge", "doubleEdgeOnce", "chaos", "wild", "stacked"];

    /// <summary>Throws if it makes no sense: better no picture than a wrong one.</summary>
    internal static (Game Game, int You) Seen(JsonElement view) {
        static JsonElement? Maybe(JsonElement of, string name) => of.TryGetProperty(name, out var e) && e.ValueKind is not (JsonValueKind.Null or JsonValueKind.Undefined) ? e : null;
        static int Number(JsonElement of, string name) => of.GetProperty(name).GetInt32();
        static bool Is(JsonElement of, string name) => Maybe(of, name)?.GetBoolean() ?? false;
        static T Named<T>(string[] names, JsonElement e) where T : struct, Enum => Array.IndexOf(names, e.GetString()) is >= 0 and var i ? Enum.GetValues<T>()[i] : throw new FormatException($"no {typeof(T).Name} \"{e.GetString()}\"");
        static Card CardOf(JsonElement e) {
            var id = Wire.Key(e.GetProperty("id"));
            if (id.Length is < 2 or > 4 || !"HDCSWBZN".Contains(id[0]) || !id[1..].TrimEnd('b', 'c').All(char.IsAsciiDigit) || Card.Parse(id) is not { Rank: >= 1 and <= Setup.MaxCards } card) throw new FormatException($"no card \"{id}\"");
            return card;
        }
        static List<Card> CardsOf(JsonElement e) => [.. e.EnumerateArray().Select(CardOf)];

        var people = view.GetProperty("players").EnumerateArray().ToArray();
        int n = people.Length;
        if (n is < Setup.MinPlayers or > Setup.MaxPlayers) throw new FormatException($"{n} players");
        Player[] players = [.. people.Select(p => new Player(Wire.Key(p.GetProperty("id")), Wire.Clean(Wire.Loose(p.GetProperty("name")))))];
        if (players.Select(p => p.Id).Distinct().Count() != n) throw new FormatException("the same player twice");
        int Seat(string? id) => Array.FindIndex(players, p => p.Id == id) is >= 0 and var s ? s : throw new FormatException("a player who isn't at the table");
        int SeatOf(JsonElement e) => Seat(e.GetString());
        int? SeatIn(JsonElement of, string name) => Maybe(of, name) is { } e ? SeatOf(e) : null;
        // By player, as the web version keeps it: by seat here.
        T?[] By<T>(JsonElement? of, Func<JsonElement, T> read) where T : struct => [.. players.Select(p => of is { } o && Maybe(o, p.Id) is { } e ? read(e) : (T?)null)];
        int[] Numbers(JsonElement of, string name) => [.. By(of.GetProperty(name), e => e.GetInt32()).Select(x => x ?? throw new FormatException($"{name} without a player"))];
        List<Played> Cards(JsonElement e) => [.. e.EnumerateArray().Select(p => new Played(SeatOf(p.GetProperty("playerId")), CardOf(p.GetProperty("card"))))];
        BidChange[] ChangesOf(JsonElement e) => [.. e.EnumerateArray().Select(c => new BidChange(SeatOf(c.GetProperty("by")), SeatOf(c.GetProperty("target")), Number(c, "delta")))];
        SideBet BetOf(JsonElement e) => new(SeatOf(e.GetProperty("target")), Number(e, "tricks"));

        int you = SeatOf(view.GetProperty("you"));
        Wild? wild = Maybe(view, "wild") is { } w ? Named<Wild>(wilds, w) : null;
        var c = view.GetProperty("config");
        var deck = c.GetProperty("deck");
        // The server adds the wheel's rule to those of the game; here they are kept apart, and the wheel never lands on one that is on anyway.
        var mods = Maybe(c, "modifiers") is { } m ? ReadMods(m) : 0;
        mods &= ~(wild switch { Engine.Wild.HalfBlind => Mods.HalfBlind, Engine.Wild.SideBets => Mods.SideBets, Engine.Wild.DoubleEdge => Mods.DoubleEdge, Engine.Wild.Chaos => Mods.Chaos, _ => (Mods)0 });
        var config = new Config {
            Players = n, Expanded = c.GetProperty("mode").GetString() == "expanded", Preset = c.GetProperty("preset").GetString()!, Rounds = Number(c, "rounds"), Hands = Maybe(c, "hands") is { } each ? [.. each.EnumerateArray().Select(e => e.GetInt32())] : null, FirstDealer = Number(c, "firstDealer"), Mods = mods,
            Deck = new(Number(deck, "maxRank"), Number(deck, "wizards"), Number(deck, "jesters"), Maybe(deck, "extraSuits") is { } extra ? [.. extra.EnumerateArray().Select(e => Named<Suit>(SuitNames, e))] : []) { Copies = Maybe(deck, "decks")?.GetInt32() ?? 1 },
            ForbidEvenBids = Is(c, "forbidBidSumEqualsHandSize"), TrumpRule = c.GetProperty("trumpRule").GetString() == "standard" ? TrumpRule.Standard : TrumpRule.LeadEachTrick,
            MayTrump = Is(c, "mayTrumpInsteadOfFollowing"), ColourAfterWizard = Is(c, "colourAfterWizardLead"),
        };

        var phase = Named<Phase>(phases, view.GetProperty("phase"));
        int round = Number(view, "round");
        int? turn = SeatIn(view, "currentPlayer");
        var hand = CardsOf(view.GetProperty("hand"));
        var hidden = By(Maybe(view, "othersHidden"), e => e);
        var from = people.Select(p => SeatIn(p, "holdsHandOf")).ToArray();
        var trump = view.GetProperty("trump");
        var table = Cards(view.GetProperty("currentTrick"));
        var adjust = Maybe(view, "adjust");
        int[] won = [.. people.Select(p => Number(p, "tricksWon"))];
        // Not always as many cards as the round's number (Config.Hands, D-122), and with stacked decks two for every trick.
        int cards = Number(view, "handSize"), toWin = config.TricksIn(round);
        if (cards is < 1 or > Setup.MaxRounds || cards != config.CardsIn(round)) throw new FormatException($"{cards} cards in round {round}");
        if (won.Any(w => w < 0 || w > toWin) || won.Sum() > toWin) throw new FormatException($"{string.Join(", ", won)} tricks with {cards} cards");
        // Only the last trick is sent; of the others it is enough that there were some.
        var tricks = new List<Trick>();
        if (Maybe(view, "lastTrick") is { } last) {
            for (int i = 1; i < won.Sum(); i++) tricks.Add(new([], 0));
            tricks.Add(new([.. Cards(last.GetProperty("cards"))], SeatOf(last.GetProperty("winner"))));
        }
        Duel? duel = null;
        if (Maybe(view, "duel") is { } d) {
            int[] Seats(JsonElement of, string name) => [.. of.GetProperty(name).EnumerateArray().Select(SeatOf)];
            CoinSide SideIn(JsonElement of, string name) => of.GetProperty(name).GetString() switch { "crown" => CoinSide.Crown, "cap" => CoinSide.Cap, var x => throw new FormatException($"a coin with a side called {x}") };
            duel = new(Seats(d, "players"), Seats(d, "callers"), Seats(d, "others"), [.. d.GetProperty("tosses").EnumerateArray().Select(t => new Toss(Seats(t, "callers"), Seats(t, "others"), SideIn(t, "call"), SideIn(t, "result")))], SeatIn(d, "winner"));
        }
        var history = view.GetProperty("history").EnumerateArray().Select(r => new RoundResult {
            Round = Number(r, "round"), Dealer = SeatOf(r.GetProperty("dealer")), Trump = Maybe(r, "trumpSuit") is { } s ? Named<Suit>(SuitNames, s) : null, Wild = Maybe(r, "wild") is { } x ? Named<Wild>(wilds, x) : null,
            Bids = Numbers(r, "bids"), Won = Numbers(r, "tricksWon"), Delta = Numbers(r, "scoreDelta"), Totals = Numbers(r, "totals"),
            SideBets = Maybe(r, "sideBets") is { } bets ? By(bets, b => (BetOf(b), Number(b, "points"))) : null,
            OriginalBids = Maybe(r, "originalBids") is not null ? Numbers(r, "originalBids") : null, Changes = Maybe(r, "bidChanges") is { } changes ? ChangesOf(changes) : null,
            HandFrom = Maybe(r, "handFrom") is { } hands ? [.. By(hands, SeatOf).Select(h => h ?? throw new FormatException("a hand from nobody"))] : null,
            Chaos = Maybe(r, "chaos") is { } both ? [.. By(both, b => (Number(b, "asBidder"), Number(b, "asHolder"))).Select(b => b ?? throw new FormatException("chaos without points"))] : null,
        }).ToList();

        var g = new Game {
            Config = config, Players = players, Phase = phase, Round = round, Wild = wild, turn = turn ?? 0, Dealer = Array.FindIndex(people, p => Is(p, "isDealer")),
            Hands = [.. players.Select((_, s) => s == you ? hand : hidden[s] is { } h ? CardsOf(h) : [])],
            Shown = ([.. people.Select(p => Number(p, "handCount"))], Number(view, "hiddenCount")),
            Trump = new(Maybe(trump, "card") is { } up ? CardOf(up) : null, Maybe(trump, "suit") is { } colour ? Named<Suit>(SuitNames, colour) : null, Is(trump, "eachTrickLead"), Maybe(trump, "decidedBy")?.GetString() == "dealer"),
            Bids = [.. people.Select(p => Maybe(p, "bid")?.GetInt32())], Won = won, Scores = [.. people.Select(p => Number(p, "score"))],
            Table = table, Tricks = tricks, Leader = table.Count > 0 ? table[0].Seat : turn ?? 0, History = history, Duel = duel,
            SideBets = [.. players.Select((_, s) => s == you && Maybe(view, "mySideBet") is { } bet ? BetOf(bet) : (SideBet?)null)],
            OriginalBids = By(Maybe(view, "originalBids"), e => e.GetInt32()), Changes = adjust is { } a ? [.. ChangesOf(a.GetProperty("changes"))] : [],
            AdjustOrder = adjust is { } b ? [.. b.GetProperty("order").EnumerateArray().Select(SeatOf)] : null, HandFrom = from.All(f => f is not null) ? [.. from.Select(f => f!.Value)] : null,
        };
        g.Hidden = [.. g.Hands.Select((h, s) => s == you ? [] : h.ToHashSet())];
        if (Sense(g, turn) is { } wrong) throw new FormatException(wrong);
        return (g, you);
    }
    /// <summary>What the table relies on: why this can't be shown, or null if it can.</summary>
    static string? Sense(Game g, int? turn) {
        int n = g.Seats;
        bool rests = g.Phase is Phase.RoundOver or Phase.GameOver;
        bool ended = g.Phase is Phase.RoundOver or Phase.GameOver or Phase.Duel;
        bool Off(IEnumerable<int> xs, int most, int least = 0) => xs.Any(x => x < least || x > most);
        bool Twice(IEnumerable<int> seats) => seats.Distinct().Count() != seats.Count();
        // Everybody in turn, and with stacked decks once more in the same order.
        bool Mixed(IReadOnlyList<Played> cards) => cards.Where((p, i) => p.Seat != (cards[0].Seat + i) % n).Any();
        // Far more than anybody can win or lose, and few enough to add up.
        const int points = 1_000_000;
        var deck = g.Config.Deck;
        return g.Round < 1 || g.Round > g.Config.Rounds || g.Config.Rounds > Setup.MaxRounds ? $"round {g.Round} of {g.Config.Rounds}"
            : g.Config.Hands is { } each && (each.Length != g.Config.Rounds || Off(each, Setup.MaxRounds / g.Config.PerTrick, 1)) ? "rounds that deal too many cards or none"
            : g.Dealer < 0 ? "nobody deals"
            : rests != turn is null ? $"{(rests ? "somebody" : "nobody")} moves in {g.Phase}"
            : deck.MaxRank is < 1 or > Setup.MaxCards || Off([deck.Wizards, deck.Jesters], 100) || Off([deck.Copies], 3, 1) || deck.Suits.Length > 6 || deck.Suits.Distinct().Count() != deck.Suits.Length ? "no such deck"
            : g.Shown is not { } shown || Off(shown.Cards, g.Cards) || Off([shown.FaceDown], g.Cards) || g.Hands.Any(h => h.Count > g.Cards) ? "more cards in a hand than in the round, or fewer than none"
            : Off(g.Bids.Concat(g.OriginalBids).OfType<int>().Concat(g.SideBets.OfType<SideBet>().Select(b => b.Tricks)), g.ToWin) || g.Changes.Count > n || Off(g.Changes.Select(c => c.Delta), g.ToWin, -g.ToWin) ? "a bid that can't be"
            : Off(g.Scores, points, -points) ? "points beyond counting"
            : g.Tricks.Count != g.Won.Sum() || (ended ? g.Tricks.Count != g.ToWin : g.Tricks.Count > 0 && (g.Phase != Phase.Playing || g.Tricks.Count >= g.ToWin)) ? $"{g.Tricks.Count} tricks in {g.Phase}"
            : g.History.Count != (ended ? g.Round : g.Round - 1) || g.History.Where((r, i) => r.Round != i + 1).Any() ? "rounds without a result, or results without a round"
            : g.History.Any(r => Off(r.Bids.Concat(r.Won).Concat((r.OriginalBids ?? []).OfType<int>()), Setup.MaxRounds) || Off(r.Delta.Concat(r.Totals), points, -points)
                || (r.SideBets ?? []).Any(b => b is { } x && (Off([x.Bet.Tricks], Setup.MaxRounds) || Off([x.Points], points, -points)))) ? "a result that can't be"
            : g.History.Any(r => r.HandFrom is null != r.Chaos is null || Twice(r.HandFrom ?? [])) || Twice(g.HandFrom ?? []) ? "whose hands were played?"
            : Coin(g) is { } coin ? coin
            : Mixed(g.Table) || g.Tricks.Any(t => Mixed(t.Cards)) ? "cards out of turn"
            : g.Phase is Phase.AdjustBids or Phase.Playing && g.Bids.Any(b => b is null) ? "a bid is missing"
            : g.Config.Has(Mods.Teams) && n % 2 != 0 ? "teams of different size"
            : g.Table.Count >= n * g.Config.PerTrick || g.Tricks.Any(t => t.Cards.Length != 0 && t.Cards.Length != n * g.Config.PerTrick) || g.Tricks is [.., { Cards.Length: 0 }] ? "a trick with too many cards or too few" : null;
    }
    /// <summary>What is wrong with the coin after a tie, or null.</summary>
    static string? Coin(Game g) {
        if (g.Duel is not { } d) return g.Phase == Phase.Duel ? "a tie without a coin" : null;
        if (g.Phase is not (Phase.Duel or Phase.GameOver)) return "a coin in the middle of the game";
        // Who is still in: every toss is between two halves of them, and the one that was wrong is out.
        IEnumerable<int> left = d.Players;
        bool Halves(int[] a, int[] b) => a.Length > 0 && b.Length > 0 && a.Concat(b).Order().SequenceEqual(left.Order());
        if (d.Players.Length < 2 || d.Players.Distinct().Count() != d.Players.Length) return "who tosses the coin?";
        foreach (var t in d.Tosses) { if (!Halves(t.Callers, t.Others)) return "a toss between nobody"; left = t.Left; }
        // One that was settled before there was a coin has a winner and no tosses.
        return g.Phase == Phase.Duel ? d.Winner is not null || !Halves(d.Callers, d.Others) ? "who calls the coin?" : null : d.Winner is not { } w || !left.Contains(w) ? "who has won the toss?" : null;
    }
    internal static Mods ReadMods(JsonElement of) {
        Mods all = 0;
        for (int i = 0; i < ModNames.Length; i++) if (of.TryGetProperty(ModNames[i], out var on) && on.ValueKind == JsonValueKind.True) all |= (Mods)(1 << i);
        return all;
    }
}
