// Games against bots that go on after the program was closed (D-191, savegame.ts): free play, a battle of the story, and
// Sealed Fate. As in the daily deal (Daily.cs) and on the Road, what is saved is not the table but where it comes from, and
// the moves, which are played again. Here are those of the bots as well: a strong bot thinks up to ten milliseconds, and a
// long game has eight hundred moves. So nobody thinks twice, and bots that learn something new don't change a game that is on.
//
// Of every kind one game is kept, the last one that was begun. This file is pure, and Tests/KeptTests.cs plays it.
using System.Globalization;
using System.Text;
using System.Text.Json;

namespace JestersGambit.Engine;

/// <summary>Where a game comes from: all that was chosen and drawn before its first card. `S`: its table, `M`: a move at it.</summary>
public abstract record Origin<S, M> where S : class where M : class {
    /// <summary>
    /// Where it is kept in the save file. Not under the browser's names: the first desktop program has the same file, and what
    /// it writes there is made of its own words. So neither of the two throws away the other's game (D-194).
    /// </summary>
    public abstract string Key { get; }
    public abstract S Deal();
    /// <summary>Whose move it is; null between two rounds, and at the end.</summary>
    public abstract int? Turn(S s);
    public abstract bool Over(S s);
    /// <summary>Is there anything that would be lost?</summary>
    public abstract bool Begun(S s);
    /// <summary>The table after this move; −1 and `Next` for the dealer. Throws a RuleException if it isn't allowed.</summary>
    public abstract S Apply(S s, int seat, M move);
    /// <summary>What the bot whose turn it is does, with dice from this text and the place in the game: it makes no difference how often it is asked, or when.</summary>
    public abstract M? Bot(S s, string dice);
    /// <summary>Any move for whoever's turn it is, for trying out the rules. The rules may refuse it.</summary>
    internal abstract M Any(S s, Rng dice);
    internal abstract M Next { get; }
    internal abstract string Code(M move);
    internal abstract M Decode(string code);
    /// <summary>So many rounds are tried.</summary>
    internal abstract int Tried { get; }
    /// <summary>All that lies on the table, without names (they go with the theme), and what the rules say that a few rounds don't show.</summary>
    internal abstract void Print(S s, Notes to);
    internal abstract void Write(Utf8JsonWriter j);
}

/// <summary>A list of what there is. What is off or empty is left out: when a newer version has one more rule and it is off, this is still the same.</summary>
sealed class Notes {
    readonly StringBuilder text = new();
    public void Add(string name, object? value) {
        var t = value switch { null or false or 0 => "", IFormattable f => f.ToString(null, CultureInfo.InvariantCulture), _ => value.ToString() };
        if (!string.IsNullOrEmpty(t)) text.Append(name).Append('=').Append(t).Append('\n');
    }
    /// <summary>By seat, or one after the other: where in the list something is does count, so an empty place stays.</summary>
    public void All<T>(string name, IEnumerable<T>? list, string between = ",") { if (list is not null && list.Any()) Add(name, string.Join(between, list)); }
    public uint Sum => Daily.SeedFrom(text.ToString());
}

/// <summary>A game that is on. `Id`: for the statistics, the same after the program was closed.</summary>
public sealed class Kept<S, M> where S : class where M : class {
    public string Id { get; }
    public Origin<S, M> From { get; }
    public S State { get; }
    /// <summary>Everybody's, one after the other. Whose they are says the table.</summary>
    readonly string moves;
    /// <summary>What the rules make of this game. It takes a few milliseconds, so it is worked out only once.</summary>
    readonly Lazy<uint> rules;
    Kept(string id, Origin<S, M> from, S state, string moves, Lazy<uint> rules) => (Id, From, State, this.moves, this.rules) = (id, from, state, moves, rules);

    public static Kept<S, M> Begin(Origin<S, M> from, string id) {
        var k = new Kept<S, M>(id, from, from.Deal(), "", new(() => Rules(from)));
        Task.Run(() => k.rules.Value); // while the cards are dealt
        return k;
    }
    /// <summary>Nobody has made a move.</summary>
    public bool Fresh => moves.Length == 0;
    public bool Over => From.Over(State);
    public bool Begun => From.Begun(State);
    /// <summary>One move further; −1 and null for the dealer. Throws a RuleException if it isn't allowed.</summary>
    public Kept<S, M> After(int seat, M? move) {
        move ??= From.Next;
        var code = From.Code(move);
        return new(Id, From, From.Apply(State, seat, move), moves.Length == 0 ? code : $"{moves} {code}", rules);
    }
    /// <summary>What the bot whose turn it is does. It may be worked out on any thread.</summary>
    public M? Bot() => From.Bot(State, $"{From.Key} {Id}");

