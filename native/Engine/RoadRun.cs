// A run on the Road, and how it is kept (apps/web/src/road.ts). As in the daily deal, what is saved is not the table but where
// it comes from: the run's seed, which gives the cards, the bots' dice, the coin and what you may choose from, and your moves
// in the fight that is on. Played again they lead to the same table, so nothing can be undone by closing the program.
// The save is the browser version's, key by key, so that both desktop programs go on with the same run.
using System.Text;
using System.Text.Json;

namespace JestersGambit.Engine;

/// <summary>Bosses first, then the damage you did on the way.</summary>
public readonly record struct RoadScore(int Bosses, long Damage) {
    public bool Better(RoadScore? than) => than is not { } b || Bosses > b.Bosses || (Bosses == b.Bosses && Damage > b.Damage);
    /// <summary>"3 of 9 bosses, 412 damage"</summary>
    public string Text(Difficulty level) => $"{Bosses} of {Road.Plan(level).Bosses} bosses, {Damage} damage";
}
/// <summary>A move in a fight as it is saved: one of the card game, "power" (something you carry), "coin", "hourglass", or "take" (you leave it at that).</summary>
public sealed record RoadMove(string Type) {
    public int? Bid { get; init; }
    public (string Target, int Tricks)? Side { get; init; }
    public string? CardId { get; init; }
    /// <summary>The coin's side, a player, a colour, a keepsake.</summary>
    public string? CoinSide { get; init; }
    public string? Target { get; init; }
    public int? Delta { get; init; }
    public string? Suit { get; init; }
    public string? Id { get; init; }

    public static RoadMove Of(Move m, Player[] players) => m switch {
        Move.ChooseTrump x => new("chooseTrump") { Suit = Name(x.Suit) }, Move.Bid x => new("bid") { Bid = x.Tricks, Side = x.Side is { } s ? (players[s.Target].Id, s.Tricks) : null },
        Move.Play x => new("play") { CardId = x.Card.Id }, Move.Call x => new("callCoin") { CoinSide = x.Side == Engine.CoinSide.Crown ? "crown" : "cap" },
        Move.Adjust x => new("adjustBid") { Target = players[x.Target].Id, Delta = x.Delta }, Move.SkipAdjust => new("skipAdjust"), _ => throw new ArgumentException("that is not your move"),
    };
    public static RoadMove Power(string id, PowerChoice c, Player[] players) => new("power") { Id = id, Target = c.Target is { } t ? players[t].Id : null, CardId = c.CardId, Delta = c.Delta == 0 ? null : c.Delta, Suit = c.Suit is { } s ? Name(s) : null };
    static string Name(Suit s) => s.ToString().ToLowerInvariant();
    static Suit? SuitOf(string? s) => Enum.TryParse<Suit>(s, true, out var x) && Enum.IsDefined(x) ? x : null;
    static int SeatOf(Game g, string? id) => Array.FindIndex(g.Players, p => p.Id == id);
    /// <summary>As a move of the card game at this table; null if it can't be one.</summary>
    internal Move? In(Game g) => Type switch {
        "chooseTrump" => SuitOf(Suit) is { } s ? new Move.ChooseTrump(s) : null,
        "bid" => Bid is { } b ? new Move.Bid(b, Side is { } x ? new(SeatOf(g, x.Target), x.Tricks) : null) : null,
        "play" => g.Hands[0].FindIndex(c => c.Id == CardId) is >= 0 and var i ? new Move.Play(g.Hands[0][i]) : null,
        "callCoin" => CoinSide switch { "crown" => new Move.Call(Engine.CoinSide.Crown), "cap" => new Move.Call(Engine.CoinSide.Cap), _ => null },
        "adjustBid" => new Move.Adjust(SeatOf(g, Target), Delta ?? 0), "skipAdjust" => new Move.SkipAdjust(), _ => null,
    };
    internal PowerChoice Choice(Game g) => new(SeatOf(g, Target) is >= 0 and var t ? t : null, CardId, Delta ?? 0, SuitOf(Suit));
}
/// <summary>`At`: how many steps (yours, the bots', the dealer's) were made before it.</summary>
public readonly record struct RoadStep(long At, RoadMove Move);

