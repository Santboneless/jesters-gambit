// The pictures of the story book (art/placeart.ts, D-205): the place in two layers, whoever stands there (the figures move as on their
// cards), and what moves in the air. And somebody without a card, out of the dark (art/LivingFigure.tsx). What moves how: BookPlan.cs
// in the engine; which picture shows what: Art.Book. Everything is painted on a sheet of its own first, whole pixels to a cell.
namespace JestersGambit.Desktop;
using Engine;
using static Sdl;

/// <summary>`T`: seconds since the picture came up; `Come`: how far its layers have come together, 0 to 1; `Act`: how far the boss's own move is, below 0: he stands still.</summary>
public readonly record struct Moment(double T, float Come = 1, float Act = -1);

public sealed unsafe partial class Draw {
    // ---- sheets -----------------------------------------------------------------------------------------
    readonly Dictionary<string, Picture> canvases = [];
    /// <summary>A sheet `w` x `h` cells large, `scale` pixels to a cell, painted now: within `paint` a unit is a cell. The same name is the same sheet again.</summary>
    public Picture Canvas(string name, int w, int h, int scale, Action paint) {
        if (!canvases.TryGetValue(name, out var c) || c.W != w * scale || c.H != h * scale) {
            if (c is not null) SDL_DestroyTexture(c.T);
            var t = SDL_CreateTexture(R, Rgba, 2, w * scale, h * scale);
            SDL_SetTextureBlendMode(t, 1);
            SDL_SetTextureScaleMode(t, 0);
            canvases[name] = c = new(t, w * scale, h * scale);
        }
        var (K0, a0, z0, dx, dy) = (K, alpha, zoom, Dx, Dy);
        (K, alpha, zoom, Dx, Dy) = (scale, 1, 1, 0, 0);
        SDL_SetRenderTarget(R, c.T);
        SDL_SetRenderDrawColor(R, 0, 0, 0, 0);
        SDL_RenderClear(R);
        paint();
        SDL_SetRenderTarget(R, 0);
        (K, alpha, zoom, Dx, Dy) = (K0, a0, z0, dx, dy);
        return c;
    }
    /// <summary>What was painted last on this sheet; null: nothing, or it is gone.</summary>
    public Picture? Sheet(string name) => canvases.GetValueOrDefault(name);
    /// <summary>Sheets whose names begin like this are not needed any more.</summary>
    public void Drop(string names) { foreach (var n in canvases.Keys.Where(n => n.StartsWith(names, StringComparison.Ordinal)).ToArray()) { SDL_DestroyTexture(canvases[n].T); canvases.Remove(n); } }
    public void Drop(Picture? p) { if (p is not null) SDL_DestroyTexture(p.T); }
    /// <summary>A part of a picture on whole pixels of the window; made smaller than it is, it is smoothed.</summary>
    public void Piece(Picture p, Rect from, Box b, double a = 1, Color? tone = null, double turn = 0) {
        Tone(p.T, a, tone);
        int mode = b.W * zoom * K < from.W * .98f ? 1 : 0, was;
        SDL_GetTextureScaleMode(p.T, &was);
        if (was != mode) { SDL_RenderFlush(R); SDL_SetTextureScaleMode(p.T, mode); }
        var d = turn == 0 ? Snap(b.X, b.Y, b.W, b.H) : new RectF(Sx(b.X), Sy(b.Y), b.W * zoom * K, b.H * zoom * K);
        if (turn == 0) SDL_RenderCopyF(R, p.T, &from, &d); else SDL_RenderCopyExF(R, p.T, &from, &d, turn, null, 0);
    }
    public void Piece(Picture p, Box b, double a = 1, Color? tone = null, double turn = 0) => Piece(p, new(0, 0, p.W, p.H), b, a, tone, turn);
    /// <summary>So many units to a pixel of a picture that every one of them is as large as the others in this window.</summary>
    public float Even(float units) => Math.Max(1, MathF.Floor(units * K + .01f)) / K;

