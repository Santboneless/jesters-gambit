// The Sorcerer's own entrance (summon.tsx, D-075): the cards of all the beaten bosses fly in, circle faster and faster over a
// magic circle and melt into one card, and he steps out of it. And once more in the middle of a battle, when he rises for his
// second life. The night, the circle, the light and the lightning are painted on the Board; the cards are the game's own.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed class Summon : Cover {
    /// <summary>He has made his entrance; from then on he waits on the list (the browser's key).</summary>
    public const string SeenKey = "jg-wizard-seen";
    static readonly Color[] violet = ["#ffffff", "#e3d0ff", "#b18af0", "#7a4cff", "#442b74"], gold = ["#fffbe0", "#ffe27a", "#f2b632"];
    static readonly Color bright = "#cfd6ff", warm = "#ffe9a8";
    static readonly Card[] beaten = [.. Bosses.All.Where(b => !b.Secret).Select(Story.CardOf)];

    sealed class Spark { public float X, Y, Vx, Vy, Life, Max; public Color[] Ramp = violet; }
    readonly Boss boss;
    readonly Card card;
    /// <summary>His second life, over the table.</summary>
    readonly bool rises;
    /// <summary>The run that he ends, on the Road; without it he belongs to the story.</summary>
    readonly Run? run;
    /// <summary>In ms: the flash that brings him, his first step out of his card, his words, and the end. The sounds are made for the same times (tools/entrances.mjs).</summary>
    readonly double flash, steps, speaks, ends;
    readonly double[] strikes;
    readonly (float X, float Y, float P)[] stars = [.. Enumerable.Range(0, 90).Select(_ => (Random.Shared.NextSingle(), Random.Shared.NextSingle() * .8f, Random.Shared.NextSingle() * 6))];
    readonly List<Spark> sparks = [];
    readonly List<((float X, float Y)[] Points, double Born)> bolts = [];
    int[] night = [];
    int struck;
    bool here, out_, covered;

    public Summon(App app, Boss boss, bool rises = false, Run? run = null) : base(app) {
        (this.boss, this.rises, this.run, card) = (Theme.Dress(boss), rises, run, Story.CardOf(boss));
        (flash, steps, speaks, ends) = rises ? (750, 910, 1500, 4300) : (3300, 3720, 4900, double.MaxValue);
        strikes = rises ? [260, 560, 750, 780, 900] : [2100, 2650, 3000, 3200, 3300, 3330, 3420, 3600];
        Sound(rises ? "entrance/rise" : "entrance/wizard");
    }
    /// <summary>In the middle of a battle.</summary>
    public static void Rise(App app, Boss boss) { if (Wanted(app)) app.Lay(new Summon(app, boss, true)); }

    protected override bool Waits => !rises && T >= speaks;
    protected override void Go() {
        // The night has fallen: whatever page called him goes. The table stays, there the battle goes on.
        if (!rises && !covered && T >= 500) { covered = true; App.Under(run is null ? new Story(App) : new Meet(App, run)); }
        if (!out_ && T >= steps) {
            out_ = true;
            if (T < speaks) { App.Effects.Play(card, D.W / 2, D.H * .46f, Size, Ui.Now, "show"); App.Sound.Card(card, .5f, "show"); }
        }
        if (T >= ends) App.Uncover();
    }
    protected override void Skip() { if (rises) App.Uncover(); else if (Waits) Face(); else Jump(speaks); }
    void Face() { App.Save[SeenKey] = "1"; App.Go(new Meet(App, boss, null, run)); }
    float Size => rises ? 1.35f : 1.5f;

    /// <summary>So many cards fit on one ring. With more there is a second one inside it, which turns the other way (D-196: there are sixteen).</summary>
    const int Ring = 10;
    /// <summary>Where card i is: on a tilted ring that turns faster and faster and closes at the flash.</summary>
    (float X, float Y, float Depth, float Seen, float Z, float Deg) Orbit(int i, float t) {
        int n = beaten.Length;
        bool inside = i >= Ring;
        var (at, of, way, near) = inside ? (i - Ring, n - Ring, -1f, .5f) : (i, Math.Min(n, Ring), 1f, 1f);
        // The last one is there at the same time, however many there are.
        float start = 350 + i * Math.Min(130f, 1040f / Math.Max(1, n - 1)), inn = Smooth(start, start + 620, t), close = Smooth(flash - 850, flash - 40, t), turn = way * (at / (float)of * Tau + .0006f * t + 5.4f * MathF.Pow(Math.Clamp(t / (float)flash, 0, 1), 3.2f) * 2.2f);
        var (depth, along) = MathF.SinCos(turn);
        // On the inner ring they are a little smaller, and lie between those in front and those behind.
        float r = near * Math.Min(D.W * .4f, D.H * .46f) * (1 - close) * (2.6f - 1.6f * inn);
        return (D.W / 2 + along * r, D.H * .46f + depth * r * .42f - (1 - close) * 14, depth * near, inn, (inside ? .8f : 1) * .62f * (.82f + .24f * depth) * (1 - .55f * close), along * -9);
    }

    protected override void Picture() {
        float t = (float)T, dt = (float)Past / 1000, cx = D.W / 2, cy = D.H * .46f;
        if (Back.Fit(230)) night = Night(Back.W, Back.H);
        Sparks(t, dt);
        Paint(Back, t);
        using var _ = D.With(rises ? Math.Min(1, t / 200) * (1 - Smooth(ends - 200, ends, t)) : Math.Min(1, t / 500));
        Back.Show();
        if (!rises && t < flash) foreach (var (o, i) in Enumerable.Range(0, beaten.Length).Select(i => (Orbit(i, t), i)).OrderBy(x => x.Item1.Depth)) {
            if (o.Seen <= 0) continue;
            D.Card(beaten[i], o.X, o.Y, o.Z, o.Deg, o.Seen);
            D.Shine(beaten[i], o.X, o.Y, o.Z, o.Deg, 1.6f * Smooth(flash - 700, flash, t));
        }
        if (t < flash) return;
        D.Glow(cx, cy, CardW * Size * 1.15f, CardH * Size * .95f, violet[3].At(.9));
        D.Fill(Box.Mid(cx, cy, CardW * Size + 4, CardH * Size + 4), violet[2]);
        D.Alive(card, cx, cy, Size, 0, (float)((t - steps) / ShowMs(card)), drop: 0, behind: () => App.Particles.Show(true));
        App.Particles.Show(false);
        float white = (t - (float)flash) / 700;
        if (white < 1) D.Fill(0, 0, D.W, D.H, White.At(white < .25f ? 1 - white : .75f * (1 - (white - .25f) / .75f)));

        string title = rises ? $"{(boss.She ? "She" : "He")} rises again!" : boss.Name;
        float y = D.H * .95f - 170;
        Slam(title, cx, y + 34, 68, gold[1], violet[4], 0, 4, t - flash - (rises ? 150 : 500), rises ? 30 : 60, 400, 1.9f, 26);
        if (t < speaks) return;
        string quote = rises ? boss.Rise ?? "Enough! From now on no hand stays where it was dealt, and every blow lands harder." : boss.Lines["greet"][0];
        using (D.With(Math.Min(1, (t - (float)speaks) / 500))) y += 78 + D.Para(quote, cx - 310, y + 78, 620, 24, "#f1e6ff", 1.2f, .5f);
        if (rises) return;
        var face = boss.She ? "Face her" : "Face him";
        float wide = Ui.Wide(face) + 20;
        if (Ui.Button("face", new(cx - wide / 2, Math.Min(y + 10, D.H - 54), wide, 44), face, Desktop.Look.Gold)) App.Then(Face);
        Ui.First("face");
    }

    /// <summary>The night, lighter in the middle, in dithered steps; the table shines through a little when he rises.</summary>
    int[] Night(int w, int h) {
        (float At, Color C)[] stops = rises ? [(0, new(66, 38, 122, 242)), (.6f, new(12, 6, 28, 240)), (1, new(12, 6, 28, 240))] : [(0, "#2a1850"), (.46f, "#120a26"), (1, "#07040f")];
        var px = new int[w * h];
        const int Tones = 24;
        var tones = Enumerable.Range(0, Tones + 1).Select(i => { float k = i / (float)Tones; int s = k < stops[1].At ? 0 : 1; return Board.Int(stops[s].C.Mix(stops[s + 1].C, (k - stops[s].At) / (stops[s + 1].At - stops[s].At))); }).ToArray();
        float cx = w / 2f, cy = h * .46f, far = MathF.Sqrt(cx * cx + (h - cy) * (h - cy));
        ReadOnlySpan<float> dither = [0, .5f, .75f, .25f];
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) px[y * w + x] = tones[Math.Min(Tones, (int)(MathF.Sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) / far * Tones + dither[(x & 1) + 2 * (y & 1)]))];
        return px;
    }
    void Sparks(float t, float dt) {
        float w = Back.W, h = Back.H, cell = Back.Cell, wide = Math.Min(w * .36f, h * .42f);
        void One(float x, float y, float vx, float vy, float max, Color[] ramp) => sparks.Add(new() { X = x, Y = y, Vx = vx, Vy = vy, Max = max, Ramp = ramp });
        for (int n = Beats(); n > 0; n--) {
            if (!rises && t < flash) for (int i = 0; i < beaten.Length; i++) if (Orbit(i, t) is { Seen: > .1f } o && Rnd(0, 1) < .55f) One(o.X / cell, o.Y / cell + Rnd(-10, 14), Rnd(-14, 14), Rnd(-6, 26), Rnd(.35f, .8f), Rnd(0, 1) < .3f ? gold : violet);
            // Light is drawn up out of the circle the whole time.
            if (t > flash * .35 && Rnd(0, 1) < .7f) { var (s, c) = MathF.SinCos(Rnd(0, Tau)); One(w / 2 + c * wide, h * .64f + s * wide * .3f, -c * 10, Rnd(-60, -25), Rnd(.6f, 1.3f), Rnd(0, 1) < .25f ? gold : violet); }
        }
        if (!here && t >= flash) {
            here = true;
            for (int i = 0; i < 170; i++) { var (s, c) = MathF.SinCos(Rnd(0, Tau)); float v = Rnd(40, 260); One(w / 2, h * .46f, c * v, s * v * .75f, Rnd(.5f, 1.4f), i % 3 > 0 ? violet : gold); }
        }
        // Lightning, into the circle and then into him; what was skipped doesn't strike any more.
        for (; struck < strikes.Length && t >= strikes[struck]; struck++) if (t - strikes[struck] < 200) {
            bool hot = t >= flash - 10;
            float x0 = w * (hot ? Rnd(.3f, .7f) : Rnd(.12f, .88f)), x1 = w / 2 + (hot ? 0 : Rnd(-.2f, .2f) * w), y1 = h * (hot ? .46f : .64f);
            bolts.Add(([.. Enumerable.Range(0, 12).Select(i => (x0 + (x1 - x0) * i / 11 + (i is > 0 and < 11 ? Rnd(-9, 9) : 0), y1 * i / 11))], t));
            for (int i = 0; i < 14; i++) One(x1, y1, Rnd(-90, 90), Rnd(-110, 10), Rnd(.3f, .7f), violet);
        }
        bolts.RemoveAll(b => t - b.Born >= 190);
        sparks.RemoveAll(s => (s.Life += dt) >= s.Max);
        foreach (var s in sparks) (s.X, s.Y, s.Vx, s.Vy) = (s.X + s.Vx * dt, s.Y + s.Vy * dt, s.Vx * (1 - 1.6f * dt), s.Vy * (1 - 1.2f * dt));
    }
    void Paint(Board g, float t) {
        float w = g.W, h = g.H, cx = MathF.Round(w / 2), cy = MathF.Round(h * .46f), floor = MathF.Round(h * .64f), at = (float)flash;
        night.CopyTo(g.Px, 0);
        foreach (var (x, y, p) in stars) g.Dot(x * w, y * h, 1, (p > 5 ? warm : bright).At(.25 + .6 * Math.Abs(Math.Sin(t / 700 + p))));
        // A column of light from the circle to the sky
        float beam = Smooth(at - 700, at, t) * (1 - Smooth(at + 500, at + 1500, t)) + .2f * Smooth(at, at + 800, t);
        if (beam > .01f) for (int k = 0; k < 5; k++) { float half = MathF.Round(w * .2f * (1 - k / 5.5f) * (.92f + .08f * MathF.Sin(t / 60 + k))); g.Fill(cx - half, 0, half * 2, floor, violet[k > 2 ? 1 : 3].At(beam * .16)); }
        // The magic circle on the floor: rings, a six-pointed star and signs that turn
        float grow = rises ? Smooth(80, 600, t) : Smooth(900, 2300, t);
        if (grow > 0) {
            const float flat = .3f;
            float r = Math.Min(w * .36f, h * .42f) * grow, turn = t / 1500 + 2.5f * MathF.Pow(Math.Clamp(t / at, 0, 1), 3);
            (float X, float Y) On(float a, float far) => (cx + MathF.Cos(a) * far, floor + MathF.Sin(a) * far * flat);
            void Round(float far, int size, Color c) { int n = (int)MathF.Ceiling(far * 7); for (int i = 0; i < n; i++) { var (x, y) = On(i / (float)n * Tau, far); g.Dot(x, y, size, c); } }
            Round(r, 2, violet[(int)(t / 90) % 5 == 0 ? 1 : 2]);
            Round(r * .86f, 1, violet[3]);
            Round(r * .44f, 1, violet[2]);
            for (int i = 0; i < 6; i++) { float a = turn + i / 2 * Tau / 3 + i % 2 * MathF.PI; var (p, q) = (On(a, r * .86f), On(a + Tau / 3, r * .86f)); g.Line(p.X, p.Y, q.X, q.Y, 1, gold[1]); }
            for (int i = 0; i < 12; i++) { var (x, y) = On(-turn * .7f + i / 12f * Tau, r * .93f); g.Dot(x - 1, y - 1, 2, violet[1]); if (i % 2 == 1) g.Dot(x, y - 3, 1, violet[1]); else g.Dot(x + 2, y, 1, violet[1]); }
        }
        foreach (var s in sparks) { float k = s.Life / s.Max; g.Dot(s.X, s.Y, k < .35f ? 2 : 1, s.Ramp[Math.Min(s.Ramp.Length - 1, (int)(k * s.Ramp.Length))]); }
        // A wide violet line with a white core
        foreach (var (points, born) in bolts) {
            float k = (t - (float)born) / 190;
            for (int pass = 0; pass < 2; pass++) for (int i = 1; i < points.Length; i++) g.Line(points[i - 1].X, points[i - 1].Y, points[i].X, points[i].Y, pass == 0 ? 3 : 1, pass == 0 ? violet[3].At(.7 * (1 - k)) : White.At(1 - k * .6));
        }
        // The shock that runs out from the flash
        foreach (int lag in (ReadOnlySpan<int>)[0, 160]) { float k = (t - at - lag) / 620; if (k is > 0 and < 1) g.Ring(cx, cy, w * .62f * MathF.Sqrt(k), 2, (lag > 0 ? violet[2] : White).At(1 - k), .6f); }
    }
}
