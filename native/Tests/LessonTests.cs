// The Jester's lessons, played through the engine: he may not ask for a move the rules don't allow, leave a wrong one
// without an answer, or name points nobody gets (test/tutorial.test.ts does the same for the web version).
using JestersGambit.Engine;

namespace JestersGambit.Tests;

static class LessonTests {
    static void That(bool ok, string what) { if (!ok) throw new InvalidOperationException(what); }
    static IEnumerable<Lesson> All_ => Lessons.All;
    static int You(Game g) => Array.FindIndex(g.Players, p => p.Id == Battle.You);

    /// <summary>Everything you could do now, also what the lesson doesn't ask for.</summary>
    static List<Move> Possible(Game g) {
        int you = You(g);
        var upTo = Enumerable.Range(0, g.Cards + 1);
        var others = Enumerable.Range(0, g.Seats).Where(s => s != you);
        IEnumerable<Move> all = g.Phase switch {
            Phase.Bidding => upTo.SelectMany(b => others.SelectMany(s => upTo.Select(t => (Move)new Move.Bid(b, new(s, t)))).Prepend(new Move.Bid(b))),
            Phase.AdjustBids => others.SelectMany(s => Enumerable.Range(-g.Cards, 2 * g.Cards + 1).Select(x => (Move)new Move.Adjust(s, x))).Prepend(new Move.SkipAdjust()),
            _ => g.Hands[you].Select(c => new Move.Play(c)),
        };
        return [.. all.Where(m => { try { g.Apply(you, m); return true; } catch (RuleException) { return false; } })];
    }
    /// <summary>Plays a lesson in every way it can go, where several moves are good, and returns how the round can end.</summary>
    static List<Game> Through(Lesson l) {
        List<Game> Go(Game g, int at) {
            if (at == l.Steps.Length) return [g];
            switch (l.Steps[at]) {
                case Step.Theirs t:
                    That(g.Turn == t.Seat, $"step {at}: it is not {g.Players[t.Seat].Name}'s turn");
                    return Go(g.Apply(t.Seat, t.Move), at + 1);
                case Step.Yours y: {
                    That(g.Turn == You(g), $"step {at}: it is not your turn");
                    var good = y.Good(g);
                    That(good.Length > 0, $"step {at}: nothing to do");
                    foreach (var m in Possible(g).Where(m => !good.Contains(m))) {
                        var says = y.Answer(m);
                        That(says.Length is > 20 and <= 150, $"step {at}: he says \"{says}\" to {m}");
                    }
                    return [.. good.SelectMany(m => Go(g.Apply(You(g), m), at + 1))];
                }
                default: return Go(g, at + 1);
            }
        }
        return Go(l.Scene.Start(), 0);
    }

    /// <summary>What everybody gets, by id, and the words the Jester has for it.</summary>
    static readonly (string Id, string Points, string Says)[] ends = [
        ("goal", "you 30, pip 20, kay -10", "30 for you. Pip said 0 and won 0, so he gets 20. Sir Kay was one off: −10."), ("follow", "you 30, pip -10, kay 40", "30 points"), ("trump", "you 30, pip -10, kay 30", "Exactly right for both of you."),
        ("specials", "you 30, pip 20, kay 40", ""), ("afterwizard", "you 20, pip 30, kay 30", "20 points"), ("notrump", "you 30, pip 20, kay 30", ""),
        ("bids", "you 40, pip -10, kay 20", "40 points"), ("trumps", "you 50, pip 20, kay 20", "3 of 3 are 50 points"), ("lowlead", "you 30, pip 20, kay -20", "30 points for you. Sir Kay won 3 instead of 1, and loses 20"),
        ("battle", "you 30, guest1 20, boss -10, guest2 20", "30 points for you: he loses 30. He missed by one, and that costs him 10 more"),
        ("halfblind", "you 30, pip 20, kay -10", "30 for you, and −10 for Sir Kay"), ("sidebets", "you 40, pip 10, kay -10", "30 for your bid and 10 for your bet: 40!"), ("sword", "you 50, pip 20, kay -10", "3 of 3: 50 points! Sir Kay ended at 1 and won nothing: −10."),
        ("chaos", "you 50, pip 30, kay 10", "50 points! 30 because Pip won the 1 that YOU had bid, and 20 because you won the 0"), ("teams", "you 30, pip 20, ada 30, kay -10", "30 for you and 30 for Ada make 60 for Team A. Team B has 20 − 10 = 10."),
        ("wheel", "you 60, pip 40, kay -20", "1 of 1 is 30, and twice that is 60! Sir Kay was one off: −20"), ("stacked", "you 40, pip 20, kay -10", "2 of 2 are 40 points!"), ("big", "you 30, pip 20, kay 20, ada -10, gus 20, wanda 30, ivo 20", "30 points for you."),
    ];

