// The daily deal (D-109, daily.tsx) on the screen: its strip on the solo page, what is different at the table, and the
// result to copy. How the deal comes from the date and what is kept of it: Engine/Daily.cs.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

/// <summary>The day's game at a table. `counts`: the one that is written down after every move. Otherwise it is only for fun.</summary>
public sealed class DailyDeal {
    /// <summary>Under a new name since the days have four rounds (D-122): what was saved of a longer game fits no deal any more.</summary>
    const string Key = "jg-daily-4";
    public static SortedDictionary<string, SavedDay> Load(App app) => Daily.ReadDays(app.Save[Key]);

    readonly App app;
    internal readonly bool counts;
    internal Daily daily;
    double copiedAt = -1e9;
    bool copied;
    DailyDeal(App app, Daily daily, bool counts) { (this.app, this.daily, this.counts) = (app, daily, counts); Keep(); }

    /// <summary>The day's game as it was left; a finished one shows its result again.</summary>
    public static void Open(App app) {
        var days = Load(app);
        var date = Daily.DayToPlay(days, app.Today());
        var saved = days.GetValueOrDefault(date);
        var d = Daily.Resume(date, app.Save.Name, saved);
        // Has a result, but its moves can't be read any more: nothing to score a second time.
        if (saved?.Result is not null && d.Game.Phase != Phase.GameOver) ForFun(app, date); else Show(app, d, true);
    }
    static void ForFun(App app, string date) => Show(app, Daily.New(date, app.Save.Name), false);
    static void Show(App app, Daily d, bool counts) {
        var deal = new DailyDeal(app, d, counts);
        app.Go(new Table(app, d.Game, _ => (Daily.Level, null), $"Daily deal, {Daily.Label(d.Date)}{(counts ? "" : ", without a score")}", deal.Again) { Deal = deal });
    }
    public void Again() => ForFun(app, daily.Date);

    // ---- the game goes on -----------------------------------------------------------------------------
    /// <summary>What a bot does here. It may be worked out on any thread: its dice come from the date and the place in the game.</summary>
    public Func<Move?> Bot(Game g) { var date = daily.Date; return () => Daily.BotMove(date, g); }
    /// <summary>A move was made; `yours` if it was yours. Written down at once, so that a game that was left goes on where it stood.</summary>
    public void Moved(Game next, Move? yours) { daily = daily.After(next, yours); Keep(); }
    void Keep() {
        if (!counts) return;
        var days = Load(app);
        daily.Keep(days);
        Honours.KeepDays(app, days); // before the list of games, which forgets its oldest one
        app.Save[Key] = Daily.WriteDays(days);
    }

    // ---- words ----------------------------------------------------------------------------------------
    bool Over => daily.Game.Phase == Phase.GameOver;
    public Tip About => new($"Daily deal, {Daily.Label(daily.Date)}", "Everybody gets the same cards against the same bots on this day.",
        $"Four rounds of {Daily.RoundsText(daily.Date)}. The mix comes from the date.",
        counts ? "This game counts, once. If you leave, it goes on where you left it." : "This game doesn't count: you have your result for this day.");
    public Badge Badge => new(counts ? "Daily deal" : "No score", [About]);
    /// <summary>The game that counts can't be started again before it is over.</summary>
    public bool MayAgain => !counts || Over;
    public const string AgainText = "The same cards from round 1. It doesn't count, and your result stays.";
    public string LeaveText => counts ? "Your game is kept. Next time it goes on right here." : "This game doesn't count, and it can't be continued.";

