// The daily deal (D-109, daily.tsx) on the screen: its strip on the solo page, what is different at the table, and the
// result to copy. How the deal comes from the date and what is kept of it: Engine/Daily.cs.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

/// <summary>The day's game at a table. `counts`: the one that is written down after every move. Otherwise it is only for fun. The weekly challenge (WeeklyChallenge.cs) is one of these with other words and other rules.</summary>
public class DailyDeal {
    /// <summary>Under a new name since the days have four rounds (D-122): what was saved of a longer game fits no deal any more.</summary>
    const string Key = "jg-daily-4";
    public static SortedDictionary<string, SavedDay> Load(App app) => Daily.ReadDays(app.Save[Key]);

    protected readonly App app;
    internal readonly bool counts;
    internal Daily daily;
    double copiedAt = -1e9;
    bool copied;
    /// <summary>Where the games are kept in the save file.</summary>
    protected virtual string Store => Key;
    /// <summary>For your statistics it is one game, however often it is opened.</summary>
    public virtual string Known => $"daily-{daily.Date}";
    protected DailyDeal(App app, Daily daily, bool counts) { (this.app, this.daily, this.counts) = (app, daily, counts); Keep(); }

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
    public virtual void Again() => ForFun(app, daily.Date);

    // ---- the game goes on -----------------------------------------------------------------------------
    /// <summary>What a bot does here. It may be worked out on any thread: its dice come from the date and the place in the game.</summary>
    public Func<Move?> Bot(Game g) { var dice = daily.Dice; return () => Daily.BotRolls(dice, g); }
    /// <summary>A move was made; `yours` if it was yours. Written down at once, so that a game that was left goes on where it stood.</summary>
    public void Moved(Game next, Move? yours) { daily = daily.After(next, yours); Keep(); }
    void Keep() {
        if (!counts) return;
        var days = Kept;
        daily.Keep(days);
        if (Store == Key) Honours.KeepDays(app, days); // before the list of games, which forgets its oldest one
        app.Save[Store] = Daily.WriteDays(days);
    }
    protected SortedDictionary<string, SavedDay> Kept => Daily.ReadDays(app.Save[Store]);

    // ---- words ----------------------------------------------------------------------------------------
    protected bool Over => daily.Game.Phase == Phase.GameOver;
    public virtual Tip About => new($"Daily deal, {Daily.Label(daily.Date)}", "Everybody gets the same cards against the same bots on this day.",
        $"Four rounds of {Daily.RoundsText(daily.Date)}. The mix comes from the date.",
        counts ? "This game counts, once. If you leave, it goes on where you left it." : "This game doesn't count: you have your result for this day.");
    /// <summary>What there is to read on top of the rules, and the chips for it in the bar.</summary>
    public virtual Tip[] Tips => [About];
    public virtual Badge[] Badges => [new(counts ? "Daily deal" : "No score", [About])];
    /// <summary>Something is to be read before the first move, and the bots wait for it (`Read` shows it over the table).</summary>
    public virtual bool Reading => false;
    public virtual void Read(Game g) { }
    /// <summary>The game that counts can't be started again before it is over.</summary>
    public bool MayAgain => !counts || Over;
    public const string AgainText = "The same cards from round 1. It doesn't count, and your result stays.";
    public string LeaveText => counts ? "Your game is kept. Next time it goes on right here." : "This game doesn't count, and it can't be continued.";

    /// <summary>After the game: the line for the group chat, and where to go from here. How high it is, then into `f`.</summary>
    public virtual float EndRoom => (counts ? 0 : 28) + (Result is null ? 0 : Honours.SharedHeight + (Streak?.Longest is { Length: > 0 } ? 28 : 0) + (daily.Date != app.Today() ? 52 : 0));
    Streak? streak;
    /// <summary>The days in a row up to the day of this deal.</summary>
    Streak? Streak => Result is null ? null : streak ??= Honours.StreakWith(app, daily.Date);
    Game? first;
    /// <summary>The game that counted: after one for fun, the text is still about that.</summary>
    Game Counted => first ??= counts ? daily.Game : Daily.Resume(daily.Date, app.Save.Name, Kept.GetValueOrDefault(daily.Date)).Game;
    DailyResult? result;
    protected DailyResult? Result => result ??= Over ? counts ? Daily.ResultOf(daily.Game) : Kept.GetValueOrDefault(daily.Date)?.Result : null;
    public virtual void Ends(Flow f, Action<string, float, Color, float> say, Action<string, string, Action, bool, float> press) {
        if (!counts) { say($"This game didn't count.{(Result is null ? "" : " Your result for this day:")}", 18, Muted, 22); f.Break(); }
        if (Result is { } r) {
            var text = Shared.Text(daily.Date, r, Counted, Streak!.Value.InARow);
            Honours.ShowShared(app.Draw, f, text);
            if (Streak.Value.Longest is { Length: > 0 } longest) { say(longest, 17, Muted, 22); f.Break(); }
            Copy(press, text);
        }
        if (daily.Date != app.Today()) press("today", "Today's deal", () => Open(app), true, 0);
        press("again", "Play again without a score", Again, false, 0);
        press("home", "Back to Solo", app.Home, false, 0);
    }
    protected void Copy(Action<string, string, Action, bool, float> press, string text) {
        const string failed = "It could not be copied";
        press("copy", app.Ui.Now - copiedAt > 2000 ? "Copy result" : copied ? "Copied!" : failed, () => (copied, copiedAt) = (app.Copy(text), app.Ui.Now), true, app.Ui.Wide(failed)); // as wide for every word on it
    }
}

public sealed partial class Table {
    readonly DailyDeal? deal;
    /// <summary>This is the game of the day or the week. It may have been left anywhere, so the table is set as it stood.</summary>
    public DailyDeal? Deal {
        get => deal;
        init {
            deal = value;
            // For your statistics the day is one game, however often it is opened; playing it again adds nothing.
            counter = deal!.counts ? new(app, Opponents.Bots, deal.Known) : null;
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
        var now = app.Today();
        // Read again only when midnight comes while this page is open.
        if (now != today) {
            var days = DailyDeal.Load(app);
            (today, day) = (now, Daily.DayToPlay(days, now));
            saved = days.GetValueOrDefault(day);
            streak = Honours.StreakNow(app).Text;
        }
        var result = saved?.Result;
        return Solo.Small(app, b, "Daily deal", Daily.Label(day), (result is not null ? "Played! New cards tomorrow."
            : day != now ? "Yesterday's game isn't finished yet. Today's deal comes after it." : $"The same cards and bots for everybody, about 6 minutes: {Daily.RoundsText(day)}.") + (streak.Length > 0 ? $" {streak}" : ""),
            "daily", result is { } r ? $"Today: {r}" : saved?.Moves.Length > 0 ? "Go on playing" : "Play today's deal", result is null ? Desktop.Look.Gold : Desktop.Look.Wood);
    }
}
