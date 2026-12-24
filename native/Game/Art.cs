// The pictures, taken over from the web version (tools/bake.mjs → data/art.bin): characters in parts that move, scenes for
// the cards, the room, frames and icons. Here they are unpacked and given the colours of a suit.
using System.IO.Compression;
using System.Text;
using System.Text.Json;

namespace JestersGambit.Desktop;
using Engine;

/// <summary>A part of a character. It turns round (X, Y), hangs on another part, and may bend towards its tip.</summary>
public sealed class Part { public string N = "", On = ""; public float X, Y, TipX, TipY; public int X0, Y0, W; public bool Tip, Alt; public string Px = ""; }
/// <summary>How a part stands at one moment: turned, moved, stretched, bent, shown or hidden.</summary>
public struct Pose { public float R, X, Y, Sx, Sy, B; public bool On, Off; public static readonly Pose Rest = new() { Sx = 1, Sy = 1 }; }
/// <summary>What a character does when its card is played; `Hit`: when the blow lands (0 to 1).</summary>
public sealed class Show { public int Ms; public float Pop, Hit; public HashSet<string> Smear = []; public Dictionary<string, Pose[]> Tracks = []; }
public sealed class Figure { public string Name = "", Scene = ""; public Part[] Parts = []; public Show Show = new(); }
public sealed record Tint(string Name, Color Main, Color Dark, Color Light, Color Pale);
/// <summary>Pixels R, G, B, A.</summary>
public sealed record Pixels(int W, int H, int[] Px);
public sealed record Live(int I, int X, int Y, int Frames, int Ms, bool Jumpy);
public sealed record Room(int W, int H, bool Battle, Live[] Live);
public sealed record Night((int X, int Y, double P, bool Big)[] Stars, (int X, int Y, int W, int H, double P)[] Windows, (int X, int Y)[] Smoke, (int X, int Y)[] Flags, int Ground, Color[] Lit, Color Cloud, Color Flag, Color Mist);

public static class Art {
    public const int CardW = 48, CardH = 70, O = 21, FigRow = 16, Steps = 120;
    public const float Unit = 1.5f;
    static string codes = "";
    static Color[] fixedTones = [];
    static readonly Dictionary<string, Figure> figures = [];
    static readonly Dictionary<string, Pixels> pictures = [];
    public static Tint[] Suits { get; private set; } = [];
    public static Room[] Rooms { get; private set; } = [];
    public static Night Night { get; private set; } = null!;

    public static byte[] Resource(string name) {
        using var s = typeof(Art).Assembly.GetManifestResourceStream(name)!;
        var b = new byte[s.Length];
        s.ReadExactly(b);
        return b;
    }
    public static Pixels Picture(string name) => pictures[name];
    public static Tint Of(Suit s) => Suits[(int)s];
    public static Figure Of(Card c) => figures[Key(c)];
    static readonly Dictionary<string, (int X, int Y)> faces = [];
    /// <summary>The size of a portrait, and where on its card a character's face is, in pixels of the card.</summary>
    public static (int W, int H) FaceSize { get; private set; }
    public static (int X, int Y) FaceOf(Card c) => faces.TryGetValue(Key(c), out var f) ? f : faces["else"];
    public static string Key(Card c) => c.Kind switch { Kind.Wizard => "wizard", Kind.Jester => "jester", _ => c.Rank.ToString() };
    public static string Name(Card c) => Of(c).Name;
    /// <summary>"Crimson 13, Dragon"</summary>
    public static string FullName(Card c) => c.IsNumber ? $"{Of(c.Suit).Name} {c.Rank}, {Name(c)}" : Name(c);

    public static void Load() {
        using var z = new ZLibStream(new MemoryStream(Resource("art.bin")), CompressionMode.Decompress);
        using var ms = new MemoryStream();
        z.CopyTo(ms);
        var raw = ms.GetBuffer();
        int at = 0;
        int Int() { at += 4; return BitConverter.ToInt32(raw, at - 4); }
        int Short() { at += 2; return BitConverter.ToUInt16(raw, at - 2); }
        ReadOnlyMemory<byte> Bytes() { int n = Int(); at += n; return raw.AsMemory(at - n, n); }
        using var doc = JsonDocument.Parse(Bytes());
        Read(doc.RootElement);
        for (int count = Int(); count > 0; count--) {
            var name = Encoding.UTF8.GetString(Bytes().Span);
            int w = Short(), h = Short(), colours = Short();
            var px = new int[w * h];
            if (colours == 0) { Buffer.BlockCopy(raw, at, px, 0, px.Length * 4); at += px.Length * 4; } else {
                var c = new int[colours];
                for (int i = 0; i < colours; i++) c[i] = Int();
                for (int i = 0; i < px.Length; i++) px[i] = c[raw[at++]];
            }
            pictures[name] = new(w, h, px);
        }
    }

