// How far the story is, the help for those who are stuck and the tale, as the web version found them (tools/way.mjs): older and
// damaged saves, and battles on top of them. After every step it is written down and read again.
using System.Text.Json;
using JestersGambit.Engine;

namespace JestersGambit.Tests;

static class JourneyTests {
    static void That(bool ok, string what) { if (!ok) throw new InvalidOperationException(what); }
    static readonly Difficulty[] levels = Enum.GetValues<Difficulty>();
    static string Id(Difficulty d) => d.ToString().ToLowerInvariant();

    public static readonly (string Name, Action Run)[] All = [
        ("the way of the story: what was open in an old save stays open", () => {
            var way = Journey.Read("{\"goblin\":{\"stars\":2,\"losses\":1},\"witch\":{\"stars\":0,\"losses\":3}}");
            for (int i = 0; i < 2; i++, way = way.Fight("witch", Difficulty.Medium, 0)) That(Bosses.All.Count(way.Open) == 9, $"{Bosses.All.Count(way.Open)} are open");
        }),
        ("the way of the story: what a newer version writes stays", () => {
            var text = Journey.Read("{\"goblin\":{\"stars\":{\"easy\":2,\"nightmare\":3},\"losses\":1,\"row\":1,\"tried\":[\"nightmare\"],\"mood\":\"sulking\"},\"vampire\":{\"losses\":4}}").Fight("goblin", Difficulty.Medium, 0).PassBy("goblin").Text();
            That(text == "{\"goblin\":{\"stars\":{\"easy\":2,\"medium\":0,\"hard\":0,\"challenge\":0,\"nightmare\":3},\"losses\":2,\"row\":2,\"tried\":[\"easy\",\"medium\",\"nightmare\"],\"passed\":true,\"mood\":\"sulking\"},\"vampire\":{\"losses\":4}}", text);
            var tale = Telling.Read("{\"told\":[\"begin\",\"moon\"],\"due\":[],\"voice\":\"deep\"}").Tell("goblin").Text();
            That(tale == "{\"told\":[\"begin\",\"moon\",\"goblin\"],\"due\":[],\"voice\":\"deep\"}", tale);
        }),
        ("the tale: every boss has its place and its words in both themes", () => {
            foreach (var look in (string[])["medieval", "clockwork"]) {
                var tale = Tale.In(look);
                That(tale.Stops.Keys.SequenceEqual(Bosses.All.Select(b => b.Id)) && tale.Begin.Length > 1 && tale.End.Length > 1, look);
            }
            That(Tale.In("clockwork").Stops["golem"].Place != Tale.In("medieval").Stops["golem"].Place, "two tales");
        }),
    ];

    static string Seen(Journey way, Telling telling) {
        var tale = Tale.In("medieval");
        string Name(Boss? b) => b?.Id ?? "-";
        var pages = telling.Now is { } now ? tale.Pages(now) : [];
        return string.Join('|',
            string.Join(',', Bosses.All.Select(b => way.Of[b.Id] is var r ? $"{(way.Open(b) ? 'o' : '.')}{(way.Passed(b) ? 'p' : '.')}{string.Concat(levels.Select(d => r.Stars.GetValueOrDefault(d)))} {r.Losses} {r.Row} {string.Join('+', r.Tried.Select(Id))}" : "")),
            way.Listed.Count, Name(way.Next()), string.Join(',', Bosses.All.Select(b => Name(way.Next(b.Id)))),
            string.Join(',', Bosses.All.Select(b => string.Join('/', levels.Select(d => way.HelpFor(b.Id, d) switch { Help.Easier e => Id(e.At), Help.On on => on.Next.Id, _ => "-" })))),
            telling.Now ?? "-", string.Join(',', pages.Select(p => p.Title + p.Text)), string.Join(',', tale.SoFar(way, telling).Select(p => p.Title + string.Join(',', p.Texts))));
    }

    public static bool Check(IEnumerable<string> lines) {
        var wrong = new List<string>();
        int saves = 0, looks = 0;
        foreach (var line in lines) {
            using var doc = JsonDocument.Parse(line.AsMemory(2));
            var e = doc.RootElement;
            var (way, telling) = (Journey.Read(e.GetProperty("raw").GetString()), Telling.Read(e.GetProperty("tale").GetString()));
            string[] steps = [.. e.GetProperty("steps").EnumerateArray().Select(x => x.GetString()!)], hashes = [.. e.GetProperty("looks").EnumerateArray().Select(x => x.GetString()!)];
            saves++;
            for (int i = 0; ; i++) {
                looks++;
                if (Parity.Hash(Seen(way, telling)) != hashes[i]) {
                    wrong.Add($"{line[..Math.Min(line.Length, 300)]} after {i} steps ({(i > 0 ? steps[i - 1] : "")}): {Seen(way, telling)[..700]}");
                    break;
                }
                if (i == steps.Length) break;
                var s = steps[i].Split(' ');
                if (s[0] == "by") way = way.PassBy(s[1]); else if (s[0] == "told") telling = telling.Tell(s[1]); else if (s[0] == "due") telling = telling.Wait(s[1]); else way = way.Fight(s[0], Enum.Parse<Difficulty>(s[1], true), int.Parse(s[2]));
                (way, telling) = (Journey.Read(way.Text()), Telling.Read(telling.Text()));
            }
        }
        foreach (var w in wrong.Take(5)) Console.WriteLine(w);
        bool ok = wrong.Count == 0 && saves > 0;
        Console.WriteLine($"{(ok ? "ok   " : "WRONG")} the way of the story in {saves} saves, {looks} looks at it: {(ok ? "the same everywhere" : $"{wrong.Count} differences")}");
        return ok;
    }
}
