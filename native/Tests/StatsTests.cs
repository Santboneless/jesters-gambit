// Your own statistics: the same numbers as the web version had after every look at a game and for every damaged text
// (tools/stats.mjs), and what a recording can't show.
using System.Text.Json;
using JestersGambit.Engine;

namespace JestersGambit.Tests;

static class StatsTests {
    static void That(bool ok, string what) { if (!ok) throw new InvalidOperationException(what); }
    static RoundResult Round(int n, int bid, int won, int total) => new() { Round = n, Dealer = 0, Bids = [bid], Won = [won], Delta = [Rules.Score(bid, won)], Totals = [total] };
    static readonly RoundResult[] two = [Round(1, 0, 0, 20), Round(2, 1, 1, 50)];
    static PlayedGame Game(string id = "g", bool? won = null) => new(id, Opponents.Bots, 0, Battle.You, 0, two, won);

    public static readonly (string Name, Action Run)[] All = [
        ("statistics: what another version has added stays where it was", () => {
            const string old = """{"bots":{"games":1,"wins":1,"bids":[[1,2]],"bestRound":5,"bestGame":7,"fun":[1,{"a":1e2}]},"people":{},"row":1,"dragons":{"games":3},"counted":[{"id":"x:you","rounds":2,"over":false,"tag":"é<"}],"version":2}""";
            var s = Stats.Read(old).Count(Game()).Count(Game("x", true));
            That(s.Text(old) == """{"bots":{"games":2,"wins":2,"bids":[[2,3],[1,1]],"bestRound":30,"bestGame":50,"fun":[1,{"a":1e2}]},"people":{"games":0,"wins":0,"bids":[],"bestRound":null,"bestGame":null},"bosses":{"games":0,"wins":0,"bids":[],"bestRound":null,"bestGame":null},"row":3,"longestRow":3,"counted":[{"id":"g:you","rounds":2,"over":false},{"id":"x:you","rounds":2,"over":true,"tag":"é<"}],"dragons":{"games":3},"version":2}""", s.Text(old));
            That(Stats.Read(s.Text(old)).Text(s.Text(old)) == s.Text(old), "written once more it is another one");
        }),
        ("statistics: no text makes them fail", () => {
            // Half letters, very deep lists, names in other clothes: the web version reads some of these; here it is enough to go on.
            foreach (var bad in (string[])["{\"counted\":[{\"id\":\"\\ud800\"},{\"id\":\"a\"}],\"\\ud800\":1,\"row\":2}", "{\"bots\":{\"\\udc00\":\"\\ud800\"},\"x\":\"\\ud800\"}", "\ud800", "{\"row\":\"\ud800\"}", new string('[', 5000), "{\"a\":" + new string('[', 60) + new string(']', 60) + "}", "\0", "{\"bots\":" + new string('9', 5000) + "}"])
                That(Stats.Read(Stats.Read(bad).Count(Game(won: true)).Text(bad))[Opponents.Bots].Games == 1, bad[..Math.Min(40, bad.Length)]);
            That(Stats.Read("{\"counted\":[{\"id\":\"\\ud800\"},{\"id\":\"a\"}],\"row\":2}") is { Row: 2, Counted: [{ Id: "a" }] }, "the rest is kept");
        }),
        ("statistics: a player who isn't at the table has none", () => {
            var s = new Stats();
            That(ReferenceEquals(s.Count(Game() with { Seat = -1 }), s) && ReferenceEquals(s.Count(Game() with { Seat = 1 }), s), "counted");
        }),
    ];

    static string Text(Tally t) => $"{{\"games\":{t.Games},\"wins\":{t.Wins},\"bids\":[{string.Join(",", t.Bids.Select(b => $"[{b.Hits},{b.Made}]"))}],\"bestRound\":{t.BestRound?.ToString() ?? "null"},\"bestGame\":{t.BestGame?.ToString() ?? "null"}}}";

    /// <summary>Counts all of it again; how many times it was compared, and what went wrong.</summary>
    public static (int Compared, List<string> Wrong) Check(IEnumerable<string> lines) {
        var wrong = new List<string>();
        var games = new List<(string[] Ids, Mods Mods, RoundResult[] Rounds)>();
        var stats = new Stats();
        int compared = 0, line = 0;
        foreach (var text in lines) {
            line++;
            using var doc = JsonDocument.Parse(text);
            var e = doc.RootElement;
            static int[] Ints(JsonElement l) => [.. l.EnumerateArray().Select(x => x.GetInt32())];
            if (e.TryGetProperty("game", out var ids)) {
                games.Add(([.. ids.EnumerateArray().Select(x => x.GetString()!)], e.GetProperty("teams").GetBoolean() ? Mods.Teams : 0, [.. e.GetProperty("rounds").EnumerateArray().Select(r => new RoundResult {
                    Round = r[0].GetInt32(), Dealer = 0, Bids = Ints(r[1]), Won = Ints(r[2]), Delta = Ints(r[3]), Totals = Ints(r[4]), Chaos = r[5].GetInt32() == 1 ? [] : null,
                })]));
                continue;
            }
            bool same = true;
            if (e.TryGetProperty("read", out var saved)) stats = Stats.Read(saved.GetString());
            else if (e.TryGetProperty("zero", out _)) stats = stats.FromZero();
            else {
                var g = games[e.GetProperty("look").GetInt32()];
                int seat = e.GetProperty("seat").GetInt32();
                var next = stats.Count(new(e.GetProperty("id").GetString()!, (Opponents)e.GetProperty("against").GetInt32(), seat, g.Ids[seat], g.Mods, g.Rounds[..e.GetProperty("rounds").GetInt32()],
                    e.GetProperty("won") is { ValueKind: not JsonValueKind.Null } w ? w.GetBoolean() : null, e.TryGetProperty("bot", out var b) ? Ints(b) : null));
                same = ReferenceEquals(next, stats) == e.GetProperty("same").GetBoolean();
                stats = next;
            }
            compared++;
            var (mine, theirs) = (stats.Text(), e.GetProperty("is").GetString()!);
            if (mine != theirs || Text(stats.All) != e.GetProperty("all").GetString() || !same || Stats.Read(mine).Text(mine) != mine) wrong.Add($"line {line}: {text[..Math.Min(text.Length, 200)]}\n  here   {mine}\n  there  {theirs}");
        }
        return (compared, wrong);
    }
}
