// The Road (D-157, D-162; road.ts): a run against 6 to 15 bosses, or without an end (D-179), with one life, and a keepsake to choose before every fight.
// Here are its rules: the keepsakes and what they do in a round, who stands where, and how a fight goes. The words and the
// numbers are the web version's (data/road.json, made by tools/share.mjs). A run and how it is kept: RoadRun.cs.
using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace JestersGambit.Engine;

/// <summary>What a keepsake is for: it hits harder, protects you, gives life, or has to do with the cards.</summary>
public enum Trait { Blade, Shield, Heart, Eye }
/// <summary>A keepsake in the words for so many of them. `Use`: you use it yourself, at this moment ("any", "beforeBid", "afterBids", "afterRound"), once in every `Per` ("fight", "round"); `Needs`: what you choose then ("player", "card", "oneMoreOrLess", "suit").</summary>
public sealed record Keepsake(string Id, Trait Kind, string Name, string Gain, string When, string Tale, bool Treasure, string? Use, string? Per, string? Needs, int Most, int Many) {
    /// <summary>Also on the endless road; not on it; and only found after this road was walked to its end (D-177).</summary>
    public bool Strict { get; init; } public bool Finite { get; init; } public RoadLevel? Behind { get; init; }
    /// <summary>What it does multiplies, and so do several of them.</summary>
    public bool Multiplies { get; init; }
    /// <summary>"Once", or as often as you have it: every one of them can be used.</summary>
    public static string Often(int many) => many switch { 1 => "Once", 2 => "Twice", _ => $"{many} times" };
    /// <summary>All of it in one go: "+20 damage when you bid 0 and keep it."</summary>
    public string Text => $"{Gain}{(char.IsAsciiLetterLower(When[0]) ? " " : ". ")}{When}{(Per is null ? "" : $" {Often(Many)} in every {Per}.")}";
}
/// <summary>Four roads, named like the difficulties of the story, and one without an end, where the bosses play as on the longest (D-179).</summary>
public enum RoadLevel { Easy, Medium, Hard, Challenge, Endless }
/// <summary>One of the roads. The bosses get stronger on the way: the share of the life they have in the story, for the first and for the last. `Might`: how many times as much the points of the last one cost you. Without an end these are for the fifteenth, and after it both go on.</summary>
public sealed record RoadPlan(int Bosses, double From, double To, double Might) {
    public const int NoEnd = int.MaxValue;
    public bool Ends => Bosses != NoEnd;
    int Last => (Ends ? Bosses : Road.Lap) - 1;
    /// <summary>The same step from boss to boss, as a share of the one before. Without an end the steps grow, too. (Step by step, as in the web version, for the very same number.)</summary>
    public double Strength(int beaten) {
        double step = 1, all = 1;
        if (!Ends) for (int i = Last; i < beaten; i++) { step *= 1 + Road.Steeper; all *= step; }
        return From * Math.Pow(To / From, beaten / (double)Last) * all;
    }
    /// <summary>In steps of a tenth, so that it can be said.</summary>
    public double MightAt(int beaten) {
        double all = 1 + (Might - 1) * beaten / Last;
        if (!Ends) for (int i = Road.Lap; i <= beaten; i++) all *= 1 + Road.Fiercer;
        return Rules.Whole(10 * all) / 10.0;
    }
}

public static partial class Road {
    internal static readonly JsonElement Data = Load();
    static JsonElement Load() {
        using var s = typeof(Road).Assembly.GetManifestResourceStream("road.json")!;
        return JsonDocument.Parse(s).RootElement;
    }
    static int Number(string part, string name) => Data.GetProperty(part).GetProperty(name).GetInt32();
    /// <summary>Your life at the start, what comes back after every win, and what a rest gives instead of a keepsake.</summary>
    public static readonly int Life = Number("road", "life"), Heal = Number("road", "heal"), Rest = Number("road", "rest"), Basket = Number("road", "basket");
    /// <summary>Short fights: 3 cards in the first round, one more in each, and from the fifth on always 7.</summary>
    public static readonly int[] Hands = [.. Data.GetProperty("hands").EnumerateArray().Select(x => x.GetInt32())];
    static readonly Dictionary<string, double> worth = Data.GetProperty("worth").EnumerateObject().ToDictionary(x => x.Name, x => x.Value.GetDouble());
    static readonly JsonElement endless = Data.GetProperty("endless");
    /// <summary>A round of all fifteen on the endless road; how much steeper it gets with every boss after them, and how much harder they hit.</summary>
    public static readonly int Lap = endless.GetProperty("lap").GetInt32();
    internal static readonly double Steeper = endless.GetProperty("steeper").GetDouble(), Fiercer = endless.GetProperty("fiercer").GetDouble();
    /// <summary>No life and no blow is bigger than this.</summary>
    public static readonly long Huge = (long)endless.GetProperty("huge").GetDouble();
    static readonly RoadPlan[] plans = [.. Enum.GetNames<RoadLevel>().Select(n => Data.GetProperty("levels").GetProperty(n.ToLowerInvariant())).Select(l => new RoadPlan(l.GetProperty("bosses") is { ValueKind: JsonValueKind.Number } n ? n.GetInt32() : RoadPlan.NoEnd, l.GetProperty("from").GetDouble(), l.GetProperty("to").GetDouble(), l.GetProperty("might").GetDouble()))];
    public static RoadPlan Plan(RoadLevel level) => plans[(int)level];
    /// <summary>How the bosses play there: as in the story at this difficulty.</summary>
    public static Difficulty Plays(RoadLevel level) => level == RoadLevel.Endless ? Difficulty.Challenge : (Difficulty)level;
    /// <summary>The four that have an end.</summary>
    public static readonly RoadLevel[] Four = [RoadLevel.Easy, RoadLevel.Medium, RoadLevel.Hard, RoadLevel.Challenge];

