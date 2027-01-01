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
public sealed record Night((int X, int Y, double P, bool Big)[] Stars, (int X, int Y, int W, int H, double P)[] Windows, (int X, int Y)[] Smoke, (int X, int Y)[] Flags, (int X, int Y, double R)? Hands, int Ground, Color[] Lit, Color Cloud, Color Flag, Color Mist);
/// <summary>A picture of the story book: where its boss stands (the middle, and the row where it is cut off), what moves in the air, warm lights, and who else is there (a boss's id, or the number of a card).</summary>
public sealed record BookPlace((float X, float Y)? Stand, string Air, (float X, float Y, float R)[] Lights, (string Who, float X, float Y, bool Mirror)[] Cast);
/// <summary>`Pictures`: "goblin/back", "goblin/front" …</summary>
public sealed record Album(Dictionary<string, Pixels> Pictures, Dictionary<string, BookPlace> Places);
/// <summary>The drawings of one theme. `Index`: of its place in the list of themes.</summary>
public sealed class Pack(string look, int index) {
    public readonly string Look = look;
    public readonly int Index = index;
    public string Codes = "";
    public Color[] Fixed = [];
    public readonly Dictionary<string, Figure> Figures = [];
    /// <summary>The bosses as they are, without a card (figures.ts, D-204), by id, in colours of their own.</summary>
    public readonly Dictionary<string, Part[]> Bosses = [];
    public (string Codes, Color[] Fixed) Paints = ("", []);
    public readonly Dictionary<string, Pixels> Pictures = [];
    public readonly Dictionary<string, (int X, int Y)> Faces = [];
    public Room[] Rooms = [];
    public Night Night = null!;
    public Skin Skin = Skin.Old;
}

public static class Art {
    public const int CardW = 48, CardH = 70, O = 21, FigRow = 16, Steps = 120;
    public const float Unit = 1.5f;
    /// <summary>What all themes have in common.</summary>
    static readonly Dictionary<string, Pixels> shared = [];
    /// <summary>The theme that is worn; the one whose characters are on the cards (another one only while Theme.Teaching); and the one whose cards are being drawn (another one only for its preview, Draw.In).</summary>
    public static Pack Worn { get; set; } = null!;
    public static Pack Cast { get; set; } = null!;
    public static Pack On { get; set; } = null!;
    public static Tint[] Suits { get; private set; } = [];
    public static Room[] Rooms => Worn.Rooms;
    public static Night Night => Worn.Night;

    public static byte[] Resource(string name) {
        using var s = typeof(Art).Assembly.GetManifestResourceStream(name)!;
        var b = new byte[s.Length];
        s.ReadExactly(b);
        return b;
    }
    public static Pixels Picture(string name) => Worn.Pictures.TryGetValue(name, out var p) ? p : shared[name];
    /// <summary>One more picture that all themes share, not from bake.mjs (Honours.cs).</summary>
    public static void Add(string name, Pixels p) => shared[name] = p;
    /// <summary>The picture of the program: the Jester's, whatever is worn.</summary>
    public static Pixels Emblem => shared["emblem"];
    /// <summary>Pictures that are another one in every theme.</summary>
    public static bool Own(string name) => name is "emblem" or "cog" or "tex/parchment-edge" or "tex/stars" or "tex/cardback" || name.StartsWith("room/", StringComparison.Ordinal) || name.StartsWith("night/", StringComparison.Ordinal) || name.StartsWith("tower/", StringComparison.Ordinal);
    public static Tint Of(Suit s) => Suits[(int)s];
    public static Figure Of(Card c) => c.IsCrown ? crown.Of : On.Figures[Key(c)];
    /// <summary>What the character is made of: a boss has a figure of its own.</summary>
    public static Part[] PartsOf(Card c) => c.Boss > 0 && On.Bosses.TryGetValue(BossId(c), out var own) ? own : Of(c).Parts;
    static string BossId(Card c) => Bosses.All[c.Boss - 1].Id;
    /// <summary>The Crown of the Road looks the same in every theme: it is drawn with the old one's colours.</summary>
    static (Figure Of, string Codes, Color[] Fixed) crown;
    /// <summary>The size of a portrait, and where on its card a character's face is, in pixels of the card.</summary>
    public static (int W, int H) FaceSize => On.Faces["size"];
    public static (int X, int Y) FaceOf(Card c) => (c.Boss > 0 && On.Faces.TryGetValue("boss-" + BossId(c), out var f)) || On.Faces.TryGetValue(Key(c), out f) ? f : On.Faces["else"];
    public static string Key(Card c) => c.Kind switch { Kind.Wizard => "wizard", Kind.Jester => "jester", _ when c.IsCrown => "crown", _ => c.Rank.ToString() };
    public static string Name(Card c) => Of(c).Name;
    /// <summary>"Crimson 13, Dragon"</summary>
    public static string FullName(Card c) => c.IsCrown ? "The Crown" : c.IsNumber ? $"{Of(c.Suit).Name} {c.Rank}, {Name(c)}" : Name(c);

