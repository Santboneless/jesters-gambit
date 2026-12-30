// How far the story is (story.ts, D-196), what helps somebody who is stuck (D-198), and which piece of the tale is due
// (tales.ts). The texts it is kept in are the browser's: `jg-bosses` and `jg-tale`. What a newer version wrote there stays.
using System.Text.Json;

namespace JestersGambit.Engine;

/// <summary>What is remembered of one boss.</summary>
public sealed class Fought {
    public readonly Dictionary<Difficulty, int> Stars = [];
    /// <summary>All lost battles, and those lost one after the other since the last win.</summary>
    public int Losses, Row;
    /// <summary>The difficulties at which a battle against it was fought to its end.</summary>
    public readonly SortedSet<Difficulty> Tried = [];
    /// <summary>Passed by without having beaten it.</summary>
    public bool Passed;
    /// <summary>How it stood when the way became a longer one, if that had opened the one behind it in the old order: "beaten", or "lost" to three times.</summary>
    public string? Before;
    public bool Beaten => Stars.Values.Any(s => s > 0);
}

/// <summary>A way out for somebody who has lost too often: a lower difficulty, or the next boss.</summary>
public abstract record Help {
    public sealed record Easier(Difficulty At) : Help;
    public sealed record On(Boss Next) : Help;
}

public sealed class Journey {
    /// <summary>After so many lost battles in a row there is a way out, and after every one that follows.</summary>
    public const int Stuck = 5;
    /// <summary>Everybody along the way. The Sorcerer comes when they are all beaten.</summary>
    public static readonly Boss[] Stops = [.. Bosses.All.Where(b => !b.Secret)];
    static readonly Boss last = Bosses.All.First(b => b.Secret);
    /// <summary>The way as it was until 30 December 2026, and after how many lost battles the next boss opened by itself.</summary>
    static readonly string[] old = ["goblin", "witch", "crusader", "basilisk", "hydra", "sphinx", "dragon", "lich", "jester"];
    const int OldLosses = 3;
    static readonly Difficulty[] levels = Enum.GetValues<Difficulty>();
    static string Id(Difficulty d) => d.ToString().ToLowerInvariant();

    public IReadOnlyDictionary<string, Fought> Of { get; }
    /// <summary>The text it was read from: whatever this version doesn't know in it is written again.</summary>
    readonly string? text;
    Journey(Dictionary<string, Fought> of, string? text) => (Of, this.text) = (of, text);