/// <summary>`Began`: when; a later run has a higher number, always. `Kit`: what you carry, in the order you found it. `Picked`: how often you have chosen, once before every fight. `Life`, `Beads`, `Burnt`: as you come to the next fight, or came to the one that is on. `Moves`, `Steps`: the fight that is on.</summary>
public sealed record Run(long Began, Difficulty Level, uint Seed, RoadScore Score, string[] Kit, int Picked, int Life, int Beads, int Burnt, RoadStep[] Moves, long Steps) {
    /// <summary>Has anything happened yet that would be lost?</summary>
    public bool Begun => Picked > 0;
    public int Bosses => Score.Bosses;
    /// <summary>Before every fight there is something to choose, before the first one too.</summary>
    public bool Choosing => Picked <= Bosses;
    public string[] Offer => Road.Offer(Seed, Bosses, Kit);
    public string[] Order => Road.Order(Seed, Level);
    /// <summary>The boss that is next, as it stands there.</summary>
    public Boss? Boss => Order is var all && Bosses < all.Length ? Road.BossAt(all[Bosses], Bosses, Kit, Level) : null;
    /// <summary>You take one of the three, or (null) rest instead.</summary>
    public Run Choose(string? what) {
        if (!Choosing || (what is not null && !Offer.Contains(what))) return this;
        string[] kit = what is null ? Kit : [.. Kit, what];
        int more = what is null ? Road.Rest : Road.LifeWith(kit) - Road.LifeWith(Kit);
        return this with { Kit = kit, Picked = Picked + 1, Life = Math.Min(Road.LifeWith(kit), Life + more) };
    }
    internal uint FightSeed => Rng.Mix(Seed, (uint)Bosses);
    /// <summary>For the statistics: the same fight after the program was closed.</summary>
    public string FightId => $"road-{Began}-{Bosses}";
}

/// <summary>The fight that is on. `Drawn`: it was a draw, and you and the boss toss the coin for it. `Used`: what has been used, and in which round. `Spied`: whose cards the Spyglass shows.</summary>
public sealed record RoadFight(Run Run, Boss Boss, Game Game, bool Drawn, RoadRound[] Rounds, (string Id, int Round)[] Used, int? Spied) {
    public static RoadFight New(Run run, string yourName) {
        var boss = run.Boss!;
        return new(run with { Moves = [], Steps = 0 }, boss, Game.RoadFight(boss, Engine.Battle.Players(boss, yourName), run.FightSeed, run.Kit), false, [], [], null);
    }
    RoadBattle? battle;
    public RoadBattle Battle => battle ??= After(Rounds);
    RoadBattle After(RoadRound[] rounds) => new(Boss, new(Run.Life, Run.Beads, Run.Burnt, Run.Bosses, Run.FightSeed), Run.Kit, Game.Players, rounds, Drawn && Game.Duel?.Winner is { } w ? w == 0 : null);
    public View View => Game.RoadView(Run.Kit, Spied);