    /// <summary>Reads what is shared and one theme, side by side if they are two files.</summary>
    public static Pack Load(string look) {
        var other = look == Theme.Old ? null : Task.Run(() => Open(look));
        var old = new Pack(Theme.Old, 0);
        Unpack("art.bin", d => {
            Suits = [.. d.GetProperty("suits").EnumerateArray().Select(s => new Tint(s.GetProperty("name").GetString()!, Hex(s, "main"), Hex(s, "dark"), Hex(s, "light"), Hex(s, "tint")))];
            crown = (FigureOf(d.GetProperty("cards").GetProperty("crown")), d.GetProperty("codes").GetString()!, [.. d.GetProperty("fixed").EnumerateArray().Select(x => (Color)x.GetString()!)]);
            if (other is null) Read(d, old);
        }, name => !Own(name) || name == "emblem" ? shared : other is null ? old.Pictures : null);
        return Worn = Cast = On = other?.Result ?? old;
    }
    /// <summary>One theme alone.</summary>
    public static Pack Open(string look) {
        var p = new Pack(look, Array.FindIndex(Theme.All, t => t.Id == look));
        Unpack(look == Theme.Old ? "art.bin" : $"art-{look}.bin", d => Read(d, p), name => look != Theme.Old || Own(name) ? p.Pictures : null);
        return p;
    }
    /// <summary>The pictures of a theme's story book (places.ts, D-205): read when somebody opens it, and kept until another one is.</summary>
    public static Task<Album> Book(string look) {
        if (album?.Look != look) album = (look, Task.Run(() => {
            var all = new Dictionary<string, Pixels>();
            var places = new Dictionary<string, BookPlace>();
            Unpack(look == Theme.Old ? "book.bin" : $"book-{look}.bin", d => {
                foreach (var p in d.EnumerateObject()) {
                    IEnumerable<JsonElement> List(string k) => p.Value.TryGetProperty(k, out var l) ? l.EnumerateArray() : [];
                    var stand = List("stand").Select(x => x.GetSingle()).ToArray();
                    places[p.Name] = new(stand.Length == 2 ? (stand[0], stand[1]) : null, p.Value.TryGetProperty("air", out var a) ? a.GetString()! : "",
                        [.. List("lights").Select(l => (l[0].GetSingle(), l[1].GetSingle(), l[2].GetSingle()))],
                        [.. List("cast").Select(c => (c[0].ToString(), c[1].GetSingle(), c[2].GetSingle(), c.GetArrayLength() > 3 && c[3].GetBoolean()))]);
                }
            }, _ => all);
            return new Album(all, places);
        }));
        return album.Value.Of;
    }
    static (string Look, Task<Album> Of)? album;
    /// <summary>What the themes are called.</summary>
    public static (string, string, string)[] Themes() {
        (string, string, string)[] all = [];
        Unpack("looks.bin", d => all = [.. d.EnumerateArray().Select(l => (l.GetProperty("id").GetString()!, l.GetProperty("name").GetString()!, l.GetProperty("about").GetString()!))], _ => shared);
        return all;
    }

