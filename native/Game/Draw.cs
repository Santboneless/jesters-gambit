// Drawing in the game's own units: a window is always 768 units high and at least 1366 wide, however many pixels that is
// (K pixels to a unit). Pictures, sheets of paper, words. Nothing is kept here but textures, so a frame is drawn afresh
// every time.
namespace JestersGambit.Desktop;
using static Sdl;

public readonly record struct Box(float X, float Y, float W, float H) {
    public float R => X + W; public float B => Y + H; public float Cx => X + W / 2; public float Cy => Y + H / 2;
    public bool Has(float x, float y) => x >= X && x < R && y >= Y && y < B;
    public Box Grow(float by) => new(X - by, Y - by, W + 2 * by, H + 2 * by);
    public static Box Mid(float cx, float cy, float w, float h) => new(cx - w / 2, cy - h / 2, w, h);
}
/// <summary>A 2D matrix, as a canvas has it.</summary>
public readonly record struct Mat(float A, float B, float C, float D, float E, float F) {
    public static readonly Mat One = new(1, 0, 0, 1, 0, 0);
    public Mat Move(float x, float y) => this with { E = A * x + C * y + E, F = B * x + D * y + F };
    public Mat Scale(float x, float y) => new(A * x, B * x, C * y, D * y, E, F);
    public Mat Turn(float deg) {
        var (s, c) = MathF.SinCos(deg * MathF.PI / 180);
        return new(A * c + C * s, B * c + D * s, C * c - A * s, D * c - B * s, E, F);
    }
    public Mat Times(Mat m) => new(A * m.A + C * m.B, B * m.A + D * m.B, A * m.C + C * m.D, B * m.C + D * m.D, A * m.E + C * m.F + E, B * m.E + D * m.F + F);
    public (float x, float y) At(float x, float y) => (A * x + C * y + E, B * x + D * y + F);
}
public sealed record Picture(nint T, int W, int H);
public enum Face { Alagard, Small, Bold }

public sealed unsafe partial class Draw(nint r) {
    public static readonly Color Ink = "#1d1622", Cream = "#f3e6c8", White = "#ffffff", Gold = "#f4c542", Muted = "#5e4a2e", Red = "#9b1c12", Crimson = "#7e1d18", Green = "#2f6b2f",
        Blue = "#1b3f80", Black = "#0f0b09";
    // These are the theme's.
    public static Color Paper => Art.Worn.Skin.Paper;
    public static Color Light => Art.Worn.Skin.Light;
    public static Color Edge => Art.Worn.Skin.Edge;
    public static Color Wood => Art.Worn.Skin.Wood;
    public static Color WoodDark => Art.Worn.Skin.WoodDark;
    public static Color Plum => Art.Worn.Skin.Plum;
    public static Color PlumOver => Art.Worn.Skin.PlumOver;
    public readonly nint R = r;
    /// <summary>Pixels to a unit, and the size of the window in units.</summary>
    public float K { get; private set; } = 1;
    public float W { get; private set; } = 1366;
    public float H { get; private set; } = 768;
    /// <summary>Less motion (D-111): nothing shakes, flies or flickers. Whatever moves on the screen asks here.</summary>
    public bool Calm;
    /// <summary>How much of what the characters throw about is shown, 0 to 1.</summary>
    public float Flying = 1;
    /// <summary>Everything is moved by this much (the table shakes).</summary>
    public float Dx, Dy;
    float zoom = 1, zx, zy, alpha = 1;
    long frame;

    public void Begin() {
        int w, h;
        SDL_GetRendererOutputSize(R, &w, &h);
        K = Math.Max(.2f, Math.Min(w / 1366f, h / 768f));
        (W, H) = (w / K, h / K);
        (zoom, alpha, Dx, Dy) = (1, 1, 0, 0);
        if (++frame % 300 == 0) Sweep();
        SDL_RenderSetClipRect(R, null);
        var night = Art.Worn.Skin.Night;
        SDL_SetRenderDrawColor(R, night.R, night.G, night.B, 255);
        SDL_RenderClear(R);
    }

