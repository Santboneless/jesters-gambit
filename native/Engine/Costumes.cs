// Who plays the story's bosses in another theme (themes/*/bosses.ts, taken over by tools/share.mjs): other names, other words,
// and how their rules are told. How they play, their rules and their life stay what they are in bosses.json.
using System.Text.Json;

namespace JestersGambit.Engine;

public static class Costumes {
    // Read when somebody first wears another theme.
    static readonly Lazy<JsonElement> all = new(() => {
        using var s = typeof(Costumes).Assembly.GetManifestResourceStream("costumes.json")!;
        return JsonDocument.Parse(s).RootElement;
    });
    static readonly Dictionary<(string, string, bool), Boss> worn = [];

    /// <summary>The boss as this theme plays it, with its life and wits as they are now; a theme without costumes has the engine's own names.</summary>
    public static Boss Dress(this Boss b, string look) {
        // Nerine plays otherwise in the story than on the Road, where she sings keepsakes to sleep.
        if (!worn.TryGetValue((look, b.Id, b.Lulls), out var c)) worn[(look, b.Id, b.Lulls)] = c = Made(look, b.Lulls ? Bosses.OnRoad(b.Id) : Bosses.ById(b.Id));
        return b with { Name = c.Name, Title = c.Title, Strategy = c.Strategy, Twists = c.Twists, Heads = c.Heads, HeadTag = c.HeadTag, Slept = c.Slept, Bystanders = c.Bystanders, Mate = c.Mate, Lines = c.Lines, Rise = c.Rise, She = c.She };
    }
    /// <summary>The head of the story page, before and after the nine are beaten; null: this theme leaves it as it is.</summary>
    public static string? Story(string look, bool after) => all.Value.TryGetProperty(look, out var t) ? t.GetProperty("story").GetProperty(after ? "after" : "before").GetString() : null;

    static Boss Made(string look, Boss b) {
        if (look == "medieval" || !all.Value.TryGetProperty(look, out var t) || !t.GetProperty("bosses").TryGetProperty(b.Id, out var c)) return b;
        var here = !b.Lulls && c.TryGetProperty("inStory", out var story) ? story : c;
        string Str(string n, string otherwise) => c.TryGetProperty(n, out var v) ? v.GetString()! : otherwise;
        return b with {
            Name = Str("name", b.Name), Title = Str("title", b.Title), Strategy = here.TryGetProperty("strategy", out var plan) ? plan.GetString()! : b.Strategy, HeadTag = Str("headTag", b.HeadTag), Slept = Str("slept", b.Slept),
            Twists = here.TryGetProperty("twists", out var twists) ? Bosses.TwistsOf(twists) : b.Twists, Heads = c.TryGetProperty("heads", out var h) ? Bosses.Words(h) : b.Heads,
            Mate = b.Mate is null ? null : Str("mate", b.Mate), Bystanders = c.TryGetProperty("bystanders", out var g) ? Bosses.Words(g) : b.Bystanders, Lines = c.TryGetProperty("lines", out var l) ? Bosses.LinesOf(l) : b.Lines,
            Rise = c.TryGetProperty("rise", out var rise) ? rise.GetString() : null, She = c.TryGetProperty("she", out var she) && she.GetBoolean(),
        };
    }
}
