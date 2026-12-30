// The pages before a game: title, solo, free play, story mode, a boss.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public interface IScreen {
    void Frame(double ms);
    /// <summary>Another theme is worn: whoever keeps names or pictures of the old one gets the new ones.</summary>
    void Dressed() { }
    /// <summary>It explains the game with the old theme's cards, whatever is worn (Theme.Teach).</summary>
    bool Teaches => false;
}

/// <summary>A page in the castle: night sky, a tower on each side, parchment in the middle.</summary>
public abstract class Page(App app) : IScreen {
    protected readonly App App = app;
    protected readonly Draw D = app.Draw;
    protected readonly Ui Ui = app.Ui;
    protected const float Wide = 832;
    /// <summary>How much of its width a page writes on, and how wide the paper is.</summary>
    protected virtual float Full => Wide;
    protected virtual float Breadth => Full + 80;
    protected double Ms;
    protected float X => D.W / 2 - Full / 2;
    protected const float Top = 66;
    protected float Bottom => D.H - 62;
    protected Action? Then;

    public void Frame(double ms) {
        Ms = ms;
        Theme.Castle(D, D.Calm ? 0 : Ui.Now);
        var paper = new Box(D.W / 2 - Breadth / 2, 44, Breadth, D.H - 88);
        D.Fill(paper, Paper);
        D.Tile("tex/speckle", paper, 192);
        D.TornEdge(paper, 24);
        if (Speaks) App.Speaker(new(D.W - 60, 14, 44, 40));
        Secrets.Knocked(App, paper);
        Inside();
        if (this is not SettingsPage && Ui.Pressed(Cmd.Settings)) Then ??= () => App.Go(new SettingsPage(App, this, Again));
        var act = Then;
        Then = null;
        act?.Invoke();
    }
    protected abstract void Inside();
    /// <summary>With the loudspeaker in its corner.</summary>
    protected virtual bool Speaks => true;
    /// <summary>Back from the Settings.</summary>
    protected virtual void Again() => App.Go(this);
    public virtual void Dressed() { }
    protected void Head(string title, string about, string? tag = null) {
        float w = D.Text(title, X, Top + 22, 40, Ink);
        if (tag is not null) { float tw = D.Width(tag, 18) + 20; D.Sheet(new(X + w + 14, Top + 9, tw, 29), Light, 2, 0); D.Text(tag, X + w + 24, Top + 23, 18, Ink); }
        D.Para(about, X, Top + 52, Full, 20, Muted, 1.05f);
    }
    protected void Press(string id, Box b, string label, Action go, Desktop.Look look = Desktop.Look.Wood, float size = 20, Action<Box, Color>? inside = null) { if (Ui.Button(id, b, label, look, true, size, inside: inside)) Then = go; }
    protected void Back(Action go) {
        Press("back", new(X, Bottom - 44, 84, 44), "Back", go);
        if (Ui.Pressed(Key.Esc)) Then = go;
    }
}

public sealed class Title(App app) : IScreen {
    static readonly Card[] cards = [Card.Number(Suit.Spades, 12), Card.Wizard(1), Card.Jester(1), Card.Number(Suit.Hearts, 13), Card.Number(Suit.Clubs, 6)];
    /// <summary>Which of the five comes to life next: the Jester first, it is his game.</summary>
    static readonly int[] turns = [2, 3, 1, 4, 0];
    readonly double start = app.Ui.Now;
    double leaving = -1;

    public void Frame(double ms) {
        var (d, ui) = (app.Draw, app.Ui);
        double t = ui.Now - start;
        if (d.Calm) t = Math.Max(t, 1899); // everything has already come in
        Sky(d, d.Calm ? 20 : 20 + Math.Floor(ui.Now / 80) * .08);
        // Letter by letter, then the cards, then the button.
        const float size = 146;
        const string name = "Jester's Gambit";
        float gone = leaving < 0 ? 0 : d.Calm ? 1 : (float)Math.Clamp((ui.Now - leaving) / 330, 0, 1);
        if (gone >= 1) { app.Go(app.Save.Newcomer() ? new Welcome(app) : new Solo(app)); return; }
        float x = d.W / 2 - d.Width(name, size) / 2 - 6, y = 208 - gone * gone * 380, k = size / 16;
        void Logo(double time) {
            for (int pass = 0; pass < 2; pass++) {
                float at = x;
                for (int i = 0; i < name.Length; i++) {
                    var ch = name[i].ToString();
                    float w = d.Width(ch, size), e = (float)Math.Clamp((time - 250 - i * 45) / 420, 0, 1), up = (1 - Spring(e)) * -size * .7f;
                    if (e > 0 && ch != " ") using (d.With(Math.Min(1, e * 2) * (1 - gone))) {
                        if (pass == 0) { d.Outlined(ch, at, y + up + 8, size, "#7a1522", "#7a1522", k, 0); d.Outlined(ch, at, y + up, size, Ink, Ink, k, 0); } else d.Text(ch, at, y + up, size, "#ffe27a");
                    }
                    at += w;
                }
            }
        }
        if (gone == 0) { Secrets.Tickled(app, new(x, y - 74, d.W - 2 * x, 148)); x += Secrets.Sway(app, "tickled") * 5; }
        if (t < 1500 || gone > 0 || Secrets.Sway(app, "tickled") != 0) Logo(t); else d.Keep("logo", new(x - 20, y - 100, d.W - 2 * x + 60, 200), () => Logo(1e9));
        int turn = t < 1900 || d.Calm ? -1 : (int)((t - 1900) / 2800), alive = turn < 0 ? -1 : turns[turn % 5];
        double shown = turn < 0 ? 0 : (t - 1900 - turn * 2800) / ShowMs(cards[alive]);
        float down = gone * gone * 460;
        foreach (int i in Enumerable.Range(0, 5).OrderBy(i => i == alive && shown < 1 ? 9 : i == 2 ? 8 : i)) {
            int c = i - 2;
            float e = (float)Math.Clamp((t - 550 - i * 90) / 500, 0, 1), s = Spring(e);
            float cx = d.W / 2 + c * 116, cy = 452 + c * c * 8.4f + (1 - s) * 460 + down, deg = c * 6 + (1 - s) * c * 14;
            if (e <= 0) continue;
            if (i == alive) d.Alive(cards[i], cx, cy, .8f, deg, (float)shown); else d.Card(cards[i], cx, cy, .8f, deg);
        }
        float a = (float)Math.Clamp((t - 1100) / 400, 0, 1);
        using (d.With(a * (1 - gone))) {
            var b = Box.Mid(d.W / 2, 612 + down, 300, 68);
            if (ui.Button("play", b, "Play", Desktop.Look.Gold, size: 42)) leaving = ui.Now;
            d.Text("Bid what you will win. Win what you bid.", d.W / 2, 680 + down, 23, "#d9c9ef", .5f);
        }
        app.Speaker(new(d.W - 60, 14, 44, 40));
        ui.First("play");
        if (leaving < 0 && ui.Pressed(Key.Esc) && !ui.Pad) app.Quit(); // one press too many on a controller doesn't end the game
    }
    static float Spring(float t) { t = Math.Clamp(t, 0, 1) - 1; return 1 + 2.2f * t * t * t + 1.2f * t * t; }