    /// <summary>A file of bake.mjs: its words and numbers, then its pictures. `where` says where a picture goes; null: it isn't wanted.</summary>
    static void Unpack(string file, Action<JsonElement> read, Func<string, Dictionary<string, Pixels>?> where) {
        using var z = new ZLibStream(new MemoryStream(Resource(file)), CompressionMode.Decompress);
        using var ms = new MemoryStream();
        z.CopyTo(ms);
        var raw = ms.GetBuffer();
        int at = 0;
        int Int() { at += 4; return BitConverter.ToInt32(raw, at - 4); }
        int Short() { at += 2; return BitConverter.ToUInt16(raw, at - 2); }
        ReadOnlyMemory<byte> Bytes() { int n = Int(); at += n; return raw.AsMemory(at - n, n); }
        using var doc = JsonDocument.Parse(Bytes());
        read(doc.RootElement);
        for (int count = Int(); count > 0; count--) {
            var name = Encoding.UTF8.GetString(Bytes().Span);
            int w = Short(), h = Short(), colours = Short();
            if (where(name) is not { } to) { at += colours == 0 ? w * h * 4 : colours * 4 + w * h; continue; }
            var px = new int[w * h];
            if (colours == 0) { Buffer.BlockCopy(raw, at, px, 0, px.Length * 4); at += px.Length * 4; } else {
                var c = new int[colours];
                for (int i = 0; i < colours; i++) c[i] = Int();
                for (int i = 0; i < px.Length; i++) px[i] = c[raw[at++]];
            }
            to[name] = new(w, h, px);
        }
    }

    static float F(JsonElement e, string n) => e.GetProperty(n).GetSingle();
    static int I(JsonElement e, string n) => e.GetProperty(n).GetInt32();
    static Color Hex(JsonElement e, string n) => e.GetProperty(n).GetString()!;
    static Part[] PartsIn(JsonElement all) => [.. all.EnumerateArray().Select(p => {
        bool tip = p.TryGetProperty("tip", out var t);
        return new Part {
            N = p.GetProperty("n").GetString()!, X = F(p, "x"), Y = F(p, "y"), X0 = I(p, "x0"), Y0 = I(p, "y0"), W = I(p, "w"), Px = p.GetProperty("px").GetString()!,
            On = p.TryGetProperty("on", out var on) ? on.GetString()! : "", Alt = p.TryGetProperty("alt", out _), Tip = tip, TipX = tip ? t[0].GetSingle() : 0, TipY = tip ? t[1].GetSingle() : 0,
        };
    })];
    static Figure FigureOf(JsonElement c) {
        var m = c.GetProperty("move");
        return new() {
            Name = c.GetProperty("name").GetString()!, Scene = c.GetProperty("scene").GetString()!,
            Parts = PartsIn(c.GetProperty("parts")),
            Show = new() {
                Ms = I(m, "ms"), Pop = F(m, "pop"), Hit = F(m, "hit"), Smear = [.. m.GetProperty("smear").EnumerateArray().Select(x => x.GetString()!)],
                Tracks = m.GetProperty("tracks").EnumerateObject().ToDictionary(t => t.Name, t => {
                    float[] v = [.. t.Value.EnumerateArray().Select(x => x.GetSingle())];
                    return Enumerable.Range(0, Steps + 1).Select(i => i * 8).Select(k => new Pose { R = v[k], X = v[k + 1], Y = v[k + 2], Sx = v[k + 3], Sy = v[k + 4], B = v[k + 5], On = v[k + 6] == 1, Off = v[k + 7] == 1 }).ToArray();
                }),
            },
        };
    }
    static void Read(JsonElement d, Pack to) {
        to.Codes = d.GetProperty("codes").GetString()!;
        to.Fixed = [.. d.GetProperty("fixed").EnumerateArray().Select(x => (Color)x.GetString()!)];
        var own = d.GetProperty("bosses");
        to.Paints = (own.GetProperty("codes").GetString()!, [.. own.GetProperty("fixed").EnumerateArray().Select(x => (Color)x.GetString()!)]);
        foreach (var b in own.GetProperty("of").EnumerateObject()) to.Bosses[b.Name] = PartsIn(b.Value);
        foreach (var f in d.GetProperty("faces").EnumerateObject()) to.Faces[f.Name] = (f.Value[0].GetInt32(), f.Value[1].GetInt32());
        foreach (var c in d.GetProperty("cards").EnumerateObject()) to.Figures[c.Name] = FigureOf(c.Value);
        to.Rooms = [.. d.GetProperty("rooms").EnumerateArray().Select(r => new Room(I(r, "w"), I(r, "h"), r.GetProperty("battle").GetBoolean(),
            [.. r.GetProperty("live").EnumerateArray().Select(l => new Live(I(l, "i"), I(l, "x"), I(l, "y"), I(l, "frames"), I(l, "ms"), l.GetProperty("jumpy").GetBoolean()))]))];
        var n = d.GetProperty("night");
        IEnumerable<JsonElement> All(string k) => n.GetProperty(k).EnumerateArray();
        to.Night = new(
            [.. All("stars").Select(s => (I(s, "x"), I(s, "y"), (double)F(s, "p"), s.GetProperty("big").GetBoolean()))], [.. All("windows").Select(w => (I(w, "x"), I(w, "y"), I(w, "w"), I(w, "h"), (double)F(w, "p")))],
            [.. All("smoke").Select(s => ((int)F(s, "x"), (int)F(s, "y")))], [.. All("flags").Select(s => ((int)F(s, "x"), (int)F(s, "y")))],
            n.TryGetProperty("hands", out var clock) ? (I(clock, "x"), I(clock, "y"), clock.GetProperty("r").GetDouble()) : null, I(n, "ground"), [.. All("lit").Select(x => (Color)x.GetString()!)], Hex(n, "cloud"), Hex(n, "flag"), Hex(n, "mist"));
        if (!d.TryGetProperty("skin", out var skin)) return;
        var c1 = skin.GetProperty("colours");
        var back = skin.GetProperty("back");
        to.Skin = new(Hex(c1, "paper"), Hex(c1, "paper-light"), Hex(c1, "edge"), Hex(c1, "wood"), Hex(c1, "wood-hover"), Hex(c1, "wood-dark"), Hex(c1, "plum"), Hex(c1, "plum-light"), Hex(c1, "night"),
            [.. skin.GetProperty("sky").EnumerateArray().Select(s => (s[0].GetSingle(), (Color)s[1].GetString()!))], (Hex(back, "fill"), F(back, "tile"), Hex(back, "emblem")),
            [.. skin.GetProperty("cogs").EnumerateArray().Select(c => new Cog(c.GetProperty("side").GetString() == "right", F(c, "x"), F(c, "y"), F(c, "w"), F(c, "seconds"), I(c, "steps")))]);
    }

