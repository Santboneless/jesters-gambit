// The pages of the Road (roadstart.tsx, roadpage.tsx): which of the four roads, the keepsake before every fight, and what
// stands over a boss of the Road on its page (Meet in Screens.cs). How a run goes and is kept: Engine/RoadRun.cs.
namespace JestersGambit.Desktop;
using System.Globalization;
using System.Text.RegularExpressions;
using Engine;
using static Draw;

/// <summary>The run as it is kept, and the page or the table that shows how it stands.</summary>
public static partial class RoadWay {
    const string Key = "jg-road", LevelKey = "jg-road-level";
    public static Runs Load(App app) => Runs.Read(app.Save[Key]);
    public static void Keep(App app, Runs runs) => app.Save[Key] = runs.Over(app.Save[Key]);
    /// <summary>The road chosen last on the first page.</summary>
    public static Difficulty? Chosen(App app) => Enum.TryParse<Difficulty>(app.Save[LevelKey], true, out var d) && Enum.IsDefined(d) ? d : null;
    public static void Choose(App app, Difficulty d) => app.Save[LevelKey] = d.ToString().ToLowerInvariant();

    /// <summary>To where the run stands: the four roads, a choice, the next boss, or the table of a fight that was left.</summary>
    public static void Go(App app) => app.Go(Load(app).Run is not { } run ? new RoadStart(app) : run.Steps > 0 ? TableOf(app) : run.Choosing ? new RoadChoose(app) : new Meet(app, run));
    /// <summary>The table of the fight that is on, or that begins.</summary>
    public static Table TableOf(App app) => RoadPlay.Open(app);

