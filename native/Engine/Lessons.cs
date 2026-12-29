// The Jester's lessons (tutorial.ts): short scenes with fixed cards. Who plays what, what he says and which move he waits
// for is data shared with the web version (data/lessons.json, made by tools/share.mjs); here is only how a lesson runs.
using System.Text.Json;

namespace JestersGambit.Engine;

/// <summary>What is on the table when a lesson begins. Hands and hidden cards by seat.</summary>
public sealed record Scene(Player[] Players, Config Config, Card[][] Hands, Card TurnUp, Card[][] Hidden, Wild? Wild, int[] Bids, Card[] Plays) {
    public Game Start() {
        var g = Game.Scene(Players, Config, Hands, TurnUp, Wild, Hidden);
        foreach (int b in Bids) g = g.Apply(g.Turn!.Value, new Move.Bid(b));
        foreach (var c in Plays) g = g.Apply(g.Turn!.Value, new Move.Play(c));
        return g;
    }
}

public abstract record Step {
    /// <summary>The Jester explains; a button with the word `Next` goes on. He points at a place of the table, or at the plates of players.</summary>
    public sealed record Say(string Text, string Next, string? Place, int[] Plates) : Step;
    /// <summary>Somebody else moves.</summary>
    public sealed record Theirs(int Seat, Move Move) : Step;
    /// <summary>Your move. The moves in `Also` are just as good; every other one gets an answer. `Show`: he points at it at once.</summary>
    public sealed record Yours(Move Move, string Text, Move[] Also, string? Instead, (string Text, Move[] To)[] Answers, bool Show) : Step {
        /// <summary>The moves he accepts, as far as they are still possible: a card may be gone when there were several good ones.</summary>
        public Move[] Good(Game g) => [.. Also.Prepend(Move).Where(m => m is not Move.Play p || g.Hands[g.Turn!.Value].Contains(p.Card))];
        /// <summary>What he says to a move he doesn't accept.</summary>
        public string Answer(Move m) => Answers.FirstOrDefault(a => a.To.Contains(m)).Text ?? Instead ?? "Not that one.";
    }
}

/// <summary>`Mode`: the additional mode it belongs to, if it does. `Free`: after the steps you play the round your own way. `Boss`: at this boss's table, as in story mode.</summary>
public sealed record Lesson(string Id, string Title, string About, string? Mode, Scene Scene, Step[] Steps, bool Free, string? Boss);

public static class Lessons {
    /// <summary>The seven of the tutorial, one after the other.</summary>
    public static IReadOnlyList<Lesson> Base { get; }
    /// <summary>Tricks of the trade (D-158), for somebody who knows the rules and wants to win: each on its own, as the first battle of story mode is.</summary>
    public static IReadOnlyList<Lesson> Tricks { get; }
    public static Lesson Battle { get; }
    /// <summary>One for each additional mode, each on its own.</summary>
    public static IReadOnlyList<Lesson> Modes { get; }
    static readonly Dictionary<string, string> advice;
    public static IEnumerable<Lesson> All => [.. Base, .. Tricks, Battle, .. Modes];
    public static Lesson ById(string id) => All.First(l => l.Id == id);
    /// <summary>The lesson that follows by itself: of the seven the next one, of a mode its second part.</summary>
    public static Lesson? After(Lesson l) {
        var all = l.Mode is null ? Base : Modes;
        if (!all.Contains(l)) return null;
        int i = all.TakeWhile(x => x.Id != l.Id).Count() + 1;
        return i < all.Count && all[i].Mode == l.Mode ? all[i] : null;
    }

    /// <summary>What he says while you play the last lesson your own way (freeAdvice in tutorial.ts).</summary>
    public static string Advice(Game g, int you) {
        int? bid = g.Bids[you];
        int won = g.Won[you], need = (bid ?? 0) - won, left = g.Hands[you].Count;
        var which = g.Phase == Phase.Bidding ? bid is null ? "ask" : "wait" : g.Phase != Phase.Playing ? need == 0 ? "exact" : "missed"
            : need < 0 ? "tooMany" : need == 0 ? won > 0 ? "enough" : "none" : need > left ? "tooFew"
            : g.Hands[you].Any(c => c.Kind == Kind.Wizard) ? "wizard" : g.Hands[you].Any(c => g.Trump.Suit is { } s && c.Is(s)) ? "trump" : "luck";
        var text = advice[which];
        foreach (var (name, n) in ((string, int)[])[("bid", bid ?? 0), ("won", won), ("need", need), ("left", left)]) {
            text = text.Replace($"{{{name}}}", $"{n}");
            // {won:trick} is one trick, or several.
            for (int at; (at = text.IndexOf($"{{{name}:", StringComparison.Ordinal)) >= 0;) {
                int word = at + name.Length + 2, end = text.IndexOf('}', at);
                text = text[..at] + text[word..end] + (n == 1 ? "" : "s") + text[(end + 1)..];
            }
        }
        return text;
    }

