// Choosing a boss (bossentrance.tsx, D-086, D-205). Entrance: somebody comes up out of the dark, nothing but a shadow, trembles, and a
// flash shows who it is: no card around it. It shows what it can do, says its name and its greeting, and goes to its place on
// its page. Versus: you against the boss, before the cards are dealt. What stands round them goes with the theme (Scenery) and is painted on the Board: stone, fire and a torn
// banner, or brass, gears and steam (D-121). Characters and cards are the game's own.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed class Entrance : Cover {
    public override string? Mood => "boss-calm";
    /// <summary>In ms. The sounds are made for the same times (tools/entrances.mjs).</summary>
    const int Arrive = 400, Burst = 860, Name = 1060, Heading = 1420, Greeting = 1560;
    /// <summary>The boss has been here before: out of its window, a bang, a name.</summary>
    const int ShortBurst = 330, ShortName = 300, ShortHeading = 440, ShortOut = 720, ShortEnd = 1000;
    /// <summary>The flash falls into the first moments of its show.</summary>
    const int Lead = 130;
    /// <summary>The bosses that have made their entrance: next time it is a short one (the browser's key).</summary>
    const string MetKey = Anew.Met;
    /// <summary>Whom you have faced on the versus screen since you came to the story: a rematch goes straight to the table.</summary>
    static readonly HashSet<string> faced = [];
    public static void Leave() => faced.Clear();

    // ---- the ways in ----------------------------------------------------------------------------------
    /// <summary>To a boss's page (on the way: Story.Meet, where the book may come first). `from`: the middle and the zoom of the picture that was chosen, for one that has been here before.</summary>
    public static void Choose(App app, Boss boss, (float X, float Y, float Z)? from = null) {
        bool plays = Wanted(app);
        if (boss.Secret && !app.Save.LastCame) {
            if (plays) { app.Lay(new Summon(app, boss)); return; }
            app.Save.LastCame = true;
            Story.Meet(app, boss);
            return;
        }
        if (boss.Secret || !plays) { app.Go(new Meet(app, boss)); return; }
        string[] met = (app.Save[MetKey] ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries);
        bool known = met.Contains(boss.Id);
        app.Lay(new Entrance(app, boss, from, known));
        if (!known) app.Save[MetKey] = string.Join(' ', met.Append(boss.Id));
    }
    /// <summary>The next boss of the Road, as the run stands: it enters like one of the story; the last one comes out of the cards of all the others.</summary>
    public static void Choose(App app, Run run) {
        var boss = run.Boss!;
        if (!Wanted(app)) { app.Go(new Meet(app, run)); return; }
        if (boss.Secret) { app.Lay(new Summon(app, boss, run: run)); return; }
        string[] met = (app.Save[MetKey] ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries);
        bool known = met.Contains(boss.Id);
        app.Lay(new Entrance(app, boss, null, known, run));
        if (!known) app.Save[MetKey] = string.Join(' ', met.Append(boss.Id));
    }
    /// <summary>To the table of the Road; every fight there begins with you against the boss.</summary>
    public static void Fight(App app, Run run) { if (Wanted(app)) app.Lay(new Versus(app, run.Boss!, run)); else app.Go(RoadWay.TableOf(app)); }
    /// <summary>To the table.</summary>
    public static void Fight(App app, Boss boss) {
        if (Wanted(app) && faced.Add(boss.Id)) app.Lay(new Versus(app, boss)); else Meet.Fight(app, boss);
    }

    public Boss Boss { get; }
    /// <summary>What it says; its page says the same.</summary>
    public string Line { get; }
    /// <summary>It has been here before, and says nothing.</summary>
    public bool Short { get; }
    readonly Card card;
    readonly Tint tint;
    readonly Scenery scene = Scenery.Worn;
    readonly (float X, float Y, float Z)? from;
    readonly double burst, leaves, ends;
    readonly Crumbs behind = new(), before = new();
    readonly Run? run;
    Meet? page;
    int[] wall = [];
    bool shown, burned;

    Entrance(App app, Boss boss, (float X, float Y, float Z)? from, bool known, Run? run = null) : base(app) {
        boss = Theme.Dress(boss);
        (Boss, Short, this.from, this.run) = (boss, known, from, run);
        var greet = boss.Lines["greet"];
        Line = greet[Random.Shared.Next(greet.Length)];
        card = Story.CardOf(boss);
        tint = Scenery.Of(card);
        burst = known ? ShortBurst : Burst;
        // The show has to be over before it goes to its place on the page.
        leaves = known ? ShortOut : Burst - Lead + ShowMs(card) * .97;
        ends = known ? ShortEnd : leaves + 380;
        if (known) { Sound("entrance/short"); return; }
        Sound("entrance/boss");
        int n = Math.Min(12, boss.Name.Length);
        while (n > 1 && !app.Sound.Knows($"entrance/name/{n}")) n--;
        if (n > 1) Sound($"entrance/name/{n}", Name);
    }

    /// <summary>As big as the window allows, with room above it for the leap and below for the name.</summary>
    (float X, float Y, float Z) Middle => (D.W / 2, D.H * .455f, Math.Min(D.H * .51f, D.W * .78f) / FigureHigh);

    protected override void Go() {
        if (page is null && T >= (Short ? 150 : Arrive)) App.Under(page = new Meet(App, run?.Boss ?? Boss, this, run));
        if (!Short && !shown && T >= Burst - Lead) {
            shown = true;
            var (x, y, z) = Middle;
            App.Effects.Play(card, x, y, z, Ui.Now, "show");
            App.Sound.Card(card, .5f, "show");
        }
        if (T >= ends) Done();
    }
    protected override void Skip() {
        if (page is null) App.Under(page = new Meet(App, run?.Boss ?? Boss, this, run));
        Done();
    }
    void Done() { App.Uncover(); page!.Landed(); }

    protected override void Picture() {
        float t = (float)T, dt = (float)Past / 1000;
        var mid = Middle;
        bool fresh = Back.Fit(200);
        Front.Fit(200);
        float cell = Back.Cell, w = Back.W, h = Back.H, cx = mid.X / cell, cy = mid.Y / cell;
        if (fresh) wall = scene.Wall(Back.W, Back.H, tint, cx, cy, .9f);
        // The long one comes up from below, out of the dark, and trembles until the flash; the short one leaps from its window. At the end it goes to its place on the page.
        var goal = page?.CardAt ?? mid;
        (float X, float Y, float Z) src = Short && from is { } window ? window : (mid.X, mid.Y + D.H * .5f, mid.Z * .86f);
        var lands = mid;
        if (Short) { float known = page is null ? 0 : Smooth(150, ShortBurst, t); lands = (Lerp(mid.X, goal.X, known), Lerp(mid.Y, goal.Y, known), Lerp(src.Z, goal.Z, known)); }
        float k = Smooth(0, Short ? ShortBurst : Arrive, t), hop = Short ? MathF.Sin(k * MathF.PI) : 0;
        float x = Lerp(src.X, lands.X, k), y = Lerp(src.Y, lands.Y, k) - hop * D.H * .07f, z = Lerp(src.Z, lands.Z, k) * (1 + .12f * hop);
        float heat = !Short && t < Burst ? Smooth(Arrive, Burst, t) : 0, deg = heat > 0 ? Rnd(-1.6f, 1.6f) * heat : 0;
        if (heat > 0) { float a = 2 + 9 * heat; x += Rnd(-a, a); y += Rnd(-a, a); z *= 1 + .1f * heat; }
        if (t >= burst) z *= 1 + .14f * Math.Clamp(1 - (t - (float)burst) / 240, 0, 1);
        if (!Short) { float home = Smooth(leaves, ends - 30, t); (x, y, z) = (Lerp(x, goal.X, home), Lerp(y, goal.Y, home), Lerp(z, goal.Z, home)); }

        // Behind it: the wall, the banner that falls down at the burst or the gears, light, fire or steam.
        float seen = Smooth(0, Short ? 140 : Arrive - 40, t) * (1 - (Short ? Smooth(ShortOut - 100, ends, t) : Smooth(leaves, ends - 60, t))), open = Smooth(burst - 20, burst + 360, t), r = Math.Min(w * .4f, h * .33f);
        wall.CopyTo(Back.Px, 0);
        scene.Behind(Back, t, tint, cx, cy, r, open, heat);
        Scenery.Rays(Back, cx, cy, t, tint, Short ? .8f * open : .75f * heat * heat + .85f * open);
        for (int n = Beats(); n > 0; n--) {
            if (t > 60 && t < leaves) scene.Air(behind, w, h, t);
            // It draws light in before it bursts.
            if (heat > .1f) for (int i = 0; i < 3; i++) { float a = Rnd(0, Tau), far = r * Rnd(1, 1.9f); behind.Add(new() { X = cx + MathF.Cos(a) * far, Y = cy + MathF.Sin(a) * far, Vx = -MathF.Cos(a) * far * 2.6f, Vy = -MathF.Sin(a) * far * 2.6f, Drag = 0, Max = .34f, Ramp = [White, tint.Light, tint.Main], Size = 2 }); }
            if (t < Arrive) for (int i = 0; i < 3; i++) before.Add(new() { X = x / cell + Rnd(-6, 6), Y = y / cell + Rnd(-8, 8), Vx = Rnd(-12, 12), Vy = Rnd(-10, 26), Max = Rnd(.25f, .5f), Ramp = [White, tint.Light, tint.Main, tint.Dark], Size = 2 });
        }
        behind.Paint(Back);
        using (D.With(seen)) Back.Show();

        // The burst
        if (!burned && t >= burst) { burned = true; scene.Burst(before, behind, Short ? x / cell : cx, Short ? y / cell : cy, Short ? 12 : 38, Math.Min(w, h) * (Short ? .9f : 1.5f), tint); }
        if (!Short && t >= Arrive) App.Particles.Show(true);
        // Before the flash only its shadow is there.
        D.Living(card, x, y, z, mid.Z, Short ? 0 : (t - (Burst - Lead)) / ShowMs(card), Ui.Now, deg: deg, tone: !Short && t < Burst ? (Color)"#000000" : (Color?)null);
        Front.Clear();
        scene.Shock(Front, Short ? lands.X / cell : cx, Short ? lands.Y / cell : cy, (t - (float)burst) / (Short ? 420 : 620), MathF.Sqrt(w * w + h * h) * (Short ? .4f : .62f));
        before.Paint(Front);
        Front.Show();
        if (!Short) D.Fill(0, 0, D.W, D.H, White.At(t < Burst - 40 ? 0 : t < Burst + 50 ? .95 : t < Burst + 110 ? .55 : t < Burst + 170 ? .22 : 0));
        App.Particles.Show(false);
        behind.Move(dt);
        before.Move(dt);
        Words(t);
    }

    /// <summary>Over the character's own effects, so that the name can always be read.</summary>
    void Words(float t) {
        float gone = (float)Math.Clamp((t - (leaves - (Short ? 40 : 60))) / 140, 0, 1), y = (Short ? D.H * .4f : Math.Min(D.H * .69f, D.H - Math.Min(D.H * .15f, 132) - 146)) + 24 * gone; // on a low window higher up: under the name there is room for the title and a greeting of two lines
        if (gone >= 1) return;
        using var _ = D.With(1 - gone);
        float size = Math.Min(Math.Min(D.H * .15f, 132), (D.W - 32) / (Math.Max(5, Boss.Name.Length) * .6f)), cx = D.W / 2;
        Slam(Boss.Name, cx, y + size / 2, size, scene.Name, tint.Dark, size * .06f, size * .06f, t - (Short ? ShortName : Name), Short ? 16 : 34, Short ? 160 : 260, 3.2f, size / 2);
        y += size + 6;
        float since = t - (Short ? ShortHeading : Heading);
        if (since < 0) return;
        // Its sign, unrolled in four steps.
        float s = Math.Clamp(D.H * .032f, 20, 30), tall = MathF.Round(s * 1.15f + 16), full = D.Width(Boss.Title, s) + scene.Margin, wide = full * Math.Max(.05f, Math.Min(1, MathF.Ceiling(since / 50) / 4));
        scene.Sign(D, new(cx - wide / 2, y, wide, tall), tint.Dark);
        if (wide == full) D.Text(Boss.Title, cx, y + tall / 2, s, scene.Letters, .5f);
        y += tall + 6;
        since = t - Greeting;
        if (Short || since < 0) return;
        s = Math.Clamp(D.H * .028f, 18, 24);
        float room = Math.Min(640, D.W - 24) - 38, w = Math.Min(room, D.Width(Line, s)) + 38, h = D.Height(Line, s, room, 1.3f) + 21, pop = Math.Min(1, since / 160);
        using var __ = D.With(pop, .9f + .1f * pop, cx, y + h / 2);
        D.Sheet(new(cx - w / 2, y, w, h), "#fffaf0", 3, 4);
        D.Para(Line, cx - (w - 38) / 2, y + 10, w - 36, s, Ink, 1.3f, .5f);
    }
}