    static JsonDocument? Parse(string? text) {
        try { return JsonDocument.Parse(text ?? "{}"); } catch (Exception e) when (e is JsonException or ArgumentException) { return null; }
    }
    static JsonElement? Get(JsonElement e, string name) => e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) ? v : null;
    /// <summary>As the browser reads a number out of what is there: whole, from 0 to `most`.</summary>
    static int Count(JsonElement? v, int most) => v is { ValueKind: JsonValueKind.True } ? 1 : v is { ValueKind: JsonValueKind.Number } n && n.TryGetDouble(out double x) && x > 0 ? (int)Math.Min(most, Math.Floor(x)) : 0;

    public static Journey Read(string? text) {
        var of = Bosses.All.ToDictionary(b => b.Id, _ => new Fought());
        using var doc = Parse(text);
        if (doc is null || doc.RootElement.ValueKind != JsonValueKind.Object) return new(of, null);
        foreach (var (id, r) in of) {
            if (Get(doc.RootElement, id) is not { ValueKind: JsonValueKind.Object } e) continue;
            // Before there were difficulties it was one number of stars: that was today's medium.
            var stars = Get(e, "stars");
            if (stars is { ValueKind: JsonValueKind.Number }) r.Stars[Difficulty.Medium] = Count(stars, 3);
            else if (stars is { } s) foreach (var d in levels) if (Count(Get(s, Id(d)), 3) is > 0 and var n) r.Stars[d] = n;
            (r.Losses, r.Row, r.Passed) = (Count(Get(e, "losses"), 1_000_000), Count(Get(e, "row"), 1_000_000), Get(e, "passed") is { ValueKind: JsonValueKind.True });
            string[] tried = Get(e, "tried") is { ValueKind: JsonValueKind.Array } t ? [.. t.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.String).Select(Word)] : [];
            foreach (var d in levels) if (r.Stars.GetValueOrDefault(d) > 0 || tried.Contains(Id(d))) r.Tried.Add(d);
            // A save from before counts no losses in a row.
            if (Get(e, "row") is null) r.Before = !old.Contains(id) ? null : r.Beaten ? "beaten" : r.Losses >= OldLosses ? "lost" : null;
            else if (Get(e, "before") is { ValueKind: JsonValueKind.String } then && Word(then) is "beaten" or "lost") r.Before = Word(Get(e, "before")!.Value);
        }
        return new(of, text);
    }
    /// <summary>A text with half a character in it can't be read as one.</summary>
    static string Word(JsonElement e) { try { return e.GetString()!; } catch (InvalidOperationException) { return ""; } }

    /// <summary>A battle is over: stars, or none.</summary>
    public Journey Fight(string boss, Difficulty at, int stars) {
        var r = Of[boss];
        r.Tried.Add(at);
        if (stars > 0) (r.Stars[at], r.Row) = (Math.Max(r.Stars.GetValueOrDefault(at), stars), 0); else { r.Losses++; r.Row++; }
        return Read(Text());
    }
    /// <summary>On to the next one, without having beaten this one.</summary>
    public Journey PassBy(string boss) { Of[boss].Passed = true; return Read(Text()); }

    static readonly HashSet<string> ours = ["stars", "losses", "row", "tried", "passed", "before"];
    public string Text() {
        using var doc = Parse(text);
        JsonElement? there = doc?.RootElement;
        using var s = new MemoryStream();
        using (var j = new Utf8JsonWriter(s)) {
            j.WriteStartObject();
            foreach (var (id, x) in Of) {
                var was = there is { } t ? Get(t, id) : null;
                if (was is null && x is { Losses: 0, Stars.Count: 0, Tried.Count: 0, Passed: false, Before: null }) continue;
                j.WriteStartObject(id);
                j.WriteStartObject("stars");
                foreach (var d in levels) j.WriteNumber(Id(d), x.Stars.GetValueOrDefault(d));
                Rest(j, was is { } a ? Get(a, "stars") : null, n => levels.Any(d => Id(d) == n));
                j.WriteEndObject();
                j.WriteNumber("losses", x.Losses);
                j.WriteNumber("row", x.Row);
                j.WriteStartArray("tried");
                foreach (var d in x.Tried) j.WriteStringValue(Id(d));
                if (was is { } b && Get(b, "tried") is { ValueKind: JsonValueKind.Array } tried)
                    foreach (var w in tried.EnumerateArray().Where(w => w.ValueKind == JsonValueKind.String).Select(Word).Where(w => w != "" && !levels.Any(d => Id(d) == w)).Distinct()) j.WriteStringValue(w);
                j.WriteEndArray();
                if (x.Passed) j.WriteBoolean("passed", true);
                if (x.Before is not null) j.WriteString("before", x.Before);
                Rest(j, was, ours.Contains);
                j.WriteEndObject();
            }
            Rest(j, there, Of.ContainsKey);
            j.WriteEndObject();
        }
        return System.Text.Encoding.UTF8.GetString(s.ToArray());
    }
    /// <summary>Everything else that stood there.</summary>
    internal static void Rest(Utf8JsonWriter j, JsonElement? there, Func<string, bool> known) {
        if (there is not { ValueKind: JsonValueKind.Object } e) return;
        var seen = new HashSet<string>();
        foreach (var p in e.EnumerateObject()) try { if (!known(p.Name) && seen.Add(p.Name)) p.WriteTo(j); } catch (InvalidOperationException) { } // half a character
    }

    public bool AllBeaten => Stops.All(b => Of[b.Id].Beaten);
    /// <summary>Passed by, and not beaten since.</summary>
    public bool Passed(Boss b) => Of[b.Id] is { Passed: true, Beaten: false };
    /// <summary>Somebody is open when the one before is beaten or passed by. Whoever was further once finds everything open up to there, also those who came to the way later.</summary>
    public bool Open(Boss b) {
        // What was open before the way was a longer one stays open: he, too, for those who had beaten the nine.
        if (b.Secret) return AllBeaten || old.All(id => Of[id].Before == "beaten") || Of[b.Id].Beaten;
        static int At(string id) => Array.FindIndex(Stops, x => x.Id == id);
        int far = Math.Max(Stops.Select((x, i) => Of[x.Id] is { Beaten: true } or { Passed: true } ? i + 1 : 0).Max(), old.SkipLast(1).Select((id, i) => Of[id].Before is null ? 0 : At(old[i + 1])).Max());
        return At(b.Id) <= far;
    }
    /// <summary>Whom the pages know of: the last one only when he has come.</summary>
    public IReadOnlyList<Boss> Listed => Open(last) ? Bosses.All : Stops;
    /// <summary>Where the way goes on: the first one that is open and neither beaten nor passed by, then those passed by, and in the end the one who comes last. `after`: rather the first one behind this boss.</summary>
    public Boss? Next(string? after = null) {
        var left = Bosses.All.Where(b => Open(b) && !Of[b.Id].Beaten).ToArray();
        var ahead = left.Where(b => !Passed(b)).ToArray();
        int from = after is null ? -1 : Bosses.All.ToList().FindIndex(b => b.Id == after);
        return ahead.FirstOrDefault(b => Bosses.All.ToList().FindIndex(x => x.Id == b.Id) > from) ?? ahead.FirstOrDefault() ?? left.FirstOrDefault();
    }
    /// <summary>
    /// For somebody who has just lost for the fifth time in a row, or more: the next lower difficulty, if this boss was never fought
    /// on any lower one; on Easy, the way on. Nobody comes after the last one on the way before all are beaten.
    /// </summary>
    public Help? HelpFor(string boss, Difficulty at) {
        var r = Of[boss];
        if (r.Row < Stuck) return null;
        if (at > Difficulty.Easy) return r.Tried.Any(d => d < at) ? null : new Help.Easier(at - 1);
        int i = Array.FindIndex(Stops, b => b.Id == boss);
        return r.Beaten || i < 0 || i + 1 >= Stops.Length ? null : new Help.On(Stops[i + 1]);
    }
}

