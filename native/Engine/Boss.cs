// Boss battles (boss.ts): the card game stays as it is, a battle only reads the results. Points you score hit the boss,
// points you lose hurt you, and the other way round. The bosses themselves are data shared with the web version
// (data/bosses.json, made by tools/share.mjs).
using System.Text.Json;

namespace JestersGambit.Engine;

public enum Difficulty { Easy, Medium, Hard, Challenge }
public readonly record struct Life(int You, long Boss);
public sealed record Twist(string Title, string Text, bool Modifier);

public sealed record Boss {
    public required string Id { get; init; }
    public required string Name { get; init; }
    public required string Title { get; init; }
    /// <summary>The card whose character it is: a rank, "wizard" or "jester".</summary>
    public required string Card { get; init; }
    public required string Strategy { get; init; }
    public required Twist[] Twists { get; init; }
    public required string[] Heads { get; init; }
    /// <summary>What the seats that share its life are called.</summary>
    public string HeadTag { get; init; } = "HEAD";
    public required string[] Bystanders { get; init; }
    /// <summary>Two against two: who plays with you. What the two of you score and lose counts by halves, and so it does over there.</summary>
    public string? Mate { get; init; }
    public required int Rounds { get; init; }
    public required Life Life { get; init; }
    public required IReadOnlyDictionary<Difficulty, Life> LifeAt { get; init; }
    public bool ForbidEvenBids { get; init; }
    public int? Wizards { get; init; }
    public Mods Mods { get; init; }
    public Level Level { get; init; }
    public Level BystanderLevel { get; init; }
    public bool Ganged { get; init; }
    public bool Secret { get; init; }
    public Persona Persona { get; init; } = Persona.None;
    public int? FierceFrom { get; init; }
    public bool Drains { get; init; }
    public (double Life, double Factor, Mods Mods)? Rises { get; init; }
    /// <summary>What it says as it rises, and whether it is a woman: only told by a theme (Costumes.cs).</summary>
    public string? Rise { get; init; }
    /// <summary>So much of your damage bounces off in every round; what each trick of its side costs you besides; what every guest at its table who misses a bid costs it.</summary>
    public int Armour { get; init; }
    public int Stomps { get; init; }
    public long Shame { get; init; }
    // On the Road only (Road.cs).
    /// <summary>The life it is measured by there, when its place in the story asks for another (`Bosses.OnRoad`).</summary>
    public long? OnRoad { get; init; }
    /// <summary>It sings a keepsake to sleep; how many times as much its points cost you.</summary>
    public bool Lulls { get; init; }
    /// <summary>What the keepsake did that was out of play in a round.</summary>
    public string Slept { get; init; } = "slept through this round";
    public double Might { get; init; } = 1;
    public bool MayTrump { get; init; } = true;
    public Suit[] Extra { get; init; } = [];
    /// <summary>Instead of `Rounds`: the cards of every round.</summary>
    public int[]? Hands { get; init; }
    public bool She { get; init; }
    /// <summary>What it says: greet, hit, miss, youMiss, low, win, lose.</summary>
    public required IReadOnlyDictionary<string, string[]> Lines { get; init; }

    /// <summary>The boss at another difficulty: other life, other wits, the same character.</summary>
    public Boss At(Difficulty d) {
        if (d == Difficulty.Medium) return this;
        var p = Persona;
        if (d == Difficulty.Easy) return this with { Life = LifeAt[d], Level = Level.Medium, BystanderLevel = Level.Medium, Persona = p with { Sharp = 0, Budget = Math.Min(p.Budget ?? 60, 25) } };
        bool top = d == Difficulty.Challenge, ownBids = p.Nerve != 0 || p.Zero;
        return this with {
            Life = LifeAt[d], Level = Level.Hard, BystanderLevel = top ? Level.Hard : BystanderLevel, Ganged = top,
            Persona = p with {
                Nerve = p.Nerve * (top ? 0.3 : 0.6), Sharp = ownBids ? 0 : Math.Max(p.Sharp, top ? 150 : 80), Budget = Math.Max(p.Budget ?? 0, top ? 500 : 250),
                Cares = new Dictionary<string, double>(p.Cares) { [Battle.You] = Math.Min(p.Cares.GetValueOrDefault(Battle.You), top ? -0.5 : -0.3) },
            },
        };
    }
}

