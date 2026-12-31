// The story book (D-205) in numbers (bookplan.ts): how big it is in every window, and what moves in the pictures. How long everything
// takes, how many things are in the air, and what is written on the shelf comes from there as it is (tools/share.mjs → data/book.json).
// What is a function there is written here once more; the check of the native version compares the two (tools/book.mjs).
using System.Text.Json;

namespace JestersGambit.Engine;

/// <summary>Everything in cells: a cell is one pixel of the pictures.</summary>
public readonly record struct Cells(int X, int Y, int W, int H) { public int R => X + W; public int B => Y + H; }
/// <summary>The open book in a window: `Z` pixels to a cell, `Tall`: one page above the other, and the window itself, `W` x `H` cells.</summary>
public sealed record BookLayout(int Z, bool Tall, int W, int H, Cells Cover, Cells Left, Cells Right, Cells Pic, Cells Words);
/// <summary>One thing in the air: `W` x `H` pixels at X, Y, how strong (0 to 1), its colour; `Near`: in front of whoever stands there.</summary>
public readonly record struct Mote(int X, int Y, int W, int H, double A, string C, bool Near);

public static class BookPlan {
    static readonly JsonElement data = Read();
    static JsonElement Read() {
        using var s = typeof(BookPlan).Assembly.GetManifestResourceStream("book.json")!;
        using var doc = JsonDocument.Parse(s);
        return doc.RootElement.Clone();
    }
    static int Int(string of, string name) => data.GetProperty(of).GetProperty(name).GetInt32();
    static int Ms(string name) => Int("BOOK_MS", name);
    static string Say(string name) => data.GetProperty("SHELF").GetProperty(name).GetString()!;

    /// <summary>A picture of a place, in pixels.</summary>
    public static readonly int PicW = Int("PIC", "w"), PicH = Int("PIC", "h");
    /// <summary>The cover is so much bigger than its pages.</summary>
    public static readonly int Edge = data.GetProperty("EDGE").GetInt32();
    /// <summary>In ms. The closed book comes in (`Rise`) and is opened. `Step`: how many pictures a page that turns has.</summary>
    public static readonly int Rise = Ms("rise"), Open = Ms("open"), Turn = Ms("turn"), Shut = Ms("shut"), Gone = Ms("gone"), Parallax = Ms("parallax"), Taken = Ms("taken"), Step = Ms("step");
    /// <summary>A picture that only breathes is drawn so often (ms).</summary>
    public static readonly int Idle = data.GetProperty("IDLE_MS").GetInt32();
    /// <summary>How far the layers of a picture come from the side when its page is opened, in pixels.</summary>
    public static readonly int DeepBack = Int("DEPTH", "back"), DeepCast = Int("DEPTH", "cast"), DeepFront = Int("DEPTH", "front");
    /// <summary>What stands on the shelf.</summary>
    public static readonly string Title = Say("title"), Again = Say("again"), About = Say("about"), WrittenAnew = Say("anew");
    public static string Line(string look) => data.GetProperty("SHELF").GetProperty("lines").TryGetProperty(look, out var l) ? l.GetString()! : "";
    /// <summary>The others in a picture wear one suit each, whichever picture they are in, by the number of their card; whoever isn't here is green.</summary>
    public static Suit SuitOf(string look, int card) => data.GetProperty("CAST_SUIT").TryGetProperty(look, out var all) && all.TryGetProperty(card.ToString(System.Globalization.CultureInfo.InvariantCulture), out var s) ? s.GetString() switch { "hearts" => Suit.Hearts, "diamonds" => Suit.Diamonds, "spades" => Suit.Spades, _ => Suit.Clubs } : Suit.Clubs;
    /// <summary>What the wind, the water or the fire of a picture sounds like; null: it is silent.</summary>
    public static string? Heard(string air) => data.GetProperty("HEARD").TryGetProperty(air, out var s) ? s.GetString() : null;
    static readonly Dictionary<string, int> many = data.GetProperty("MANY").EnumerateObject().ToDictionary(x => x.Name, x => x.Value.GetInt32());
    public static int Many(string air) => many.GetValueOrDefault(air);
    public static IEnumerable<string> Airs => many.Keys;

    static int Floor(double v) => (int)Math.Floor(v);
    /// <summary>For a window of so many pixels. The pictures grow by whole ones.</summary>
    public static BookLayout Layout(int w, int h) {
        bool tall = h > w;
        var (leastW, leastH) = tall ? (PicW + 8 + 2 * Edge, PicH + 8 + 112 + 2 * Edge) : (2 * (PicW + 10) + 2 * Edge, PicH + 22 + 2 * Edge);
        int z = Math.Max(1, Math.Min(w / leastW, h / leastH));
        int W = (w + z - 1) / z, H = (h + z - 1) / z, inW = w / z - 2 * Edge, inH = h / z - 2 * Edge;
        if (tall) {
            int wide = Math.Clamp(inW - 2, PicW + 4, 176), top = PicH + 10, low = Math.Clamp(inH - top - 2, 100, 172), left = Floor((W - wide) / 2.0), up = Floor((H - top - low) / 2.0);
            return new(z, tall, W, H, new(left - Edge, up - Edge, wide + 2 * Edge, top + low + 2 * Edge), new(left, up, wide, top), new(left, up + top, wide, low),
                new(left + (wide - PicW) / 2, up + 5, PicW, PicH), new(left + 7, up + top + 7, wide - 14, low - 12));
        }
        int pw = Math.Clamp(Floor((inW - 2) / 2.0), PicW + 8, 172), ph = Math.Clamp(inH - 2, PicH + 18, 148), x = W / 2 - pw, y = Floor((H - ph) / 2.0);
        return new(z, tall, W, H, new(x - Edge, y - Edge, 2 * pw + 2 * Edge, ph + 2 * Edge), new(x, y, pw, ph), new(x + pw, y, pw, ph),
            new(x + (pw - PicW) / 2, y + Floor((ph - PicH) * .42), PicW, PicH), new(x + pw + 10, y + 9, pw - 19, ph - 17));
    }

