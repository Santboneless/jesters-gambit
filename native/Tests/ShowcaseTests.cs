// The examples that play by themselves (D-158): every move is allowed, one can jump to any part of them, and after every beat
// the table is the same as in the web version (tools/showcases.mjs).
using JestersGambit.Engine;

namespace JestersGambit.Tests;

static class ShowcaseTests {
    static void That(bool ok, string what) { if (!ok) throw new Exception(what); }

    public static readonly (string, Action)[] All = [
        ("examples: one for the game, for the two ways to fight the bosses, and for every additional mode, each with a lesson that teaches the same", () => {
            That(string.Join(' ', Showcases.All.Select(s => s.Id)) == "round story road wheel halfblind teams sidebets sword chaos stacked big extreme", string.Join(' ', Showcases.All.Select(s => s.Id)));
            foreach (var s in Showcases.All) That(s.Id is "road" ? Showcases.Yours == s.Id : Showcases.LessonOf(s.Id) is { } l && (Lessons.All.Any(x => x.Id == l) || SealedLessons.ById(l) is not null), $"{s.Id} has no lesson");
            That(Showcases.Hand.Rows.Length == 24 && Showcases.Hand.Rows.All(r => r.Length == 24 && r.All(c => c == '.' || Showcases.Hand.Colours.ContainsKey(c))), "the hand");
        }),
        .. Showcases.All.Select(s => ($"example \"{s.Title}\": it plays to its end, from wherever one jumps to, and the last word is about the results", (Action)(() => {
            for (int i = 0; i <= s.Beats.Length; i++) That(ShowState.After(s, i).At == i, $"beat {i}");
            var end = ShowState.After(s, s.Beats.Length);
            That((end.Fight?.Game ?? end.Game)?.Phase == Phase.RoundOver || end.Sealed?.Phase == SealedPhase.RoundOver, "the round is over");
            That(s.Beats[^1] is Beat.Say { Along: false } && s.You == 0 && s.Parts.Length is >= 4 and <= 9, "his words");
            // The hand presses what there is to press: your moves and what the Road has for you.
            That(s.Beats.Count(b => b is Beat.Play { Seat: 0 } or Beat.Seal { Seat: 0 }) >= 2, "you do something");
            if (s.Id == Showcases.Yours) That(s.Beats.All(b => (b.Ask is not null) == b is Beat.Take or Beat.Use or Beat.Play { Seat: 0 }), "he asks for everything you are to do");
        }))),
        ("examples: the battle costs Grik 40, and one round on the Road is enough for Wanda", () => {
            var story = Showcases.ById("story");
            var b = new Battle(Bosses.ById(story.Boss!), story.Scene!.Players, ShowState.After(story, story.Beats.Length).Game!.History);
            That(b.Blows is [{ ToBoss: 40, ToYou: 0 }] && b.Won is null, "Grik");
            var fight = ShowState.After(Showcases.ById("road"), Showcases.ById("road").Beats.Length).Fight!;
            That(fight.Battle is { Won: true, You: > 0 } f && f.Blows[0] is { ToBoss: 80, Deeds: [{ Id: "horn", Hit: 30 }] }, "Wanda");
        }),
    ];

    static string Text(ShowState s) => s.Fight is { } f ? RoadTests.Whole(f) : s.Run is { } run ? $"{run.Seed} {run.Life}" : s.Sealed is { } g ? SealedTests.Describe(g)
        : Parity.Describe(s.Game!, s.Show.Boss is { } b ? new Battle(Bosses.ById(b), s.Game!.Players, s.Game.History) : null);
    public static bool Check(IEnumerable<string> lines) {
        var wrong = new List<string>();
        int shows = 0, beats = 0;
        foreach (var line in lines) {
            var w = line.Split(' ');
            var now = ShowState.Begin(Showcases.ById(w[1]));
            for (int i = 2; i < w.Length; i++, beats++) {
                now = now.Next();
                if (Parity.Hash(Text(now)) == w[i]) continue;
                wrong.Add($"the example {w[1]}, beat {i - 1}: another table\n  {Text(now)}");
                break;
            }
            if (now.At != now.Show.Beats.Length && wrong.Count == 0) wrong.Add($"the example {w[1]} has {now.Show.Beats.Length} beats, not {now.At}");
            shows++;
        }
        foreach (var x in wrong.Take(8)) Console.WriteLine(x);
        bool ok = wrong.Count == 0 && shows == Showcases.All.Count;
        Console.WriteLine($"{(ok ? "ok   " : "WRONG")} {shows} examples of the web version, {beats} beats: {(ok ? "the same everywhere" : $"{wrong.Count} differences")}");
        return ok;
    }
}