    static double Noise(double x, double y) { double n = Math.Sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.Floor(n); }
    /// <summary>The night (drawNight in skyline.ts): stars, clouds, lit windows, flags, smoke and mist move a few times a second.</summary>
    public static void Sky(Draw d, double t) {
        const int W = 640, H = 256;
        var n = Art.Night;
        float k = Math.Max(d.H / H, d.W / W), ox = (d.W - W * k) / 2;
        void Dot(double x, double y, double w, double h, Color c) => d.Fill(ox + (float)x * k, (float)y * k, (float)w * k, (float)h * k, c);
        d.Put("night/still", new(ox, 0, W * k, H * k));
        foreach (var s in n.Stars) {
            double q = Math.Sin(t * 1.3 + s.P * 5);
            var c = (s.P > 5 ? (Color)"#ffe9b8" : "#dfe3ff").At(.35 + .35 * (q > .3 ? 1 : q > -.5 ? .6 : .1));
            Dot(s.X, s.Y, 1, 1, c);
            if (s.Big && q > .2) { Dot(s.X - 1, s.Y, 3, 1, c); Dot(s.X, s.Y - 1, 1, 3, c); }
        }
        for (int c = 0; c < 7; c++) {
            double wide = W * (.22 + .2 * Noise(c, 11)), y = n.Ground * (.3 + .62 * Noise(c, 12)), x = (Noise(c, 13) * (W + 2 * wide) + t * (1.2 + 2.2 * Noise(c, 14))) % (W + 2 * wide) - wide;
            for (int r = 0; r < 4; r++) {
                double q = 1 - Math.Abs(r - 1.6) / 3;
                Dot(Math.Round(x + (1 - q) * wide * .5 + 5 * Noise(c, r)), Math.Round(y + r * 2), Math.Round(wide * q), 2, n.Cloud.At(.2 + .1 * Noise(c, 15)));
            }
        }
        d.Put("night/front", new(ox, 0, W * k, H * k));
        foreach (var w in n.Windows) {
            double q = Noise(Math.Floor(t * 5 + w.P * 9), w.P);
            var c = n.Lit[q > .9 ? 2 : q > .55 ? 1 : 0];
            Dot(w.X, w.Y, w.W, w.H, c);
            Dot(w.X - 1, w.Y - 1, w.W + 2, w.H + 2, c.At(.16));
        }
        foreach (var (x, y) in n.Flags) for (int i = 0; i < 8; i++) Dot(x + i, y + Math.Round(Math.Sin(t * 5 - i * .8) * (i / 7.0)), 1, Math.Max(1, 5 - i / 2), n.Flag);
        foreach (var (x, y) in n.Smoke) for (int i = 0; i < 9; i++) {
            double age = (t * .22 + i / 9.0 + Noise(x, 1)) % 1, r = 1.5 + age * 7, sx = Math.Round(x + age * 22 + Math.Sin(age * 9 + x) * 2), sy = Math.Round(y - age * 42);
            var c = n.Cloud.At(.34 * (1 - age));
            Dot(sx - Math.Round(r), sy - Math.Round(r * .7), Math.Round(2 * r), Math.Round(1.4 * r), c);
            Dot(sx - Math.Round(r * .6), sy - Math.Round(r), Math.Round(1.2 * r), Math.Round(2 * r), c);
        }
        // The hands of the clock on its tower.
        if (n.Hands is { } h) foreach (var (turn, len) in ((double, double)[])[(t / 9, .92), (t / 108 + 4.1, .6)]) for (int i = 0; i <= h.R * len; i++) Dot(Math.Round(h.X + Math.Sin(turn) * i), Math.Round(h.Y - Math.Cos(turn) * i), 1, 1, "#2c1710");
        for (int i = 0; i < 6; i++) Dot(Math.Round((t * (2 + i * .7) + Noise(i, 5) * W) % (W * 1.6) - W * .4), n.Ground + 2 + i * 3, Math.Round(W * (.4 + .3 * Noise(i, 6))), 3, n.Mist.At(.09));
    }
}

/// <summary>All games against the computer (solomenu.tsx): story mode, the Road and free play, each with a picture; below them the smaller ones.</summary>
public sealed class Solo(App app) : Page(app) {
    protected override float Full => RoadPage.Broad(D);
    readonly DailyPanel daily = new(app);
    readonly WeeklyPanel weekly = new(app);
    readonly Runs road = RoadWay.Load(app);
    static readonly Card[] free = [Card.Number(Suit.Spades, 7), Card.Wizard(1), Card.Number(Suit.Hearts, 11)];
    /// <summary>What there is to find on the Road, laid out for the picture.</summary>
    static readonly string[] finds = ["beads", "horn", "crown", "spyglass", "coin"];
    const float Gap = 16;