    // ---- what moves in a picture ----------------------------------------------------------------------
    /// <summary>Always the same number (0 to 1) for the same thing.</summary>
    static double Luck(int i, int k) { double n = Math.Sin(i * 127.1 + k * 311.7) * 43758.5453; return n - Math.Floor(n); }
    static double Round(double v, double of) => (v % of + of) % of;
    static int Whole(double v) => Floor(v + .5);
    static readonly string[] leaf = ["#d9762e", "#b8432a", "#e0a83c", "#9a5a26"], petal = ["#f2b6c6", "#e88aa6", "#fbe0e6"], ember = ["#ffd98a", "#f39a2b", "#e8551c"];
    /// <summary>Where thing `i` is after `t` seconds. It has no memory, so any moment can be drawn at once.</summary>
    public static Mote Mote(string kind, int i, double t) {
        double p = Luck(i, 1), q = Luck(i, 2), r = Luck(i, 3);
        Mote One(string c, double x, double y, double a = 1, int w = 1, int h = 0) => new(Whole(x), Whole(y), w, h == 0 ? w : h, a, c, i % 3 == 0);
        // Falls (or rises) through the picture and begins again.
        (double X, double Y) Falls(double speed, double sway, double side = 0) => (Round(p * 150 + side * t + sway * Math.Sin(t * (.7 + r) + i), 150) - 7, Round(q * 110 + speed * (.7 + .6 * r) * t, 110) - 7);
        switch (kind) {
            case "leaves": { var s = Falls(9, 7, 5); bool flat = Math.Sin(t * 3 + i) > 0; return One(leaf[i % 4], s.X, s.Y, 1, flat ? 3 : 2, flat ? 1 : 2); }
            case "petals": { var s = Falls(7, 6, 4); return One(petal[i % 3], s.X, s.Y, 1, Math.Sin(t * 2.4 + i) > 0 ? 2 : 1, 1); }
            case "snow": { var s = Falls(8, 4, 2); return One("#eef4ff", s.X, s.Y, .9, i % 5 == 0 ? 2 : 1); }
            case "rain": { var s = Falls(110, 0, -22); return One("#b9d3ea", s.X, s.Y, .4, 1, 5); }
            case "embers": { var s = Falls(-13, 5); return One(ember[Floor(t * 3 + i) % 3], s.X, s.Y, .35 + .65 * Math.Clamp(s.Y / 70, 0, 1)); }
            case "dust": { var s = Falls(-1.6, 6, 1); return One("#fff1d0", s.X, s.Y, .25 + .25 * Math.Sin(t * .9 + i * 2)); }
            case "stars": { double k = .5 + .5 * Math.Sin(t * (.8 + r) + i * 2.4); return One("#fff6d8", p * PicW, q * 44, .15 + .85 * k * k, r > .8 && k > .8 ? 2 : 1); }
            case "steam": { double k = Round(q + t * (.09 + .06 * r), 1); int s = Whole(3 + 9 * k); return One("#eef0f4", p * PicW + 6 * Math.Sin(k * 5 + i) - s / 2.0, PicH - k * 84, .24 * Math.Sin(Math.PI * k), s, Whole(s * .7)); }
            case "bubbles": { var s = Falls(-10, 3); return One("#cdeff5", s.X, s.Y, .65, i % 4 == 0 ? 3 : 2); }
            case "fireflies": { double k = Math.Sin(t * (.9 + r) + i * 1.9); return One("#e6f58a", p * 124 + 8 * Math.Sin(t * .5 + i) + 6, 30 + q * 56 + 6 * Math.Sin(t * .7 + i * 1.7), Math.Max(0, k), i % 4 == 0 ? 2 : 1); }
            default: return default;
        }
    }
    /// <summary>Lights breathe: how strong a lamp is after `t` seconds, each in its own time.</summary>
    public static double Glow(int i, double t) => .72 + .2 * Math.Sin(t * 1.5 + i * 2.1) + .08 * Math.Sin(t * 5.3 + i);
    /// <summary>Whoever stands there breathes: half pixels higher, from 0 to 2, in steps.</summary>
    public static int Breath(int i, double t) => Whole(1 + Math.Sin(t * 1.9 + i * 1.3));
}