/// <summary>You against the boss: two walls slam together, clash, and part to show the table.</summary>
public sealed class Versus : Cover {
    public override string? Mood => "boss-play";
    const int Shut = 270, Clash = 660, Under = 1500, Part = 1660, End = 2080;
    static readonly Tint yours = new("", "#c98a2b", "#6b3f14", "#ffd873", "#fff2b0"), yoursToo = new("", "#3d6fc4", "#1c3568", "#9cc3ff", "#e3eeff");
    readonly Boss boss, chosen;
    /// <summary>On the Road: you come with the life that is left, to a table of its own.</summary>
    readonly Run? run;
    readonly Card card;
    readonly Tint theirs, mine;
    readonly Scenery scene = Scenery.Worn;
    readonly Crumbs bits = new();
    int[][] halves = [];
    bool covered, met, clashed;

    public Versus(App app, Boss boss, Run? run = null) : base(app) {
        (chosen, this.run, this.boss) = (boss, run, Theme.Dress(run is null ? boss.At(app.Save.Level) : boss));
        card = Story.CardOf(boss);
        theirs = Scenery.Of(card);
        mine = card.IsNumber && card.Suit == Suit.Diamonds ? yoursToo : yours; // two walls of the same colour are no two sides
        Sound("entrance/versus");
    }
    void Uncovers() { if (covered) return; covered = true; App.Under(run is null ? Meet.Table(App, chosen) : RoadWay.TableOf(App)); }
    protected override void Go() {
        if (T >= Under) Uncovers();
        if (T >= End) App.Uncover();
    }
    protected override void Skip() { Uncovers(); App.Uncover(); }