    // ---- the keepsakes --------------------------------------------------------------------------------
    static readonly JsonElement[] written = [.. Data.GetProperty("keepsakes").EnumerateArray()];
    /// <summary>All of them, in the order in which they are always listed.</summary>
    public static readonly string[] Ids = [.. written.Select(k => k.GetProperty("id").GetString()!)];
    static readonly Dictionary<string, JsonElement> all = written.ToDictionary(k => k.GetProperty("id").GetString()!);
    static readonly ConcurrentDictionary<(string, int), Keepsake> made = new();
    public static bool Knows(string? id) => id is not null && all.ContainsKey(id);
    /// <summary>"1.5", "2.25", "11.39"</summary>
    public static string InShort(double n) => (Rules.Whole(n * 100) / 100.0).ToString(CultureInfo.InvariantCulture);
    /// <summary>In the words for so many of them: three Empty Purses together say "+60 damage".</summary>
    public static Keepsake Of(string id, int many = 1) => made.GetOrAdd((id, Math.Max(1, many)), key => {
        var (k, n) = (all[key.Item1], key.Item2);
        string? Word(string of) => k.TryGetProperty(of, out var v) ? v.GetString() : null;
        bool Is(string of) => k.TryGetProperty(of, out _);
        // A number in {} is added for every one you have, one in [] multiplied. From the second one on there may be other words.
        string Count(string s) => Times().Replace(Plus().Replace(s, m => $"{int.Parse(m.Groups[1].Value) * n}"), m => InShort(Math.Pow(double.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture), n)));
        string Say(string of) => Count(n > 1 && k.TryGetProperty("more", out var more) && more.TryGetProperty(of, out var other) ? other.GetString()! : Word(of)!);
        return new(key.Item1, Enum.Parse<Trait>(Word("kind")!, true), Word("name")!, Say("gain"), Say("when"), Word("tale")!, Is("treasure"), Word("use"), Word("per"), Word("needs"), k.TryGetProperty("most", out var most) ? most.GetInt32() : 1, n) {
            Strict = Is("strict"), Finite = Is("finite"), Behind = Word("behind") is { } b ? Enum.Parse<RoadLevel>(b, true) : null, Multiplies = Word("gain")!.Contains('['),
        };
    });
    [GeneratedRegex(@"\{(\d+)\}")] private static partial Regex Plus();
    [GeneratedRegex(@"\[([\d.]+)\]")] private static partial Regex Times();
    /// <summary>So many of them can be in your bag. On the endless road there is (almost) no end to what hits harder and what gives life.</summary>
    public static int Most(string id, RoadLevel level = RoadLevel.Medium) {
        var k = Of(id);
        if (level != RoadLevel.Endless || k.Most == 1 || k.Strict || k.Kind is not (Trait.Blade or Trait.Heart)) return k.Most;
        return k.Multiplies ? 5 : int.MaxValue;
    }
    public static int Many(IReadOnlyList<string> kit, string id) { int n = 0; foreach (var k in kit) if (k == id) n++; return n; }
    /// <summary>The most life you can have, with this many bosses beaten.</summary>
    public static int LifeWith(IReadOnlyList<string> kit, int beaten = 0) => Life + (int)worth["heart"] * Many(kit, "heart") + (int)worth["acorn"] * Many(kit, "acorn") * beaten;
    /// <summary>What was found behind the end of this road.</summary>
    public static string[] FoundBehind(RoadLevel level) => [.. Ids.Where(id => Of(id).Behind == level)];

    // ---- who stands where -----------------------------------------------------------------------------
    /// <summary>Three bosses to a stretch, and behind the third a treasure.</summary>
    const int Stretch = 3;
    /// <summary>Everybody but the last one, from the simplest rules to the meanest.</summary>
    static readonly string[] onTheRoad = ["goblin", "queen", "witch", "crusader", "golem", "basilisk", "hydra", "kraken", "sphinx", "giant", "dragon", "lich", "siren", "jester"];
    /// <summary>On the two long roads Dax and King Ralf walk along, too (D-201): there are more of them than places.</summary>
    static readonly string[] onTheLongRoads = ["goblin", "queen", "witch", "crusader", "golem", "basilisk", "hydra", "kraken", "sphinx", "giant", "demon", "dragon", "king", "lich", "siren", "jester"];
    const string atTheEnd = "wizard";
    /// <summary>The first eight of them come every time, so that the road begins as gently as it did; two of the others stay at home.</summary>
    const int always = 8;
    /// <summary>So many can be met on the Road, and so many there were before those two came: a run that began then goes on with them (`Run.Folk`).</summary>
    public const int Folk = 17, Fifteen = 15;
    /// <summary>Is it one of the two long roads, with the new ones on it? `folk`: how many there were when the run began.</summary>
    static bool Long(RoadLevel level, int folk) => folk > Fifteen && level is (RoadLevel.Challenge or RoadLevel.Endless);
    static T[] Shuffled<T>(IEnumerable<T> items, Rng rng) { var a = items.ToArray(); rng.Shuffle(a); return a; }

    /// <summary>The list is cut into as many pieces as there are places, and one of each piece is there. Within a stretch of three they are shuffled, but not on the shortest road. On the two long ones two of the meaner ones stay at home every time, by lot.</summary>
    public static string[] Order(uint seed, RoadLevel level, int lap = 0, int folk = Folk) {
        bool wide = Long(level, folk);
        var walk = wide ? onTheLongRoads : onTheRoad;
        // The endless road is the longest one again and again: from the second round on in any order, but the last of the fifteen stays the last.
        if (level == RoadLevel.Endless) return lap > 0 ? [.. Shuffled(walk, new Rng(Rng.Mix(Rng.Mix(seed, 0x20ad), (uint)lap))).Take(Lap - 1), atTheEnd] : Order(seed, RoadLevel.Challenge, 0, folk);
        var rng = new Rng(Rng.Mix(seed, 0x20ad));
        int places = Plan(level).Bosses - 1;
        string[] home = wide ? Shuffled(walk[always..], new Rng(Rng.Mix(Rng.Mix(seed, 0x20ad), 0x4073e)))[(places - always)..] : [], come = [.. walk.Where(id => !home.Contains(id))];
        int Cut(int i) => Rules.Round(i * come.Length / (double)places);
        string[] there = [.. Enumerable.Range(0, places).Select(i => Shuffled(come[Cut(i)..Cut(i + 1)], rng)[0])];
        var order = new List<string>();
        for (int i = 0; i < places; i += Stretch) { var some = there[i..Math.Min(places, i + Stretch)]; order.AddRange(level == RoadLevel.Easy ? some : Shuffled(some, rng)); }
        return [.. order, atTheEnd];
    }
    /// <summary>Who stands at this place. Nobody, if the road has ended before it.</summary>
    public static string? BossIdAt(uint seed, RoadLevel level, int beaten, int folk = Folk) => level == RoadLevel.Endless ? Order(seed, level, beaten / Lap, folk)[beaten % Lap] : beaten < Plan(level).Bosses ? Order(seed, level, 0, folk)[beaten] : null;
    /// <summary>Does a treasure wait here? After every third boss.</summary>
    public static bool TreasureAt(int beaten) => beaten > 0 && beaten % Stretch == 0;
    /// <summary>The three keepsakes to choose from. Never one that you can't use another of; one that you have already comes twice as often as a new one, and so does what was found behind the roads that were walked before this run (`open`).</summary>
    public static string[] Offer(uint seed, int beaten, IReadOnlyList<string> kit, RoadLevel level = RoadLevel.Medium, IReadOnlyList<RoadLevel>? open = null) {
        var rng = new Rng(Rng.Mix(Rng.Mix(seed, 0x9f1), (uint)beaten));
        bool treasure = TreasureAt(beaten);
        var pool = Ids.Select(id => Of(id)).Where(k => k.Treasure == treasure && !(k.Finite && level == RoadLevel.Endless) && (k.Behind is not { } b || open?.Contains(b) == true) && Many(kit, k.Id) < Most(k.Id, level))
            .SelectMany(k => k.Behind is not null || (kit.Contains(k.Id) && !treasure) ? [k.Id, k.Id] : (string[])[k.Id]);
        return [.. Shuffled(pool, rng).Distinct().Take(3)];
    }
    /// <summary>In fives, and in bigger steps where it gets long: nobody needs to know the last digit of a million.</summary>
    static long RoundLife(double life) {
        life = Math.Min(Huge, life);
        double unit = 5;
        while (life / unit > 20_000) unit *= 10;
        return (long)Math.Min(Huge, Math.Max(5, Math.Floor(life / unit + .5) * unit));
    }
    /// <summary>The boss as it stands at this place of the road. Its life for you is the most you can have.</summary>
    public static Boss BossAt(string id, int beaten, IReadOnlyList<string> kit, RoadLevel level, int folk = Folk) {
        var known = Bosses.OnRoad(id, Long(level, folk));
        var boss = known.At(Plays(level));
        double strength = Plan(level).Strength(beaten) * (kit.Contains("thumb") ? 2 / 3.0 : 1);
        boss = boss with { Might = Plan(level).MightAt(beaten), Rounds = Hands.Length, Hands = Hands, Life = new(LifeWith(kit, beaten), RoundLife(known.Life.Boss * strength)) };
        // His life grows on the way, and what a guest costs him grows with it: a fortieth of it.
        if (boss.Shame > 0) boss = boss with { Shame = Math.Max(1, Rules.Whole(boss.Life.Boss / 40.0)), Twists = [.. boss.Twists.Select(t => t with { Text = ShameHere(t.Text) })] };
        // The fire starts at five cards, as in the story; here that is the third round.
        return boss.FierceFrom is not { } from ? boss : boss with { FierceFrom = Array.IndexOf(Hands, from) + 1, Twists = [.. boss.Twists.Select(t => t with { Text = t.Text.Replace($"round {from}", $"round {Array.IndexOf(Hands, from) + 1}") })] };
    }

    /// <summary>The rule of King Ralf in the words for the Road, whatever the theme calls it.</summary>
    public static string ShameHere(string text) => CostsHim().Replace(text, "costs him a fortieth of his life");
    [GeneratedRegex(@"costs him \d+ life")] private static partial Regex CostsHim();
    /// <summary>What a song can put to sleep: what does its work when a round is over, and is not gone for good without it.</summary>
    static bool Lulled(string id) => Of(id) is { Kind: not Trait.Eye, Use: null } && id is not ("heart" or "basket" or "candle" or "thumb" or "acorn" or "feather");
    /// <summary>The keepsake that does nothing in this round of the fight, all of its kind. It is known as soon as the cards are dealt.</summary>
    public static string? Asleep(Boss boss, uint seed, int round, IReadOnlyList<string> kit) {
        if (!boss.Lulls) return null;
        string[] some = [.. Ids.Where(id => kit.Contains(id) && Lulled(id))];
        return some.Length == 0 ? null : some[(int)Math.Floor(new Rng(Rng.Mix(Rng.Mix(seed, 0x511), (uint)round)).Next() * some.Length)];
    }
    /// <summary>The coin for this round of this fight: it has fallen before you toss it, so that nothing changes when the program is closed in between.</summary>
    public static bool Doubles(uint seed, int round) => new Rng(Rng.Mix(Rng.Mix(seed, 0xc01), (uint)round)).Next() < .5;
    /// <summary>Your life when you go on after a win. Won by the toss with nothing left, you get up again.</summary>
    public static int AfterWin(RoadBattle b, IReadOnlyList<string> kit, int beaten) => Math.Min(LifeWith(kit, beaten), Math.Max(1, b.You) + Heal + Basket * Many(kit, "basket") + (int)worth["acorn"] * Many(kit, "acorn"));
    /// <summary>What a fight is worth as it stands, so that two runs can be compared (D-178). `beaten`: before it.</summary>
    public static RoadPoints Points(RoadLevel level, int beaten, RoadBattle b, IReadOnlyList<RoadRound> rounds) {
        var p = endless.GetProperty("points");
        int Per(string name) => p.GetProperty(name).GetInt32();
        var real = rounds.Where(r => !r.Undone).ToList();
        bool won = b.Won == true;
        int boss = won ? Per("boss") + Per("further") * beaten : (int)Math.Floor(Per("lost") * (1 - b.Boss / (double)b.Max.Boss));
        int bids = Per("bid") * real.Count(r => r.Result.Bids[r.Result.HandFrom?[0] ?? 0] == r.Result.Won[0]);
        int life = won ? Rules.Round(Per("life") * b.You / (double)b.Max.You) : 0, fast = won ? Per("fast") * Math.Max(0, Per("rounds") - real.Count) : 0, end = won && beaten + 1 == Plan(level).Bosses ? Per("end") : 0;
        double times = p.GetProperty("level").GetProperty(level.ToString().ToLowerInvariant()).GetDouble();
        return new(boss, bids, life, fast, end, times, Rules.Whole((boss + bids + life + fast + end) * times));
    }
    /// <summary>What the three stars of a run take on this road, and how many so many points are worth: by the points alone (D-180).</summary>
    public static long[] StarsAt(RoadLevel level) => [.. endless.GetProperty("stars").GetProperty(level.ToString().ToLowerInvariant()).EnumerateArray().Select(n => n.GetInt64())];
    public static int Stars(RoadLevel level, long points) => StarsAt(level).Count(n => points >= n);

    /// <summary>How little a card is worth in your hand: the lowest number that isn't trump first, then trumps.</summary>
    internal static int Worth(Card c, Suit? trump) => c.Kind == Kind.Jester ? 0 : c.Kind == Kind.Wizard ? 10_000 : c.Rank + (c.Suit == trump ? 100 : 0);

    // ---- a round with everything you carry --------------------------------------------------------------
    internal readonly record struct Moment {
        public int Bid { get; init; } public int Won { get; init; } public int BossBid { get; init; } public bool BossMissed { get; init; }
        /// <summary>Everybody at the table but you who missed their bid.</summary>
        public int Others { get; init; }
        /// <summary>Tricks you won with a 1 to 6, Jesters and Sorcerers you played, and whether the first trick, the last and the Crown's were yours.</summary>
        public int Small { get; init; } public int Jesters { get; init; } public int Sorcerers { get; init; } public bool First { get; init; } public bool Last { get; init; } public bool Crown { get; init; }
        /// <summary>All bids together are as many as the tricks.</summary>
        public bool Even { get; init; }
        /// <summary>Under chaos you play for somebody else's bid: too few tricks cost them their points, not you.</summary>
        public bool Passed { get; init; }
        /// <summary>What the round is worth to you by the card game, and what the boss's side makes and loses.</summary>
        public double Yours { get; init; } public bool Doubled { get; init; } public double Gain { get; init; } public double Loss { get; init; } public double Guests { get; init; }
        /// <summary>Two against two: what your partner scores or loses, already halved. `Yours` is halved then, too, and `Part` says so: 0.5. (0: it is all yours.)</summary>
        public double Mate { get; init; } public double Part { get; init; }
        /// <summary>What the boss's steps cost you, and how much every blow counts.</summary>
        public double Stomp { get; init; } public double Factor { get; init; }
        public int Life { get; init; } public int Max { get; init; } public int Beads { get; init; } public long BossMax { get; init; }
        /// <summary>Rounds of this fight before this one (those that never happened don't count), missed bids that a net was there for, and bosses beaten.</summary>
        public int Past { get; init; } public int Missed { get; init; } public int Beaten { get; init; }
    }
    /// <summary>`Base`: by the card game alone. `Own`: the part of `Hurt` that is your own missed bid. `Near`: off by one, with a Steady Hand.</summary>
    internal readonly record struct Outcome(long Base, double Hit, double Hurt, int Heal, double Own, double Times, bool Kept, bool Near, List<Deed> Deeds);

    internal static Outcome Round(IReadOnlyList<string> kit, Moment m) {
        var deeds = new List<Deed>();
        int N(string id) => Many(kit, id);
        bool Has(string id) => kit.Contains(id);
        double W(string id) => worth[id];
        bool kept = m.Bid == m.Won, near = !kept && Has("steady") && Math.Abs(m.Bid - m.Won) == 1, dry = m.Past == 0 && Has("umbrella");
        double yours = m.Yours, most = 0, start = Math.Max(0, yours), part = (m.Doubled ? 2 : 1) * (m.Part == 0 ? 1 : m.Part);
        // Your partner's points hit with yours, and their missed bid hurts you; only yours is one that a keepsake forgives.
        double help = Math.Max(0, m.Mate), harm = Math.Max(0, -m.Mate);
        if (near) {
            double half = Math.Floor(Rules.Score(m.Bid, m.Bid) / 2.0 * part + .5);
            // What the missed bid has cost you comes back.
            if (!(m.Passed && m.Won < m.Bid)) yours -= Rules.Score(m.Bid, m.Won) * part;
            start = Math.Max(0, yours);
            yours += half;
            most = Math.Max(0, yours) - start;
            if (most > 0) deeds.Add(new("steady", Hit: (long)most));
        }
        double hit = Math.Max(0, yours) + help, own = Math.Max(0, -yours), times = 1;
        int heal = 0;
        // `much`: for each of them.
        void Strike(string id, double much) { double whole = Math.Floor(much * N(id) + .5); if (whole > 0) { hit += whole; most = Math.Max(most, whole); deeds.Add(new(id, Hit: (long)whole)); } }
        void Mend(string id, double much) { if (Has(id) && much > 0) { int whole = (int)much * N(id); heal += whole; deeds.Add(new(id, Heal: whole)); } }
        if (kept) {
            Strike("stone", W("stone"));
            if (m.Bid == 0) Strike("purse", W("purse"));
            if (m.Bid % 2 == 1) Strike("sock", W("sock"));
            Strike("horn", W("horn") * m.Bid);
            Strike("beads", W("beads") * (m.Beads + 1));
            if (m.Even) Strike("chair", W("chair"));
            Strike("snowball", W("snowball") * m.Beaten);
            Strike("bear", Math.Floor(m.Life / W("bear")));
            Mend("soup", W("soup"));
        } else if (!near) {
            if (own > 0 && Has("paper")) { int more = Rules.Round(own / 2 * N("paper")); own += more; deeds.Add(new("paper", Hurt: more)); }
            // Under the umbrella there is nothing to catch.
            if (own > 0 && !dry && m.Missed < N("net")) { deeds.Add(new("net", Hurt: -(int)own)); own = 0; }
            Strike("plates", W("plates"));
        }
        Strike("magpie", W("magpie") * m.Won);
        if (m.First) Strike("bird", W("bird"));
        if (m.Last) Strike("word", W("word"));
        Strike("folk", W("folk") * m.Small);
        Strike("rattle", W("rattle") * m.Jesters);
        Strike("hat", W("hat") * m.Sorcerers);
        if (m.Crown) Strike("crown", W("crown"));
        if (m.BossMissed) Strike("salt", W("salt"));
        Strike("cat", W("cat") * m.Others);
        if (m.Won == 0) Mend("slippers", W("slippers"));
        Mend("herbs", W("herbs"));
        double hurt = own + harm + m.Gain + m.Stomp, brittle = Has("glass") ? Math.Floor(hurt * Math.Pow(W("brittle"), N("glass")) + .5) - hurt : 0;
        hurt += brittle;
        // So much less of it.
        void Ward(string id, double less) { if (Has(id) && less > 0) { hurt -= less; deeds.Add(new(id, Hurt: -Rules.Round(less))); } }
        if (kept) Ward("bridge", hurt / 2);
        Ward("coat", Math.Min(W("coat") * N("coat"), hurt));
        Ward("lid", hurt - W("lid") / m.Factor);
        if (dry) { Ward("umbrella", hurt); own = 0; }
        Strike("hedgehog", hurt / 3);
        if (Has("shadow") && most > 0) { hit += most; deeds.Add(new("shadow", Hit: (long)most)); }
        // Its own missed bid is part of the blow (D-202): multiplied with the rest.
        hit += m.Loss;
        // Everything is added up: now it is multiplied (D-176).
        void Grow(string id, double by) { if (Has(id) && by > 1 && hit > 0) { times *= by; deeds.Add(new(id, Times: by)); } }
        double Power(string id, int n) => Math.Pow(W(id), n);
        if (kept) {
            if (m.Bid == 0) Grow("throne", Power("throne", N("throne")));
            if (m.Bid == m.BossBid) Grow("mirror", Power("mirror", N("mirror")));
            if (m.Life < m.Max / 3.0) Grow("rat", Power("rat", N("rat")));
            Grow("paper", Power("paper", N("paper")));
            Grow("drum", 1 + W("drum") * N("drum") * (m.Beads + 1));
        }
        Grow("boots", 1 + W("boots") * N("boots") * m.Won);
        Grow("star", Power("star", N("star") * m.Sorcerers));
        if (m.Past % 2 == 1) Grow("jar", Power("jar", N("jar")));
        Grow("pack", 1 + W("pack") * N("pack") * kit.Count);
        Grow("shell", Power("shell", N("shell")));
        Grow("glass", Power("glass", N("glass")));
        if (brittle > 0) deeds.Add(new("glass", Hurt: Rules.Round(brittle)));
        hit = Math.Min(Huge, times > 1 ? Math.Floor(hit * times + .5) : hit);
        if (Has("leech") && hit > 0) Mend("leech", Math.Min(W("sip"), Math.Floor(hit * W("leech") + .5)));
        // What is a share of its life is not multiplied: with a full bag any boss would fall at once.
        double eaten = Math.Floor(m.BossMax * W("worm") * N("worm") + .5);
        if (eaten > 0) deeds.Add(new("worm", Hit: (long)eaten));
        hit += eaten + m.Guests;
        return new((long)start, hit, hurt, heal, own, times, kept, near, deeds);
    }
    internal static int Candle => (int)worth["candle"];
    internal static double Feather => worth["feather"];
}

