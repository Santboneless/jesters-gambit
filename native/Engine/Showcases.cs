// Examples that play by themselves (showcases.ts, D-158): a short scene at the real table for every way to play. Who plays
// what and what the Jester says to it is data shared with the web version (data/showcases.json, made by tools/share.mjs);
// here is how a scene stands after some of it, so that one can go back and forth. How it is shown: Game/Watch.cs.
using System.Text.Json;

namespace JestersGambit.Engine;

public abstract record Beat {
    /// <summary>The Jester says something, and points at a place of the table or at the plates of players. `Along`: what comes next doesn't wait until he has finished.</summary>
    public sealed record Say(string Text, string? Place, int[] Plates, bool Along) : Beat;
    /// <summary>What the Jester says when you are to do it yourself. Only the example that can be played as well has these.</summary>
    public string? Ask { get; init; }
    /// <summary>Somebody moves; yours are shown first, by a hand that presses the button.</summary>
    public sealed record Play(int Seat, Move Move) : Beat;
    /// <summary>The same in Sealed Fate.</summary>
    public sealed record Seal(int Seat, SealedMove Move) : Beat;
    /// <summary>The Road: a keepsake is chosen; one is used, for this player.</summary>
    public sealed record Take(string Id) : Beat;
    public sealed record Use(string Id, int Who) : Beat;
}
/// <summary>`About`: what there is to see. `Boss`: a battle as in story mode. `Road`: the same on the Road, how many are beaten already, the life you bring and what is in your bag. One of `Scene` and `Sealed` is there.</summary>
public sealed record Showcase(string Id, string Title, string About, Scene? Scene, SealedGame? Sealed, Beat[] Beats, string? Boss, (int Beaten, int Life, string[] Kit)? Road) {
    public int You => Array.FindIndex(Scene?.Players ?? Sealed!.Players, p => p.Id == Battle.You);
    /// <summary>Where he says something: the parts one can jump to.</summary>
    public int[] Parts { get; } = [.. Enumerable.Range(0, Beats.Length).Where(i => Beats[i] is Beat.Say)];
}

/// <summary>How an example stands after so many of its beats. On the Road there is only the run at first, and the fight comes with the choice.</summary>
public sealed record ShowState(Showcase Show, int At, Game? Game, SealedGame? Sealed, Run? Run, RoadFight? Fight) {
    public static ShowState Begin(Showcase s) => new(s, 0, s.Road is null ? s.Scene?.Start() : null, s.Sealed, s.Road is null ? null : RunOf(s), null);
    /// <summary>A run on which this fight and this choice really come next.</summary>
    static Run RunOf(Showcase s) {
        var (beaten, life, kit) = s.Road!.Value;
        uint seed = 1;
        while (Engine.Road.Order(seed, RoadLevel.Medium)[beaten] != s.Boss || !s.Beats.OfType<Beat.Take>().All(t => Engine.Road.Offer(seed, beaten, kit).Contains(t.Id))) seed++;
        return new(1, RoadLevel.Medium, [], seed, new(beaten, 0, 96), kit, beaten, life, 0, 0, [], 0);
    }
    public ShowState Next() {
        var next = this with { At = At + 1 };
        switch (Show.Beats[At]) {
            case Beat.Play p: return Fight is null ? next with { Game = Game!.Apply(p.Seat, p.Move) } : next with { Fight = Fight.Theirs(p.Seat, p.Move) };
            case Beat.Seal m: return next with { Sealed = Sealed!.Apply(m.Seat, m.Move) };
            case Beat.Take t: { var run = Run!.Choose(t.Id); return next with { Run = run, Fight = RoadFight.Scene(run, Show.Scene!.Start()) }; }
            case Beat.Use u: return next with { Fight = Fight!.Mine(RoadMove.Power(u.Id, new(Target: u.Who), Fight.Game.Players)) };
            default: return next;
        }
    }
    public static ShowState After(Showcase s, int beats) { var now = Begin(s); while (now.At < beats) now = now.Next(); return now; }
}

public static class Showcases {
    public static IReadOnlyList<Showcase> All { get; }
    /// <summary>This one can be played as well: you do what the hand does. (The others have a lesson of their own, with an answer to every move.)</summary>
    public static string? Yours { get; }
    /// <summary>The hand that presses the buttons: lines of letters, and a colour for each of them.</summary>
    public static (string[] Rows, IReadOnlyDictionary<char, string> Colours) Hand { get; }
    public static Showcase ById(string id) => All.First(s => s.Id == id);
    /// <summary>The lesson that teaches the same.</summary>
    public static string? LessonOf(string id) => id == "round" ? Lessons.Base[0].Id : id == "story" ? Lessons.Battle.Id : id == Yours ? id : Lessons.Modes.FirstOrDefault(l => l.Mode == id)?.Id ?? (SealedLessons.ById(id) is null ? null : id);

    static Showcases() {
        using var s = typeof(Showcases).Assembly.GetManifestResourceStream("showcases.json")!;
        using var doc = JsonDocument.Parse(s);
        var all = doc.RootElement;
        Yours = Maybe(all, "yours");
        var hand = all.GetProperty("hand");
        Hand = ([.. hand.GetProperty("rows").EnumerateArray().Select(r => r.GetString()!)], hand.GetProperty("colours").EnumerateObject().ToDictionary(c => c.Name[0], c => c.Value.GetString()!));
        All = [.. all.GetProperty("shows").EnumerateArray().Select(Read)];
    }
    static string? Maybe(JsonElement e, string n) => e.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
    static Showcase Read(JsonElement s) {
        var scene = s.TryGetProperty("scene", out var there) ? Lessons.SceneOf(there) : null;
        var other = s.TryGetProperty("sealed", out var seals) ? SealedLessons.SceneOf(seals) : null;
        var players = scene?.Players ?? other!.Players;
        Beat BeatOf(JsonElement b) =>
            b.TryGetProperty("say", out var say) ? new Beat.Say(say.GetString()!, Maybe(b, "at"), b.TryGetProperty("at", out var at) && at.ValueKind == JsonValueKind.Array ? [.. at.EnumerateArray().Select(id => Lessons.SeatOf(players, id))] : [], b.TryGetProperty("on", out _))
            : b.TryGetProperty("take", out var take) ? new Beat.Take(take.GetString()!) { Ask = Maybe(b, "ask") }
            : b.TryGetProperty("use", out var use) ? new Beat.Use(use.GetString()!, Lessons.SeatOf(players, b.GetProperty("who"))) { Ask = Maybe(b, "ask") }
            : Lessons.SeatOf(players, b.GetProperty("by")) is var seat && other is not null ? new Beat.Seal(seat, SealedLessons.MoveOf(b.GetProperty("move"))) { Ask = Maybe(b, "ask") } : new Beat.Play(seat, Lessons.MoveOf(b.GetProperty("move"), players)) { Ask = Maybe(b, "ask") };
        return new(s.GetProperty("id").GetString()!, s.GetProperty("title").GetString()!, s.GetProperty("about").GetString()!, scene, other, [.. s.GetProperty("beats").EnumerateArray().Select(BeatOf)], Maybe(s, "boss"),
            s.TryGetProperty("road", out var road) ? (road.GetProperty("beaten").GetInt32(), road.GetProperty("life").GetInt32(), [.. road.GetProperty("kit").EnumerateArray().Select(k => k.GetString()!)]) : null);
    }
}