    /// <summary>
    /// What the rules make of this game: its first rounds, played by anybody. A version in which cards are dealt, bids counted
    /// or tricks won in another way comes to another number, and the games from before end there, instead of going on with rules
    /// that they didn't begin with.
    /// </summary>
    static uint Rules(Origin<S, M> from) {
        var s = from.Deal();
        var dice = new Rng(1);
        for (int deals = 1; !from.Over(s);) {
            if (from.Turn(s) is not { } seat) { if (++deals > from.Tried) break; s = from.Apply(s, -1, from.Next); continue; }
            // Whoever tries long enough finds a move.
            for (int k = 0; ; k++) try { s = from.Apply(s, seat, from.Any(s, dice)); break; } catch (RuleException) when (k < 1000) { }
        }
        return Print(from, s);
    }
    static uint Print(Origin<S, M> from, S s) { var n = new Notes(); from.Print(s, n); return n.Sum; }

    // ---- what is kept ---------------------------------------------------------------------------------
    /// <summary>As it is written: with a sum of all of it, a print of the table and one of the rules.</summary>
    public string Write() {
        using var to = new MemoryStream();
        using (var j = new Utf8JsonWriter(to)) {
            j.WriteStartObject();
            j.WriteString("id", Id);
            j.WriteStartObject("from");
            From.Write(j);
            j.WriteEndObject();
            j.WriteString("moves", moves);
            j.WriteNumber("table", Print(From, State));
            j.WriteNumber("rules", rules.Value);
            j.WriteEndObject();
        }
        var text = Encoding.UTF8.GetString(to.ToArray());
        return $"{text[..^1]},\"sum\":{Daily.SeedFrom($"{From.Key} {text}")}}}";
    }
    /// <summary>
    /// The game that was written, if it is still on. Null if it is damaged, if this version doesn't come to the same table, or if
    /// there is something in it that this version doesn't know. One question answers all that: written again, is it the same text?
    /// </summary>
    internal static Kept<S, M>? Read(string? raw, Func<JsonElement, Origin<S, M>> origin) {
        if (string.IsNullOrEmpty(raw)) return null;
        try {
            using var doc = JsonDocument.Parse(raw);
            var (from, moves) = (origin(doc.RootElement.GetProperty("from")), doc.RootElement.GetProperty("moves").GetString()!);
            // The sum first, so that nothing damaged is ever dealt.
            int end = raw.LastIndexOf(",\"sum\":", StringComparison.Ordinal);
            if (end < 0 || raw[end..] != $",\"sum\":{Daily.SeedFrom($"{from.Key} {raw[..end]}}}")}}}") return null;
            var s = from.Deal();
            foreach (var code in moves.Split(' ', StringSplitOptions.RemoveEmptyEntries)) s = from.Apply(s, from.Turn(s) ?? -1, from.Decode(code));
            var k = new Kept<S, M>(doc.RootElement.GetProperty("id").GetString()!, from, s, moves, new(() => Rules(from)));
            return !k.Over && k.Write() == raw ? k : null;
        } catch (Exception) { return null; } // whatever is wrong with it, the program starts
    }
}

/// <summary>What the two games with a trump card have in common: free play and a battle.</summary>
public abstract record CardGame : Origin<Game, Move> {
    public override int? Turn(Game g) => g.Turn;
    public override bool Begun(Game g) => g.Round > 1 || g.Bids[Array.FindIndex(g.Players, p => p.Id == Battle.You)] is not null;
    internal override Move Next { get; } = new Move.Next();
    /// <summary>The wheel turns from the second round on, the sword comes with the third.</summary>
    internal override int Tried => 4;
    protected static Move? Rolls(Game g, string dice, Level level, Persona? persona) => Engine.Bot.Choose(new View(g, g.Turn!.Value), level, new Rng(Daily.SeedFrom($"{dice} {Daily.Place(g)}")).Next, persona);

