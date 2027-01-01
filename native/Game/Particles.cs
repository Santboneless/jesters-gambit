// The particles (fx/cardfx.ts): fire, smoke, flying stones, light. Everything is painted on one coarse grid as large as the
// window, whose pixels are as big as the characters', so it looks drawn by the same hand: puffs share one ink outline and
// burn through a row of colours. There are two such grids, one behind the character that is out of its card and one before it.
// Only the part of a grid that changed is painted and sent to the graphics card.
namespace JestersGambit.Desktop;
using Engine;
using static Sdl;

/// <summary>What a particle is; painted in this order.</summary>
public enum Bit { Glow, Crack, Ring, Puff, Beam, Slash, Bolt, Spark, Sprite, Text }

/// <summary>One of them. Places and speeds in pixels of the grid, times in seconds; a negative `Life`: it is still to come.</summary>
public sealed class Particle {
    public Bit Is;
    public float X, Y, Vx, Vy, G, Drag, Life, Max = .6f, R0 = 2, R1 = 2, W = 2, A0, A1, Tx, Ty, Flat = 1, Rot, Vr, Size = 1, Wob;
    public Color[] Ramp = [Draw.White];
    public bool Outline = true, Back;
    public Pixels? Im;
    public string Text = "";
}

public sealed unsafe class Particles(Draw d) {
    const float Tau = MathF.Tau;
    const int Most = 1200;
    readonly Random dice = new();
    List<Particle> live = [], next = [];
    /// <summary>Units to a pixel of the grid.</summary>
    public float Cell { get; private set; } = 2;
    /// <summary>A character is out of its card until then: what is thrown comes from behind it.</summary>
    public double Out;
    double now, last;
    public bool Any => live.Count > 0;

    public float Rnd(float a, float b) => a + dice.NextSingle() * (b - a);
    /// <summary>The grid gets pixels of this size, unless something still flies about on it.</summary>
    public void Stage(float cell) { if (live.Count == 0) Cell = Math.Max(1.25f, cell); }
    public void Add(Particle p) {
        if (d.Calm || live.Count >= Most || d.Flying == 0) return;
        // Fewer (Settings): of what comes in heaps a part, of the rest, a ring or a blade, everything.
        if (d.Flying < 1 && p.Is is Bit.Puff or Bit.Spark or Bit.Sprite && dice.NextSingle() > d.Flying) return;
        live.Add(p);
    }
    public void Clear() { live.Clear(); slow.Clear(); Out = 0; }
    /// <summary>Between these two moments everything in the air moves this fast: a blow stops the world for a moment (D-209).</summary>
    readonly List<(double From, double To, float Rate)> slow = [];

    public void Update(double time) {
        slow.RemoveAll(x => x.To <= time);
        float dt = (float)Math.Clamp((time - last) / 1000, 0, .05) * (slow.Find(x => x.From <= time) is { Rate: > 0 } still ? still.Rate : 1);
        (now, last) = (time, time);
        next.Clear();
        foreach (var p in live) {
            if ((p.Life += dt) >= p.Max) continue;
            next.Add(p);
            if (p.Life < 0) continue;
            float k = MathF.Exp(-p.Drag * dt);
            p.Vx *= k;
            p.Vy = p.Vy * k + p.G * dt;
            p.X += p.Vx * dt;
            p.Y += p.Vy * dt;
            p.Rot += p.Vr * dt;
        }
        (live, next) = (next, live);
    }

    // ---- the two grids --------------------------------------------------------------------------------
    sealed class Grid {
        public int[] Px = [];
        public int W, H;
        public nint Tex; public int TexW, TexH;
        public int X0 = int.MaxValue, Y0 = int.MaxValue, X1, Y1; // what has been painted on
    }
    readonly Grid behind = new(), before = new();
    Grid on = null!;
    int ink;

    /// <summary>The window's textures are gone (another graphics card, a new renderer).</summary>
    public void Forget() { behind.Tex = before.Tex = 0; behind.TexW = before.TexW = 0; }

