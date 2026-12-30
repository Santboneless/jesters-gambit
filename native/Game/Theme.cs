// The theme (art/theme.ts, D-115): the cards' cast with its moves, effects and sounds, the table, the page and the towers that go
// with it, and who plays the story. Everybody picks their own on the home page or in the game's menu, also in the middle of
// a game. What a theme looks like comes from tools/bake.mjs: art.bin is the old one and what they all share, a theme's own
// file holds only what is different in it. Only the one that is worn stays in memory.
namespace JestersGambit.Desktop;
using Engine;

/// <summary>The colours of a theme and what stands beside the menus. `Sky`: from the top down, over nothing but the night if it is empty.</summary>
public sealed record Skin(Color Paper, Color Light, Color Edge, Color Wood, Color WoodOver, Color WoodDark, Color Plum, Color PlumOver, Color Night, (float At, Color C)[] Sky, (Color Fill, float Tile, Color Emblem) Back, Cog[] Cogs) {
    public static readonly Skin Old = new("#ecdcb3", "#f7ecd2", "#c9a96e", "#7a4e24", "#8f5d2c", "#3b2a1c", "#2f2350", "#3b2d63", "#1a1d33", [], ("#263350", 48, "#23304a"), []);
}
/// <summary>A cog on a tower; place and size in widths of the tower, one turn in so many seconds, backwards if they are less than 0.</summary>
public sealed record Cog(bool Right, float X, float Y, float W, float Seconds, int Steps);

public static class Theme {
    /// <summary>The same key and values as in the browser version, so both desktop programs agree.</summary>
    public const string Key = "jg-look", Old = "medieval";
    public static (string Id, string Name, string About)[] All { get; private set; } = [];
    public static string Worn => Art.Worn.Look;
    /// <summary>The story as this theme tells it.</summary>
    public static Tale Tale => Tale.In(Worn);
    static readonly Dictionary<string, Task<Pack>> packs = [];

    /// <summary>At the start: last time's theme, or the old one if this version doesn't know it.</summary>
    public static void Load(string? saved) {
        All = Art.Themes();
        var id = All.Any(t => t.Id == saved) ? saved! : Old;
        packs[id] = Task.FromResult(Art.Load(id));
    }
    /// <summary>A theme's drawings, unpacked beside the game.</summary>
    public static Task<Pack> Fetch(string id) => packs.TryGetValue(id, out var p) ? p : packs[id] = Task.Run(() => Art.Open(id));
    public static void Wear(string id) { Art.Worn = Fetch(id).Result; Teach(Teaching); }
    /// <summary>The tutorial and How to play are about the old theme's cards, whatever is worn (useClassicLook in the browser). The table, the page and the backs stay the player's own.</summary>
    public static bool Teaching { get; private set; }
    /// <summary>Whether the characters are other ones now.</summary>
    public static bool Teach(bool on) {
        var was = Art.Cast;
        Teaching = on;
        Art.Cast = Art.On = on ? Fetch(Old).Result : Art.Worn;
        return Art.Cast != was;
    }
    /// <summary>Lets go of the themes nobody wears.</summary>
    public static void Tidy() { foreach (var id in packs.Keys.Where(k => k != Worn && k != Art.Cast.Look).ToArray()) packs.Remove(id); }

