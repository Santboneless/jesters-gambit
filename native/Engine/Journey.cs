// How far the story is (story.ts, D-196), what helps somebody who is stuck (D-198), which piece of the tale is due (tales.ts, D-205),
// and the old story that made room for this one (D-206). The texts it is kept in are the browser's: `jg-story` and
// `jg-story-tale`. What a newer version wrote there stays.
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
    static readonly Difficulty[] levels = Enum.GetValues<Difficulty>();
    static string Id(Difficulty d) => d.ToString().ToLowerInvariant();

    public IReadOnlyDictionary<string, Fought> Of { get; }
    /// <summary>The text it was read from: whatever this version doesn't know in it is written again.</summary>
    readonly string? text;
    /// <summary>Something stood there about somebody.</summary>
    public bool Anything { get; private init; }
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
        bool anything = false;
        foreach (var (id, r) in of) {
            anything |= Get(doc.RootElement, id) is { } some && some.ValueKind is not (JsonValueKind.Null or JsonValueKind.False) && !(some.ValueKind == JsonValueKind.String && Word(some) == "") && !(some.ValueKind == JsonValueKind.Number && some.TryGetDouble(out double zero) && zero == 0);
            if (Get(doc.RootElement, id) is not { ValueKind: JsonValueKind.Object } e) continue;
            // Before there were difficulties it was one number of stars: that was today's medium.
            var stars = Get(e, "stars");
            if (stars is { ValueKind: JsonValueKind.Number }) r.Stars[Difficulty.Medium] = Count(stars, 3);
            else if (stars is { } s) foreach (var d in levels) if (Count(Get(s, Id(d)), 3) is > 0 and var n) r.Stars[d] = n;
            (r.Losses, r.Row, r.Passed) = (Count(Get(e, "losses"), 1_000_000), Count(Get(e, "row"), 1_000_000), Get(e, "passed") is { ValueKind: JsonValueKind.True });
            string[] tried = Get(e, "tried") is { ValueKind: JsonValueKind.Array } t ? [.. t.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.String).Select(Word)] : [];
            foreach (var d in levels) if (r.Stars.GetValueOrDefault(d) > 0 || tried.Contains(Id(d))) r.Tried.Add(d);
        }
        return new(of, text) { Anything = anything };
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

    static readonly HashSet<string> ours = ["stars", "losses", "row", "tried", "passed"];
    public string Text() {
        using var doc = Parse(text);
        JsonElement? there = doc?.RootElement;
        using var s = new MemoryStream();
        using (var j = new Utf8JsonWriter(s)) {
            j.WriteStartObject();
            foreach (var (id, x) in Of) {
                var was = there is { } t ? Get(t, id) : null;
                if (was is null && x is { Losses: 0, Stars.Count: 0, Tried.Count: 0, Passed: false }) continue;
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
    /// <summary>Somebody is open when the one before is beaten or passed by. Whoever was further once finds everything open up to there.</summary>
    public bool Open(Boss b) {
        if (b.Secret) return AllBeaten || Of[b.Id].Beaten;
        int far = Stops.Select((x, i) => Of[x.Id] is { Beaten: true } or { Passed: true } ? i + 1 : 0).Max();
        return Array.FindIndex(Stops, x => x.Id == b.Id) <= far;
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
/// <summary>One page of the book: its picture, its title and the words. `What`: the piece it belongs to.</summary>
public sealed record TalePage(string Id, string What, string Title, string Text, string Place);
/// <summary>A part of the book that can be read again. `Boss`: whose place it is.</summary>
public sealed record Chapter(string Id, string Title, string? Boss, string Place, TalePage[] Pages);
/// <summary>The tale of story mode (tale.ts), as a theme tells it; data/tale.json comes from tools/share.mjs. `Look`, `Name`: the theme and what it is called.</summary>
public sealed record Tale(string Look, string Name, string Letter, string[] World, string[] Begin, string[] End, string By, IReadOnlyDictionary<string, Stop> Stops) {
    static readonly Lazy<Dictionary<string, Tale>> all = new(() => {
        using var s = typeof(Tale).Assembly.GetManifestResourceStream("tale.json")!;
        using var doc = JsonDocument.Parse(s);
        static string Str(JsonElement e, string n) => e.GetProperty(n).GetString()!;
        return doc.RootElement.EnumerateObject().ToDictionary(t => t.Name, t => new Tale(t.Name, Str(t.Value, "name"), Str(t.Value, "letter"), Bosses.Words(t.Value.GetProperty("world")), Bosses.Words(t.Value.GetProperty("begin")), Bosses.Words(t.Value.GetProperty("end")), Str(t.Value, "by"),
            t.Value.GetProperty("stops").EnumerateObject().ToDictionary(b => b.Name, b => new Stop(Str(b.Value, "place"), Str(b.Value, "arrive"), Str(b.Value, "after")))));
    });
    /// <summary>A theme without a tale of its own tells the first one.</summary>
    public static Tale In(string look) => all.Value.GetValueOrDefault(look) ?? all.Value["medieval"];
    /// <summary>Every text there is in it: the book has one size of letters for all of them.</summary>
    public IEnumerable<string> Texts => [.. World, .. Begin, .. End, By, .. Stops.Values.SelectMany(s => new[] { s.Arrive, s.After })];

    /// <summary>What kind of world this is: a piece of its own.</summary>
    public string WorldId => $"world:{Look}";
    TalePage[] Worlds => [.. World.Select((t, i) => new TalePage($"world{i}", WorldId, Name, t, $"world{i}"))];
    TalePage[] Begins => [.. Begin.Select((t, i) => new TalePage($"begin{i}", "begin", Letter, t, $"begin{Math.Min(2, i)}"))];
    TalePage[] Ends(string what) => [.. End.Select((t, i) => new TalePage($"end{i}", what, "The End", t, $"end{Math.Min(2, i)}"))];
    TalePage Long => new("by", "by", "The Long Way Round", By, "by");
    TalePage Arrive(string boss) => new(boss, boss, Stops[boss].Place, Stops[boss].Arrive, boss);
    TalePage After(string boss) => Arrive(boss) with { Id = boss + "+", Text = Stops[boss].After };

    /// <summary>What is to be told now, page by page: the world of the book that was opened and the beginning, or what has just happened. Empty: nothing.</summary>
    public TalePage[] ToTell(Telling telling) => telling.Now switch {
        null => [],
        "begin" => [.. telling.Told.Contains(WorldId) ? [] : Worlds, .. Begins],
        var what => Follows(what),
    };
    /// <summary>What comes of it: a boss that fell, or one you have passed by.</summary>
    TalePage[] Follows(string what) => what == "by" ? [Long] : [After(what), .. Bosses.ById(what).Secret ? Ends(what) : []];
    /// <summary>Everything that waits to be told, in the order in which it happened.</summary>
    public TalePage[] AllToTell(Telling telling) => [.. telling.Waiting.SelectMany(Follows)];
    /// <summary>The other book is opened later on: its world, if it hasn't been told.</summary>
    public TalePage[] WorldToTell(Telling telling) => telling.Told.Contains(WorldId) ? [] : Worlds;
    /// <summary>You come to its place: told once, before you meet it.</summary>
    public TalePage[] Arrival(string boss, Telling telling) => telling.Told.Contains(boss) ? [] : [Arrive(boss)];
    /// <summary>Everything that has been told so far, in the order of the way, to read it again.</summary>
    public Chapter[] SoFar(Journey way, Telling telling) {
        static Chapter Part(string id, TalePage[] pages, string? boss = null) => new(id, pages[0].Title, boss, pages[0].Place, [.. pages.Select(p => p with { What = id })]);
        return [
            Part(WorldId, Worlds), Part("begin", Begins),
            .. way.Listed.Where(b => way.Of[b.Id].Beaten || way.Passed(b) || telling.Told.Contains(b.Id)).Select(b => Part(b.Id, way.Of[b.Id].Beaten ? [Arrive(b.Id), After(b.Id)] : [Arrive(b.Id)], b.Id)),
            .. telling.Told.Contains("by") ? [Part("by", [Long])] : Array.Empty<Chapter>(),
            .. way.Listed.Any(b => b.Secret && way.Of[b.Id].Beaten) ? [Part("end", Ends("end"))] : Array.Empty<Chapter>(),
        ];
    }
}

/// <summary>Which pieces are told: each once. `world:medieval`: what kind of world a theme is; `begin`; a boss's id (you have come to its place), `by`. `Due`: what comes of a first win, or `by`; it waits for the next look at the way.</summary>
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
    public string? Now => !Told.Contains("begin") ? "begin" : Waiting.FirstOrDefault();
    /// <summary>What has happened and is still to be told.</summary>
    public IEnumerable<string> Waiting => Due.Where(d => d == "by" || Bosses.All.Any(b => b.Id == d));
    /// <summary>Nothing has been told yet: the two books stand on their shelf.</summary>
    public bool AtShelf => !Told.Any(t => t == "begin" || t.StartsWith("world:", StringComparison.Ordinal));
}

/// <summary>
/// The story begins anew for everybody (D-206): on 31 December 2026 it had changed so much that it began again. It is kept under
/// new names since. Of the old one there is left what it had opened, and that there was one. `get` and `set`: the save file.
/// </summary>
public static class Anew {
    public const string Story = "jg-story", Tale = "jg-story-tale", Last = "jg-story-last", Met = "jg-boss-met";
    /// <summary>That it has begun anew here, and the bosses that were beaten before that: only there if somebody had played.</summary>
    const string Done = "jg-story-anew", Old = "jg-story-old", OldStory = "jg-bosses", OldBattle = "jg-battle";
    static readonly string[] gone = [OldStory, "jg-tale", OldBattle, "jg-wizard-seen", Met];
    static bool Has(string? text) => !string.IsNullOrEmpty(text);
    /// <summary>Before it begins anew, the old progress: once, for the achievements that it proves. Null: that is behind us.</summary>
    public static Journey? Before(Func<string, string?> get) => Has(get(Done)) ? null : Journey.Read(get(OldStory));
    /// <summary>Once in every save file, whichever program comes first.</summary>
    public static void Begin(Func<string, string?> get, Action<string, string?> set) {
        if (Before(get) is not { } was) return;
        if (was.Anything || Has(get(OldBattle))) set(Old, $"{{\"beaten\":[{string.Join(',', Bosses.All.Where(b => was.Of[b.Id].Beaten).Select(b => $"\"{b.Id}\""))}]}}");
        set(Done, "1");
        foreach (var key in gone) set(key, null);
    }
    /// <summary>Somebody played the old story here.</summary>
    public static bool HadOld(Func<string, string?> get) => Has(get(Old)) || Before(get)?.Anything == true;
    /// <summary>Beaten now or in the old story: what a boss has once opened stays open.</summary>
    public static string[] EverBeaten(Func<string, string?> get, Journey now) {
        string[] then = [];
        try {
            using var doc = JsonDocument.Parse(get(Old) ?? "{}");
            if (doc.RootElement.ValueKind == JsonValueKind.Object && doc.RootElement.TryGetProperty("beaten", out var b)) then = b.ValueKind != JsonValueKind.Array ? [] : [.. b.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.String).Select(x => x.GetString()!)];
        } catch (Exception e) when (e is JsonException or InvalidOperationException or ArgumentException) { }
        var was = Before(get);
        return [.. Bosses.All.Select(b => b.Id).Where(id => now.Of[id].Beaten || was?.Of[id].Beaten == true || then.Contains(id))];
    }
}