    /// <summary>What lies behind the character, or what is in front of it.</summary>
    public void Show(bool back) {
        var g = on = back ? behind : before;
        int w = (int)MathF.Ceiling(d.W / Cell), h = (int)MathF.Ceiling(d.H / Cell);
        // What was painted last time goes; a grid of another size uses the same memory.
        for (int y = g.Y0; y < g.Y1; y++) Array.Clear(g.Px, y * g.W + g.X0, g.X1 - g.X0);
        (g.X0, g.Y0, g.X1, g.Y1, g.W, g.H) = (int.MaxValue, int.MaxValue, 0, 0, w, h);
        if (live.Count == 0) return;
        if (g.Px.Length < w * h) g.Px = new int[w * h];
        ink = Int(Draw.Ink);
        now_.Clear();
        foreach (var p in live) if (p.Life >= 0 && (p.Back || (p.Is == Bit.Sprite && now < Out && p.Life < .3f)) == back) now_.Add(p);
        foreach (var p in now_) if (p.Is == Bit.Glow) Glow(p);
        for (var bit = Bit.Crack; bit < Bit.Text; bit++) {
            if (bit == Bit.Puff) { Puffs(); continue; }
            foreach (var p in now_) if (p.Is == bit) Paint(p, p.Life / p.Max);
        }
        // Only this part goes to the graphics card, and only this part is drawn: whatever else is on the texture doesn't matter.
        if (g.X1 > g.X0) {
            if (g.TexW < w || g.TexH < h) {
                if (g.Tex != 0) SDL_DestroyTexture(g.Tex);
                (g.TexW, g.TexH) = (Math.Max(w, g.TexW), Math.Max(h, g.TexH));
                g.Tex = SDL_CreateTexture(d.R, Rgba, 1, g.TexW, g.TexH);
                SDL_SetTextureBlendMode(g.Tex, 1);
                SDL_SetTextureScaleMode(g.Tex, 0);
            }
            var part = new Rect(g.X0, g.Y0, g.X1 - g.X0, g.Y1 - g.Y0);
            fixed (int* px = g.Px) SDL_UpdateTexture(g.Tex, &part, px + g.Y0 * w + g.X0, w * 4);
            d.Part(g.Tex, part, new(part.X * Cell, part.Y * Cell, part.W * Cell, part.H * Cell));
        }
        foreach (var p in now_) if (p.Is == Bit.Text) Shout(p, p.Life / p.Max);
    }
    readonly List<Particle> now_ = [], puffs = [];

    static int Int(Color c) => c.R | c.G << 8 | c.B << 16 | c.A << 24;
    static int R(float v) => (int)MathF.Floor(v + .5f);
    static Color At(Particle p, float k) => p.Ramp[Math.Min(p.Ramp.Length - 1, (int)(k * p.Ramp.Length))];

    void Fill(int x, int y, int w, int h, int c) {
        var g = on;
        int x1 = Math.Min(g.W, x + w), y1 = Math.Min(g.H, y + h);
        x = Math.Max(0, x);
        y = Math.Max(0, y);
        if (x >= x1 || y >= y1) return;
        Touch(x, y, x1, y1);
        for (int j = y; j < y1; j++) Array.Fill(g.Px, c, j * g.W + x, x1 - x);
    }
    void Touch(int x0, int y0, int x1, int y1) {
        var g = on;
        if (x0 < g.X0) g.X0 = x0;
        if (y0 < g.Y0) g.Y0 = y0;
        if (x1 > g.X1) g.X1 = x1;
        if (y1 > g.Y1) g.Y1 = y1;
    }
    /// <summary>A filled circle of whole pixels, squashed by `flat`.</summary>
    void Disc(float x, float y, float r, int c, float flat = 1) {
        float h = Math.Max(.5f, r * flat);
        for (int j = (int)MathF.Ceiling(y - h); j <= y + h; j++) {
            float q = (j - y) / h, w = r * MathF.Sqrt(Math.Max(0, 1 - q * q));
            int l = R(x - w);
            Fill(l, j, Math.Max(1, R(x + w) - l), 1, c);
        }
    }
    /// <summary>A thick line of whole pixels, as wide as w at its beginning and w1 at its end.</summary>
    void Line(float x0, float y0, float x1, float y1, float w, float w1, int c) {
        int n = Math.Clamp((int)MathF.Ceiling(Math.Max(Math.Abs(x1 - x0), Math.Abs(y1 - y0))), 1, 4000);
        for (int i = 0; i <= n; i++) {
            float q = i / (float)n;
            int s = Math.Max(1, R(w + (w1 - w) * q));
            Fill(R(x0 + (x1 - x0) * q - s / 2f), R(y0 + (y1 - y0) * q - s / 2f), s, s, c);
        }
    }