    // ---- its words ------------------------------------------------------------------------------------
    public static Boss Dress(Boss b) => b.Dress(Worn);
    public static string? Story(bool after) => Worn == Old ? null : Costumes.Story(Worn, after);
    static readonly Dictionary<(string, string), string> said = [];
    /// <summary>
    /// A sentence of the rules with the special cards' names of this theme ("a Sorcerer" → "an Inventor"). "The Sorcerer" and "the
    /// Jester" are the bosses, and keep their names.
    /// </summary>
    public static string Say(string text) {
        var cast = Art.Cast.Look;
        if (cast == Old) return text;
        if (said.TryGetValue((cast, text), out var known)) return known;
        if (said.Count > 1000) said.Clear();
        return said[(cast, text)] = Named(Named(text, "Sorcerer", Art.Name(Card.Wizard(1))), "Jester", Art.Name(Card.Jester(1)));
    }
    static Dictionary<string, string>? first;
    /// <summary>A sentence about cards that lie there in this theme ("a Dragon" → "a Locomotive"), for the examples: all names of cards, and "the Sorcerer" is the card, too (sayCards in theme.ts).</summary>
    public static string SayCards(string text) {
        var cast = Art.Cast;
        if (cast.Look == Old) return text;
        first ??= Fetch(Old).Result.Figures.ToDictionary(f => f.Value.Name, f => f.Key);
        return System.Text.RegularExpressions.Regex.Replace(text, $@"\b(?:([Aa])n? )?({string.Join('|', first.Keys)})(s?)\b(?!'s wheel)", m => {
            var now = cast.Figures[first[m.Groups[2].Value]].Name;
            return $"{(m.Groups[1].Success ? $"{m.Groups[1].Value}{("AEIOU".Contains(now[0]) ? "n" : "")} " : "")}{now}{m.Groups[3].Value}";
        });
    }
    static string Named(string text, string word, string name) {
        bool Letter(int i) => i >= 0 && i < text.Length && (char.IsAsciiLetterOrDigit(text[i]) || text[i] == '_');
        var made = new System.Text.StringBuilder();
        int from = 0;
        for (int i = text.IndexOf(word, StringComparison.Ordinal); i >= 0; i = text.IndexOf(word, i + 1, StringComparison.Ordinal)) {
            int end = i + word.Length;
            bool many = end < text.Length && text[end] == 's';
            var rest = text.AsSpan(many ? end + 1 : end);
            var front = text.AsSpan(0, i);
            if (Letter(i - 1) || Letter(many ? end + 1 : end) || rest.StartsWith("'s wheel") || front.EndsWith("the ") || front.EndsWith("The ")) continue;
            made.Append(text, from, i - from);
            if (!many && (front.EndsWith("a ") || front.EndsWith("A ")) && !Letter(i - 3) && "AEIOU".Contains(name[0])) made.Insert(made.Length - 1, 'n');
            made.Append(name);
            from = end;
        }
        return made.Append(text, from, text.Length - from).ToString();
    }

    // ---- behind the pages -----------------------------------------------------------------------------
    /// <summary>The sky over the pages and a tower on each side.</summary>
    /// <summary>Where the two towers stand.</summary>
    public static (Box Left, Box Right) Towers(Draw d) { float w = Math.Clamp(d.W * .14f, 150, 230), h = w * d.Pic("tower/left").H / d.Pic("tower/left").W; return (new(0, 0, w, h), new(d.W - w, 0, w, h)); }
    public static void Castle(Draw d, double now) {
        var skin = Art.Worn.Skin;
        for (int i = 1; i < skin.Sky.Length; i++) {
            var ((a, c), (b, e)) = (skin.Sky[i - 1], skin.Sky[i]);
            float y0 = a * d.H, y1 = b * d.H;
            d.Triangles([(0, y0, c), (d.W, y0, c), (d.W, y1, e), (0, y0, c), (d.W, y1, e), (0, y1, e)]);
        }
        d.Tile("tex/stars", new(0, 0, d.W, d.H), 384);
        var (left, right) = Towers(d);
        d.Put("tower/left", left); d.Put("tower/right", right);
        float w = left.W;
        foreach (var c in skin.Cogs) {
            // In steps, like a clock.
            double turn = Math.Floor(now / 1000 / Math.Abs(c.Seconds) * c.Steps) % c.Steps / c.Steps * 360 * Math.Sign(c.Seconds);
            d.Put("cog", new((c.Right ? d.W - w : 0) + c.X * w, c.Y * w, c.W * w, c.W * w), turn: turn == 0 ? 360 : turn);
        }
    }
}
