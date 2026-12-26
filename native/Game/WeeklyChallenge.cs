// The weekly challenge (D-137, daily.tsx) on the screen: a daily deal (DailyDeal.cs) with the odd rules of its week, which are
// explained before the first cards, and its panel on the solo page. How a week comes from its Monday: Engine/Weekly.cs.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

/// <summary>The week's game at a table. `Date` is its Monday.</summary>
public sealed class WeeklyChallenge : DailyDeal {
    /// <summary>The weeks, each under its Monday, written like the days.</summary>
    const string Key = "jg-weekly";
    public new static SortedDictionary<string, SavedDay> Load(App app) => Daily.ReadDays(app.Save[Key]);
    protected override string Store => Key;
    public override string Known => $"weekly-{daily.Date}";
    readonly Mix mix;
    readonly Tip[] extra;
    WeeklyChallenge(App app, Daily daily, bool counts) : base(app, daily, counts) {
        mix = Weekly.MixOf(daily.Date);
        extra = [.. mix.Extra.Select(e => new Tip(e.Title, e.Points))];
        reading = counts && daily.Moves.Length == 0;
    }

    /// <summary>The week's game as it was left; a finished one shows its result again.</summary>
    public new static void Open(App app) {
        var weeks = Load(app);
        var week = Weekly.WeekToPlay(weeks, app.Today());
        var saved = weeks.GetValueOrDefault(week);
        var d = Weekly.Resume(week, app.Save.Name, saved);
        // Has a result, but its moves can't be read any more: nothing to score a second time.
        if (saved?.Result is not null && d.Game.Phase != Phase.GameOver) ForFun(app, week); else Show(app, d, true);
    }
    static void ForFun(App app, string week) => Show(app, Weekly.New(week, app.Save.Name), false);
    static void Show(App app, Daily d, bool counts) {
        var deal = new WeeklyChallenge(app, d, counts);
        app.Go(new Table(app, d.Game, _ => (Daily.Level, null), $"Weekly challenge, {Weekly.Label(d.Date)}{(counts ? "" : ", without a score")}", deal.Again) { Deal = deal });
    }
    public override void Again() => ForFun(app, daily.Date);

    // ---- words ----------------------------------------------------------------------------------------
    public override Tip About => new($"Weekly challenge, {Weekly.Label(daily.Date)}", "Everybody gets the same cards against the same bots this week, and the same odd rules.", $"Five rounds of {Weekly.CardsText(daily.Date)}.",
        counts ? "This game counts, once. If you leave, it goes on where you left it." : "This game doesn't count: you have your result for this week.");
    public override Tip[] Tips => [About, .. extra];
    public override Badge[] Badges => [new(counts ? "Weekly" : "No score", [About]), .. extra.Select(e => new Badge(e.Title, [e]))];

    /// <summary>The odd rules of the week, before your first move.</summary>
    bool reading;
    public override bool Reading => reading;
    public override void Read(Game g) {
        var (d, ui) = (app.Draw, app.Ui);
        using var _ = ui.Layer();
        Tip[] tips = [.. extra, .. Words.Badges(new View(g, Array.FindIndex(g.Players, p => p.Id == Battle.You))).SelectMany(b => b.Tips)];
        var about = $"The same cards and bots for everybody from {Weekly.Label(daily.Date)}, and rules that are a little odd. It counts once. If you leave, it goes on where you left it.";
        const float wide = 600, text = wide - 60, size = 18, line = 1.25f;
        float Tall(Tip t) => 30 + t.Points.Sum(p => d.Height(Theme.Say(p), size, text - 44, line) + 4) + 16;
        float head = d.Height(about, size, text, line) + 14;
        var b = ui.Panel(wide, 98 + head + tips.Sum(t => Tall(t) + 8) + 58, "Weekly challenge");
        d.Para(about, b.X, b.Y, b.W, size, Ink, line);
        float y = b.Y + head;
        foreach (var t in tips) {
            var box = new Box(b.X, y, b.W, Tall(t));
            d.Sheet(box, Light, 2, 0);
            d.Text(Theme.Say(t.Title), box.X + 14, y + 20, 21, Crimson);
            float at = y + 36;
            foreach (var p in t.Points) { d.Fill(box.X + 17, at + 8, 5, 5, Ink); at += d.Para(Theme.Say(p), box.X + 32, at, text - 44, size, Ink, line) + 4; }
            y += box.H + 8;
        }
        if (ui.Button("read", Box.Mid(b.Cx, b.B - 18, 190, 48), "Let's play", Desktop.Look.Gold, size: 22) || ui.Shut()) reading = false;
        ui.First("read");
    }

