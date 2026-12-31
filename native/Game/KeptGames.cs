// Games against bots that go on after the program was closed (usesave.tsx): the ones that wait, on the pages where a game is set
// up; the way back to them; and the question before a new one takes the place of one that would be lost. How a game is kept,
// and when it can't be continued: Engine/Kept.cs.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public static class KeptGames {
    // ---- the ones that wait ---------------------------------------------------------------------------
    /// <summary>What was found in the save file, so that a page doesn't play it again in every picture.</summary>
    static readonly Dictionary<string, (string? Raw, object? Game)> found = [];
    static K? Find<K>(App app, string key, Func<string?, K?> read) where K : class {
        var raw = app.Save[key];
        if (!found.TryGetValue(key, out var f) || f.Raw != raw) found[key] = f = (raw, read(raw));
        return (K?)f.Game;
    }
    /// <summary>For the test robot: as when the program has just begun.</summary>
    public static void Anew() => found.Clear();
    public static Kept<Game, Move>? Free(App app) => Find(app, FreeGame.Store, FreeGame.Read);
    public static Kept<Game, Move>? Battle(App app) => Find(app, StoryBattle.Store, StoryBattle.Read);
    public static Kept<SealedGame, SealedMove>? Sealed(App app) => Find(app, SealedFate.Store, SealedFate.Read);

    /// <summary>The button that leads back to it.</summary>
    public const string GoOn = "go-on";
    public const string Leaves = "Your game is kept. Next time it goes on right here.", LeavesBattle = "Your battle is kept. Next time it goes on right here.";

    // ---- to the table ---------------------------------------------------------------------------------
    /// <summary>A new game of free play, or the one that was left.</summary>
    public static void Begin(App app, FreeGame game, string? title = null) => Sit(app, Kept<Game, Move>.Begin(game, Counter.New()), title);
    public static void Sit(App app, Kept<Game, Move> kept, string? title = null) {
        var origin = (FreeGame)kept.From;
        int n = origin.Players.Length;
        // Again: the same players and rules, another first dealer and other cards.
        app.Go(new Table(app, kept.State, id => (origin.Levels[Array.FindIndex(origin.Players, p => p.Id == id)], null), title ?? $"Free play vs {n - 1} bots",
            () => Begin(app, origin with { Config = origin.Config with { FirstDealer = Random.Shared.Next(n) }, Seed = app.Seed() }, title), kept: kept));
    }
    /// <summary>The table of a battle, with the boss as the worn theme plays it.</summary>
    public static Table TableOf(App app, Kept<Game, Move> kept) {
        var origin = (StoryBattle)kept.From;
        var boss = Theme.Dress(Bosses.ById(origin.Boss).At(origin.Level));
        return new(app, kept.State.Named(Engine.Battle.Players(boss, origin.Name)), id => Engine.Battle.BotFor(boss, id) is var (l, p) ? (l, p) : default, Desktop.Fight.TitleOf(boss, origin.Level),
            () => app.Go(Meet.Table(app, boss, origin.Level)), new Fight(app, boss, origin.Level, on: kept.State), kept: kept);
    }
    public static void Begin(App app, SealedFate game) => Sit(app, Kept<SealedGame, SealedMove>.Begin(game, Counter.New()));
    public static void Sit(App app, Kept<SealedGame, SealedMove> kept) => app.Go(new SealedTable(app, kept.State, () => Begin(app, (SealedFate)kept.From with { Seed = app.Seed() }), kept: kept));

    // ---- words ----------------------------------------------------------------------------------------
    static int You(Player[] players) => Array.FindIndex(players, p => p.Id == Engine.Battle.You);
    static string NameOf(StoryBattle b) => Theme.Dress(Bosses.ById(b.Boss)).Name;
    /// <summary>"round 3 of 15 against 3 bots, 40 points so far"</summary>
    static string Stands(Game g) {
        int points = g.Scores[You(g.Players)];
        return $"round {g.Round} of {g.Config.Rounds} against {g.Seats - 1} bots{(g.History.Count == 0 ? "" : $", {points} {(Math.Abs(points) == 1 ? "point" : "points")} so far")}";
    }
    static string Stands(SealedGame g) => $"round {g.Round} of {g.Config.Rounds} against {g.Seats - 1} bots";
    /// <summary>"Grik (Medium), round 3. Life: you 240, Grik 90"</summary>
    static string StandsBattle(Kept<Game, Move> k) {
        var origin = (StoryBattle)k.From;
        var (name, now) = (NameOf(origin), origin.Stands(k.State));
        return $"{name} ({origin.Level}), round {k.State.Round}. Life: you {now.YourLife}, {name} {now.BossLife}";
    }
    /// <summary>For the home page and the one of free play.</summary>
    public static string? FreeNote(App app) => Free(app) is { } k ? $"Your game waits: round {k.State.Round} of {k.State.Config.Rounds}" : null;
    public static string? SealedNote(App app) => Sealed(app) is { } k ? $"Your game waits: round {k.State.Round} of {k.State.Config.Rounds}" : null;
    public static string? StoryNote(App app) => Battle(app) is { } k ? $"Your battle waits: {NameOf((StoryBattle)k.From)}, round {k.State.Round}" : null;

    // ---- on the pages ---------------------------------------------------------------------------------
    /// <summary>The game that waits, on the page where another one would be set up, with the button to go on with it. Is there one?</summary>
    public static bool OfferFree(App app, Box b) => Free(app) is { } k && Strip(app, b, "Your game is waiting:", $"{Stands(k.State)}.", "Go on playing", () => Sit(app, k));
    public static bool OfferBattle(App app, Box b) => Battle(app) is { } k && Strip(app, b, "Your battle is waiting:", $"{StandsBattle(k)}.", "Go on fighting", () => app.Go(TableOf(app, k)));
    public static bool OfferSealed(App app, Box b) => Sealed(app) is { } k && Strip(app, b, "Your game is waiting:", $"{Stands(k.State)}.", "Go on playing", () => Sit(app, k));
    static bool Strip(App app, Box b, string title, string text, string label, Action go) {
        var (d, ui) = (app.Draw, app.Ui);
        float w = ui.Wide(label);
        d.Sheet(b, "#f6dc95", 3, 0);
        float room = b.W - w - 34;
        d.Text(title, b.X + 12, b.Cy - 11, 19, Ink);
        d.Text(text, b.X + 12, b.Cy + 11, d.Fit(text, room, 17, 13), Ink);
        if (ui.Button(GoOn, new(b.R - w - 8, b.Cy - 22, w, 40), label, Desktop.Look.Gold)) app.Then(go);
        ui.First(GoOn);
        return true;
    }

    /// <summary>Makes room for a new game: asks first if one waits in which you have made a move.</summary>
    public static void RoomForFree(App app, Action go) { if (Free(app) is { Begun: true } k) Ask(app, "game", $"Your last game is still open: {Stands(k.State)}. It can't be continued after that.", go); else go(); }
    public static void RoomForBattle(App app, Action go) { if (Battle(app) is { Begun: true } k) Ask(app, "battle", $"Your last battle is still open: {StandsBattle(k)}. It can't be continued after that, and doesn't count as a loss.", go); else go(); }
    public static void RoomForSealed(App app, Action go) { if (Sealed(app) is { Begun: true } k) Ask(app, "game", $"Your last game is still open: {Stands(k.State)}. It can't be continued after that.", go); else go(); }
    static void Ask(App app, string what, string text, Action go) => app.Question($"Start a new {what}?", text, $"New {what}", go, "Keep the old one");
}

