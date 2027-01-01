// The tests, without a test framework:
//   dotnet run --project native/Tests                the rules and the lessons
//   dotnet run --project native/Tests -- games.txt   and every recorded game of the web version (tools/parity.mjs), with the daily deals
//   dotnet run --project native/Tests -- games.txt stats.txt views.txt   and how it counts your statistics (tools/stats.mjs), and what the server sends (tools/parity.mjs)
//   node native/tools/online.mjs                    online, at a real server on this computer
using System.Diagnostics;
using JestersGambit.Tests;

if (args is ["--online", var origin]) return await OnlineTests.Play(origin) ? 0 : 1;
if (args is ["--ranked", var there]) return await OnlineTests.PlayRanked(there) ? 0 : 1;
int failed = 0;
foreach (var (name, run) in RuleTests.All.Concat(LessonTests.All).Concat(DailyTests.All).Concat(WeeklyTests.All).Concat(StatsTests.All).Concat(HonoursTests.All).Concat(JourneyTests.All).Concat(BookTests.All).Concat(SealedTests.All).Concat(ShowcaseTests.All).Concat(OnlineTests.All).Concat(KeptTests.All)) {
    try { run(); Console.WriteLine($"ok    {name}"); } catch (Exception e) { failed++; Console.WriteLine($"WRONG {name}: {e.Message}"); }
}
if (args.Length > 0) {
    var clock = Stopwatch.StartNew();
    // L: the last lesson. D and S: the daily deals. R, O, K and P: the Road. W and WS: the weekly challenge. H: the achievements. T: the way of the story and its tale. Q: the story book. E: Sealed Fate. X: the examples. Y: blows in a fight. Everything else: games.
    var lines = File.ReadLines(args[0]).Where(l => l.Length > 0).ToLookup(l => l[0] is 'D' or 'S' ? 'D' : l[0] is 'L' or 'W' or 'E' or 'X' or 'Y' ? l[0] : l[..2] is "R " or "O " or "K " or "P " ? 'R' : l[..2] == "H " ? 'H' : l[..2] == "T " ? 'T' : l[..2] == "Q " ? 'Q' : ' ');
    var views = args.Length > 2 ? File.ReadLines(args[2]).Select(l => l.Split(' ', 3)).ToDictionary(l => (int.Parse(l[0]), int.Parse(l[1])), l => l[2]) : [];
    var (games, moves, wrong) = Parity.Check(lines[' '], views);
    foreach (var w in wrong.Take(12)) Console.WriteLine(w);
    if (wrong.Count > 0 || games == 0) failed++;
    var (words, other) = Parity.Advice(lines['L']);
    foreach (var w in other.Take(12)) Console.WriteLine(w);
    if (other.Count > 0 || words == 0) failed++;
    Console.WriteLine($"{(other.Count == 0 && words > 0 ? "ok   " : "WRONG")} the last lesson of the web version, played your own way: {words} words of the Jester, {(other.Count == 0 ? "the same everywhere" : $"{other.Count} differences")}");
    Console.WriteLine($"{(wrong.Count == 0 && games > 0 ? "ok   " : "WRONG")} {games} games of the web version, {moves} moves: {(wrong.Count == 0 ? "the same everywhere" : $"{wrong.Count} differences")} ({clock.Elapsed.TotalSeconds:0.0} s)");
    if (views.Count > 0) Console.WriteLine($"{(wrong.Count == 0 ? "ok   " : "WRONG")} {views.Count} messages of the server, each for one player: {(wrong.Count == 0 ? "the same table as in C#" : "see above")}");
    if (views.Count > 0) {
        clock.Restart();
        var (tried, refused, bad) = OnlineTests.Nonsense(views.Values);
        foreach (var w in bad.GroupBy(b => b[(b.IndexOf(',') + 2)..]).OrderByDescending(b => b.Count()).Take(20)) Console.WriteLine($"{w.Count()} times, for example {w.First()}");
        if (bad.Count > 0) failed++;
        Console.WriteLine($"{(bad.Count == 0 ? "ok   " : "WRONG")} {tried} messages with nonsense in them, {refused} refused: {(bad.Count == 0 ? "the table can show all the others" : $"{bad.Count} would end or hang the program")} ({clock.Elapsed.TotalSeconds:0.0} s)");
    }
    if (!DailyTests.Check(lines['D'])) failed++;
    if (!RoadTests.Check(lines['R'])) failed++;
    if (!WeeklyTests.Check(lines['W'])) failed++;
    if (!HonoursTests.Check(lines['H'])) failed++;
    if (!JourneyTests.Check(lines['T'])) failed++;
    if (!BookTests.Check(lines['Q'])) failed++;
    if (!SealedTests.Check(lines['E'])) failed++;
    if (!ShowcaseTests.Check(lines['X'])) failed++;
    if (!BlowTests.Check(lines['Y'])) failed++;
}
if (args.Length > 1) {
    var (compared, wrong) = StatsTests.Check(File.ReadLines(args[1]).Where(l => l.Length > 0));
    foreach (var w in wrong.Take(5)) Console.WriteLine(w);
    if (wrong.Count > 0 || compared == 0) failed++;
    Console.WriteLine($"{(wrong.Count == 0 && compared > 0 ? "ok   " : "WRONG")} the statistics after {compared} looks and damaged texts: {(wrong.Count == 0 ? "the same everywhere" : $"{wrong.Count} differences")}");
}
return failed == 0 ? 0 : 1;
