// The tests, without a test framework:
//   dotnet run --project native/Tests                the rules and the lessons
//   dotnet run --project native/Tests -- games.txt   and every recorded game of the web version (tools/parity.mjs), with the daily deals
//   dotnet run --project native/Tests -- games.txt stats.txt   and how it counts your statistics (tools/stats.mjs)
using System.Diagnostics;
using JestersGambit.Tests;

int failed = 0;
foreach (var (name, run) in RuleTests.All.Concat(LessonTests.All).Concat(DailyTests.All).Concat(StatsTests.All)) {
    try { run(); Console.WriteLine($"ok    {name}"); } catch (Exception e) { failed++; Console.WriteLine($"WRONG {name}: {e.Message}"); }
}
if (args.Length > 0) {
    var clock = Stopwatch.StartNew();
    // L: the last lesson. D and S: the daily deals. Everything else: games.
    var lines = File.ReadLines(args[0]).Where(l => l.Length > 0).ToLookup(l => l[0] is 'D' or 'S' ? 'D' : l[0] == 'L' ? 'L' : ' ');
    var (games, moves, wrong) = Parity.Check(lines[' ']);
    foreach (var w in wrong.Take(12)) Console.WriteLine(w);
    if (wrong.Count > 0 || games == 0) failed++;
    var (words, other) = Parity.Advice(lines['L']);
    foreach (var w in other.Take(12)) Console.WriteLine(w);
    if (other.Count > 0 || words == 0) failed++;
    Console.WriteLine($"{(other.Count == 0 && words > 0 ? "ok   " : "WRONG")} the last lesson of the web version, played your own way: {words} words of the Jester, {(other.Count == 0 ? "the same everywhere" : $"{other.Count} differences")}");
    Console.WriteLine($"{(wrong.Count == 0 && games > 0 ? "ok   " : "WRONG")} {games} games of the web version, {moves} moves: {(wrong.Count == 0 ? "the same everywhere" : $"{wrong.Count} differences")} ({clock.Elapsed.TotalSeconds:0.0} s)");
    if (!DailyTests.Check(lines['D'])) failed++;
}
if (args.Length > 1) {
    var (compared, wrong) = StatsTests.Check(File.ReadLines(args[1]).Where(l => l.Length > 0));
    foreach (var w in wrong.Take(5)) Console.WriteLine(w);
    if (wrong.Count > 0 || compared == 0) failed++;
    Console.WriteLine($"{(wrong.Count == 0 && compared > 0 ? "ok   " : "WRONG")} the statistics after {compared} looks and damaged texts: {(wrong.Count == 0 ? "the same everywhere" : $"{wrong.Count} differences")}");
}
return failed == 0 ? 0 : 1;
