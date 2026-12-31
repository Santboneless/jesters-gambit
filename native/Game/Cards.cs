// Cards, and the characters that come out of them (LivingCard.tsx, PixelCard.tsx).
namespace JestersGambit.Desktop;
using Engine;
using static Sdl;

public sealed unsafe partial class Draw {
    /// <summary>A card at zoom 1, in units, with its frame.</summary>
    public const float CardW = 158, CardH = 224;
    const float Px3 = 3, Edge7 = 7; // units to a picture's pixel, and what its frame takes on every side
    sealed record Limb(Part P, Pixels Px, Stamp Pic);
    readonly Dictionary<(int, Suit), Limb[]> limbs = [];
    sealed class FaceKept { public required Picture Pic; public long Used; }
    readonly Dictionary<(int, Suit, bool, int), FaceKept> faces = [];
    readonly Atlas parts = new(r, Rgba, false, 3);
    /// <summary>Bent parts are bent anew for every picture; these are used in turn.</summary>
    readonly nint[] bends = new nint[8];
    int bend;
    readonly int[] scratch = new int[256 * 256];

    /// <summary>Sorcerers are all the same picture, and Jesters too. Every theme has its own.</summary>
    static (int Kind, Suit Suit) Look(Card c) => c.Boss > 0 ? (Mine(30 + c.Boss), 0) : c.IsCrown ? (Mine(-4), c.Suit) : c.IsNumber ? (Mine(c.Rank), c.Suit) : (Mine(c.Kind == Kind.Wizard ? -1 : -2), 0);
    const int PerTheme = 100;
    static int Mine(int kind) => kind + PerTheme * Art.On.Index;
    /// <summary>Draws cards as another theme has them.</summary>
    public void In(Pack theme, Action draw) { Art.On = theme; draw(); Art.On = Art.Cast; }
    /// <summary>Three cards in a hand; `middle`: the middle one lies on top.</summary>
    public void Fan(Card[] cards, float cx, float cy, float z, bool middle = false) { foreach (int k in middle ? (int[])[-1, 1, 0] : [-1, 0, 1]) Card(cards[k + 1], cx + k * z * 120, cy + Math.Abs(k) * 7, z, k * 9); }
    /// <summary>Lets go of the cards of the themes that aren't worn.</summary>
    public void Tidy() {
        bool Other((int Kind, Suit) k) => (int)Math.Round(k.Kind / (float)PerTheme) is var i && i != Art.Worn.Index && i != Art.Cast.Index;
        foreach (var k in faces.Keys.Where(k => Other((k.Item1, k.Item2))).ToArray()) { SDL_DestroyTexture(faces[k].Pic.T); faces.Remove(k); }
        foreach (var k in portraits.Keys.Where(Other).ToArray()) { SDL_DestroyTexture(portraits[k].T); portraits.Remove(k); }
        if (limbs.Keys.Any(Other)) { limbs.Clear(); parts.Clear(); }
    }
    Limb[] Limbs(Card c) {
        if (limbs.TryGetValue(Look(c), out var l)) return l;
        return limbs[Look(c)] = [.. Art.PartsOf(c).Select(p => { var px = Art.Paint(p.Px, p.W, c, own: c.Boss > 0); fixed (int* q = px.Px) return new Limb(p, px, parts.Add(q, px.W * 4, px.W, px.H)); })];
    }
    void ForgetCards() { limbs.Clear(); portraits.Clear(); faces.Clear(); Array.Clear(bends); kept.Clear(); ForgetPlaces(lost: true); parts.Clear(lost: true); }