public static class Bosses {
    public static readonly IReadOnlyList<Boss> All = Load();
    /// <summary>Five who were on the Road first, and are a little different there.</summary>
    static readonly IReadOnlyList<Boss> onTheRoad = [.. Road.Data.GetProperty("bosses").EnumerateArray().Select(Read)];
    /// <summary>As it plays in the story.</summary>
    public static Boss ById(string id) => All.First(b => b.Id == id);
    /// <summary>As it plays on the Road. `echo`: Nerine sings there as in the story, with stacked decks (on the two long roads, D-201).</summary>
    public static Boss OnRoad(string id, bool echo = false) => (echo && id == "siren" ? null : onTheRoad.FirstOrDefault(b => b.Id == id)) ?? (ById(id) is { OnRoad: { } life } b ? b with { Life = b.Life with { Boss = life } } : ById(id));

    static Boss[] Load() {
        using var s = typeof(Bosses).Assembly.GetManifestResourceStream("bosses.json")!;
        using var doc = JsonDocument.Parse(s);
        return [.. doc.RootElement.EnumerateArray().Select(Read)];
    }
    static string Str(JsonElement e, string n) => e.GetProperty(n).GetString()!;
    internal static string[] Words(JsonElement e) => [.. e.EnumerateArray().Select(x => x.GetString()!)];
    internal static Twist[] TwistsOf(JsonElement e) => [.. e.EnumerateArray().Select(t => new Twist(Str(t, "title"), Str(t, "text"), On(t, "modifier")))];
    internal static Dictionary<string, string[]> LinesOf(JsonElement e) => e.EnumerateObject().ToDictionary(x => x.Name, x => Words(x.Value));
    static bool On(JsonElement e, string n) => e.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.True;
    static int? Int(JsonElement e, string n) => e.TryGetProperty(n, out var v) ? v.GetInt32() : null;
    static double Num(JsonElement e, string n) => e.TryGetProperty(n, out var v) ? v.GetDouble() : 0;
    static Life Lives(JsonElement e) => new(e.GetProperty("you").GetInt32(), e.GetProperty("boss").GetInt32());
    static Level LevelOf(string s) => s switch { "easy" => Level.Easy, "medium" => Level.Medium, _ => Level.Hard };
    static Mods ModsOf(JsonElement e) => !e.TryGetProperty("modifiers", out var m) ? 0
        : (On(m, "halfBlind") ? Mods.HalfBlind : 0) | (On(m, "teams") ? Mods.Teams : 0) | (On(m, "sideBets") ? Mods.SideBets : 0) | (On(m, "doubleEdge") ? Mods.DoubleEdge : 0) | (On(m, "chaos") ? Mods.Chaos : 0) | (On(m, "wild") ? Mods.Wheel : 0) | (On(m, "stacked") ? Mods.Stacked : 0);

    static Boss Read(JsonElement b) {
        var o = b.GetProperty("options");
        var p = b.GetProperty("persona");
        var at = b.GetProperty("lifeAt");
        return new() {
            Id = Str(b, "id"), Name = Str(b, "name"), Title = Str(b, "title"), Card = b.GetProperty("card").ToString(), Strategy = Str(b, "strategy"),
            Twists = TwistsOf(b.GetProperty("twists")),
            Heads = Words(b.GetProperty("heads")), Bystanders = Words(b.GetProperty("bystanders")), Rounds = b.GetProperty("rounds").GetInt32(), Life = Lives(b.GetProperty("life")),
            LifeAt = new Dictionary<Difficulty, Life> { [Difficulty.Easy] = Lives(at.GetProperty("easy")), [Difficulty.Hard] = Lives(at.GetProperty("hard")), [Difficulty.Challenge] = Lives(at.GetProperty("challenge")) },
            Armour = Int(b, "armour") ?? 0, Stomps = Int(b, "stomps") ?? 0, Shame = Int(b, "shame") ?? 0, OnRoad = Int(b, "road"), Mate = b.TryGetProperty("mate", out var mate) ? mate.GetString() : null, Lulls = On(b, "lulls"), MayTrump = !o.TryGetProperty("mayTrumpInsteadOfFollowing", out var may) || may.GetBoolean(),
            Extra = o.TryGetProperty("extraSuits", out var extra) ? [.. extra.EnumerateArray().Select(x => x.GetString() == "white" ? Suit.White : Suit.Black)] : [],
            ForbidEvenBids = On(o, "forbidBidSumEqualsHandSize"), Wizards = Int(o, "wizards"), Mods = ModsOf(o),
            Level = LevelOf(Str(b, "level")), BystanderLevel = LevelOf(Str(b, "bystanderLevel")), Secret = On(b, "secret"), FierceFrom = Int(b, "fierceFrom"), Drains = On(b, "drains"),
            Rises = b.TryGetProperty("rises", out var r) ? (Num(r, "life"), Num(r, "factor"), ModsOf(r)) : null,
            Persona = new() {
                Nerve = Num(p, "nerve"), Sharp = Int(p, "sharp") ?? 0, Zero = On(p, "zero"), Budget = Int(p, "budget"),
                Cares = p.TryGetProperty("cares", out var c) ? c.EnumerateObject().ToDictionary(x => x.Name, x => x.Value.GetDouble()) : [],
            },
            Lines = LinesOf(b.GetProperty("lines")),
        };
    }
}