/// <summary>How you come to a fight. `Burnt`: candles that have burnt down. `Seed`: of the fight, for whom the Siren sings to sleep.</summary>
public readonly record struct RoadStart(int Life, int Beads, int Burnt, int Beaten, uint Seed);
/// <summary>A round that is over. `Tricks`: what the result doesn't say. `Doubled`: how the coin fell, if you tossed it. `Undone`: the hourglass was turned. `Taken`: you leave it at that.</summary>
public sealed record RoadRound(RoundResult Result, IReadOnlyList<Trick> Tricks, bool? Doubled = null, bool Undone = false, bool Taken = false);
/// <summary>What a keepsake did in a round. `Times`: it has multiplied the whole blow; 0: it hasn't.</summary>
public sealed record Deed(string Id, long Hit = 0, int Hurt = 0, int Heal = 0, string? Text = null, double Times = 0);
/// <summary>What a fight is worth: for the boss, the bids you kept, the life you have left, being quick, and the whole road, all of it as many times as the road is hard.</summary>
public readonly record struct RoadPoints(int Boss, int Bids, int Life, int Fast, int End, double Times, long All);
public enum Afterwards { None, Double, Nothing, Undone }
/// <summary>`Base`: what the round was worth by the card game alone; `Mate`: two against two, what your partner's points hit for; `Slip`: what the boss has done to itself. `Mended`: what you got back. `Bounced`, `Stomped`, `Asleep`: what the boss's own rules did. `After`: this one is the coin or the hourglass, after the round itself.</summary>
public sealed record RoadBlow(int Round, long ToBoss, int ToYou, int Healed, int You, long Boss, bool Rose, int Mended, Deed[] Deeds, long Base = 0, long Mate = 0, string? Asleep = null, Afterwards After = Afterwards.None)
    : Blow(Round, ToBoss, ToYou, Healed, You, Boss, Rose);