    /// <summary>What is drawn until this is disposed is fainter, and bigger or smaller round (x, y).</summary>
    public Group With(float a = 1, float z = 1, float x = 0, float y = 0) {
        var g = new Group(this, alpha, zoom, zx, zy);
        if (z != 1) (zoom, zx, zy) = (z, x, y); // no zoom inside a zoom
        alpha *= Math.Clamp(a, 0, 1);
        return g;
    }
    public readonly struct Group(Draw d, float a, float z, float x, float y) : IDisposable {
        public void Dispose() => (d.alpha, d.zoom, d.zx, d.zy) = (a, z, x, y);
    }
    float Sx(float x) => ((x - zx) * zoom + zx + Dx) * K;
    float Sy(float y) => ((y - zy) * zoom + zy + Dy) * K;
    RectF Snap(float x, float y, float w, float h) {
        float a = MathF.Round(Sx(x)), b = MathF.Round(Sy(y));
        return new(a, b, MathF.Max(1, MathF.Round(Sx(x + w)) - a), MathF.Max(1, MathF.Round(Sy(y + h)) - b));
    }

    // ---- areas ----------------------------------------------------------------------------------------
    public void Fill(float x, float y, float w, float h, Color c) {
        if (w <= 0 || h <= 0) return;
        c = c.At(alpha);
        SDL_SetRenderDrawColor(R, c.R, c.G, c.B, c.A);
        var d = Snap(x, y, w, h);
        SDL_RenderFillRectF(R, &d);
    }
    public void Fill(Box b, Color c) => Fill(b.X, b.Y, b.W, b.H, c);
    /// <summary>An outline inside the box, `t` thick.</summary>
    public void Frame(Box b, float t, Color c) {
        Fill(b.X, b.Y, b.W, t, c); Fill(b.X, b.B - t, b.W, t, c);
        Fill(b.X, b.Y + t, t, b.H - 2 * t, c); Fill(b.R - t, b.Y + t, t, b.H - 2 * t, c);
    }
    /// <summary>Paper with an ink line round it and a hard shadow below, as every plate and button here.</summary>
    public void Sheet(Box b, Color fill, float line = 3, float drop = 4, Color? ink = null) {
        if (drop > 0) Fill(b.X, b.Y + drop, b.W, b.H, Black);
        Fill(b, ink ?? Ink);
        Fill(b.Grow(-line), fill);
    }
    /// <summary>A big sheet of parchment with a gold line inside (menus, results).</summary>
    public void Parchment(Box b) {
        Sheet(b, Edge, 4, 8);
        var inner = b.Grow(-7);
        Fill(inner, Paper);
        Tile("tex/speckle", inner, 192);
    }
    /// <summary>A sign with a gold line inside: "Round 3 complete".</summary>
    public void Sign(Box b, Color fill, Color? line = null) {
        Sheet(b, line ?? Gold, 4, 6);
        Fill(b.Grow(-7), fill);
    }
    /// <summary>Darkens everything drawn so far.</summary>
    public void Dim(double a) => Fill(0, 0, W, H, new Color(10, 7, 16).At(a));
    public void Triangles(ReadOnlySpan<(float X, float Y, Color C)> p) {
        var v = stackalloc Vertex[p.Length];
        for (int i = 0; i < p.Length; i++) v[i] = new() { X = Sx(p[i].X), Y = Sy(p[i].Y), C = p[i].C.At(alpha) };
        SDL_RenderGeometry(R, 0, v, p.Length, null, 0);
    }
    /// <summary>A light: strongest in the middle.</summary>
    public void Glow(float cx, float cy, float rx, float ry, Color c) => Put(glow ??= Radial(), new(cx - rx, cy - ry, 2 * rx, 2 * ry), 1, c);
    Picture? glow;
    Picture Radial() {
        const int N = 64;
        var px = new int[N * N];
        for (int y = 0; y < N; y++) for (int x = 0; x < N; x++) {
            double d = Math.Sqrt((x - 31.5) * (x - 31.5) + (y - 31.5) * (y - 31.5)) / 32, a = Math.Clamp(1 - d, 0, 1);
            px[y * N + x] = (int)(255 * a * a * (3 - 2 * a)) << 24 | 0xffffff;
        }
        return Texture(new(N, N, px), smooth: true);
    }
    /// <summary>Only what lies inside the box is drawn, until Unclip.</summary>
    public void Clip(Box b) {
        var s = Snap(b.X, b.Y, b.W, b.H);
        var c = new Rect((int)s.X, (int)s.Y, (int)s.W, (int)s.H);
        SDL_RenderSetClipRect(R, &c);
    }
    public void Unclip() => SDL_RenderSetClipRect(R, null);