    /// <summary>Another run on this road; one that is still on ends as it stands.</summary>
    public static void Begin(App app, Difficulty level) {
        var (saved, now, seed) = (Load(app), DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), app.Seed());
        Keep(app, saved.Run is null ? saved with { Run = saved.Fresh(now, seed, level) } : saved.StartOver(now, seed, level));
        Go(app);
    }

    // ---- words ----------------------------------------------------------------------------------------
    /// <summary>As this theme plays it. Its fire starts in another round here than in the story.</summary>
    public static Boss Dressed(Boss b) {
        var c = Theme.Dress(b);
        string Here(string text) => b.FierceFrom is { } from ? FromRound().Replace(text, $"From round {from}") : b.Stomps > 0 ? CostsYou().Replace(text, $"costs you {(Math.Floor(10 * b.Stomps * b.Might + .5) / 10).ToString(CultureInfo.InvariantCulture)} life") : text;
        return c with { Twists = [.. c.Twists.Select(t => t with { Text = Here(t.Text) })] };
    }
    [GeneratedRegex(@"From round \d+")] private static partial Regex FromRound();
    [GeneratedRegex(@"costs you [\d.]+ life")] private static partial Regex CostsYou();
    /// <summary>The further down the road, the harder they hit.</summary>
    public static string? Harder(Boss b) => b.Might > 1 ? $"This far down the road, what {b.Name} scores costs you {b.Might.ToString(CultureInfo.InvariantCulture)} times as much life." : null;
    /// <summary>For the boss's page: what both have, and what it is about.</summary>
    public static string LifeOf(Run run, Boss b) => $"You {run.Life} of {Road.LifeWith(run.Kit)}, {b.Name} {b.Life.Boss}. {Harder(b) ?? "Whoever runs out first loses."} A draw is settled with the coin.";
    /// <summary>What starting over means. Asked on the pages between the fights and in the Menu of the table.</summary>
    public const string Over = "Start over", OverTitle = "Start the Road over?";
    public static string Ending(RoadScore score, Difficulty level) => $"This run ends here, with {{b {score.Text(level)}}}. It still counts for your best.\nA new one begins: full life, no keepsakes, and the bosses in another order.";

    // ---- how the run stands ----------------------------------------------------------------------------
    /// <summary>The way so far: the faces of those you have beaten, "?" for those to come, gold for those that guard a treasure. (x, y) is its upper left corner; returns how long it is.</summary>
    public static float Way(Draw d, Run run, float x, float y, float cell, float gap) {
        var order = run.Order;
        float h = MathF.Round(cell * .91f);
        for (int i = 0; i < order.Length; i++) {
            var b = new Box(x + i * (cell + gap), y, cell, h);
            if (i > 0) for (float q = b.X - gap; q < b.X - 1; q += 5) d.Fill(q, b.Cy - 1.5f, 3, 3, Ink);
            bool beaten = i < run.Bosses, here = i == run.Bosses, guards = Road.TreasureAt(i + 1);
            if (here) d.Fill(b.Grow(4), Gold);
            d.Fill(b, Ink);
            if (guards) { d.Fill(b, "#a3621b"); d.Fill(b.Grow(-1.5f), Gold); }
            var inner = b.Grow(guards ? -4 : -2);
            d.Fill(inner, "#3a2b33");
            if (beaten || (here && !run.Choosing)) {
                d.Portrait(Story.CardOf(Bosses.ById(order[i])), inner);
                if (!beaten) continue;
                // Crossed out.
                d.Fill(inner, new Color(58, 43, 51).At(.45));
                for (float q = 0; q < inner.W; q += 2) d.Fill(inner.X + q, inner.B - 3 - q / inner.W * (inner.H - 3), 2, 3, "#c2402f");
            } else d.Text("?", b.Cx, b.Cy, cell * .5f, "#b9a99a", .5f);
        }
        return order.Length * (cell + gap) - gap;
    }
    /// <summary>"130 of 190 life" with its bar, ending at x.</summary>
    public static void LifeLine(Draw d, Run run, float right, float cy, float bar) {
        int most = Road.LifeWith(run.Kit);
        if (bar >= 40) {
            var b = new Box(right - bar, cy - 8, bar, 16);
            d.Fill(b, Ink);
            b = b.Grow(-2);
            d.Fill(b, "#3a2b33");
            float w = b.W * Math.Clamp(run.Life / (float)most, 0, 1);
            d.Fill(b.X, b.Y, w, b.H * .45f, "#5cb865");
            d.Fill(b.X, b.Y + b.H * .45f, w, b.H * .55f, "#2f8f45");
            right = b.X - 12;
        }
        right -= d.Text($" of {most} life", right, cy + 1, 20, Ink, 1);
        d.Text($"{run.Life}", right, cy, 26, Ink, 1);
    }
    /// <summary>What you carry, one tile for each kind. Returns what is pointed at, with its tile.</summary>
    public static (Keepsake What, Box At)? Carried(App app, IReadOnlyList<string> kit, int beads, int burnt, float x, float y, float room, float size) {
        (Keepsake, Box)? seen = null;
        string[] all = [.. kit.Distinct()];
        float step = Math.Min(size + 6, (room + 6) / Math.Max(1, all.Length));
        size = Math.Min(size, step - 5);
        for (int i = 0; i < all.Length; i++) {
            var b = new Box(x + i * step, y, size, size);
            var id = $"keep:{all[i]}";
            int many = Road.Many(kit, all[i]);
            app.Ui.Hit(id, b);
            bool lit = app.Ui.Hover(id) || app.Ui.Marked(id);
            var (mark, off) = Keeps.MarkOf(kit, all[i], beads, burnt, null);
            Keeps.Tile(app.Draw, all[i], b, many, mark, off, lit);
            app.Ui.Mark(id, b);
            if (lit && app.Ui.Active) seen = (Road.Of(all[i], many), b);
        }
        return seen;
    }
}

/// <summary>The pages of the Road are as wide as How to play.</summary>
public abstract class RoadPage(App app) : Page(app) {
    protected override float Full => Broad(D);
    public static float Broad(Draw d) => Math.Min(d.W - 260, 1160);
}

