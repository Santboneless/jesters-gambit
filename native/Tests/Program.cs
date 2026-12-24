// The tests, without a test framework:
//   dotnet run --project native/Tests                the rules
//   dotnet run --project native/Tests -- games.txt   and every recorded game of the web version (tools/parity.mjs)
//   dotnet run --project native/Tests -- games.txt stats.txt   and how it counts your statistics (tools/stats.mjs)
using System.Diagnostics;
using JestersGambit.Tests;

int failed = 0;
foreach (var (name, run) in RuleTests.All.Concat(StatsTests.All)) {
    try { run(); Console.WriteLine($"ok    {name}"); } catch (Exception e) { failed++; Console.WriteLine($"WRONG {name}: {e.Message}"); }
}
if (args.Length > 0) {
    var clock = Stopwatch.StartNew();
    var (games, moves, wrong) = Parity.Check(File.ReadLines(args[0]).Where(l => l.Length > 0));
    foreach (var w in wrong.Take(12)) Console.WriteLine(w);
    if (wrong.Count > 0 || games == 0) failed++;
    Console.WriteLine($"{(wrong.Count == 0 && games > 0 ? "ok   " : "WRONG")} {games} games of the web version, {moves} moves: {(wrong.Count == 0 ? "the same everywhere" : $"{wrong.Count} differences")} ({clock.Elapsed.TotalSeconds:0.0} s)");
}
if (args.Length > 1) {
    var (compared, wrong) = StatsTests.Check(File.ReadLines(args[1]).Where(l => l.Length > 0));
    foreach (var w in wrong.Take(5)) Console.WriteLine(w);
    if (wrong.Count > 0 || compared == 0) failed++;
    Console.WriteLine($"{(wrong.Count == 0 && compared > 0 ? "ok   " : "WRONG")} the statistics after {compared} looks and damaged texts: {(wrong.Count == 0 ? "the same everywhere" : $"{wrong.Count} differences")}");
}
return failed == 0 ? 0 : 1;
