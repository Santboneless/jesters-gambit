// A blow in a fight (D-209) as the browser version times it, plays it and lets it burst (tools/blow.mjs).
using System.Text.Json;
using JestersGambit.Engine;

namespace JestersGambit.Tests;

static class BlowTests {
    public static bool Check(IEnumerable<string> lines) {
        var wrong = new List<string>();
        int blows = 0;
        foreach (var line in lines) {
            using var doc = JsonDocument.Parse(line[2..]);
            var r = doc.RootElement;
            double share = r.GetProperty("share").GetDouble(), total = r.GetProperty("total").GetDouble();
            bool last = r.GetProperty("last").GetBoolean();
            var b = new Making(r.GetProperty("base").GetDouble(), [.. r.GetProperty("parts").EnumerateArray().Select(p => new Counted(p[0].GetDouble(), p[1].GetDouble(), p[2].GetString()))], total, share, last);
            var plan = Force.Plan(b);
            double force = Force.Of(total, share);
            var (shake, kick, burst) = (Force.Shake(force), Force.Kick(force), Force.Bursts(force));
            var now = Force.Tremor(shake, 90);
            object[] mine = [.. plan.At, .. plan.Rolls, plan.Draws, plan.Goes, plan.Lands, plan.Stop, plan.Ends, Force.Size(total), (double)Force.Tier(total), force, Force.Pain(share), shake.Far, shake.Ms, shake.Turn, kick.Far, now.X, now.Y, now.Turn, now.Room,
                burst.Ring, burst.Width, (double)burst.Rings, (double)burst.Sparks, burst.Speed, (double)burst.Chips, (double)burst.Cracks, (double)burst.Coins, (double)burst.Stars, (double)Force.Embers(force),
                .. Force.Score(b).Concat(Force.Landing(force, last)).Append(Force.OnYou(share)).SelectMany(h => (object[])[h.Name, h.Volume, h.Pitch, (double)h.Tier, h.After])];
            var theirs = r.GetProperty("out").EnumerateArray().ToArray();
            int at = Enumerable.Range(0, Math.Min(mine.Length, theirs.Length)).FirstOrDefault(i => mine[i] is double d ? theirs[i].ValueKind != JsonValueKind.Number || Math.Abs(d - theirs[i].GetDouble()) > .001 : theirs[i].ValueKind != JsonValueKind.String || (string)mine[i] != theirs[i].GetString(), -1);
            if (at >= 0 || mine.Length != theirs.Length) wrong.Add($"blow {blows} of {total}: number {at} is {(at < 0 ? "?" : mine[at])}, not {(at < 0 ? "?" : theirs[at])} ({mine.Length} of {theirs.Length})");
            blows++;
        }
        foreach (var w in wrong.Take(8)) Console.WriteLine(w);
        bool ok = wrong.Count == 0 && blows > 0;
        Console.WriteLine($"{(ok ? "ok   " : "WRONG")} {blows} blows of the web version, their time, their sounds and what flies: {(ok ? "the same everywhere" : $"{wrong.Count} differences")}");
        return ok;
    }
}
