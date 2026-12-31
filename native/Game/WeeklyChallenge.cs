// The weekly challenge (D-137, daily.tsx) on the screen: a daily deal (DailyDeal.cs) with the odd rules of its week, which are
// explained on a page before the first cards (WeeklyStart). How a week comes from its Monday: Engine/Weekly.cs.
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
    }

    /// <summary>The week's game as it was left; a finished one shows its result again.</summary>
    public new static void Open(App app) {
        var weeks = Load(app);
        var week = Weekly.WeekToPlay(weeks, app.Today());
        var saved = weeks.GetValueOrDefault(week);
        var d = Weekly.Resume(week, app.Save.Name, saved);
        // Has a result, but its moves can't be read any more: nothing to score a second time.
        if (saved?.Result is not null && d.Game.Phase != Phase.GameOver) ForFun(app, week); else if (d.Moves.Length == 0) app.Go(new WeeklyStart(app, d)); else Show(app, d, true);
    }
    static void ForFun(App app, string week) => Show(app, Weekly.New(week, app.Save.Name), false);
    internal static void Show(App app, Daily d, bool counts) {
        var deal = new WeeklyChallenge(app, d, counts);
        app.Go(new Table(app, d.Game, _ => (Daily.Level, null), $"Weekly challenge, {Weekly.Label(d.Date)}{(counts ? "" : ", without a score")}", deal.Again) { Deal = deal });
    }
    public override void Again() => ForFun(app, daily.Date);
    /// <summary>The examples that show what is odd in a week (D-158).</summary>
    public static string[] Shows(Mix m) => [.. ((Mods[])[Mods.Wheel, Mods.HalfBlind, Mods.SideBets, Mods.DoubleEdge, Mods.Chaos]).Where(x => (m.Rules.Mods & x) != 0).Select(x => Watch.Of(x)!), .. m.Rules.Extra.Length > 0 ? ["big"] : (string[])[]];

    // ---- words ----------------------------------------------------------------------------------------
    public override Tip About => new($"Weekly challenge, {Weekly.Label(daily.Date)}", "Everybody gets the same cards against the same bots this week, and the same odd rules.", $"Five rounds of {Weekly.CardsText(daily.Date)}.",
        counts ? "This game counts, once. If you leave, it goes on where you left it." : "This game doesn't count: you have your result for this week.");
    public override Tip[] Tips => [About, .. extra];
    public override Badge[] Badges => [new(counts ? "Weekly" : "No score", [About]), .. extra.Select(e => new Badge(e.Title, [e]))];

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
        press("home", "Main menu", app.Home, false, 0);
    }
    /// <summary>A bid that came true, or not: told apart by the sign as well, not only by green and red.</summary>
    void Mark(Box b, bool good) {
        var d = app.Draw;
        d.Fill(b, good ? Green : Red);
        for (int i = 0; i < 9; i++) if (good) d.Fill(b.X + 3 + i * 1.2f, b.Y + (i < 3 ? 7 + i * 1.4f : 11.2f - (i - 3) * 1.4f), 2.2f, 3.2f, White); else { d.Fill(b.X + 3.5f + i, b.Y + 3.5f + i, 2, 2, White); d.Fill(b.X + 11.5f - i, b.Y + 3.5f + i, 2, 2, White); }
    }
}

/// <summary>Before the week's game: what is odd about it.</summary>
public sealed class WeeklyStart(App app, Daily daily) : Page(app) {
    protected override void Inside() {
        var mix = Weekly.MixOf(daily.Date);
        Head("Weekly challenge", $"The same cards and bots for everybody from {Weekly.Label(daily.Date)}, and rules that are a little odd. It counts once. If you leave, it goes on where you left it.", App.Home);
        var g = daily.Game;
        Tip[] tips = [.. mix.Extra.Select(e => new Tip(e.Title, e.Points)), .. Words.Badges(new View(g, Array.FindIndex(g.Players, p => p.Id == Battle.You))).SelectMany(b => b.Tips)];
        const float line = 1.25f, text = Wide - 60;
        float Tall(Tip t, float size) => 44 + t.Points.Sum(p => D.Height(Theme.Say(p), size, text, line) + 6) + 14;
        float y = Top + 112, size = 21;
        while (size > 15 && y + tips.Sum(t => Tall(t, size) + 14) > Bottom - 58) size -= .5f;
        foreach (var t in tips) {
            var box = new Box(X, y, Wide, Tall(t, size));
            D.Sheet(box, Light);
            D.Text(Theme.Say(t.Title), box.X + 19, y + 26, 25, Crimson);
            float at = y + 48;
            foreach (var p in t.Points) { D.Fill(box.X + 22, at + size * .5f, 6, 6, Ink); at += D.Para(Theme.Say(p), box.X + 41, at, text, size, Ink, line) + 6; }
            y += box.H + 14;
        }
        Press("read", new(X, Bottom - 44, 170, 44), "Let's play", () => WeeklyChallenge.Show(App, daily, true), Desktop.Look.Gold, 22);
        float left = X + 184;
        foreach (var show in WeeklyChallenge.Shows(mix)) {
            var label = $"Watch: {Theme.Say(Guide.Mode(show).Name)}";
            float w = Watch.Wide(D, label, 19);
            if (Watch.Button(App, $"watch:{show}", new(left, Bottom - 44, w, 44), label, size: 19)) Then = () => Watch.Open(App, show, () => App.Go(new WeeklyStart(App, daily)));
            left += w + 14;
        }
        Ui.First("read");
    }
}