/// <summary>The fight after these rounds: as in the story, but with what you brought and carry.</summary>
public sealed class RoadBattle {
    public int You { get; private set; }
    public long Boss { get; private set; }
    public Life Max { get; }
    public List<RoadBlow> Blows { get; } = [];
    public bool? Won { get; private set; }
    public bool Draw { get; private set; }
    public bool Risen { get; private set; }
    /// <summary>For the next fight.</summary>
    public int Beads { get; private set; }
    public int Burnt { get; private set; }
    /// <summary>Phoenix Feathers burnt in this one.</summary>
    public int Ashes { get; private set; }
    /// <summary>What can still be done about the last round.</summary>
    public bool MayToss { get; private set; }
    public bool MayUndo { get; private set; }
    /// <summary>Your life has run out, unless you do one of these.</summary>
    public bool LastChance { get; private set; }
    /// <summary>The same for the bars above the table (Fight.cs).</summary>
    public Battle Shown => new(You, Boss, Max, Blows, Won, Draw, Risen);

    /// <summary>`tossedBy`: whether you won the coin after a draw; null: it hasn't fallen.</summary>
    public RoadBattle(Boss boss, RoadStart start, IReadOnlyList<string> kit, IReadOnlyList<Player> players, IReadOnlyList<RoadRound> rounds, bool? tossedWon = null) {
        const int me = 0;
        Max = boss.Life;
        (You, Boss, Beads, Burnt) = (Math.Min(start.Life, Max.You), Max.Boss, start.Beads, start.Burnt);
        int[] side = [.. Enumerable.Range(0, players.Count).Where(s => Battle.BossSide(players[s].Id))];
        int his = Enumerable.Range(0, players.Count).First(s => players[s].Id == Battle.TheBoss);
        int mate = boss.Mate is null ? -1 : Enumerable.Range(0, players.Count).First(s => players[s].Id == Battle.Mate);
        double share = 1.0 / Math.Max(1, side.Length);
        int missed = 0, turned = 0;
        for (int i = 0; i < rounds.Count; i++) {
            if (Won is not null || Draw) break;
            var (r, tricks, coin, undone, taken) = rounds[i];
            // Under chaos you play for the bid that came with your cards.
            int bid = r.Bids[r.HandFrom?[me] ?? me], won = r.Won[me];
            // What you played, with stacked decks two cards to a trick; and the cards that have won you one: of your two the better.
            Card[] played = [.. tricks.SelectMany(t => t.Cards).Where(p => p.Seat == me).Select(p => p.Card)], mine = [.. tricks.Where(t => t.Winner == me).Select(t => t.Cards[Rules.Winner(t.Cards, r.Trump)].Card)];
            var sleeps = Road.Asleep(boss, start.Seed, r.Round, kit);
            var awake = sleeps is null ? kit : [.. kit.Where(k => k != sleeps)];
            double stomp = boss.Stomps * boss.Might * side.Sum(s => r.Won[s]), factor = r.Round >= boss.FierceFrom ? 1.5 : Risen ? boss.Rises!.Value.Factor : 1;
            double loss = side.Sum(s => Math.Max(0, -r.Delta[s])) * share;
            // Two against two both of you count by halves.
            double part = boss.Mate is null ? 1 : .5, other = mate < 0 ? 0 : r.Delta[mate] * part;
            double shamed = boss.Shame == 0 ? 0 : (double)boss.Shame * Enumerable.Range(1, players.Count - 1).Count(s => !side.Contains(s) && r.Missed(s));
            bool dry = i == turned && awake.Contains("umbrella");
            var o = Road.Round(awake, new() {
                Bid = bid, Won = won, BossBid = r.Bids[his], BossMissed = side.Any(r.Missed), Others = Enumerable.Range(1, players.Count - 1).Count(r.Missed), Passed = r.HandFrom is not null,
                Small = mine.Count(c => c.IsNumber && c.Rank <= 6), Crown = mine.Any(c => c.IsCrown), Jesters = played.Count(c => c.Kind == Kind.Jester), Sorcerers = played.Count(c => c.Kind == Kind.Wizard),
                First = tricks.Count > 0 && tricks[0].Winner == me, Last = tricks.Count > 0 && tricks[^1].Winner == me, Even = r.Bids.Sum() == tricks.Count, Yours = r.Delta[me] * part, Part = part, Mate = other, Doubled = r.Wild == Wild.DoublePoints,
                Gain = side.Sum(s => Math.Max(0, r.Delta[s])) * share * boss.Might, Loss = loss, Guests = shamed,
                Stomp = stomp, Factor = factor, Life = You, Max = Max.You, BossMax = Max.Boss, Beads = Beads, Past = i - turned, Missed = missed, Beaten = start.Beaten,
            });
            // Stone stops your blows, not what he does to himself, with all that has multiplied it.
            double eaten = o.Deeds.FirstOrDefault(d => d.Id == "worm")?.Hit ?? 0; // through stone too
            double bounced = Math.Min(boss.Armour, Math.Max(0, o.Hit - Math.Floor(loss * o.Times + .5) - shamed - eaten));
            var before = (You, Boss, Beads, missed, Burnt, Risen, Ashes);
            long toBoss = (long)Math.Min(Road.Huge, Math.Floor((o.Hit - bounced) * factor + .5));
            int toYou = Rules.Round(o.Hurt * factor);
            // What is left of both after this much damage to you.
            RoadBlow Land(int damage) {
                (Boss, Risen, Burnt) = (Math.Max(0, before.Boss - toBoss), before.Risen, before.Burnt);
                int mended = Math.Min(o.Heal, Math.Max(0, Max.You - before.You + damage));
                You = Math.Max(0, before.You + mended - damage);
                int healed = boss.Drains && Boss > 0 ? (int)Math.Min(Max.Boss - Boss, Rules.Round(Math.Min(o.Own * factor, damage))) : 0;
                Boss += healed;
                bool rose = boss.Rises is not null && !Risen && Boss == 0;
                if (rose) { Risen = true; Boss = Rules.Whole(Max.Boss * boss.Rises!.Value.Life); }
                return new(r.Round, toBoss, damage, healed, You, Boss, rose, mended, [.. o.Deeds]);
            }
            bool last = i == rounds.Count - 1;
            Blows.Add(Land(toYou) with { Base = o.Base, Mate = (long)Math.Max(0, other), Shamed = (long)shamed, Slip = loss, Bounced = (int)bounced, Stomped = Rules.Round(stomp * factor), Asleep = sleeps });
            // A string that sleeps neither grows nor breaks, and a net that sleeps or stays dry catches nobody.
            if (sleeps != "beads") Beads = o.Kept ? before.Beads + 1 : o.Near ? before.Beads : 0;
            if (!o.Kept && !o.Near && sleeps != "net" && !dry) missed++;
            if (coin is { } two) {
                var was = Blows[^1];
                var now = Land(two ? 2 * toYou : 0);
                // On its own: only what the coin has changed.
                Blows.Add(now with { ToBoss = 0, Healed = Math.Max(0, now.Healed - was.Healed), Mended = 0, ToYou = two ? toYou : 0, After = two ? Afterwards.Double : Afterwards.Nothing, Deeds = [new("coin", Hurt: two ? toYou : -toYou)], Rose = false });
            }
            if (undone) {
                turned++;
                (You, Boss, Beads, missed, Burnt, Risen, Ashes) = before;
                Blows.Add(new(r.Round, 0, 0, 0, You, Boss, false, 0, [new("hourglass", Text: "this round never happened")], After: Afterwards.Undone));
            }
            // What can still be done, as long as you haven't left it at that.
            if (last && !taken && !undone) {
                MayToss = kit.Contains("coin") && coin is null && toYou > 0;
                MayUndo = turned < Road.Many(kit, "hourglass");
            }
            bool can = MayToss || MayUndo;
            // The feather first: there is a new one in the next fight, but a candle is gone for good.
            void GoOn(string id, int life) { You = Math.Min(Max.You, life); Blows[^1] = Blows[^1] with { You = You, Deeds = [.. Blows[^1].Deeds, new(id, Text: $"you go on with {You}")] }; }
            if (You == 0 && Ashes < Road.Many(kit, "feather") && !(last && can)) { Ashes++; GoOn("feather", Rules.Round(Max.You * Road.Feather)); }
            if (You == 0 && Burnt < Road.Many(kit, "candle") && !(last && can)) { Burnt++; GoOn("candle", Road.Candle); }
            if (You == 0 && last && can) LastChance = true;
            else if (You == 0 && Boss == 0) Draw = true;
            else if (Boss == 0) Won = true;
            else if (You == 0) Won = false;
        }
        // Out of rounds: the greater share of life wins.
        if (Won is null && !Draw && !LastChance && rounds.Count >= boss.Rounds) {
            double lead = (double)You * Max.Boss - (double)Boss * Max.You;
            if (lead != 0) Won = lead > 0; else Draw = true;
        }
        if (Draw && tossedWon is { } w) Won = w;
    }
}

