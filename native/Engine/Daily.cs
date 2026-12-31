// The daily deal (D-109, daily.ts): the same cards against the same bots for everybody on the same date, here and in the
// browser. Everything in this file is pure, and Tests/DailyTests.cs plays recorded days of the web version again with it.
//
// A game is its date and your moves, nothing else. Cards, seats and the bots' dice all come from the date, and what is
// saved is the list of your moves: played again from the start, they lead to exactly the same table. The dice of a bot's
// move come from the date and the place in the game, never from a stream that runs on, so it makes no difference how long
// anybody thinks, on which thread, or whether the program was closed in between.
using System.Globalization;
using System.Text;
using System.Text.Json;

namespace JestersGambit.Engine;

/// <summary>One of your moves, as it is saved: the id of a card, a number for a bid, or the side of the coin you called. The weekly challenge (Weekly.cs) has more of them: a bid with a side bet is "2 bot1 3", a bid you changed "bot1 -1", and "-" is a change you did without.</summary>
public readonly record struct SavedMove(double Number, string? Card = null);
public readonly record struct DailyResult(long Points, long Hits, long Rounds) {
    /// <summary>"90 points, 3 of 4 bids"</summary>
    public override string ToString() => $"{Points} {(Math.Abs(Points) == 1 ? "point" : "points")}, {Hits} of {Rounds} bids";
}
/// <summary>What is kept of a day. With a result it has counted, and nothing changes that any more.</summary>
public sealed record SavedDay(SavedMove[] Moves, long Steps, DailyResult? Result = null);

/// <summary>`Dice`: what the bots' dice are made from. `Steps`: how many moves were made in all, by you, the bots and the dealer. It says where between two of yours the game stood.</summary>
public sealed record Daily(string Date, string Dice, Game Game, SavedMove[] Moves, long Steps) {
    public const Level Level = Engine.Level.Medium;
    const int Players = 4;
    /// <summary>Who sits at the table, also in free play (botnames.ts). The order counts: the date picks from it.</summary>
    public static readonly string[] Names = ["Gnome Gus", "Grik the Goblin", "Peasant Pip", "Archer Ash", "Brother Ambrose", "Witch Wanda", "Sir Kay", "Crusader Cole", "Troll Tor", "Nell the Necromancer", "Queen Maud the Fair", "King Ralf"];

    // ---- days -----------------------------------------------------------------------------------------
    static readonly string[] months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    /// <summary>The player's own date, e.g. "2026-12-24": everybody's day begins at their own midnight.</summary>
    public static string Day(DateTime d) => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    /// <summary>Days since 1 January 1970, which was a Thursday.</summary>
    public static int NumberOf(string day) => DateOnly.ParseExact(day, "yyyy-MM-dd", CultureInfo.InvariantCulture).DayNumber - new DateOnly(1970, 1, 1).DayNumber;
    /// <summary>So many days earlier.</summary>
    public static string DaysBefore(string day, int n) => DateOnly.ParseExact(day, "yyyy-MM-dd", CultureInfo.InvariantCulture).AddDays(-n).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    /// <summary>"24 Dec"</summary>
    public static string Label(string day) => $"{int.Parse(day.AsSpan(8))} {months[int.Parse(day.AsSpan(5, 2)) - 1]}";

    /// <summary>How long until there are new cards, or new rules for a week: "in 3 days", "in 5 h", "in 20 min" (nextdeal.ts).</summary>
    public static string Until(bool week, DateTime now) {
        int days = week ? 7 - ((int)now.DayOfWeek + 6) % 7 : 1, minutes = Math.Max(1, (int)Math.Ceiling((now.Date.AddDays(days) - now).TotalMinutes));
        int hours = (int)Math.Floor(minutes / 60.0 + .5);
        return minutes < 60 ? $"in {minutes} min" : hours < 36 ? $"in {hours} h" : $"in {(int)Math.Floor(hours / 24.0 + .5)} days";
    }

