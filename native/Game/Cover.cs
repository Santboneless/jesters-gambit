// What lies over a page for a while and tells something: a boss's entrance and you against it (Entrance.cs), the Sorcerer
// (Summon.cs), the story book and its shelf (Book.cs). The page below changes while it is covered, so nothing jumps when it comes to light again. Any key or click
// goes on. Everything but the cards and the words is painted on one coarse grid (Board), whole pixels as on the cards.
namespace JestersGambit.Desktop;
using static Sdl;

public abstract class Cover(App app) {
    protected readonly App App = app;
    protected readonly Draw D = app.Draw;
    protected readonly Ui Ui = app.Ui;
    /// <summary>The music while it lies there; null: that of the page below.</summary>
    public virtual string? Mood => null;
    readonly double start = app.Ui.Now;
    double jumped, beats;
    /// <summary>Milliseconds since it began, and since the last picture.</summary>
    protected double T, Past;
    /// <summary>What it is painted on; the second one lies before the cards.</summary>
    protected readonly Board Back = new(app.Draw), Front = new(app.Draw);

    /// <summary>
    /// The one place that decides whether entrances are played: of the bosses, of the Sorcerer, and the versus screen.
    /// Without them, as with less motion (D-111), you go straight on to the page or the table behind them.
    /// </summary>
    public static bool Wanted(App app) => !app.Calm;

    /// <summary>Before the page below is drawn: what changes there, and whether it is over.</summary>
    public void Step() {
        double now = Ui.Now - start + jumped;
        (Past, T) = (Math.Clamp(now - T, 0, 50), now);
        beats += Past / 1000 * 60;
        // The second half of a double click doesn't count.
        bool on;
        using (Ui.Layer(Above)) on = Waits ? Ui.Pressed(Key.Esc) : Ui.Any() && T > 180;
        if (on) { Quiet(); Skip(); } else Go();
    }
    /// <summary>Over everything a page can lay over itself.</summary>
    const int Above = 9;
    /// <summary>Over the page.</summary>
    public void Show() { using var _ = Ui.Layer(Above); Picture(); }
    public virtual void Forget() { Back.Forget(); Front.Forget(); }
    public virtual void Free() { Back.Free(); Front.Free(); }

    /// <summary>It stands still and has a button of its own.</summary>
    protected virtual bool Waits => false;
    /// <summary>The time has moved on.</summary>
    protected abstract void Go();
    /// <summary>A key or a click.</summary>
    protected abstract void Skip();
    protected abstract void Picture();
    protected void Jump(double ms) { jumped += ms; T += ms; }
    /// <summary>How often something happens that happens 60 times a second, however many pictures there are.</summary>
    protected int Beats() { int n = (int)beats; beats -= n; return n; }

    protected void Sound(string name, double delay = 0) => App.Sound.Play(name, delay, tag: this);
    protected void SoundAt(string name, double volume) => App.Sound.Play(name, volume: volume, tag: this);
    /// <summary>Its sounds, the character's and what that throws about end here.</summary>
    void Quiet() {
        App.Sound.Hush(this);
        App.Sound.Hush("show");
        App.Effects.Stop();
        App.Particles.Clear();
    }

    /// <summary>Words that fall into their place letter by letter: from `above`, `big` times as large. (cx, y) is their middle; `line`: the outline, `drop`: the shadow.</summary>
    protected void Slam(string text, float cx, float y, float size, Color c, Color shadow, float line, float drop, double since, double each, double takes, float big, float above) {
        float left = cx - D.Width(text, size) / 2;
        // Shadows first, then outlines, so that no letter lies on the face of the one before it.
        for (int pass = line > 0 ? 0 : 1; pass < 3; pass++) for (int i = 0; i < text.Length; i++) {
            float k = (float)Math.Clamp((since - i * each) / takes, 0, 1), e = k - 1, settled = 1 + 2.2f * e * e * e + 1.2f * e * e;
            if (k <= 0 || text[i] == ' ') continue;
            float x = left + D.Width(text[..i], size) + D.Width(text[i].ToString(), size) / 2, at = y - above * (1 - settled);
            using var _ = D.With(Math.Min(1, k * 1.8f), k < 1 ? 1 + (big - 1) * (1 - settled) : 1, x, at);
            var ch = text[i].ToString();
            if (pass == 0) D.Outlined(ch, x, at + drop, size, shadow, shadow, line);
            else if (pass == 2) D.Text(ch, x, at, size, c, .5f);
            else if (line > 0) D.Outlined(ch, x, at, size, Draw.Ink, Draw.Ink, line);
            else D.Text(ch, x, at + drop, size, shadow, .5f);
        }
    }

