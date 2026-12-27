// Sealed Fate: its rules (extreme.test.ts), and whole games as the web version played them (tools/sealed.mjs): the same
// tables, views and decisions of the bots, and the same moves refused.
using System.Diagnostics;
using JestersGambit.Engine;

namespace JestersGambit.Tests;

static class SealedTests {
    public static readonly (string, Action)[] All = [
        ("Sealed Fate: 3 to 5 players, 15 cards each, all of them dealt, five colours", Deals), ("Sealed Fate: a colour runs out, and another player gets a white seal", Taken), ("Sealed Fate: one doomsayer a round, without seals", Doom),
        ("Sealed Fate: which seal goes back, and what is left costs points", GoesBack), ("Sealed Fate: nobody predicts, so all six black seals are taken", Blacks), ("Sealed Fate: a player sees no card but their own", OwnCards), ("Sealed Fate: random games end, and the fewest points win", Whole),
        ("Sealed Fate: two lessons, every move is allowed, every other one gets an answer, and the points are what he says", Taught),
    ];
    static void That(bool ok, string what) { if (!ok) throw new Exception(what); }
    static void Refused(Action go, string what) { try { go(); } catch (RuleException) { return; } throw new Exception($"{what} was allowed"); }
    static SealedGame New(int n, uint seed = 1, int start = SealedConfig.Standard) => SealedGame.Start(Enumerable.Range(0, n).Select(i => new Player($"p{i}", $"P{i}")), SealedConfig.For(n, start), seed);
    static readonly int[] nothing = new int[5];

