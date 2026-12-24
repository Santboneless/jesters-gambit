// Your own statistics (stats.ts, D-110): what is remembered of the games you played. Saved in the same words as the web
// version writes them, because the desktop program made from it uses the same save file; tools/stats.mjs and Tests/StatsTests.cs
// see to it that both count the same.
//
// Nothing is counted by event: Count looks at a game as it stands and adds what isn't in the numbers yet. For that they
// remember the last games by their id, and how many rounds of each are counted.
using System.Text.Json;

namespace JestersGambit.Engine;

public enum Opponents { Bots, People, Bosses }

/// <summary>Bids: by bid (0, 1, 2 …), how often it came true and how often it was made. Best: points; null if there are none yet.</summary>
public sealed record Tally(long Games, long Wins, (long Hits, long Made)[] Bids, long? BestRound, long? BestGame) {
    public static readonly Tally None = new(0, 0, [], null, null);
    /// <summary>All bids together.</summary>
    public (long Hits, long Made) AllBids => (Bids.Sum(b => b.Hits), Bids.Sum(b => b.Made));
    internal static long? More(long? a, long? b) => a is null ? b : b is null ? a : Math.Max(a.Value, b.Value);
    /// <summary>Two tallies as one.</summary>
    public static Tally operator +(Tally a, Tally b) => new(a.Games + b.Games, a.Wins + b.Wins,
        [.. Enumerable.Range(0, Math.Max(a.Bids.Length, b.Bids.Length)).Select(i => { var (x, y) = (a.Bids.ElementAtOrDefault(i), b.Bids.ElementAtOrDefault(i)); return (x.Hits + y.Hits, x.Made + y.Made); })],
        More(a.BestRound, b.BestRound), More(a.BestGame, b.BestGame));
}

/// <summary>`Id`: different for every game, the same for this one however often it is looked at. `Won`: null until it has ended. `BotRounds`: rounds in which a bot played for you while you were away.</summary>
public sealed record PlayedGame(string Id, Opponents Against, int Seat, string You, Mods Mods, IReadOnlyList<RoundResult> History, bool? Won, IReadOnlyCollection<int>? BotRounds = null);

public sealed record Stats {
    /// <summary>A game whose first `Rounds` rounds are counted (or left out on purpose). `Over`: so is its end.</summary>
    public readonly record struct Known(string Id, long Rounds, bool Over);

    /// <summary>Room for this many games. Only a game that can still be continued needs its place.</summary>
    const int Remembered = 100;
    static readonly string[] names = ["bots", "people", "bosses"];

    Tally[] tallies = [Tally.None, Tally.None, Tally.None];
    public Tally this[Opponents o] => tallies[(int)o];
    public Tally All => tallies.Aggregate((a, b) => a + b);
    /// <summary>Bids that came true one after the other: up to now, and the longest row.</summary>
    public long Row { get; private init; }
    public long LongestRow { get; private init; }
    /// <summary>The last games, the newest at the end.</summary>
    public Known[] Counted { get; private init; } = [];

    /// <summary>All numbers back to zero. The games stay known, so that one still open somewhere doesn't bring its old rounds back.</summary>
    public Stats FromZero() => new() { Counted = Counted };

    /// <summary>
    /// The numbers with everything of this game that wasn't counted yet; the same object if there is nothing new.
    /// Left out: games in teams or with chaos in every round (their points mean something else), rounds with chaos from the
    /// Jester's wheel or a boss, and rounds a bot played for you. A game counts when it has ended and its last round was yours.
    /// </summary>
    public Stats Count(PlayedGame game) {
        var (h, you) = (game.History, game.Seat);
        // The wheel and the bosses never bring chaos in round 1: if it is there, it is a rule of the whole game.
        if (h.Count == 0 || you < 0 || you >= h[0].Bids.Length || (game.Mods & Mods.Teams) != 0 || h[0].Chaos is not null) return this;
        var id = $"{game.Id}:{game.You}"; // two seats of one table can be played on one device
        int at = Array.FindIndex(Counted, g => g.Id == id);
        var known = at < 0 ? new(id, 0, false) : Counted[at];
        bool ends = game.Won is not null && !known.Over;
        if (h.Count <= known.Rounds && !ends) return this;

        bool Yours(RoundResult r) => game.BotRounds?.Contains(r.Round) != true;
        var t = this[game.Against];
        var bids = t.Bids.ToList();
        var (row, longest) = (Row, LongestRow);
        for (int i = (int)Math.Min(known.Rounds, h.Count); i < h.Count; i++) {
            var r = h[i];
            if (r.Chaos is not null || !Yours(r)) continue;
            int bid = r.Bids[you];
            bool hit = r.Won[you] == bid;
            while (bids.Count <= bid) bids.Add((0, 0));
            bids[bid] = (bids[bid].Hits + (hit ? 1 : 0), bids[bid].Made + 1);
            t = t with { BestRound = Tally.More(t.BestRound, r.Delta[you]) };
            row = hit ? row + 1 : 0;
            longest = Math.Max(longest, row);
        }
        if (ends && Yours(h[^1])) t = t with { Games = t.Games + 1, Wins = t.Wins + (game.Won == true ? 1 : 0), BestGame = Tally.More(t.BestGame, h[^1].Totals[you]) };
        Tally[] all = [.. tallies];
        all[(int)game.Against] = t with { Bids = [.. bids] };
        return new() { tallies = all, Row = row, LongestRow = longest, Counted = [.. Counted.Where((_, i) => i != at).Append(new(id, Math.Max(known.Rounds, h.Count), known.Over || ends)).TakeLast(Remembered)] };
    }