    // ---- the rounds of a day (D-122) ------------------------------------------------------------------
    // Four, with different numbers of cards and 19 to 21 cards in all, so that no day takes longer or tells more about the
    // players than another. The biggest round comes last, which keeps the game open for longest; the others in any order.
    static readonly int[][] sizes = [[3, 4, 5, 7], [3, 4, 5, 8], [3, 4, 6, 7], [3, 4, 6, 8], [3, 5, 6, 7]], orders = [[1, 0, 2], [0, 2, 1], [2, 0, 1], [1, 2, 0], [0, 1, 2], [2, 1, 0]];
    static readonly int[][] mixes = [.. sizes.SelectMany(s => orders.Select(o => (int[])[.. o.Select(i => s[i]), s[3]]))];
    /// <summary>How many cards the rounds of this day have, e.g. 5, 3, 6, 8. Every mix comes once in 30 days.</summary>
    public static int[] RoundsOf(string date) {
        int at = NumberOf(date) * 11 % mixes.Length;
        return mixes[at < 0 ? at + mixes.Length : at];
    }
    /// <summary>"5, 3, 6 and 8 cards"</summary>
    public static string RoundsText(string date) => CardsText(RoundsOf(date));
    public static string CardsText(int[] hands) => $"{string.Join(", ", hands[..^1])} and {hands[^1]} cards";

    // ---- the game -------------------------------------------------------------------------------------
    /// <summary>A number from a text (FNV-1a, then the engine's own mixing), the same as in every browser.</summary>
    internal static uint SeedFrom(string text) {
        uint h = 0x811c9dc5;
        foreach (char c in text) h = unchecked((h ^ c) * 0x01000193);
        return Rng.Mix(h, 0);
    }

    public static Daily New(string date, string yourName) => NewTable("daily", date, yourName, new() { Players = Players, Hands = RoundsOf(date) });
    /// <summary>`kind` keeps the cards and the dice of a week apart from those of its Monday. `deal`: what the cards are made from, if not from the date.</summary>
    public static Daily NewTable(string kind, string date, string yourName, Setup rules, string? deal = null) {
        deal ??= date;
        // Who sits where and who deals first, from dice of their own.
        var rng = new Rng(SeedFrom($"{kind} table {deal}"));
        string[] names = [.. Names];
        rng.Shuffle(names);
        var seats = names.Take(Players - 1).Select((name, i) => new Player($"bot{i + 1}", name, true)).ToList();
        seats.Insert((int)Math.Floor(rng.Next() * Players), new(Battle.You, yourName));
        var config = (rules with { Players = Players, FirstDealer = (int)Math.Floor(rng.Next() * Players) }).Build();
        return new(date, $"{kind} dice {date}", Game.Start(seats, config, SeedFrom($"{kind} {deal}")), [], 0);
    }

    static int You(Game g) => Array.FindIndex(g.Players, p => p.Id == Battle.You);
    /// <summary>The place in the game: changes with every turn (turnKey in shared-types, letter by letter).</summary>
    internal static string Place(Game g) {
        var phase = g.Phase switch { Phase.ChooseTrump => "chooseTrump", Phase.Bidding => "bidding", Phase.AdjustBids => "adjustBids", Phase.Playing => "playing", Phase.RoundOver => "roundOver", Phase.Duel => "duel", _ => "gameOver" };
        var duel = g.Duel is { } d ? $"{d.Tosses.Length}" : "";
        return $"{g.Round}|{phase}|{(g.Turn is { } t ? g.Players[t].Id : "null")}|{g.Tricks.Count}|{g.Table.Count}|{duel}|{g.AdjustIndex}";
    }
    /// <summary>What the bot whose turn it is does, with the dice of this date and this place in the game.</summary>
    public static Move? BotMove(string date, Game g) => BotRolls($"daily dice {date}", g);
    /// <summary>The same with any deal's `Dice`.</summary>
    public static Move? BotRolls(string dice, Game g) => g.Turn is { } seat ? Bot.Choose(new View(g, seat), Level, new Rng(SeedFrom($"{dice} {Place(g)}")).Next) : null;

    /// <summary>One move further. `yours`: the move, if it was yours.</summary>
    public Daily After(Game next, Move? yours = null) => this with {
        Game = next, Steps = Steps + 1,
        Moves = yours is null ? Moves : [.. Moves, Written(yours)],
    };
    SavedMove Written(Move move) => move switch {
        Move.Bid { Side: { } bet } m => new(0, $"{m.Tricks} {Game.Players[bet.Target].Id} {bet.Tricks}"), Move.Bid m => new(m.Tricks), Move.Play m => new(0, m.Card.Id), Move.Call m => new(0, m.Side == CoinSide.Crown ? "crown" : "cap"),
        Move.Adjust m => new(0, $"{Game.Players[m.Target].Id} {m.Delta}"), Move.SkipAdjust => new(0, "-"), _ => throw new ArgumentException("no day and no week asks for anything else"),
    };
    /// <summary>The game's next step if it isn't yours: a bot's move, or the next deal. Null when it is your turn or the game is over.</summary>
    public Daily? Next() {
        if (Game.Phase == Phase.GameOver || Game.Turn == You(Game)) return null;
        try { return After(Game.Turn is { } seat ? Game.Apply(seat, BotRolls(Dice, Game)!) : Game.Apply(-1, new Move.Next())); } catch (RuleException) { return null; }
    }
    /// <summary>Your move. Throws a RuleException if it isn't allowed.</summary>
    public Daily Mine(Move move) => After(Game.Apply(You(Game), move), move);