    // ---- pictures -------------------------------------------------------------------------------------
    readonly Dictionary<string, Picture> pictures = [];
    public Picture Pic(string name) => pictures.TryGetValue(name, out var p) ? p : pictures[name] = Texture(Art.Picture(name));
    public Picture Texture(Pixels p, bool often = false, bool smooth = false) {
        var t = SDL_CreateTexture(R, Rgba, often ? 1 : 0, p.W, p.H);
        fixed (int* px = p.Px) SDL_UpdateTexture(t, null, px, p.W * 4);
        SDL_SetTextureBlendMode(t, 1);
        SDL_SetTextureScaleMode(t, smooth ? 1 : 0);
        return new(t, p.W, p.H);
    }
    /// <summary>A picture that is painted anew all the time; `px` is what it shows now.</summary>
    public Picture Live(string name, int w, int h, int[] px) {
        if (!pictures.TryGetValue(name, out var p)) p = pictures[name] = Texture(new(w, h, px), often: true);
        else fixed (int* q = px) SDL_UpdateTexture(p.T, null, q, w * 4);
        return p;
    }
    void Tone(nint t, double a, Color? c) {
        SDL_SetTextureAlphaMod(t, (byte)Math.Clamp(255 * a * alpha * (c?.A ?? 255) / 255.0, 0, 255));
        SDL_SetTextureColorMod(t, c?.R ?? 255, c?.G ?? 255, c?.B ?? 255);
    }
    public void Put(Picture p, Box b, double a = 1, Color? tone = null, double turn = 0) {
        Tone(p.T, a, tone);
        var d = turn == 0 ? Snap(b.X, b.Y, b.W, b.H) : new RectF(Sx(b.X), Sy(b.Y), b.W * zoom * K, b.H * zoom * K);
        if (turn == 0) SDL_RenderCopyF(R, p.T, null, &d); else SDL_RenderCopyExF(R, p.T, null, &d, turn, null, 0);
    }
    /// <summary>A part of a texture, its pixels as they are.</summary>
    public void Part(nint t, Rect from, Box b) {
        Tone(t, 1, null);
        var to = new RectF(Sx(b.X), Sy(b.Y), b.W * zoom * K, b.H * zoom * K);
        SDL_RenderCopyF(R, t, &from, &to);
    }
    /// <summary>A small picture; made smaller than it is, it is smoothed, so that no row of it disappears.</summary>
    public void Put(string name, Box b, double a = 1, Color? tone = null, double turn = 0) {
        var p = Pic(name);
        int mode = b.W * zoom * K < p.W ? 1 : 0, was;
        SDL_GetTextureScaleMode(p.T, &was);
        if (was != mode) { SDL_RenderFlush(R); SDL_SetTextureScaleMode(p.T, mode); } // the same picture small and large at once: what waits to be drawn keeps its own way
        Put(p, b, a, tone, turn);
    }
    /// <summary>A pattern, `size` units to a tile.</summary>
    public void Tile(string name, Box b, float size) {
        var p = Pic(name);
        Tone(p.T, 1, null);
        float h = size * p.H / p.W;
        for (float y = b.Y; y < b.B; y += h) for (float x = b.X; x < b.R; x += size) {
            float w = Math.Min(size, b.R - x), t = Math.Min(h, b.B - y);
            var s = new Rect(0, 0, Math.Max(1, (int)MathF.Round(w / size * p.W)), Math.Max(1, (int)MathF.Round(t / h * p.H)));
            var d = Snap(x, y, w, t);
            SDL_RenderCopyF(R, p.T, &s, &d);
        }
    }
    /// <summary>The torn edge of the parchment, `t` wide, outside the box.</summary>
    public void TornEdge(Box b, float t) {
        var p = Pic("tex/parchment-edge");
        Tone(p.T, 1, null);
        void Bit(int sx, int sy, float x, float y, float w, float h) { var s = new Rect(sx, sy, 12, 12); var d = Snap(x, y, w, h); SDL_RenderCopyF(R, p.T, &s, &d); }
        int nx = Math.Max(1, (int)MathF.Round(b.W / t)), ny = Math.Max(1, (int)MathF.Round(b.H / t));
        for (int i = 0; i < nx; i++) { float x = b.X + b.W * i / nx, w = b.W / nx; Bit(12, 0, x, b.Y - t, w, t); Bit(12, 24, x, b.B, w, t); }
        for (int i = 0; i < ny; i++) { float y = b.Y + b.H * i / ny, h = b.H / ny; Bit(0, 12, b.X - t, y, t, h); Bit(24, 12, b.R, y, t, h); }
        Bit(0, 0, b.X - t, b.Y - t, t, t); Bit(24, 0, b.R, b.Y - t, t, t); Bit(0, 24, b.X - t, b.B, t, t); Bit(24, 24, b.R, b.B, t, t);
    }

