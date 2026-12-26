// The Jester's two lessons about Sealed Fate (tutorial.ts), from the same data as the others (data/lessons.json, "sealed").
using System.Text.Json;

namespace JestersGambit.Engine;

public abstract record SealedStep {
    /// <summary>The Jester explains; a button with the word `Next` goes on. He points at the pool, or at the plates of players.</summary>
    public sealed record Say(string Text, string Next, bool Pool, int[] Plates) : SealedStep;
    /// <summary>Somebody else moves.</summary>
    public sealed record Theirs(int Seat, SealedMove Move) : SealedStep;
    /// <summary>Your move. Every other one gets an answer, the doomsayer sometimes one of its own. `Show`: he points at it at once.</summary>
    public sealed record Yours(SealedMove Move, string Text, string? Instead, string? Doom, bool Show) : SealedStep {
        public string Answer(SealedMove m) => (m is SealedMove.Doom ? Doom : null) ?? Instead ?? "Not that one.";
    }
}
public sealed record SealedLesson(string Id, string Title, string About, SealedGame Scene, SealedStep[] Steps);

public static class SealedLessons {
    public static IReadOnlyList<SealedLesson> All { get; } = Read();
    public static SealedLesson? ById(string id) => All.FirstOrDefault(l => l.Id == id);
    public static SealedLesson? After(SealedLesson l) => All.SkipWhile(x => x.Id != l.Id).Skip(1).FirstOrDefault();

    static SealedLesson[] Read() {
        using var s = typeof(SealedLessons).Assembly.GetManifestResourceStream("lessons.json")!;
        using var doc = JsonDocument.Parse(s);
        return [.. doc.RootElement.GetProperty("sealed").EnumerateArray().Select(One)];
    }
    static SealedLesson One(JsonElement l) {
        static string Str(JsonElement e, string n) => e.GetProperty(n).GetString()!;
        static string? Maybe(JsonElement e, string n) => e.TryGetProperty(n, out var v) ? v.GetString() : null;
        Player[] players = [.. l.GetProperty("players").EnumerateArray().Select(p => new Player(Str(p, "id"), Str(p, "name")))];
        static SealedMove MoveOf(JsonElement m) =>
            m.TryGetProperty("seals", out var seals) ? new SealedMove.Predict([.. seals.EnumerateArray().Select(n => n.GetInt32())]) : m.TryGetProperty("play", out var card) ? new SealedMove.Play(Card.Parse(card.GetString()!))
            : m.TryGetProperty("giveBack", out var seal) ? new SealedMove.GiveBack(seal.GetInt32()) : m.TryGetProperty("magician", out _) ? new SealedMove.Doom() : throw new InvalidDataException($"a move nobody knows: {m}");
        SealedStep StepOf(JsonElement s) =>
            s.TryGetProperty("next", out var next) ? new SealedStep.Say(Str(s, "say"), next.GetString()!, s.GetProperty("pool").GetBoolean(), [.. s.GetProperty("plates").EnumerateArray().Select(n => n.GetInt32())])
            : s.TryGetProperty("by", out var who) ? new SealedStep.Theirs(who.GetInt32(), MoveOf(s.GetProperty("move")))
            : new SealedStep.Yours(MoveOf(s.GetProperty("you")), Str(s, "say"), Maybe(s, "instead"), Maybe(s, "doom"), s.TryGetProperty("show", out _));
        return new(Str(l, "id"), Str(l, "title"), Str(l, "about"), SealedGame.Scene(players, l.GetProperty("dealer").GetInt32(), [.. l.GetProperty("hands").EnumerateArray().Select(h => h.EnumerateArray().Select(c => Card.Parse(c.GetString()!)).ToArray())]),
            [.. l.GetProperty("steps").EnumerateArray().Select(StepOf)]);
    }
}