    /// <summary>Where the two meet, across, in row y: the line leans.</summary>
    float Seam(float y) => Back.W * (.6f - .2f * y / Back.H);
    int[] Half(int side) {
        var c = side == 0 ? mine : theirs;
        int w = Back.W, h = Back.H;
        var px = scene.Wall(w, h, c, w * (side == 0 ? .24f : .76f), h * .5f, 1.15f);
        // Streaks towards the seam
        for (int i = 0; i < 26; i++) {
            int y = (int)(Scenery.Noise(i, 5 + side) * h), thick = 2 + (int)(Scenery.Noise(i, 9) * 7);
            for (int j = y; j < Math.Min(h, y + thick); j++) for (int x = 0; x < w; x++) px[j * w + x] = Board.Int(Scenery.At(px[j * w + x]).Mix(c.Main, .1 + .16 * Scenery.Noise(i, side)));
        }
        for (int y = 0; y < h; y++) for (int e = side == 0 ? -9 : 0; e <= (side == 0 ? -1 : 9); e++) if (scene.Seam(e, y) is { } col) px[y * w + (int)MathF.Round(Seam(y)) + e] = Board.Int(col);
        return px;
    }

    protected override void Picture() {
        float t = (float)T, dt = (float)Past / 1000;
        if (Back.Fit(200) || halves.Length == 0) halves = [Half(0), Half(1)];
        int w = Back.W, h = Back.H;
        float cell = Back.Cell, shut = MathF.Pow(Math.Clamp(t / Shut, 0, 1), 2), part = MathF.Pow(Math.Clamp((t - Part) / (End - Part), 0, 1), 2);
        // They bounce a little when they meet, and again at the clash.
        float jolt = t is > Shut and < Shut + 140 ? MathF.Sin((t - Shut) / 140 * MathF.PI) * .018f : t is > Clash - 130 and < Clash ? MathF.Sin((t - Clash + 130) / 130 * MathF.PI) * .045f : 0;
        int apart = (int)MathF.Round(w * ((1 - shut) * .66f + part * .68f + jolt));
        int shake = t is > Clash and < Clash + 380 ? (int)MathF.Ceiling(5 * (1 - (t - Clash) / 380)) : t is > Shut and < Shut + 120 ? 2 : 0, sx = (int)MathF.Round(Rnd(-shake, shake)), sy = (int)MathF.Round(Rnd(-shake, shake));
        if (jolt > .004f) Array.Fill(Back.Px, Board.Int("#fff3c4")); else Back.Clear();
        // Drawn at rest first: the shake must not open a gap at the edge of the window.
        if (shake > 0) Lay(0, 0);
        Lay(sx, sy);
        void Lay(int dx, int dy) {
            for (int y = Math.Max(0, dy); y < Math.Min(h, h + dy); y++) {
                int from = (y - dy) * w, m = (int)MathF.Round(Seam(y - dy));
                Row(halves[0], 0, m, dx - apart);
                Row(halves[1], m, w, dx + apart);
                void Row(int[] px, int x0, int x1, int by) {
                    (x0, x1) = (Math.Max(x0, -by), Math.Min(x1, w - by));
                    if (x1 > x0) Array.Copy(px, from + x0, Back.Px, y * w + x0 + by, x1 - x0);
                }
            }
        }
        // Sparks: along the whole seam when they shut, out of the middle at the clash, and a glow while they push.
        void Along(int n, float v) { for (; n > 0; n--) { float y = Rnd(0, h); var (vx, vy) = Scenery.Away(v); bits.Add(new() { X = Seam(y), Y = y, Vx = vx, Vy = vy, G = v * .7f, Max = Rnd(.25f, .6f), Ramp = Scenery.Ember, Size = 2 }); } }
        if (!met && t >= Shut) { met = true; Along(60, 110); }
        if (!clashed && t >= Clash) { clashed = true; scene.Burst(bits, bits, w / 2f, h / 2f, 32, Math.Min(w, h) * 1.35f, theirs); }
        for (int n = Beats(); n > 0; n--) {
            if (t is > Shut and < Part) Along(2, 60);
            if (t is > Clash and < Part) { float y = Rnd(0, h); bits.Add(scene.Leak(Seam(y), y)); }
        }
        if (t is > Clash and < Part) scene.Shock(Back, w / 2f, h / 2f, (t - Clash) / 560, MathF.Sqrt(w * w + h * h) * .6f);
        bits.Paint(Back);
        if (t is >= Clash and < Clash + 100) Back.Fill(0, 0, w, h, White.At(t < Clash + 45 ? .9 : .4));
        bits.Move(dt);
        Back.Show();

        // The boss strikes when the two sides clash. It stands on its own side: yours lies over it.
        float dxl = (sx - apart) * cell, dxr = (sx + apart) * cell, dy0 = sy * cell, ms = ShowMs(card), hit = Art.Of(card).Show.Hit;
        float pose = t < Clash ? Lerp(Math.Max(.14f, hit - .3f), hit, Math.Clamp((t - 120) / (Clash - 120), 0, 1)) : Math.Min(.86f, hit + (t - Clash) / ms * .7f), p = Math.Min(D.H * .0104f, D.W * .0072f);
        float pop = Art.Of(card).Show.Pop;
        if (dxr < D.W * .6f) D.Figure(card, D.W * .785f + dxr, D.H + (2 + 3 * pop) * p + dy0, p * pop, pose);
        int edge = (jolt > .004f ? apart : -apart) + sx; // the light between the two lies over it as well
        Back.ShowLeft(Back.W * .6f + edge, Back.W * .4f + edge);
        // Your cards, spread like a fan.
        float z = Math.Min(D.H * .01f, D.W * .0062f) / 5.4f, fan = Spring((t - 160) / 340), tall = 216 * z;
        for (int i = -2; i <= 2; i++) { float deg = i * 14 * fan; var (s, c) = MathF.SinCos(deg * MathF.PI / 180); D.Back(D.W * .23f + s * tall + dxl, D.H * .4f + tall - c * tall + (1 - fan) * 160 * z + dy0, z, deg); }
        if (t > 200) { Plate(App.Save.Name, run?.Life ?? boss.Life.You, run is null ? 1 : run.Life / (float)boss.Life.You, false, dxl, dy0, t); Plate(boss.Name, boss.Life.Boss, 1, true, dxr, dy0, t); }
        if (t < Clash) return;
        // V S
        float big = Math.Min(Math.Min(D.H * .4f, D.W * .26f), 330), slam = Math.Clamp((t - Clash) / 180, 0, 1), off = Math.Clamp((t - Part) / 260, 0, 1), x0 = D.W / 2, y0 = D.H * .5f, vw = D.Width("V", big), sw = D.Width("S", big), left = x0 - (vw + sw + big * .06f) / 2;
        if (off >= 1) return;
        using var _ = D.With((.2f + .8f * slam) * (1 - off * off), 1 + 2.4f * (1 - slam * slam) + 1.4f * off * off, x0, y0);
        (string, float, float)[] two = [("V", left + vw / 2, y0 - big * .1f), ("S", left + vw + sw / 2, y0 + big * .12f)];
        foreach (var (c, x, y) in two) D.Outlined(c, x, y + big * .05f, big, scene.Shade, scene.Shade, big * .045f);
        foreach (var (c, x, y) in two) { D.Outlined(c, x, y, big, Ink, Ink, big * .045f); D.Text(c, x, y, big, scene.Name, .5f); }
    }
    static float Spring(float t) { t = Math.Clamp(t, 0, 1) - 1; return 1 + 2.2f * t * t * t + 1.2f * t * t; }
    /// <summary>A name, and the life it starts with: `share` of all it could have.</summary>
    void Plate(string name, long life, float share, bool right, float dx, float dy, float t) {
        float size = Math.Min(58, D.W * .34f / (Math.Max(6, name.Length) * .56f)), under = !right && Honours.Title is not null ? 26 : 0, w = Math.Min(D.W * .46f, Math.Max(300, D.Width(name, size) + 50)), h = size * 1.05f + 4 + 26 + 26 + under;
        var b = new Box(right ? D.W * .97f - w : D.W * .03f, D.H * .93f - h, w, h);
        b = b with { X = b.X + dx, Y = b.Y + dy + (1 - Spring((t - 200) / 240)) * 150 };
        scene.Plate(D, b, right ? "#571414" : "#6b3f14");
        D.Text(name, b.Cx, b.Y + 11 + size * .52f, D.Fit(name, w - 40, size), scene.Letters, .5f);
        if (under > 0) D.Text(Honours.Title!, b.Cx, b.Y + 11 + size * 1.05f + 11, 22, scene.Letters, .5f);
        float n = D.Text(life.ToString(), b.R - 25, b.B - 28, 26, scene.Letters, 1), full = MathF.Floor(Math.Clamp((t - 300) / 500, 0, 1) * 12) / 12 * share;
        var bar = new Box(b.X + 25, b.B - 37, w - 60 - n, 18);
        D.Sheet(bar, "#3a2b33", 3, 0);
        var q = bar.Grow(-3);
        float len = q.W * full, x = right ? q.R - len : q.X;
        D.Fill(x, q.Y, len, q.H * .45f, right ? "#e2604c" : "#5cb865");
        D.Fill(x, q.Y + q.H * .45f, len, q.H * .55f, right ? "#b3281c" : "#2f8f45");
    }
}

