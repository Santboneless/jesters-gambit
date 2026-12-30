// The same games as the web version played them (tools/parity.mjs): the same cards, the same decisions of every bot, and
// the same table after every move. At the end, the same statistics (D-110).
using JestersGambit.Engine;

namespace JestersGambit.Tests;

static class Parity {
    static string Opt<T>(T? x) where T : struct => x?.ToString() ?? "-";
    static string Join<T>(IEnumerable<T> xs, string sep = ",") => string.Join(sep, xs);

    internal static string Describe(Game g, Battle? b) {
        var last = g.History.Count > 0 ? g.History[^1] : null;
        var v = g.Turn is { } t ? new View(g, t) : null;
        return Join<string>([
            $"{(int)g.Phase}", $"{g.Round}", $"{g.Dealer}", Opt(g.Turn), Join(g.Hands.Select(h => Join(h, " ")), "/"), $"{g.Stock.Count}", Join(g.Stock.Take(3), " "),
            Opt(g.Trump.Card), g.Trump.Suit is { } s ? $"{(int)s}" : "-", g.Trump.LeadColour ? "1" : "0", g.Wild is { } w ? $"{(int)w}" : "-",
            Join(g.Bids.Select(Opt)), Join(g.Won), Join(g.Table.Select(p => $"{p.Seat}{p.Card}"), " "), $"{g.Tricks.Count}", Join(g.Scores),
            Join(g.Hidden.Select(h => Join(h.Select(c => c.Id).Order(StringComparer.Ordinal), " ")), "/"), Join(g.SideBets.Select(x => x is { } y ? $"{y.Target}:{y.Tricks}" : "-")),
            Join(Enumerable.Range(0, g.Seats).Select(i => g.HandFrom is { } h ? $"{h[i]}" : "-")), g.Phase == Phase.AdjustBids ? Join(g.Changes.Select(c => $"{c.By}>{c.Target}:{c.Delta}"), " ") : "",
            last is null ? "-" : Join<string>([$"{last.Round}", Join(last.Bids), Join(last.Won), Join(last.Delta), Join(last.Totals), Join(Enumerable.Range(0, g.Seats).Select(i => last.SideBets?[i] is { } x ? $"{x.Points}" : "-"))], ";"),
            g.Duel is { } d ? Join<string>([Join(d.Callers, " "), Join(d.Others, " "), Join(d.Tosses.Select(t => $"{(int)t.Call}{(int)t.Result}{t.Left.Length}"), " ")], ";") : "-",
            v is null ? "-" : Join(v.Legal, " "), v is null ? "-" : Join(v.PlayBids.Select(Opt)), Opt(g.Winner),
            b is null ? "-" : Join<string>([$"{b.YourLife}", $"{b.BossLife}", b.Won is { } won ? won ? "1" : "0" : "-", b.Draw ? "1" : "0", b.Risen ? "1" : "0", $"{b.Stars}", Join(b.Blows.Select(x => $"{x.ToBoss}.{x.ToYou}.{x.Healed}.{x.Bounced}.{x.Stomped}.{x.Shamed}.{x.Slip}"), " ")], ";"),
        ], "|");
    }
    internal static string Hash(string text) {
        uint h = 2166136261;
        foreach (char c in text) h = unchecked((h ^ c) * 16777619);
        var s = "";
        do { s = "0123456789abcdefghijklmnopqrstuvwxyz"[(int)(h % 36)] + s; h /= 36; } while (h > 0);
        return s;
    }
    static string Code(Move m) => m switch {
        Move.ChooseTrump x => $"t{(int)x.Suit}", Move.Bid x => $"b{x.Tricks}{(x.Side is { } s ? $":{s.Target}:{s.Tricks}" : "")}", Move.Play x => $"p{x.Card}", Move.Call x => $"c{(int)x.Side}",
        Move.Adjust x => $"a{x.Target}:{x.Delta}", _ => "s",
    };
    internal static Move Decode(string c) {
        int[] n = [.. c[0] == 'p' || c.Length == 1 ? [] : c[1..].Split(':').Select(int.Parse)];
        return c[0] switch {
            't' => new Move.ChooseTrump((Suit)n[0]), 'b' => new Move.Bid(n[0], n.Length > 1 ? new(n[1], n[2]) : null), 'p' => new Move.Play(Card.Parse(c[1..])), 'c' => new Move.Call((CoinSide)n[0]), 'a' => new Move.Adjust(n[0], n[1]), _ => new Move.SkipAdjust(),
        };
    }