    // ---- faces ----------------------------------------------------------------------------------------
    /// <summary>The whole face, painted once for each size: half, 1, 2 or 3 times. `empty`: its character is out.</summary>
    Picture FaceOf(Card c, bool empty, float pixels) => Made(Look(c), empty, pixels, () => Paint(c, empty));
    Picture BackOf(float pixels) => Made(((OwnBack is { } own ? -10 - Array.FindIndex(Honours.Backs, b => b.Id == own) : -3) + PerTheme * Art.Worn.Index, 0), false, pixels, PaintBack);
    /// <summary>The card back this player has earned and chosen (Honours.cs); null: the theme's own.</summary>
    public string? OwnBack;
    /// <summary>A card with this back, whatever is chosen.</summary>
    public void BackAs(string? back, float cx, float cy, float z, double a = 1, float drop = 6) { var was = OwnBack; OwnBack = back; Back(cx, cy, z, a: a, drop: drop); OwnBack = was; }
    Picture Made((int, Suit) look, bool empty, float pixels, Action paint) {
        int level = pixels <= 84 ? 0 : pixels <= 172 ? 1 : pixels <= 340 ? 2 : 3;
        var key = (look.Item1, look.Item2, empty, level);
        if (faces.TryGetValue(key, out var f)) { f.Used = frame; return f.Pic; }
        var whole = level == 0 ? Made(look, empty, 160, paint) : null;
        float k = level == 0 ? .5f : level;
        int w = (int)(CardW * k), h = (int)(CardH * k);
        var t = SDL_CreateTexture(R, Rgba, 2, w, h);
        SDL_SetTextureBlendMode(t, 1);
        SDL_SetTextureScaleMode(t, 1);
        var (K0, W0, H0, a0, z0, dx, dy) = (K, W, H, alpha, zoom, Dx, Dy);
        (K, alpha, zoom, Dx, Dy) = (k, 1, 1, 0, 0);
        SDL_SetRenderTarget(R, t);
        SDL_SetRenderDrawColor(R, 0, 0, 0, 0);
        SDL_RenderClear(R);
        if (whole is not null) Put(whole, new(0, 0, CardW, CardH)); else paint();
        SDL_SetRenderTarget(R, 0);
        (K, W, H, alpha, zoom, Dx, Dy) = (K0, W0, H0, a0, z0, dx, dy);
        return (faces[key] = new() { Pic = new(t, w, h), Used = frame }).Pic;
    }

    /// <summary>Paints what this card will need, so that nothing has to wait for it later: its face at both sizes, its parts.</summary>
    public IEnumerable<Action> Prepare(Card c, float hand, float table) {
        float a = CardW * hand * K, b = CardW * table * K;
        return [() => FaceOf(c, false, a), () => FaceOf(c, false, b), () => FaceOf(c, true, b), () => Limbs(c)];
    }

    readonly Dictionary<string, (float K, Picture P)> kept = [];
    /// <summary>Something that takes many strokes and doesn't change: drawn once, then shown as one picture.</summary>
    public void Keep(string name, Box b, Action paint, double a = 1) {
        if (!kept.TryGetValue(name, out var known) || known.K != K) {
            if (known.P is not null) SDL_DestroyTexture(known.P.T);
            int w = (int)MathF.Ceiling(b.W * K), h = (int)MathF.Ceiling(b.H * K);
            var t = SDL_CreateTexture(R, Rgba, 2, w, h);
            SDL_SetTextureBlendMode(t, 1);
            var (dx, dy, a0) = (Dx, Dy, alpha);
            (Dx, Dy, alpha) = (-b.X, -b.Y, 1);
            SDL_SetRenderTarget(R, t);
            SDL_SetRenderDrawColor(R, 0, 0, 0, 0);
            SDL_RenderClear(R);
            paint();
            SDL_SetRenderTarget(R, 0);
            (Dx, Dy, alpha) = (dx, dy, a0);
            kept[name] = known = (K, new(t, w, h));
        }
        Put(known.P, b, a);
    }