    static readonly Tint Plain = new("", "#7a55b0", "#3a2566", "#cfb3f3", "#e6dcf2");
    /// <summary>The 13 tones of a suit (suitTones in cardart.ts).</summary>
    static Color[] Tones(Tint s) => [
        s.Dark.Mix("#140c22", .5), s.Dark, s.Main, s.Main.Mix(s.Light, .55), s.Light.Mix("#ffffff", .25), s.Pale.Mix(s.Main, .22), s.Pale.Mix(s.Main, .42),
        s.Dark.Mix("#0c0818", .72), s.Dark.Mix("#120c20", .42), s.Dark.Mix(s.Main, .3), s.Main.Mix(s.Pale, .28), s.Main.Mix(s.Pale, .58), s.Main.Mix(s.Pale, .84)];

    /// <summary>Decodes a run-length picture `w` wide and paints it for the card's suit; the height follows from its length.</summary>
    public static Pixels Paint(string code, int w, Card card, double haze = 0, bool own = false) {
        var tones = own ? [] : Tones(card.IsNumber ? Of(card.Suit) : Plain);
        var (codes, solid) = own ? On.Paints : card.IsCrown ? (crown.Codes, crown.Fixed) : (On.Codes, On.Fixed);
        Color over = card.IsNumber && !own ? tones[8] : "#2a1a4a";
        var at = new List<int>(w * CardH);
        int run = 0;
        foreach (char ch in code) {
            if (ch is >= '0' and <= '9') { run = run * 10 + ch - '0'; continue; }
            int c = codes.IndexOf(ch, StringComparison.Ordinal), v = 0;
            if (c > 0) {
                var col = (c <= tones.Length ? tones[c - 1] : solid[c - 1 - tones.Length]).Mix(over, haze);
                v = col.R | col.G << 8 | col.B << 16 | 255 << 24;
            }
            for (int n = Math.Max(1, run); n > 0; n--) at.Add(v);
            run = 0;
        }
        return new(w, at.Count / w, [.. at]);
    }
}
