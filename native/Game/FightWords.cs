// What a round did in a fight, for the story and for the Road (D-197): what the boss itself had to do with your blow, why it hurt
// you, in a few plain words, and the history of the whole fight. The same words and numbers as in fightsum.ts and roadsum.ts.
namespace JestersGambit.Desktop;
using Engine;

/// <summary>One round of a fight. The lives are those after it. `Notes`: what else happened, in words.</summary>
public sealed record FightRound(int Round, int Bid, int Won, int Points, long ToYou, int Mended, int You, long ToBoss, long Healed, long Boss, string[] Notes, bool Undone);

public static class FightWords {
    static readonly string mate = Battle.Mate;
    static bool Side(string id) => id == Battle.TheBoss || id.StartsWith("head", StringComparison.Ordinal);
    static int Seat(Player[] players, string id) => Array.FindIndex(players, p => p.Id == id);
    static int Whole(double n) => (int)Math.Floor(n + .5);
    static string Points(int n) => $"{n} {(n == 1 ? "point" : "points")}";
    static string Its(string name) => name + (name.EndsWith('s') ? "'" : "'s");

    /// <summary>In this round every blow counted one and a half times: the fire has started, or it had risen again before.</summary>
    public static bool Fierce(Boss boss, IEnumerable<Engine.Blow> before, int round) => before.Any(b => b.Rose) || round >= boss.FierceFrom;

    /// <summary>A round of the story: your points, half of your partner's, and what the boss's own rules did.</summary>
    public static RoundBlow Blow(Boss boss, IReadOnlyList<Engine.Blow> blows, Player[] players, RoundResult r) {
        var now = blows[^1];
        int you = Math.Max(0, r.Delta[Seat(players, Battle.You)]), theirs = boss.Mate is null ? 0 : Math.Max(0, r.Delta[Seat(players, mate)]) / 2;
        var parts = new List<Gain>();
        if (theirs > 0) parts.Add(new(theirs, 0, null, $"+{theirs}", $"Half of {boss.Mate}'s", Seat: mate));
        void Own(long hit, string what, string? sound = null) { if (hit != 0) parts.Add(new(hit, 0, null, hit > 0 ? $"+{hit}" : $"−{-hit}", what, Sound: sound)); }
        Own(Whole(now.Slip), boss.Mate is null ? "Its own missed bid" : "Their missed bid", "slip");
        Own(-now.Bounced, "Bounced off", "bounce");
        Own(now.Shamed, "Bids the others missed");
        if (now.ToBoss > 0 && Fierce(boss, blows.Take(blows.Count - 1), now.Round)) parts.Add(new(0, 1.5, null, "×1.5", "Fury", Sound: "fury"));
        return new(boss.Mate is null ? you : you / 2, [.. parts], now.ToBoss, now.ToYou, boss.Mate is null ? null : "Half of your points", now.ToBoss / (double)boss.Life.Boss, now.Boss == 0 || now.Rose);
    }

