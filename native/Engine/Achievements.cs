// Achievements (achievements.ts, D-131): what good, brave or funny play can bring, and what of it a player has. The list and its
// words are the web version's (tools/badges.mjs → data/honours.json), and it is saved in the same words, because the desktop
// program made from it uses the same save file; tools/honours.mjs and Tests/HonoursTests.cs see to it that both find the same.
//
// Nothing here is counted up. What is kept is a set: this one is there, and which game brought it. Witness reads a table as it
// stands and puts in what that proves, so looking twice can't add anything twice. Where a number is needed (bids in a row,
// bosses beaten, days in a row) it comes from what is kept anyway: the statistics, the story, the daily deal, the Road.
using System.Text;
using System.Text.Json;

namespace JestersGambit.Engine;

/// <summary>`How`: what it takes. `Hint`: hidden until you have it, and this is all that is said before.</summary>
public sealed record Achievement(string Id, string Name, string How, string? Hint);
/// <summary>A card back or a tablecloth, and the achievement or the beaten boss that earns it (coverlist.ts, D-133).</summary>
public sealed record Earnable(string Kind, string Id, string Name, string? Achievement, string? Boss);
/// <summary>An easter egg (eggs.ts, D-195): who comes out, after how many taps (0: a word brings it), and what they say, one after the other.</summary>
public sealed record Egg(string Id, Card Who, int Taps, string[] Says);
/// <summary>Those that take more than one go: how much of it is done, and what is missing, by name.</summary>
public sealed record Way(int Done, int Of, string[]? Left = null);

/// <summary>What other parts of the game keep. `Story`: the stars of every boss at every difficulty. `Days`: the daily deals that are still known. `Run`: the most bosses beaten on one Road; `Walked`: the Roads that were walked to the end.</summary>
public sealed record Past(Stats Stats, IReadOnlyDictionary<string, IReadOnlyDictionary<Difficulty, int>> Story, Streak Streak, IReadOnlyCollection<DailyResult> Days, int Run = 0, IReadOnlyCollection<RoadLevel>? Walked = null) {
    public int Stars(string boss, Difficulty at) => Story.TryGetValue(boss, out var s) && s.TryGetValue(at, out int n) ? n : 0;
    public bool Beaten(string boss) => Story.TryGetValue(boss, out var s) && s.Values.Any(n => n > 0);
}
/// <summary>A battle at the table. `Stars`: null while it goes on, 0 if it is lost. On the Road also how many bosses are beaten on it, with this one as soon as it is, and the life you have left.</summary>
public sealed record BattleSeen(string Boss, Difficulty Level, int? Stars, (int Beaten, int Life)? Run = null);
/// <summary>
/// One look at the table you sit at. `Id`: different for every game, the same for this one however often it is looked at. `Bots`:
/// those at the table, not the ones that stand in for somebody. `BotRounds`: rounds in which a bot played for you: nothing in
/// them is yours. `Daily`: the deal that counts, and `Streak` the days in a row, with this one as soon as it is over. `Weekly`: the challenge that counts.
/// </summary>
public sealed record TableSeen(string Id, Opponents Against, View View) {
    /// <summary>What an achievement remembers of its game: two seats of one table can be played on one computer, as in the statistics.</summary>
    public string Game => $"{Id}:{(View.You < 0 ? null : View.Players[View.You].Id)}";
    /// <summary>In the order of their seats, not those that stand in for somebody.</summary>
    public IReadOnlyCollection<Level>? Bots { get; init; }
    public IReadOnlyCollection<int>? BotRounds { get; init; }
    public BattleSeen? Battle { get; init; }
    public bool Daily { get; init; }
    public Streak? Streak { get; init; }
    public bool Weekly { get; init; }
}
/// <summary>The same for Sealed Fate, which has a table of its own. `Rounds`, for each finished one: were you the doomsayer, how many coloured seals you took, and your penalty points.</summary>
public sealed record SealedSeen(string Id, string You, Opponents Against, bool Ended, bool Winner, IReadOnlyList<(int Round, bool Doomsayer, int Took, int Penalty)> Rounds, IReadOnlyCollection<int>? BotRounds = null) {
    public string Game => $"{Id}:{You}";
}