/// <summary>What was chosen for a keepsake you use: a player, a card of yours, one more or one less, or a colour.</summary>
public readonly record struct PowerChoice(int? Target = null, string? CardId = null, int Delta = 0, Suit? Suit = null);

public sealed partial class Game {
    const int YourSeat = 0;
    int HisSeat => Array.FindIndex(Players, p => p.Id == Battle.TheBoss);
    /// <summary>The table of a fight on the Road, with the first cards dealt.</summary>
    public static Game RoadFight(Boss boss, Player[] players, uint seed, IReadOnlyList<string> kit) {
        int first = kit.Contains("chair") ? YourSeat : (int)Math.Floor(new Rng(Rng.Mix(seed, 0)).Next() * players.Length);
        return Start(players, Battle.ConfigOf(boss, players.Length, first), seed).Dealt(kit);
    }
    /// <summary>The next deal. `risen`: the last boss has risen again, and brings its new rules with it.</summary>
    internal Game RoadNext(Boss boss, IReadOnlyList<string> kit, bool risen) {
        var g = risen && boss.Rises is { } r ? With(r.Mods) : Copy();
        if (kit.Contains("chair")) g.Dealer = (YourSeat - 1 + N) % N;
        return g.Apply(-1, new Move.Next()).Dealt(kit);
    }