/// <summary>What flies about on a Board: places and speeds in its pixels, times in seconds.</summary>
public sealed class Crumb {
    public const int Speck = 0, Puff = 1, Flame = 2, Shard = 3, Cog = 4;
    public int Is;
    public float X, Y, Vx, Vy, G, Drag = 1.2f, Life, Max = .7f, Size = 1, Rot = Random.Shared.NextSingle() * MathF.Tau, Vr = Random.Shared.NextSingle() * 18 - 9;
    public Color[] Ramp = [White];
}
public sealed class Crumbs {
    readonly List<Crumb> all = [];
    public void Add(Crumb c) => all.Add(c);
    public void Move(float dt) {
        all.RemoveAll(b => (b.Life += dt) >= b.Max);
        foreach (var b in all) {
            float d = MathF.Exp(-b.Drag * dt);
            (b.Vx, b.Vy) = (b.Vx * d, b.Vy * d + b.G * dt);
            (b.X, b.Y, b.Rot) = (b.X + b.Vx * dt, b.Y + b.Vy * dt, b.Rot + b.Vr * dt);
        }
    }
    public void Paint(Board g) {
        Span<(float X, float Y, float R)> lumps = stackalloc (float, float, float)[4];
        Span<(float, float)> corners = stackalloc (float, float)[4];
        foreach (var b in all) {
            float k = b.Life / b.Max;
            var c = b.Ramp[Math.Min(b.Ramp.Length - 1, (int)(k * b.Ramp.Length))];
            switch (b.Is) {
                // Narrower towards its tip, no outline: many of them make one fire.
                case Crumb.Flame: g.Disc(b.X, b.Y, b.Size * (1 - k * .8f), c); break;
                case Crumb.Puff: {
                    float r = b.Size * (.5f + .6f * MathF.Sqrt(k)) * (k > .7f ? 1 - (k - .7f) * 2.6f : 1);
                    if (r < .6f) break;
                    // A few lumps that stick together, so it reads as a cloud and not as a ball.
                    int n = r > 2.6f ? 4 : 1;
                    lumps[0] = (b.X, b.Y, r);
                    for (int i = 1; i < n; i++) { var (s, o) = MathF.SinCos(b.Rot + (i - 1) * 2.1f); lumps[i] = (b.X + o * r * .78f, b.Y + s * r * .6f, r * (.38f + .12f * i)); }
                    foreach (var (x, y, q) in lumps[..n]) g.Disc(x, y, q + 1, Ink);
                    foreach (var (x, y, q) in lumps[..n]) g.Disc(x, y, q, c);
                    if (r > 3 && b.Ramp != Scenery.Fire) g.Disc(b.X - r * .25f, b.Y - r * .4f, r * .36f, b.Ramp[0]); // steam is lit from above
                    break;
                }
                case Crumb.Cog: Works.Cog(g, b.X, b.Y, b.Size, b.Rot, 7, b.Ramp); break;
                case Crumb.Shard:
                    foreach (float grow in (ReadOnlySpan<float>)[1.4f, 1]) {
                        for (int i = 0; i < 4; i++) { var (s, o) = MathF.SinCos(b.Rot + i * MathF.PI / 2); float r = b.Size * (i % 2 == 1 ? .62f : 1) * grow; corners[i] = (b.X + o * r, b.Y + s * r); }
                        g.Shape(corners, grow > 1 ? Ink : b.Ramp[(int)b.Size % 2]);
                    }
                    break;
                default: { int s = (int)b.Size + (k < .4f ? 1 : 0); g.Dot(b.X, b.Y, s, c); break; }
            }
        }
    }
}

