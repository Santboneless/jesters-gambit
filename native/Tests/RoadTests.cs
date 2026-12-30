// The Road (D-157), as the web version played it (tools/road.mjs): the same offers, bosses, cards, blows and saves.
using System.Diagnostics;
using System.Text;
using System.Text.Json;
using JestersGambit.Engine;

namespace JestersGambit.Tests;

static class RoadTests {
    static string Text(string base64) => Encoding.UTF8.GetString(Convert.FromBase64String(base64));
    static string Num(double x) => x.ToString(System.Globalization.CultureInfo.InvariantCulture);
    static string[] Kit(string w) => w is "-" or "" ? [] : w.Split(',');

    internal static string Whole(RoadFight f) {
        var b = f.Battle;
        var v = f.View;
        static string Did(Deed d) => $"{d.Id}:{d.Hit}:{d.Hurt}:{d.Heal}:{Num(d.Times)}";
        return string.Join('|', [
            Parity.Describe(f.Game, null), $"{b.You}", $"{b.Boss}", $"{b.Max.You}", $"{b.Max.Boss}", b.Won is { } won ? won ? "1" : "0" : "-", b.Draw ? "1" : "0", b.Risen ? "1" : "0", $"{b.Beads}", $"{b.Burnt}", $"{b.Ashes}", $"{(b.MayToss ? 1 : 0) + (b.MayUndo ? 1 : 0)}", b.LastChance ? "1" : "0",
            string.Join(';', b.Blows.Select(x => string.Join(',', (string[])[$"{x.Round}", $"{x.Base}", $"{x.Mate}", Num(x.Slip), $"{x.Shamed}", $"{x.ToBoss}", $"{x.ToYou}", $"{x.Healed}", $"{x.Mended}", $"{x.You}", $"{x.Boss}", $"{x.Bounced}", $"{x.Stomped}", x.Asleep ?? "-", x.Rose ? "1" : "0", x.After switch { Afterwards.Double => "double", Afterwards.Nothing => "nothing", Afterwards.Undone => "undone", _ => "-" }, string.Join(' ', x.Deeds.Select(Did))]))),
            f.Sleeping ?? "-", string.Join('/', v.OthersHidden.Select(h => string.Join(' ', h))), string.Join(' ', f.Run.Kit.Distinct().Select(id => $"{id}{f.UsesLeft(id)}{(f.CanUse(id) ? "+" : "")}")), $"{f.Run.Steps}", $"{f.Score.Damage}", $"{f.Score.Points}",
        ]);
    }
    static RoadMove MoveOf(string base64) {
        // Read as the save file reads it.
        var one = Runs.Read($$$"""{"run":{"began":1,"level":"easy","seed":1,"bosses":0,"damage":0,"kit":[],"moves":[{"at":0,"move":{{{Text(base64)}}}}]}}""");
        return one.Run!.Moves[0].Move;
    }

    public static bool Check(IEnumerable<string> lines) {
        var clock = Stopwatch.StartNew();
        var wrong = new List<string>();
        int runs = 0, steps = 0, others = 0;
        Parallel.ForEach(lines, line => {
            var w = line.Split(' ');
            void Bad(string what) { lock (wrong) wrong.Add($"{string.Join(' ', w.Take(4).Select(x => x.Length > 60 ? x[..60] : x))}: {what}"); }
            try {
                switch (w[0]) {
                    case "O": {
                        uint seed = uint.Parse(w[1]);
                        var (level, kit) = ((RoadLevel)int.Parse(w[2]), Kit(w[3]));
                        RoadLevel[] open = (seed % 3) switch { 0 => [], 1 => [RoadLevel.Easy], _ => Road.Four };
                        var places = level == RoadLevel.Endless ? Enumerable.Range(0, 60).Select(k => k * (1 + (int)(seed % 8))) : Enumerable.Range(0, Road.Plan(level).Bosses);
                        foreach (var (folk, is_) in ((int, string)[])[(Road.Folk, w[4]), (Road.Fifteen, w[5])]) {
                        var text = string.Join(',', places.Select(k => { var id = Road.BossIdAt(seed, level, k, folk)!; var b = Road.BossAt(id, k, kit, level, folk); return $"{id}/{b.Life.You}/{b.Life.Boss}/{Num(b.Might)}/{string.Join(',', Road.Offer(seed, k, kit, level, open))}"; }));
                        if (Parity.Hash(text) != is_) Bad($"another road: {text}");
                        }
                        Interlocked.Increment(ref others);
                        break;
                    }
                    case "P": {
                        var boss = Road.BossAt(w[1], 2, Kit(w[3]), Enum.Parse<RoadLevel>(w[2], true));
                        if (Parity.Hash(Parity.Describe(Game.RoadFight(boss, Battle.Players(boss, "Ana"), 77, Kit(w[3])), null)) != w[4]) Bad("other first cards");
                        Interlocked.Increment(ref others);
                        break;
                    }
                    case "K": {
                        var saved = Runs.Read(Text(w[1]));
                        if (Parity.Hash(saved.Text()) != w[2]) { Bad($"read another way: {saved.Text()}"); return; }
                        if (Runs.Read(saved.Text()).Text() != saved.Text()) Bad("not the same after it was written and read again");
                        var f = saved.Run is { Boss: not null } r ? RoadFight.Open(r, "Ana") : null;
                        if ((f is null ? "-" : Parity.Hash(Whole(f))) != w[3]) Bad($"another fight: {(f is null ? "none" : Whole(f))}");
                        Interlocked.Increment(ref others);
                        break;
                    }
                    case "R": Play(w, Bad, ref steps); Interlocked.Increment(ref runs); break;
                }
            } catch (Exception e) { Bad(e.ToString()); }
        });
        foreach (var x in wrong.Take(8)) Console.WriteLine(x);
        Console.WriteLine($"{(wrong.Count == 0 && runs > 0 ? "ok   " : "WRONG")} the Road: {runs} runs of the web version with {steps} steps, and {others} offers, first deals and saves: {(wrong.Count == 0 ? "the same everywhere" : $"{wrong.Count} differences")} ({clock.Elapsed.TotalSeconds:0.0} s)");
        return wrong.Count == 0 && runs > 0;
    }

