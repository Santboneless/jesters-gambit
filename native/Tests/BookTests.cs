// The story book (D-205) and the new beginning of the story (D-206), as the web version has them (tools/book.mjs): the same places in
// every window, the same leaves in the air at the same moment, and the same left of an old save.
using System.Globalization;
using System.Text.Json;
using JestersGambit.Engine;

namespace JestersGambit.Tests;

static class BookTests {
    static void That(bool ok, string what) { if (!ok) throw new InvalidOperationException(what); }

    public static readonly (string Name, Action Run)[] All = [
        ("the book: nothing sticks out of the window, and its words have room", () => {
            foreach (var (w, h) in ((int, int)[])[(800, 500), (1366, 768), (1366, 625), (1920, 1080), (2560, 1440), (1024, 768), (844, 390), (667, 331)]) {
                var l = BookPlan.Layout(w, h);
                That(l.Cover.X >= 0 && l.Cover.Y >= 0 && l.Cover.R * l.Z <= w && l.Cover.B * l.Z <= h, $"{w} x {h}: {l}");
                That(l.Words.X > l.Right.X && l.Words.R < l.Right.R && l.Words.B < l.Right.B && l.Words.W * l.Z >= 240 && l.Words.H * l.Z >= 190, $"{w} x {h}: {l.Words}");
            }
        }),
        ("the tale: first the shelf, then the world and the letter, then only what has just happened, each once", () => {
            var tale = Tale.In("medieval");
            var now = Telling.Read(null);
            That(now.AtShelf, "the shelf");
            That(tale.ToTell(now).Select(p => (p.What, p.Place)).SequenceEqual([("world:medieval", "world0"), ("world:medieval", "world1"), .. tale.Begin.Select((_, i) => ("begin", $"begin{i}"))]), "the beginning");
            now = now.Tell("world:medieval");
            That(!now.AtShelf && tale.ToTell(now).Length == tale.Begin.Length && tale.WorldToTell(now).Length == 0 && Tale.In("clockwork").WorldToTell(now).Length == 2, "read as far as the letter");
            now = now.Tell("begin");
            That(tale.ToTell(now).Length == 0 && tale.Arrival("golem", now) is [{ Place: "golem" }] && tale.Arrival("golem", now.Tell("golem")).Length == 0, "you come to a place once");
            That(tale.ToTell(now.Wait("wizard")).Length == 1 + tale.End.Length && tale.ToTell(now.Wait("wizard")).All(p => p.What == "wizard"), "the end is one piece");
            That(tale.ToTell(now.Wait("by")) is [{ Id: "by" }] && tale.ToTell(now.Tell("by").Wait("by")).Length == 0, "the long way round is told once");
        }),
        ("the story begins anew: once, and what it had opened stays", () => {
            var save = new Dictionary<string, string?> { ["jg-bosses"] = "{\"witch\":{\"stars\":2}}", ["jg-road"] = "{}" };
            void Set(string k, string? v) { if (v is null) save.Remove(k); else save[k] = v; }
            Anew.Begin(k => save.GetValueOrDefault(k), Set);
            // An old window writes once more: that comes back into nothing.
            save["jg-bosses"] = "{\"goblin\":{\"stars\":2}}";
            Anew.Begin(k => save.GetValueOrDefault(k), Set);
            That(Anew.EverBeaten(k => save.GetValueOrDefault(k), Journey.Read(null)) is ["witch"] && save.ContainsKey("jg-road"), "the witch");
        }),
    ];

    static string Of(Cells c) => $"{c.X},{c.Y},{c.W},{c.H}";
    static double D(string s) => double.Parse(s, CultureInfo.InvariantCulture);
    static int Thousand(double v) => (int)Math.Floor(v * 1000 + .5);
    static string Mine(string line) {
        var q = line.Split(' ');
        switch (q[1]) {
            case "layout": { var l = BookPlan.Layout(int.Parse(q[2]), int.Parse(q[3])); return $"Q layout {q[2]} {q[3]} {l.Z} {(l.Tall ? 1 : 0)} {l.W} {l.H} {Of(l.Cover)} {Of(l.Left)} {Of(l.Right)} {Of(l.Pic)} {Of(l.Words)}"; }
            case "mote": { var m = BookPlan.Mote(q[2], int.Parse(q[3]), D(q[4])); return $"Q mote {q[2]} {q[3]} {q[4]} {m.X} {m.Y} {m.W} {m.H} {Thousand(m.A)} {m.C} {(m.Near ? 1 : 0)}"; }
            case "light": return $"Q light {q[2]} {q[3]} {Thousand(BookPlan.Glow(int.Parse(q[2]), D(q[3])))} {BookPlan.Breath(int.Parse(q[2]), D(q[3]))}";
            default: {
                using var doc = JsonDocument.Parse(line["Q anew ".Length..]);
                static Dictionary<string, string?> Map(JsonElement e) => e.EnumerateObject().ToDictionary(p => p.Name, p => p.Value.GetString());
                var save = Map(doc.RootElement.GetProperty("save"));
                string? Get(string k) => save.GetValueOrDefault(k);
                string Seen() => $"{(Anew.HadOld(Get) ? "true" : "false")} {string.Join(',', Anew.EverBeaten(Get, Journey.Read(Get(Anew.Story))))}";
                string before = Seen();
                Anew.Begin(Get, (k, v) => { if (v is null) save.Remove(k); else save[k] = v; });
                static string Without(string s) => s[..s.LastIndexOf(' ')]; // how many are there now: the browser's list has only those that were fought
                var left = Map(doc.RootElement.GetProperty("left"));
                bool same = before == Without(doc.RootElement.GetProperty("before").GetString()!) && Seen() == Without(doc.RootElement.GetProperty("after").GetString()!) && left.Count == save.Count && left.All(p => save.GetValueOrDefault(p.Key) == p.Value);
                return same ? line : $"{before} / {Seen()} / {string.Join(' ', save)}";
            }
        }
    }
    public static bool Check(IEnumerable<string> lines) {
        var wrong = new List<string>();
        int n = 0;
        foreach (var line in lines) { n++; if (Mine(line) is var mine && mine != line) wrong.Add($"{line}\n      {mine}"); }
        foreach (var w in wrong.Take(5)) Console.WriteLine(w);
        bool ok = wrong.Count == 0 && n > 0;
        Console.WriteLine($"{(ok ? "ok   " : "WRONG")} the story book and the new beginning, {n} looks at them: {(ok ? "the same everywhere" : $"{wrong.Count} differences")}");
        return ok;
    }
}