    void Outline() { Fill(2, 0, CardW - 4, CardH, Ink); Fill(0, 2, CardW, CardH - 4, Ink); }
    /// <summary>The picture of a card as it is drawn, 48 x 70 pixels: no frame, no number, no name.</summary>
    Pixels Scene(Card c, bool empty) {
        var px = Art.Paint(Art.Of(c).Scene, Art.CardW, c, .2);
        if (!empty) foreach (var l in Limbs(c)) if (!l.P.Alt)
            for (int y = 0; y < l.Px.H; y++) for (int x = 0; x < l.P.W; x++) {
                int v = l.Px.Px[y * l.P.W + x], tx = x + l.P.X0 - Art.O, ty = y + l.P.Y0 - Art.O + Art.FigRow;
                if (v != 0 && tx >= 0 && ty >= 0 && tx < Art.CardW && ty < Art.CardH) px.Px[ty * Art.CardW + tx] = v;
            }
        return px;
    }
    readonly Dictionary<(int, Suit), Picture> portraits = [];
    /// <summary>A character's face, cut out of its card (portraits.ts).</summary>
    public void Portrait(Card c, Box b, Color? tone = null) {
        if (!portraits.TryGetValue(Look(c), out var face)) {
            var (all, (x0, y0), (w, h)) = (Scene(c, false), Art.FaceOf(c), Art.FaceSize);
            var px = new int[w * h];
            for (int y = 0; y < h; y++) Array.Copy(all.Px, (y0 + y) * all.W + x0, px, y * w, w);
            portraits[Look(c)] = face = Texture(new(w, h, px));
        }
        Put(face, b, 1, tone);
    }
    void Paint(Card c, bool empty) {
        var fig = Art.Of(c);
        var scene = Texture(Scene(c, empty));
        bool wizard = c.Kind == Kind.Wizard;
        var s = c.IsNumber ? Art.Of(c.Suit) : wizard ? new Tint("", "#f4c542", "#a3621b", "#fff2b0", White) : new Tint("", "#7a55b0", "#3a2566", "#cfb3f3", White);
        Color deep = c.IsNumber ? s.Dark.Mix("#140c22", .5) : wizard ? "#2a1546" : "#241540";
        Outline();
        Fill(4, 4, 150, 216, s.Main);
        Put(scene, new(Edge7, Edge7, 144, 210));
        bool metal = c.IsNumber && c.Rank >= 14; // (the Crown in all colours, like the highest)
        if (metal) {
            Metal(c.IsCrown ? 30 : c.Rank);
            Fill(9, 192, 140, 23, s.Main); Fill(9, 195, 140, 20, deep);
        } else { Fill(4, 192, 150, 28, s.Main); Fill(4, 195, 150, 25, deep); }
        var name = fig.Name.ToUpperInvariant();
        Text(name, 79, metal ? 205 : 207, Fit(name, 134, 17), "#fff3d2", .5f);
        // The pennant with the number and the suit.
        Fill(11, 0, 3, 77, s.Light); Fill(14, 0, 30, 77, s.Main); Fill(44, 0, 7, 77, s.Dark);
        for (int i = 0; i < 11; i++) { float cut = 40f * (11 - i) / 22; Fill(11, 77 + 10 - i, cut, 1, s.Main); Fill(51 - cut, 77 + 10 - i, cut, 1, s.Dark); }
        if (c.IsCrown) Put("icon/crown", new(16, 11, 30, 30f * Pic("icon/crown").H / Pic("icon/crown").W)); else Outlined(c.IsNumber ? c.Rank.ToString() : wizard ? "Z" : "N", 31, c.IsNumber ? 25 : 28, c.IsNumber ? 34 : 40, "#fff8e6", deep, 2);
        if (c.IsNumber) {
            var icon = $"suit/{SuitIds[(int)c.Suit]}";
            foreach (var (dx, dy) in ((int, int)[])[(1, 1), (0, 1), (1, 0)]) Put(icon, new(19 + dx, 45 + dy, 24, 24), 1, deep.Mix(Ink, .3));
            Put(icon, new(19, 45, 24, 24));
        }
        SDL_DestroyTexture(scene.T);
    }
    public static readonly string[] SuitIds = ["hearts", "diamonds", "clubs", "spades", "white", "black"];
    public void Icon(Suit s, float cx, float cy, float size) => Put($"suit/{SuitIds[(int)s]}", Box.Mid(cx, cy, size, size));