// ---- the tale ---------------------------------------------------------------------------------------------
/// <summary>Where a boss sits, what you find when you get there, and what comes of the first win.</summary>
public sealed record Stop(string Place, string Arrive, string After) {
    /// <summary>"the Quarry", inside of a sentence.</summary>
    public string Within => Place.StartsWith("The ") ? "the " + Place[4..] : Place;
}
/// <summary>The tale of story mode (tale.ts), as a theme tells it; data/tale.json comes from tools/share.mjs.</summary>
public sealed record Tale(string Letter, string[] Begin, string[] End, string By, IReadOnlyDictionary<string, Stop> Stops) {
    static readonly Lazy<Dictionary<string, Tale>> all = new(() => {
        using var s = typeof(Tale).Assembly.GetManifestResourceStream("tale.json")!;
        using var doc = JsonDocument.Parse(s);
        static string Str(JsonElement e, string n) => e.GetProperty(n).GetString()!;
        return doc.RootElement.EnumerateObject().ToDictionary(t => t.Name, t => new Tale(Str(t.Value, "letter"), Bosses.Words(t.Value.GetProperty("begin")), Bosses.Words(t.Value.GetProperty("end")), Str(t.Value, "by"),
            t.Value.GetProperty("stops").EnumerateObject().ToDictionary(b => b.Name, b => new Stop(Str(b.Value, "place"), Str(b.Value, "arrive"), Str(b.Value, "after")))));
    });
    /// <summary>A theme without a tale of its own tells the first one.</summary>
    public static Tale In(string look) => all.Value.GetValueOrDefault(look) ?? all.Value["medieval"];

    /// <summary>What is to be told now, page by page; `Boss`: whose place it is.</summary>
    public (string Title, string Text, string? Boss)[] Pages(string what) => what switch {
        "begin" => [.. Begin.Select(t => (Letter, t, (string?)null))],
        "by" => [("The Long Way Round", By, null)],
        _ => [(Stops[what].Place, Stops[what].After, what), .. Bosses.ById(what).Secret ? End.Select(t => ("The End", t, (string?)null)) : []],
    };
    /// <summary>Everything that has been told so far, in the order of the way, to read it again.</summary>
    public (string Title, string? Boss, string[] Texts)[] SoFar(Journey way, Telling telling) => [
        (Letter, null, Begin),
        .. way.Listed.Where(b => way.Of[b.Id].Beaten || way.Passed(b) || telling.Told.Contains(b.Id)).Select(b => (Stops[b.Id].Place, (string?)b.Id, way.Of[b.Id].Beaten ? new[] { Stops[b.Id].Arrive, Stops[b.Id].After } : [Stops[b.Id].Arrive])),
        .. way.Listed.Any(b => b.Secret && way.Of[b.Id].Beaten) ? [("The End", (string?)null, End)] : Array.Empty<(string, string?, string[])>(),
    ];
}

/// <summary>Which pieces are told: each once. `begin`, a boss's id (you have come to its place), `by`. `Due`: what comes of a first win, or `by`; it waits for the next look at the way.</summary>
public sealed record Telling(string[] Told, string[] Due) {
    string? Text_ { get; init; }
    public static Telling Read(string? text) {
        try {
            using var doc = JsonDocument.Parse(text ?? "{}");
            string[] Words(string n) => doc.RootElement.ValueKind == JsonValueKind.Object && doc.RootElement.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.Array ? [.. v.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.String).Select(x => x.GetString()!)] : [];
            return new(Words("told"), Words("due")) { Text_ = text };
        } catch (Exception e) when (e is JsonException or InvalidOperationException or ArgumentException) { return new([], []); }
    }
    public string Text() {
        using var doc = Text_ is null ? null : JsonDocument.Parse(Text_);
        using var s = new MemoryStream();
        using (var j = new Utf8JsonWriter(s)) {
            j.WriteStartObject();
            foreach (var (name, words) in new[] { ("told", Told), ("due", Due) }) { j.WriteStartArray(name); foreach (var w in words) j.WriteStringValue(w); j.WriteEndArray(); }
            Journey.Rest(j, doc?.RootElement, n => n is "told" or "due");
            j.WriteEndObject();
        }
        return System.Text.Encoding.UTF8.GetString(s.ToArray());
    }
    public Telling Tell(string what) => this with { Told = [.. Told.Append(what).Distinct()], Due = [.. Due.Where(d => d != what)] };
    public Telling Wait(string what) => what == "by" && Told.Contains("by") ? this : this with { Due = [.. Due.Append(what).Distinct()] };
    /// <summary>What is to be told now: the beginning, or what has just happened.</summary>
    public string? Now => !Told.Contains("begin") ? "begin" : Due.FirstOrDefault(d => d == "by" || Bosses.All.Any(b => b.Id == d));
}