    // ---- a place ----------------------------------------------------------------------------------------
    static Album Pictures => Art.Book(Art.Worn.Look).Result; // (a hundredth of a second, if nobody has asked for them before)
    readonly Dictionary<string, Picture> layers = [];
    readonly Dictionary<string, Picture> stills = [];
    void ForgetPlaces(bool lost) {
        if (!lost) foreach (var p in layers.Values.Concat(stills.Values).Concat(canvases.Values)) SDL_DestroyTexture(p.T);
        layers.Clear(); stills.Clear(); canvases.Clear();
    }
    static readonly BookPlace nowhere = new((68, 96), "", [], []);
    static BookPlace At(string id) => Pictures.Places.GetValueOrDefault(id) ?? nowhere;
    static bool IsBoss(string id) => Bosses.All.Any(b => b.Id == id);
    /// <summary>Whose place it is; null: nobody's.</summary>
    public static Card? BossAt(string id) => IsBoss(id) ? Story.CardOf(Bosses.ById(id)) : null;
    /// <summary>The middle of whoever stands there, and the row where he is cut off.</summary>
    public static (float X, float Y) StandOf(string id) => At(id).Stand ?? (68, 96);
    public static string AirOf(string id) => At(id).Air;
    static Card Who(string who) => int.TryParse(who, out int rank) ? Engine.Card.Number(BookPlan.SuitOf(Art.Worn.Look, rank), rank) : Story.CardOf(Bosses.ById(who));

    Picture? Layer(string name) => layers.TryGetValue(name, out var p) ? p : Pictures.Pictures.TryGetValue(name, out var px) ? layers[name] = Texture(px) : null;
    /// <summary>A layer that is still on its way from the side: what is missing at the edge is its last column again.</summary>
    void Shifted(Picture? p, float dx) {
        if (p is null) return;
        var (w, h) = (BookPlan.PicW, BookPlan.PicH);
        Piece(p, new Box(dx, 0, w, h));
        if (dx > 0) Piece(p, new Rect(0, 0, 1, h), new(0, 0, dx, h));
        if (dx < 0) Piece(p, new Rect(w - 1, 0, 1, h), new(w + dx, 0, -dx, h));
    }
    void Motes(string air, double t, bool near) {
        for (int i = 0; i < BookPlan.Many(air); i++) {
            var m = BookPlan.Mote(air, i, t);
            if (m.Near == near && m.A > .02) Fill(m.X, m.Y, m.W, m.H, ((Color)m.C).At(Math.Min(1, m.A)));
        }
    }
    static readonly (float Far, float A)[] rings = [(1, .07f), (.68f, .09f), (.38f, .13f)];
    void Lamps(BookPlace place, double t) {
        if (place.Lights.Length == 0) return;
        SDL_SetRenderDrawBlendMode(R, 2); // light is added
        for (int i = 0; i < place.Lights.Length; i++) {
            var (x, y, r) = place.Lights[i];
            float k = (float)BookPlan.Glow(i, t);
            foreach (var (far, a) in rings) {
                float q = r * far * (.9f + .12f * k);
                for (int j = (int)MathF.Ceiling(-q); j <= q; j++) { float w = MathF.Round(MathF.Sqrt(Math.Max(0, q * q - j * j))); Fill(MathF.Round(x) - w, MathF.Round(y) + j, 2 * w, 1, ((Color)"#ffb347").At(a * k)); }
            }
        }
        SDL_SetRenderDrawBlendMode(R, 1);
    }
    static float Half(float d, float come) => MathF.Round(d * (1 - come) * 2) / 2;
    /// <summary>Everything behind the boss, a unit to a pixel; it begins at 0, 0.</summary>
    public void Behind(string id, Moment now) {
        var place = At(id);
        if (Layer(id + "/back") is { } back) Shifted(back, Half(BookPlan.DeepBack, now.Come)); else Fill(0, 0, BookPlan.PicW, BookPlan.PicH, "#241b2c");
        Motes(place.Air, now.T, false);
        for (int i = 0; i < place.Cast.Length; i++) { var (who, x, y, mirror) = place.Cast[i]; Figure(Who(who), x + Half(BookPlan.DeepCast, now.Come), y, 1, mirror: mirror, up: BookPlan.Breath(i + 1, now.T)); }
        Lamps(place, now.T);
    }
    public void Before(string id, Moment now) { Shifted(Layer(id + "/front"), Half(BookPlan.DeepFront, now.Come)); Motes(At(id).Air, now.T, true); }
    /// <summary>The whole picture, and nothing beside it.</summary>
    public void PlaceOf(string id, Moment now) {
        Clip(new(0, 0, BookPlan.PicW, BookPlan.PicH));
        Behind(id, now);
        if (BossAt(id) is { } boss) { var (x, y) = StandOf(id); Figure(boss, x, y, 1, now.Act, up: BookPlan.Breath(0, now.T)); }
        Before(id, now);
        Unclip();
    }