    /// <summary>An example of a fight (Showcases.cs): with exactly these cards, and somebody else moves as it says.</summary>
    public static RoadFight Scene(Run run, Game game) => New(run, game.Players[0].Name) with { battle = null, Game = game };
    public RoadFight Theirs(int seat, Move move) => Step(Game.Apply(seat, move).HandsMoved(Run.Kit));
    /// <summary>The fight with this as its table now.</summary>
    RoadFight Step(Game game) => this with {
        battle = null, Game = game, Run = Run with { Steps = Run.Steps + 1 },
        // A round has just ended: what its keepsakes need to know is on the table now, and gone with the next deal.
        Rounds = !Drawn && game.History.Count > Rounds.Length ? [.. Rounds, new(game.History[^1], game.Tricks)] : Rounds,
    };
    /// <summary>The place in the game (turnKey in shared-types, letter by letter), for the bots' dice.</summary>
    static string Place(Game g) {
        var phase = g.Phase switch { Phase.ChooseTrump => "chooseTrump", Phase.Bidding => "bidding", Phase.AdjustBids => "adjustBids", Phase.Playing => "playing", Phase.RoundOver => "roundOver", Phase.Duel => "duel", _ => "gameOver" };
        return $"{g.Round}|{phase}|{(g.Turn is { } t ? g.Players[t].Id : "null")}|{g.Tricks.Count}|{g.Table.Count}|{(g.Duel is { } d ? $"{d.Tosses.Length}" : "")}|{g.AdjustIndex}";
    }
    /// <summary>The next step if it isn't yours: a bot's move, the next deal, or the coin after a draw. Null when it is your turn or the fight is over.</summary>
    public RoadFight? Next() {
        if (Battle.Won is not null || Battle.LastChance) return null;
        if (Battle.Draw && !Drawn) return Step(Engine.Battle.Toss(Game)) with { Drawn = true };
        if (Game.Turn == 0) return null;
        try {
            if (Game.Turn is not { } seat) return Step(Game.RoadNext(Boss, Run.Kit, Battle.Risen));
            var (level, persona) = Engine.Battle.BotFor(Boss, Game.Players[seat].Id);
            // Dice from the run and the place in the fight: it makes no difference how often a bot is asked.
            uint seed = Run.Seed;
            foreach (char c in $"{Run.Bosses} {Place(Game)}") seed = Rng.Mix(seed, c);
            return Bot.Choose(new View(Game, seat), level, new Rng(seed).Next, persona) is { } move ? Theirs(seat, move) : null;
        } catch (RuleException) { return null; }
    }
    /// <summary>The keepsake that sleeps in this round, if the boss sings.</summary>
    public string? Sleeping => Road.Asleep(Boss, Run.FightSeed, Game.Round, Run.Kit);
    /// <summary>How often you can still use it in this round, or in this fight: once for every one you have.</summary>
    public int UsesLeft(string id) => Road.Many(Run.Kit, id) - Used.Count(u => u.Id == id && (Road.Of(id).Per == "fight" || u.Round == Game.Round));
    public bool CanUse(string id) => id switch { "coin" => Battle.MayToss, "hourglass" => Battle.MayUndo, _ => UsesLeft(id) > 0 && Battle.Won is null && Game.PowerFits(id) };