    // ---- the result -----------------------------------------------------------------------------------
    const float line = 23, sheet = 4 * line + 14;
    public override float EndRoom => (counts ? 0 : 28) + (Result is null ? 0 : sheet + 6) + (daily.Date == Weekly.MondayOf(app.Today()) ? 0 : 52);
    Game? first;
    /// <summary>The game that counted: after one for fun, the text is still about that.</summary>
    Game Counted => first ??= counts ? daily.Game : Weekly.Resume(daily.Date, app.Save.Name, Kept.GetValueOrDefault(daily.Date)).Game;
    public override void Ends(Flow f, Action<string, float, Color, float> say, Action<string, string, Action, bool, float> press) {
        var d = app.Draw;
        if (!counts) { say($"This game didn't count.{(Result is null ? "" : " Your result for this week:")}", 18, Muted, 22); f.Break(); }
        if (Result is { } r) {
            // As it will be sent, only that the signs for right and wrong are drawn here.
            var (text, known) = (Weekly.Share(daily.Date, r, Counted), Weekly.Known(r, Counted));
            var lines = text.Split('\n');
            lines[^1] = Weekly.Bids(r);
            float marks = known is null ? 0 : known.History.Count * 21 + 5, w = Math.Max(lines.SkipLast(1).Max(l => d.Width(l, 19)), marks + d.Width(lines[^1], 19)) + 34;
            f.Add(w, sheet, (x, y) => {
                d.Fill(x, y, w, sheet, Light);
                d.Fill(x, y, 6, sheet, Gold);
                for (int i = 0; i < lines.Length; i++) d.Text(lines[i], x + 20 + (i == lines.Length - 1 ? marks : 0), y + 7 + (i + .5f) * line, 19, Ink);
                if (known is not null) for (int i = 0; i < known.History.Count; i++) Mark(new(x + 20 + i * 21, y + 7 + 3.5f * line - 8.5f, 17, 17), Daily.Met(known, known.History[i]));
            });
            Copy(press, text);
            f.Break();
        }
        if (daily.Date != Weekly.MondayOf(app.Today())) press("today", "This week's challenge", () => Open(app), true, 0);
        press("again", "Play again without a score", Again, false, 0);
        press("home", "Back to Solo", app.Home, false, 0);
    }
    /// <summary>A bid that came true, or not: told apart by the sign as well, not only by green and red.</summary>
    void Mark(Box b, bool good) {
        var d = app.Draw;
        d.Fill(b, good ? Green : Red);
        for (int i = 0; i < 9; i++) if (good) d.Fill(b.X + 3 + i * 1.2f, b.Y + (i < 3 ? 7 + i * 1.4f : 11.2f - (i - 3) * 1.4f), 2.2f, 3.2f, White); else { d.Fill(b.X + 3.5f + i, b.Y + 3.5f + i, 2, 2, White); d.Fill(b.X + 11.5f - i, b.Y + 3.5f + i, 2, 2, White); }
    }
}

/// <summary>On the solo page: this week's odd rules, or this week's result. In a narrow box the button stands below the words.</summary>
public sealed class WeeklyPanel(App app) {
    string? today;
    string week = "";
    SavedDay? saved;
    bool any;
    /// <summary>Was its button pressed?</summary>
    public bool Show(Box b) {
        var (d, now) = (app.Draw, app.Today());
        // Read again only when midnight comes while this page is open.
        if (now != today) {
            var weeks = WeeklyChallenge.Load(app);
            (today, week, any) = (now, Weekly.WeekToPlay(weeks, now), weeks.Count > 0);
            saved = weeks.GetValueOrDefault(week);
        }
        var result = saved?.Result;
        d.Sheet(b, Light);
        float x = b.X + 19, w = d.Text("Weekly challenge", x, b.Y + 25, d.Fit("Weekly challenge", b.W - (any ? 38 : 96), 28), Ink);
        if (!any) { var tag = new Box(x + w + 12, b.Y + 13, 46, 24); d.Sheet(tag, Crimson, 2, 0); d.Text("New", tag.Cx, tag.Cy, 17, Cream, .5f); }
        var label = result is { } r ? $"Week: {r.ToString().Split(", ")[0]}" : saved?.Moves.Length > 0 ? "Weekly: go on" : "Play this week's";
        bool low = b.W < 560;
        float wide = low ? b.W - 38 : Math.Max(280, app.Ui.Wide(label)), room = low ? b.W - 38 : b.W - wide - 19 * 3;
        var first = result is null ? "One game with odd rules, and only one try." : "Played! Other rules on Monday.";
        float size = low ? 17.5f : 19, y = b.Y + (low ? 42 : 46); // side by side with the others its three lines stay clear of the button
        y += d.Para(first, x, y, room, size, Ink, 1.05f);
        d.Para($"{(week == Weekly.MondayOf(now) ? "This week" : "Last week, still open")}: {Theme.Say(Weekly.MixOf(week).Title)}.", x, y, room, size, Crimson, 1.05f);
        return app.Ui.Button("weekly", low ? new(x, b.B - 19 - 48, wide, 48) : new(b.R - 19 - wide, b.Cy - 26, wide, 52), label, result is null ? Desktop.Look.Gold : Desktop.Look.Wood, size: 20);
    }
}