/// <summary>The first page: which of the four roads, what it is about, and what there is to find.</summary>
public sealed class RoadStart(App app) : RoadPage(app) {
    readonly Runs saved = RoadWay.Load(app);
    readonly Pointed pointed = new(app.Ui);
    Difficulty level = RoadWay.Load(app).Suggested(RoadWay.Chosen(app));
    /// <summary>The colours of the four: chosen, and how far you were.</summary>
    static readonly (Color On, Color Lit)[] colours = [("#277a3a", "#2f8f45"), ("#24549c", "#24549c"), ("#b3281c", "#b3281c"), ("#442b74", "#6a46a8")];
    static readonly string[] about = [
        "A walk. The bosses make more mistakes, and never hit harder than usual.", "The way it is meant to be. Towards the end the bosses hit a little harder.",
        "A long way. The bosses remember every card, and the last ones hit hard: you will need more life.", "All fifteen bosses at their very best, and the whole table helps them. Stack what you find.",
    ];
    static readonly (string Thing, string Text)[] how = [
        ("heart", "Your life has to last for all of them: a win gives only a little back."), ("beads", "Before every fight you choose {b a keepsake}, a small rule that only you have. Found again, most of them {b count twice}."),
        ("crown", "Every third boss guards {b a treasure}."),
    ];

    protected override void Inside() {
        Head("The Road", "One life, boss after boss, and whatever you pick up on the way.");
        const float gap = 14;
        float y = Top + 92, w = (Full - 3 * gap) / 4;
        foreach (var l in Enum.GetValues<Difficulty>()) {
            int far = saved.Best.TryGetValue(l, out var b) ? b.Bosses : 0, length = Road.Plan(l).Bosses;
            bool on = l == level;
            if (Ui.Button($"road:{l}", new(X + (int)l * (w + gap), y, w, 86), "", Desktop.Look.Paper, inside: (q, c) => {
                var (back, lit) = colours[(int)l];
                Color ink = !on ? c : l == Difficulty.Challenge ? Gold : "#fff8e6";
                if (on) D.Fill(q.Grow(-3), back);
                D.Text(l.ToString(), q.X + 16, q.Y + 28, 28, ink);
                D.Text($"{length} bosses", q.R - 16, q.Y + 30, 19, ink, 1);
                // One for every boss, filled as far as you have been.
                float step = (q.W - 32 + 4) / 15;
                for (int i = 0; i < length; i++) {
                    var p = new Box(q.X + 16 + i * step, q.Y + 54, step - 4, 14);
                    D.Fill(p, on ? Ink.At(.75) : Ink.At(.6));
                    D.Fill(p.Grow(-1.5f), i < far ? on ? Gold : lit : on ? back.Mix(Ink, .45) : "#d9c9a0");
                }
            })) RoadWay.Choose(App, level = l);
        }
        y += 104;
        D.Para(about[(int)level], X, y, Full, D.Fit(about[(int)level], Full, 21), Ink, 1.1f);

        // All there is to find; beside it what it is about, or the one that is pointed at.
        y += 40;
        D.Text("What there is to find", X, y + 10, 20, Muted);
        if (saved.Best.TryGetValue(level, out var best)) D.Text("Your best: ", X + Full - D.Text($"{best.Text(level)}", X + Full, y + 10, 20, Crimson, 1), y + 10, 20, Muted, 1);
        y += 28;
        const int across = 9;
        float end = Bottom - 62, size = Math.Min((end - y - 4 * 8) / 5, 56), tiles = across * (size + 8) - 8;
        (Keepsake, Box)? seen = null;
        for (int i = 0; i < Road.Ids.Length; i++) {
            var q = new Box(X + i % across * (size + 8), y + i / across * (size + 8), size, size);
            var id = $"find:{Road.Ids[i]}";
            Ui.Hit(id, q);
            bool lit = Ui.Hover(id) || Ui.Marked(id);
            Keeps.Tile(D, Road.Ids[i], q, lit: lit);
            Ui.Mark(id, q);
            if (lit) seen = (Road.Of(Road.Ids[i]), q);
        }
        float bottom = y + 5 * (size + 8) - 8;
        var side = new Box(X + tiles + 26, y, Full - tiles - 26, bottom - y);
        if (pointed.Now(seen) is { } tip) Keeps.Sheet(D, tip.What, side); else {
            D.Sheet(side, Light, 3, 4);
            float tile = 58, each = (side.H - 30) / 3;
            for (int i = 0; i < how.Length; i++) {
                float at = side.Y + 15 + i * each, room = side.W - tile - 54, high = D.Height(how[i].Text, 21, room, 1.15f);
                Keeps.Tile(D, how[i].Thing, new(side.X + 18, at + (each - tile) / 2, tile, tile));
                D.Para(how[i].Text, side.X + 36 + tile, at + (each - high) / 2, room, 21, Ink, 1.15f);
            }
        }
        Press("set", new(X, Bottom - 44, 170, 44), "Set out", () => RoadWay.Begin(App, level), Desktop.Look.Gold, 22);
        float watch = Watch.Wide(D, "Watch an example", 19);
        if (Watch.Button(App, "watch:road", new(X + 184, Bottom - 44, watch, 44), "Watch an example", size: 19)) Then = () => Watch.Open(App, "road", () => App.Go(new RoadStart(App)), true);
        Press("back", new(X + 198 + watch, Bottom - 44, 84, 44), "Back", App.Home);
        if (Ui.Pressed(Key.Esc)) Then = App.Home;
        Ui.First("set");
    }
}