    static void Deals() {
        foreach (var (n, rank, rounds) in ((int, int, int)[])[(3, 9, 6), (4, 12, 4), (5, 15, 5)]) {
            var g = New(n);
            var all = g.Hands.SelectMany(h => h).ToArray();
            That(g.Config.MaxRank == rank && g.Config.Rounds == rounds, $"{n} players: 1 to {g.Config.MaxRank}, {g.Config.Rounds} rounds");
            That(g.Hands.All(h => h.Count == 15) && all.Length == 5 * rank && all.Distinct().Count() == all.Length && all.All(c => c.IsNumber && SealedGame.Of(c.Suit) >= 0), "the cards");
        }
        foreach (int n in (int[])[2, 6]) try { SealedConfig.For(n); throw new Exception($"{n} players were allowed"); } catch (ArgumentException) { }
    }
    static void Taken() {
        var g = New(3).Apply(0, new SealedMove.Predict(0, 3, 0, 0, 0));
        That(g.Pool[1] == 0, "the pool of Gold is empty");
        That(new SealedView(g, 1).Sources([0, 1, 0, 0, 0]) is [(1, 0)], "it would come from the first player");
        g = g.Apply(1, new SealedMove.Predict(2, 1, 0, 0, 0));
        That(g.Seals[0].Colours[1] == 2 && g.Seals[0].White == 1 && g.Seals[1].Colours[1] == 1 && g.Took[0]!.Colours[1] == 3, "a white one instead");
        Refused(() => g.Apply(2, new SealedMove.Predict(6, 0, 0, 0, 0)), "six Crimson seals");
        Refused(() => g.Apply(2, new SealedMove.Predict(-1, 0, 0, 0, 0)), "less than none");
        Refused(() => g.Apply(2, new SealedMove.Predict(int.MaxValue, int.MaxValue, 0, 0, 0)), "very many");
        That(g.Apply(2, new SealedMove.Predict(nothing)).Phase == SealedPhase.Playing, "all have predicted");
    }
    static void Doom() {
        var g = New(4).Apply(0, new SealedMove.Doom());
        Refused(() => g.Apply(1, new SealedMove.Doom()), "a second doomsayer");
        That(g.Doomsayer == 0 && g.Seals[0].Count == 0, "no seals");
    }
    static void GoesBack() {
        That(new Seals([0, 1, 0, 0, 0], 0, 1).Penalty == 5 && new Seals([2, 0, 0, 1, 0], 1).Penalty == 10, "2 for a colour, 3 for black, 4 for white");
        bool two = false, white = false;
        for (uint seed = 1; seed < 60; seed++) {
            var g = New(3, seed);
            for (int s = 0; s < 3; s++) g = g.Apply(s, new SealedMove.Predict(1, s == 2 ? 2 : 1, 1, 1, 1)); // the last one takes a Gold seal from somebody
            while (g.Phase is SealedPhase.Playing or SealedPhase.GiveBack) {
                int s = g.Turn!.Value;
                if (g.Phase == SealedPhase.Playing) { g = g.Apply(s, new SealedMove.Play(g.Legal(s)[0])); continue; }
                var t = g.LastTrick!;
                int led = SealedGame.Of(t.Cards[0].Card.Suit), with = SealedGame.Of(t.Cards.First(c => c.Seat == s).Card.Suit);
                That(g.Options.All(o => o == led || o == SealedGame.White || (o == 0 && with == 0)), $"{string.Join(' ', g.Options)} for {string.Join(' ', t.Cards)}");
                two |= g.Options is [not 0, 0, ..]; white |= g.Options[^1] == SealedGame.White;
                int seat = s, before = g.Seals[s].Count, no = Enumerable.Range(0, 6).First(o => !g.Options.Contains(o));
                var was = g;
                Refused(() => was.Apply(seat, new SealedMove.GiveBack(no)), "a seal that doesn't fit");
                g = g.Apply(s, new SealedMove.GiveBack(g.Options[^1]));
                That(was.Seals[s].Count == before && g.Seals[s].Count == before - 1, "one goes back, and the old state stays as it was");
            }
        }
        That(two && white, "both kinds of choice came up");
    }
    static void Blacks() {
        foreach (bool doom in (bool[])[false, true]) {
            var g = New(4, 2);
            for (int s = 0; s < 4; s++) g = g.Apply(s, doom && s == 0 ? new SealedMove.Doom() : new SealedMove.Predict(nothing));
            while (g.Phase == SealedPhase.Playing) g = g.Apply(g.Turn!.Value, new SealedMove.Play(g.Legal(g.Turn.Value)[0]));
            var r = g.History[^1];
            That(r.Left.Sum(x => x.Black) == SealedGame.BlackSeals, "six are taken");
            That(!doom ? r.Penalty.Sum() == 18 : r.Left[0].Black == 0 && r.Penalty[0] == 1, "3 points each, and the doomsayer 7 less 6");
        }
    }
    static void OwnCards() {
        var g = New(4, 9);
        for (int s = 0; s < 4; s++) {
            var v = new SealedView(g, s);
            That(v.Hand.Count == 15 && !v.Hand.Intersect(g.Hands.Where((_, k) => k != s).SelectMany(h => h)).Any(), "only their own");
        }
        // Whatever a view can hold, there is no way from it to the game.
        That(!typeof(SealedView).GetFields(System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic).Any(f => f.FieldType == typeof(SealedGame) || f.FieldType == typeof(List<Card>[])), "the view keeps the game");
    }
    static void Whole() {
        for (int n = 3; n <= 5; n++) {
            var dice = new Rng((uint)n * 13);
            var g = New(n, (uint)n * 7);
            for (int guard = 0; g.Phase != SealedPhase.GameOver; guard++) {
                That(guard < 5000, "it goes on for ever");
                if (g.Turn is not { } s) { g = g.Apply(-1, new SealedMove.Next()); continue; }
                if (g.Phase == SealedPhase.Predict) { var want = new int[5]; want[(int)(dice.Next() * 5)] = (int)(dice.Next() * 3); g = g.Apply(s, new SealedMove.Predict(new SealedView(g, s).Sources(want) is null ? nothing : want)); }
                else if (g.Phase == SealedPhase.GiveBack) g = g.Apply(s, new SealedMove.GiveBack(g.Options[0]));
                else { var legal = g.Legal(s); g = g.Apply(s, new SealedMove.Play(legal[(int)(dice.Next() * legal.Count)])); }
            }
            That(g.History.Count == g.Config.Rounds && Enumerable.Range(0, n).All(s => g.Points[s] == g.History.Sum(r => r.Penalty[s])), "the points add up");
            That(g.Winners.Length > 0 && g.Winners.All(s => g.Points[s] == g.Points.Min()), "the fewest win");
        }
    }

