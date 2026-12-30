// The coin that decides ties (D-161), as coin.ts turns it: pressed down, up in the air, on its edge, slower and slower, then
// over to the next side or back. Everything is a function of time; how it falls was decided by the rules before.
namespace JestersGambit.Desktop;
using Engine;

/// <summary>What the coin is about to do. `Way`: 0 to 3, over or back, and whether it leans the wrong way first. `From`: how far it was turned when it was tossed.</summary>
public readonly record struct Fall(CoinSide Result, int Way, double From) {
    // As in coin.ts: the same toss everywhere (D-182).
    const double Press = 170, Fly = 860, High = 78, Turns = 1, Roll = 1290, Slow = 2.3, Hang = 430, Drop = 260;
    const int Halves = 7;
    public const double Pressed = Press;
    public const double Lands = Press + Fly, Hangs = Lands + Roll, Fallen = Hangs + Hang + Drop, Hop = 260;
    const double Pi = Math.PI;

    public readonly record struct Pose(double Spin, double Flip = 0, double Lean = 0, double High = 0, double Size = 1, double Flat = 1);
    static double Clamp(double u) => Math.Clamp(u, 0, 1);
    bool GoesOver => (Way & 1) == 1;
    double Start => (Halves - (GoesOver ? 0 : 1)) % 2 == 0 == (Result == CoinSide.Crown) ? 0 : Pi;
    double Rolled(double u) => (Halves - .5) * Pi * (1 - Math.Pow(1 - u, Slow));

    /// <summary>`t`: ms since it was tossed.</summary>
    public Pose At(double t) {
        double first = Start;
        if (t < Lands) {
            double u = Clamp((t - Press) / Fly), k = Math.Min(1, u / .35), smooth = k * k * (3 - 2 * k);
            double spin = From + (first + 2 * Pi * Math.Ceiling((From - first) / (2 * Pi)) - From) * smooth;
            return t < Press ? new(spin, Flat: 1 - .14 * Math.Sin(Pi * t / Press)) : new(spin, 2 * Pi * Turns * u, High: 4 * High * u * (1 - u));
        }
        double edge = first + Rolled(1);
        if (t < Hangs) {
            double u = (t - Lands) / Roll, s = t - Lands, w = (s - Hop) / (Hop * .45);
            return new(first + Rolled(u), 0, .09 * Math.Sin(s / 75) * u * (1 - u) * 4, s < Hop ? 42 * (s / Hop) * (1 - s / Hop) : s < Hop * 1.45 ? 8 * w * (1 - w) : 0);
        }
        double way = GoesOver ? 1 : -1, x = Clamp((t - Hangs) / Hang);
        double wrong = (Way & 2) != 0 ? -way * .62 * Math.Pow(Math.Sin(Pi * Math.Min(1, x * 1.15)), 2) : 0, tremble = .05 * Math.Sin((t - Hangs) / 17) * (.4 + x);
        if (t < Hangs + Hang) return new(edge + wrong + tremble + way * .12 * x * x * x, Lean: .045 * Math.Sin((t - Hangs) / 26));
        double v = Clamp((t - Hangs - Hang) / Drop), at = way * .12 + tremble * (1 - v);
        if (v < 1) return new(edge + at + (way * Pi / 2 - at) * v * v);
        double sec = (t - Fallen) / 1000;
        return new(edge + way * (Pi / 2 + .3 * Math.Exp(-7 * sec) * Math.Sin(24 * sec)), Size: 1 + .17 * Math.Exp(-6 * sec));
    }
    /// <summary>Half turns in a second.</summary>
    public double Speed(double t) { var (a, b) = (At(t - 4), At(t + 4)); return Math.Max(Math.Abs(b.Spin - a.Spin), Math.Abs(b.Flip - a.Flip)) / Pi / .008; }
    /// <summary>The side that is up while it hardly turns any more, or null.</summary>
    public CoinSide? Up(double t) => t < Lands ? null : t >= Fallen ? Result : Speed(t) < 3 ? Math.Cos(At(t).Spin) >= 0 ? CoinSide.Crown : CoinSide.Cap : null;
    /// <summary>The moments at which it goes over its edge, for the clicks.</summary>
    public static readonly double[] Clicks = [.. Enumerable.Range(0, Halves - 1).Select(k => Lands + Roll * (1 - Math.Pow(1 - (k + .5) / (Halves - .5), 1 / Slow)))];
}