    /// <summary>The frame of the high cards: silver from 14, gold from 20, all colours from 26.</summary>
    void Metal(int rank) {
        (float At, Color C)[] stops = rank >= 26 ? [(0, "#ff5fc1"), (.2f, "#ffd23f"), (.4f, "#3fe0a0"), (.6f, "#3fb2ff"), (.8f, "#9b6bff"), (1, "#ff5fc1")]
            : rank >= 20 ? [(0, "#fff6c8"), (.22f, "#e0a52c"), (.38f, "#ffe98f"), (.58f, "#b2741a"), (.76f, "#ffdc6b"), (1, "#c98a1b")]
            : [(0, "#ffffff"), (.22f, "#aab4c4"), (.38f, "#eef3f8"), (.58f, "#7d889c"), (.76f, "#dfe6ee"), (1, "#8f9aad")];
        void Dot(float x, float y, float w, float h) {
            float t = Math.Clamp((x - 4 + y - 4) / (150 + 216), 0, 1);
            int i = 1;
            while (t > stops[i].At) i++;
            Fill(x, y, w, h, stops[i - 1].C.Mix(stops[i].C, (t - stops[i - 1].At) / (stops[i].At - stops[i - 1].At)));
        }
        for (int x = 4; x < 154; x++) { Dot(x, 4, 1, 5); Dot(x, 215, 1, 5); }
        for (int y = 9; y < 215; y++) { Dot(4, y, 5, 1); Dot(149, y, 5, 1); }
    }
    void PaintBack() {
        if (OwnBack is { } own) { Put(Honours.BackPicture(own), new(0, 0, CardW, CardH)); return; }
        Outline();
        Fill(4, 4, 150, 216, Gold); Fill(8, 8, 142, 208, Ink);
        var (fill, tile, middle) = Art.Worn.Skin.Back;
        Fill(12, 12, 134, 200, fill);
        Tile("tex/cardback", new(12, 12, 134, 200), tile);
        Fill(27, 60, 104, 104, Gold); Fill(30, 63, 98, 98, middle);
        Put("emblem", new(31, 64, 96, 96));
    }

    // ---- cards on the table ---------------------------------------------------------------------------
    /// <summary>A card; (cx, cy) is its middle. `wide` below 1: it is being turned over. `tone`: it is darker.</summary>
    public void Card(Card c, float cx, float cy, float z, float deg = 0, double a = 1, Color? tone = null, bool empty = false, float wide = 1, float drop = 6) =>
        Lay(FaceOf(c, empty, CardW * z * zoom * K), cx, cy, z, deg, a, tone, wide, drop);
    public void Back(float cx, float cy, float z, float deg = 0, double a = 1, float wide = 1, float drop = 6) => Lay(BackOf(CardW * z * zoom * K), cx, cy, z, deg, a, null, wide, drop);
    void Lay(Picture f, float cx, float cy, float z, float deg, double a, Color? tone, float wide, float drop) {
        var b = Box.Mid(cx, cy, CardW * z * wide, CardH * z);
        if (drop > 0) Put(f, b with { Y = b.Y + drop * z }, a * (tone is null ? 1 : .9), Black, deg);
        Put(f, b, a, tone, deg);
    }