    static float F(JsonElement e, string n) => e.GetProperty(n).GetSingle();
    static int I(JsonElement e, string n) => e.GetProperty(n).GetInt32();
    static Color Hex(JsonElement e, string n) => e.GetProperty(n).GetString()!;
    static void Read(JsonElement d) {
        codes = d.GetProperty("codes").GetString()!;
        fixedTones = [.. d.GetProperty("fixed").EnumerateArray().Select(x => (Color)x.GetString()!)];
        foreach (var f in d.GetProperty("faces").EnumerateObject()) faces[f.Name] = (f.Value[0].GetInt32(), f.Value[1].GetInt32());
        FaceSize = faces["size"];
        Suits = [.. d.GetProperty("suits").EnumerateArray().Select(s => new Tint(s.GetProperty("name").GetString()!, Hex(s, "main"), Hex(s, "dark"), Hex(s, "light"), Hex(s, "tint")))];
        foreach (var c in d.GetProperty("cards").EnumerateObject()) {
            var m = c.Value.GetProperty("move");
            figures[c.Name] = new() {
                Name = c.Value.GetProperty("name").GetString()!, Scene = c.Value.GetProperty("scene").GetString()!,
                Parts = [.. c.Value.GetProperty("parts").EnumerateArray().Select(p => {
                    bool tip = p.TryGetProperty("tip", out var t);
                    return new Part {
                        N = p.GetProperty("n").GetString()!, X = F(p, "x"), Y = F(p, "y"), X0 = I(p, "x0"), Y0 = I(p, "y0"), W = I(p, "w"), Px = p.GetProperty("px").GetString()!,
                        On = p.TryGetProperty("on", out var on) ? on.GetString()! : "", Alt = p.TryGetProperty("alt", out _), Tip = tip, TipX = tip ? t[0].GetSingle() : 0, TipY = tip ? t[1].GetSingle() : 0,
                    };
                })],
                Show = new() {
                    Ms = I(m, "ms"), Pop = F(m, "pop"), Hit = F(m, "hit"), Smear = [.. m.GetProperty("smear").EnumerateArray().Select(x => x.GetString()!)],
                    Tracks = m.GetProperty("tracks").EnumerateObject().ToDictionary(t => t.Name, t => {
                        float[] v = [.. t.Value.EnumerateArray().Select(x => x.GetSingle())];
                        return Enumerable.Range(0, Steps + 1).Select(i => i * 8).Select(k => new Pose { R = v[k], X = v[k + 1], Y = v[k + 2], Sx = v[k + 3], Sy = v[k + 4], B = v[k + 5], On = v[k + 6] == 1, Off = v[k + 7] == 1 }).ToArray();
                    }),
                },
            };
        }
        Rooms = [.. d.GetProperty("rooms").EnumerateArray().Select(r => new Room(I(r, "w"), I(r, "h"), r.GetProperty("battle").GetBoolean(),
            [.. r.GetProperty("live").EnumerateArray().Select(l => new Live(I(l, "i"), I(l, "x"), I(l, "y"), I(l, "frames"), I(l, "ms"), l.GetProperty("jumpy").GetBoolean()))]))];
        var n = d.GetProperty("night");
        IEnumerable<JsonElement> All(string k) => n.GetProperty(k).EnumerateArray();
        Night = new(
            [.. All("stars").Select(s => (I(s, "x"), I(s, "y"), (double)F(s, "p"), s.GetProperty("big").GetBoolean()))], [.. All("windows").Select(w => (I(w, "x"), I(w, "y"), I(w, "w"), I(w, "h"), (double)F(w, "p")))],
            [.. All("smoke").Select(s => ((int)F(s, "x"), (int)F(s, "y")))], [.. All("flags").Select(s => ((int)F(s, "x"), (int)F(s, "y")))], I(n, "ground"), [.. All("lit").Select(x => (Color)x.GetString()!)], Hex(n, "cloud"), Hex(n, "flag"), Hex(n, "mist"));
    }

    static readonly Tint Plain = new("", "#7a55b0", "#3a2566", "#cfb3f3", "#e6dcf2");
    /// <summary>The 13 tones of a suit (suitTones in cardart.ts).</summary>
    static Color[] Tones(Tint s) => [
        s.Dark.Mix("#140c22", .5), s.Dark, s.Main, s.Main.Mix(s.Light, .55), s.Light.Mix("#ffffff", .25), s.Pale.Mix(s.Main, .22), s.Pale.Mix(s.Main, .42),
        s.Dark.Mix("#0c0818", .72), s.Dark.Mix("#120c20", .42), s.Dark.Mix(s.Main, .3), s.Main.Mix(s.Pale, .28), s.Main.Mix(s.Pale, .58), s.Main.Mix(s.Pale, .84)];

    /// <summary>Decodes a run-length picture `w` wide and paints it for the card's suit; the height follows from its length.</summary>
    public static Pixels Paint(string code, int w, Card card, double haze = 0) {
        var tones = Tones(card.IsNumber ? Of(card.Suit) : Plain);
        Color over = card.IsNumber ? tones[8] : "#2a1a4a";
        var at = new List<int>(w * CardH);
        int run = 0;
        foreach (char ch in code) {
            if (ch is >= '0' and <= '9') { run = run * 10 + ch - '0'; continue; }
            int c = codes.IndexOf(ch, StringComparison.Ordinal), v = 0;
            if (c > 0) {
                var col = (c <= tones.Length ? tones[c - 1] : fixedTones[c - 1 - tones.Length]).Mix(over, haze);
                v = col.R | col.G << 8 | col.B << 16 | 255 << 24;
            }
            for (int n = Math.Max(1, run); n > 0; n--) at.Add(v);
            run = 0;
        }
        return new(w, at.Count / w, [.. at]);
    }
}