    // ---- words ----------------------------------------------------------------------------------------
    // Alagard for everything; the few signs it lacks come from Pixelify Sans, which also writes the smallest labels.
    readonly Dictionary<(string, int, Face), Stamp> words = [];
    readonly Atlas letters = new(r, 372645892, true, 4); // blue, green, red, alpha: as SDL_ttf writes them
    readonly Dictionary<(Face, int), nint> fonts = [];
    readonly Dictionary<string, (string Text, bool Other)[]> runs = [];
    static readonly byte[][] files = [.. ((string[])["alagard.ttf", "pixelify.ttf", "pixelify-bold.ttf"]).Select(n => { var b = Art.Resource(n); var p = GC.AllocateUninitializedArray<byte>(b.Length, true); b.CopyTo(p, 0); return p; })];

    nint Font(Face f, int px) {
        if (fonts.TryGetValue((f, px), out var font)) return font;
        fixed (byte* m = files[(int)f]) font = TTF_OpenFontRW(SDL_RWFromConstMem(m, files[(int)f].Length), 1, px);
        TTF_SetFontHinting(font, 4); // letters as far apart as they were drawn, not rounded to whole pixels
        return fonts[(f, px)] = font;
    }
    int Px(float size) => Math.Max(6, (int)MathF.Round(size * K));
    (string Text, bool Other)[] Split(string text) {
        if (runs.TryGetValue(text, out var known)) return known;
        var alagard = Font(Face.Alagard, 16);
        var found = new List<(string, bool)>();
        int from = 0;
        bool other = false;
        for (int i = 0; i < text.Length; i++) {
            bool o = text[i] != ' ' && TTF_GlyphIsProvided32(alagard, text[i]) == 0;
            if (i > 0 && o != other) { found.Add((text[from..i], other)); from = i; }
            other = o;
        }
        found.Add((text[from..], other));
        if (runs.Count > 4000) runs.Clear();
        return runs[text] = [.. found];
    }
    float Measure(string text, int px, Face f) {
        int w;
        TTF_SizeUTF8(Font(f, px), text, &w, null);
        return w;
    }
    public float Width(string text, float size, Face font = Face.Alagard, float gap = 0) {
        if (text.Length == 0) return 0;
        int px = Px(size);
        float w = 0;
        foreach (var (t, other) in font == Face.Alagard ? Split(text) : [(text, false)]) {
            var f = other ? Face.Small : font;
            if (gap == 0) w += Measure(t, px, f); else foreach (char ch in t) w += Measure(ch.ToString(), px, f); // as Text sets it: every letter by itself, each a whole number of pixels wide
        }
        return w / K + gap * text.Length;
    }
    /// <summary>align: 0 left, .5 centre, 1 right. y is the middle of the line. Returns its width.</summary>
    public float Text(string text, float x, float y, float size, Color c, float align = 0, Face font = Face.Alagard, float gap = 0) {
        if (text.Length == 0) return 0;
        int px = Px(size);
        float width = align > 0 ? Width(text, size, font, gap) : 0, at = x - width * align;
        var main = Font(font, px);
        float baseline = MathF.Round(Sy(y)) / K + (TTF_FontAscent(main) - px * .47f) / K * zoom;
        float start = at;
        foreach (var (t, other) in font == Face.Alagard ? Split(text) : [(text, false)]) {
            var f = other ? Face.Small : font;
            float top = baseline - TTF_FontAscent(Font(f, px)) / K * zoom;
            if (gap == 0) at += One(t, at, top, px, f, c);
            else foreach (char ch in t) at += One(ch.ToString(), at, top, px, f, c) + gap;
        }
        return at - start;
    }
    float One(string t, float x, float top, int px, Face f, Color c) {
        if (string.IsNullOrWhiteSpace(t)) return Measure(t, px, f) / K;
        if (!words.TryGetValue((t, px, f), out var w)) {
            var s = TTF_RenderUTF8_Blended(Font(f, px), t, White);
            if (s == 0) return Measure(t, px, f) / K; // nothing to see in it: a name may hold anything
            byte* q = (byte*)s; // SDL_Surface: w, h, pitch and the pixels
            int sw = *(int*)(q + 16), sh = *(int*)(q + 20), pitch = *(int*)(q + 24);
            void* dots = *(void**)(q + 32);
            if (sw <= Atlas.Size / 2 && sh <= Atlas.Size / 4) w = letters.Add(dots, pitch, sw, sh);
            else { // a very big word has a texture of its own
                w = new() { Page = SDL_CreateTextureFromSurface(R, s), W = sw, H = sh };
                SDL_SetTextureScaleMode(w.Page, 1);
            }
            SDL_FreeSurface(s);
            words[(t, px, f)] = w;
        }
        Tone(w.Page, 1, c);
        var from = new Rect(w.X, w.Y, w.W, w.H);
        var d = new RectF(MathF.Round(Sx(x)), MathF.Round(top * K), w.W * zoom, w.H * zoom);
        SDL_RenderCopyF(R, w.Page, &from, &d);
        return Measure(t, px, f) / K;
    }
    /// <summary>With an outline all round, for words that lie on pictures.</summary>
    public void Outlined(string text, float x, float y, float size, Color c, Color line, float t, float align = .5f) {
        for (int i = 0; i < 8; i++) { var (s, o) = MathF.SinCos(i * MathF.PI / 4); Text(text, x + MathF.Round(o * 1.2f) * t, y + MathF.Round(s * 1.2f) * t, size, line, align); }
        Text(text, x, y, size, c, align);
    }
    /// <summary>The biggest size up to `size` at which it fits.</summary>
    public float Fit(string text, float room, float size, float least = 11, Face font = Face.Alagard) {
        float w = Width(text, size, font);
        return w <= room ? size : Math.Max(least, MathF.Floor(size * room / w));
    }