    protected override void Inside() {
        Head("Solo", "You against computer players, whenever you like.");
        // Online it is another game, but there is only one way in: this page is what the program begins with.
        float right = X + Full;
        Box Corner(float w) { right -= w; var q = new Box(right, Top, w, 44); right -= 14; return q; }
        Press("honours", Corner(170), "Achievements", () => App.Go(new HonoursPage(App)), Desktop.Look.Paper);
        if (Ui.Button("stats", Corner(160), "", Desktop.Look.Paper, inside: (b, c) => StatsPage.Label(D, b, c))) Then = () => App.Go(new StatsPage(App));
        Press("online", Corner(200), App.Net.Seated ? "Back to your room" : "Play online", App.Net.Enter);

        // The big three.
        var (beaten, list, next, faces) = Story.SoFar(App.Save);
        Choice(0, "Story mode", b => D.Fan([.. faces.Select(Story.CardOf)], b.Cx, b.Cy + 5, .45f), $"Nine bosses with tricks of their own, and {Theme.Dress(Bosses.ById("jester")).Name.Replace("The ", "the ")} at the end.",
            KeptGames.StoryNote(App) ?? (next is null ? $"All {list.Length} beaten!" : next.Secret ? "All nine beaten. But someone else is waiting…" : beaten == 0 ? $"First up: {next.Name} {next.Title}" : $"{beaten} of {list.Length} beaten. Next: {next.Name} {next.Title}"),
            "story", beaten == 0 ? "Start the story" : "Continue the story", () => App.Go(new Story(App)), "story");
        // The hardest road you have been on says the most.
        RoadLevel? top = road.Best.Count > 0 ? road.Best.Keys.Max() : null;
        bool never = road.Run is null && top is null && road.Last is null;
        Choice(1, "The Road", b => {
            float x = b.Cx - (4 * 56 + 80 + 4 * 6) / 2f;
            for (int i = 0; i < finds.Length; i++) { float s = i == 2 ? 80 : 56; D.Put($"thing/{finds[i]}", new(x, b.B - 9 - s, s, s)); x += s + 6; }
            if (never) Fresh(D, b.R - 54, b.Y + 8);
        }, "Up to 15 bosses, one life, and a keepsake before every fight.",
            road.Run is { } run ? $"On the way ({run.Level}): {RoadScore.BossesText(run.Bosses, run.Level)}, {Numbers.Big(run.Life)} life" : top is { } d ? $"Best ({d}): {RoadScore.BossesText(road.Best[d].Bosses, d)}" : "No road is like the last one.",
            "road", road.Run is null ? "Set out" : "Walk on", () => RoadWay.Go(App), "road");
        Choice(2, "Free play", b => D.Fan(free, b.Cx, b.Cy + 5, .45f), "A normal game against bots: you choose how many and how strong.", KeptGames.FreeNote(App) ?? "More modes and options if you like.", "free", "Set up a game", () => App.Go(new FreePlay(App)), "round");

        // The smaller ones share a row, however many there are.
        List<Action<Box>> small = [b => { if (daily.Show(b)) Then = () => DailyDeal.Open(App); }];
        small.Add(b => { if (weekly.Show(b)) Then = () => WeeklyChallenge.Open(App); });
        small.Add(b => { if (Small(App, b, "Sealed Fate", null, "A game of its own: seals instead of bids, and the fewest points win.", "sealed", "Play Sealed Fate", Desktop.Look.Wood, SealedSetup.Chapter)) Then = () => App.Go(new SealedSetup(App)); });
        float y = Top + 84 + Tall + Gap, w = (Full - (small.Count - 1) * Gap) / small.Count;
        for (int i = 0; i < small.Count; i++) small[i](new(X + i * (w + Gap), y, w, Bottom - 44 - Gap - y));

        Ui.First("story");
        Press("quit", new(X, Bottom - 44, 150, 44), "Quit the game", App.Quit);
        Press("guide", new(X + 164, Bottom - 44, 150, 44), "How to play", () => App.Go(new Guide(App, App.Home, leads: true)));
        Press("settings", new(X + 328, Bottom - 44, 150, 44), "", () => App.Go(new SettingsPage(App)), inside: (q, c) => { SettingsPage.Gear(D, q.X + 28, q.Cy, c); D.Text("Settings", q.X + 50, q.Cy, 20, c); });
        if (Ui.Pressed(Key.Esc)) Then = () => App.Go(new Title(App));
    }
    const float Tall = 310;
    /// <summary>One of the big three: its picture on a small stage, what it is, how it stands, and the way in.</summary>
    void Choice(int place, string name, Action<Box> picture, string about, string note, string id, string label, Action go, string show) {
        float w = (Full - 2 * Gap) / 3;
        var b = new Box(X + place * (w + Gap), Top + 84, w, Tall);
        D.Sheet(b, Light);
        var stage = new Box(b.X + 3, b.Y + 3, b.W - 6, 112);
        D.Fill(stage, "#241c33");
        D.Fill(stage with { Y = stage.B - 28, H = 28 }, Ink);
        D.Fill(stage with { Y = stage.B - 25, H = 25 }, "#1c2b23");
        D.Clip(stage);
        picture(stage);
        D.Unclip();
        D.Fill(stage with { Y = stage.B, H = 3 }, Ink);
        float x = b.X + 17, room = b.W - 34, y = stage.B + 15;
        D.Text(name, x, y + 12, 28, Ink);
        Watch.Offer(App, show, b.R - 14, y + 9, App.Home, high: 28);
        y += 31;
        y += D.Para(about, x, y, room, 19, Ink, 1.08f) + 5;
        D.Para(note, x, y, room, D.Fit(note, room, 17, 14), Muted, 1.08f); // one line: a second one would touch the button
        Press(id, new(x, b.B - 60, room, 46), label, go, Desktop.Look.Gold, 22);
    }
    /// <summary>A small sign on what somebody hasn't tried yet.</summary>
    static void Fresh(Draw d, float x, float y) { var q = new Box(x, y, 46, 24); d.Sheet(q, Crimson, 2, 0); d.Text("New", q.Cx, q.Cy, 17, Cream, .5f); }
    /// <summary>One of the smaller ones, in a column with its button at the bottom; alone in its row, with the button beside the words. `beside`: small, next to the title. Was the button pressed?</summary>
    public static bool Small(App app, Box b, string title, string? beside, string about, string id, string label, Look look, string? show = null) {
        var (d, ui) = (app.Draw, app.Ui);
        bool wide = b.W > 640;
        const float pad = 19;
        float w = b.W - 2 * pad, button = wide ? Math.Max(280, ui.Wide(label)) : w, room = wide ? w - button - pad : w;
        d.Sheet(b, Light);
        float x = b.X + pad, y = wide ? b.Cy - 42 : b.Y + 11, at = d.Text(title, x, y + 14, 28, Ink);
        if (show is not null) Watch.Offer(app, show, b.R - 14, y + 11, app.Home, high: 28);
        if (beside == "New") Fresh(d, x + at + 12, y + 2); else if (beside is not null) d.Text(beside, x + at + 12, y + 16, 20, Muted);
        float size = 19;
        while (!wide && size > 14 && d.Height(about, size, room, 1.05f) > b.B - 72 - y - 35) size -= .5f;
        d.Para(about, x, y + 35, room, size, Ink, 1.05f);
        return ui.Button(id, wide ? new(b.R - pad - button, b.Cy - 26, button, 52) : new(x, b.B - pad - 48, w, 48), label, look, size: 20);
    }
}

