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
    public static RoadLevel? Chosen(App app) => Enum.TryParse<RoadLevel>(app.Save[LevelKey], true, out var d) && Enum.IsDefined(d) ? d : null;
    public static void Choose(App app, RoadLevel d) => app.Save[LevelKey] = d.ToString().ToLowerInvariant();

    /// <summary>To where the run stands: the four roads, a choice, the next boss, or the table of a fight that was left.</summary>
    public static void Go(App app) => app.Go(Load(app).Run is not { } run ? new RoadStart(app) : run.Steps > 0 ? TableOf(app) : run.Choosing ? new RoadChoose(app) : new Meet(app, run));
    /// <summary>The table of the fight that is on, or that begins.</summary>
    public static Table TableOf(App app) => RoadPlay.Open(app);

    /// <summary>Another run on this road; one that is still on ends as it stands.</summary>
    public static void Begin(App app, RoadLevel level) {
        var (saved, now, seed) = (Load(app), DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), app.Seed());
        Keep(app, saved.Run is null ? saved with { Run = saved.Fresh(now, seed, level) } : saved.StartOver(now, seed, level));
        Go(app);
    }

    // ---- words ----------------------------------------------------------------------------------------
    /// <summary>As this theme plays it. Its fire starts in another round here than in the story.</summary>
    public static Boss Dressed(Boss b) {
        var c = Theme.Dress(b);
        string Here(string text) => b.FierceFrom is { } from ? FromRound().Replace(text, $"From round {from}") : b.Shame > 0 ? Road.ShameHere(text) : b.Stomps > 0 ? CostsYou().Replace(text, $"costs you {(Math.Floor(10 * b.Stomps * b.Might + .5) / 10).ToString(CultureInfo.InvariantCulture)} life") : text;
        return c with { Twists = [.. c.Twists.Select(t => t with { Text = Here(t.Text) })] };
    }
    [GeneratedRegex(@"From round \d+")] private static partial Regex FromRound();
    [GeneratedRegex(@"costs you [\d.]+ life")] private static partial Regex CostsYou();
    /// <summary>The further down the road, the harder they hit.</summary>
    public static string? Harder(Boss b) => b.Might > 1 ? $"This far down the road, what {b.Name} scores costs you {b.Might.ToString(CultureInfo.InvariantCulture)} times as much life." : null;
    /// <summary>For the boss's page: what both have, and what it is about.</summary>
    public static string LifeOf(Run run, Boss b) => $"You {Numbers.Big(run.Life)} of {Numbers.Big(run.Most)}, {b.Name} {Numbers.Big(b.Life.Boss)}. {Harder(b) ?? "Whoever runs out first loses."} A draw is settled with the coin.";
    /// <summary>What starting over means. Asked on the pages between the fights and in the Menu of the table.</summary>
    public const string Over = "Start over", OverTitle = "Start the Road over?";
    public static string Ending(RoadScore score, RoadLevel level) => $"This run ends here, with {{b {score.Text(level)}}}. It still counts for your best.\nA new one begins: full life, no keepsakes, and the bosses in another order.";

    // ---- how the run stands ----------------------------------------------------------------------------
    /// <summary>The way so far: the faces of those you have beaten, "?" for those to come, gold for those that guard a treasure. (x, y) is its upper left corner; returns how long it is.</summary>
    public static float Way(Draw d, Run run, float x, float y, float cell, float gap) {
        var order = run.Order;
        float h = MathF.Round(cell * .91f);
        for (int i = 0; i < order.Length; i++) {
            var b = new Box(x + i * (cell + gap), y, cell, h);
            if (i > 0) for (float q = b.X - gap; q < b.X - 1; q += 5) d.Fill(q, b.Cy - 1.5f, 3, 3, Ink);
            bool beaten = run.First + i < run.Bosses, here = run.First + i == run.Bosses, guards = Road.TreasureAt(run.First + i + 1);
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
    /// <summary>"130 of 190 life" with its bar, ending at x; without an end also which boss it is.</summary>
    public static void LifeLine(Draw d, Run run, float right, float cy, float bar) {
        int most = run.Most;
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
        right -= d.Text($" of {Numbers.Big(most)} life", right, cy + 1, 20, Ink, 1);
        right -= d.Text(Numbers.Big(run.Life), right, cy, 26, Ink, 1);
        if (run.Level == RoadLevel.Endless) d.Text($"Boss {run.Bosses + 1}", right - 16, cy + 1, 20, Crimson, 1);
    }
    /// <summary>What you carry, one tile for each kind. Returns what is pointed at, with its tile.</summary>
    public static (Keepsake What, Box At)? Carried(App app, Run run, float x, float y, float room, float size) {
        (Keepsake, Box)? seen = null;
        var kit = run.Kit;
        string[] all = [.. kit.Distinct()];
        float step = Math.Min(size + 6, (room + 6) / Math.Max(1, all.Length));
        size = Math.Min(size, step - 5);
        for (int i = 0; i < all.Length; i++) {
            var b = new Box(x + i * step, y, size, size);
            var id = $"keep:{all[i]}";
            int many = Road.Many(kit, all[i]);
            app.Ui.Hit(id, b);
            bool lit = app.Ui.Hover(id) || app.Ui.Marked(id);
            var (mark, off) = Keeps.MarkOf(kit, all[i], run.Beads, run.Burnt, null);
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

/// <summary>The first page: which of the four roads or the endless one behind them (D-179), what it is about, what there is to find, and your best runs (D-178).</summary>
public sealed class RoadStart(App app) : RoadPage(app) {
    readonly Runs saved = RoadWay.Load(app);
    readonly Pointed pointed = new(app.Ui);
    RoadLevel level = RoadWay.Load(app).Suggested(RoadWay.Chosen(app));
    /// <summary>The colours of the roads: chosen, and how far you were.</summary>
    static readonly (Color On, Color Lit)[] colours = [("#277a3a", "#2f8f45"), ("#24549c", "#24549c"), ("#b3281c", "#b3281c"), ("#442b74", "#6a46a8"), ("#7a4a12", "#c98a1b")];
    static readonly string[] about = [
        "A walk. The bosses make more mistakes, and never hit harder than usual.", "The way it is meant to be. Towards the end the bosses hit a little harder.",
        "A long way. The bosses remember every card, and the last ones hit hard: you will need more life.", "All fifteen bosses at their very best, and the whole table helps them. Stack what you find.",
        "No end. Every boss is stronger than the one before, and you can carry as much of a kind as you like. How far do you get?",
    ];
    static readonly (string Thing, string Text)[] how = [
        ("stone", "Points you score hurt the boss. Points you lose, and points it scores, hurt you."),
        ("heart", $"Your life has to last for all of them: a win gives only {Road.Heal} back."), ("beads", "Before every fight you choose {b a keepsake}, a rule that only you have. Found again, most {b count twice}."),
        ("crown", "Every third boss guards {b a treasure}."), ("shell", "What you carry is added up first. Then every {b ×} multiplies it."),
    ];

    protected override void Inside() {
        Head("The Road", "One life, boss after boss, and whatever you pick up on the way.");
        const float gap = 14;
        float y = Top + 92, w = (Full - 4 * gap) / 5;
        var walked = saved.Walked;
        bool shut = !saved.EndlessOpen;
        foreach (var l in Enum.GetValues<RoadLevel>()) {
            RoadScore? been = saved.Best.TryGetValue(l, out var b) ? b : null;
            bool on = l == level, endless = l == RoadLevel.Endless, closed = endless && shut;
            int length = endless ? Road.Four.Length : Road.Plan(l).Bosses, far = endless ? walked.Length : been?.Bosses ?? 0;
            if (Ui.Button($"road:{l}", new(X + (int)l * (w + gap), y, w, 86), "", Desktop.Look.Paper, inside: (q, c) => {
                var (back, lit) = colours[(int)l];
                Color ink = !on ? c : l >= RoadLevel.Challenge ? Gold : "#fff8e6";
                if (on) D.Fill(q.Grow(-3), back); else if (closed) D.Fill(q.Grow(-3), "#cfc6b4");
                D.Text(l.ToString(), q.X + 14, q.Y + 23, 26, ink);
                D.Text(!endless ? $"{length} bosses" : closed ? "Locked" : been is { } x ? $"{x.Bosses} beaten" : "No end", q.X + 14, q.Y + 46, 17, ink);
                if (!closed) App.Stars(q.R - 40, q.Y + 23, Road.Stars(l, been?.Points ?? 0), 19);
                float room = q.W - 28;
                if (endless && !closed) {
                    // It goes on behind the edge.
                    D.Fill(q.X + 14, q.Y + 60, room, 14, Ink.At(.6));
                    for (int i = 0; i < 24; i++) D.Fill(q.X + 15.5f + i * (room - 3) / 24, q.Y + 61.5f, (room - 3) / 24 + .5f, 11, (on ? Gold : lit).Mix(on ? back : "#d9c9a0", Math.Max(0, (i - 11) / 13.0)));
                    return;
                }
                // One for every boss, filled as far as you have been; for the endless one the four roads before it.
                float step = (room + 4) / (endless ? 4 : 15);
                for (int i = 0; i < length; i++) {
                    var p = new Box(q.X + 14 + i * step, q.Y + 60, step - 4, 14);
                    D.Fill(p, on ? Ink.At(.75) : Ink.At(.6));
                    D.Fill(p.Grow(-1.5f), i < far ? on ? Gold : lit : on ? back.Mix(Ink, .45) : "#d9c9a0");
                }
            })) RoadWay.Choose(App, level = l);
        }
        bool locked = level == RoadLevel.Endless && shut;
        y += 104;
        var what = locked ? $"Walk all four roads to their ends, and this one opens. {(walked.Length > 0 ? $"You have walked {walked.Length} of them." : "It never ends, and the bosses never stop growing.")}"
            : about[(int)level] + (level != RoadLevel.Endless && !walked.Contains(level) ? " At its end wait three new keepsakes." : "");
        if (!locked && Road.StarsAt(level) is [var one, var two, var three]) what += $" Stars for {Numbers.Big(one)}, {Numbers.Big(two)} and {Numbers.Big(three)} points.";
        D.Para(what, X, y, Full, D.Fit(what, Full, 21), Ink, 1.1f);

        // All there is to find; beside it what it is about, or the one that is pointed at.
        y += 40;
        D.Text("What there is to find", X, y + 10, 20, Muted);
        if (saved.Best.TryGetValue(level, out var best)) D.Text("Your best: ", X + Full - D.Text($"{best.Text(level)}", X + Full, y + 10, 20, Crimson, 1), y + 10, 20, Muted, 1);
        y += 28;
        const int across = 12, down = 5;
        float end = Bottom - 62, size = Math.Min((end - y - (down - 1) * 8) / down, 50), tiles = across * (size + 8) - 8;
        (Keepsake, Box)? seen = null;
        RoadLevel? hidden = null;
        for (int i = 0; i < Road.Ids.Length; i++) {
            var q = new Box(X + i % across * (size + 8), y + i / across * (size + 8), size, size);
            var id = $"find:{Road.Ids[i]}";
            Ui.Hit(id, q);
            bool lit = Ui.Hover(id) || Ui.Marked(id);
            var k = Road.Of(Road.Ids[i]);
            if (k.Behind is { } behind && !walked.Contains(behind)) {
                Keeps.Unknown(D, k.Id, q, lit);
                Ui.Mark(id, q);
                if (lit) hidden = behind;
                continue;
            }
            Keeps.Tile(D, k.Id, q, lit: lit);
            Ui.Mark(id, q);
            if (lit) seen = (k, q);
        }
        float bottom = y + down * (size + 8) - 8;
        var side = new Box(X + tiles + 26, y, Full - tiles - 26, bottom - y);
        if (pointed.Now(seen) is { } tip) Keeps.Sheet(D, tip.What, side); else if (hidden is { } road) {
            D.Sheet(side, Light, 3, 4);
            D.Text("Not found yet", side.Cx, side.Cy - 34, 26, Crimson, .5f);
            D.Para($"Walk {road} to its end to find it.", side.X + 20, side.Cy - 8, side.W - 40, 21, Ink, 1.15f, .5f);
        } else {
            D.Sheet(side, Light, 3, 4);
            // Each as high as its words, and the rest of the room between them.
            float tile = 46, wide = side.W - tile - 44, size1 = 19;
            float High(int i) => Math.Max(tile, D.Height(how[i].Text, size1, wide, 1.12f));
            float Sum() => Enumerable.Range(0, how.Length).Sum(High);
            while (size1 > 14 && Sum() + 5 * 6 > side.H) size1 -= .5f;
            float space = (side.H - Sum()) / (how.Length + 1), at = side.Y + space;
            for (int i = 0; i < how.Length; i++) {
                float each = High(i), high = D.Height(how[i].Text, size1, wide, 1.12f);
                Keeps.Tile(D, how[i].Thing, new(side.X + 14, at + (each - tile) / 2, tile, tile));
                D.Para(how[i].Text, side.X + 28 + tile, at + (each - high) / 2, wide, size1, Ink, 1.12f);
                at += each + space;
            }
        }
        float bx = X;
        Box Next(float wide) { var q = new Box(bx, Bottom - 44, wide, 44); bx += wide + 14; return q; }
        var set = Next(170);
        if (Ui.Button("set", set, "Set out", Desktop.Look.Gold, !locked, 22)) Then = () => RoadWay.Begin(App, level);
        if (Watch.Button(App, "watch:road", Next(Watch.Wide(D, "Watch an example", 19)), "Watch an example", size: 19)) Then = () => Watch.Open(App, "road", () => App.Go(new RoadStart(App)), true);
        if (saved.Top.Length > 0) Press("best", Next(Ui.Wide("Best runs")), "Best runs", () => list = true);
        Press("back", Next(84), "Back", App.Home);
        if (Ui.Pressed(Key.Esc) && !list) Then = App.Home;
        Ui.First(locked ? "road:Endless" : "set");
        if (list) using (Ui.Layer()) TopRuns();
    }
    bool list, copied;
    double copiedAt = -1e9;
    /// <summary>The best runs on all roads together.</summary>
    void TopRuns() {
        const float row = 30, wide = 720;
        const string points = "Points: 100 and more for every boss, 10 for every bid you keep, and some for life left and for quick fights. A harder road counts up to three times.";
        float words = D.Height(points, 17, wide - 60, 1.15f);
        var b = Ui.Panel(wide, 72 + 28 + saved.Top.Length * row + 16 + words + 18 + 44 + 26, "Your best runs");
        (float At, float Align)[] cols = [(b.X + 34, 1), (b.X + 150, 1), (b.X + 178, 0), (b.X + 310, 0), (b.X + 420, 0), (b.R - 14, 1)];
        void Row(float y, float size, Color c, params string[] cells) { for (int i = 0; i < cells.Length; i++) D.Text(cells[i], cols[i].At, y, size, c, cols[i].Align); }
        float y = b.Y + 12;
        Row(y, 17, Muted, "", "Points", "Road", "Stars", "Bosses", "Day");
        y += 16;
        for (int i = 0; i < saved.Top.Length; i++, y += row) {
            var (score, began, on) = saved.Top[i];
            if (began == saved.Last?.Began) D.Fill(b.X, y + 1, b.W, row - 1, "#fff3cf");
            D.Fill(b.X, y, b.W, 1, Edge);
            Row(y + row / 2 + 1, 20, Ink, $"{i + 1}.", Numbers.Big(score.Points), $"{on}", "", on == RoadLevel.Endless ? $"{score.Bosses}" : $"{score.Bosses} of {Road.Plan(on).Bosses}", DateTimeOffset.FromUnixTimeMilliseconds(began).ToLocalTime().ToString("d MMM", CultureInfo.InvariantCulture));
            App.Stars(b.X + 336, y + row / 2, Road.Stars(on, score.Points), 18);
        }
        y += 14;
        D.Para(points, b.X, y, b.W, 17, Muted, 1.15f);
        const string failed = "It could not be copied";
        float cw = Ui.Wide(failed);
        if (Ui.Button("copy", new(b.Cx - (cw + 14 + 110) / 2, b.B - 44, cw, 44), Ui.Now - copiedAt > 2000 ? "Copy the best" : copied ? "Copied!" : failed)) (copied, copiedAt) = (App.Copy(saved.Top[0].Score.Share(saved.Top[0].Level, [])), Ui.Now);
        if (Ui.Button("shut", new(b.Cx - (cw + 14 + 110) / 2 + cw + 14, b.B - 44, 110, 44), "Close", Desktop.Look.Gold) || Ui.Shut()) list = false;
        Ui.First("shut");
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
        if (show is not null) { RoadWay.Carried(App, run, X + 2, low - 46, Full - 4, 46); show.OnPage(); return; }

        float x = X;
        void Next(string id, string label, Action go, Desktop.Look look = Desktop.Look.Wood) { float w = Ui.Wide(label); Press(id, new(x, Bottom - 44, w, 44), label, go, look); x += w + 14; }
        int rest = Math.Min(Road.Rest, run.Most - run.Life);
        if (rest > 0 && run.Bosses > 0) Next("rest", $"Rest instead: {rest} life back", () => Take(null), Desktop.Look.Paper);
        // On the first page of a run nothing has happened yet: back to the four roads.
        void Leave() { if (run.Begun) { App.Home(); return; } RoadWay.Keep(App, saved.GiveUp()); RoadWay.Go(App); }
        Next("back", run.Begun ? "Stop for today" : "Back", Leave);
        if (run.Begun && (Ui.Button("over", new(x, Bottom - 44, Ui.Wide(RoadWay.Over) + 40, 44), RoadWay.Over, key: Shortcut.Cap(Cmd.Again)) || Ui.Pressed(Cmd.Again))) asking = true;
        if (pointed.Now(run.Kit.Length == 0 ? null : RoadWay.Carried(App, run, X + 2, Bottom - 104, Full - 4, 46)) is { } tip) Keeps.Popup(D, tip.What, tip.At);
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
            if (draw) D.Text($"With the {(o.Have switch { 1 => "one", 2 => "two", 3 => "three", 4 => "four", 5 => "five", var n => $"{n}" })} you have:", x + w / 2, y + 9, 17, Muted, .5f);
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