    static void Play(string[] w, Action<string> bad, ref int steps) {
        int n = int.Parse(w[1]);
        var level = (RoadLevel)(n % 5);
        var kit = w[3][1..].Length == 0 ? [] : w[3][1..].Split(',');
        var saved = Runs.Nothing;
        var run = saved.Fresh(1000 + n, uint.Parse(w[2]), level) with { Kit = kit, Life = Road.LifeWith(kit), Open = n % 2 == 1 ? Road.Four : [], Folk = n % 10 < 5 ? Road.Fifteen : Road.Folk };
        if (level == RoadLevel.Endless) run = run with { Score = run.Score with { Bosses = 6 + n }, Picked = 6 + n };
        saved = saved with { Run = run };
        int at = 4;
        var (proof, past) = (Achieved.Nothing, new Past(new Stats(), new Dictionary<string, IReadOnlyDictionary<Difficulty, int>>(), new(0, 0), []));
        while (saved.Run is { } now) {
            if (w[at] == ".") { saved = saved.GiveUp(); at++; if (Parity.Hash(saved.Text()) != w[at++]) bad($"given up in another way: {saved.Text()}"); break; }
            while (now.Choosing) {
                if (Parity.Hash(string.Join(',', now.Offer)) != w[at++]) { bad($"another offer after {now.Bosses} bosses: {string.Join(", ", now.Offer)}"); return; }
                now = now.Choose(w[at] == "rest" ? null : w[at]);
                at++;
            }
            saved = saved with { Run = now };
            var boss = now.Boss!;
            if (Parity.Hash(string.Join('|', (string[])[boss.Id, $"{boss.Life.You}", $"{boss.Life.Boss}", Num(boss.Might), boss.FierceFrom is { } from ? $"{from}" : "-", string.Join(',', boss.Twists.Select(t => t.Text))])) != w[at++]) { bad($"another boss: {boss.Id}, {boss.Life}, {boss.Might}"); return; }
            var f = RoadFight.Open(now, "Ana");
            for (;;) {
                if (Parity.Hash(Whole(f)) != w[at++]) { bad($"after {f.Run.Steps} steps against {boss.Id}, boss {now.Bosses + 1}, another table:\n  {Whole(f)}\n  carrying {string.Join(' ', now.Kit)}"); return; }
                saved = saved.With(f);
                if (f.Battle.Won is { } won) {
                    proof = proof.Witness(new TableSeen($"r{n}", Opponents.Bosses, new View(f.Game, 0)) { Battle = new(boss.Id, Road.Plays(level), won ? 1 : 0, f.Seen, f.Battle.Shown) }, past);
                    if (Parity.Hash(proof.Text()) != w[at++]) { bad($"other achievements against boss {now.Bosses + 1}: {proof.Text()}"); return; }
                    break;
                }
                Interlocked.Increment(ref steps);
                if (w[at][0] == '!') { var s = f.AtStake(); if ($"!{s.Hurt},{s.Nothing},{s.Keep},{s.Double}" != w[at]) { bad($"another stake: {s}, not {w[at]}"); return; } at++; }
                while (w[at][0] == 'x') { try { f.Mine(MoveOf(w[at][1..])); bad($"{Text(w[at][1..])} is possible here"); return; } catch (RuleException) { at++; } }
                var code = w[at++];
                if (code == "-") { f = f.Next() ?? throw new InvalidOperationException("it stands still"); continue; }
                f = f.Mine(code[0] == 'u' ? MoveOf(code[1..]) : code == "pcrown" ? new("play") { CardId = "crown" } : RoadMove.Of(Parity.Decode(code), f.Game.Players));
            }
            if (Parity.Hash(saved.Text()) != w[at++]) { bad($"another save: {saved.Text()}"); return; }
        }
        if (at != w.Length) bad($"{w.Length - at} words are left");
    }
}