    // ---- one after the other --------------------------------------------------------------------------
    void Glow(Particle p) {
        float k = p.Life / p.Max, r = (p.R0 + (p.R1 - p.R0) * k) * Cell, a = p.W * (1 - k) * (k < .12f ? k / .12f : 1);
        d.Glow(p.X * Cell, p.Y * Cell, r, r, p.Ramp[0].At(a));
    }
    /// <summary>Puffs swell quickly, then shrink away to nothing.</summary>
    static float Swell(Particle p, float k) => (p.R0 + (p.R1 - p.R0) * Math.Min(1, k * 2.2f)) * (k < .45f ? 1 : MathF.Sqrt(Math.Max(0, 1 - (k - .45f) / .55f)));
    void Puffs() {
        puffs.Clear();
        foreach (var p in now_) if (p.Is == Bit.Puff) puffs.Add(p);
        foreach (var p in puffs) if (p.Outline) Disc(p.X, p.Y, Swell(p, p.Life / p.Max) + 1, ink, p.Flat);
        // Old, dark puffs lie behind young, bright ones.
        puffs.Sort((a, b) => (b.Life / b.Max).CompareTo(a.Life / a.Max));
        foreach (var p in puffs) {
            float k = p.Life / p.Max, r = Swell(p, k);
            if (r < .5f) continue;
            Disc(p.X, p.Y, r, Int(At(p, Math.Min(.999f, k + .16f))), p.Flat);
            if (r > 1.6f) Disc(p.X - r * .22f, p.Y - r * .26f, r * .62f, Int(At(p, k)), p.Flat);
        }
    }
    void Paint(Particle p, float k) {
        int c = Int(At(p, k));
        switch (p.Is) {
            case Bit.Crack: {
                const int N = 7;
                float x = p.X, y = p.Y;
                for (int i = 0; i < N * Math.Min(1, k * 7); i++) {
                    float a = p.Rot + MathF.Sin(p.X * 3 + i * 2.4f + p.Rot * 5) * .75f, nx = x + MathF.Cos(a) * p.Size, ny = y + MathF.Sin(a) * p.Size * p.Flat, w = (1 - i / (float)N) * p.W * (k > .6f ? (1 - k) / .4f : 1);
                    Line(x, y, nx, ny, w + 2, w + 2, ink);
                    if (w > .6f) Line(x, y, nx, ny, w, w, c);
                    (x, y) = (nx, ny);
                }
                break;
            }
            case Bit.Ring: {
                float r = p.R0 + (p.R1 - p.R0) * (1 - MathF.Pow(1 - k, 2.6f)), w = Math.Max(1, p.W * MathF.Pow(1 - k, .8f)), low = Math.Max(.5f, p.Flat);
                int steps = (int)MathF.Ceiling(r * 7);
                for (int pass = p.Outline ? 0 : 1; pass < 2; pass++) {
                    int s = Math.Max(1, R(w + (pass == 0 ? 2 : 0)));
                    for (int i = 0; i < steps; i++) {
                        float q = i / (float)steps, a = p.A1 != 0 ? p.A0 + (p.A1 - p.A0) * q : q * Tau;
                        Fill(R(p.X + MathF.Cos(a) * r - s / 2f), R(p.Y + MathF.Sin(a) * r * p.Flat - s * low / 2), s, Math.Max(1, R(s * low)), pass == 0 ? ink : c);
                    }
                }
                break;
            }
            case Bit.Beam: {
                float grow = Math.Min(1, k * 7), w = p.W * (k < .15f ? .6f + k * 2.6f : MathF.Pow(1 - k, .6f)), x1 = p.X + (p.Tx - p.X) * grow, y1 = p.Y + (p.Ty - p.Y) * grow;
                int n = Math.Min(3, p.Ramp.Length);
                for (int i = 0; i < n; i++) {
                    float q = (n - i) / (float)n * w;
                    Line(p.X, p.Y, x1, y1, Math.Max(1, q * .55f * Rnd(.85f, 1.15f)), Math.Max(1, q), Int(i == 0 ? p.Ramp[n - 1].At(.55) : p.Ramp[n - 1 - i]));
                }
                break;
            }
            case Bit.Slash: {
                // A crescent that races along its arc and thins out behind.
                float head = Math.Min(1, k * 3.2f), tail = Math.Max(0, (k - .25f) / .75f);
                int n = (int)MathF.Ceiling(p.R0 * Math.Abs(p.A1 - p.A0) * 1.4f);
                foreach (var (grow, col) in ((float, int)[])[(3, ink), (1, Int(p.Ramp[Math.Min(1, p.Ramp.Length - 1)])), (-1.6f, Int(p.Ramp[0]))])
                    for (int i = (int)(n * tail); i < n * head; i++) {
                        float q = i / (float)n, a = p.A0 + (p.A1 - p.A0) * q, w = p.W * MathF.Pow(Math.Max(0, MathF.Sin(Math.Min(1, q * 1.15f) * MathF.PI)), .8f) * (1 - tail * .7f) + grow;
                        if (w >= 1) Disc(p.X + MathF.Cos(a) * p.R0, p.Y + MathF.Sin(a) * p.R0 * p.Flat, w / 2, col);
                    }
                break;
            }
            case Bit.Bolt: {
                if (k > .55f && dice.NextSingle() < .4f) break;
                float dx = p.Tx - p.X, dy = p.Ty - p.Y, len = Math.Max(1, MathF.Sqrt(dx * dx + dy * dy)), seed = MathF.Floor(p.Life / .05f) + p.Rot;
                int n = Math.Max(4, R(len / 9));
                float Off(int i) => (float)(Math.Sin(seed * 12.9 + i * 78.2) * 43758.5 % 1);
                (float X, float Y) Point(int i) => i == 0 ? (p.X, p.Y) : i == n ? (p.Tx, p.Ty) : (p.X + dx * i / n - dy / len * Off(i) * p.Size, p.Y + dy * i / n + dx / len * Off(i) * p.Size);
                foreach (var (w, col) in ((float, int)[])[(p.W + 3, ink), (p.W + 1, Int(p.Ramp[^1])), (p.W - 1, Int(p.Ramp[0]))])
                    for (int i = 1; i <= n; i++) {
                        var (a, b) = (Point(i - 1), Point(i));
                        Line(a.X, a.Y, b.X, b.Y, w, w, col);
                        if (i % 3 == 1 && i < n) Line(b.X, b.Y, b.X + Off(i + 40) * p.Size * 1.7f, b.Y + dy / n * 1.3f, Math.Max(1, w * .55f), 1, col);
                    }
                break;
            }
            case Bit.Spark: {
                float v = MathF.Sqrt(p.Vx * p.Vx + p.Vy * p.Vy), len = Math.Max(1, p.Size * (1 - k));
                if (v == 0) v = 1;
                float x1 = p.X - p.Vx / v * len, y1 = p.Y - p.Vy / v * len;
                if (p.Outline) Line(p.X, p.Y, x1, y1, p.W + 2, 2, ink);
                Line(p.X, p.Y, x1, y1, p.W, 1, c);
                break;
            }
            case Bit.Sprite: Sprite(p, k); break;
        }
    }
    void Sprite(Particle p, float k) {
        if (k > .8f && (int)(p.Life * 30) % 2 == 1) return;
        var im = p.Im!;
        float s = p.Size * Math.Min(1, k * 9 + .3f) * (k > .8f ? 1 - (k - .8f) * 2 : 1), turn = p.Vr != 0 ? MathF.Round(p.Rot / (MathF.PI / 8)) * (MathF.PI / 8) : p.Rot;
        if (s <= 0) return;
        float cx = R(p.X + (p.Wob != 0 ? MathF.Sin(p.Life * 5 + p.A0) * p.Wob : 0)), cy = R(p.Y), far = MathF.Sqrt(im.W * im.W + im.H * im.H) / 2 * s;
        var (sin, cos) = MathF.SinCos(-turn);
        var g = on;
        int x0 = Math.Max(0, (int)(cx - far)), x1 = Math.Min(g.W, (int)(cx + far) + 2), y0 = Math.Max(0, (int)(cy - far)), y1 = Math.Min(g.H, (int)(cy + far) + 2);
        if (x0 >= x1 || y0 >= y1) return;
        Touch(x0, y0, x1, y1);
        for (int y = y0; y < y1; y++) for (int x = x0; x < x1; x++) {
            float dx = (x + .5f - cx) / s, dy = (y + .5f - cy) / s;
            int sx = (int)MathF.Floor(dx * cos - dy * sin + im.W / 2f), sy = (int)MathF.Floor(dx * sin + dy * cos + im.H / 2f);
            if (sx < 0 || sy < 0 || sx >= im.W || sy >= im.H) continue;
            int c = im.Px[sy * im.W + sx];
            if (c != 0) g.Px[y * g.W + x] = c;
        }
    }
    /// <summary>Pops in too large, settles, floats a little.</summary>
    void Shout(Particle p, float k) {
        if (k > .85f && (int)(p.Life * 30) % 2 == 1) return;
        float s = p.Size * (k < .1f ? .4f + k * 11 : k < .2f ? 1.5f - (k - .1f) * 5 : 1), x = p.X * Cell, y = p.Y * Cell + (p.Wob != 0 ? MathF.Sin(p.Life * 16) * p.Wob * 40 : 0), size = 16 * p.Size * Cell;
        using var _ = d.With(1, s / p.Size, x, y);
        d.Outlined(p.Text, x, y + Cell, size, p.Ramp[1], Draw.Ink, 2 * Cell);
        d.Text(p.Text, x, y, size, p.Ramp[0], .5f);
    }

