// Free play, the story's battles and Sealed Fate go on after the program was closed (savegame.test.ts): whatever is saved leads
// to the same table, and what doesn't is not offered. The pages and the buttons: robot.txt.
using System.Diagnostics;
using System.Text.Json.Nodes;
using JestersGambit.Engine;

namespace JestersGambit.Tests;

static class KeptTests {
    public static readonly (string, Action)[] All = [
        ("kept games: free play with every rule and in every phase, up to twelve players", Free), ("kept games: a tie at the end, at every toss of the coin", Tie), ("kept games: the ten bosses, and a drawn battle", Battles), ("kept games: Sealed Fate for three, four and five", Sealed),
        ("kept games: closed after every move or never, it comes to the same end", SameEnd), ("kept games: damaged ones, and those of other rules, are not offered", Damaged), ("kept games: a finished one is not offered, and only a move of yours is worth a question", Offered),
        ("kept games: a game counts once in the statistics, however often it was closed", Counted), ("kept games: quick enough for a table", Quick),
    ];
    static void That(bool ok, string what) { if (!ok) throw new InvalidOperationException(what); }
    static Player[] Seats(int n) => [.. Enumerable.Range(0, n).Select(i => i == 1 ? new Player(Battle.You, "Zoë \"the\" Fool") : new Player($"bot{(i == 0 ? 1 : i)}", $"Bot {i}", true))];
    static FreeGame Game(Setup s, Level level = Level.Easy, uint seed = 7) => new(Seats(s.Players), [.. Enumerable.Repeat(level, s.Players)], s.Build(), seed);
    static StoryBattle Fight(string boss, Difficulty level, uint seed = 11) => new(boss, level, "You", 2, seed);
    static Setup Rounds(int players, int rounds, Mods mods = 0) => new() { Players = players, Rounds = rounds, Mods = mods };
    /// <summary>An easy bot in every seat: enough to see what is saved.</summary>
    static Move Easy(Game g, int step) => Bot.Choose(new View(g, g.Turn!.Value), Level.Easy, new Rng((uint)step).Next)!;
    static SealedMove Easy(SealedGame g, int step) {
        var v = new SealedView(g, g.Turn!.Value);
        return v.Phase == SealedPhase.Playing ? new SealedMove.Play(v.Legal[step % v.Legal.Count]) : SealedBot.Choose(v, new Rng((uint)step).Next)!;
    }
    static Kept<Game, Move>? Read(Kept<Game, Move> k) => k.From is FreeGame ? FreeGame.Read(k.Write()) : StoryBattle.Read(k.Write());
    static string Text(Kept<Game, Move> k) => $"{k.Id}|{Parity.Describe(k.State, k.From is StoryBattle b ? b.Stands(k.State) : null)}|{string.Join(',', k.State.Players.Select(p => $"{p}"))}";
    static string Text(Kept<SealedGame, SealedMove> k) {
        var g = k.State;
        static string Of(Seals? s) => s is null ? "-" : $"{string.Join(' ', s.Colours)}+{s.White}+{s.Black}";
        return $"{k.Id}|{g.Phase}|{g.Round}|{g.Turn}|{string.Join('/', g.Hands.Select(h => string.Join(' ', h)))}|{string.Join(' ', g.Table)}|{string.Join(',', g.Seals.Select(Of))}|{string.Join(',', g.Took.Select(Of))}|{g.BlackLeft}|{string.Join(',', g.Points)}|{string.Join(',', g.Options)}|{g.History.Count}|{g.LastTrick?.Winner}|{string.Join(',', g.Players.Select(p => $"{p}"))}";
    }
    /// <summary>Plays it to its end. In every phase, and now and then in between, it is saved and read again. Returns the phases.</summary>
    static HashSet<string> Play(Origin<Game, Move> from, bool check = true) {
        var k = Kept<Game, Move>.Begin(from, "test");
        var seen = new HashSet<string>();
        for (int step = 0; ; step++) {
            That(step < 2500, "the game does not end");
            bool first = seen.Add($"{k.State.Phase}{(from is StoryBattle b && k.State.Phase == Phase.Duel && b.Stands(k.State).Draw ? " drawn" : "")}");
            if (k.Over) return seen;
            if (check && (first || step % 60 == 0)) { var again = Read(k); That(again is not null && Text(again) == Text(k), $"{k.State.Phase} in round {k.State.Round} is another table"); }
            k = k.State.Turn is { } seat ? k.After(seat, Easy(k.State, step)) : k.After(-1, null);
        }
    }