    /// <summary>Your move. Throws a RuleException if it isn't allowed.</summary>
    public RoadFight Mine(RoadMove move) {
        RoadFight next;
        switch (move.Type) {
            case "power": {
                if (move.Id is not { } id || !Road.Knows(id) || !CanUse(id)) throw new RuleException("that can't be used now");
                var choice = move.Choice(Game);
                var game = Game.Use(id, choice, Run.Kit, Used.Count(u => u.Id == id && u.Round == Game.Round)) ?? throw new RuleException("that can't be done");
                next = Step(game) with { Used = [.. Used, (id, game.Round)] };
                if (id == "spyglass") next = next with { Spied = choice.Target };
                break;
            }
            case "coin" or "hourglass" or "take": {
                if (!(move.Type switch { "take" => Battle.LastChance, "coin" => Battle.MayToss, _ => Battle.MayUndo })) throw new RuleException("that can't be used now");
                var last = Rounds[^1];
                last = move.Type switch { "coin" => last with { Doubled = Road.Doubles(Run.FightSeed, last.Result.Round) }, "hourglass" => last with { Undone = true }, _ => last with { Taken = true } };
                next = Step(Game) with { Rounds = [.. Rounds[..^1], last] };
                if (move.Type == "hourglass") next = next with { Used = [.. Used, ("hourglass", Game.Round)] };
                break;
            }
            default: next = Step(Game.Apply(0, move.In(Game) ?? throw new RuleException("that is not possible here")).HandsMoved(Run.Kit)); break;
        }
        return next with { battle = null, Run = next.Run with { Moves = [.. Run.Moves, new(Run.Steps, move)] } };
    }
    /// <summary>What is left of your life if the coin says nothing, if you keep what you got, and if it says double.</summary>
    public (int Hurt, int Nothing, int Keep, int Double) AtStake() {
        int You(RoadRound last) => After([.. Rounds[..^1], last]).You;
        var now = Rounds[^1];
        return (Battle.Blows[^1].ToYou, You(now with { Doubled = false }), You(now), You(now with { Doubled = true }));
    }
    /// <summary>The fight as it was left. If something in it was damaged, it goes on from the last move that makes sense.</summary>
    public static RoadFight Open(Run run, string yourName) {
        var f = New(run, yourName);
        while (f.Run.Moves.Length < run.Moves.Length || f.Run.Steps < run.Steps) {
            if (f.Run.Moves.Length < run.Moves.Length && run.Moves[f.Run.Moves.Length] is var mine && mine.At <= f.Run.Steps) {
                try { f = f.Mine(mine.Move); } catch (RuleException) { break; }
                continue;
            }
            if (f.Next() is not { } next) break;
            f = next;
        }
        return f;
    }
    /// <summary>The score with this fight in it. What the coin and the hourglass did to a round comes as a blow of its own; a round that never happened hurt nobody.</summary>
    public RoadScore Score {
        get {
            int[] undone = [.. Battle.Blows.Where(b => b.After == Afterwards.Undone).Select(b => b.Round)];
            return new(Run.Bosses + (Battle.Won == true ? 1 : 0), Run.Score.Damage + Battle.Blows.Sum(b => undone.Contains(b.Round) ? 0 : b.ToBoss));
        }
    }
    /// <summary>What the last round did in the end, with what the coin made of it. `Fierce`: every blow counted one and a half times.</summary>
    public (int ToBoss, int ToYou, int Mended, int Healed, Deed[] Deeds, bool Fierce) LastRound() {
        var blows = Battle.Blows;
        int round = blows[^1].Round;
        RoadBlow[] now = [.. blows.Where(b => b.Round == round)], before = [.. blows.Where(b => b.Round < round)];
        bool risen = before.Any(b => b.Rose && !before.Any(x => x.Round == b.Round && x.After == Afterwards.Undone));
        var after = now[^1].After;
        if (after == Afterwards.Undone) return (0, 0, 0, 0, [], false);
        Deed[] deeds = [.. now.SelectMany(b => b.Deeds).Where(d => d.Id is not ("coin" or "hourglass"))];
        int toYou = after == Afterwards.Nothing ? 0 : now.Sum(b => b.ToYou);
        // Life that finds no room is none; how much room there is depends on what the coin said.
        int room = Battle.Max.You - (before.Length > 0 ? before[^1].You : Math.Min(Run.Life, Battle.Max.You)) + toYou;
        int mended = Math.Min(deeds.Sum(d => d.Heal), room), left = mended;
        for (int i = 0; i < deeds.Length; i++) {
            if (deeds[i].Heal <= 0) continue;
            int some = Math.Min(deeds[i].Heal, left);
            left -= some;
            deeds[i] = some > 0 ? deeds[i] with { Heal = some } : deeds[i] with { Heal = 0, Text = "your life is full" };
        }
        // Without a wound there is nothing to drain.
        return (now[0].ToBoss, toYou, mended, after == Afterwards.Nothing ? 0 : now.Sum(b => b.Healed), deeds, risen || round >= Boss.FierceFrom);
    }
    /// <summary>How many candles are still to burn, if your life runs out.</summary>
    public int CandlesLeft => Road.Many(Run.Kit, "candle") - Battle.Burnt;
    /// <summary>The same table with other names (another theme).</summary>
    public RoadFight Named(Player[] players) => this with { Game = Game.Named(players) };
}

/// <summary>What is kept: the run that is on, the best one on each of the four roads, and the one that ended last.</summary>
public sealed record Runs(Run? Run, IReadOnlyDictionary<Difficulty, RoadScore> Best, (RoadScore Score, long Began, Difficulty Level)? Last) {
    public static readonly Runs Nothing = new(null, new Dictionary<Difficulty, RoadScore>(), null);