    // ---- little drawings that fly about ---------------------------------------------------------------
    readonly Dictionary<(string, Color, Color), Pixels> sprites = [];
    /// <summary>A sprite in these colours (main, light, pale), where it has parts of its own colour.</summary>
    public Pixels Sprite(string name, Color main, Color light, Color pale) {
        if (sprites.TryGetValue((name, main, light), out var known)) return known;
        var p = Art.Picture($"fx/{name}");
        int Of(int c) => c == Marks[0] ? Int(main) : c == Marks[1] ? Int(light) : c == Marks[2] ? Int(pale) : c;
        return sprites[(name, main, light)] = p with { Px = [.. p.Px.Select(Of)] };
    }
    /// <summary>Another theme throws other things.</summary>
    public void Dress() => sprites.Clear();
    /// <summary>In the pictures of the sprites these three stand for the colours of a suit (bake.mjs).</summary>
    static readonly int[] Marks = [Int("#010203"), Int("#010204"), Int("#010205")];

    // ---- points ---------------------------------------------------------------------------------------
    static readonly Color[] smoke = ["#c9c3cc", "#9c95a6", "#6f6880", "#4b4560"];
    /// <summary>Coins jump out of a shield, or a little cloud of grey smoke.</summary>
    public void Score(float x, float y, bool gain) {
        Stage(2);
        var coin = Sprite("coin", Draw.Gold, Draw.Gold, Draw.Gold);
        for (int i = 0; i < 12; i++) {
            if (gain) Add(new() { Is = Bit.Sprite, Im = coin, X = x / Cell, Y = y / Cell, Vx = Rnd(-100, 100) / Cell, Vy = Rnd(-300, -150) / Cell, G = 640 / Cell, Max = Rnd(.65f, .95f), Rot = Rnd(0, Tau), Vr = Rnd(-8, 8), Size = 2.4f / Cell });
            else Add(new() { Is = Bit.Puff, X = (x + Rnd(-14, 14)) / Cell, Y = (y + Rnd(-6, 6)) / Cell, Vx = Rnd(-40, 40) / Cell, Vy = Rnd(-70, -20) / Cell, R0 = 4 / Cell, R1 = Rnd(7, 13) / Cell, Ramp = smoke, Max = Rnd(.5f, .9f) });
        }
    }