    static void Free() {
        That(Play(Game(Rounds(4, 6))).SetEquals(["Bidding", "Playing", "RoundOver", "GameOver"]), "the phases of a plain game");
        That(Enumerable.Range(0, 20).Any(s => Play(Game(Rounds(3, 5) with { TrumpRule = TrumpRule.Standard }, seed: (uint)s), s < 4).Contains("ChooseTrump")), "nobody chose trump");
        foreach (var m in Enum.GetValues<Mods>().Where(m => m is not (Mods.None or Mods.Teams or Mods.DoubleEdgeOnce))) {
            var seen = Play(Game(Rounds(3, 5, m)));
            That(m != Mods.DoubleEdge || seen.Contains("AdjustBids"), "nobody swung the sword");
        }
        Play(Game(Rounds(6, 4, Mods.Teams | Mods.HalfBlind | Mods.SideBets | Mods.DoubleEdge | Mods.DoubleEdgeOnce) with { Extra = [Suit.White, Suit.Black], CardsPerColour = 9, FirstDealer = 3 }));
        Play(Game(Rounds(5, 4, Mods.Wheel) with { MayTrump = false, ColourAfterWizard = false, ForbidEvenBids = true, Wizards = 6 }));
        Play(Game(new() { Players = 4, Hands = [3, 1, 5] }));
        for (int n = 7; n <= 12; n++) {
            Play(Game(Rounds(n, 3, n % 2 == 0 ? Mods.Teams | Mods.Wheel : Mods.Chaos)));
            foreach (int decks in (int[])[2, 3]) Play(Game(Rounds(n, 3, Mods.Stacked | (decks == 2 ? Mods.SideBets : 0)) with { Decks = decks }));
        }
        foreach (var preset in (string[])["balanced", "proportional", "conservative"]) Play(Game(Rounds(12, 2) with { Preset = preset }));
    }
    static void Tie() {
        int tie = Enumerable.Range(0, 300).First(s => Play(Game(Rounds(3, 1), seed: (uint)s), false).Contains("Duel"));
        That(Play(Game(Rounds(3, 1), seed: (uint)tie)).Contains("Duel"), "the tie is gone");
        var k = Until(Kept<Game, Move>.Begin(Game(Rounds(3, 1), seed: (uint)tie), "test"), x => x.State.Phase == Phase.Duel);
        while (!k.Over) { That(Text(Read(k)!) == Text(k), $"after {k.State.Duel!.Tosses.Length} tosses"); k = k.After(k.State.Turn!.Value, new Move.Call(CoinSide.Cap)); }
    }
    static Kept<Game, Move> Until(Kept<Game, Move> k, Func<Kept<Game, Move>, bool> stop) { for (int i = 0; !stop(k); i++) { That(i < 2500 && !k.Over, "it never comes to that"); k = k.State.Turn is { } seat ? k.After(seat, Easy(k.State, i)) : k.After(-1, null); } return k; }