    internal override Move Any(Game g, Rng dice) {
        int Roll(int n) => (int)(dice.Next() * n);
        int seat = g.Turn!.Value;
        switch (g.Phase) {
            case Phase.ChooseTrump: return new Move.ChooseTrump(g.Config.Deck.Suits[Roll(g.Config.Deck.Suits.Length)]);
            case Phase.Bidding: return new Move.Bid(Roll(g.ToWin + 1), (g.Mods & Mods.SideBets) != 0 && Roll(2) == 0 ? new(Roll(g.Seats), Roll(g.ToWin + 1)) : null);
            case Phase.AdjustBids: return Roll(3) == 0 ? new Move.SkipAdjust() : new Move.Adjust(Roll(g.Seats), Roll(3) - 1);
            case Phase.Duel: return new Move.Call((CoinSide)Roll(2));
            default: var legal = g.LegalCards(seat); return new Move.Play(legal[Roll(legal.Count)]);
        }
    }
    internal override string Code(Move move) => move switch {
        Move.ChooseTrump m => $"t{(int)m.Suit}", Move.Bid { Side: { } bet } m => $"b{m.Tricks}:{bet.Target}:{bet.Tricks}", Move.Bid m => $"b{m.Tricks}", Move.Play m => m.Card.Id, Move.Call m => $"c{(int)m.Side}",
        Move.Adjust m => $"a{m.Target}:{m.Delta}", Move.SkipAdjust => "s", _ => "n",
    };
    internal override Move Decode(string code) {
        if (!char.IsAsciiLetterLower(code[0])) return new Move.Play(Card.Parse(code));
        int[] n = [.. code[1..].Split(':', StringSplitOptions.RemoveEmptyEntries).Select(x => int.Parse(x, CultureInfo.InvariantCulture))];
        return code[0] switch {
            't' => new Move.ChooseTrump((Suit)n[0]), 'b' => new Move.Bid(n[0], n.Length > 1 ? new(n[1], n[2]) : null), 'c' => new Move.Call((CoinSide)n[0]), 'a' => new Move.Adjust(n[0], n[1]), 's' => new Move.SkipAdjust(), 'n' => Next,
            _ => throw new FormatException(code),
        };
    }
    internal override void Print(Game g, Notes to) {
        var c = g.Config;
        to.All("deck", c.Deck.Cards()); to.Add("rounds", c.Rounds); to.All("cards", c.Hands); to.Add("noEven", c.ForbidEvenBids); to.Add("trumpRule", (int)c.TrumpRule); to.Add("follow", !c.MayTrump); to.Add("strict", !c.ColourAfterWizard); to.Add("mods", (int)c.Mods);
        to.Add("phase", (int)g.Phase); to.Add("round", g.Round); to.Add("dealer", g.Dealer); to.Add("turn", g.Turn is { } t ? $"{t}" : null); to.Add("leader", g.Leader); to.Add("sword", g.AdjustIndex);
        to.All("hands", g.Hands.Select(h => string.Join(' ', h)), "/"); to.All("stock", g.Stock); to.Add("up", g.Trump.Card?.Id); to.Add("trump", g.Trump.Suit?.ToString()); to.Add("led", g.Trump.LeadColour); to.Add("wild", g.Wild?.ToString());
        to.All("bids", g.Bids); to.All("won", g.Won); to.All("table", g.Table.Select(p => $"{p.Seat}{p.Card}")); to.All("tricks", g.Tricks.Select(x => $"{x.Winner}:{string.Join(' ', x.Cards.Select(p => $"{p.Seat}{p.Card}"))}")); to.All("scores", g.Scores);
        if (g.Hidden.Any(h => h.Count > 0)) to.All("hidden", g.Hidden.Select(h => string.Join(' ', h.OrderBy(x => x.Order))), "/");
        if (g.SideBets.Any(b => b is not null)) to.All("bets", g.SideBets.Select(Bet));
        if (g.Changes.Count > 0) { to.All("changes", g.Changes.Select(Change)); to.All("were", g.OriginalBids); }
        to.All("handFrom", g.HandFrom);
        foreach (var h in g.History) {
            to.Add("was", $"{h.Round} {h.Dealer} {h.Trump} {h.Wild} {string.Join(',', h.Bids)} {string.Join(',', h.Won)} {string.Join(',', h.Delta)} {string.Join(',', h.Totals)}");
            to.All("wasBets", h.SideBets?.Select(b => b is { } x ? $"{Bet(x.Bet)}={x.Points}" : "")); to.All("wasChanges", h.Changes?.Select(Change)); to.All("wasFrom", h.HandFrom); to.All("wasChaos", h.Chaos?.Select(x => $"{x.AsBidder}+{x.AsHolder}"));
        }
        if (g.Duel is { } d) { to.Add("coin", string.Join('/', ((int[][])[d.Players, d.Callers, d.Others]).Select(x => string.Join(',', x)))); to.All("tosses", d.Tosses.Select(x => $"{string.Join(' ', x.Callers)}:{string.Join(' ', x.Others)}:{x.Call}{x.Result}")); to.Add("coinWon", d.Winner is { } w ? $"{w}" : null); }
        static string Bet(SideBet? b) => b is { } x ? $"{x.Target}:{x.Tricks}" : "";
        static string Change(BidChange x) => $"{x.By}>{x.Target}:{x.Delta}";
    }
}