public sealed class Achieved {
    // ---- the list -------------------------------------------------------------------------------------
    /// <summary>In the order they are shown: a game, the bids, the tricks, the modes, the story, the daily deal, friends, the easter eggs.</summary>
    public static readonly Achievement[] All;
    /// <summary>The additional modes, by name.</summary>
    public static readonly (string Id, string Name)[] ExtraModes;
    public static readonly Earnable[] Covers;
    /// <summary>What can be found on the pages (D-195), and the word that has to be typed as a name for one of them.</summary>
    public static readonly Egg[] Eggs;
    public static readonly string MagicWord;
    static Achieved() {
        using var s = typeof(Achieved).Assembly.GetManifestResourceStream("honours.json")!;
        using var doc = JsonDocument.Parse(s);
        static string? Text(JsonElement e, string name) => e.TryGetProperty(name, out var v) ? v.GetString() : null;
        All = [.. doc.RootElement.GetProperty("achievements").EnumerateArray().Select(a => new Achievement(Text(a, "id")!, Text(a, "name")!, Text(a, "how")!, Text(a, "hint")))];
        ExtraModes = [.. doc.RootElement.GetProperty("modes").EnumerateObject().Select(m => (m.Name, m.Value.GetString()!))];
        Covers = [.. doc.RootElement.GetProperty("covers").EnumerateArray().Select(c => new Earnable(Text(c, "kind")!, Text(c, "id")!, Text(c, "name")!, Text(c.GetProperty("by"), "achievement"), Text(c.GetProperty("by"), "boss")))];
        MagicWord = Text(doc.RootElement, "word")!;
        Eggs = [.. doc.RootElement.GetProperty("eggs").EnumerateArray().Select(e => new Egg(Text(e, "id")!, Drawn(e.GetProperty("card")), e.GetProperty("taps").GetInt32(), [.. e.GetProperty("says").EnumerateArray().Select(t => t.GetString()!)]))];
        static Card Drawn(JsonElement c) => Text(c, "kind") switch { "wizard" => Card.Wizard(1), "jester" => Card.Jester(1), _ => Card.Number(Enum.Parse<Suit>(Text(c, "suit")!, true), c.GetProperty("rank").GetInt32()) };
    }
    public static Achievement Of(string id) => All.First(a => a.Id == id);
    /// <summary>The rule of a game that is this mode; Sealed Fate is a game of its own.</summary>
    static Mods ModOf(string mode) => mode switch { "halfBlind" => Mods.HalfBlind, "teams" => Mods.Teams, "sideBets" => Mods.SideBets, "doubleEdge" => Mods.DoubleEdge, "chaos" => Mods.Chaos, "wild" => Mods.Wheel, "stacked" => Mods.Stacked, _ => 0 };
    static Mods ModOf(Wild? w) => w switch { Wild.HalfBlind => Mods.HalfBlind, Wild.SideBets => Mods.SideBets, Wild.DoubleEdge => Mods.DoubleEdge, Wild.Chaos => Mods.Chaos, _ => 0 };

    /// <summary>Bids in a row, days in a row and bosses on one Road that are asked for.</summary>
    const int Ten = 10, Week = 7, Three = 3;
    static readonly string[] nine = [.. Bosses.All.Where(b => !b.Secret).Select(b => b.Id)];
    static readonly string last = Bosses.All.First(b => b.Secret).Id;

    // ---- what is kept ---------------------------------------------------------------------------------
    /// <summary>By name the game that brought it; empty if it was proven by what had been saved before. Names nobody knows here come from a newer version, and stay.</summary>
    readonly List<(string Id, string Game)> have;
    /// <summary>The modes that were played to the end.</summary>
    public string[] Modes { get; }
    Achieved(List<(string, string)> have, string[] modes) => (this.have, Modes) = (have, modes);
    public static readonly Achieved Nothing = new([], []);
    public bool Has(string id) => have.Any(h => h.Id == id);
    /// <summary>Which ones you have, in their order. `from`: only those that this game brought.</summary>
    public string[] Ids(string? from = null) => [.. All.Select(a => a.Id).Where(id => have.Any(h => h.Id == id && (from is null || h.Game == from)))];
    /// <summary>Nobody has to know about it yet.</summary>
    public bool Hides(Achievement a) => a.Hint is not null && !Has(a.Id);