    /// <summary>A saved move as a move again, or null if it can't be one here. The rules refuse whatever else doesn't fit.</summary>
    static Move? Read(Game g, SavedMove m) {
        // In words: a bid with its side bet, or a changed bid, "2 bot1 3" and "bot1 -1".
        string[] w = m.Card?.Split(' ') ?? [];
        int Seat(string id) => Array.FindIndex(g.Players, p => p.Id == id);
        if (g.Phase == Phase.Bidding && w.Length > 2) return Small(w[0].Length == 0 ? null : Count(w[0])) is { } bid && Small(Count(w[2])) is { } tricks && Seat(w[1]) is >= 0 and var on ? new Move.Bid(bid, new(on, tricks)) : null;
        if (g.Phase == Phase.Bidding) return m.Card is null && Small(m.Number) is { } own ? new Move.Bid(own) : null;
        if (g.Phase == Phase.AdjustBids) return m.Card == "-" ? new Move.SkipAdjust() : w.Length > 1 && Small(Count(w[1])) is { } delta && Seat(w[0]) is >= 0 and var whose ? new Move.Adjust(whose, delta) : null;
        if (g.Phase == Phase.Duel) return m.Card switch { "crown" => new Move.Call(CoinSide.Crown), "cap" => new Move.Call(CoinSide.Cap), _ => null };
        foreach (var c in g.Hands[You(g)]) if (c.Id == m.Card) return new Move.Play(c);
        return null;
    }
    /// <summary>No bid is anywhere near a thousand.</summary>
    static int? Small(double? n) => n is { } x && double.IsInteger(x) && Math.Abs(x) <= 1000 ? (int)x : null;
    /// <summary>A number in a text, as JavaScript reads it: nothing at all is 0, and "1e0" is 1.</summary>
    static double? Count(string text) => text.Trim() is { Length: > 0 } t ? double.TryParse(t, NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint | NumberStyles.AllowExponent, CultureInfo.InvariantCulture, out double x) ? x : null : 0;
    /// <summary>The game as it was left. If something in it was damaged, it goes on from the last move that makes sense.</summary>
    public static Daily Resume(string date, string yourName, SavedDay? day) => Resume(New(date, yourName), day);
    /// <summary>`d`: the table as it was dealt.</summary>
    public static Daily Resume(Daily d, SavedDay? day) {
        if (day is null) return d;
        // Every turn of the loop is a step further in a game that ends, or the last one: a wrong move or number can't hold it.
        while (d.Moves.Length < day.Moves.Length || d.Steps < day.Steps) {
            var next = d.Next();
            if (next is null && d.Moves.Length < day.Moves.Length && Read(d.Game, day.Moves[d.Moves.Length]) is { } move)
                try { next = d.Mine(move); } catch (RuleException) { }
            if (next is null) break;
            d = next;
        }
        return d;
    }

    // ---- the result -----------------------------------------------------------------------------------
    public static DailyResult ResultOf(Game g) => new(g.Scores[You(g)], g.History.Count(h => Met(g, h)), g.Config.Rounds);
    /// <summary>Did your bid come true? Under chaos somebody else plays for it.</summary>
    public static bool Met(Game g, RoundResult h) { int you = You(g); return h.Chaos is { } c ? c[you].AsBidder > 0 : h.Bids[you] == h.Won[you]; }
    /// <summary>The line for the group chat. (The week's text has more to tell: Weekly.Share.)</summary>
    public static string Line(string date, DailyResult r) => $"Jester's Gambit, {Label(date)}: {r}";

    // ---- what is kept ---------------------------------------------------------------------------------
    /// <summary>More days than anybody goes back to. Every day has its own entry, so a clock set back finds what was played then.</summary>
    const int DaysKept = 60;