    /// <summary>The text, or as much of it as fits, with three dots.</summary>
    public string Cut(string text, float room, float size, Face font = Face.Alagard) {
        if (Width(text, size, font) <= room) return text;
        int n = text.Length;
        while (n > 1 && Width(text[..n].TrimEnd() + "…", size, font) > room) n--;
        return text[..n].TrimEnd() + "…";
    }
    /// <summary>Breaks a text into lines. {r …}, {g …} and {b …} inside it are red, green and dark red, {0 …} to {5 …} the colours of the suits.</summary>
    readonly Dictionary<(string, int, float), string[]> broken = [];
    public string[] Lines(string text, float size, float w) {
        if (broken.TryGetValue((text, Px(size), w), out var known)) return known;
        var lines = new List<string>();
        foreach (var part in text.Split('\n')) {
            var line = "";
            foreach (var word in part.Split(' ')) {
                var longer = line.Length == 0 ? word : line + ' ' + word;
                if (line.Length > 0 && Width(Plain(longer), size) > w) { lines.Add(line); line = word; } else line = longer;
            }
            lines.Add(line);
        }
        // A colour that goes on over the end of a line begins again in the next.
        for (int i = 0; i < lines.Count - 1; i++) {
            int open = lines[i].LastIndexOf('{');
            if (open >= 0 && lines[i].IndexOf('}', open) < 0) { lines[i + 1] = lines[i][open..(open + 2)] + lines[i + 1]; lines[i] += '}'; }
        }
        if (broken.Count > 2000) broken.Clear();
        return broken[(text, Px(size), w)] = [.. lines];
    }
    /// <summary>The text without its marks.</summary>
    public static string Plain(string s) {
        if (!s.Contains('{') && !s.Contains('}')) return s;
        var b = new System.Text.StringBuilder();
        for (int i = 0; i < s.Length; i++) { if (s[i] == '{') { i += i + 2 < s.Length && s[i + 2] == ' ' ? 2 : 1; continue; } if (s[i] != '}') b.Append(s[i]); }
        return b.ToString();
    }
    public float Height(string text, float size, float w, float line = 1.2f) => Lines(text, size, w).Length * size * line;
    /// <summary>A text over several lines; y is its top. Returns its height.</summary>
    public float Para(string text, float x, float y, float w, float size, Color c, float line = 1.2f, float align = 0) {
        var lines = Lines(text, size, w);
        for (int i = 0; i < lines.Length; i++) {
            float at = align == 0 ? x : x + (w - Width(Plain(lines[i]), size)) * align, mid = y + (i + .5f) * size * line;
            foreach (var bit in lines[i].Split('}')) {
                int open = bit.IndexOf('{');
                at += Text(open < 0 ? bit : bit[..open], at, mid, size, c);
                if (open >= 0) at += Text(bit[(open + 2)..].TrimStart(), at, mid, size, bit[open + 1] switch { 'r' => Red, 'g' => Green, >= '0' and <= '5' and var suit => Art.Of((Engine.Suit)(suit - '0')).Dark, _ => Crimson });
            }
        }
        return lines.Length * size * line;
    }

