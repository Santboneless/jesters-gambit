// The tests, without a test framework:
//   dotnet run --project native/Tests                the rules
//   dotnet run --project native/Tests -- games.txt   and every recorded game of the web version (tools/parity.mjs), with the daily deals
using System.Diagnostics;
using JestersGambit.Tests;

int failed = 0;
foreach (var (name, run) in RuleTests.All.Concat(DailyTests.All)) {
    try { run(); Console.WriteLine($"ok    {name}"); } catch (Exception e) { failed++; Console.WriteLine($"WRONG {name}: {e.Message}"); }
}
if (args.Length > 0) {
    var clock = Stopwatch.StartNew();
    var lines = File.ReadLines(args[0]).Where(l => l.Length > 0).ToLookup(l => l[0] is 'D' or 'S');
    var (games, moves, wrong) = Parity.Check(lines[false]);
    foreach (var w in wrong.Take(12)) Console.WriteLine(w);
    if (wrong.Count > 0 || games == 0) failed++;
    Console.WriteLine($"{(wrong.Count == 0 && games > 0 ? "ok   " : "WRONG")} {games} games of the web version, {moves} moves: {(wrong.Count == 0 ? "the same everywhere" : $"{wrong.Count} differences")} ({clock.Elapsed.TotalSeconds:0.0} s)");
    if (!DailyTests.Check(lines[true])) failed++;
}
return failed == 0 ? 0 : 1;