/// <summary>Before every fight: one of three keepsakes, or a rest.</summary>
public sealed class RoadChoose : RoadPage {
    readonly Runs saved;
    readonly Run run;
    readonly (Keepsake What, int Have)[] offer;
    readonly string? says;
    readonly double start;
    readonly Pointed pointed;
    bool asking;
    string? over;
    double overAt;

    /// <summary>In an example (Watch.cs): this run, which is nobody's, and the hand chooses.</summary>
    readonly Watch? show;
    protected override bool Speaks => show is null;
    public RoadChoose(App app, Watch? show = null, Run? run = null) : base(app) {
        this.show = show;
        saved = show is null ? RoadWay.Load(app) : Runs.Nothing;
        this.run = run ??= saved.Run!;
        offer = [.. run.Offer.Select(id => (Road.Of(id, Road.Many(run.Kit, id) + 1), Road.Many(run.Kit, id)))];
        says = show is null && saved.Last is null ? FirstTime() : null;
        (start, pointed) = (app.Ui.Now, new(app.Ui));
    }
    /// <summary>On somebody's first road the Jester walks along (D-158): a word when something is new.</summary>
    string? FirstTime() {
        if (run.Bosses == 0) return "Your first road! Take one of these with you. It is yours until the road ends, and the three are different every time.";
        if (Road.TreasureAt(run.Bosses)) return run.Bosses == 3 ? "The third boss guards a treasure. These three are rare, and stronger than anything you have found so far." : null;
        if (offer.Any(o => o.Have > 0)) return "One of these you have already! Take it again, and both of them count.";
        if (run.Bosses == 1) return "One down! You get only a little life back after a win. So look for something that hurts them, but look after yourself, too.";
        if (run.Bosses == 2 && offer.Any(o => Keeps.IsPower(o.What.Id))) return "Some keepsakes do nothing by themselves: you use them. They become buttons beside your hand, for the right moment.";
        return run.Bosses == 2 ? "Look at what you carry already. Two keepsakes that fit together are worth more than two good ones." : null;
    }