/// <summary>Free play. The rules as a whole, so whatever a game can be set up with is kept. `Levels`: how the bots play, by seat (yours says nothing).</summary>
public sealed record FreeGame(Player[] Players, Level[] Levels, Config Config, uint Seed) : CardGame {
    public const string Store = "native-free";
    public override string Key => Store;
    public override Game Deal() => Game.Start(Players, Config, Seed);
    public override bool Over(Game g) => g.Phase == Phase.GameOver;
    public override Game Apply(Game g, int seat, Move move) => g.Apply(seat, move);
    public override Move? Bot(Game g, string dice) => Rolls(g, dice, Levels[g.Turn!.Value], null);

    internal override void Write(Utf8JsonWriter j) {
        Seats.Write(j, Players);
        j.WriteString("levels", string.Concat(Levels.Select(l => "emh"[(int)l])));
        var (c, d) = (Config, Config.Deck);
        // As in Notes: only what isn't as usual, and what has come later only if it is on.
        void Number(string name, int n, int usual = 0) { if (n != usual) j.WriteNumber(name, n); }
        void On(string name, bool on) { if (on) j.WriteBoolean(name, true); }
        On("expanded", c.Expanded); j.WriteString("preset", c.Preset); j.WriteNumber("ranks", d.MaxRank); j.WriteNumber("wizards", d.Wizards); j.WriteNumber("jesters", d.Jesters); Number("copies", d.Copies, 1);
        if (d.Extra.Length > 0) { j.WriteStartArray("extra"); foreach (var s in d.Extra) j.WriteNumberValue((int)s); j.WriteEndArray(); }
        j.WriteNumber("rounds", c.Rounds);
        if (c.Hands is { } h) { j.WriteStartArray("cards"); foreach (int n in h) j.WriteNumberValue(n); j.WriteEndArray(); }
        On("noEven", c.ForbidEvenBids); Number("trumpRule", (int)c.TrumpRule); On("follow", !c.MayTrump); On("strict", !c.ColourAfterWizard); Number("dealer", c.FirstDealer); Number("mods", (int)c.Mods);
        j.WriteNumber("seed", Seed);
    }
    static Origin<Game, Move> Origin(JsonElement e) {
        int Number(string name, int usual = 0) => e.TryGetProperty(name, out var v) ? v.GetInt32() : usual;
        bool On(string name) => e.TryGetProperty(name, out var v) && v.GetBoolean();
        int[]? List(string name) => e.TryGetProperty(name, out var v) ? [.. v.EnumerateArray().Select(x => x.GetInt32())] : null;
        var players = Seats.Read(e);
        Level[] levels = [.. e.GetProperty("levels").GetString()!.Select(c => (Level)"emh".IndexOf(c))];
        if (levels.Length != players.Length) throw new FormatException("a level for everybody");
        return new FreeGame(players, levels, new() {
            Players = players.Length, Expanded = On("expanded"), Preset = e.GetProperty("preset").GetString()!, Deck = new(Number("ranks"), Number("wizards"), Number("jesters"), [.. (List("extra") ?? []).Select(s => (Suit)s)]) { Copies = Number("copies", 1) },
            Rounds = Number("rounds"), Hands = List("cards"), ForbidEvenBids = On("noEven"), TrumpRule = (TrumpRule)Number("trumpRule"), MayTrump = !On("follow"), ColourAfterWizard = !On("strict"), FirstDealer = Number("dealer"), Mods = (Mods)Number("mods"),
        }, e.GetProperty("seed").GetUInt32());
    }
    public static Kept<Game, Move>? Read(string? raw) => Kept<Game, Move>.Read(raw, Origin);
}