    static void Battles() {
        for (int i = 0; i < Bosses.All.Count; i++) That(Play(Fight(Bosses.All[i].Id, (Difficulty)(i % 4))).Contains("RoundOver"), Bosses.All[i].Id);
        var drawn = Enumerable.Range(0, 600).Select(s => Fight("goblin", Difficulty.Challenge, (uint)s)).FirstOrDefault(f => Play(f, false).Contains("Duel drawn"));
        That(drawn is not null, "none of them was a draw");
        That(Play(drawn!).Contains("Duel drawn"), "the draw is gone");
        var k = Until(Kept<Game, Move>.Begin(drawn!, "test"), x => drawn!.Stands(x.State).Draw);
        That(drawn!.Stands(k.State) is { Draw: true, Won: null } && k.State.Duel!.Players.Select(s => k.State.Players[s].Id).Order().SequenceEqual([Battle.TheBoss, Battle.You]), "the two of you toss for it");
        while (!k.Over) k = k.After(k.State.Turn!.Value, new Move.Call(CoinSide.Crown));
        That(drawn.Stands(k.State).Won == (k.State.Players[k.State.Duel!.Winner!.Value].Id == Battle.You), "whoever wins the toss wins the battle");
        That(Read(k) is null, "a finished battle is offered");
    }

    static void Sealed() {
        for (int n = 3; n <= 5; n++) {
            var k = Kept<SealedGame, SealedMove>.Begin(new SealedFate(Seats(n), SealedConfig.For(n, n == 4 ? SealedConfig.Low : SealedConfig.Standard), 5), "test");
            var seen = new HashSet<SealedPhase>();
            for (int step = 0; !k.Over; step++) {
                That(step < 2500, "the game does not end");
                if (seen.Add(k.State.Phase) || step % 40 == 0) { var again = SealedFate.Read(k.Write()); That(again is not null && Text(again) == Text(k), $"{k.State.Phase} in round {k.State.Round} is another table"); }
                k = k.State.Turn is { } seat ? k.After(seat, Easy(k.State, step)) : k.After(-1, null);
            }
            That(seen.SetEquals([SealedPhase.Predict, SealedPhase.Playing, SealedPhase.GiveBack, SealedPhase.RoundOver]), $"{n} players: {string.Join(' ', seen)}");
            That(SealedFate.Read(k.Write()) is null, "a finished game is offered");
        }
    }

    /// <summary>The bots think for themselves here, at every strength, and you play whatever is allowed.</summary>
    static void SameEnd() {
        string End(Origin<Game, Move> from, bool closed) {
            var k = Kept<Game, Move>.Begin(from, "mg1-7");
            for (int step = 0; !k.Over && step < 400; step++) {
                if (closed) k = Read(k) ?? throw new InvalidOperationException($"step {step} is not offered");
                k = k.State.Turn is not { } seat ? k.After(-1, null) : k.After(seat, k.State.Players[seat].Id == Battle.You ? Easy(k.State, step) : k.Bot()!);
            }
            That(k.Over, "it is not over");
            return $"{Text(k)}|{k.Write()}";
        }
        Origin<Game, Move>[] games = [Game(Rounds(4, 3)), Game(Rounds(4, 3), Level.Medium), Game(Rounds(3, 3), Level.Hard), Game(Rounds(4, 4, Mods.Wheel | Mods.SideBets), Level.Medium), Game(Rounds(8, 2, Mods.Stacked)), Fight("goblin", Difficulty.Easy), Fight("sphinx", Difficulty.Hard), Fight("lich", Difficulty.Medium)];
        Parallel.ForEach(games, g => That(End(g, false) == End(g, true), $"{g}: another end"));
        string Seal(bool closed) {
            var k = Kept<SealedGame, SealedMove>.Begin(new SealedFate(Seats(3), SealedConfig.For(3) with { Rounds = 2 }, 5), "mg1-8");
            for (int step = 0; !k.Over; step++) {
                if (closed) k = SealedFate.Read(k.Write()) ?? throw new InvalidOperationException($"step {step} is not offered");
                k = k.State.Turn is not { } seat ? k.After(-1, null) : k.After(seat, seat == 1 ? Easy(k.State, step) : k.Bot()!);
            }
            return $"{Text(k)}|{k.Write()}";
        }
        That(Seal(false) == Seal(true), "Sealed Fate: another end");
    }