    protected override void Inside() {
        bool treasure = Road.TreasureAt(run.Bosses);
        D.Text(treasure ? "A treasure" : run.Bosses > 0 ? "Choose a keepsake" : "What do you take along?", X, Top + 22, 40, Ink);
        RoadWay.LifeLine(D, run, X + Full, Top + 24, 240);
        float y = Top + 54;
        RoadWay.Way(D, run, X + 2, y, 44, 8);
        y += 54;
        if (says is not null) {
            var him = new Box(X, y, 62, 57);
            D.Sheet(him, "#2a2030", 3, 2);
            D.Portrait(Card.Jester(1), him.Grow(-3));
            float room = Full - 62 - 28 - 32, size = 21;
            while (size > 16 && D.Height(says, size, room, 1.15f) > 50) size -= .5f;
            float high = D.Height(says, size, room, 1.15f);
            var bubble = Box.Mid(0, him.Cy, Math.Min(room, D.Width(says, size)) + 34, high + 16) with { X = him.R + 26 };
            D.Triangles([(bubble.X - 15, bubble.Cy, Ink), (bubble.X + 2, bubble.Cy - 11, Ink), (bubble.X + 2, bubble.Cy + 11, Ink)]);
            D.Sheet(bubble, "#fffaf0", 3, 2);
            D.Triangles([(bubble.X - 9, bubble.Cy, "#fffaf0"), (bubble.X + 4, bubble.Cy - 8, "#fffaf0"), (bubble.X + 4, bubble.Cy + 8, "#fffaf0")]);
            D.Speak(says, bubble.X + 17, bubble.Y + 8, room, size, 1.15f, Ui.Now - start - 350);
            y += 70;
        }
        // The buttons and what you carry stand at the bottom; the three get all that is left.
        float low = show is null ? Bottom - 58 : show.PageEnd, end = low;
        if (run.Kit.Length > 0) end -= 58;
        Offers(new(X, y + 6, Full, end - y - 6), treasure);
        if (show is not null) { RoadWay.Carried(App, run.Kit, run.Beads, run.Burnt, X + 2, low - 46, Full - 4, 46); show.OnPage(); return; }

        float x = X;
        void Next(string id, string label, Action go, Desktop.Look look = Desktop.Look.Wood) { float w = Ui.Wide(label); Press(id, new(x, Bottom - 44, w, 44), label, go, look); x += w + 14; }
        int rest = Math.Min(Road.Rest, Road.LifeWith(run.Kit) - run.Life);
        if (rest > 0 && run.Bosses > 0) Next("rest", $"Rest instead: {rest} life back", () => Take(null), Desktop.Look.Paper);
        // On the first page of a run nothing has happened yet: back to the four roads.
        void Leave() { if (run.Begun) { App.Home(); return; } RoadWay.Keep(App, saved.GiveUp()); RoadWay.Go(App); }
        Next("back", run.Begun ? "Stop for today" : "Back", Leave);
        if (run.Begun && (Ui.Button("over", new(x, Bottom - 44, Ui.Wide(RoadWay.Over) + 40, 44), RoadWay.Over, key: Shortcut.Cap(Cmd.Again)) || Ui.Pressed(Cmd.Again))) asking = true;
        if (pointed.Now(run.Kit.Length == 0 ? null : RoadWay.Carried(App, run.Kit, run.Beads, run.Burnt, X + 2, Bottom - 104, Full - 4, 46)) is { } tip) Keeps.Popup(D, tip.What, tip.At);
        if (offer.Length > 0) Ui.First($"take:{offer[0].What.Id}", atOnce: false);
        if (Ui.Pressed(Key.Esc)) Then = Leave;
        if (asking) using (Ui.Layer()) App.Ask(RoadWay.OverTitle, RoadWay.Ending(run.Score, run.Level), RoadWay.Over, Cmd.Again, () => RoadWay.Begin(App, run.Level), () => asking = false, "Keep going");
    }