public sealed class FreePlay(App app) : Page(app) {
    static string[] names => Daily.Names;
    readonly Options o = app.Options;
    string name = app.Save.Name;
    OptionSheet? made;
    OptionSheet sheet => made ??= new(App, o, () => App.Go(this));
    bool more;

    protected override void Inside() {
        Head("Free play", "You against bots. Bots only see what a player in their seat would see.");
        float y = Top + 86, right = X + 424;
        D.Text("Players", X, y + 14, 24, Ink); D.Text("Rules", right, y + 14, 24, Ink);
        y += 38;
        D.Text("Your name", X, y + 10, 20, Ink);
        Ui.Input("name", new(X, y + 24, 408, 43), ref name, Save.NameMax);
        D.Text("Opponents", X, y + 86, 20, Ink);
        int step = Ui.Step("bots", new(X, y + 100, 408, 43), $"{o.Players - 1} bots ({o.Players} players)", o.Players > 3, o.Players < 12);
        if (step != 0) { o.Players += step; sheet.Fix(); }
        D.Text("Bot difficulty", X, y + 163, 20, Ink);
        for (int i = 0; i < 3; i++) { var l = (Level)i; var (n, about) = Words.Level(l); if (Ui.Tick($"level:{l}", new(X, y + 176 + i * 87, 408, 81), n, about, o.Level == l, radio: true)) o.Level = l; }

        // The base game in three lines.
        var box = new Box(right, y, 408, 268);
        D.Sheet(box, Light, 3, 0);
        float at = box.Y + 14;
        foreach (var rule in (string[])["{b Bid} how many tricks you will win. Exactly right: 20 + 10 per trick. Wrong: −10 for each trick you were off.", "{b Follow} the colour that was led, or play trump. Sorcerers and Jesters are always allowed.", "{b No trump} turned up? Then the colour that was led is the one to beat, trick by trick."]) {
            D.Fill(right + 18, at + 8, 6, 6, Ink);
            at += D.Para(Theme.Say(rule), right + 34, at, 358, 18, Ink, 1.15f) + 7;
        }
        D.Para(Theme.Say(sheet.Deck()), right + 18, at + 2, 374, 16, Muted, 1.15f);
        var on = o.On;
        var b = new Box(right, box.B + 14 + sheet.Length(right, box.B + 14), 408, 60);
        if (Ui.Button("more", b with { H = 54 }, "Additional game modes and options", Desktop.Look.Plum, size: 19)) more = true;
        D.Para(on.Length == 0 ? "All off." : Theme.Say($"On: {string.Join(" · ", on)}"), right, b.B + 6, 408, 17, on.Length == 0 ? Muted : Crimson, 1.15f);

        int count = o.Players - 1;
        var label = $"Start: you vs {count} {o.Level.ToString().ToLowerInvariant()} bots";
        float w = Ui.Wide(label);
        bool waits = KeptGames.OfferFree(App, new(X + Wide - 580, Top - 4, 580, 52));
        Press("start", new(X, Bottom - 44, w, 44), label, Start, waits ? Desktop.Look.Wood : Desktop.Look.Gold);
        Press("back", new(X + w + 12, Bottom - 44, 84, 44), "Back", () => App.Go(new Solo(App)));
        if (Ui.Pressed(Key.Esc)) Then = () => App.Go(new Solo(App));
        if (!waits) Ui.First("start");
        if (more) more = sheet.Show();
    }
    void Start() {
        var mine = name.Trim() is { Length: > 0 } typed ? typed : "You";
        if (mine != "You") App.Save.Name = mine; // "You" is nobody's name when you play online
        int n = o.Players;
        var bots = names.ToArray();
        Random.Shared.Shuffle(bots);
        var seats = Enumerable.Range(1, n - 1).Select(i => new Player($"bot{i}", bots[i - 1], true)).ToList();
        // You sit at a random seat among the bots.
        seats.Insert(Random.Shared.Next(n), new(Battle.You, mine));
        var level = o.Level;
        KeptGames.RoomForFree(App, () => KeptGames.Begin(App, new FreeGame([.. seats], [.. seats.Select(_ => level)], o.Setup(Random.Shared.Next(n)).Build(), App.Seed())));
    }

}

/// <summary>The options of a game as they are chosen, for free play and for the host of an online room.</summary>
public sealed class OptionSheet(App app, Options o, Action? back = null) {
    readonly Draw D = app.Draw;
    readonly Ui Ui = app.Ui;