    static readonly (string Name, Func<string?, object?> Read, string Good)[] kinds = Kinds();
    static (string, Func<string?, object?>, string)[] Kinds() {
        var (free, battle) = (Kept<Game, Move>.Begin(Game(Rounds(4, 6, Mods.SideBets)), "a"), Kept<Game, Move>.Begin(Fight("goblin", Difficulty.Easy), "b"));
        var fate = Kept<SealedGame, SealedMove>.Begin(new SealedFate(Seats(3), SealedConfig.For(3), 5), "c");
        for (int i = 0; i < 40; i++) fate = fate.After(fate.State.Turn!.Value, Easy(fate.State, i));
        return [("free play", FreeGame.Read, Until(free, k => k.State.Round == 3).Write()), ("a battle", StoryBattle.Read, Until(battle, k => k.State.Round == 2).Write()), ("Sealed Fate", SealedFate.Read, fate.Write())];
    }
    /// <summary>As the program sums it up: a FNV-1a of the name it is kept under and all of the text, mixed once more.</summary>
    static string Summed(string key, JsonObject o) {
        o.Remove("sum");
        var text = o.ToJsonString();
        uint h = 0x811c9dc5;
        foreach (char c in $"{key} {text}") h = unchecked((h ^ c) * 0x01000193);
        return $"{text[..^1]},\"sum\":{Rng.Mix(h, 0)}}}";
    }
    static void Damaged() {
        var dice = new Rng(8);
        int Roll(int n) => (int)(dice.Next() * n);
        foreach (var (name, read, good) in kinds) {
            That(read(good) is not null, $"{name}: the good one");
            for (int i = 0; i < 1500; i++) {
                int at = Roll(good.Length);
                var bad = Roll(4) switch { 0 => good[..at], 1 => good.Remove(at, 1), 2 => good.Insert(at, $"{"0,\" }[{x"[Roll(8)]}"), _ => good[..at] + (char)(good[at] ^ 1 + Roll(30)) + good[(at + 1)..] };
                if (bad != good) That(read(bad) is null, $"{name}, damaged: {bad}");
            }
            foreach (var bad in (string?[])[null, "", " ", "null", "5", "[]", "{}", "\"x\"", "{\"from\":{},\"moves\":\"\",\"sum\":1}", new('[', 100_000)]) That(read(bad) is null, $"{name}: {bad?[..Math.Min(bad.Length, 40)]}");
            foreach (var other in kinds) if (other.Name != name) That(other.Read(good) is null, $"{name} is no {other.Name}");
        }
        // The sum is right in all of these, so it is the rules that say no.
        var (key, raw) = (FreeGame.Store, kinds[0].Good);
        JsonObject Of() => JsonNode.Parse(raw)!.AsObject();
        That(FreeGame.Read(Summed(key, Of())) is not null, "the sum of the test is another one");
        (string, Action<JsonObject>)[] changes = [
            ("other rules", o => o["rules"] = (long)o["rules"]! ^ 1), ("another table", o => o["table"] = (long)o["table"]! ^ 1), ("another seed", o => o["from"]!["seed"] = 8), ("one round less", o => o["from"]!["rounds"] = 5), ("a rule from the future", o => o["from"]!["doubleTrump"] = true),
            ("a part from the future", o => o["undone"] = 1), ("a mode from the future", o => o["from"]!["mods"] = 1 << 20), ("a card nobody has", o => o["moves"] = $"{o["moves"]} Z9"), ("a move from the future", o => o["moves"] = $"{o["moves"]} v1"), ("a bid of a million", o => o["moves"] = "b1000000"),
            ("too few levels", o => o["from"]!["levels"] = "e"), ("nobody there", o => o["from"]!["players"] = new JsonArray()), ("a deck without cards", o => o["from"]!["ranks"] = 0), ("no moves at all", o => o.Remove("moves")),
        ];
        foreach (var (what, change) in changes) { var o = Of(); change(o); That(FreeGame.Read(Summed(key, o)) is null, what); }
        var gone = JsonNode.Parse(kinds[1].Good)!.AsObject();
        gone["from"]!["boss"] = "nobody";
        That(StoryBattle.Read(Summed(StoryBattle.Store, gone)) is null, "a boss that isn't there");
    }

    static void Offered() {
        foreach (var from in (Origin<Game, Move>[])[Game(Rounds(4, 2) with { FirstDealer = 1 }), Fight("goblin", Difficulty.Medium)]) {
            var k = Kept<Game, Move>.Begin(from, "x");
            That(k.Fresh && !k.Begun && Read(k) is { Fresh: true }, "a new game is there, and nothing would be lost");
            k = Until(k, x => x.State.Players[x.State.Turn!.Value].Id == Battle.You);
            That(!k.Begun && !Read(k)!.Fresh, "only the bots have bid");
            k = k.After(k.State.Turn!.Value, new Move.Bid(0));
            That(k.Begun && Read(k)!.Begun, "you have bid");
            Func<Kept<Game, Move>, bool> over = x => x.Over;
            for (int i = 0; !k.Over; i++) { That(Read(k) is not null, "it is still on"); k = k.State.Turn is { } seat ? k.After(seat, Easy(k.State, i)) : k.After(-1, null); }
            That(Read(k) is null, "a finished game is offered");
        }
        var fate = Kept<SealedGame, SealedMove>.Begin(new SealedFate(Seats(3), SealedConfig.For(3), 5), "x");
        That(!fate.Begun, "nobody has predicted");
        while (!fate.Begun) fate = fate.After(fate.State.Turn!.Value, new SealedMove.Predict(0, 0, 0, 0, 0));
        That(fate.State.Took[1] is not null && SealedFate.Read(fate.Write())!.Begun, "you have predicted");
        That(Kept<Game, Move>.Begin(Game(Rounds(3, 1)), "p").After(1, new Move.Bid(0)) is { Begun: true }, "you begin");
        try { Kept<Game, Move>.Begin(Game(Rounds(3, 1)), "p").After(0, new Move.Bid(0)); throw new Exception("somebody bid out of turn"); } catch (RuleException) { }
    }

    static void Counted() {
        string Played(int close) {
            var k = Kept<Game, Move>.Begin(Game(Rounds(4, 4)), "mg2-1");
            var text = (string?)null;
            for (int step = 0; ; step++) {
                // A new table counts all of its game again, as the one before it did.
                var stats = Stats.Read(text);
                text = stats.Count(new(k.Id, Opponents.Bots, 1, Battle.You, k.State.Config.Mods, k.State.History, k.Over ? k.State.Winner == 1 : null)).Text(text);
                if (k.Over) return text;
                if (close > 0 && step % close == 0) k = Read(k)!;
                k = k.State.Turn is { } seat ? k.After(seat, Easy(k.State, step)) : k.After(-1, null);
            }
        }
        var never = Played(0);
        foreach (int close in (int[])[1, 7]) That(Played(close) == never, $"closed after every {close} moves:\n{Played(close)}\n{never}");
    }

    static void Quick() {
        var k = Kept<Game, Move>.Begin(Game(new Setup { Players = 12, Mods = Mods.Wheel | Mods.SideBets }), "x");
        int moves = 0;
        for (; !k.Over; moves++) k = k.State.Turn is { } seat ? k.After(seat, Easy(k.State, moves)) : k.After(-1, null);
        k = Kept<Game, Move>.Begin(k.From, "x");
        for (int i = 0; i < moves - 1; i++) k = k.State.Turn is { } seat ? k.After(seat, Easy(k.State, i)) : k.After(-1, null);
        k.Write();
        var clock = Stopwatch.StartNew();
        for (int i = 0; i < 20; i++) k.Write();
        double write = clock.Elapsed.TotalMilliseconds / 20;
        clock.Restart();
        That(Read(k) is not null, "it is not offered");
        double read = clock.Elapsed.TotalMilliseconds;
        Console.WriteLine($"      a game of {moves} moves: written in {write:0.00} ms, read and played again in {read:0} ms");
        // Far more than it takes: for a slow computer that has other things to do.
        That(write < 20 && read < 2000, "that is too slow");
    }
}