    /// <summary>The three, laid before you one after the other; each thing lands on its ledge.</summary>
    void Offers(Box all, bool treasure) {
        float gap = treasure ? 30 : 22, w = (all.W - 2 * gap - (treasure ? 12 : 0)) / 3, name = 42, pad = 11;
        // As much room for the thing as the words leave; one size for all three.
        float big = 26, words = offer.Max(o => Words(o, 0, 0, w - 32, big, false)) + 2 * pad, tall = Math.Min(all.H - 6, words + name + 48 * 4.8f), room = tall - words - name;
        if (room < 48 * 2) { big = 22; words = offer.Max(o => Words(o, 0, 0, w - 32, big, false)) + 2 * pad; room = tall - words - name; }
        double now = Ui.Now - start;
        string? on = null;
        for (int i = 0; i < offer.Length; i++) {
            var (k, have) = offer[i];
            var id = $"take:{k.Id}";
            var at = new Box(all.X + (treasure ? 6 : 0) + i * (w + gap), all.Y + (treasure ? 2 : 0), w, tall);
            bool hit = Ui.Hit(id, at), up = Ui.Hover(id) || Ui.Marked(id);
            if (up) on = id;
            float t = D.Calm ? 1 : (float)Math.Clamp((now - 60 - i * 130) / 320, 0, 1), down = D.Calm ? 1 : (float)Math.Clamp((now - 180 - i * 130) / 260, 0, 1);
            var b = at with { Y = at.Y + (1 - t) * (1 - t) * 26 - (up && !D.Calm ? 5 : 0) };
            var (kind, deep, _) = Keeps.Of(k);
            using (D.With(t)) {
                if (treasure) { D.Fill(b.Grow(6), Ink); D.Fill(b.Grow(4), Gold); }
                D.Sheet(b, treasure ? "#fff3cf" : up ? "#fff6dd" : Light, 3, treasure ? 0 : 5);
                // The thing in its room: as high as there is space, cut at the sides.
                var stage = new Box(b.X + 3, b.Y + 3, b.W - 6, room);
                float hop = up && !D.Calm && on == over ? MathF.Max(0, MathF.Sin((float)Math.Clamp((Ui.Now - overAt) / 330, 0, 1) * MathF.PI)) * 9 : 0;
                Keeps.InRoom(D, k, stage, -46 * (1 - down) * (1 - down) - hop, down);
                D.Fill(b.X + 3, stage.B, b.W - 6, 3, Ink);
                Chip(Keeps.KindName(k.Kind), stage.X + 8, stage.Y + 8, false, Ink, Cream);
                if (Keeps.Uses(k) is { } uses) Chip(uses, stage.R - 8, stage.Y + 8, true, Cream, Ink);
                if (have > 0) { float cw = D.Width($"×{have + 1}", 26) + 20; var c = new Box(stage.X + 8, stage.B - 42, cw, 34); D.Sheet(c, Gold, 2, 0); D.Text($"×{have + 1}", c.Cx, c.Cy, 26, Ink, .5f); }
                var plate = new Box(b.X + 3, stage.B + 3, b.W - 6, name - 6);
                if (treasure) { D.Fill(plate with { H = plate.H / 2 }, "#ffe27a"); D.Fill(plate with { Y = plate.Cy, H = plate.H / 2 }, "#f0b93a"); } else D.Fill(plate, deep);
                D.Fill(b.X + 3, plate.B, b.W - 6, 3, Ink);
                var called = Theme.Say(k.Name);
                D.Text(called, plate.Cx, plate.Cy, D.Fit(called, plate.W - 16, 27), treasure ? Ink : "#fff3d2", .5f);
                Words(offer[i], b.X + 16, plate.B + 3 + pad, w - 32, big, true, b.B - pad - 3);
            }
            Ui.Mark(id, at);
            if (hit) Then = () => Take(k.Id);
        }
        if (on != over) (over, overAt) = (on, Ui.Now);

        void Chip(string text, float x, float y, bool right, Color back, Color ink) {
            float cw = D.Width(text, 16) + 16;
            var c = new Box(right ? x - cw : x, y, cw, 25);
            D.Sheet(c, back, 2, 0);
            D.Text(text, c.Cx, c.Cy, 16, ink, .5f);
        }
    }
    /// <summary>With this one: what all of them do together. The tale stands at the foot of the card.</summary>
    float Words((Keepsake What, int Have) o, float x, float y, float w, float big, bool draw, float foot = 0) {
        float from = y;
        if (o.Have > 0) {
            if (draw) D.Text($"With the {(o.Have switch { 1 => "one", 2 => "two", 3 => "three", 4 => "four", _ => "five" })} you have:", x + w / 2, y + 9, 17, Muted, .5f);
            y += 21;
        }
        return y - from + Keeps.Says(D, o.What, x, y, w, big, .5f, draw, foot);
    }
    void Take(string? what) {
        if (show is not null) { show.Takes(what); return; }
        App.Sound.Play(what is null ? "page" : "coins");
        var next = run.Choose(what);
        RoadWay.Keep(App, saved with { Run = next });
        Entrance.Choose(App, next);
    }
}