    /// <summary>It may reach so far out of the picture, at the top and at both sides.</summary>
    const int OverX = 24, OverY = 34;
    (string, float, double, float, bool) scene;
    /// <summary>A boss at its place, larger than the frame if it has to (meetplace.tsx). (x, y): the upper left corner of the picture, `z` units to a pixel; `ms`: the time; `him`: it is there.</summary>
    public void Scene(string id, Card boss, float x, float y, float z, double ms, float act = -1, bool him = true, Color? line = null) {
        double t = 2 + (Calm ? 0 : Math.Floor(ms / BookPlan.Idle) * BookPlan.Idle / 1000);
        bool acts = act is > 0 and < 1 && !Calm;
        var (w, h) = (BookPlan.PicW, BookPlan.PicH);
        // As long as nothing has moved it is the same picture.
        var key = (id, z * K, t, acts ? act : -1, him);
        var sheet = key == scene && Sheet("scene") is { } same ? same : Canvas("scene", w + 2 * OverX, h + OverY, Math.Max(1, (int)MathF.Round(z * K)), () => {
            (Dx, Dy) = (OverX, OverY);
            var now = new Moment(t);
            Clip(new(0, 0, w, h));
            Behind(id, now);
            Unclip();
            var (sx, sy) = StandOf(id);
            if (him) Figure(boss, sx, sy, 1, acts ? act : -1, up: acts || Calm ? 0 : BookPlan.Breath(0, t));
            Clip(new(0, 0, w, h));
            Before(id, now);
            Unclip();
        });
        scene = key;
        Fill(new Box(x, y, w * z, h * z).Grow(line is null ? z : 3), line ?? Ink);
        Piece(sheet, new Box(x - OverX * z, y - OverY * z, (w + 2 * OverX) * z, (h + OverY) * z));
    }
    /// <summary>Where its card would lie in that scene: the entrance ends there, and what flies about starts there.</summary>
    public static (float X, float Y, float Z) CardIn(string id, Card boss, float x, float y, float z) {
        var (sx, sy) = StandOf(id);
        float k = 1 / Art.Of(boss).Show.Pop;
        return (x + sx * z, y + (sy - 3 - 29 * k) * z, z * k / Dot);
    }