    /// <summary>Full or short game, side by side (D-108); how much room they take.</summary>
    public float Length(float x, float y) {
        int full, brief;
        try { (full, brief) = (Lengths().Standard, o.Setup().ShortRounds()); } catch (Exception e) when (e is ArgumentException or InvalidOperationException) { return 0; }
        if (full == brief) return 0; // a tiny deck: there is nothing to choose
        foreach (var (id, title, rounds, isShort, left) in ((string, string, int, bool, float)[])[("full", "Full game", full, false, x), ("short", "Short game", brief, true, x + 208)]) {
            bool on = o.Rounds is null && o.Short == isShort;
            if (Ui.Button($"length:{id}", new(left, y, 200, 50), "", Desktop.Look.Paper, inside: (b, c) => {
                if (on) D.Fill(b.Grow(-3), "#24549c");
                D.Text(title, b.Cx, b.Y + 17, 19, on ? "#fff8e6" : c, .5f);
                D.Text($"{rounds} rounds, about {About(o.Players, rounds, (o.Mods & Mods.Stacked) != 0)} min", b.Cx, b.Y + 36, 15, on ? "#dbe6f7" : Muted, .5f);
            })) (o.Rounds, o.Short) = (null, isShort);
        }
        return 62;
    }
    /// <summary>Minutes, to the nearest five.</summary>
    static double About(int players, int rounds, bool stacked) => Math.Max(5, Math.Round(Engine.Setup.Minutes(players, rounds, stacked ? Engine.Setup.StackedCards : 1) / 5, MidpointRounding.AwayFromZero) * 5);
    /// <summary>A shorter game than was chosen, or another deck, when the choice no longer fits.</summary>
    public void Fix() {
        try { o.Setup().Build(); } catch (Exception e) when (e is ArgumentException or InvalidOperationException) { o.Rounds = null; }
    }
    /// <summary>The deck and the length of the game, in words.</summary>
    public string Deck() {
        try {
            var c = o.Setup().Build();
            return $"{c.Players} players: {c.Deck.Size}-card deck ({c.Deck.Suits.Length} colours of 1–{c.Deck.MaxRank}, {c.Deck.Wizards} Sorcerers, {c.Deck.Jesters} Jesters) · {c.Rounds} rounds, about {About(c.Players, c.Rounds, c.PerTrick > 1)} minutes";
        } catch (Exception e) when (e is ArgumentException or InvalidOperationException) { return o.Problem ?? e.Message; }
    }

    /// <summary>All options, over the page. Returns whether it stays open.</summary>
    public bool Show() {
        bool more = true;
        using var _ = Ui.Layer();
        var b = Ui.Panel(Math.Min(D.W - 60, 1240), 716);
        float col = (b.W - 30) / 2, left = b.X, right = b.X + col + 30, y = b.Y;
        void Mode(Mods m, string? instead = null, bool can = true) {
            var (title, about) = (Guide.Mode(Watch.Of(m)!).Name, Theme.Say(instead ?? Guide.Mode(Watch.Of(m)!).Line));
            bool on = (o.Mods & m) != 0 && can;
            // Beside it the example and the lesson; they lead back to this page as it is.
            var show = Watch.Of(m)!;
            float w = Watch.Wide(D, size: 17), ways = back is null ? 0 : w + 8;
            if (back is not null) {
                Watch.Offer(app, show, left + col, y + 18, back, false, high: 36);
                if (Ui.Button($"learn:{show}", new(left + col - w, y + 42, w, 36), "Lesson", Desktop.Look.Paper, size: 17)) app.Then(() => Tutor.Start(app, show, back));
            }
            if (Ui.Tick($"mod:{m}", new(left, y, col - ways, 78), title, about, on, size: 15.5f) && can) { o.Mods ^= m; if (m == Mods.DoubleEdge && (o.Mods & m) == 0) o.Mods &= ~Mods.DoubleEdgeOnce; }
            y += 85; // seven of them, and a line below for the sword
        }
        D.Text("Game modes", left, y + 10, 22, Ink);
        D.Text("They can be combined.", left + col, y + 10, 16, Muted, 1);
        y += 28;
        Mode(Mods.Wheel);
        Mode(Mods.HalfBlind);
        Mode(Mods.Teams, o.Players % 2 == 0 ? null : $"Partners sit opposite each other; the team total wins. Needs an even number of players (now {o.Players}).", o.Players % 2 == 0 || (o.Online && (o.Mods & Mods.Teams) != 0)); // in a room they can always be switched off
        Mode(Mods.SideBets);
        Mode(Mods.DoubleEdge);
        Mode(Mods.Chaos);
        Mode(Mods.Stacked);
        if ((o.Mods & Mods.DoubleEdge) != 0) {
            bool once = (o.Mods & Mods.DoubleEdgeOnce) != 0;
            if (Ui.Button("once", new(left, y, col, 38), once ? "Each player at most once per round" : "A player can be targeted any number of times", Desktop.Look.Paper, size: 17)) o.Mods ^= Mods.DoubleEdgeOnce;
        }

        y = b.Y;
        D.Text("Deck and length", right, y + 10, 22, Ink);
        y += 28;
        // Twelve players with stacked decks have the most to choose: then everything here stands closer together.
        bool full = o.Players == 12 && (o.Mods & Mods.Stacked) != 0;
        float step = full ? 44 : 47, rule = full ? 82 : 87;
        void Line(string id, string title, string value, bool less, bool more, Action<int> go) {
            D.Text(title, right, y + 20, 19, Ink);
            int s = Ui.Step(id, new(right + 170, y, col - 170, 40), value, less, more);
            if (s != 0) { go(s); Fix(); }
            y += step;
        }
        Line("extra", "Extra colours", o.Extra switch { 0 => "None", 1 => "+ Pearl (white)", _ => "+ Pearl & Onyx (black)" }, o.Extra > 0, o.Extra < 2, s => o.Extra += s);
        if ((o.Mods & Mods.Stacked) != 0) Line("decks", "Stacked decks", o.Decks == 3 ? "Three" : "Two", o.Decks > 2, o.Decks < 3, s => o.Decks += s);
        // Numbers to type in; the arrows do it too. Too low becomes the lowest, too high the highest (D-103).
        void Typed(string id, string title, ref int? value, int usual, int least, int most) {
            D.Text(title, right, y + 20, 19, Ink);
            if (Ui.Number(id, new(right + 170, y, col - 170, 40), ref value, usual, least, most)) Fix();
            y += step;
        }
        Typed("per", "Cards per colour", ref o.PerColour, Usual(), Engine.Setup.MinCards, Engine.Setup.MaxCards);
        var (standard, most) = Lengths();
        // The number of a full game typed in is the full game; an empty field is the length chosen on the page.
        int brief = 0;
        if (o.Short) try { brief = o.Setup().ShortRounds(); } catch (Exception e) when (e is ArgumentException or InvalidOperationException) { }
        Typed("rounds", "Rounds", ref o.Rounds, brief > 0 ? brief : standard, 1, most);
        if (o.Rounds == standard) (o.Rounds, o.Short) = (null, false);
        string[] decks = ["balanced", "proportional", "conservative"], about = ["Balanced", "More specials", "Fewer specials"];
        int deck = Math.Max(0, Array.IndexOf(decks, o.Preset)); // a newer server may have others
        if (o.Players == 12) {
            var cards = "";
            try { var c = (o.Setup() with { Rounds = null }).Build().Deck; cards = $": 1–{c.MaxRank}, {c.Wizards} Sorcerers, {c.Jesters} Jesters"; } catch (Exception e) when (e is ArgumentException or InvalidOperationException) { }
            Line("deck", "12-player deck", Theme.Say(about[deck] + cards), deck > 0, deck < 2, s => o.Preset = decks[deck + s]);
        }
        y += full ? 4 : 8;
        D.Text("Change a base rule", right, y + 10, 22, Ink);
        y += 28;
        void Rule(string id, string title, string text, ref bool on) { if (Ui.Tick(id, new(right, y, col, rule - 7), Theme.Say(title), Theme.Say(text), on, size: 15.5f)) on = !on; y += rule; }
        Rule("rule:dealer", "The dealer picks trump", "When a Sorcerer is turned up, the dealer chooses the trump colour. With a Jester, and in the last round, there is no trump.", ref o.DealerPicks);
        Rule("rule:void", "Trump only when you can't follow", "If you have the colour that was led, you must play it (or a Sorcerer or Jester).", ref o.OnlyIfVoid);
        Rule("rule:any", "Any card after a Sorcerer", "When a trick opens with a Sorcerer, everyone after it may play any card.", ref o.AnyAfterWizard);
        Rule("rule:sum", "Bids can't add up", "The last bidder may not make the bids add up to the number of tricks, so someone is sure to miss.", ref o.NoSum);
        if (Ui.Button("done", new(b.R - 150, b.B - 40, 150, 44), "Done", Desktop.Look.Gold)) more = false;
        if (o.Any && Ui.Button("reset", new(b.R - 330, b.B - 40, 168, 44), "All off", Desktop.Look.Paper)) o.Reset();
        Ui.First("done");
        if (Ui.Pressed(Key.Esc)) more = false;
        return more;
    }
    /// <summary>How many cards a colour has if nobody chooses a number.</summary>
    int Usual() {
        var was = (o.Rounds, o.PerColour);
        try { (o.Rounds, o.PerColour) = (null, null); return o.Setup().Build().Deck.MaxRank; } catch (Exception e) when (e is ArgumentException or InvalidOperationException) { return 13; } finally { (o.Rounds, o.PerColour) = was; }
    }
    (int Standard, int Most) Lengths() {
        int? was = o.Rounds;
        try { o.Rounds = null; return o.Setup().Limits(); } catch (Exception e) when (e is ArgumentException or InvalidOperationException) { return (1, 1); } finally { o.Rounds = was; }
    }
}

