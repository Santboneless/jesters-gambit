// The weekly challenge (D-137, weekly.ts): one game a week with odd rules, the same cards and bots for everybody, here and
// in the browser. It is a daily deal (Daily.cs) with other rules: a week is named by its Monday, and moves, bots' dice and
// result are kept in the same way. Pure; Tests/WeeklyTests.cs plays recorded weeks of the web version again with it.
namespace JestersGambit.Engine;

/// <summary>What is odd about a week. `Name`: in the middle of a sentence. `Extra`: what the table has no chip for, with its words.</summary>
public sealed record Mix(string Name, Setup Rules, params (string Title, string[] Points)[] Extra) {
    /// <summary>"Side bets and absolute chaos"</summary>
    public string Title => char.ToUpperInvariant(Name[0]) + Name[1..];
}

public static class Weekly {
    // ---- what a week can be made of -------------------------------------------------------------------
    static readonly (string, string[]) small = ("Small deck", ["Every colour ends at 8 instead of 13.", "With 4 Sorcerers and 4 Jesters that makes 40 cards, so most of them are in play."]),
        big = ("Big deck", ["Every colour goes up to 20 instead of 13.", "With 4 Sorcerers and 4 Jesters that makes 88 cards, so most of them stay in the deck."]),
        six = ("Six colours", ["White and black join in, 1 to 13 like the others.", "With 4 Sorcerers and 4 Jesters that makes 86 cards, so most of them stay in the deck."]),
        noSum = ("Bids can't add up", ["The last player to bid may not make all bids add up to the number of cards, so somebody always misses."]);
    static Mix Only(string name, Mods mods) => new(name, new() { Players = 4, Mods = mods });
    static Mix Small(string name, Mods mods) => new(name, new() { Players = 4, Mods = mods, CardsPerColour = 8 }, small);
    static Mix Big(string name, Mods mods) => new(name, new() { Players = 4, Mods = mods, CardsPerColour = 20 }, big);
    static Mix Six(string name, Mods mods) => new(name, new() { Players = 4, Mods = mods, Extra = [Suit.White, Suit.Black] }, six);
    /// <summary>One after the other, a week each. Why these and no others: weekly.ts, and docs/BALANCE.md §8.</summary>
    public static readonly Mix[] Mixes = [
        Only("the Jester's wheel", Mods.Wheel),
        Only("half-blind bidding and side bets", Mods.HalfBlind | Mods.SideBets),
        Only("absolute chaos", Mods.Chaos),
        Big("big deck", 0),
        Only("the double-edged sword", Mods.DoubleEdge),
        Six("six colours and side bets", Mods.SideBets),
        new("bids can't add up", new() { Players = 4, ForbidEvenBids = true }, noSum),
        Only("side bets and absolute chaos", Mods.SideBets | Mods.Chaos),
        Small("half-blind bidding, small deck", Mods.HalfBlind),
        Big("big deck and absolute chaos", Mods.Chaos),
        Only("side bets and the double-edged sword", Mods.SideBets | Mods.DoubleEdge),
        Small("small deck and absolute chaos", Mods.Chaos),
        Only("half-blind bidding and the double-edged sword", Mods.HalfBlind | Mods.DoubleEdge),
        Only("side bets", Mods.SideBets),
        Six("six colours and the double-edged sword", Mods.DoubleEdge),
    ];
    /// <summary>Five rounds, 3 to 7 cards, 25 in all: the biggest last, as on every day (D-122), the others in one of 24 orders.</summary>
    static readonly int[][] orders = [.. from a in Enumerable.Range(3, 4) from b in Enumerable.Range(3, 4) from c in Enumerable.Range(3, 4) let d = 18 - a - b - c where d is >= 3 and <= 6 && new HashSet<int> { a, b, c, d }.Count == 4 select (int[])[a, b, c, d, 7]];