    /// <summary>Reads what was kept, leaving out what is damaged.</summary>
    public static Achieved Read(string? saved) {
        try {
            using var doc = JsonDocument.Parse(saved ?? "null");
            if (doc.RootElement is not { ValueKind: JsonValueKind.Object } raw) return Nothing;
            var have = new List<(string Id, string Game)>();
            if (raw.TryGetProperty("have", out var h) && h.ValueKind == JsonValueKind.Object) {
                // The same name twice: the first one's place, the last one's value, as in JavaScript. A name or a word that ends in half a letter can't be read here.
                var all = new List<(string Id, string? Game)>();
                foreach (var e in h.EnumerateObject()) try {
                    var word = e.Value.ValueKind == JsonValueKind.String ? e.Value.GetString() : null;
                    int i = all.FindIndex(x => x.Id == e.Name);
                    if (i < 0) all.Add((e.Name, word)); else all[i] = (e.Name, word);
                } catch (InvalidOperationException) { }
                // Whole numbers come first there, the smallest at the front.
                have = [.. all.Where(x => x.Game is not null).Select(x => (x.Id, x.Game!)).OrderBy(x => Number(x.Id) ?? uint.MaxValue)];
            }
            string[] modes = [];
            if (raw.TryGetProperty("modes", out var m) && m.ValueKind == JsonValueKind.Array) {
                var played = new HashSet<string>();
                foreach (var e in m.EnumerateArray()) try { if (e.ValueKind == JsonValueKind.String) played.Add(e.GetString()!); } catch (InvalidOperationException) { }
                modes = [.. ExtraModes.Select(x => x.Id).Where(played.Contains)];
            }
            return new(have, modes);
        } catch (Exception e) when (e is JsonException or ArgumentException or InvalidOperationException) { return Nothing; }
    }
    static uint? Number(string s) => uint.TryParse(s, System.Globalization.NumberStyles.None, null, out uint n) && n < uint.MaxValue && n.ToString() == s ? n : null;