    // ---- characters -----------------------------------------------------------------------------------
    static float Ease(float t) { t = Math.Clamp(t, 0, 1); return t * t * (3 - 2 * t); }
    static float Spring(float t) { t = Math.Clamp(t, 0, 1) - 1; return 1 + 2.2f * t * t * t + 1.2f * t * t; }
    /// <summary>How far the character has come out of its card at the moment t (0 to 1) of its show.</summary>
    static float Out(float t) => t is < 0 or > 1 ? 0 : t < .13f ? Spring(t / .13f) : t < .87f ? 1 : 1 - Ease((t - .87f) / .13f);
    static Pose At(Show m, string part, float t) {
        if (!m.Tracks.TryGetValue(part, out var k)) return Pose.Rest;
        float f = Math.Clamp(t, 0, 1) * Art.Steps;
        int i = Math.Min((int)f, Art.Steps - 1);
        f -= i;
        Pose a = k[i], b = k[i + 1];
        float L(float x, float y) => x + (y - x) * f;
        return new() { R = L(a.R, b.R), X = L(a.X, b.X), Y = L(a.Y, b.Y), Sx = L(a.Sx, b.Sx), Sy = L(a.Sy, b.Sy), B = L(a.B, b.B), On = a.On, Off = a.Off };
    }
    const int Pad = 14;
    /// <summary>A part bent round its joint: the turn grows from 0 at the joint to `deg` at the tip.</summary>
    Stamp Bent(Limb l, float deg) {
        int w = l.P.W + 2 * Pad, h = l.Px.H + 2 * Pad;
        ref var page = ref bends[bend = (bend + 1) % bends.Length];
        if (page == 0) page = Texture(new(256, 256, new int[256 * 256]), often: true).T;
        const float U = Art.Unit;
        float jx = l.P.X * U + Art.O - l.P.X0, jy = l.P.Y * U + Art.O - l.P.Y0, tx = (l.P.TipX - l.P.X) * U, ty = (l.P.TipY - l.P.Y) * U, len2 = tx * tx + ty * ty, turn = -deg * MathF.PI / 180;
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
            float dx = x + .5f - Pad - jx, dy = y + .5f - Pad - jy, qx = dx, qy = dy;
            for (int i = 0; i < 3; i++) {
                var (sin, cos) = MathF.SinCos(turn * Math.Clamp((qx * tx + qy * ty) / len2, 0, 1.2f));
                qx = dx * cos - dy * sin; qy = dx * sin + dy * cos;
            }
            int sx = (int)MathF.Floor(qx + jx), sy = (int)MathF.Floor(qy + jy);
            scratch[y * w + x] = sx >= 0 && sy >= 0 && sx < l.P.W && sy < l.Px.H ? l.Px.Px[sy * l.P.W + sx] : 0;
        }
        var at = new Rect(0, 0, w, h);
        fixed (int* p = scratch) SDL_UpdateTexture(page, &at, p, w * 4);
        return new() { Page = page, W = w, H = h };
    }
    static readonly int[] corners = [0, 1, 2, 0, 2, 3];
    /// <summary>A picture under a matrix, `c` over its colours; `src`: only a part of it.</summary>
    void Quad(nint page, Mat m, float x, float y, float w, float h, Color c, Box s) {
        var v = stackalloc Vertex[4];
        for (int k = 0; k < 4; k++) {
            bool right = k is 1 or 2, low = k >= 2;
            var (px, py) = m.At(right ? x + w : x, low ? y + h : y);
            v[k] = new() { X = Sx(px), Y = Sy(py), C = c.At(alpha), U = right ? s.R : s.X, V = low ? s.B : s.Y };
        }
        SDL_SetTextureAlphaMod(page, 255);
        SDL_SetTextureColorMod(page, 255, 255, 255);
        fixed (int* i = corners) SDL_RenderGeometry(R, page, v, 4, i, 6);
    }
    void Puppet(Limb[] parts, Show show, float t, Mat at, Color tone, HashSet<string>? only = null) {
        const float U = Art.Unit;
        var frames = new Dictionary<string, Mat>(parts.Length);
        Mat FrameOf(Part p) {
            if (frames.TryGetValue(p.N, out var known)) return known;
            var m = Mat.One;
            if (p.On != "") {
                var parent = parts.First(q => q.P.N == p.On).P;
                m = FrameOf(parent);
                if (parent.Tip) {
                    float lx = parent.TipX - parent.X, ly = parent.TipY - parent.Y, along = Math.Clamp(((p.X - parent.X) * lx + (p.Y - parent.Y) * ly) / (lx * lx + ly * ly), 0, 1.2f), turn = At(show, parent.N, t).B * along;
                    if (turn != 0) m = m.Move(parent.X * U, parent.Y * U).Turn(turn).Move(-parent.X * U, -parent.Y * U);
                }
            }
            var k = At(show, p.N, t);
            return frames[p.N] = m.Move((p.X + k.X) * U, (p.Y + k.Y) * U).Turn(k.R).Scale(k.Sx, k.Sy).Move(-p.X * U, -p.Y * U);
        }
        foreach (var l in parts) {
            var k = At(show, l.P.N, t);
            if (!(l.P.Alt ? k.On : !k.Off) || (only is not null && !only.Contains(l.P.N))) continue;
            bool bend = l.P.Tip && MathF.Abs(k.B) > .5f;
            var pic = bend ? Bent(l, k.B) : l.Pic;
            int pad = bend ? Pad : 0;
            float size = bend ? 256 : Atlas.Size;
            Quad(pic.Page, at.Times(FrameOf(l.P)), l.P.X0 - Art.O - pad, l.P.Y0 - Art.O - pad, pic.W, pic.H, tone, new(pic.X / size, pic.Y / size, pic.W / size, pic.H / size));
        }
    }

    /// <summary>Somebody without a card (story mode, D-204): (x, y) is the middle of the figure and where it is cut off, `s` units to a pixel; `t`: the moment of its show, below 0 it stands still. `up`: it breathes, in half pixels.</summary>
    public void Figure(Card c, float x, float y, float s, float t = -1, bool mirror = false, int up = 0) {
        var show = Art.Of(c).Show;
        const float U = Art.Unit;
        var limbs = Limbs(c);
        var all = t < 0 ? Pose.Rest : At(show, "all", t);
        var at = Mat.One.Move(x, y - 3 * s).Scale(mirror ? -1 : 1, 1).Move(all.X * U * s, all.Y * U * s).Turn(all.R).Scale(s * all.Sx, s * all.Sy * (1 + up / 2f / 48)).Move(-16 * U, -32 * U);
        if (show.Smear.Count > 0 && t > show.Hit - .13f && t < show.Hit + .05f) {
            Puppet(limbs, show, t - .05f, at, new(255, 255, 255, 46), show.Smear);
            Puppet(limbs, show, t - .025f, at, new(255, 255, 255, 87), show.Smear);
        }
        Puppet(limbs, show, Math.Max(0, t), at, White);
    }
    /// <summary>How long the character's show takes, in ms.</summary>
    public static int ShowMs(Card c) => Art.Of(c).Show.Ms;
    /// <summary>A card whose character is out, at the moment t (0 to 1) of its show; (cx, cy) is the card's middle. `behind` is drawn between the two.</summary>
    public void Alive(Card c, float cx, float cy, float z, float deg, float t, double a = 1, float drop = 6, Action? behind = null) {
        bool still = Calm || t is <= 0 or >= 1;
        Card(c, cx, cy, z, deg, a, empty: !still, drop: drop);
        behind?.Invoke();
        if (!still) Character(c, cx, cy, z, deg, t);
    }
    /// <summary>Only the character, for a card that lies there empty.</summary>
    public void Character(Card c, float cx, float cy, float z, float deg, float t) {
        var show = Art.Of(c).Show;
        var parts = Limbs(c);
        const float U = Art.Unit;
        float o = Out(t), size = 1 + (show.Pop - 1) * o, s = Px3 * z;
        var all = At(show, "all", t);
        var card = Mat.One.Move(cx, cy).Turn(deg).Scale(s, s).Move(-CardW / Px3 / 2 + Edge7 / Px3, -CardH / Px3 / 2 + Edge7 / Px3);
        Mat Place(float dx, float dy) => card.Move(dx + (16 + all.X) * U, dy + Art.FigRow + (32 + all.Y) * U).Turn(all.R).Scale(size * all.Sx, size * all.Sy).Move(-16 * U, -32 * U);
        // Its shadow falls on the card; it stands behind the ribbon with its name, and nothing of it hangs below.
        const float ribbon = 61.8f;
        var (lx, ly) = card.At(0, ribbon);
        var (rx, ry) = card.At(Art.CardW, ribbon);
        var (ux, uy) = card.At(0, 0);
        var (vx, vy) = card.At(Art.CardW, 0);
        float low = Math.Max(ly, ry);
        float left = Math.Min(lx, ux), top = Math.Min(uy, vy);
        Clip(new(left, top, Math.Max(rx, vx) - left, low - top));
        Puppet(parts, show, t, Place(3.5f * o, 3 * o), new(12, 6, 20, (byte)(115 * Math.Clamp(o, 0, 1))));
        Clip(new(-100, -100, W + 200, low + 100));
        if (show.Smear.Count > 0 && t > show.Hit - .13f && t < show.Hit + .05f) {
            Puppet(parts, show, t - .05f, Place(0, 0), new(255, 255, 255, 46), show.Smear);
            Puppet(parts, show, t - .025f, Place(0, 0), new(255, 255, 255, 87), show.Smear);
        }
        Puppet(parts, show, t, Place(0, 0), White);
        Unclip();
        if (MathF.Abs(deg) > 1) { // a card at an angle: the ribbon once more, in front
            var f = FaceOf(c, true, CardW * z * zoom * K);
            Quad(f.T, Mat.One.Move(cx, cy).Turn(deg).Scale(z, z), -CardW / 2 + 4, 192 - CardH / 2, CardW - 8, 28, White, new(4 / CardW, 192 / CardH, (CardW - 8) / CardW, 28 / CardH));
        }
    }
}