    /// <summary>Reads the saved days, leaving out what is damaged.</summary>
    public static SortedDictionary<string, SavedDay> ReadDays(string? raw) {
        var days = new SortedDictionary<string, SavedDay>(StringComparer.Ordinal);
        try {
            using var doc = JsonDocument.Parse(raw ?? "{}");
            if (doc.RootElement.ValueKind != JsonValueKind.Object) return days;
            foreach (var e in doc.RootElement.EnumerateObject()) try {
                if (!IsDay(e.Name)) continue;
                days.Remove(e.Name); // the same day twice: the last one counts, whatever is in it
                if (e.Value.ValueKind is JsonValueKind.Object or JsonValueKind.Array) days[e.Name] = ReadDay(e.Value);
            } catch (InvalidOperationException) { } // a name that isn't text
        } catch (JsonException) { }
        return days;
    }
    static SavedDay ReadDay(JsonElement day) {
        var r = Part(day, "result");
        DailyResult? result = Whole(Part(r, "points")) is { } points && Whole(Part(r, "hits")) is { } hits && Whole(Part(r, "rounds")) is { } rounds ? new(points, hits, rounds) : null;
        var moves = new List<SavedMove>();
        if (Part(day, "moves") is { ValueKind: JsonValueKind.Array } list)
            foreach (var m in list.EnumerateArray()) {
                if (m.ValueKind == JsonValueKind.String) moves.Add(new(0, Text(m)));
                else if (m.ValueKind == JsonValueKind.Number) moves.Add(Number(m) is { } n ? new(n) : new(0, "?")); // too big for a number: no move at all
                else break;
            }
        return new([.. moves], Whole(Part(day, "steps")) ?? 0, result);
    }
    static JsonElement? Part(JsonElement? of, string name) => of is { ValueKind: JsonValueKind.Object } o && o.TryGetProperty(name, out var v) ? v : null;
    static double? Number(JsonElement? e) => e is { ValueKind: JsonValueKind.Number } n && n.TryGetDouble(out double x) && double.IsFinite(x) ? x : null;
    /// <summary>A whole number that JavaScript can hold exactly.</summary>
    static long? Whole(JsonElement? e) => Number(e) is { } x && double.IsInteger(x) && Math.Abs(x) <= 9007199254740991 ? (long)x : null;
    /// <summary>Half a character, which a JavaScript text may hold, can't be read here; no card is called that anyway.</summary>
    static string Text(JsonElement e) { try { return e.GetString()!; } catch (InvalidOperationException) { return "?"; } }
    static bool IsDay(string s) => s.Length == 10 && s[4] == '-' && s[7] == '-' && !s.Where((c, i) => i is not (4 or 7) && !char.IsAsciiDigit(c)).Any() && int.Parse(s.AsSpan(5, 2)) is >= 1 and <= 12;

    /// <summary>The same text as JSON.stringify makes in the browser version.</summary>
    public static string WriteDays(SortedDictionary<string, SavedDay> days) {
        using var s = new MemoryStream();
        using (var j = new Utf8JsonWriter(s)) {
            j.WriteStartObject();
            foreach (var (date, day) in days) {
                j.WriteStartObject(date);
                j.WriteStartArray("moves");
                foreach (var m in day.Moves) if (m.Card is not null) j.WriteStringValue(m.Card); else if (double.IsInteger(m.Number) && Math.Abs(m.Number) < 1e15) j.WriteNumberValue((long)m.Number); else j.WriteNumberValue(m.Number);
                j.WriteEndArray();
                j.WriteNumber("steps", day.Steps);
                if (day.Result is { } r) {
                    j.WriteStartObject("result");
                    j.WriteNumber("points", r.Points); j.WriteNumber("hits", r.Hits); j.WriteNumber("rounds", r.Rounds);
                    j.WriteEndObject();
                }
                j.WriteEndObject();
            }
            j.WriteEndObject();
        }
        return Encoding.UTF8.GetString(s.ToArray());
    }

    /// <summary>Writes this game down among the days. The first result of a day stays, whatever comes after it.</summary>
    public void Keep(SortedDictionary<string, SavedDay> days) {
        days[Date] = new(Moves, Steps, days.GetValueOrDefault(Date)?.Result ?? (Game.Phase == Phase.GameOver ? ResultOf(Game) : null));
        foreach (var old in days.Keys.Where(d => d != Date).SkipLast(DaysKept).ToArray()) days.Remove(old);
    }

    /// <summary>Whose deal is up: today's, unless yesterday's game is still open (midnight came in the middle of it).</summary>
    public static string DayToPlay(SortedDictionary<string, SavedDay> days, string today) => DealToPlay(days, today, DaysBefore(today, 1));
    /// <summary>The same for any two deals, one after the other. A new one that was only looked at doesn't take the open one's place (#32).</summary>
    public static string DealToPlay(SortedDictionary<string, SavedDay> all, string now, string before) => all.GetValueOrDefault(now) is null or { Moves.Length: 0, Result: null } && all.GetValueOrDefault(before) is { Result: null, Moves.Length: > 0 } ? before : now;
}