    /// <summary>After the game: the line for the group chat, and where to go from here. How high it is, then into `f`.</summary>
    public float EndRoom => (counts ? 0 : 28) + (Result is null ? 0 : Honours.SharedHeight + (Streak?.Longest is { Length: > 0 } ? 28 : 0) + (daily.Date != app.Today() ? 52 : 0));
    Streak? streak;
    /// <summary>The days in a row up to the day of this deal.</summary>
    Streak? Streak => Result is null ? null : streak ??= Honours.StreakWith(app, daily.Date);
    Game? first;
    /// <summary>The game that counted: this one, or for a game without a score the one that was played before.</summary>
    Game Counted => counts ? daily.Game : first ??= Daily.Resume(daily.Date, app.Save.Name, Load(app).GetValueOrDefault(daily.Date)).Game;
    DailyResult? result;
    DailyResult? Result => result ??= Over ? counts ? Daily.ResultOf(daily.Game) : Load(app).GetValueOrDefault(daily.Date)?.Result : null;
    public void Ends(Flow f, Action<string, float, Color, float> say, Action<string, string, Action, bool, float> press, Action line) {
        if (!counts) { say($"This game didn't count.{(Result is null ? "" : " Your result for this day:")}", 18, Muted, 22); line(); }
        if (Result is { } r) {
            var text = Shared.Text(daily.Date, r, Counted, Streak!.Value.InARow);
            Honours.ShowShared(app.Draw, f, text);
            if (Streak.Value.Longest is { Length: > 0 } longest) { say(longest, 17, Muted, 22); line(); }
            const string failed = "It could not be copied";
            press("copy", app.Ui.Now - copiedAt > 2000 ? "Copy result" : copied ? "Copied!" : failed, () => (copied, copiedAt) = (app.Copy(text), app.Ui.Now), true, app.Ui.Wide(failed)); // as wide for every word on it
        }
        if (daily.Date != app.Today()) press("today", "Today's deal", () => Open(app), true, 0);
        press("again", "Play again without a score", Again, false, 0);
        press("home", "Back to Solo", app.Home, false, 0);
    }
}

public sealed partial class Table {
    readonly DailyDeal? deal;
    /// <summary>This is the day's game. It may have been left anywhere, so the table is set as it stood.</summary>
    public DailyDeal? Deal {
        get => deal;
        init {
            deal = value;
            // For your statistics the day is one game, however often it is opened; playing it again adds nothing.
            counter = deal!.counts ? new(app, Opponents.Bots, $"daily-{deal.daily.Date}") : null;
            if (g.Phase == Phase.Bidding) return; // a round begins as always: its sign, the cards, trump
            (herald, roundAt) = (null, -1e9);
            if (g.Table.Count > 0) best = g.Table[Rules.Winner(g.Table, g.Trump.Suit)].Card;
            tosses = g.Duel?.Tosses.Length ?? 0; // tossed before
        }
    }
    bool MayAgain => net is null && (deal?.MayAgain ?? true);
    Game Dealt() {
        var next = g.Apply(-1, new Move.Next());
        deal?.Moved(next, null);
        return next;
    }
}

/// <summary>On the solo page: today's deal, or today's result.</summary>
public sealed class DailyPanel(App app) {
    string? today;
    string day = "", streak = "";
    SavedDay? saved;
    /// <summary>Was its button pressed?</summary>
    public bool Show(Box b) {
        var (d, now) = (app.Draw, app.Today());
        // Read again only when midnight comes while this page is open.
        if (now != today) {
            var days = DailyDeal.Load(app);
            (today, day) = (now, Daily.DayToPlay(days, now));
            saved = days.GetValueOrDefault(day);
            streak = Honours.StreakNow(app).Text;
        }
        var result = saved?.Result;
        d.Sheet(b, Light);
        float x = b.X + 19, w = d.Text("Daily deal", x, b.Y + 25, 28, Ink);
        w += 12 + d.Text(Daily.Label(day), x + w + 12, b.Y + 27, 20, Muted);
        var label = result is { } r ? $"Today: {r}" : saved?.Moves.Length > 0 ? "Go on playing" : "Play today's deal";
        float wide = Math.Max(280, app.Ui.Wide(label));
        d.Text(streak, x + w + 18, b.Y + 27, d.Fit(streak, b.R - 19 * 2 - wide - x - w - 18, 17), Crimson);
        d.Para(result is not null ? "You have played it. You can play it again without a score; there are new cards tomorrow."
            : day != now ? "Yesterday's game isn't finished yet. Today's deal comes after it."
            : $"The same cards and bots for everybody, once a day: four rounds of {Daily.RoundsText(day)}, about 6 minutes.", x, b.Y + 46, b.W - wide - 19 * 3, 19, Ink, 1.05f);
        return app.Ui.Button("daily", new(b.R - 19 - wide, b.Cy - 26, wide, 52), label, result is null ? Desktop.Look.Gold : Desktop.Look.Wood, size: 20);
    }
}