/// <summary>Story mode: the nine bosses, opened one after another, and a tenth who comes when they are all beaten.</summary>
public sealed class Story(App app) : Page(app) {
    /// <summary>After so many lost battles against a boss the next one opens anyway: nobody gets stuck.</summary>
    const int OpenAfter = 3;
    static readonly Boss[] nine = [.. Bosses.All.Where(b => !b.Secret)];
    static readonly Dictionary<string, Suit> suits = new() { ["goblin"] = Suit.Clubs, ["witch"] = Suit.Clubs, ["crusader"] = Suit.Diamonds, ["basilisk"] = Suit.Clubs, ["hydra"] = Suit.Spades, ["sphinx"] = Suit.Diamonds, ["dragon"] = Suit.Hearts, ["lich"] = Suit.Spades,
        ["queen"] = Suit.Hearts, ["golem"] = Suit.Diamonds, ["kraken"] = Suit.Spades, ["giant"] = Suit.Clubs, ["siren"] = Suit.Hearts };
    public static Card CardOf(Boss b) => b.Card == "wizard" ? Card.Wizard(1) : b.Card == "jester" ? Card.Jester(1) : Card.Number(suits.GetValueOrDefault(b.Id, Suit.Hearts), int.Parse(b.Card));
    static bool All(Save s) => nine.All(b => s.Story[b.Id].Beaten);
    static bool Open(Save s, Boss b) {
        if (b.Secret) return All(s);
        int i = Array.FindIndex(nine, x => x.Id == b.Id);
        return i <= 0 || s.Story[nine[i - 1].Id] is { Beaten: true } or { Losses: >= OpenAfter };
    }
    public static Boss? After(Save s, Boss b) {
        if (b.Secret) return null;
        int i = Array.FindIndex(nine, x => x.Id == b.Id) + 1;
        var next = i < nine.Length ? nine[i] : null;
        if (All(s) && !s.Story[Bosses.All.First(x => x.Secret).Id].Beaten && next is null) return Bosses.All.First(x => x.Secret);
        return next is not null && Open(s, next) ? next : null;
    }
    /// <summary>For the solo page: how far the story is, who comes next, and three faces for the picture.</summary>
    public static (int Beaten, Boss[] List, Boss? Next, Boss[] Faces) SoFar(Save s) {
        Boss[] list = [.. (All(s) ? Bosses.All : nine).Select(Theme.Dress)];
        int i = Array.FindIndex(list, b => !s.Story[b.Id].Beaten && Open(s, b)), mid = Math.Clamp(i < 0 ? nine.Length - 2 : i, 1, nine.Length - 2);
        return (list.Count(b => s.Story[b.Id].Beaten), list, i < 0 ? null : list[i], nine[(mid - 1)..(mid + 2)]);
    }