    // ---- bids (bidEffect) -----------------------------------------------------------------------------
    static readonly Color[] kept = ["#fffbe0", "#d6f29a", "#8fd05a", "#4c9a3f"], dust = ["#fff1d0", "#e6cfa2", "#c2a479", "#94795a"], party = ["#ff4f6d", "#ffd23f", "#4fd1ff", "#7bd34a", "#c77dff", "#ff8a1f"];
    /// <summary>A bid is exactly reached: sparks fly off the sides of the plate.</summary>
    public void Kept(Box b) {
        Stage(2);
        for (int i = 0; i < 24; i++) {
            bool side = i % 3 != 0, left = i % 2 == 1;
            Add(new() { Is = Bit.Spark, X = (side ? (left ? b.X : b.R) + Rnd(-3, 3) : Rnd(b.X, b.R)) / Cell, Y = (side ? Rnd(b.Y, b.B) : b.B) / Cell, Vx = (side ? left ? -1 : 1 : 0) * Rnd(20, 120) / Cell, Vy = Rnd(-130, -40) / Cell, Life = -Rnd(0, .2f), Max = Rnd(.4f, .8f), Size = 10 / Cell, Ramp = kept, Outline = false });
        }
    }
    /// <summary>A bid is broken: bits of the plate fall.</summary>
    public void Broken(Box b) {
        Stage(2);
        float x = b.X + b.W * .55f, y = b.Y + b.H * .7f;
        for (int i = 0; i < 20; i++) Add(new() { Is = Bit.Sprite, Im = Sprite(i % 3 != 0 ? "scrap" : "chip", "#ecdcb3", "#c9a96e", "#fffdf2"), X = (x + Rnd(-24, 60)) / Cell, Y = (y + Rnd(-14, 14)) / Cell, Vx = Rnd(-130, 150) / Cell, Vy = Rnd(-210, -40) / Cell, G = 640 / Cell, Max = Rnd(.6f, 1.1f), Rot = Rnd(0, Tau), Vr = Rnd(-10, 10), Size = Rnd(1.4f, 2.8f) / Cell });
        for (int i = 0; i < 7; i++) Add(new() { Is = Bit.Puff, X = (x + Rnd(-20, 40)) / Cell, Y = (y + Rnd(-8, 8)) / Cell, Vx = Rnd(-40, 40) / Cell, Vy = Rnd(-40, -5) / Cell, R0 = 3 / Cell, R1 = Rnd(6, 11) / Cell, Ramp = dust, Max = Rnd(.4f, .7f) });
    }
    /// <summary>A bid has come true: paper and stars fly up from both sides of the sign.</summary>
    public void Party(Box b) {
        Stage(2);
        for (int i = 0; i < 52; i++) {
            int side = i % 2 == 0 ? -1 : 1, k = i / 2;
            bool star = k % 6 == 0;
            Add(new() { Is = Bit.Sprite, Im = Sprite(star ? "star" : "scrap", party[k % 6], party[(k + 2) % 6], "#fffdf2"), X = (b.Cx + side * b.W * .46f) / Cell, Y = (b.Y + b.H * Rnd(.3f, .8f)) / Cell, Vx = side * Rnd(20, 260) / Cell, Vy = Rnd(-430, -140) / Cell, G = 520 / Cell, Drag = .8f, Life = -Rnd(0, .18f), Max = Rnd(.9f, 1.7f), Rot = Rnd(0, Tau), Vr = Rnd(-10, 10), Size = (star ? Rnd(1.6f, 2.4f) : Rnd(1.8f, 3)) / Cell });
        }
    }