/// <summary>Paints it: a picture of large pixels, made anew every time.</summary>
public sealed class Coin(Draw d) {
    public const int W = 132, H = 168, Ground = H - 12, Across = 56;
    const double R = 27, Thick = 6, Blur = 3.2;
    /// <summary>The gold of the picture, from dark to light. Another metal (D-200) takes its place, step by step.</summary>
    static readonly Color[] gold = ["#5e3014", "#a3621b", "#dc9b2a", "#f8d050", "#fff2b0"];
    static double[] RimOf(Color[] m) => [.. ((Color[])[m[3], m[2], m[2], m[1], "#1d1622"]).SelectMany(c => (double[])[c.R, c.G, c.B])];
    static double[] Rim = RimOf(gold);
    static string metal = "";
    /// <summary>What the coin is made of; null: gold.</summary>
    public static string? Metal {
        set { metal = value is null ? "" : $"/{value}"; Rim = RimOf(value is null ? gold : Honours.MetalOf(value)); }
    }
    /// <summary>One side in this metal, made when it is first wanted. Both themes have the same coin.</summary>
    public static string Face(CoinSide s, string? of) {
        string plain = s == CoinSide.Crown ? "toss/crown" : "toss/cap";
        if (of is null) return plain;
        var name = $"{plain}/{of}";
        if (!made.Add(name)) return name;
        static int Of(Color c) => 255 << 24 | c.B << 16 | c.G << 8 | c.R;
        var (from, to) = (gold.Select(Of).ToArray(), Honours.MetalOf(of).Select(Of).ToArray());
        var was = Art.Picture(plain);
        Art.Add(name, new(was.W, was.H, [.. was.Px.Select(p => Array.IndexOf(from, p) is >= 0 and var i ? to[i] : p)]));
        return name;
    }
    static readonly HashSet<string> made = [];
    readonly float[] sum = new float[W * H * 4];
    readonly int[] px = new int[W * H];

    /// <summary>The picture of one side, lying there.</summary>
    public static string Face(CoinSide s) => Face(s, metal.Length == 0 ? null : metal[1..]);
    /// <summary>How it waits: it turns slowly and shows both sides.</summary>
    public static double Waited(double t) => t / 1100;
    /// <summary>Its table stands at (cx, y) with its middle; `cell`: how large one of its pixels is.</summary>
    public void Show(float cx, float y, float cell, Fall? fall, double t) {
        d.Put("toss/table", new(cx - 75 * cell, y - 14 * cell, 150 * cell, 34 * cell));
        Array.Clear(sum);
        double speed = fall?.Speed(t) ?? 0;
        // A blur where it is fast, as long as one half turn, so that nothing flickers (D-102).
        double open = fall is not null && t > Fall.Pressed && t < Fall.Fallen ? 1000 / Math.Max(speed, Blur) * Math.Clamp((speed - Blur) / 2.5, 0, 1) : 0;
        int shots = open < 6 ? 1 : 9;
        double high = fall?.At(t).High ?? 0;
        for (int k = 0; k < shots; k++) Add((fall?.At(t + (shots == 1 ? 0 : ((double)k / shots - .5) * open)) ?? new(Waited(t))) with { High = high }, 1f / shots);
        Array.Clear(px);
        double wide = 24 / (1 + high / 60);
        int dark = (int)(255 * .42 / (1 + high / 22)) << 24;
        for (int j = -3; j <= 3; j++) { int half = (int)Math.Round(wide * Math.Sqrt(1 - Math.Pow(j / 3.6, 2))); for (int x = W / 2 - half; x < W / 2 + half; x++) px[(Ground + j + 1) * W + x] = dark; }
        for (int i = 0; i < px.Length; i++) {
            float a = sum[i * 4 + 3];
            if (a <= 0) continue;
            int One(int c) => Math.Min(255, (int)(sum[i * 4 + c] * 255 / a));
            if (a >= 254) px[i] = One(0) | One(1) << 8 | One(2) << 16 | 255 << 24;
            else px[i] = One(0) | One(1) << 8 | One(2) << 16 | (int)Math.Max(a, (uint)px[i] >> 24) << 24;
        }
        if (fall is not null) { Dust(t - Fall.Lands, 14, 34, 58, false); Dust(t - Fall.Fallen, 18, 74, 96, true); Dust(t - Fall.Fallen, 12, 22, 84, false); }
        d.Put(d.Live("toss/coin", W, H, px), new(cx - W / 2 * cell, y - Ground * cell, W * cell, H * cell));
    }