/// <summary>
/// What a theme puts round its bosses, in the boss's colour (FLAVOURS in bossentrance.tsx, with the same numbers): the wall,
/// what stands or turns behind the boss, what flies about, the seam between you and it, and the signs with their names.
/// </summary>
abstract class Scenery {
    /// <summary>That of the theme that is worn.</summary>
    public static Scenery Worn => Theme.Worn == "clockwork" ? new Works() : new Castle();
    public static readonly Color[] Fire = ["#fff3a6", "#fcb935", "#f1701f", "#c5301f", "#7a1522"], Steam = ["#ffffff", "#e8edf2", "#c3cedc", "#8d9ab0", "#55617a"], Ember = ["#fffbe0", "#ffd98a", "#f39a2b", "#d9762e"];
    protected static readonly Color night = "#0d0914";
    /// <summary>A boss without a colour of its own (the Jester, the Sorcerer).</summary>
    static readonly Tint noSuit = new("", "#7a55b0", "#3a2566", "#cfb3f3", "#e6dcf2");
    public static Tint Of(Card c) => c.IsNumber ? Art.Of(c.Suit) : noSuit;
    public static Color At(int px) => new((byte)px, (byte)(px >> 8), (byte)(px >> 16));
    protected static float Rnd(float a, float b) => a + Random.Shared.NextSingle() * (b - a);
    public static (float, float) Away(float v, float up = 0) { var (s, c) = MathF.SinCos(Rnd(0, MathF.Tau)); float q = v * Rnd(.35f, 1.25f); return (c * q, s * q - up); }
    /// <summary>Always the same "random" number for a place: walls don't flicker.</summary>
    public static double Noise(double x, double y) { double n = Math.Sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.Floor(n); }

    static readonly float[] steps = [1.12f, 1, .82f, .64f, .47f, .34f, .26f], dither = [0, .5f, .75f, .25f];
    /// <summary>The wall behind everything, darker away from (cx, cy) in a few dithered steps.</summary>
    public int[] Wall(int w, int h, Tint c, float cx, float cy, float dim) {
        // Each of its colours as bright as seven steps.
        var plain = Colours(c);
        var tones = new int[plain.Length * 7];
        for (int i = 0; i < plain.Length; i++) for (int k = 0; k < 7; k++) { float b = steps[k] * dim; byte One(byte v) => (byte)Math.Min(255, v * b); tones[i * 7 + k] = Board.Int(new(One(plain[i].R), One(plain[i].G), One(plain[i].B))); }
        var px = new int[w * h];
        float far = MathF.Sqrt(MathF.Pow(Math.Max(cx, w - cx), 2) + MathF.Pow(Math.Max(cy, h - cy), 2));
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
            float away = MathF.Sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) / far * 6 + dither[(x & 1) + 2 * (y & 1)];
            px[y * w + x] = tones[Colour(x, y) * 7 + Math.Min(6, (int)away)];
        }
        return px;
    }
    /// <summary>The colours of the wall, and which of them it has at a place.</summary>
    protected abstract Color[] Colours(Tint c);
    protected abstract int Colour(int x, int y);
    /// <summary>What stands or turns behind the boss. `open`: 0 to 1 from the burst on; `heat`: 0 to 1 before it.</summary>
    public abstract void Behind(Board g, float t, Tint c, float x, float y, float r, float open, float heat);
    /// <summary>All the time, from both sides.</summary>
    public abstract void Air(Crumbs to, float w, float h, float t);
    /// <summary>What flies off a blow at (x, y), `v` fast. Smoke and fire (`soft`) can go behind the boss, so that its face stays free.</summary>
    public abstract void Burst(Crumbs hard, Crumbs soft, float x, float y, int n, float v, Tint c);
    /// <summary>What keeps coming out of the seam while the two sides push.</summary>
    public abstract Crumb Leak(float x, float y);
    /// <summary>The seam between you and the boss: d is the distance from its middle, along how far down it is.</summary>
    public abstract Color? Seam(int d, int along);
    /// <summary>The colours of the shock.</summary>
    protected abstract Color[] Shocks { get; }
    /// <summary>Of the boss's name and of V S, of the shadow under V S, and of what is written on signs.</summary>
    public abstract Color Name { get; }
    public abstract Color Shade { get; }
    public abstract Color Letters { get; }
    /// <summary>The sign with the boss's title, and how much wider than its words it is.</summary>
    public abstract void Sign(Draw d, Box b, Color fill);
    public abstract float Margin { get; }
    /// <summary>The plate with a name and its life.</summary>
    public abstract void Plate(Draw d, Box b, Color fill);

    /// <summary>Light that turns behind the boss.</summary>
    public static void Rays(Board g, float x, float y, float t, Tint c, float power) {
        if (power <= 0) return;
        float far = MathF.Sqrt(g.W * g.W + g.H * g.H), turn = MathF.Round(t / 50) * .018f;
        for (int i = 0; i < 14; i++) {
            float a = turn + i / 14f * MathF.Tau, half = (i % 2 == 1 ? .07f : .12f) * (.8f + .2f * MathF.Sin(t / 90 + i * 2));
            g.Shape([(x, y), (x + MathF.Cos(a - half) * far, y + MathF.Sin(a - half) * far), (x + MathF.Cos(a + half) * far, y + MathF.Sin(a + half) * far)], (i % 2 == 1 ? c.Pale : c.Light).At(power * (i % 2 == 1 ? .2 : .34)));
        }
    }
    /// <summary>The shock that runs out from a blow; k: 0 to 1.</summary>
    public void Shock(Board g, float x, float y, float k, float reach) {
        var colours = Shocks;
        for (int i = 0; i < colours.Length; i++) {
            float q = (k - i * .16f) / (1 - i * .16f);
            if (q is > 0 and < 1) g.Ring(x, y, reach * MathF.Sqrt(q), Math.Max(1, 7 * (1 - q)), colours[i].At(1 - q));
        }
    }
}