    /// <summary>A picture that stands still.</summary>
    Picture Still(string id) {
        if (stills.TryGetValue(id, out var known)) return known;
        var (w, h) = (BookPlan.PicW, BookPlan.PicH);
        var px = new int[w * h];
        void Over(string name) { if (Pictures.Pictures.TryGetValue(name, out var p)) for (int i = 0; i < px.Length; i++) if (p.Px[i] != 0) px[i] = p.Px[i]; }
        void Stands(Card c, float x, float y, bool mirror) {
            foreach (var l in Limbs(c)) if (!l.P.Alt) for (int j = 0; j < l.Px.H; j++) for (int i = 0; i < l.P.W; i++) {
                int v = l.Px.Px[j * l.P.W + i], at = i + l.P.X0 - 45, tx = (int)MathF.Round(x) + (mirror ? -1 - at : at), ty = (int)MathF.Round(y) + j + l.P.Y0 - 72;
                if (v != 0 && tx >= 0 && ty >= 0 && tx < w && ty < h) px[ty * w + tx] = v;
            }
        }
        Array.Fill(px, Board.Int("#241b2c"));
        Over(id + "/back");
        foreach (var (who, x, y, mirror) in At(id).Cast) Stands(Who(who), x, y, mirror);
        if (BossAt(id) is { } boss) { var (x, y) = StandOf(id); Stands(boss, x, y, false); }
        Over(id + "/front");
        return stills[id] = Texture(new(w, h, px));
    }
    /// <summary>A small window on a place: `w` x `h` of its pixels, the head of whoever stands there, or the middle.</summary>
    public void Window(string id, Box b, int w, int h) {
        var (x, y) = IsBoss(id) ? StandOf(id) : (BookPlan.PicW / 2, BookPlan.PicH / 2 + 36);
        static int Keep(float v, float half, int all) => (int)MathF.Round(Math.Min(all - half, Math.Max(half, v)) - half);
        Piece(Still(id), new Rect(Keep(x, w / 2f, BookPlan.PicW), Keep(y - 36, h / 2f, BookPlan.PicH), w, h), b);
    }
    /// <summary>A place that nobody has seen yet: its window is shut.</summary>
    public void Shutter(Box b, int w, int h) {
        var name = $"shut {w} {h}";
        if (!stills.TryGetValue(name, out var p)) stills[name] = p = Texture(BookArt.Shutter(Art.Worn.Look, w, h).Pixels);
        Piece(p, b);
    }

    // ---- somebody without a card --------------------------------------------------------------------------
    /// <summary>Units to a pixel at zoom 1: as large as on a card of the browser version.</summary>
    const float Dot = 3.125f;
    /// <summary>How high the place of a card is at zoom 1.</summary>
    public const float FigureHigh = 70 * Dot;
    /// <summary>Room around it, in pixels.</summary>
    const int Side = 76, Up = 72, Fade = 11, LivingW = 48 + 2 * Side, LivingH = Up + 70 + 6;
    static readonly int[] dots = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    /// <summary>
    /// A boss that comes out of the dark, as large as it is when it has left its card, whose middle would be (cx, cy): what is below is
    /// lost in dots. `t`: the moment of its show, 0 to 1, or it stands and breathes. `most`: the largest zoom it will have. `tone`: over its colours.
    /// </summary>
    public void Living(Card c, float cx, float cy, float z, float most, float t, double ms, double a = 1, Color? tone = null, float deg = 0) {
        float pop = Art.Of(c).Show.Pop, cut = Up + 16 + 48 + 3 * pop, u = Dot * z;
        bool acts = t is > 0 and < 1 && !Calm;
        var sheet = Canvas("living", LivingW, LivingH, Math.Max(1, (int)MathF.Round(Dot * most * K)), () => {
            Figure(c, Side + 24, cut, pop, acts ? t : -1, up: acts || Calm ? 0 : BookPlan.Breath(0, ms / 1000));
            SDL_SetRenderDrawBlendMode(R, 0); // rubbed out
            int low = (int)MathF.Round(cut);
            for (int y = 0; y < Fade; y++) for (int x = 0; x < LivingW; x++) if (dots[(y & 3) * 4 + (x & 3)] < (y + 1f) / Fade * 17) Fill(x, low - Fade + y, 1, 1, default);
            Fill(0, low, LivingW, LivingH, default);
            SDL_SetRenderDrawBlendMode(R, 1);
        });
        Piece(sheet, new Box(cx - LivingW / 2f * u, cy - (35 + Up) * u, LivingW * u, LivingH * u), a, tone, deg);
    }
}