    // ---- memory ---------------------------------------------------------------------------------------
    /// <summary>Lets go of what hasn't been on the screen for a while.</summary>
    void Sweep() {
        if (letters.Full) ForgetWords();
        if (parts.Full) { parts.Clear(); limbs.Clear(); }
        foreach (var (k, f) in faces.Where(x => frame - x.Value.Used > 3600).ToArray()) { SDL_DestroyTexture(f.Pic.T); faces.Remove(k); }
    }
    void ForgetWords(bool lost = false) {
        if (!lost) foreach (var w in words.Values) if (w.W > Atlas.Size / 2 || w.H > Atlas.Size / 4) SDL_DestroyTexture(w.Page);
        words.Clear();
        letters.Clear(lost);
    }
    /// <summary>Another theme is worn: its pictures instead of the old ones.</summary>
    public void Dress() { foreach (var n in pictures.Keys.Where(Art.Own).ToArray()) { SDL_DestroyTexture(pictures[n].T); pictures.Remove(n); } ForgetPlaces(lost: false); }
    /// <summary>The graphics card has lost its textures (a new screen, sleep): everything is made again when it is needed.</summary>
    public void Forget() {
        pictures.Clear(); glow = null;
        ForgetWords(lost: true);
        ForgetCards();
    }
}
