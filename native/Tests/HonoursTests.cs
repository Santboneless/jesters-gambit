// The achievements, the days in a row, the shared text and the trick that decided a game, as the web version found them
// (tools/honours.mjs): games played again and looked at after every move, on top of the same older saves; and damaged saves.
using System.Diagnostics;
using System.Text.Json;
using JestersGambit.Engine;

namespace JestersGambit.Tests;

static class HonoursTests {
    static void That(bool ok, string what) { if (!ok) throw new InvalidOperationException(what); }
    static int[]? Ints(JsonElement e) => e.ValueKind == JsonValueKind.Array ? [.. e.EnumerateArray().Select(x => x.GetInt32())] : null;
    static string[] Words(JsonElement e) => [.. e.EnumerateArray().Select(x => x.GetString()!)];

    static readonly Past nobody = new(new Stats(), new Dictionary<string, IReadOnlyDictionary<Difficulty, int>>(), new(0, 0), []);
    public static readonly (string Name, Action Run)[] All = [
        ("achievements: their list, and what they earn", () => {
            That(Achieved.All.Length >= 55 && Achieved.All.Select(a => a.Id).Distinct().Count() == Achieved.All.Length, $"{Achieved.All.Length} of them");
            // Where they can be had (D-208): the places have names, an egg is in none of them, and what is said has nothing of it.
            foreach (var a in Achieved.All) {
                That(a.Where.All(Achieved.Places.ContainsKey) && a.Where.Length > 0 == (a.Group != "eggs"), $"where is {a.Id}?");
                That(!a.How.Contains("Sealed Fate") && !a.How.Contains("alone"), a.How);
            }
            foreach (var c in Achieved.Covers) That(c.Achievement is { } a ? Achieved.All.Any(x => x.Id == a) : Bosses.All.Any(b => b.Id == c.Boss), c.Id);
            That(Achieved.CoversFor(["win"], ["dragon"]).Select(c => c.Id).SequenceEqual(["crown", "scales"]), "the crown and the dragon's back");
            That(Achieved.CoversFor(["daily", "week", "friends"], []).Select(c => c.Id).SequenceEqual(["days", "night"]), "what the old ones had opened stays open (D-199)");
        }),
        ("achievements: no text makes them fail", () => {
            foreach (var bad in (string[])["{\"have\":{\"\\ud800\":\"a\",\"win\":\"\\ud800\",\"start\":\"b\"},\"modes\":[\"\\ud800\",\"wild\"]}", "\ud800", new string('[', 5000), "{\"have\":{\"a\":" + new string('[', 60) + new string(']', 60) + "}}", "\0", "{\"have\":" + new string('9', 5000) + "}"]) {
                var a = Achieved.Read(bad);
                That(Achieved.Read(a.Text()).Text() == a.Text() && a.CatchUp(nobody).Text() == a.Text(), bad[..Math.Min(40, bad.Length)]);
            }
            That(Achieved.Read("{\"have\":{\"\\ud800\":\"a\",\"start\":\"b\"},\"modes\":[\"\\ud800\",\"wild\"]}").Text() == "{\"have\":{\"start\":\"b\"},\"modes\":[\"wild\"],\"found\":[]}", "the rest is kept");
            foreach (var bad in (string[])["{\"\\ud800\":2,\"2026-12-24\":2}", "\ud800", new string('{', 5000)]) That(PlayedDays.Read(bad).Text() is "{}" or "{\"2026-12-24\":2}", bad[..Math.Min(40, bad.Length)]);
        }),
    ];