    // ---- a blow (D-181) -------------------------------------------------------------------------------
    static readonly Color[] hot = ["#fffbe0", "#ffd95e", "#f08a24", "#b3281c"];
    /// <summary>From a million on it is hotter than fire, from a billion on it comes from the stars.</summary>
    static readonly Color[] molten = ["#ffffff", "#fff0a0", "#ff9a2e", "#d2301c"], night = ["#ffffff", "#bfe4ff", "#7f9dff", "#5b3fd0"], dawn = ["#ffffff", "#ffe9b0", "#ff9fc0", "#9a7bff"];
    static Color[] Heat(double n) => Force.Heat(n) switch { 7 => dawn, 6 => night, 5 => molten, _ => hot };
    /// <summary>Sparks from the number of a blow that has just been multiplied; `n`: what it stands at now.</summary>
    public void Embers(Box b, double n, double force) {
        Stage(2);
        var ramp = Heat(n);
        float wild = 60 + 240 * (float)Force.Towards(force, 5);
        for (int i = 0, many = Force.Embers(force); i < many; i++) {
            int side = i % 2 == 0 ? -1 : 1;
            Add(new() { Is = Bit.Spark, X = (b.Cx + side * Rnd(.1f, .55f) * b.W) / Cell, Y = Rnd(b.Y + b.H * .2f, b.B) / Cell, Vx = side * Rnd(20, 40 + wild) / Cell, Vy = Rnd(-150 - wild, -40) / Cell, G = 520 / Cell, Max = Rnd(.3f, .6f), Size = Rnd(6, 11) / Cell, Ramp = ramp, Outline = false });
        }
    }
    /// <summary>Before a huge one: light runs into the number from all around, for `ms`.</summary>
    public void Gather(Box b, double n, double force, double ms) {
        Stage(2);
        Color[] ramp = [.. Heat(n).Reverse()];
        for (int i = 0; i < 12 * force; i++) {
            float a = Rnd(0, Tau), far = Rnd(150, 200 + 26 * (float)force) / Cell, late = Rnd(0, .45f) * (float)ms / 1000, max = (float)ms / 1000 - late, c = MathF.Cos(a) * far, s = MathF.Sin(a) * far * .7f;
            Add(new() { Is = Bit.Spark, X = b.Cx / Cell + c, Y = b.Cy / Cell + s, Vx = -c / max, Vy = -s / max, Life = -late, Max = max, Size = Rnd(16, 34) / Cell, Ramp = ramp, Outline = false });
        }
    }
    /// <summary>
    /// It lands on the boss (D-209): rings, cracks, splinters, coins, and stars from a million on, more and further the harder it is
    /// (Force.Bursts). For `stop` ms they hang in the air just where they have burst out. `end`: it was the last of his life.
    /// </summary>
    public void Hit(Box b, double n, double force, double stop, bool end) {
        Stage(2);
        float x = b.Cx / Cell, y = (b.Y + b.H * .6f) / Cell, z = b.W / Cell, late6 = (float)Force.Towards(force, 6), strong = (float)force;
        var (ring, width, rings, sparks, fast, chips, cracks, coins, stars) = Force.Bursts(force);
        var ramp = Heat(n);
        float speed = (float)fast;
        double t = now;
        if (stop > 20) slow.Add((t + 34, t + 34 + stop, .04f));
        if (end && force > 2) slow.Add((t + 34 + stop, t + 34 + stop + 420, .5f));
        // (The rings are never white: something so large and so bright would flash, D-102.)
        Burst(0, 1);
        if (end) Burst(.42f, .7f); // he breaks once more when he falls
        void Burst(float late, float k) {
            if (force > 2.5) Add(new() { Is = Bit.Glow, Back = true, X = x, Y = y, R0 = z, R1 = (float)ring * .9f * k / Cell, W = .2f + .14f * late6, Ramp = [ramp[2]], Life = -late, Max = 1.1f });
            for (int i = 0; i < cracks * k; i++) Add(new() { Is = Bit.Crack, X = x + Rnd(-2, 2), Y = y + z * .2f, Rot = i / (cracks * k) * Tau + Rnd(-.2f, .2f), Size = Rnd(.7f, 1.2f) * (9 + 34 * late6) / Cell, W = 1.6f + 2.6f * late6, Flat = .75f, Ramp = ramp, Life = -late, Max = Rnd(.5f, .8f) + .05f * strong });
            for (int i = 0; i < rings; i++) Add(new() { Is = Bit.Ring, X = x, Y = y, R0 = z * .3f, R1 = (float)ring * k * (1 - .3f * i) / Cell, W = (float)width * (1 - .25f * i) / Cell, Ramp = ramp[1..], Life = -late - .09f * i, Max = .34f + .5f * late6, Flat = .85f });
            for (int i = 0; i < sparks * k; i++) { float a = Rnd(0, Tau), v = Rnd(.3f, 1) * speed * 1.4f / Cell; Add(new() { Is = Bit.Spark, X = x, Y = y, Vx = MathF.Cos(a) * v, Vy = MathF.Sin(a) * v * .8f - 40 / Cell, G = 300 / Cell, Drag = 2.4f, Life = -late, Max = Rnd(.25f, .5f) + .04f * strong, Size = Rnd(9, 16 + 2 * strong) / Cell, Ramp = ramp, Outline = false }); }
            Thrown("chip", chips * k, 2.3f, 120);
            Thrown("coin", coins * (late > 0 ? 1.5f : 1) * k, 2.2f, 200, 1.4f);
            Thrown("star", stars * k, 2.1f, 160, 1.2f);
            void Thrown(string name, float many, float size, float up, float far = 1) {
                var im = Sprite(name, lives[1].Main, lives[1].Light, lives[1].Pale);
                for (int i = 0; i < MathF.Round(many); i++) { float a = Rnd(0, Tau), v = Rnd(.35f, 1) * speed * far / Cell; Add(new() { Is = Bit.Sprite, Im = im, X = x, Y = y, Vx = MathF.Cos(a) * v, Vy = MathF.Sin(a) * v * .7f - up / Cell, G = 640 / Cell, Drag = .5f, Life = -late, Max = Rnd(.55f, 1) + .05f * strong, Rot = Rnd(0, Tau), Vr = Rnd(-11, 11), Size = Rnd(.8f, 1.4f) * size / Cell }); }
            }
        }
    }