/// <summary>
/// What one round did to both sides, and the life left after it. What the boss's own rules had to do with it: `Bounced` off its stone,
/// `Stomped` by its feet, `Shamed` by its guests, and `Slip`: what it lost by its own missed bid.
/// </summary>
public record Blow(int Round, long ToBoss, int ToYou, int Healed, int You, long Boss, bool Rose, int Bounced = 0, int Stomped = 0, long Shamed = 0, double Slip = 0);

/// <summary>How a battle stands after the rounds played so far.</summary>
public sealed class Battle {
    public const string You = "you", TheBoss = "boss", Mate = "mate";
    public int YourLife { get; }
    public long BossLife { get; }
    public Life Max { get; }
    public IReadOnlyList<Blow> Blows { get; }
    /// <summary>True: you have won. Null while it goes on.</summary>
    public bool? Won { get; }
    /// <summary>Nobody is ahead at the end: the dice decide.</summary>
    public bool Draw { get; }
    /// <summary>It has risen again.</summary>
    public bool Risen { get; }
    /// <summary>One star for winning, two with a third of your life left, three with two thirds.</summary>
    public int Stars => Won != true ? 0 : YourLife >= Max.You * 2 / 3.0 ? 3 : YourLife >= Max.You / 3.0 ? 2 : 1;

    internal static bool BossSide(string id) => id == TheBoss || id.StartsWith("head", StringComparison.Ordinal);

    /// <summary>A fight on the Road, where more than the points counts: Road.cs has worked it out.</summary>
    internal Battle(int you, long boss, Life max, IReadOnlyList<Blow> blows, bool? won, bool draw, bool risen) => (YourLife, BossLife, Max, Blows, Won, Draw, Risen) = (you, boss, max, blows, won, draw, risen);
    /// <summary>`diceWinner`: the seat that won the dice after a draw.</summary>
    public Battle(Boss boss, IReadOnlyList<Player> players, IReadOnlyList<RoundResult> history, int? diceWinner = null) {
        Max = boss.Life;
        int you = Max.You, me = Seat(players, You);
        long his = Max.Boss;
        var blows = new List<Blow>();
        int[] theirs = [.. Enumerable.Range(0, players.Count).Where(s => BossSide(players[s].Id))], guests = [.. Enumerable.Range(0, players.Count).Where(s => s != me && !BossSide(players[s].Id))];
        int[] ours = boss.Mate is null ? [me] : [me, Seat(players, Mate)];
        foreach (var r in history) {
            if (Won is not null || Draw) break;
            double factor = r.Round >= boss.FierceFrom ? 1.5 : Risen ? boss.Rises!.Value.Factor : 1, share = 1.0 / Math.Max(1, theirs.Length);
            double won = ours.Sum(s => Math.Max(0, r.Delta[s])) / (double)ours.Length, lost = ours.Sum(s => Math.Max(0, -r.Delta[s])) / (double)ours.Length;
            double gain = theirs.Sum(s => Math.Max(0, r.Delta[s])) * share, loss = theirs.Sum(s => Math.Max(0, -r.Delta[s])) * share;
            // Stone stops your blows, not what he does to himself.
            double bounced = Math.Min(boss.Armour, won);
            int stomped = boss.Stomps * theirs.Sum(s => r.Won[s]);
            long shamed = boss.Shame == 0 ? 0 : boss.Shame * guests.Count(r.Missed);
            int toBoss = Rules.Round((won - bounced + loss + shamed) * factor), toYou = Rules.Round((lost + gain + stomped) * factor);
            his = Math.Max(0, his - toBoss);
            you = Math.Max(0, you - toYou);
            int healed = boss.Drains && his > 0 ? (int)Math.Min(Max.Boss - his, Rules.Round(lost * factor)) : 0;
            his += healed;
            bool rose = boss.Rises is not null && !Risen && his == 0;
            if (rose) { Risen = true; his = Rules.Round(Max.Boss * boss.Rises!.Value.Life); }
            blows.Add(new(r.Round, toBoss, toYou, healed, you, his, rose, (int)bounced, stomped, shamed, Rules.Round(loss)));
            if (you == 0 && his == 0) Draw = true;
            else if (his == 0) Won = true;
            else if (you == 0) Won = false;
        }
        // Out of rounds: the greater share of life wins.
        if (Won is null && !Draw && history.Count >= boss.Rounds) {
            long lead = you * Max.Boss - his * Max.You;
            if (lead != 0) Won = lead > 0; else Draw = true;
        }
        if (Draw && diceWinner is { } w) Won = w == me;
        (YourLife, BossLife, Blows) = (you, his, blows);
    }