    // ---- reading them ---------------------------------------------------------------------------------
    static Lessons() {
        using var s = typeof(Lessons).Assembly.GetManifestResourceStream("lessons.json")!;
        using var doc = JsonDocument.Parse(s);
        var all = doc.RootElement;
        Base = [.. all.GetProperty("lessons").EnumerateArray().Select(Read)];
        Tricks = [.. all.GetProperty("tricks").EnumerateArray().Select(Read)];
        Battle = Read(all.GetProperty("battle"));
        Modes = [.. all.GetProperty("modes").EnumerateArray().Select(Read)];
        advice = all.GetProperty("advice").EnumerateObject().ToDictionary(x => x.Name, x => x.Value.GetString()!);
    }
    static string Str(JsonElement e, string n) => e.GetProperty(n).GetString()!;
    static string? Maybe(JsonElement e, string n) => e.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
    static bool On(JsonElement e, string n) => e.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.True;
    static IEnumerable<JsonElement> List(JsonElement e, string n) => e.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.Array ? v.EnumerateArray() : [];
    static Card[] Cards(IEnumerable<JsonElement> ids) => [.. ids.Select(c => Card.Parse(c.GetString()!))];

    static Lesson Read(JsonElement l) {
        var scene = SceneOf(l.GetProperty("scene"));
        var players = scene.Players;
        int Seat(JsonElement id) => SeatOf(players, id);
        Move Move_(JsonElement m) => MoveOf(m, players);
        Step StepOf(JsonElement s) =>
            s.TryGetProperty("next", out var next) ? new Step.Say(Str(s, "say"), next.GetString()!, Maybe(s, "at"), [.. List(s, "at").Select(Seat)])
            : s.TryGetProperty("by", out var who) ? new Step.Theirs(Seat(who), Move_(s.GetProperty("move")))
            : new Step.Yours(Move_(s.GetProperty("you")), Str(s, "say"), [.. List(s, "also").Select(Move_)], Maybe(s, "instead"),
                [.. List(s, "answers").Select(a => (Str(a, "say"), List(a, "to").Select(Move_).ToArray()))], On(s, "show"));
        return new(Str(l, "id"), Str(l, "title"), Str(l, "about"), Maybe(l, "mode"), scene, [.. List(l, "steps").Select(StepOf)], On(l, "free"), Maybe(l, "boss"));
    }
    // The examples (Showcases.cs) have the same scenes and moves.
    internal static int SeatOf(Player[] players, JsonElement id) => Array.FindIndex(players, p => p.Id == id.GetString());
    internal static Move MoveOf(JsonElement m, Player[] players) =>
        m.TryGetProperty("bid", out var bid) ? new Move.Bid(bid.GetInt32(), m.TryGetProperty("bet", out var bet) ? new(SeatOf(players, bet.GetProperty("target")), bet.GetProperty("tricks").GetInt32()) : null)
        : m.TryGetProperty("play", out var card) ? new Move.Play(Card.Parse(card.GetString()!))
        : m.TryGetProperty("push", out var whom) ? new Move.Adjust(SeatOf(players, whom), m.GetProperty("by").GetInt32())
        : On(m, "decline") ? new Move.SkipAdjust() : throw new InvalidDataException($"a move nobody knows: {m}");
    internal static Scene SceneOf(JsonElement scene) {
        Player[] players = [.. List(scene, "players").Select(p => new Player(Str(p, "id"), Str(p, "name")))];
        Card[][] BySeat(string name) => [.. players.Select(p => scene.TryGetProperty(name, out var all) ? Cards(List(all, p.Id)) : [])];

        var rules = scene.TryGetProperty("rules", out var r) ? r : default;
        bool some = rules.ValueKind == JsonValueKind.Object;
        var mods = !some || !rules.TryGetProperty("modifiers", out var m) ? 0
            : (On(m, "halfBlind") ? Mods.HalfBlind : 0) | (On(m, "teams") ? Mods.Teams : 0) | (On(m, "sideBets") ? Mods.SideBets : 0) | (On(m, "doubleEdge") ? Mods.DoubleEdge : 0) | (On(m, "chaos") ? Mods.Chaos : 0) | (On(m, "wild") ? Mods.Wheel : 0) | (On(m, "stacked") ? Mods.Stacked : 0);
        var config = new Setup {
            Players = players.Length, FirstDealer = scene.GetProperty("dealer").GetInt32(), Mods = mods, Extra = some ? [.. List(rules, "extraSuits").Select(x => x.GetString() == "white" ? Suit.White : Suit.Black)] : [],
            CardsPerColour = some && rules.TryGetProperty("cardsPerColour", out var per) ? per.GetInt32() : null, ForbidEvenBids = some && On(rules, "forbidBidSumEqualsHandSize"), Hands = some && rules.TryGetProperty("hands", out _) ? [.. List(rules, "hands").Select(x => x.GetInt32())] : null,
        }.Build();
        Wild? wild = Maybe(scene, "wild") switch { null => null, "halfBlind" => Wild.HalfBlind, "sideBets" => Wild.SideBets, "doubleEdge" => Wild.DoubleEdge, "chaos" => Wild.Chaos, "doublePoints" => Wild.DoublePoints, var x => throw new InvalidDataException($"a rule nobody knows: {x}") };
        return new(players, config, BySeat("hands"), Card.Parse(Str(scene, "turnUp")), BySeat("hidden"), wild, [.. List(scene, "bids").Select(b => b.GetInt32())], Cards(List(scene, "plays")));
    }
}