    // ---- the life bar ---------------------------------------------------------------------------------
    static readonly (Color Main, Color Light, Color Pale)[] lives = [("#2f8f45", "#8be09a", "#d8f5dc"), ("#c9402f", "#ff9a80", "#ffe0d6")];
    /// <summary>
    /// Life that is lost doesn't just disappear (D-102): the end of the bar breaks into crumbs where it is just now, on its way
    /// from one share of the bar to the other. Life that comes back rises into the bar as light. Yours begins on the left, the boss's on the right.
    /// </summary>
    public void Life(Box bar, float from, float to, bool boss, double ms) {
        Stage(2);
        var c = lives[boss ? 1 : 0];
        var im = Sprite("scrap", c.Main, c.Light, c.Pale);
        int n = (int)Math.Round(Math.Clamp(Math.Abs(from - to) * bar.W / 4, 14, 90)), away = boss ? -1 : 1;
        Color[] hot = ["#fffbe0", "#ffe65a", c.Light, c.Main], soft = [c.Pale, c.Light, c.Main];
        for (int i = 0; i < n; i++) {
            float q = (i + Rnd(0, 1)) / n, at = from + (to - from) * q, x = (boss ? bar.R - at * bar.W : bar.X + at * bar.W) / Cell, y = Rnd(bar.Y + 3, bar.B - 3) / Cell, wait = -q * (float)ms / 1000;
            if (to > from) Add(new() { Is = Bit.Spark, X = x, Y = y + 20 / Cell, Vy = Rnd(-90, -40) / Cell, Life = wait, Max = Rnd(.3f, .6f), Size = 7 / Cell, Ramp = soft, Outline = false });
            else if (i % 4 == 3) Add(new() { Is = Bit.Spark, X = x, Y = y, Vx = away * Rnd(60, 260) / Cell, Vy = Rnd(-230, -60) / Cell, G = 420 / Cell, Life = wait, Max = Rnd(.35f, .7f), Size = 9 / Cell, Ramp = hot, Outline = false });
            else Add(new() { Is = Bit.Sprite, Im = im, X = x, Y = y, Vx = away * Rnd(-30, 130) / Cell, Vy = Rnd(-190, -30) / Cell, G = 640 / Cell, Life = wait, Max = Rnd(.6f, 1.1f), Rot = Rnd(0, Tau), Vr = Rnd(-9, 9), Size = Rnd(1.4f, 2.6f) / Cell });
        }
    }
}