    static Card? Lowest(IEnumerable<Card> cards, Suit? trump) {
        Card? low = null;
        foreach (var c in cards) if (c.Kind != Kind.Wizard && (low is null || Road.Worth(c, trump) < Road.Worth(low.Value, trump))) low = c;
        return low;
    }
    /// <summary>After every deal. Under chaos the hands move on once more before anybody plays: the Crown waits for that (`HandsMoved`).</summary>
    Game Dealt(IReadOnlyList<string> kit) => kit.Contains("crown") && !Mods.HasFlag(Mods.Chaos) ? Crowned() : this;
    /// <summary>The table after any move of the card game: under chaos the Crown comes into the hand you play.</summary>
    internal Game HandsMoved(IReadOnlyList<string> kit) =>
        Phase == Phase.Playing && HandFrom is not null && Table.Count == 0 && Tricks.Count == 0 && kit.Contains("crown") && !Hands[YourSeat].Any(c => c.IsCrown) ? Crowned() : this;
    /// <summary>The Crown takes the place of your lowest card. Without a trump it brings its own colour along.</summary>
    Game Crowned() {
        Card[] hand = [.. Hands[YourSeat].Where(c => !c.IsCrown)];
        // Half-blind: one of those you see, so that nothing is given away about the others; only Sorcerers there: one you don't.
        if ((Lowest(hand.Where(c => !Hidden[YourSeat].Contains(c)), Trump.Suit) ?? Lowest(hand, Trump.Suit)) is not { } low) return this; // nothing but Sorcerers: there is no low card
        var g = Copy();
        // Without a trump: the colour you hold most of (of two, the one with the higher cards).
        Suit suit = Trump.Suit ?? (low.IsNumber ? low.Suit : Suit.Hearts);
        if (Trump.Suit is null && hand.Any(c => c.IsNumber && c != low)) suit = hand.Where(c => c.IsNumber && c != low).GroupBy(c => c.Suit).MaxBy(s => s.Sum(c => 100 + c.Rank))!.Key;
        g.Hands[YourSeat] = [.. hand.Select(c => c == low ? Card.Crown(suit, Config.Deck.MaxRank + 1) : c)];
        if (Trump.Suit is null) g.Trump = Trump with { Suit = suit, LeadColour = false };
        g.Unhide();
        return g;
    }
    /// <summary>Half-blind: a card that has changed hands is no longer one of the face-down ones.</summary>
    void Unhide() => Hidden = [.. Hidden.Select((h, s) => h.Where(Hands[s].Contains).ToHashSet())];

