// Days in a row with the daily deal (streak.ts, D-130), and the text for the group chat after it (sharetext.ts).
//
// What is kept is not a counter but which days were played, as stretches without a gap: {"2026-12-24": 3} is Christmas Eve and
// the two days after it. A day is in there or it isn't, so nothing can count twice, and two lists can always be put together.
using System.Globalization;
using System.Text;
using System.Text.Json;

namespace JestersGambit.Engine;

/// <summary>`Now`: days in a row up to today. As long as today's deal can still be played, up to yesterday. `Best`: the most there ever were.</summary>
public readonly record struct Streak(int Now, int Best) {
    /// <summary>"3 days in a row"; one day is no row yet.</summary>
    public string InARow => Now > 1 ? $"{Now} days in a row" : "";
    /// <summary>"Longest streak: 5 days."; nothing before there is anything to tell.</summary>
    public string Longest => Best < 2 ? "" : Best == Now ? "Your longest streak so far." : $"Longest streak: {Best} days.";
    /// <summary>Both: "3 days in a row. Longest streak: 5 days."</summary>
    public string Text => string.Join(' ', ((string[])[InARow is { Length: > 0 } row ? $"{row}." : "", Longest]).Where(s => s.Length > 0));
}

public sealed class PlayedDays {
    /// <summary>The same key as in the browser version. The list of games (Daily.ReadDays) forgets the old ones, this one doesn't.</summary>
    public const string Key = "jg-daily-played";
    /// <summary>Longer than anybody plays: such a number was damaged.</summary>
    const int Most = 40_000;
    static readonly int epoch = new DateOnly(1970, 1, 1).DayNumber;
    /// <summary>First day of a stretch, and how many days it has, in order.</summary>
    readonly List<(int First, int Days)> all = [];

    static int? NumberOf(string day) => DateOnly.TryParseExact(day, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d.DayNumber - epoch : null;
    static string DayOf(int n) => DateOnly.FromDayNumber(n + epoch).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    /// <summary>Puts stretches in order, and those that touch or overlap together.</summary>
    PlayedDays(IEnumerable<(int? First, int Days)> stretches) {
        foreach (var (first, days) in stretches.Where(s => s.First is not null).Select(s => (s.First!.Value, s.Days)).OrderBy(s => s.Item1)) {
            if (all.Count > 0 && all[^1] is var last && first <= last.First + last.Days) all[^1] = last with { Days = Math.Max(last.Days, first + days - last.First) };
            else all.Add((first, days));
        }
    }
    /// <summary>Reads what was kept, leaving out what is damaged.</summary>
    public static PlayedDays Read(string? raw) {
        var found = new Dictionary<string, int>();
        try {
            using var doc = JsonDocument.Parse(raw ?? "{}");
            if (doc.RootElement.ValueKind == JsonValueKind.Object) foreach (var e in doc.RootElement.EnumerateObject()) try {
                found.Remove(e.Name); // the same day twice: the last one counts, whatever is in it
                if (e.Value.ValueKind == JsonValueKind.Number && e.Value.TryGetDouble(out double n) && double.IsInteger(n) && n is > 0 and <= Most) found[e.Name] = (int)n;
            } catch (InvalidOperationException) { } // a name that isn't text
        } catch (Exception e) when (e is JsonException or ArgumentException) { }
        return new(found.Select(f => (NumberOf(f.Key), f.Value)));
    }
    /// <summary>With every one of these saved days that has a result.</summary>
    public PlayedDays With(IEnumerable<KeyValuePair<string, SavedDay>> days) => new([.. all.Select(s => ((int?)s.First, s.Days)), .. days.Where(d => d.Value.Result is not null).Select(d => (NumberOf(d.Key), 1))]);
    /// <summary>`day`: the deal that is up (Daily.DayToPlay), or the one that was just played.</summary>
    public Streak On(string day) {
        int today = NumberOf(day) ?? int.MinValue / 2;
        int UpTo(int n) { foreach (var (first, days) in all) if (first <= n && n < first + days) return n - first + 1; return 0; }
        return new(UpTo(today) is > 0 and var now ? now : UpTo(today - 1), all.Count == 0 ? 0 : all.Max(s => s.Days));
    }
    /// <summary>To be saved, exactly as the web version writes it.</summary>
    public string Text() => $"{{{string.Join(',', all.Select(s => $"\"{DayOf(s.First)}\":{s.Days}"))}}}";
}

/// <summary>The text for the group chat after a daily deal or a weekly challenge. It is about how you did, never about the cards or the bots: whoever reads it may still have this deal to play.</summary>
public static class Shared {
    static int You(Game g) => Array.FindIndex(g.Players, p => p.Id == Battle.You);
    /// <summary>1 to 4. With as many points as somebody else you share the place, unless the coin decided the game.</summary>
    public static int PlaceOf(Game g) { int you = You(g), mine = g.Scores[you]; return 1 + Enumerable.Range(0, g.Seats).Count(s => s != you && (g.Scores[s] > mine || (g.Scores[s] == mine && s == g.Winner))); }
    static readonly string[] places = ["1st", "2nd", "3rd", "4th"];
    /// <summary>Which rounds' bids came true, if this finished game is the one that has this result; its moves may have been lost since.</summary>
    public static bool[]? Signs(DailyResult r, Game? g) => g?.Phase == Phase.GameOver && You(g) is var you && g.Scores[you] == r.Points && g.History.Select(h => Achieved.Met(h, you)).ToArray() is var met && met.Count(m => m) == r.Hits ? met : null;
    /// <summary>
    /// `game`: the finished game. Without it, or if it isn't the one that counted, the text has only what was written down as
    /// the result. `streak`: "3 days in a row", or nothing. `of`: another name for the deal than its day.
    /// </summary>
    public static string Text(string date, DailyResult r, Game? game, string streak = "", string? of = null) {
        var signs = Signs(r, game);
        var words = $"{r}".Split(", ");
        // Told apart by their shape as well, not only by red and green.
        return string.Join('\n', ((string[])[$"Jester's Gambit, {of ?? Daily.Label(date)}", signs is null ? words[0] : $"{words[0]}, {places[PlaceOf(game!) - 1]} of {game!.Seats}",
            $"{(signs is null ? "" : string.Concat(signs.Select(m => m ? "✅" : "❌")) + " ")}{words[1]}", streak]).Where(l => l.Length > 0));
    }
}