    static int Seat(IReadOnlyList<Player> players, string id) { for (int i = 0; i < players.Count; i++) if (players[i].Id == id) return i; return -1; }

    /// <summary>The seats of a battle: the boss sits opposite you. Two against two: there your partner sits.</summary>
    public static Player[] Players(Boss boss, string yourName) {
        Player[] others = [.. boss.Heads.Select((n, i) => new Player($"head{i + 2}", n)), .. boss.Bystanders.Select((n, i) => new Player($"guest{i + 1}", n))];
        if (boss.Mate is { } mate) return [new(You, yourName), new(TheBoss, boss.Name), new(Mate, mate), .. others];
        int left = (others.Length + 1) / 2;
        return [new(You, yourName), .. others[..left], new(TheBoss, boss.Name), .. others[left..]];
    }
    public static Game Start(Boss boss, string yourName, uint seed, int firstDealer) {
        var players = Players(boss, yourName);
        return Game.Start(players, ConfigOf(boss, players.Length, firstDealer), seed);
    }
    internal static Config ConfigOf(Boss boss, int players, int firstDealer) => new Setup {
        Players = players, Rounds = boss.Hands is null ? boss.Rounds : null, Hands = boss.Hands, FirstDealer = firstDealer, ForbidEvenBids = boss.ForbidEvenBids, Wizards = boss.Wizards, Mods = boss.Mods, MayTrump = boss.MayTrump, Extra = boss.Extra,
    }.Build();
    /// <summary>How another seat plays in this battle.</summary>
    public static (Level Level, Persona Persona) BotFor(Boss boss, string id) {
        // Whatever the difficulty: your partner is on your side. (Your points count for them as much as their own: Imagined knows the teams.)
        if (id == Mate) return (boss.BystanderLevel, new() { Budget = 120, Sharp = 40, Cares = new Dictionary<string, double> { [TheBoss] = -0.3, ["head2"] = -0.3 } });
        if (!BossSide(id)) return (boss.BystanderLevel, boss.Ganged ? new() { Budget = 200, Cares = new Dictionary<string, double> { [You] = -0.6, [TheBoss] = 0.4 } } : Persona.None);
        // The heads of one beast want each other to succeed.
        var cares = new Dictionary<string, double>();
        if (boss.Heads.Length > 0) foreach (var h in (string[])[TheBoss, .. boss.Heads.Select((_, i) => $"head{i + 2}")]) if (h != id) cares[h] = 0.6;
        foreach (var (k, v) in boss.Persona.Cares) cares[k] = v;
        return (boss.Level, boss.Persona with { Cares = cares });
    }
    /// <summary>Deals the next round. A boss that has risen brings its new rules with it.</summary>
    public static Game Next(Boss boss, Game g) => (boss.Rises is { } r && new Battle(boss, g.Players, g.History).Risen ? g.With(r.Mods) : g).Apply(-1, new Move.Next());
    /// <summary>A draw: you and the boss toss the coin for it, and you call.</summary>
    public static Game Toss(Game g) => g.WithDuel(Seat(g.Players, You), Seat(g.Players, TheBoss));
}