    public static readonly (string Name, Action Run)[] All = [
        ("lessons: seven for the tutorial, three for playing well, the first battle, one for each additional mode, those of Sealed Fate are by themselves", () => {
            That(Lessons.Base.Count == 7 && Lessons.Base[^1].Free, "the seven");
            That(Lessons.Tricks.Count == 3 && Lessons.Battle.Boss == "goblin" && Lessons.Tricks.Append(Lessons.Battle).All(l => l.Mode is null && Lessons.After(l) is null), "those that stand alone");
            That(string.Join(' ', Lessons.Modes.Select(l => l.Mode)) == "halfblind sidebets sword chaos teams wheel stacked big", "the modes");
            That(All_.Select(l => l.Id).Distinct().Count() == All_.Count(), "what is done is kept by id");
            That(Lessons.After(Lessons.Base[0]) == Lessons.Base[1] && Lessons.After(Lessons.Base[^1]) is null && Lessons.Modes.All(l => Lessons.After(l) is null), "what follows");
        }),
        .. All_.Select(l => ($"lesson \"{l.Title}\": every move is allowed, every other one gets an answer, and the points are what he says", (Action)(() => {
            var games = Through(l);
            if (l.Free) { That(games is [{ Phase: Phase.Bidding }], "you may bid"); return; }
            var (_, points, says) = ends.First(e => e.Id == l.Id);
            foreach (var g in games) {
                That(g.Phase == Phase.RoundOver, "the round is over");
                var got = string.Join(", ", points.Split(", ").Select(p => p.Split(' ')[0]).Select(id => $"{id} {g.History[^1].Delta[Array.FindIndex(g.Players, p => p.Id == id)]}"));
                That(got == points, $"{got} instead of {points}");
            }
            That(l.Steps[^1] is Step.Say, "it ends with a word and a button");
            That(l.Steps.Skip(l.Steps.Length - 2).Any(s => s is Step.Say x && x.Text.Contains(says)), $"he doesn't say \"{says}\"");
        }))),
        ("lessons: what the results are made of, where he explains it", () => {
            RoundResult Of(string id) => Through(Lessons.ById(id))[0].History[^1];
            That(Of("chaos").Chaos is [(30, 20), (0, 30), (20, -10)], "chaos");
            That(Of("sidebets").SideBets is [{ Points: 10 }, { Points: -10 }, null], "side bets");
            That(Of("sword") is { OriginalBids: [2, 0, 2], Bids: [3, 0, 1] }, "the sword");
        }),
        ("lessons: every scene is one the game could have dealt", () => {
            foreach (var l in All_) {
                var g = Game.Start(l.Scene.Players, l.Scene.Config, 1);
                while (g.Cards < l.Scene.Hands[0].Length) g = Skip(g);
                That(l.Scene.Hands.All(h => h.Length == g.Cards), $"{l.Id}: as many cards for everybody");
                bool blind = l.Scene.Config.Has(Mods.HalfBlind) || l.Scene.Wild == Wild.HalfBlind;
                for (int s = 0; s < g.Seats; s++) That(l.Scene.Hidden[s].Length == (blind ? Math.Min(Game.HalfBlindMax, g.Round / 2) : 0) && l.Scene.Hidden[s].All(l.Scene.Hands[s].Contains), $"{l.Id}: hidden cards");
                That(l.Scene.Wild is not null == (l.Scene.Config.Has(Mods.Wheel) && g.Round > 1), $"{l.Id}: the wheel turns from round 2");
            }
            // To the next round, however it goes.
            static Game Skip(Game g) {
                while (g.Phase != Phase.RoundOver) g = g.Apply(g.Turn!.Value, g.Phase switch { Phase.Bidding => new Move.Bid(0), Phase.AdjustBids => new Move.SkipAdjust(), _ => new Move.Play(g.LegalCards(g.Turn.Value)[0]) });
                return g.Apply(-1, new Move.Next());
            }
        }),
        ("lessons: he has something to say in every situation of your own round", () => {
            var start = Lessons.Base[^1].Scene.Start();
            for (int bid = 0; bid <= 5; bid++) for (uint seed = 0; seed < 8; seed++) {
                var g = start;
                var dice = new Rng(seed);
                for (; ; ) {
                    var says = Lessons.Advice(g, 0);
                    That(says.Length is > 20 and <= 185 && !says.Contains('{') && !says.Contains('}'), says);
                    if (g.Turn is not { } turn) { That(says.StartsWith(g.Won[0] == bid ? $"Exactly {bid}!" : $"You said {bid} and won {g.Won[0]}."), says); break; }
                    g = g.Apply(turn, turn == 0 && g.Phase == Phase.Bidding ? new Move.Bid(bid) : Bot.Choose(new View(g, turn), Level.Medium, dice.Next)!);
                }
            }
        }),
    ];
}