    /// <summary>Is this the moment for this keepsake? (Whether it was used already is for the run to know.)</summary>
    internal bool PowerFits(string id) => Road.Of(id).Use switch {
        "any" => Phase is Phase.Bidding or Phase.AdjustBids or Phase.Playing && Enumerable.Range(1, N - 1).Any(s => Hands[s].Count > 0),
        // On your turn only: while the others think, the cards they think about must not change.
        "beforeBid" => Phase == Phase.Bidding && Bids[YourSeat] is null && turn == YourSeat,
        // (Under chaos you play for somebody else's bid.)
        "afterBids" => HandFrom is null && Phase == Phase.Playing && Hands[YourSeat].Count == Cards && turn == YourSeat,
        _ => false,
    };
    /// <summary>The table after a power that touches the cards or the bids; null if that can't be done. (The Spyglass changes nothing.) `before`: how often it was used in this round already.</summary>
    internal Game? Use(string id, PowerChoice choice, IReadOnlyList<string> kit, int before = 0) {
        if (!PowerFits(id)) return null;
        var g = Copy();
        var hand = g.Hands[YourSeat];
        int at = hand.FindIndex(c => c.Id == choice.CardId);
        switch (id) {
            case "spyglass": return choice.Target is > YourSeat and var t && t < N ? this : null;
            case "sleeve": {
                // The card that shows trump stays where it is.
                int from = Stock.FindIndex(c => c != Trump.Card);
                if (at < 0 || from < 0 || hand[at].IsCrown) return null;
                // Yours goes under the deck, or a second sleeve would only bring it back.
                g.Stock = [.. Stock[..from], .. Stock[(from + 1)..], hand[at]];
                hand[at] = Stock[from];
                g.Unhide();
                return g;
            }
            case "fingers": {
                var theirs = g.Hands[HisSeat];
                if (at < 0 || theirs.Count == 0 || hand[at].IsCrown) return null;
                int best = 0;
                for (int i = 1; i < theirs.Count; i++) if (Road.Worth(theirs[i], Trump.Suit) > Road.Worth(theirs[best], Trump.Suit)) best = i;
                (hand[at], theirs[best]) = (theirs[best], hand[at]);
                g.Unhide();
                return g;
            }
            case "thoughts": {
                int bid = g.Bids[YourSeat]!.Value + choice.Delta;
                if (Math.Abs(choice.Delta) != 1 || bid < 0 || bid > ToWin) return null;
                g.Bids[YourSeat] = bid;
                return g;
            }
            case "sand": {
                // The same round with another seed, and a second handful with yet another one; the seed of the fight stays, so that the rounds after it are as they were.
                (g.Round, g.Dealer) = (Round - 1, (Dealer - 1 + N) % N);
                for (int i = 0; i <= before; i++) g.Seed = Rng.Mix(g.Seed, 0x5a4d);
                g = g.Deal();
                // The wheel has been spun for this round: it doesn't turn again. What it says about the cards goes for the new ones, too.
                g.Wild = Wild;
                g.Hidden = g.Hide();
                g.Seed = Seed;
                return g.Dealt(kit);
            }
            case "vane": {
                if (choice.Suit is not { } suit || suit == Trump.Suit || !Config.Deck.Suits.Contains(suit)) return null;
                g.Trump = Trump with { Suit = suit, LeadColour = false, ByDealer = false };
                // The Crown is always of the trump colour.
                g.Hands[YourSeat] = [.. hand.Select(c => c.IsCrown ? Card.Crown(suit, c.Rank) : c)];
                return g;
            }
            default: return null;
        }
    }

    /// <summary>What your keepsakes let you see: some cards of the others, laid open beside their plates.</summary>
    internal View RoadView(IReadOnlyList<string> kit, int? spied) {
        var v = new View(this, YourSeat);
        if (Phase is Phase.RoundOver or Phase.GameOver or Phase.Duel) return v;
        return new(this, YourSeat) {
            OthersHidden = [.. Enumerable.Range(0, N).Select(s => {
                if (s == YourSeat) return v.OthersHidden[s];
                if (s == spied) return Hands[s];
                var known = v.OthersHidden[s].ToHashSet();
                if (s == HisSeat) known.UnionWith(Hands[s].OrderByDescending(c => Road.Worth(c, Trump.Suit)).Take(Road.Many(kit, "keyhole")));
                return (IReadOnlyList<Card>)[.. Hands[s].Where(c => known.Contains(c) || (c.Kind == Kind.Wizard && kit.Contains("hat")))];
            })],
        };
    }
}