public sealed partial class Table {
    /// <summary>For the test robot.</summary>
    public Fight? Foe => fight;
    /// <summary>The game as it is kept: a step ahead of the picture when a drawn battle comes to the coin.</summary>
    Kept<Game, Move>? kept;
    bool unsaved;
    /// <summary>A move was made; −1 and null: the next round was dealt.</summary>
    void Further(int seat, Move? m) {
        if (kept is null) return;
        // A table that was changed from outside (the test robot does that) isn't the one that is kept any more.
        try { kept = kept.After(seat, m); } catch (RuleException) { app.Save[kept.From.Key] = null; kept = null; }
        unsaved = true;
    }
    /// <summary>Written down once in a picture, together with all that this move counted for: whenever the program is stopped, either all of that is saved or nothing. A game that is over needn't be kept.</summary>
    void Keep() {
        if (!unsaved || kept is null) return;
        unsaved = false;
        app.Save[kept.From.Key] = kept.Over ? null : kept.Write();
    }
}

public sealed partial class SealedTable {
    Kept<SealedGame, SealedMove>? kept;
    bool unsaved;
    void Further(int seat, SealedMove? m) { if (kept is not null) (kept, unsaved) = (kept.After(seat, m), true); }
    /// <summary>As at the other table.</summary>
    void Keep() {
        if (!unsaved || kept is null) return;
        unsaved = false;
        app.Save[kept.From.Key] = kept.Over ? null : kept.Write();
    }
    /// <summary>The table as it was left: nothing flies in, and nothing counts up.</summary>
    void Rest() {
        if (v.Phase == SealedPhase.Predict && !v.Ready.Any(r => r)) return; // a round begins as always
        (herald, roundAt, pointsWere, botAt) = (null, -1e9, [.. v.Points], now + 900 * app.Prefs.Pace);
        // Whoever has to choose a seal chooses it for the trick that still lies there.
        IReadOnlyList<Played> lies = v.Phase == SealedPhase.GiveBack ? v.LastTrick!.Cards : v.Table;
        foreach (var p in lies) trick.Add(new(p.Seat, p.Card, now - 1e6, 0, 0, 0));
        if (lies.Count > 0) best = lies[Rules.Winner(lies, SealedGame.Trump)].Card;
        if (v.Phase == SealedPhase.GiveBack) done = new(v.LastTrick!.Winner, now - 1e6, double.PositiveInfinity) { GoneAt = double.PositiveInfinity };
    }
}