    // ---- numbers --------------------------------------------------------------------------------------
    protected const float Tau = MathF.Tau;
    protected static float Smooth(double a, double b, double t) { float k = (float)Math.Clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); }
    protected static float Lerp(float a, float b, float k) => a + (b - a) * k;
    protected static float Rnd(float a, float b) => a + Random.Shared.NextSingle() * (b - a);
}

/// <summary>
/// A grid of big pixels as large as the window, painted by the processor and sent as one picture. All places are in its own
/// pixels; what is drawn with a see-through colour mixes with what is there.
/// </summary>
public sealed unsafe class Board(Draw d) {
    public int W { get; private set; }
    public int H { get; private set; }
    public int[] Px { get; private set; } = [];
    /// <summary>Units to a pixel.</summary>
    public float Cell { get; private set; } = 4;
    nint tex;
    /// <summary>One of its own size, without a window: painted once, and then a picture (BookArt.cs).</summary>
    public static Board Of(int w, int h) => new(null!) { W = w, H = h, Px = new int[w * h] };
    public Pixels Pixels => new(W, H, Px);

    /// <summary>As large as the window, `rows` pixels along its shorter side; true: its size has changed, and it is empty.</summary>
    public bool Fit(int rows) {
        float px = Math.Max(2, MathF.Round(Math.Min(d.W, d.H) * d.K / rows)), cell = px / d.K;
        int w = (int)MathF.Ceiling(d.W / cell - .01f), h = (int)MathF.Ceiling(d.H / cell - .01f);
        Cell = cell;
        if (w == W && h == H) return false;
        Free();
        (W, H, Px) = (w, h, new int[w * h]);
        return true;
    }
    public void Clear() => Array.Clear(Px);
    public void Show() {
        if (tex == 0) {
            tex = SDL_CreateTexture(d.R, Rgba, 1, W, H);
            SDL_SetTextureBlendMode(tex, 1);
            SDL_SetTextureScaleMode(tex, 0);
        }
        fixed (int* px = Px) SDL_UpdateTexture(tex, null, px, W * 4);
        d.Part(tex, new(0, 0, W, H), new(0, 0, W * Cell, H * Cell));
    }
    /// <summary>What was shown last once more, only what lies left of a line from (top, 0) to (bottom, H).</summary>
    public void ShowLeft(float top, float bottom) => d.Slanted(tex, W * Cell, H * Cell, top * Cell, bottom * Cell);
    /// <summary>The window's textures are gone.</summary>
    public void Forget() => tex = 0;
    public void Free() { if (tex != 0) SDL_DestroyTexture(tex); tex = 0; }

