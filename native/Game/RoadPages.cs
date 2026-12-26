// The pages of the Road (roadstart.tsx, roadpage.tsx): which of the four roads, the keepsake before every fight, and the boss.
namespace JestersGambit.Desktop;
using Engine;

/// <summary>The run as it is kept, and the page or the table that shows how it stands.</summary>
public static class RoadWay {
    const string Key = "jg-road", LevelKey = "jg-road-level";
    public static Runs Load(App app) => Runs.Read(app.Save[Key]);
    public static void Keep(App app, Runs runs) => app.Save[Key] = runs.Text();
    /// <summary>The road chosen last on the first page.</summary>
    public static Difficulty? Chosen(App app) => Enum.TryParse<Difficulty>(app.Save[LevelKey], true, out var d) ? d : null;
    public static void Choose(App app, Difficulty d) => app.Save[LevelKey] = d.ToString().ToLowerInvariant();

    /// <summary>To where the run stands: the four roads, a choice, the next boss, or the table of a fight that was left.</summary>
    public static void Go(App app) {
        var saved = Load(app);
        if (saved.Run is { Steps: > 0 }) { app.Go(TableOf(app)); return; }
        app.Go(new Solo(app)); // (the pages come here)
    }
    /// <summary>The table of the fight that is on, or that begins.</summary>
    public static Table TableOf(App app) => throw new NotImplementedException();
}