    public Run Fresh(long now, uint seed, Difficulty level) => new(Math.Max(now, (Last?.Began ?? 0) + 1), level, seed, new(0, 0), [], 0, Road.LifeWith([]), 0, 0, [], 0);
    /// <summary>A run is over with this score: it is the last one, and perhaps the best on its road.</summary>
    Runs Ended(Run run, RoadScore score) {
        var best = new Dictionary<Difficulty, RoadScore>(Best);
        if (score.Better(best.TryGetValue(run.Level, out var b) ? b : null)) best[run.Level] = score;
        return new(null, best, (score, run.Began, run.Level));
    }
    /// <summary>Enough of this run: it ends as it stands and counts like one that was lost. One without a single hit leaves no trace.</summary>
    public Runs GiveUp() {
        if (Run is null) return this;
        var score = Run.Steps > 0 ? RoadFight.Open(Run, "").Score : Run.Score;
        return score.Bosses > 0 || score.Damage > 0 ? Ended(Run, score) : this with { Run = null };
    }
    /// <summary>The same, and a new one begins at once on the same road (D-159).</summary>
    public Runs StartOver(long now, uint seed, Difficulty level) { var over = GiveUp(); return over with { Run = over.Fresh(Math.Max(now, (Run?.Began ?? 0) + 1), seed, level) }; }
    /// <summary>With this fight written down; a decided one moves the run on, or ends it.</summary>
    public Runs With(RoadFight f) {
        var b = f.Battle;
        if (b.Won is not { } won) return this with { Run = f.Run };
        var score = f.Score;
        return won && score.Bosses < Road.Plan(f.Run.Level).Bosses ? this with { Run = f.Run with { Score = score, Life = Road.AfterWin(b, f.Run.Kit), Beads = b.Beads, Burnt = b.Burnt, Moves = [], Steps = 0 } } : Ended(f.Run, score);
    }
    /// <summary>The road somebody most likely wants next: the one after a road walked to its end, otherwise the one chosen last.</summary>
    public Difficulty Suggested(Difficulty? chosen) {
        if (Last is { } l && l.Score.Bosses == Road.Plan(l.Level).Bosses) return l.Level < Difficulty.Challenge ? l.Level + 1 : l.Level;
        return chosen ?? Last?.Level ?? (Best.Count > 0 ? Best.Keys.Max() : Difficulty.Easy);
    }