    // ---- weeks ----------------------------------------------------------------------------------------
    /// <summary>The Monday of the week that this day belongs to. The week begins at the player's own midnight, like the day.</summary>
    public static string MondayOf(string day) => Daily.DaysBefore(day, ((Daily.NumberOf(day) + 3) % 7 + 7) % 7);
    /// <summary>Weeks are counted through, so the end of a year is a week like any other.</summary>
    static int WeekOf(string monday) => (Daily.NumberOf(monday) + 3) / 7;
    static T At<T>(T[] list, int n) => list[(n % list.Length + list.Length) % list.Length];
    public static Mix MixOf(string monday) => At(Mixes, WeekOf(monday));
    /// <summary>How many cards the rounds have. Every order comes once in 24 weeks, and with the same mix again after 120.</summary>
    public static int[] HandsOf(string monday) => At(orders, WeekOf(monday) * 7);
    /// <summary>"3, 5, 6, 4 and 7 cards"</summary>
    public static string CardsText(string monday) => Daily.CardsText(HandsOf(monday));
    /// <summary>Which week is up: this one, unless last week's game is still open (Sunday's midnight came in the middle of it).</summary>
    public static string WeekToPlay(SortedDictionary<string, SavedDay> weeks, string today) => Daily.DealToPlay(weeks, MondayOf(today), Daily.DaysBefore(MondayOf(today), 7));
    /// <summary>"21 to 27 Dec", "28 Dec to 3 Jan"</summary>
    public static string Label(string monday) {
        string first = Daily.Label(monday), last = Daily.Label(Daily.DaysBefore(monday, -6));
        return $"{(last.EndsWith(first.Split(' ')[1], StringComparison.Ordinal) ? first.Split(' ')[0] : first)} to {last}";
    }

    // ---- the game -------------------------------------------------------------------------------------
    /// <summary>Weeks whose cards nobody won with (weekly.ts): the same odd rules, other cards.</summary>
    static readonly Dictionary<string, int> otherCards = new() { ["2027-09-20"] = 3, ["2027-12-27"] = 2, ["2028-04-10"] = 5, ["2028-06-19"] = 5, ["2028-07-24"] = 2, ["2028-09-04"] = 3 };
    public static Daily New(string monday, string yourName) => Daily.NewTable("weekly", monday, yourName, MixOf(monday).Rules with { Hands = HandsOf(monday) }, otherCards.TryGetValue(monday, out int deal) ? $"{monday} {deal}" : null);
    public static Daily Resume(string monday, string yourName, SavedDay? week) => Daily.Resume(New(monday, yourName), week);

    // ---- the result -----------------------------------------------------------------------------------
    /// <summary>1 to 4. With as many points as somebody else you share the place, unless the coin decided the game.</summary>
    public static int PlaceOf(Game g) {
        int you = Array.FindIndex(g.Players, p => p.Id == Battle.You), mine = g.Scores[you];
        return 1 + Enumerable.Range(0, g.Seats).Count(s => s != you && (g.Scores[s] > mine || g.Scores[s] == mine && s == g.Winner));
    }
    static readonly string[] places = ["1st", "2nd", "3rd", "4th"];
    /// <summary>The game that this result came from, or null: its moves can't be read any more, or it is another one.</summary>
    public static Game? Known(DailyResult r, Game? g) => g is { Phase: Phase.GameOver } && Daily.ResultOf(g) is var own && own.Points == r.Points && own.Hits == r.Hits ? g : null;
    /// <summary>The first line under the name of the game: "90 points, 2nd of 4".</summary>
    public static string Points(DailyResult r, Game? known) => r.ToString().Split(", ")[0] + (known is null ? "" : $", {places[PlaceOf(known) - 1]} of {known.Seats}");
    /// <summary>"4 of 5 bids"</summary>
    public static string Bids(DailyResult r) => r.ToString().Split(", ")[1];
    /// <summary>
    /// The text for the group chat (sharetext.ts). It is about how you did, never about the cards or the bots: whoever reads it may
    /// still have this week to play. `g`: the finished game; without it, or if it isn't the one that counted, there is less to tell.
    /// </summary>
    public static string Share(string monday, DailyResult r, Game? g) {
        var known = Known(r, g);
        // Told apart by their shape as well, not only by red and green.
        var marks = known is null ? "" : string.Concat(known.History.Select(h => Daily.Met(known, h) ? "\u2705" : "\u274C")) + " ";
        return $"Jester's Gambit, {Label(monday)}\n{MixOf(monday).Title}\n{Points(r, known)}\n{marks}{Bids(r)}";
    }
}