    static void Taught() {
        That(string.Join(' ', SealedLessons.All.Select(l => l.Id)) == "extreme extreme-2" && SealedLessons.After(SealedLessons.All[0]) == SealedLessons.All[1] && SealedLessons.After(SealedLessons.All[1]) is null, "the second follows the first");
        int[][] ends = [[0, 3, 2], [0, 2, 7]];
        foreach (var (l, points) in SealedLessons.All.Zip(ends)) {
            var g = l.Scene;
            foreach (var step in l.Steps) switch (step) {
                case SealedStep.Theirs t: g = g.Apply(t.Seat, t.Move); break;
                case SealedStep.Yours y: {
                    That(g.Turn == 0 && y.Text.Length is > 10 and <= 200, $"your turn: {y.Text}");
                    IEnumerable<SealedMove> all = g.Phase switch {
                        SealedPhase.Predict => Enumerable.Range(0, 1024).Select(n => (SealedMove)new SealedMove.Predict(n & 3, n >> 2 & 3, n >> 4 & 3, n >> 6 & 3, n >> 8 & 3)).Prepend(new SealedMove.Doom()), SealedPhase.GiveBack => g.Options.Select(o => new SealedMove.GiveBack(o)), _ => g.Legal(0).Select(c => new SealedMove.Play(c)),
                    };
                    int others = 0;
                    foreach (var m in all.Where(m => !m.Equals(y.Move))) {
                        try { g.Apply(0, m); } catch (RuleException) { continue; }
                        others++;
                        That(y.Answer(m).Length is > 14 and <= 150, $"he says \"{y.Answer(m)}\" to {m}");
                    }
                    That(others == 0 || y.Instead is not null, $"no answer: {y.Text}");
                    g = g.Apply(0, y.Move);
                    break;
                }
            }
            That(g.Phase == SealedPhase.RoundOver && g.Points.SequenceEqual(points), $"{l.Id}: {string.Join(' ', g.Points)}");
            That(l.Steps[^1] is SealedStep.Say, "it ends with a word and a button");
        }
    }

    // ---- against the web version ------------------------------------------------------------------------
    static string Text(Seals? s) => s is null ? "-" : $"{string.Join('.', s.Colours)}.{s.White}.{s.Black}";
    internal static string Describe(SealedGame g) {
        static string Lay(IEnumerable<Played> t) => string.Join(' ', t.Select(p => $"{p.Seat}{p.Card}"));
        var last = g.LastTrick;
        return string.Join('|', [
            $"{(int)g.Phase}", $"{g.Round}", $"{g.Dealer}", g.Turn?.ToString() ?? "-", $"{g.Leader}", string.Join('/', g.Hands.Select(h => string.Join(' ', h))), string.Join('.', g.Pool), string.Join('/', g.Seals.Select(Text)), string.Join('/', g.Took.Select(Text)),
            g.Doomsayer?.ToString() ?? "-", $"{g.BlackLeft}", Lay(g.Table), last is null ? "-" : $"{Lay(last.Cards)}>{last.Winner}", string.Join(',', g.Won), string.Join('.', g.Options), string.Join(',', g.Points),
            string.Join('!', g.History.Select(r => string.Join(';', $"{r.Round}", r.Doomsayer?.ToString() ?? "-", string.Join(' ', r.Took.Zip(r.Left, (a, b) => $"{Text(a)}/{Text(b)}")), string.Join(',', r.Won), string.Join(',', r.Penalty), string.Join(',', r.Totals)))),
            .. Enumerable.Range(0, g.Seats).Select(s => {
                var v = new SealedView(g, s);
                return string.Join(';', string.Join(' ', v.Hand), string.Join(' ', v.Legal), string.Join('.', v.Options), string.Join(' ', v.Players.Select((_, q) => $"{v.HandCounts[q]}.{(v.Ready[q] ? 1 : 0)}.{v.Won[q]}.{v.Points[q]}")), string.Join('.', v.Winners));
            }),
        ]);
    }
    static string Code(SealedMove? m) => m switch { SealedMove.Predict p => $"P{string.Join('.', p.Seals)}", SealedMove.Doom => "M", SealedMove.Play p => $"p{p.Card}", SealedMove.GiveBack b => $"r{b.Seal}", SealedMove.Next => "n", _ => "nothing" };
    static SealedMove Decode(string c) => c[0] switch { 'P' => new SealedMove.Predict([.. c[1..].Split('.').Select(int.Parse)]), 'M' => new SealedMove.Doom(), 'p' => new SealedMove.Play(Card.Parse(c[1..])), 'r' => new SealedMove.GiveBack(int.Parse(c[1..])), 'n' => new SealedMove.Next(), _ => throw new FormatException(c) };