/// <summary>The old kingdom: stone, fire and a torn banner.</summary>
sealed class Castle : Scenery {
    static readonly Color[] stones = ["#4a4358", "#544c62", "#413a4e"], shocks = ["#fffbe0", "#fcb935", "#c5301f"];
    static readonly Color flame = "#fcb935", rim = "#f4c542", rimDark = "#8a5a1e", seamDark = "#2b2436", seamLit = "#c9c4d6", seamLow = "#4f485d", seamSpot = "#6d667c", seamStone = "#8a8499";
    static readonly (int X, int Y, int W, int H, Color C)[] torch = [(-3, 0, 7, 30, Ink), (-2, 1, 5, 28, "#6b4526"), (-2, 1, 2, 28, "#8b5a2b"), (-6, -2, 13, 7, Ink), (-5, -1, 11, 5, "#5c596d"), (-5, -1, 11, 2, "#8b889b"), (-5, 14, 11, 5, Ink), (-4, 15, 9, 3, "#5c596d")];
    protected override Color[] Shocks => shocks;
    public override Color Name => "#ffe27a";
    public override Color Shade => "#7a1522";
    public override Color Letters => "#fff2d0";
    public override float Margin => 74;

    /// <summary>Three kinds of stone, each plain, in the gap, lit from above, in shadow, and with a spot.</summary>
    protected override Color[] Colours(Tint c) => [.. stones.SelectMany(s => {
        var plain = s.Mix(c.Dark, .45);
        return (Color[])[plain, plain.Mix(night, .75), plain.Mix(c.Light, .2), plain.Mix(night, .35), plain.Mix(night, .3)];
    })];
    protected override int Colour(int x, int y) {
        int row = y / 13, v = y % 13, bx = x + row % 2 * 13, col = bx / 26, u = bx % 26;
        return (int)(Noise(col, row) * 3) * 5 + (u == 25 || v == 12 ? 1 : u == 0 || v == 0 ? 2 : u == 24 || v == 11 ? 3 : Noise(x, y) > .965 ? 4 : 0);
    }
    /// <summary>A torch on each side, and the banner behind the boss, which falls with `open`.</summary>
    public override void Behind(Board g, float t, Tint c, float x, float y, float r, float open, float heat) {
        foreach (float side in (ReadOnlySpan<float>)[.07f, .93f]) {
            float tx = MathF.Round(g.W * side), ty = MathF.Round(g.H * .42f);
            foreach (int q in (ReadOnlySpan<int>)[34, 24, 15]) g.Disc(tx, ty - 6, q, flame.At(.14 + .04 * Math.Sin(t / 60 + side * 9)));
            foreach (var p in torch) g.Fill(tx + p.X, ty + p.Y, p.W, p.H, p.C);
        }
        if (open <= 0) return;
        float drop = Math.Min(1, open * 1.15f), down = MathF.Round((y + r * 1.15f) * drop);
        int half = (int)MathF.Round(r * 1.02f), mid = (int)MathF.Round(x);
        Color lit = c.Main.Mix(c.Light, .18), low = c.Dark.Mix(Ink, .2), cloth = c.Main.Mix(c.Dark, .45);
        for (int i = -half; i <= half; i++) {
            float sway = MathF.Round(MathF.Sin(i * .09f + t / 170) * 2.4f * drop), torn = MathF.Round((float)Noise(Math.Floor(i / 3.0), 7) * r * .3f + (Math.Abs(i % 23) < 3 ? r * .2f : 0)), end = Math.Max(0, down - torn + sway), fold = MathF.Sin(i * .16f + t / 260);
            int e = half - Math.Abs(i);
            g.Fill(mid + i, 0, 1, end, e < 2 ? Ink : e < 5 ? rim : e < 6 ? rimDark : fold > .45f ? lit : fold < -.5f ? low : cloth);
            g.Fill(mid + i, end, 1, 2, Ink);
        }
    }
    /// <summary>The torches burn, and embers rise.</summary>
    public override void Air(Crumbs to, float w, float h, float t) {
        foreach (float side in (ReadOnlySpan<float>)[.07f, .93f]) for (int i = 0; i < 2; i++) to.Add(new() { Is = Crumb.Flame, X = w * side + Rnd(-3, 3), Y = h * .42f - 4, Vx = Rnd(-6, 6), Vy = Rnd(-62, -34), Drag = .4f, Max = Rnd(.25f, .55f), Size = Rnd(3.5f, 6), Ramp = Fire });
        if (Rnd(0, 1) < .6f) to.Add(new() { X = Rnd(0, w), Y = h + 2, Vx = Rnd(-8, 8), Vy = Rnd(-90, -40), Drag = .2f, Max = Rnd(.9f, 1.8f), Ramp = Ember });
    }
    public override void Burst(Crumbs hard, Crumbs soft, float x, float y, int n, float v, Tint c) {
        Color[] stone = [((Color)"#8a8298").Mix(c.Main, .25), ((Color)"#5c5469").Mix(c.Dark, .3)];
        for (int i = 0; i < n; i++) { var (vx, vy) = Away(v, v * .25f); hard.Add(new() { Is = Crumb.Shard, X = x, Y = y, Vx = vx, Vy = vy, G = v * 1.5f, Drag = .7f, Max = Rnd(.8f, 1.3f), Size = Rnd(2.4f, 6.5f), Ramp = stone }); }
        for (int i = 0; i < n * 1.1f; i++) { var (vx, vy) = Away(v * 1.1f); soft.Add(new() { Is = Crumb.Puff, X = x, Y = y, Vx = vx, Vy = vy, Drag = 2.2f, Max = Rnd(.4f, .9f), Size = Rnd(4, 10), Ramp = Fire }); }
        for (int i = 0; i < n * 2; i++) { var (vx, vy) = Away(v * 1.3f); hard.Add(new() { X = x, Y = y, Vx = vx, Vy = vy, G = v * .6f, Max = Rnd(.5f, 1.1f), Ramp = Ember, Size = 2 }); }
    }
    public override Crumb Leak(float x, float y) => new() { Is = Crumb.Puff, X = x, Y = y, Vx = Rnd(-9, 9), Vy = Rnd(-60, -24), Drag = .8f, Max = Rnd(.25f, .5f), Size = Rnd(3, 6.5f), Ramp = Fire };
    public override Color? Seam(int d, int along) {
        int edge = 5 + (int)Math.Round(Noise(along / 4, 3) * 3), a = Math.Abs(d);
        if (a > edge) return null;
        if (a >= edge - 1) return Ink;
        if (along % 15 == 0) return seamDark;
        return d < -edge + 3 ? seamLit : d > edge - 4 ? seamLow : Noise(along / 2, d) > .86 ? seamSpot : seamStone;
    }
    /// <summary>A torn ribbon.</summary>
    public override void Sign(Draw d, Box b, Color fill) {
        for (float j = 0; j < b.H; j++) {
            float cut = 10 * (1 - Math.Abs(2 * (j + .5f) / b.H - 1)), edge = Math.Min(j, b.H - 1 - j);
            d.Fill(b.X + cut, b.Y + j, b.W - 2 * cut, 1, edge < 3 ? Ink : edge < 5 ? Gold : fill);
        }
    }
    public override void Plate(Draw d, Box b, Color fill) { d.Sheet(b, Gold, 3, 4); d.Fill(b.Grow(-5), fill); }
}