/// <summary>A battle of the story. Its boss is the one of the engine; its names in the chosen theme are put on at the table.</summary>
public sealed record StoryBattle(string Boss, Difficulty Level, string Name, int Dealer, uint Seed) : CardGame {
    public const string Store = "native-story-battle";
    readonly Boss boss = Bosses.All.First(b => b.Id == Boss).At(Level);
    public override string Key => Store;
    public override Game Deal() => Battle.Start(boss, Name, Seed, Dealer);
    /// <summary>How it stands. A draw is a draw until the coin has fallen.</summary>
    public Battle Stands(Game g) => new Battle(boss, g.Players, g.History) is { Draw: true } ? new(boss, g.Players, g.History, g.Phase == Phase.GameOver ? g.Duel?.Winner : null) : new(boss, g.Players, g.History);
    public override bool Over(Game g) => Stands(g).Won is not null;
    public override Game Apply(Game g, int seat, Move move) {
        var next = move is Move.Next ? Battle.Next(boss, g) : g.Apply(seat, move);
        // A draw: you and the boss toss the coin for it, at once. (The card game may have a tie of its own: not that.)
        return next.History.Count > g.History.Count && Stands(next).Draw ? Battle.Toss(next) : next;
    }
    public override Move? Bot(Game g, string dice) { var (level, persona) = Battle.BotFor(boss, g.Players[g.Turn!.Value].Id); return Rolls(g, dice, level, persona); }
    internal override void Print(Game g, Notes to) {
        base.Print(g, to);
        to.Add("life", $"{boss.Life.You}:{boss.Life.Boss}"); to.Add("battle", boss.Rounds); to.Add("fierce", boss.FierceFrom); to.Add("drains", boss.Drains); to.Add("armour", boss.Armour); to.Add("stomps", boss.Stomps); to.Add("shame", boss.Shame);
        if (boss.Rises is { } r) to.Add("rises", string.Create(CultureInfo.InvariantCulture, $"{r.Life} {r.Factor} {(int)r.Mods}"));
    }
    internal override void Write(Utf8JsonWriter j) { j.WriteString("boss", Boss); j.WriteString("level", Level.ToString().ToLowerInvariant()); j.WriteString("name", Name); j.WriteNumber("dealer", Dealer); j.WriteNumber("seed", Seed); }
    static Origin<Game, Move> Origin(JsonElement e) => new StoryBattle(e.GetProperty("boss").GetString()!, Enum.Parse<Difficulty>(e.GetProperty("level").GetString()!, true), e.GetProperty("name").GetString()!, e.GetProperty("dealer").GetInt32(), e.GetProperty("seed").GetUInt32());
    public static Kept<Game, Move>? Read(string? raw) => Kept<Game, Move>.Read(raw, Origin);
}