    protected override void Inside() {
        var s = App.Save;
        var level = s.Level;
        var (_, list, next, _) = SoFar(s);
        Head("Story mode", Theme.Story(list.Length > 9) ?? (list.Length > 9 ? "The Jester was only the messenger. The one who dealt the first card has taken his seat."
            : "The Jester has challenged the whole kingdom, and eight players guard the way to his table. Points you score hurt your opponent, points you lose hurt you."), $"{list.Count(b => s.Story[b.Id].Stars.GetValueOrDefault(level) > 0)} of {list.Length} beaten on {level}");
        App.Levels(X, Top + 102);
        void Here() => App.Go(new Story(App));
        float side = Watch.Offer(App, "story", X + Wide, Top + 121, Here, label: "Watch a battle", high: 38) - 9, learn = Ui.Wide("Play the lesson", 17);
        if (Ui.Button("learn", new(side - learn, Top + 102, learn, 38), "Play the lesson", Desktop.Look.Paper, size: 17)) Then = () => Tutor.Start(App, Lessons.Battle.Id, Here);
        // The nine are beaten: the Sorcerer comes by himself, once. After that he waits here.
        if (App.Cover is null && All(s) && s[Summon.SeenKey] is null) Then = () => Entrance.Choose(App, list[^1]);
        const float w = 157, h = 184;
        for (int i = 0; i < list.Length; i++) {
            var boss = list[i];
            bool open = Open(s, boss), here = boss == next;
            var b = new Box(X + i % 5 * (w + 11.75f), Top + 182 + i / 5 * (h + 13), w, h);
            var id = $"boss:{boss.Id}";
            bool hit = Ui.Hit(id, b, open), up = open && (Ui.Hover(id) || Ui.Marked(id));
            if (here) D.Fill(b.Grow(4), Gold);
            D.Sheet(b, !open ? "#ded0aa" : here ? "#f6dc95" : up ? "#fff6dd" : Light, 3, open ? 4 : 0);
            var card = (X: b.Cx, Y: b.Y + 70 - (up ? 4 : 0), Z: .5f);
            if (App.Cover is Entrance e && e.Boss.Id == boss.Id) { } // its card has left the tile
            else if (open) D.Card(CardOf(boss), card.X, card.Y, card.Z); else D.Back(b.Cx, b.Y + 70, .5f, a: .5);
            var name = open ? boss.Name : $"Boss {i + 1}";
            D.Text(name, b.Cx, b.Y + 143, D.Fit(name, w - 16, 19), Ink, .5f);
            if (open) App.Stars(b.Cx, b.Y + 165, s.Story[boss.Id].Stars.GetValueOrDefault(level), 18); else D.Text("Locked", b.Cx, b.Y + 165, 16, Muted, .5f);
            Ui.Mark(id, b);
            if (hit) Then = () => Entrance.Choose(App, boss, card);
        }
        Back(() => App.Go(new Solo(App)));
        // A battle that waits is worth more than how it all works.
        if (KeptGames.OfferBattle(App, new(X + 100, Bottom - 48, Wide - 100, 52))) return;
        if (next is not null) Ui.First($"boss:{next.Id}");
        D.Para($"Beat a boss at any difficulty to open the next one. After {OpenAfter} lost battles it opens anyway.{(list.Length > 9 ? "" : " They say something happens when all nine are beaten.")}", X + 110, Bottom - 42, Wide - 110, 17, Muted, 1.2f);
    }
}