    static Past PastOf(JsonElement e) => new(Stats.Read(e.GetProperty("stats").GetString()),
        e.GetProperty("story").EnumerateObject().ToDictionary(b => b.Name, b => (IReadOnlyDictionary<Difficulty, int>)b.Value.GetProperty("stars").EnumerateObject().ToDictionary(s => Enum.Parse<Difficulty>(s.Name, true), s => s.Value.GetInt32())),
        StreakOf(e.GetProperty("streak")), [.. e.GetProperty("days").EnumerateArray().Select(d => new DailyResult(0, d.GetProperty("hits").GetInt32(), d.GetProperty("rounds").GetInt32()))],
        e.GetProperty("run").GetInt32(), [.. Words(e.GetProperty("walked")).Select(w => Enum.Parse<RoadLevel>(w, true))]) {
            Losses = e.GetProperty("story").EnumerateObject().ToDictionary(b => b.Name, b => b.Value.GetProperty("losses").GetInt32()),
            Best = e.GetProperty("best").EnumerateObject().ToDictionary(b => Enum.Parse<RoadLevel>(b.Name, true), b => (b.Value.GetProperty("bosses").GetInt32(), b.Value.GetProperty("points").GetInt64())),
        };
    static Streak StreakOf(JsonElement e) => new(e.GetProperty("now").GetInt32(), e.GetProperty("best").GetInt32());
    static string Everything(Achieved a, Past past) => $"{a.Text()}|{string.Join(';', Achieved.All.Select(x => a.WayTo(x.Id, past) is { } w ? $"{w.Done}/{w.Of}{string.Join(',', w.Left ?? [])}" : ""))}";

    public static bool Check(IEnumerable<string> lines) {
        var clock = Stopwatch.StartNew();
        var wrong = new List<string>();
        int games = 0, looks = 0, others = 0;
        Parallel.ForEach(lines, line => {
            void Bad(string what) { lock (wrong) wrong.Add($"{line[2..Math.Min(line.Length, 120)]}: {what}"); }
            try {
                using var doc = JsonDocument.Parse(line.AsMemory(2));
                var e = doc.RootElement;
                string Str(string name) => e.GetProperty(name).GetString()!;
                switch (Str("k")) {
                    case "game": Play(e, Bad, ref looks); Interlocked.Increment(ref games); return;
                    case "sealed": {
                        var (a, past) = (Achieved.Read(Str("have")), PastOf(e.GetProperty("past")));
                        foreach (var look in e.GetProperty("looks").EnumerateArray()) {
                            a = a.Witness(new SealedSeen($"s{e.GetProperty("g").GetInt32()}", "p0", (Opponents)e.GetProperty("against").GetInt32(), look.GetProperty("ended").GetBoolean(), look.GetProperty("winner").GetBoolean(),
                                [.. look.GetProperty("rounds").EnumerateArray().Select(r => (r[0].GetInt32(), r[1].GetInt32() == 1, r[2].GetInt32(), r[3].GetInt32()))], Ints(e.GetProperty("botRounds"))), past);
                            if (Parity.Hash(Everything(a, past)) != look.GetProperty("is").GetString()) { Bad($"after {look.GetProperty("rounds").GetArrayLength()} rounds of Sealed Fate: {Everything(a, past)}"); break; }
                        }
                        break;
                    }
                    case "text": {
                        var a = Achieved.Read(e.GetProperty("raw").GetString());
                        var past = PastOf(e.GetProperty("past"));
                        var next = a.CatchUp(past);
                        var text = $"{a.Text()}|{Everything(next, past)}|{string.Join(',', next.Ids(""))}|{string.Join(',', a.Ids())}";
                        if (Parity.Hash(text) != Str("is")) Bad($"read another way: {text}");
                        if (Achieved.Read(a.Text()).Text() != a.Text()) Bad("not the same after it was written and read again");
                        break;
                    }
                    case "covers": if (string.Join(',', Achieved.CoversFor(Words(e.GetProperty("have")), Words(e.GetProperty("bosses"))).Select(c => c.Id)) is var c && c != Str("is")) Bad($"earns {c}"); break;
                    case "streak": {
                        var played = PlayedDays.Read(e.GetProperty("raw").GetString()).With(Daily.ReadDays(Str("days")));
                        var s = played.On(Str("on"));
                        if ($"{played.Text()}|{s.Now}|{s.Best}|{s.Text}" is var text && text != Str("is")) Bad(text);
                        break;
                    }
                    case "share": {
                        var (date, streak) = (Str("date"), Str("streak"));
                        var g = Daily.Resume(date, "Ana", Daily.ReadDays(Str("days"))[date]).Game;
                        var r = Daily.ResultOf(g);
                        string[] made = [Shared.Text(date, r, g, streak), Shared.Text(date, r, null, streak), Shared.Text(date, r with { Points = r.Points + 1 }, g), Shared.Text(date, r, g, streak, "week of 7 Dec\nOdd rules")];
                        if (!made.SequenceEqual(Words(e.GetProperty("is")))) Bad(string.Join("\n--\n", made));
                        break;
                    }
                    case var other: Bad($"unknown: {other}"); break;
                }
                Interlocked.Increment(ref others);
            } catch (Exception x) { Bad(x.ToString()); }
        });
        foreach (var x in wrong.Take(8)) Console.WriteLine(x);
        Console.WriteLine($"{(wrong.Count == 0 && games > 0 && others > 0 ? "ok   " : "WRONG")} achievements: {games} games looked at {looks} times, and {others} saves, streaks and texts: {(wrong.Count == 0 ? "the same everywhere" : $"{wrong.Count} differences")} ({clock.Elapsed.TotalSeconds:0.0} s)");
        return wrong.Count == 0 && games > 0 && others > 0;
    }