    public static bool Check(IEnumerable<string> lines) {
        var clock = Stopwatch.StartNew();
        var wrong = new List<string>();
        int games = 0, moves = 0, refused = 0;
        Parallel.ForEach(lines, line => {
            var w = line.Split(' ');
            void Bad(string what) { lock (wrong) wrong.Add($"Sealed Fate {string.Join(' ', w.Take(4))}: {what}"); }
            try {
                Interlocked.Increment(ref games);
                int n = int.Parse(w[1]), at = 4;
                uint seed = uint.Parse(w[3]);
                var g = New(n, seed, int.Parse(w[2]));
                for (int step = 0; ; step++) {
                    if (Parity.Hash(Describe(g)) != w[at++]) { Bad($"after {step} moves another table:\n  {Describe(g)}"); return; }
                    if (g.Phase == SealedPhase.GameOver) break;
                    for (; w[at][0] == 'x'; at++) {
                        var (seat, code) = (int.Parse(w[at][1..w[at].IndexOf(':')]), w[at][(w[at].IndexOf(':') + 1)..]);
                        try { g.Apply(seat, Decode(code)); Bad($"{w[at]} is allowed here, after {step} moves"); return; } catch (RuleException) { Interlocked.Increment(ref refused); }
                    }
                    if (w[at] == "n") { g = g.Apply(-1, Decode(w[at++])); continue; }
                    int turn = g.Turn!.Value;
                    var v = new SealedView(g, turn);
                    for (; w[at][0] == 'q'; at++) {
                        var parts = w[at][1..].Split(':');
                        var from = v.Sources([.. parts[0].Split('.').Select(int.Parse)]);
                        if ((from is null ? "-" : string.Join(',', from.Select(t => $"{t.Colour}<{t.From}"))) != parts[1]) { Bad($"{w[at]}: the seals come from somewhere else"); return; }
                    }
                    var bot = Code(SealedBot.Choose(v, new Rng(Rng.Mix(seed, (uint)(5000 + step))).Next));
                    if (bot != w[at]) { Bad($"after {step} moves the bot decides {bot}, not {w[at]}"); return; }
                    at++;
                    g = g.Apply(turn, Decode(w[at][0] == '=' ? w[at++][1..] : bot));
                    Interlocked.Increment(ref moves);
                }
                if (at != w.Length) Bad($"{w.Length - at} words are left");
            } catch (Exception e) { Bad(e.ToString()); }
        });
        foreach (var x in wrong.Take(8)) Console.WriteLine(x);
        Console.WriteLine($"{(wrong.Count == 0 && games > 0 ? "ok   " : "WRONG")} Sealed Fate: {games} games of the web version, {moves} moves, {refused} refused: {(wrong.Count == 0 ? "the same everywhere" : $"{wrong.Count} differences")} ({clock.Elapsed.TotalSeconds:0.0} s)");
        return wrong.Count == 0 && games > 0;
    }
}