    /// <summary>Why the round cost you life. Nobody sees the points of the others in a fight, so this says it; empty if nothing hurt you.</summary>
    public static string[] WhyHurt(Boss boss, Player[] players, RoundResult r) {
        var said = new List<string>();
        int[] sides = [.. Enumerable.Range(0, players.Length).Where(s => Side(players[s].Id))];
        int scored = sides.Sum(s => Math.Max(0, r.Delta[s])), his = Seat(players, Battle.TheBoss);
        int? bid = r.Chaos is null && r.Bids[his] == r.Won[his] ? r.Bids[his] : null;
        if (scored > 0 && sides.Length == 1 && boss.Might == 1) said.Add(bid is null ? $"{boss.Name} scored {Points(scored)}." : $"{boss.Name} kept a bid of {bid}: {Points(scored)} against you.");
        else if (scored > 0) {
            bool one = sides.Length == 1;
            if (one && bid is not null) said.Add($"{boss.Name} kept a bid of {bid}.");
            var whose = boss.Mate is not null ? $"Half of the {Points(scored)} of {string.Join(" and ", [boss.Name, .. boss.Heads])}" : $"{(one ? "" : "A third of ")}{Its(boss.Name)} {Points(scored)}";
            said.Add($"{whose} {(one ? "count" : "counts")} as {Whole(scored / (double)sides.Length * boss.Might)}{(boss.Might > 1 ? " this far down the road" : "")}.");
        }
        // That your own bid cost you something is what the sign above says; it is said here when something else did, too.
        int you = r.Delta[Seat(players, Battle.You)], other = boss.Mate is null ? 0 : r.Delta[Seat(players, mate)], lost = Math.Max(0, -you) + Math.Max(0, -other);
        if (boss.Mate is not null && lost > 0) said.Add($"Half of the {Points(lost)} {(you < 0 && other < 0 ? $"you and {boss.Mate}" : you < 0 ? "you" : boss.Mate)} lost {(other < 0 ? "hurts you" : "counts")}{(said.Count > 0 ? " too" : "")}: {lost / 2}.");
        else if (lost > 0 && scored > 0) said.Add($"You lost {lost} yourself.");
        return [.. said];
    }
    /// <summary>What the boss's own rules had to do with it, below the name of the rule, as far as the list of what came to your blow doesn't say it.</summary>
    public static string? RulesDid(Boss boss, int stomped, bool fierce, string more = "", bool keepsakes = false) {
        string[] said = [.. ((string[])[stomped > 0 ? $"{stomped} of its damage came from its steps." : "", more, fierce ? $"Every blow counted one and a half times{(keepsakes ? ", those of your keepsakes too" : "")}." : ""]).Where(t => t != "")];
        return said.Length == 0 ? null : $"{Theme.Say((boss.Rises is null ? boss.Twists[0] : boss.Twists[^1]).Title)}: {string.Join(" ", said)}";
    }

    /// <summary>Round by round. `from`: the life you came with. The lives before a round, and what it did, always make the lives after it.</summary>
    public static FightRound[] History(string name, IReadOnlyList<Engine.Blow> blows, Player[] players, IReadOnlyList<RoundResult> history, int from, long max) {
        int me = Seat(players, Battle.You), you = from;
        long boss = max;
        var all = new List<FightRound>();
        foreach (var r in history) {
            Engine.Blow[] now = [.. blows.Where(b => b.Round == r.Round)];
            if (now.Length == 0) continue;
            var (first, last) = (now[0], now[^1]);
            var after = (last as RoadBlow)?.After ?? Afterwards.None;
            bool undone = after == Afterwards.Undone;
            long toYou = undone || after == Afterwards.Nothing ? 0 : now.Sum(b => (long)b.ToYou);
            var saved = undone ? null : (last as RoadBlow)?.Deeds.LastOrDefault(d => d.Id is "feather" or "candle")?.Id;
            string[] notes = [.. ((string[])[
                first.Rose && !undone ? $"{name} rose again" : "", after switch { Afterwards.Undone => "never happened", Afterwards.Double => "the coin said double", Afterwards.Nothing => "the coin said nothing", _ => "" },
                saved switch { "feather" => "the feather burnt", "candle" => "a candle burnt", _ => "" }]).Where(t => t != "")];
            all.Add(new(r.Round, r.Bids[r.HandFrom?[me] ?? me], r.Won[me], r.Delta[me], toYou, saved is not null || last.You == 0 ? 0 : (int)Math.Max(0, last.You - you + toYou), last.You,
                undone ? 0 : first.ToBoss, undone || first.Rose ? 0 : Math.Max(0, last.Boss - Math.Max(0, boss - first.ToBoss)), last.Boss, notes, undone));
            (you, boss) = (last.You, last.Boss);
        }
        return [.. all];
    }
    /// <summary>"Your best blow: 60 in round 4. You kept 5 of 8 bids."</summary>
    public static string Best(FightRound[] rounds) {
        var best = rounds.OrderByDescending(r => r.ToBoss).ThenBy(r => r.Round).FirstOrDefault();
        return $"{(best is { ToBoss: > 0 } ? $"Your best blow: {Numbers.Big(best.ToBoss)} in round {best.Round}. " : "")}You kept {rounds.Count(r => !r.Undone && r.Bid == r.Won)} of {Words.Count(rounds.Length, "bid")}.";
    }
}