    public static int Int(Color c) => c.R | c.G << 8 | c.B << 16 | c.A << 24;
    static int Mixed(int under, int c) {
        int a = (int)((uint)c >> 24), b = (int)((uint)under >> 24);
        if (b == 0) return c;
        int whole = a * 255 + b * (255 - a);
        int One(int s) => ((c >> s & 255) * a * 255 + (under >> s & 255) * b * (255 - a)) / whole;
        return One(0) | One(8) << 8 | One(16) << 16 | whole / 255 << 24;
    }
    void Row(int x0, int x1, int y, int c) {
        if (y < 0 || y >= H) return;
        x0 = Math.Max(0, x0);
        x1 = Math.Min(W, x1);
        if (x0 >= x1) return;
        var row = Px.AsSpan(y * W + x0, x1 - x0);
        uint a = (uint)c >> 24;
        if (a == 255) row.Fill(c); else if (a > 0) foreach (ref int p in row) p = Mixed(p, c);
    }
    static int R(float v) => (int)MathF.Floor(v + .5f);
    public void Fill(float x, float y, float w, float h, Color c) { int x0 = R(x), x1 = R(x + w), y1 = R(y + h), i = Int(c); for (int j = R(y); j < y1; j++) Row(x0, x1, j, i); }
    public void Dot(float x, float y, int size, Color c) => Fill(R(x), R(y), size, size, c);
    public void Disc(float x, float y, float r, Color c) {
        int i = Int(c);
        for (int j = (int)MathF.Ceiling(y - r); j <= y + r; j++) {
            float w = MathF.Sqrt(Math.Max(0, r * r - (j - y) * (j - y)));
            int l = R(x - w);
            Row(l, l + Math.Max(1, R(2 * w)), j, i);
        }
    }
    /// <summary>A ring `w` thick, its middle line at r; `flat` below 1: seen from the side.</summary>
    public void Ring(float x, float y, float r, float w, Color c, float flat = 1) {
        float outer = r + w / 2, inner = Math.Max(0, r - w / 2);
        int i = Int(c);
        for (int j = (int)MathF.Ceiling(y - outer * flat); j <= y + outer * flat; j++) {
            float q = (j - y) / flat, a = MathF.Sqrt(Math.Max(0, outer * outer - q * q)), b = MathF.Abs(q) < inner ? MathF.Sqrt(inner * inner - q * q) : 0;
            if (b == 0) { Row(R(x - a), R(x + a), j, i); continue; }
            Row(R(x - a), Math.Max(R(x - a) + 1, R(x - b)), j, i);
            Row(Math.Min(R(x + a) - 1, R(x + b)), R(x + a), j, i);
        }
    }
    /// <summary>A shape without dents.</summary>
    public void Shape(ReadOnlySpan<(float X, float Y)> p, Color c) {
        float top = float.MaxValue, low = float.MinValue;
        foreach (var (_, y) in p) (top, low) = (Math.Min(top, y), Math.Max(low, y));
        int i = Int(c);
        for (int j = Math.Max(0, R(top)); j < Math.Min(H, R(low)); j++) {
            float at = j + .5f, l = float.MaxValue, r = float.MinValue;
            for (int k = 0; k < p.Length; k++) {
                var (a, b) = (p[k], p[(k + 1) % p.Length]);
                if (a.Y <= at == b.Y <= at) continue;
                float x = a.X + (b.X - a.X) * (at - a.Y) / (b.Y - a.Y);
                (l, r) = (Math.Min(l, x), Math.Max(r, x));
            }
            if (l < r) Row(R(Math.Max(l, -1)), R(Math.Min(r, W + 1)), j, i);
        }
    }
    /// <summary>A shape that may have dents, with a round hole in it: a cogwheel.</summary>
    public void Cut(ReadOnlySpan<(float X, float Y)> p, float hx, float hy, float hole, Color c) {
        float top = float.MaxValue, low = float.MinValue;
        foreach (var (_, y) in p) (top, low) = (Math.Min(top, y), Math.Max(low, y));
        int i = Int(c);
        Span<float> edges = stackalloc float[p.Length];
        for (int j = Math.Max(0, R(top)); j < Math.Min(H, R(low)); j++) {
            float at = j + .5f, half = MathF.Sqrt(Math.Max(0, hole * hole - (at - hy) * (at - hy)));
            int n = 0;
            for (int k = 0; k < p.Length; k++) {
                var (a, b) = (p[k], p[(k + 1) % p.Length]);
                if (a.Y <= at != b.Y <= at) edges[n++] = a.X + (b.X - a.X) * (at - a.Y) / (b.Y - a.Y);
            }
            edges[..n].Sort();
            for (int k = 0; k + 1 < n; k += 2) {
                int l = R(edges[k]), r = R(edges[k + 1]);
                if (half == 0) { Row(l, r, j, i); continue; }
                Row(l, Math.Min(r, R(hx - half)), j, i);
                Row(Math.Max(l, R(hx + half)), r, j, i);
            }
        }
    }
    public void Line(float x0, float y0, float x1, float y1, int w, Color c) {
        int n = Math.Max(1, (int)MathF.Ceiling(Math.Max(Math.Abs(x1 - x0), Math.Abs(y1 - y0))));
        for (int i = 0; i <= n; i++) Dot(x0 + (x1 - x0) * i / n - (w >> 1), y0 + (y1 - y0) * i / n, w, c);
    }
}

public sealed unsafe partial class Draw {
    /// <summary>A card that glows: it is added to itself as light, `more` times.</summary>
    public void Shine(Engine.Card c, float cx, float cy, float z, float deg, float more) {
        var f = FaceOf(c, false, CardW * z * zoom * K);
        SDL_SetTextureBlendMode(f.T, 2);
        for (; more > .01f; more--) Put(f, Box.Mid(cx, cy, CardW * z, CardH * z), Math.Min(1, more), null, deg);
        SDL_SetTextureBlendMode(f.T, 1);
    }
    /// <summary>A texture w x h units large, only what lies left of a line from (top, 0) to (bottom, h).</summary>
    public void Slanted(nint t, float w, float h, float top, float bottom) {
        var v = stackalloc Vertex[4];
        for (int i = 0; i < 4; i++) {
            float x = i switch { 1 => top, 2 => bottom, _ => 0 }, y = i < 2 ? 0 : h;
            v[i] = new() { X = Sx(x), Y = Sy(y), C = White.At(alpha), U = x / w, V = y / h };
        }
        SDL_SetTextureAlphaMod(t, 255);
        SDL_SetTextureColorMod(t, 255, 255, 255);
        fixed (int* i = corners) SDL_RenderGeometry(R, t, v, 4, i, 6);
    }
}