    // ---- the save file --------------------------------------------------------------------------------
    static JsonElement? Part(JsonElement? of, string name) => of is { ValueKind: JsonValueKind.Object } o && o.TryGetProperty(name, out var v) ? v : null;
    static long? Whole(JsonElement? e) => e is { ValueKind: JsonValueKind.Number } n && n.TryGetDouble(out double x) && double.IsInteger(x) && x is >= 0 and <= 9007199254740991 ? (long)x : null;
    static int? Small(JsonElement? e) => Whole(e) is { } n ? (int)Math.Min(n, int.MaxValue) : null;
    static string? Word(JsonElement? e) { try { return e is { ValueKind: JsonValueKind.String } s ? s.GetString() : null; } catch (InvalidOperationException) { return null; } }
    static Difficulty? LevelOf(string? s) => Enum.GetValues<Difficulty>().Cast<Difficulty?>().FirstOrDefault(d => Id(d!.Value) == s);
    static string Id(Difficulty d) => d.ToString().ToLowerInvariant();
    static RoadScore? ScoreOf(JsonElement? v, Difficulty level) => Whole(Part(v, "bosses")) is { } bosses && Whole(Part(v, "damage")) is { } damage ? new((int)Math.Min(bosses, Road.Plan(level).Bosses), damage) : null;
    static RoadMove? MoveOf(JsonElement? m) {
        if (Word(Part(m, "type")) is not { } type) return null;
        int? Num(string n) => Part(m, n) is { ValueKind: JsonValueKind.Number } x && x.TryGetInt32(out int i) ? i : null;
        var side = Part(m, "sideBet");
        return new(type) {
            Bid = Num("bid"), Side = Word(Part(side, "target")) is { } target && Small(Part(side, "tricks")) is { } tricks ? (target, tricks) : null, CardId = Word(Part(m, "cardId")), CoinSide = Word(Part(m, "side")),
            Target = Word(Part(m, "target")), Delta = Num("delta"), Suit = Word(Part(m, "suit")), Id = Word(Part(m, "id")),
        };
    }
    /// <summary>No clock goes further (the last day a browser knows), and after it there has to be room for the next run.</summary>
    static long? Began(JsonElement? e) => Whole(e) is { } n && n <= 8_640_000_000_000_000 ? n : null;
    /// <summary>A run on a road that only a newer version knows (newer.ts, D-164).</summary>
    static bool Newer(JsonElement? r) => Word(Part(r, "level")) is { } level && LevelOf(level) is null;
    static Run? RunOf(JsonElement? r) {
        if (Newer(r)) return null;
        // Before there were four roads there was one, with ten bosses: that counts as today's medium.
        bool old = Part(r, "level") is null;
        var level = LevelOf(Word(Part(r, "level"))) ?? Difficulty.Medium;
        if (ScoreOf(r, level) is not { } score || Began(Part(r, "began")) is not { } began || Whole(Part(r, "seed")) is not { } seed) return null;
        if (score.Bosses >= Road.Plan(level).Bosses) { if (!old) return null; score = score with { Bosses = Road.Plan(level).Bosses - 1 }; }
        var kit = new List<string>();
        if (Part(r, "kit") is { ValueKind: JsonValueKind.Array } bag) foreach (var k in bag.EnumerateArray()) if (Word(k) is { } id && Road.Knows(id) && Road.Many(kit, id) < Road.Most(id)) kit.Add(id);
        // On the old road somebody else stood here: the fight that was on begins again, with everything you brought.
        var moves = new List<RoadStep>();
        if (!old && Part(r, "moves") is { ValueKind: JsonValueKind.Array } list) foreach (var m in list.EnumerateArray()) { if (Whole(Part(m, "at")) is not { } at || MoveOf(Part(m, "move")) is not { } move) break; moves.Add(new(at, move)); }
        int most = Road.LifeWith(kit);
        return new(began, level, unchecked((uint)seed), score, [.. kit], Small(Part(r, "picked")) is { } picked ? Math.Min(picked, score.Bosses + 1) : score.Bosses, Math.Clamp(Small(Part(r, "life")) ?? most, 1, most), Small(Part(r, "beads")) ?? 0,
            Math.Min(Road.Many(kit, "candle"), Small(Part(r, "burnt")) ?? (Part(r, "burnt") is { ValueKind: JsonValueKind.True } ? 1 : 0)), [.. moves], old ? 0 : Whole(Part(r, "steps")) ?? 0);
    }
    /// <summary>Reads what was saved, leaving out what is damaged.</summary>
    public static Runs Read(string? raw) {
        try {
            using var doc = JsonDocument.Parse(raw ?? "{}");
            JsonElement? all = doc.RootElement, last = Part(all, "last"), bests = Part(all, "best");
            var level = LevelOf(Word(Part(last, "level"))) ?? Difficulty.Medium;
            var best = new Dictionary<Difficulty, RoadScore>();
            // The best of the old road stood there by itself.
            foreach (var d in Enum.GetValues<Difficulty>()) if ((ScoreOf(Part(bests, Id(d)), d) ?? (d == Difficulty.Medium ? ScoreOf(bests, d) : null)) is { } score) best[d] = score;
            return new(RunOf(Part(all, "run")) ?? RunOf(Part(all, "waiting")), best, ScoreOf(last, level) is { } l && Began(Part(last, "began")) is { } began ? (l, began, level) : null);
        } catch (JsonException) { return Nothing; }
    }
    /// <summary>What is written over `there`: with everything in it that only a newer version of the game knows (D-164). A run that only that one can go on with waits until there is no other.</summary>
    public string Over(string? there) {
        try {
            using var old = JsonDocument.Parse(there ?? "{}");
            if (old.RootElement.ValueKind != JsonValueKind.Object) return Text();
            JsonElement? all = old.RootElement;
            var waits = new[] { Part(all, "run"), Part(all, "waiting") }.FirstOrDefault(Newer);
            using var mine = JsonDocument.Parse(Text());
            using var s = new MemoryStream();
            using (var j = new Utf8JsonWriter(s)) {
                j.WriteStartObject();
                foreach (var p in mine.RootElement.EnumerateObject()) {
                    if (p.Name != "best") { p.WriteTo(j); continue; }
                    j.WriteStartObject("best");
                    foreach (var b in p.Value.EnumerateObject()) b.WriteTo(j);
                    // (The best of the one old road stood where the four are now.)
                    if (Part(all, "best") is { ValueKind: JsonValueKind.Object } bests) foreach (var b in bests.EnumerateObject()) if (LevelOf(b.Name) is null && b.Name is not ("bosses" or "damage")) b.WriteTo(j);
                    j.WriteEndObject();
                }
                foreach (var p in old.RootElement.EnumerateObject()) if (p.Name is not ("run" or "best" or "last" or "waiting")) p.WriteTo(j);
                if (waits is { } w) { j.WritePropertyName("waiting"); w.WriteTo(j); }
                j.WriteEndObject();
            }
            return Encoding.UTF8.GetString(s.ToArray());
        } catch (JsonException) { return Text(); }
    }
    /// <summary>The same as JSON.stringify makes of it in the browser version.</summary>
    public string Text() {
        using var s = new MemoryStream();
        using (var j = new Utf8JsonWriter(s)) {
            void Score(RoadScore x) { j.WriteNumber("bosses", x.Bosses); j.WriteNumber("damage", x.Damage); }
            j.WriteStartObject();
            if (Run is not { } r) j.WriteNull("run"); else {
                j.WriteStartObject("run");
                j.WriteNumber("began", r.Began); j.WriteString("level", Id(r.Level)); j.WriteNumber("seed", r.Seed);
                Score(r.Score);
                j.WriteStartArray("kit"); foreach (var k in r.Kit) j.WriteStringValue(k); j.WriteEndArray();
                j.WriteNumber("picked", r.Picked); j.WriteNumber("life", r.Life); j.WriteNumber("beads", r.Beads); j.WriteNumber("burnt", r.Burnt);
                j.WriteStartArray("moves");
                foreach (var (at, m) in r.Moves) {
                    j.WriteStartObject();
                    j.WriteNumber("at", at);
                    j.WriteStartObject("move");
                    j.WriteString("type", m.Type);
                    if (m.Id is not null) j.WriteString("id", m.Id);
                    if (m.Bid is { } bid) j.WriteNumber("bid", bid);
                    if (m.Side is { } side) { j.WriteStartObject("sideBet"); j.WriteString("target", side.Target); j.WriteNumber("tricks", side.Tricks); j.WriteEndObject(); }
                    if (m.Target is not null) j.WriteString("target", m.Target);
                    if (m.CardId is not null) j.WriteString("cardId", m.CardId);
                    if (m.Delta is { } delta) j.WriteNumber("delta", delta);
                    if (m.Suit is not null) j.WriteString("suit", m.Suit);
                    if (m.CoinSide is not null) j.WriteString("side", m.CoinSide);
                    j.WriteEndObject();
                    j.WriteEndObject();
                }
                j.WriteEndArray();
                j.WriteNumber("steps", r.Steps);
                j.WriteEndObject();
            }
            j.WriteStartObject("best");
            foreach (var (d, x) in Best.OrderBy(b => b.Key)) { j.WriteStartObject(Id(d)); Score(x); j.WriteEndObject(); }
            j.WriteEndObject();
            if (Last is not { } l) j.WriteNull("last"); else { j.WriteStartObject("last"); Score(l.Score); j.WriteNumber("began", l.Began); j.WriteString("level", Id(l.Level)); j.WriteEndObject(); }
            j.WriteEndObject();
        }
        return Encoding.UTF8.GetString(s.ToArray());
    }
}