/// <summary>The Clockwork Court: riveted plates, gears and steam (D-121).</summary>
sealed class Works : Scenery {
    static readonly Color[] shocks = ["#ffffff", "#c3cedc", "#dc9b2a"], brass = ["#ffe27a", "#c98a2b", "#7a4a1c"];
    /// <summary>Lit, plain and dark, as every cog has it: brass, copper and iron fly about.</summary>
    static readonly Color[][] metals = [["#ffe27a", "#dc9b2a", "#7a4a1c"], ["#ffd6a6", "#c2623c", "#5e1f1a"], ["#aab2c2", "#70778a", "#2b2e3a"]];
    static readonly Color gold = "#f8d050", seamSpark = "#fff2b0", seamHole = "#5e3014", seamKnob = "#dc9b2a", seamLow = "#6b3d17", seamDark = "#a3621b", seamPlain = "#c98a2b";
    protected override Color[] Shocks => shocks;
    public override Color Name => "#ffd6a6";
    public override Color Shade => "#88382a";
    public override Color Letters => "#2c1710";
    public override float Margin => 50;

    /// <summary>Two kinds of plate, each plain, in the gap, lit from above, and with a scratch; then the rivets: lit, plain, in shadow.</summary>
    protected override Color[] Colours(Tint c) => [.. ((Color[])["#4b3a34", "#41322f"]).SelectMany(p => {
        var plain = p.Mix(c.Dark, .42);
        return (Color[])[plain, plain.Mix(night, .8), plain.Mix(gold, .28), plain.Mix(gold, .07)];
    }), "#e8b45a", "#a8702a", "#3a2118"];
    protected override int Colour(int x, int y) {
        int u = x % 44, v = y % 30, plate = Noise(x / 44, y / 30) > .5 ? 0 : 4;
        if (u == 43 || v == 29) return plate + 1;
        if (u == 0 || v == 0) return plate + 2;
        int dx = u - (u < 22 ? 4 : 39), dy = v - (v < 15 ? 4 : 25);
        if (Math.Abs(dx) + Math.Abs(dy) < 3) return dx + dy < 0 ? 8 : dx + dy == 0 ? 9 : 10;
        return (y + (int)(Noise(x / 9, y) * 2)) % 7 == 0 ? plate + 3 : plate;
    }
    /// <summary>Gears that run up to speed before the burst; in steps, like a clock.</summary>
    public override void Behind(Board g, float t, Tint c, float x, float y, float r, float open, float heat) {
        float turn = MathF.Round((t / 900 + 5 * heat * heat * heat + open * .6f) * 24) / 24;
        Color[] iron = [metals[2][0].Mix(c.Light, .3), ((Color)"#596074").Mix(c.Main, .35), metals[2][2].Mix(c.Dark, .4)];
        Cog(g, x - r * 1.75f, y + r * .95f, r * .72f, -turn * 1.7f, 13, brass, 2);
        Cog(g, x + r * 1.75f, y - r * .75f, r * .72f, -turn * 1.7f + .2f, 13, brass, 2);
        Cog(g, x, y, r * (1.18f + .1f * open), turn, 20, iron);
        Cog(g, x, y, r * (.62f + .42f * open), -turn * 1.3f, 16, brass, 3);
    }
    /// <summary>A cogwheel: ink round it, lit from above.</summary>
    public static void Cog(Board g, float x, float y, float r, float turn, int teeth, Color[] metal, int spokes = 0, float unit = 1) {
        float hole = spokes > 0 ? .62f : .3f;
        Wheel(g, x, y, r + 1.6f * unit, hole, turn, teeth, Ink);
        Wheel(g, x, y, r, hole, turn, teeth, metal[2]);
        Wheel(g, x, y - .8f * unit, r - .6f * unit, hole, turn, teeth, metal[1]);
        int n = (int)MathF.Ceiling(r * 1.9f);
        for (int i = 0; i <= n; i++) { var (s, o) = MathF.SinCos(-2.7f + 1.9f * i / n); g.Dot(x + o * r * .76f - .5f * unit, y + s * r * .76f - .5f * unit, (int)unit, metal[0]); }
        if (spokes == 0) return;
        foreach (var (c, w) in ((Color, float)[])[(Ink, r * .08f + 1.2f * unit), (metal[1], r * .08f)]) for (int i = 0; i < spokes; i++) {
            var (s, o) = MathF.SinCos(turn + i * MathF.PI / spokes);
            float a = o * r * .66f, b = s * r * .66f, p = -s * w, q = o * w;
            g.Shape([(x - a + p, y - b + q), (x + a + p, y + b + q), (x + a - p, y + b - q), (x - a - p, y - b - q)], c);
        }
        g.Disc(x, y, r * .2f + unit, Ink);
        g.Disc(x, y, r * .2f, metal[0]);
    }
    static void Wheel(Board g, float x, float y, float r, float hole, float turn, int teeth, Color c) {
        Span<(float, float)> p = stackalloc (float, float)[teeth * 4];
        ReadOnlySpan<(float A, float K)> tooth = [(-.3f, .84f), (-.2f, 1), (.2f, 1), (.3f, .84f)];
        for (int i = 0; i < p.Length; i++) { var (a, k) = tooth[i % 4]; var (s, o) = MathF.SinCos(turn + (i / 4 + a) / teeth * MathF.Tau); p[i] = (x + o * r * k, y + s * r * k); }
        g.Cut(p, x, y, r * hole, c);
    }
    /// <summary>Jets of steam, now from one side, now from the other, and sparks that fall.</summary>
    public override void Air(Crumbs to, float w, float h, float t) {
        int rests = (int)(t / 420) % 3;
        for (int side = 0; side < 2; side++) if (rests != side) { int dir = 1 - 2 * side; to.Add(new() { Is = Crumb.Puff, X = side * w - dir * 2, Y = h * (side > 0 ? .3f : .62f) + Rnd(-2, 2), Vx = dir * Rnd(60, 130), Vy = Rnd(-34, -6), Drag = 2.2f, Max = Rnd(.4f, .8f), Size = Rnd(3, 7), Ramp = Steam }); }
        if (Rnd(0, 1) < .4f) to.Add(new() { X = Rnd(0, w), Y = -2, Vx = Rnd(-14, 14), Vy = Rnd(10, 50), G = 90, Max = Rnd(.8f, 1.4f), Ramp = Ember });
    }
    public override void Burst(Crumbs hard, Crumbs soft, float x, float y, int n, float v, Tint c) {
        for (int i = 0; i < n * .55f; i++) { var (vx, vy) = Away(v, v * .3f); hard.Add(new() { Is = Crumb.Cog, X = x, Y = y, Vx = vx, Vy = vy, G = v * 1.4f, Drag = .7f, Max = Rnd(.9f, 1.4f), Size = Rnd(4, 9), Ramp = metals[Random.Shared.Next(metals.Length)] }); }
        for (int i = 0; i < n * 1.3f; i++) { var (vx, vy) = Away(v * 1.2f); soft.Add(new() { Is = Crumb.Puff, X = x, Y = y, Vx = vx, Vy = vy, Drag = 2.4f, Max = Rnd(.45f, 1), Size = Rnd(4, 10), Ramp = Steam }); }
        for (int i = 0; i < n * 2; i++) { var (vx, vy) = Away(v * 1.4f); hard.Add(new() { X = x, Y = y, Vx = vx, Vy = vy, G = v * .8f, Max = Rnd(.4f, 1), Ramp = Ember, Size = 2 }); }
    }
    public override Crumb Leak(float x, float y) => new() { Is = Crumb.Puff, X = x, Y = y, Vx = (Rnd(0, 1) < .5f ? -1 : 1) * Rnd(40, 110), Vy = Rnd(-40, -6), Drag = 2.4f, Max = Rnd(.3f, .6f), Size = Rnd(3, 6.5f), Ramp = Steam };
    /// <summary>A strip of brass with a rivet every 16 pixels.</summary>
    public override Color? Seam(int d, int along) {
        int a = Math.Abs(d), u = along % 16 - 8;
        if (a > 6) return null;
        if (a == 6) return Ink;
        if (a < 3 && Math.Abs(u) + a < 4) return u + d < 0 ? seamSpark : u + d > 1 ? seamHole : seamKnob;
        return d <= -4 ? gold : d >= 4 ? seamLow : a == 3 ? seamDark : seamPlain;
    }
    /// <summary>A plate of brass with a rivet in each corner.</summary>
    public override void Sign(Draw d, Box b, Color fill) {
        d.Sheet(b, seamKnob, 3, 4);
        var q = b.Grow(-3);
        d.Fill(q with { H = q.H * .12f }, gold);
        d.Fill(q with { Y = q.Y + q.H * .78f, H = q.H * .22f }, seamDark);
        d.Frame(q, 2, brass[2]);
        if (q.W < 40) return;
        foreach (float x in (ReadOnlySpan<float>)[q.X + 9, q.R - 9]) foreach (float y in (ReadOnlySpan<float>)[q.Y + 9, q.B - 9]) {
            d.Fill(x - 4, y - 2, 8, 4, seamHole); d.Fill(x - 2, y - 4, 4, 8, seamHole); d.Fill(x - 3, y - 3, 6, 6, seamHole);
            d.Fill(x - 2, y - 1, 4, 2, seamSpark); d.Fill(x - 1, y - 2, 2, 4, seamSpark);
        }
    }
    public override void Plate(Draw d, Box b, Color fill) => Sign(d, b, fill);
}