    static readonly JsonWriterOptions plain = new() { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    /// <summary>To be saved, exactly as the web version writes it.</summary>
    public string Text() {
        using var s = new MemoryStream();
        using (var j = new Utf8JsonWriter(s, plain)) {
            j.WriteStartObject();
            j.WriteStartObject("have");
            foreach (var (id, game) in have) j.WriteString(id, game);
            j.WriteEndObject();
            j.WriteStartArray("modes");
            foreach (var m in Modes) j.WriteStringValue(m);
            j.WriteEndArray();
            j.WriteEndObject();
        }
        return Encoding.UTF8.GetString(s.ToArray());
    }

    /// <summary>The same object if none of it is new.</summary>
    Achieved Put(IEnumerable<string> ids, string game, params string[] modes) {
        var fresh = ids.Distinct().Where(id => !Has(id)).ToList();
        var more = modes.Except(Modes).ToArray();
        return fresh.Count == 0 && more.Length == 0 ? this : new([.. have, .. fresh.Select(id => (id, game))], [.. ExtraModes.Select(x => x.Id).Where(m => Modes.Contains(m) || more.Contains(m))]);
    }

    // ---- what was saved before ------------------------------------------------------------------------
    /// <summary>What that proves. Not more: that a bid of 0 came true doesn't say with how many cards.</summary>
    public static string[] Proven(Past past) {
        var all = Enum.GetValues<Opponents>().Select(o => past.Stats[o]).ToArray();
        var beaten = Bosses.All.Where(b => past.Beaten(b.Id)).Select(b => b.Id).ToArray();
        bool Is(string id) => id switch {
            "start" => all.Any(t => t.Games > 0) || beaten.Length > 0 || past.Streak.Best > 0 || past.Days.Count > 0,
            "win" => all.Any(t => t.Wins > 0) || beaten.Length > 0,
            "clean" => past.Days.Any(d => d.Rounds >= 4 && d.Hits == d.Rounds),
            "row" => past.Stats.LongestRow >= Ten,
            "boss" => beaten.Length > 0,
            "nine" => nine.All(beaten.Contains),
            "secret" => beaten.Contains(last),
            "stars" => Bosses.All.Any(b => past.Stars(b.Id, Difficulty.Hard) >= 3 || past.Stars(b.Id, Difficulty.Challenge) >= 3),
            "run" => past.Run >= Three,
            "road" => past.Run >= nine.Length,
            "walked" => past.Walked is { Count: > 0 },
            "fifteen" => past.Walked?.Contains(RoadLevel.Challenge) == true,
            "week" => past.Streak.Best >= Week,
            "friends" => past.Stats[Opponents.People].Games > 0,
            "rival" => past.Stats[Opponents.People].Wins > 0,
            _ => false,
        };
        return [.. All.Select(a => a.Id).Where(Is)];
    }
    /// <summary>With what older saves prove.</summary>
    public Achieved CatchUp(Past past) => Put(Proven(past), "");
    /// <summary>Easter eggs on the pages (D-195): no game brings them. The same object if it was there before.</summary>
    public Achieved Find(Egg egg) => Put([egg.Id], "");

    // ---- a table --------------------------------------------------------------------------------------
    /// <summary>The cards everybody had: every trick is won by somebody.</summary>
    static int CardsOf(RoundResult r, View v) => r.Won.Sum() * v.Config.PerTrick;
    /// <summary>Did the bid come true? Under chaos somebody else plays for it.</summary>
    public static bool Met(RoundResult r, int seat) => r.Chaos is { } c ? c[seat].AsBidder > 0 : r.Won[seat] == r.Bids[seat];

    /// <summary>With everything this table proves, on top of what was saved before; the same object if there is nothing new.</summary>
    public Achieved Witness(TableSeen seen, Past past) {
        var (v, battle, you) = (seen.View, seen.Battle, seen.View.You);
        if (you < 0) return this;
        bool Yours(int round) => seen.BotRounds?.Contains(round) != true;
        var history = v.History;
        // As in the statistics: a game is yours when its last round was.
        bool over = (battle is null ? v.Phase == Phase.GameOver : battle.Stars is not null) && history.Count > 0 && Yours(history[^1].Round);
        var got = new List<string>();
        void Add(string id, bool on) { if (on) got.Add(id); }

        int seats = v.Seats;
        var team = v.TeamOf(you);
        bool won = over && (battle is not null ? battle.Stars > 0 : team is not null ? v.WinningTeam == team : v.Winner == you);
        // The view has the wheel's rule of this round among its own: that one isn't a mode of this game.
        string[] modes = [.. ExtraModes.Select(m => m.Id).Where(m => ModOf(m) is not 0 and var mod && v.Has(mod) && ModOf(v.Wild) != mod)];
        var stats = past.Stats.Count(new(seen.Id, seen.Against, you, v.Players[you].Id, v.Config.Mods, history, over ? won : null, seen.BotRounds));

        var end = history.FirstOrDefault(r => r.Round == v.Round);
        if (v.LastTrick is { } trick && Yours(v.Round)) {
            int hats = trick.Cards.Count(p => p.Card.Kind == Kind.Wizard);
            Card? card = trick.Winner == you ? trick.Cards[Rules.Winner(trick.Cards, v.Trump.Suit)].Card : null;
            Add("one", card is { IsNumber: true, Rank: 1 });
            Add("served", card?.Kind == Kind.Wizard && hats >= 2);
            Add("jester", card?.Kind == Kind.Jester);
            Add("hats", hats >= 3);
            Add("fools", trick.Cards.Count(p => p.Card.Kind == Kind.Jester) >= 3);
            Add("giant", card is { IsNumber: true, Rank: 1 } && trick.Cards.Any(p => p.Card is { IsNumber: true, Rank: 13 }));
            Add("wedding", trick.Cards.Any(p => p.Card is { IsNumber: true, Rank: 12 } king && trick.Cards.Any(q => q.Card is { IsNumber: true, Rank: 11 } queen && queen.Suit == king.Suit)));
            // The round is over, so this was its last trick.
            Add("last", end is { Chaos: null } && trick.Winner == you && Met(end, you) && CardsOf(end, v) >= 5);
        }
        foreach (var r in history) {
            if (r.Chaos is not null || !Yours(r.Round) || !Met(r, you)) continue;
            int cards = CardsOf(r, v), right = Enumerable.Range(0, seats).Count(s => s != you && Met(r, s));
            // What you said yourself counts, not what the double-edged sword made of it.
            int own = r.OriginalBids?[you] ?? r.Bids[you];
            Add("zero", own == 0 && r.Bids[you] == 0 && cards >= 8);
            Add("five", own >= 5);
            Add("all", r.Bids[you] * v.Config.PerTrick == cards && cards >= 3);
            Add("only", seats >= 4 && right == 0);
            Add("everyone", seats >= 4 && right == seats - 1 && cards >= 6);
        }
        if (over) {
            int n = history.Count;
            bool Behind(RoundResult r) => Enumerable.Range(0, seats).All(s => s == you || r.Totals[s] > r.Totals[you]);
            Add("clean", n >= 4 && history.All(r => Yours(r.Round) && Met(r, you)));
            // In teams the coin names one of the two.
            Add("dice", won && v.Duel?.Winner is not null);
            // In a battle life decides, in teams the partner's points count as well.
            Add("comeback", won && battle is null && team is null && n >= 4 && history.Where((r, i) => 2 * (i + 1) >= n && i + 1 < n && Behind(r)).Any());
            // Your partner in a team is nobody you win against.
            Level[] rivals = seen.Bots is { } bots && bots.Count == seats - 1 ? [.. bots.Zip(Enumerable.Range(0, seats).Where(s => s != you)).Where(b => team is null || v.TeamOf(b.Second) != team).Select(b => b.First)] : [];
            Add("hard", won && battle is null && rivals.Length >= 3 && rivals.All(l => l == Level.Hard));
            Add("daily", won && seen.Daily);
            Add("odd", won && seen.Weekly);
            Add("close", won && battle?.Run is { Life: <= 10 });
        }
        Ended(got, over, won, seen.Against);

        var now = past with { Stats = stats, Streak = seen.Streak ?? past.Streak };
        if (battle is { Stars: > 0 and var stars, Run: null }) {
            var with = new Dictionary<Difficulty, int>(past.Story.TryGetValue(battle.Boss, out var known) ? known : new Dictionary<Difficulty, int>());
            with[battle.Level] = Math.Max(stars, with.GetValueOrDefault(battle.Level));
            now = now with { Story = new Dictionary<string, IReadOnlyDictionary<Difficulty, int>>(past.Story) { [battle.Boss] = with } };
        }
        if (battle?.Run is { } road) now = now with { Run = Math.Max(past.Run, road.Beaten), Walked = road.Beaten == Road.Plan((RoadLevel)battle.Level).Bosses ? [.. past.Walked ?? [], (RoadLevel)battle.Level] : past.Walked };
        return With(got, now, seen.Game, over && battle is null ? modes : []);
    }
    /// <summary>The same for a table of Sealed Fate.</summary>
    public Achieved Witness(SealedSeen seen, Past past) {
        bool Yours(int round) => seen.BotRounds?.Contains(round) != true;
        bool over = seen.Ended && seen.Rounds.Count > 0 && Yours(seen.Rounds[^1].Round), won = over && seen.Winner;
        var got = new List<string>();
        if (seen.Rounds.Any(r => Yours(r.Round) && !r.Doomsayer && r.Penalty == 0 && r.Took >= 3)) got.Add("sealed");
        Ended(got, over, won, seen.Against);
        return With(got, past, seen.Game, over ? ["extreme"] : []);
    }
    static void Ended(List<string> got, bool over, bool won, Opponents against) {
        if (over) got.Add("start");
        if (won) got.Add("win");
        if (over && against == Opponents.People) got.Add("friends");
        if (won && against == Opponents.People) got.Add("rival");
    }
    Achieved With(List<string> got, Past now, string game, string[] modes) {
        var next = Put([.. got, .. Proven(now)], game, modes);
        return next.Modes.Length == ExtraModes.Length ? next.Put(["modes"], game) : next;
    }

    // ---- how far --------------------------------------------------------------------------------------
    /// <summary>For those that take more than one go; null for all others.</summary>
    public Way? WayTo(string id, Past past) {
        Way Far(long done, int of) => new(Has(id) ? of : (int)Math.Min(done, of), of);
        return id switch {
            "row" => Far(past.Stats.Row, Ten), "week" => Far(past.Streak.Now, Week), "nine" => Far(nine.Count(past.Beaten), nine.Length), "road" => Far(past.Run, nine.Length),
            "modes" => Far(Modes.Length, ExtraModes.Length) with { Left = [.. ExtraModes.Where(m => !Modes.Contains(m.Id)).Select(m => m.Name)] },
            _ => null,
        };
    }
    /// <summary>The card backs and tablecloths that these achievements and beaten bosses earn.</summary>
    public static Earnable[] CoversFor(IReadOnlyCollection<string> achievements, IReadOnlyCollection<string> bosses) => [.. Covers.Where(c => c.Boss is { } b ? bosses.Contains(b) : achievements.Contains(c.Achievement!))];
}