    static void Play(JsonElement e, Action<string> bad, ref int looks) {
        int Int(string name) => e.GetProperty(name).GetInt32();
        uint seed = e.GetProperty("seed").GetUInt32();
        int me = Int("you");
        Boss? boss = e.TryGetProperty("boss", out var b) ? Bosses.ById(b.GetString()!).At((Difficulty)Int("level")) : null;
        var g = boss is not null ? Battle.Start(boss, "Ana", seed, Int("dealer"))
            : Game.Start(Enumerable.Range(0, Int("n")).Select(i => new Player($"p{i}", $"P{i}")), new Setup { Players = Int("n"), Mods = (Mods)Int("bits"), Hands = Ints(e.GetProperty("hands")), FirstDealer = Int("dealer"), CardsPerColour = e.GetProperty("cards") is { ValueKind: JsonValueKind.Number } c ? c.GetInt32() : null }.Build(), seed);
        var against = (Opponents)Int("against");
        var bots = Ints(e.GetProperty("bots"))?.Select(l => (Level)l).ToArray();
        var botRounds = Ints(e.GetProperty("botRounds"));
        int? run = e.GetProperty("run") is { ValueKind: JsonValueKind.Number } r ? r.GetInt32() : null;
        var (past, a, id, memory) = (PastOf(e.GetProperty("past")), Achieved.Read(e.GetProperty("have").GetString()), $"g{Int("g")}", new Memory());
        var w = e.GetProperty("steps").GetString()!.Split(' ');
        bool drawn = false;
        for (int step = 0, at = 0; ; step++) {
            var battle = boss is null ? null : new Battle(boss, g.Players, g.History, drawn ? g.Duel?.Winner : null);
            bool over = battle is null ? g.Phase == Phase.GameOver : battle.Won is not null;
            var v = new View(g, me);
            int? stars = battle is not null && over ? battle.Stars : null;
            var seen = new TableSeen(id, against, v) {
                Bots = bots, BotRounds = botRounds,
                Battle = battle is null ? null : new(boss!.Id, (Difficulty)Int("level"), stars, run is { } beaten ? new(beaten + (stars > 0 ? 1 : 0), battle.YourLife) : null, battle),
            };
            a = a.Witness(seen, past);
            if (!ReferenceEquals(a.Witness(seen, past), a)) { bad($"step {step}: looking twice adds something"); return; }
            Interlocked.Increment(ref looks);
            if (Parity.Hash(Everything(a, past)) != w[at]) { bad($"step {step}: other achievements\n  {Everything(a, past)}"); return; }
            bool? won = !over ? null : battle is not null ? battle.Won : v.TeamOf(me) is { } team ? v.WinningTeam == team : v.Winner == me;
            past = past with { Stats = past.Stats.Count(new(id, against, me, g.Players[me].Id, g.Config.Mods, g.History, won, botRounds)) };
            if (Int("g") % 9 != 8 || step % 7 != 0) memory.Look(v);
            if (++at == w.Length) break;
            var code = w[at++];
            g = code == "d" ? Battle.Toss(g) : code == "n" ? boss is null ? g.Apply(-1, new Move.Next()) : Battle.Next(boss, g) : g.Apply(g.Turn!.Value, Parity.Decode(code));
            drawn |= code == "d";
        }
        var p = boss is null ? memory.Point(new View(g, me)) : null;
        var point = p is null ? null : $"{p.Round},{p.Trick},{p.Bidder},{(p.Saves ? 1 : 0)},{p.By},{p.Card},{p.Instead}";
        if (point != e.GetProperty("point").GetString()) bad($"another trick decided it: {point ?? "none"} instead of {e.GetProperty("point").GetString() ?? "none"}");
    }
}