/// <summary>Before a battle: who it is, how it plays, what its own rules do.</summary>
public sealed class Meet : Page {
    Boss boss;
    readonly string line;
    double start, showAt, shown;
    /// <summary>The entrance that lies over the page: it still has the card.</summary>
    Entrance? coming;
    /// <summary>On the Road (D-157): how the run stands instead of the choice of a difficulty, and other words about life.</summary>
    readonly Run? run;
    readonly Pointed pointed;
    bool asking;
    public Meet(App app, Run run, Entrance? coming = null) : this(app, run.Boss!, coming, run) { }
    public Meet(App app, Boss boss, Entrance? coming = null, Run? run = null) : base(app) {
        (this.boss, this.coming, this.run) = (boss = run is null ? Theme.Dress(boss) : RoadWay.Dressed(boss), coming, run);
        pointed = new(app.Ui);
        var greet = boss.Lines["greet"];
        line = coming?.Line ?? greet[Random.Shared.Next(greet.Length)];
        // What it said on its way in is there at once; after a short entrance it is still to come.
        start = app.Ui.Now + (coming is null ? 0 : coming.Short ? 1e9 : -1e9);
        showAt = start + 700;
    }
    public override void Dressed() => boss = run is null ? Theme.Dress(boss) : RoadWay.Dressed(boss);
    /// <summary>Where its card lies.</summary>
    public (float X, float Y, float Z) CardAt => run is null ? (X + 84, D.H / 2, 1.12f) : (X + 118, D.H / 2, 1.5f);
    protected override float Full => run is null ? Wide : RoadPage.Broad(D);
    /// <summary>The entrance is over, its card has landed. After a short one the boss still shows what it can do.</summary>
    public void Landed() {
        if (coming!.Short) (start, showAt) = (Ui.Now - 500, Ui.Now + 250); else showAt = shown = -1e9;
        coming = null;
    }
    protected override void Inside() {
        var level = App.Save.Level;
        var b = run is null ? boss.At(level) : boss;
        double t = Ui.Now - start;
        // Its card comes down, and it shows what it can do; a click, and it does it again.
        float e = (D.Calm ? 1 : (float)Math.Clamp(t / 420, 0, 1)) - 1, land = 1 + 2.2f * e * e * e + 1.2f * e * e;
        var (cx, cy, z) = CardAt;
        cy -= (1 - land) * 420;
        var card = Story.CardOf(boss);
        if (Ui.Hit("card", Box.Mid(cx, cy, CardW * z, CardH * z))) { if (boss.Secret && Cover.Wanted(App)) Then = () => App.Lay(new Summon(App, boss, run: run)); else showAt = Ui.Now; }
        if (coming is null && showAt != shown && Ui.Now >= showAt) {
            App.Effects.Stop();
            App.Sound.Hush("show");
            App.Effects.Play(card, cx, cy, z, shown = showAt);
            App.Sound.Card(card, cx / D.W, "show");
        }
        float left = run is null ? 204 : 272, x = X + left, w = Full - left, y = Top + 2;
        (Keepsake What, Box At)? tip = null;
        if (run is not null) {
            // The way so far, your life, and what you carry.
            bool far = run.Order.Length > 12, on = run.Level == RoadLevel.Endless;
            float cell = on ? 31 : far ? 36 : 42, gap = on ? 4 : far ? 5 : 7, way = RoadWay.Way(D, run, x + 4, y + 3, cell, gap);
            RoadWay.LifeLine(D, run, x + w, y + 22, Math.Min(200, w - way - (on ? 330 : 190)));
            y += 52;
            if (run.Kit.Length > 0) { tip = RoadWay.Carried(App, run, x + 2, y, w - 4, 44); y += 56; }
            D.Fill(x, y, w, 3, Gold);
            y += 12;
        }
        float nw = D.Text(b.Name + " ", x, y + 22, 40, Ink);
        D.Text(b.Title, x + nw, y + 25, 24, Muted);
        y += 62;
        // What it says, letter by letter.
        var bubble = new Box(x, y, Math.Min(w, D.Width(line, 22) + 34), D.Height(line, 22, w - 34, 1.15f) + 20);
        D.Triangles([(x - 14, y + 22, Ink), (x + 2, y + 10, Ink), (x + 2, y + 34, Ink)]);
        D.Sheet(bubble, "#fffaf0", 3, 0);
        D.Triangles([(x - 8, y + 22, "#fffaf0"), (x + 4, y + 13, "#fffaf0"), (x + 4, y + 31, "#fffaf0")]);
        D.Speak(line, x + 17, y + 10, w - 34, 22, 1.15f, t - 500);
        y = bubble.B + 12;
        var parts = new List<(string Head, string Text)> { ($"How {(b.Heads.Length > 0 ? "it" : b.Name)} plays", b.Strategy) };
        parts.AddRange(b.Twists.Select(r => ($"Boss rule: {Theme.Say(r.Title)}", Theme.Say(r.Text))));
        parts.Add(("Life", run is not null ? RoadWay.LifeOf(run, b) : $"You {b.Life.You}, {b.Name} {b.Life.Boss}. Whoever runs out first loses; after {b.Rounds} rounds the healthier one wins. A draw is settled with the coin."));
        string[] others = [.. b.Heads, .. b.Bystanders];
        parts.Add(("", b.Heads.Length > 0 ? $"At the table: {string.Join(", ", others.Prepend(b.Name))}." : $"Also at the table: {string.Join(" and ", others)}. {(b.Ganged ? "They help the boss." : "They only play cards.")}"));
        // As big as there is room for.
        float size = run is null ? 20 : 22;
        float Tall() => parts.Sum(p => (p.Head == "" ? 0 : size * 1.08f) + D.Height(p.Text, size, w, 1.08f) + size * .5f);
        while (size > 15 && y + Tall() > Bottom - (run is null ? 130 : 56)) size -= .5f;
        foreach (var (head, text) in parts) {
            if (head != "") { D.Text(head, x, y + size * .54f, size, Crimson); y += size * 1.08f; }
            y += D.Para(text, x, y, w, size, head == "" ? Muted : Ink, 1.08f) + size * .5f;
        }
        if (run is not null) {
            Press("fight", new(x, Bottom - 44, 130, 44), "Fight", () => Entrance.Fight(App, run), Desktop.Look.Gold, 22);
            Press("back", new(x + 144, Bottom - 44, 160, 44), "Stop for today", App.Home);
            if (Ui.Button("over", new(x + 318, Bottom - 44, Ui.Wide(RoadWay.Over) + 40, 44), RoadWay.Over, key: Shortcut.Cap(Cmd.Again)) || Ui.Pressed(Cmd.Again)) asking = true;
            Ui.First("fight");
            if (Ui.Pressed(Key.Esc)) Then = App.Home;
            Alive();
            if (pointed.Now(tip) is { } keep) Keeps.Popup(D, keep.What, keep.At);
            if (asking) using (Ui.Layer()) App.Ask(RoadWay.OverTitle, RoadWay.Ending(run.Score, run.Level), RoadWay.Over, Cmd.Again, () => RoadWay.Begin(App, run.Level), () => asking = false, "Keep going");
            return;
        }
        App.Levels(x, Bottom - 122);
        // The battle that waits is against this one: on with it first. It keeps the difficulty it began with.
        var kept = KeptGames.Battle(App) is { } k && ((StoryBattle)k.From).Boss == boss.Id ? k : null;
        float at = x;
        if (kept is not null) { var label = $"Go on: round {kept.State.Round}"; Press(KeptGames.GoOn, new(x, Bottom - 44, Ui.Wide(label), 44), label, () => App.Go(KeptGames.TableOf(App, kept)), Desktop.Look.Gold); at += Ui.Wide(label) + 12; }
        Press("fight", new(at, Bottom - 44, 110, 44), "Fight", () => KeptGames.RoomForBattle(App, () => Entrance.Fight(App, boss)), kept is null ? Desktop.Look.Gold : Desktop.Look.Wood);
        Press("back", new(at + 122, Bottom - 44, 130, 44), "All bosses", () => App.Go(new Story(App)));
        int stars = App.Save.Story[boss.Id].Stars.GetValueOrDefault(level);
        if (stars > 0) App.Stars(at + 310, Bottom - 22, stars, 24);
        Ui.First(kept is null ? "fight" : KeptGames.GoOn);
        if (Ui.Pressed(Key.Esc)) Then = () => App.Go(new Story(App));
        Alive();
        // Last, so that it stands in front of everything when it comes out.
        void Alive() {
            if (coming is not null) return;
            D.Alive(card, cx, cy, z, (1 - land) * 30, (float)((Ui.Now - showAt) / ShowMs(card)), behind: () => App.Particles.Show(true));
            App.Particles.Show(false);
        }
    }
    public static void Fight(App app, Boss boss) => app.Go(Table(app, boss));
    /// <summary>The table for the battle, with the cards about to be dealt.</summary>
    public static Table Table(App app, Boss boss) => Table(app, boss, app.Save.Level);
    public static Table Table(App app, Boss boss, Difficulty level) {
        var b = Bosses.ById(boss.Id);
        return KeptGames.TableOf(app, Kept<Game, Move>.Begin(new StoryBattle(b.Id, level, app.Save.Name, Random.Shared.Next(2 + b.Heads.Length + b.Bystanders.Length), app.Seed()), Counter.New()));
    }
}
