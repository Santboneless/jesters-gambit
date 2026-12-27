// The weekly challenge (D-137): weeks recorded in the browser version (tools/weekly.mjs), played again move by move, and what
// the recording can't show.
using System.Diagnostics;
using System.Text;
using JestersGambit.Engine;

namespace JestersGambit.Tests;

static class WeeklyTests {
    const string Monday = "2026-12-21";
    static void That(bool ok, string what) { if (!ok) throw new InvalidOperationException(what); }
    static string Kept(Daily d, SortedDictionary<string, SavedDay>? weeks = null) { weeks ??= new(StringComparer.Ordinal); d.Keep(weeks); return Daily.WriteDays(weeks); }
    static string Text(Daily d) => $"{Parity.Describe(d.Game, null)}|{Kept(d)}";
    static string Moves(Daily d) => $"[{string.Join(",", d.Moves.Select(m => m.Card is { } c ? $"\"{c}\"" : $"{m.Number}"))}]";
    /// <summary>A bot in your seat.</summary>
    static Daily Step(Daily d) {
        if (d.Next() is { } next) return next;
        int you = Array.FindIndex(d.Game.Players, p => p.Id == Battle.You);
        return d.Mine(Bot.Choose(new View(d.Game, you), Level.Medium, new Rng((uint)d.Steps).Next)!);
    }
    static Daily Until(Daily d, Func<Daily, bool> stop) { for (int i = 0; !stop(d); i++) { That(i < 1000, "the game does not end"); d = Step(d); } return d; }
    static IEnumerable<string> From(string monday, int n) => Enumerable.Range(0, n).Select(i => Daily.DaysBefore(monday, -7 * i));

    // ---- the recording --------------------------------------------------------------------------------
    /// <summary>Plays every recorded week. The bots' moves are not in the recording: C# has to find them itself.</summary>
    public static bool Check(IEnumerable<string> lines) {
        var clock = Stopwatch.StartNew();
        var wrong = new List<string>();
        int weeks = 0, moves = 0, resumed = 0, saved = 0;
        void Wrong(string what) { lock (wrong) wrong.Add(what); }
        Parallel.ForEach(lines.Select((l, i) => (l, i)), x => {
            var w = x.l.Split(' ');
            var week = w[1];
            if (w[0] == "WS") {
                Interlocked.Increment(ref saved);
                var raw = Encoding.UTF8.GetString(Convert.FromBase64String(w[2]));
                var (all, later) = (Daily.ReadDays(raw), Daily.DaysBefore(week, -9));
                if (Parity.Hash($"{Daily.WriteDays(all)}|{Weekly.WeekToPlay(all, later)}|{Weekly.WeekToPlay(all, week)}|{Weekly.MondayOf(later)}") != w[3]) Wrong($"{week}, saved as {raw}\n  is read as {Daily.WriteDays(all)}");
                var on = Weekly.Resume(week, "Ana", all.GetValueOrDefault(week));
                var line = Weekly.Share(week, all.GetValueOrDefault(week)?.Result ?? new(1, 0, 5), on.Game);
                if (Parity.Hash($"{Parity.Describe(on.Game, null)}|{Moves(on)}|{on.Steps}|{Kept(on, all)}") != w[4]) Wrong($"{week}, saved as {raw}\n  goes on differently: {Moves(on)}, {on.Steps} steps");
                if (Parity.Hash(line) != w[5]) Wrong($"{week}: another text to copy\n{line}");
                return;
            }
            var (d, mix) = (Weekly.New(week, "Ana"), Weekly.MixOf(week));
            if ($"{d.Game.Seed}" != w[2] || Parity.Hash(string.Join(",", d.Game.Players.Select(p => $"{p.Id}={p.Name}"))) != w[3]) { Wrong($"{week}: another deal or other players"); return; }
            var about = string.Join("|", [mix.Name, string.Join(",", Weekly.HandsOf(week)), Weekly.CardsText(week), Weekly.Label(week), .. mix.Extra.SelectMany(e => (string[])[e.Title, .. e.Points])]);
            if (Parity.Hash(about) != w[4]) { Wrong($"{week}: other rules or words\n  {about}"); return; }
            for (int at = 5, step = 0; ; step++) {
                var text = Text(d);
                if (Parity.Hash(text) != w[at++]) { Wrong($"{week}, {mix.Name}, step {step}: another table\n  {text}"); return; }
                // Closed and opened again, here: now and then, and whenever something other than a card or a bid is to be done.
                if (step % 41 == x.i % 41 || d.Game.Phase is Phase.Duel or Phase.GameOver || d.Game.Phase == Phase.AdjustBids && step % 5 == 0) {
                    Interlocked.Increment(ref resumed);
                    if (Text(Weekly.Resume(week, "Ana", Daily.ReadDays(Kept(d))[week])) != text) Wrong($"{week}, step {step}: another game after it was closed");
                }
                if (d.Game.Phase == Phase.GameOver) {
                    if (Weekly.Share(week, Daily.ResultOf(d.Game), d.Game) is var line && Parity.Hash(line) != w[at]) Wrong($"{week}: another text to copy\n{line}");
                    break;
                }
                var code = w[at++];
                var next = d.Next();
                if ((next is null) == (code == "-")) { Wrong($"{week}, step {step}: somebody else's turn"); return; }
                d = next ?? d.Mine(Parity.Decode(code));
                Interlocked.Increment(ref moves);
            }
            Interlocked.Increment(ref weeks);
        });
        foreach (var one in wrong.Take(12)) Console.WriteLine(one);
        bool ok = wrong.Count == 0 && weeks > 0 && saved > 0;
        Console.WriteLine($"{(ok ? "ok   " : "WRONG")} {weeks} weekly challenges of the web version, {moves} moves, closed and gone on {resumed} times, {saved} pieces of saved data: {(ok ? "the same everywhere" : $"{wrong.Count} differences")} ({clock.Elapsed.TotalSeconds:0.0} s)");
        return ok;
    }

    // ---- the rest -------------------------------------------------------------------------------------
    static SortedDictionary<string, SavedDay> Weeks(params (string, SavedDay)[] all) { var d = new SortedDictionary<string, SavedDay>(StringComparer.Ordinal); foreach (var (week, x) in all) d[week] = x; return d; }

    public static readonly (string Name, Action Run)[] All = [
        ("weekly challenge: the same weeks as in the browser version (D-137)", () => {
            // The numbers of apps/web/test/weekly.test.ts, so that this fails without a recording as well.
            var g = Weekly.New(Monday, "Ana").Game;
            That(Weekly.MixOf(Monday).Name == "big deck" && g.Config.Hands!.SequenceEqual([3, 5, 6, 4, 7]) && g.Seed == 3262036932 && g.Config.Deck.Size == 88, $"{Weekly.MixOf(Monday).Name}, seed {g.Seed}, rounds of {string.Join(", ", g.Config.Hands ?? [])}");
            That(g.Players.Select(p => p.Name).SequenceEqual(["Ana", "Grik the Goblin", "Troll Tor", "Crusader Cole"]), "who sits there");
            That(From("2027-01-04", 4).Select(w => Weekly.MixOf(w).Name).SequenceEqual(["six colours and side bets", "bids can't add up", "side bets and absolute chaos", "half-blind bidding, small deck"]), "the first weeks of 2027");
            That(Weekly.CardsText(Monday) == "3, 5, 6, 4 and 7 cards" && Weekly.HandsOf("1969-12-22").Length == 5, "the words, or a clock that is wrong by a lot");
        }),
        ("weekly challenge: from Monday to Sunday, also over the end of a year", () => {
            for (int i = 0; i < 7; i++) That(Weekly.MondayOf(Daily.DaysBefore(Monday, -i)) == Monday, "the same week");
            That(Weekly.MondayOf("2026-12-20") == "2026-12-14" && Weekly.MondayOf("2027-01-03") == "2026-12-28" && Weekly.MondayOf("2028-03-01") == "2028-02-28" && Weekly.MondayOf("1969-12-28") == "1969-12-22", "the Monday");
            That(Weekly.Label("2026-12-28") == "28 Dec to 3 Jan" && Weekly.Label(Monday) == "21 to 27 Dec", "how a week is called");
        }),
        ("weekly challenge: last week's game is finished first, and dropped a week later", () => {
            SavedDay begun = new([new(0)], 9), done = begun with { Result = new(0, 0, 5) };
            That(Weekly.WeekToPlay(Weeks(), "2026-12-30") == "2026-12-28" && Weekly.WeekToPlay(Weeks((Monday, begun)), "2027-01-03") == Monday && Weekly.WeekToPlay(Weeks((Monday, begun)), "2027-01-04") == "2027-01-04", "begun");
            That(Weekly.WeekToPlay(Weeks((Monday, done)), "2026-12-28") == "2026-12-28" && Weekly.WeekToPlay(Weeks((Monday, new([], 2))), "2026-12-28") == "2026-12-28", "finished, or only looked at");
        }),
        ("weekly challenge: every kind of week can be played to its end, and the text says how it went", () => {
            foreach (var week in From(Monday, Weekly.Mixes.Length)) {
                var end = Until(Weekly.New(week, "Ana"), d => d.Game.Phase == Phase.GameOver);
                var r = Daily.ResultOf(end.Game);
                var text = Weekly.Share(week, r, end.Game).Split('\n');
                That(end.Game.History.Select(h => h.Won.Sum()).SequenceEqual(Weekly.HandsOf(week)), "the rounds");
                That(text.Length == 4 && text[0] == $"Jester's Gambit, {Weekly.Label(week)}" && text[1] == Weekly.MixOf(week).Title && text[2].EndsWith(" of 4") && text[3].Count(c => c == '\u2705') == r.Hits && text[3].EndsWith($" {r.Hits} of 5 bids"), string.Join(" / ", text));
                That(Weekly.Share(week, r with { Points = r.Points + 1 }, end.Game).Split('\n')[3] == $"{r.Hits} of 5 bids", "another game than the one that counted");
            }
        }),
    ];
}