/// <summary>Sealed Fate against bots.</summary>
public sealed record SealedFate(Player[] Players, SealedConfig Config, uint Seed) : Origin<SealedGame, SealedMove> {
    public const string Store = "native-sealed";
    public override string Key => Store;
    public override SealedGame Deal() => SealedGame.Start(Players, Config, Seed);
    public override int? Turn(SealedGame g) => g.Turn;
    public override bool Over(SealedGame g) => g.Phase == SealedPhase.GameOver;
    public override bool Begun(SealedGame g) => g.Round > 1 || g.Took[Array.FindIndex(g.Players, p => p.Id == Battle.You)] is not null;
    public override SealedGame Apply(SealedGame g, int seat, SealedMove move) => g.Apply(seat, move);
    public override SealedMove? Bot(SealedGame g, string dice) => SealedBot.Choose(new(g, g.Turn!.Value), new Rng(Daily.SeedFrom($"{dice} {g.Round}|{g.Phase}|{g.Turn}|{g.Table.Count}|{string.Join(',', g.Won)}")).Next);
    internal override SealedMove Next { get; } = new SealedMove.Next();
    /// <summary>Every round has the same number of cards.</summary>
    internal override int Tried => 1;
    internal override SealedMove Any(SealedGame g, Rng dice) {
        int Roll(int n) => (int)(dice.Next() * n);
        switch (g.Phase) {
            case SealedPhase.Predict: return Roll(8) == 0 ? new SealedMove.Doom() : new SealedMove.Predict([.. SealedGame.Colours.Select(_ => Roll(3))]);
            case SealedPhase.GiveBack: return new SealedMove.GiveBack(g.Options[Roll(g.Options.Length)]);
            default: var legal = g.Legal(g.Turn!.Value); return new SealedMove.Play(legal[Roll(legal.Count)]);
        }
    }
    internal override string Code(SealedMove move) => move switch { SealedMove.Predict m => $"q{string.Join(':', m.Seals)}", SealedMove.Doom => "d", SealedMove.Play m => m.Card.Id, SealedMove.GiveBack m => $"g{m.Seal}", _ => "n" };
    internal override SealedMove Decode(string code) => code[0] switch {
        'q' => new SealedMove.Predict([.. code[1..].Split(':').Select(x => int.Parse(x, CultureInfo.InvariantCulture))]), 'd' => new SealedMove.Doom(), 'g' => new SealedMove.GiveBack(int.Parse(code[1..], CultureInfo.InvariantCulture)), 'n' => Next, _ => new SealedMove.Play(Card.Parse(code)),
    };
    internal override void Print(SealedGame g, Notes to) {
        static string Of(Seals? s) => s is null ? "" : $"{string.Join(' ', s.Colours)}+{s.White}+{s.Black}";
        to.Add("ranks", g.Config.MaxRank); to.Add("rounds", g.Config.Rounds); to.Add("start", g.Config.Start);
        to.Add("phase", (int)g.Phase); to.Add("round", g.Round); to.Add("dealer", g.Dealer); to.Add("turn", g.Turn is { } t ? $"{t}" : null); to.Add("leader", g.Leader); to.All("hands", g.Hands.Select(h => string.Join(' ', h)), "/");
        to.All("pool", g.Pool); to.All("seals", g.Seals.Select(Of)); to.All("took", g.Took.Select(Of)); to.Add("doom", g.Doomsayer is { } d ? $"{d}" : null); to.Add("black", g.BlackLeft); to.All("table", g.Table.Select(p => $"{p.Seat}{p.Card}"));
        to.Add("last", g.LastTrick is { } l ? $"{l.Winner}:{string.Join(' ', l.Cards.Select(p => $"{p.Seat}{p.Card}"))}" : null); to.All("won", g.Won); to.All("options", g.Options); to.All("points", g.Points);
        foreach (var h in g.History) to.Add("was", $"{h.Round} {h.Doomsayer} {string.Join(',', h.Took.Select(Of))} {string.Join(',', h.Left.Select(Of))} {string.Join(',', h.Won)} {string.Join(',', h.Penalty)} {string.Join(',', h.Totals)}");
    }
    internal override void Write(Utf8JsonWriter j) { Seats.Write(j, Players); j.WriteNumber("ranks", Config.MaxRank); j.WriteNumber("rounds", Config.Rounds); j.WriteNumber("start", Config.Start); j.WriteNumber("seed", Seed); }
    static Origin<SealedGame, SealedMove> Origin(JsonElement e) {
        var players = Seats.Read(e);
        return new SealedFate(players, new(players.Length, e.GetProperty("ranks").GetInt32(), e.GetProperty("rounds").GetInt32(), e.GetProperty("start").GetInt32()), e.GetProperty("seed").GetUInt32());
    }
    public static Kept<SealedGame, SealedMove>? Read(string? raw) => Kept<SealedGame, SealedMove>.Read(raw, Origin);
}

/// <summary>Who sits at the table, as it is written.</summary>
static class Seats {
    public static void Write(Utf8JsonWriter j, Player[] players) {
        j.WriteStartArray("players");
        foreach (var p in players) { j.WriteStartObject(); j.WriteString("id", p.Id); j.WriteString("name", p.Name); if (p.Bot) j.WriteBoolean("bot", true); j.WriteEndObject(); }
        j.WriteEndArray();
    }
    public static Player[] Read(JsonElement e) => [.. e.GetProperty("players").EnumerateArray().Select(p => new Player(p.GetProperty("id").GetString()!, p.GetProperty("name").GetString()!, p.TryGetProperty("bot", out var b) && b.GetBoolean()))];
}
