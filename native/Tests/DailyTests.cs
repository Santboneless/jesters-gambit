// The daily deal (D-109): days recorded in the browser version (tools/daily.mjs), played again move by move, and what the
// recording can't show.
using System.Diagnostics;
using System.Text;
using JestersGambit.Engine;

namespace JestersGambit.Tests;

static class DailyTests {
    const string Eve = "2026-12-24";
    static void That(bool ok, string what) { if (!ok) throw new InvalidOperationException(what); }
    static string Kept(Daily d, SortedDictionary<string, SavedDay>? days = null) { days ??= new(StringComparer.Ordinal); d.Keep(days); return Daily.WriteDays(days); }
    static string Text(Daily d) => $"{Parity.Describe(d.Game, null)}|{Kept(d)}";
    static string Moves(Daily d) => $"[{string.Join(",", d.Moves.Select(m => m.Card is { } c ? $"\"{c}\"" : $"{m.Number}"))}]";
    /// <summary>The first card allowed, a fair share of the tricks, the lowest number left.</summary>
    static Daily Step(Daily d) {
        if (d.Next() is { } next) return next;
        var v = new View(d.Game, Array.FindIndex(d.Game.Players, p => p.Id == Battle.You));
        return d.Mine(v.Phase == Phase.Bidding ? new Move.Bid((int)Math.Floor(v.Round / 4.0 + .5)) : v.Phase == Phase.Duel ? new Move.Guess(Enumerable.Range(1, 20).First(n => !v.Duel!.Guesses.Contains(n))) : new Move.Play(v.Legal[0]));
    }
    static Daily Until(Daily d, Func<Daily, bool> stop) { for (int i = 0; !stop(d); i++) { That(i < 1000, "the game does not end"); d = Step(d); } return d; }

    // ---- the recording --------------------------------------------------------------------------------
    /// <summary>Plays every recorded day. The bots' moves are not in the recording: C# has to find them itself.</summary>
    public static bool Check(IEnumerable<string> lines) {
        var clock = Stopwatch.StartNew();
        var wrong = new List<string>();
        int days = 0, moves = 0, resumed = 0, saved = 0, duels = 0;
        void Wrong(string what) { lock (wrong) wrong.Add(what); }
        Parallel.ForEach(lines.Select((l, i) => (l, i)), x => {
            var w = x.l.Split(' ');
            if (w[0] == "S") {
                Interlocked.Increment(ref saved);
                var raw = Encoding.UTF8.GetString(Convert.FromBase64String(w[1]));
                var all = Daily.ReadDays(raw);
                if (w[2] != "-" && Parity.Hash($"{Daily.WriteDays(all)}|{Daily.DayToPlay(all, "2026-12-25")}|{Daily.DayToPlay(all, Eve)}") != w[2]) Wrong($"saved data read differently: {raw}\n  {Daily.WriteDays(all)}");
                var on = Daily.Resume(Eve, "Ana", all.GetValueOrDefault(Eve));
                var text = $"{Parity.Describe(on.Game, null)}|{Moves(on)}|{on.Steps}|{Kept(on, all)}";
                if (Parity.Hash(text) != w[3]) Wrong($"saved data leads to another game: {raw}\n  {text}");
                return;
            }
            var (date, d) = (w[1], Daily.New(w[1], "Ana"));
            if ($"{d.Game.Seed}" != w[2] || Parity.Hash(string.Join(",", d.Game.Players.Select(p => $"{p.Id}={p.Name}"))) != w[3]) { Wrong($"{date}: another deal or other players"); return; }
            for (int at = 4, step = 0; ; step++) {
                var text = Text(d);
                if (Parity.Hash(text) != w[at++]) { Wrong($"{date}, step {step}: another table\n  {text}"); return; }
                // Closed and opened again, here: on two days at every single step, on the others now and then.
                if (x.i % 30 == 0 || step % 41 == x.i % 41 || d.Game.Phase is Phase.Duel or Phase.GameOver) {
                    Interlocked.Increment(ref resumed);
                    var back = Daily.Resume(date, "Ana", Daily.ReadDays(Kept(d))[date]);
                    if (Text(back) != text) Wrong($"{date}, step {step}: another game after it was closed");
                }
                if (d.Game.Phase == Phase.GameOver) {
                    if (d.Game.Duel is not null) Interlocked.Increment(ref duels);
                    if (Parity.Hash(Daily.Line(date, Daily.ResultOf(d.Game))) != w[at]) Wrong($"{date}: another line to copy");
                    break;
                }
                var code = w[at++];
                var next = d.Next();
                if ((next is null) == (code == "-")) { Wrong($"{date}, step {step}: somebody else's turn"); return; }
                d = next ?? d.Mine(Parity.Decode(code));
                Interlocked.Increment(ref moves);
            }
            Interlocked.Increment(ref days);
        });
        foreach (var one in wrong.Take(12)) Console.WriteLine(one);
        bool ok = wrong.Count == 0 && days > 0 && duels > 0 && saved > 0;
        Console.WriteLine($"{(ok ? "ok   " : "WRONG")} {days} daily deals of the web version ({duels} with a dice duel), {moves} moves, closed and gone on {resumed} times, {saved} pieces of saved data: {(ok ? "the same everywhere" : $"{wrong.Count} differences")} ({clock.Elapsed.TotalSeconds:0.0} s)");
        return ok;
    }

    // ---- the rest -------------------------------------------------------------------------------------
    static SortedDictionary<string, SavedDay> Days(params (string, SavedDay)[] all) { var d = new SortedDictionary<string, SavedDay>(StringComparer.Ordinal); foreach (var (day, x) in all) d[day] = x; return d; }
    static readonly SavedDay started = new([new(0)], 9), done = new([new(0)], 9, new(0, 0, 9));

    public static readonly (string Name, Action Run)[] All = [
        ("daily deal: Christmas Eve is the one of the browser version (D-109)", () => {
            // The numbers of apps/web/test/daily.test.ts, so that this fails without a recording as well.
            var g = Daily.New(Eve, "Ana").Game;
            That(g.Seed == 1528654654 && g.Config.Rounds == 9 && g.Config.Mods == Mods.None, $"seed {g.Seed}, {g.Config.Rounds} rounds");
            That(g.Players.Select(p => p.Name).SequenceEqual(["Ana", "King Ralf", "Gnome Gus", "Nell the Necromancer"]) && g.Dealer == 2 && $"{g.Trump.Card}" == "C12" && $"{g.Hands[0][0]}" == "S3", "seats, dealer or cards");
        }),
        ("daily deal: a bot decides the same on any thread and however often it is asked", () => {
            var d = Until(Daily.New(Eve, "Ana"), x => x.Game.Round == 4 && x.Game.Phase == Phase.Playing && x.Game.Turn is { } t && x.Game.Players[t].Id != Battle.You && x.Game.LegalCards(t).Count > 1);
            var first = Daily.BotMove(Eve, d.Game);
            Parallel.For(0, 16, _ => That(Daily.BotMove(Eve, d.Game) == first, "another move"));
        }),
        ("daily deal: it counts once, and old days are forgotten at some point", () => {
            var end = Until(Daily.New(Eve, "Ana"), x => x.Game.Phase == Phase.GameOver);
            var days = Days((Eve, new([], 0, new(40, 2, 9))));
            end.Keep(days);
            That(days[Eve].Result == new DailyResult(40, 2, 9), "the first result stays");
            days = Days();
            for (int i = 0; i < 100; i++) (end with { Date = Daily.Day(new DateTime(2027, 1, 1).AddDays(i)) }).Keep(days);
            end.Keep(days);
            That(days.Count == 61 && days[Eve].Result == Daily.ResultOf(end.Game), $"{days.Count} days");
        }),
        ("daily deal: midnight, and the line to copy", () => {
            That(Daily.Day(new(2026, 12, 24, 23, 59, 59)) == Eve && Daily.Day(new(2027, 1, 1)) == "2027-01-01", "the date");
            That(Daily.DayToPlay(Days((Eve, started)), "2026-12-25") == Eve, "a game that was begun is finished first");
            That(Daily.DayToPlay(Days((Eve, done)), "2026-12-25") == "2026-12-25" && Daily.DayToPlay(Days((Eve, started)), "2026-12-26") == "2026-12-26", "finished, or older");
            That(Daily.DayToPlay(Days((Eve, new([], 2))), "2026-12-25") == "2026-12-25", "only looked at");
            That(Daily.DayToPlay(Days(("2026-12-31", started)), "2027-01-01") == "2026-12-31", "over the end of the year");
            That(Daily.DayToPlay(Days((Eve, done), ("2026-12-25", started)), Eve) == Eve, "a clock set back");
            That(Daily.Line(Eve, new(210, 7, 9)) == "Jester's Gambit, 24 Dec: 210 points, 7 of 9 bids", "the line");
            That(Daily.Line("2027-01-03", new(-1, 0, 9)) == "Jester's Gambit, 3 Jan: -1 point, 0 of 9 bids", "one point");
        }),
    ];
}