    /// <summary>The last lesson, played your own way: the Jester has to say the same after every move. How many words were compared, and what went wrong.</summary>
    public static (int Words, List<string> Wrong) Advice(IEnumerable<string> lines) {
        var wrong = new List<string>();
        int words = 0;
        foreach (var line in lines) {
            var w = line.Split(' ');
            var g = Lessons.Base.First(l => l.Free).Scene.Start();
            for (int i = 1; ; i += 2, words++) {
                var says = Lessons.Advice(g, 0);
                if (Hash(says) != w[i]) { wrong.Add($"the last lesson, after {string.Join(' ', w[1..i].Where((_, k) => k % 2 == 1))}: \"{says}\" is not what the web version says"); break; }
                if (i + 1 == w.Length) break;
                g = g.Apply(g.Turn!.Value, Decode(w[i + 1]));
            }
        }
        return (words, wrong);
    }

    /// <summary>Plays them all; how many moves there were, and what went wrong.</summary>
    /// <param name="views">By game and step: what the server would have sent to somebody (OnlineTests).</param>
    public static (int Games, int Moves, List<string> Wrong) Check(IEnumerable<string> lines, IReadOnlyDictionary<(int, int), string> views) {
        var wrong = new List<string>();
        int games = 0, moves = 0;
        Parallel.ForEach(lines.Select((l, i) => (l, i)), x => {
            var w = x.l.Split(' ');
            Game g;
            Boss? boss = null;
            Func<int, (Level, Persona?)> bot;
            int at;
            if (w[0] == "B") {
                boss = Bosses.ById(w[1]).At((Difficulty)int.Parse(w[2]));
                g = Battle.Start(boss, "Ana", uint.Parse(w[4]), int.Parse(w[3]));
                bot = s => g.Players[s].Id == Battle.You ? (Level.Medium, null) : Battle.BotFor(boss, g.Players[s].Id);
                at = 5;
            } else {
                int n = int.Parse(w[1]), extra = int.Parse(w[6]);
                int[]? hands = w[3].Contains(',') ? [.. w[3].Split(',').Select(int.Parse)] : null;
                var config = new Setup {
                    Players = n, Mods = (Mods)int.Parse(w[2]), Rounds = hands is null ? int.Parse(w[3]) : null, Hands = hands, FirstDealer = int.Parse(w[4]), ForbidEvenBids = w[5][0] == '1', TrumpRule = w[5][1] == '1' ? TrumpRule.Standard : TrumpRule.LeadEachTrick,
                    MayTrump = w[5][2] == '1', ColourAfterWizard = w[5][3] == '1', Extra = extra == 0 ? [] : extra == 1 ? [Suit.White] : [Suit.White, Suit.Black], CardsPerColour = w[7] == "-" ? null : int.Parse(w[7]), Preset = w[8] == "-" ? null : w[8], Decks = int.Parse(w[10]),
                }.Build();
                g = Game.Start(Enumerable.Range(0, n).Select(i => new Player($"p{i}", $"P{i}")), config, uint.Parse(w[11]));
                var levels = w[9];
                bot = s => (levels[s] switch { 'e' => Level.Easy, 'm' => Level.Medium, _ => Level.Hard }, null);
                at = 12;
            }
            uint seed = g.Seed;
            int me = Math.Max(0, Array.FindIndex(g.Players, p => p.Id == Battle.You));
            var stats = new Stats();
            bool drawn = false;
            for (int step = 0; ; step++) {
                var battle = boss is null ? null : new Battle(boss, g.Players, g.History, drawn ? g.Duel?.Winner : null);
                bool? won = boss is null ? g.Phase == Phase.GameOver ? g.Winner == me : null : battle!.Won;
                stats = stats.Count(new("g", boss is null ? Opponents.Bots : Opponents.Bosses, me, g.Players[me].Id, g.Config.Mods, g.History, won));
                var text = Describe(g, battle);
                if (Hash(text) != w[at]) { lock (wrong) wrong.Add($"game {x.i}, step {step}: another table\n  {text}"); return; }
                if (views.TryGetValue((x.i, step), out var sent) && OnlineTests.Differs(g, sent) is { } other) lock (wrong) wrong.Add($"game {x.i}, step {step}, sent by the server: {other}");
                if (++at == w.Length - 1) { if (Hash(stats.Text()) != w[at]) lock (wrong) wrong.Add($"game {x.i}: other statistics\n  {stats.Text()}"); break; }
                var code = w[at++];
                if (code == "d") { drawn = true; g = Battle.Toss(g); continue; }
                if (code == "n") { g = boss is null ? g.Apply(-1, new Move.Next()) : Battle.Next(boss, g); continue; }
                int turn = g.Turn!.Value;
                var (level, persona) = bot(turn);
                var mine = Bot.Choose(new View(g, turn), level, new Rng(Rng.Mix(seed, (uint)(5000 + step))).Next, persona);
                if (mine is null || Code(mine) != code) lock (wrong) wrong.Add($"game {x.i}, step {step}: the {level} bot plays {(mine is null ? "nothing" : Code(mine))} instead of {code}");
                g = g.Apply(turn, Decode(code));
                Interlocked.Increment(ref moves);
            }
            Interlocked.Increment(ref games);
        });
        return (games, moves, wrong);
    }
}