    /// <summary>Dust from the table, or sparks: the same specks every time.</summary>
    void Dust(double t, int n, double up, double far, bool gold) {
        if (t < 0) return;
        int[] colours = gold ? [0xb0f2ff, 0x50d0f8, 0x2a9bdc] : [0x77808b, 0x9bbbc8, 0x4e4a5b];
        for (int i = 0; i < n; i++) {
            double Rnd(double k) => Math.Abs(Math.Sin((i + 1) * 12.9898 * k) * 43758.5453 % 1);
            double side = i % 2 == 1 ? 1 : -1, life = 340 + 300 * Rnd(4), k = t / life, s = t / 1000;
            if (k >= 1) continue;
            int x = (int)Math.Round(W / 2 + side * (3 + 5 * Rnd(1)) + side * far * (.35 + .65 * Rnd(2)) * s * (1 - .4 * k)), y = (int)Math.Round(Math.Min(Ground + 2, Ground - up * (.3 + .7 * Rnd(3)) * s + 150 * s * s)), size = 1 + (int)(3 * Rnd(5));
            for (int b = y; b < y + size; b++) for (int a = x; a < x + size; a++) if (a is >= 0 and < W && b is >= 0 and < H) px[b * W + a] = colours[i % 3] | (int)(255 * (1 - k)) << 24;
        }
    }

    /// <summary>Adds the coin as it stands in this pose; its lowest point is on the ground.</summary>
    void Add(Fall.Pose q, float part) {
        double cf = Math.Cos(q.Flip), sf = Math.Sin(q.Flip), cl = Math.Cos(q.Lean), sl = Math.Sin(q.Lean), ct = Math.Cos(q.Spin), st = Math.Sin(q.Spin);
        if (Math.Abs(ct * cf) < .04) { if (Math.Abs(ct) < .05) ct = ct < 0 ? -.05 : .05; st = (st < 0 ? -1 : 1) * Math.Sqrt(1 - ct * ct); }
        double c2 = Math.Abs(cf) < .05 ? cf < 0 ? -.05 : .05 : cf; // never quite as thin as a line
        // Its own axes on the screen: across (u), down (v), and out of the crown (n).
        double u0 = ct * cl, u1 = ct * sl, v0 = sf * st * cl - c2 * sl, v1 = sf * st * sl + c2 * cl, n0 = c2 * st * cl + sf * sl, n1 = c2 * st * sl - sf * cl, n2 = c2 * ct;
        double det = u0 * v1 - v0 * u1, lit, ca = (n0 * v1 - n1 * v0) / det, cb = (u0 * n1 - u1 * n0) / det, cc = ca * ca + cb * cb, half = Thick / 2, r2 = (R + .5) * (R + .5);
        int front = det >= 0 ? 1 : -1;
        lit = .74 + .4 * front * (n0 * -.45 + n1 * -.6 + n2 * .66);
        var face = Art.Picture(Face(front > 0 ? CoinSide.Crown : CoinSide.Cap)).Px;
        double cx = W / 2, cy = Ground - (R + .5) * q.Size * q.Flat - q.High, reach = Math.Ceiling((R + half) * q.Size) + 1, gleam = 46 * st * front;
        for (int y = Math.Max(0, (int)Math.Floor(cy - reach)); y < Math.Min(H, cy + reach); y++) for (int x = Math.Max(0, (int)Math.Floor(cx - reach)); x < Math.Min(W, cx + reach); x++) {
            double px = (x + .5 - cx) / q.Size, py = (y + .5 - cy) / q.Size / q.Flat, a = (px * v1 - py * v0) / det, b = (u0 * py - u1 * px) / det;
            double fa = a - front * half * ca, fb = b - front * half * cb, red = 0, green = 0, blue = 0, light = 0;
            if (fa * fa + fb * fb <= r2) {
                int tx = Math.Clamp((int)Math.Floor(front * fa + Across / 2), 0, Across - 1), ty = Math.Clamp((int)Math.Floor(fb + Across / 2), 0, Across - 1), c = face[ty * Across + tx];
                if ((uint)c >> 24 != 0) (red, green, blue, light) = (c & 255, c >> 8 & 255, c >> 16 & 255, lit + (Math.Abs((px - py) * .707 - gleam) < 3.2 ? .22 : 0));
            }
            if (light == 0) {
                // Beside the face: where the milled edge begins there, seen from the front.
                double ac = a * ca + b * cb, root = cc < 1e-9 ? -1 : ac * ac - cc * (a * a + b * b - r2); // (exactly from the front there is no edge to be seen)
                if (root < 0) continue;
                double k = (ac + front * Math.Sqrt(root)) / cc;
                if (Math.Abs(k) > half) continue;
                int tone = (half - Math.Abs(k) < .45 ? 4 : ((int)Math.Floor((Math.Atan2(b - k * cb, a - k * ca) / Math.PI + 1) * 22) & 1) + (py > R * .45 ? 2 : 0)) * 3;
                (red, green, blue, light) = (Rim[tone], Rim[tone + 1], Rim[tone + 2], .95);
            }
            int i = (y * W + x) * 4;
            sum[i] += (float)Math.Min(255, red * light) * part;
            sum[i + 1] += (float)Math.Min(255, green * light) * part;
            sum[i + 2] += (float)Math.Min(255, blue * light) * part;
            sum[i + 3] += 255 * part;
        }
    }
}