    // ---- as it is saved -------------------------------------------------------------------------------
    // A name or a word can end in half a letter ("\ud800"), which .NET refuses to read: then it isn't there.
    static JsonElement? Field(JsonElement? of, string name) { try { return of is { ValueKind: JsonValueKind.Object } o && o.TryGetProperty(name, out var v) ? v : null; } catch (InvalidOperationException) { return null; } }
    static IEnumerable<JsonElement> Items(JsonElement? of) => of is { ValueKind: JsonValueKind.Array } l ? l.EnumerateArray() : [];
    /// <summary>A whole number that JavaScript can hold exactly, or null.</summary>
    static long? Whole(JsonElement? of) => of is { ValueKind: JsonValueKind.Number } n && n.TryGetDouble(out double d) && Math.Floor(d) == d && Math.Abs(d) <= (1L << 53) - 1 ? (long)d : null;
    static long Amount(JsonElement? of, long most = long.MaxValue) => Math.Clamp(Whole(of) ?? 0, 0, most);
    static string? Word(JsonElement? of) { try { return of is { ValueKind: JsonValueKind.String } s ? s.GetString() : null; } catch (InvalidOperationException) { return null; } }

    /// <summary>Reads what was saved. It may be damaged or from another version: what makes sense is kept, the rest starts at zero.</summary>
    public static Stats Read(string? saved) {
        try {
            using var doc = JsonDocument.Parse(saved ?? "null");
            var raw = doc.RootElement;
            long row = Amount(Field(raw, "row"));
            return new() {
                tallies = [.. names.Select(n => Taken(Field(raw, n)))], Row = row, LongestRow = Math.Max(row, Amount(Field(raw, "longestRow"))),
                Counted = [.. Items(Field(raw, "counted")).Where(g => Word(Field(g, "id")) is not null).Select(g => new Known(Word(Field(g, "id"))!, Amount(Field(g, "rounds")), Field(g, "over") is { ValueKind: JsonValueKind.True })).TakeLast(Remembered)],
            };
        } catch (Exception e) when (e is JsonException or ArgumentException) { return new(); }
    }
    static Tally Taken(JsonElement? t) {
        long games = Amount(Field(t, "games"));
        return new(games, Amount(Field(t, "wins"), games), [.. Items(Field(t, "bids")).Take(Setup.MaxRounds + 1).Select(b => { long made = Amount(Part(b, 1)); return (Amount(Part(b, 0), made), made); })], Whole(Field(t, "bestRound")), Whole(Field(t, "bestGame")));
        static JsonElement? Part(JsonElement b, int i) => b.ValueKind != JsonValueKind.Array ? Field(b, i.ToString()) : i < b.GetArrayLength() ? b[i] : null;
    }

    static readonly JsonWriterOptions plain = new() { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    /// <summary>To be saved, exactly as the web version writes it. `was`: what was there before; fields in it that this version doesn't know go on with it.</summary>
    public string Text(string? was = null) {
        if (was is not null) try {
            using var doc = JsonDocument.Parse(was);
            return Text(doc.RootElement);
        } catch (Exception e) when (e is JsonException or ArgumentException or InvalidOperationException) { }
        return Text((JsonElement?)null);
    }
    string Text(JsonElement? was) {
        using var s = new MemoryStream();
        using (var j = new Utf8JsonWriter(s, plain)) {
            void Points(string name, long? n) { if (n is { } x) j.WriteNumber(name, x); else j.WriteNull(name); }
            void Unknown(JsonElement? of, params string[] known) { if (of is { ValueKind: JsonValueKind.Object } o) foreach (var p in o.EnumerateObject()) if (!known.Contains(p.Name)) p.WriteTo(j); }
            j.WriteStartObject();
            for (int i = 0; i < names.Length; i++) {
                var t = tallies[i];
                j.WriteStartObject(names[i]);
                j.WriteNumber("games", t.Games);
                j.WriteNumber("wins", t.Wins);
                j.WriteStartArray("bids");
                foreach (var (hits, made) in t.Bids) { j.WriteStartArray(); j.WriteNumberValue(hits); j.WriteNumberValue(made); j.WriteEndArray(); }
                j.WriteEndArray();
                Points("bestRound", t.BestRound);
                Points("bestGame", t.BestGame);
                Unknown(Field(was, names[i]), "games", "wins", "bids", "bestRound", "bestGame");
                j.WriteEndObject();
            }
            j.WriteNumber("row", Row);
            j.WriteNumber("longestRow", LongestRow);
            j.WriteStartArray("counted");
            var before = new Dictionary<string, JsonElement>();
            foreach (var g in Items(Field(was, "counted"))) if (Word(Field(g, "id")) is { } id) before[id] = g;
            foreach (var g in Counted) {
                j.WriteStartObject();
                j.WriteString("id", g.Id);
                j.WriteNumber("rounds", g.Rounds);
                j.WriteBoolean("over", g.Over);
                Unknown(before.TryGetValue(g.Id, out var old) ? old : null, "id", "rounds", "over");
                j.WriteEndObject();
            }
            j.WriteEndArray();
            Unknown(was, [.. names, "row", "longestRow", "counted"]);
            j.WriteEndObject();
        }
        return System.Text.Encoding.UTF8.GetString(s.ToArray());
    }
}
