// Online play (D-120): what the web version's server sends must become the same table that C# would have made itself, what
// C# sends must be understood, and the line must come back when it is lost. Check compares recorded messages
// (tools/parity.mjs), Play sits down at a real server on this computer (tools/online.mjs).
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text;
using System.Text.Json.Nodes;
using JestersGambit.Engine;

namespace JestersGambit.Tests;

static class OnlineTests {
    static void That(bool ok, string what) { if (!ok) throw new InvalidOperationException(what); }
    static string Text(byte[] message) => Encoding.UTF8.GetString(message);
    static Said? Read(string json) => Wire.Read(Encoding.UTF8.GetBytes(json));
    static string Join<T>(IEnumerable<T>? xs, string sep = ",") => xs is null ? "-" : string.Join(sep, xs.Select(x => x?.ToString() ?? "-"));

    /// <summary>Everything a player sees. Not the cards of earlier tricks: the server leaves those to the memory of the player.</summary>
    static string Describe(View v) {
        var c = v.Config;
        string Result(RoundResult r) => Join<object?>([r.Round, r.Dealer, r.Trump, r.Wild, Join(r.Bids), Join(r.Won), Join(r.Delta), Join(r.Totals), Join(r.SideBets), Join(r.OriginalBids), Join(r.Changes), Join(r.HandFrom), Join(r.Chaos)], ";");
        return Join<object?>([
            v.You, c.Players, c.Expanded, c.Preset, c.Deck.MaxRank, c.Deck.Wizards, c.Deck.Jesters, Join(c.Deck.Suits), c.Rounds, Join(c.Hands), v.Cards, c.ForbidEvenBids, c.TrumpRule, c.MayTrump, c.ColourAfterWizard, c.FirstDealer, c.Mods, v.Mods, v.Wild,
            Join(v.Players.Select(p => $"{p.Id} {p.Name}")), v.Phase, v.Round, v.Dealer, v.Turn, v.Trump, Join(v.Table), v.LastTrick is { } t ? $"{Join(t.Cards)} {t.Winner}" : "-", Join(v.Hand), v.HiddenCount, Join(v.OthersHidden.Select(h => Join(h)), "/"), Join(v.HandCounts),
            Join(v.Bids), Join(v.PlayBids), Join(v.Won), Join(v.Scores), Join(v.HandFrom), v.MySideBet, Join(v.OriginalBids), v.Adjusting, v.Adjusting ? Join(v.Changes) : "", Join(v.Legal), Join(v.History.Select(Result), "\n"),
            v.Duel is { } d ? Join<string>([Join(d.Players), Join(d.Callers), Join(d.Others), Join(d.Tosses.Select(t => $"{Join(t.Callers)} {Join(t.Others)} {t.Call} {t.Result}")), $"{d.Winner}"], ";") : "-", v.Winner, Join(v.TeamScores), v.WinningTeam,
        ], "|");
    }
    /// <summary>A recorded message, "seat json", and the game as C# has played it itself: what is different, or null.</summary>
    internal static string? Differs(Game g, string recorded) {
        int cut = recorded.IndexOf(' '), seat = int.Parse(recorded[..cut]);
        try {
            if (Read(recorded[(cut + 1)..]) is not Said.GameIs { Game: { } seen } said) return "no game in it";
            if (said.You != seat || said.Extreme || said.Id is null || said.BotRounds.Length != 1 || said.NextRound is null != (g.Phase != Phase.RoundOver)) return "something else around the game";
            string mine = Describe(new View(g, seat)), theirs = Describe(new View(seen, seat));
            if (mine != theirs) return $"another view\n  {mine}\n  {theirs}";
            // What the player may not know isn't there, so it can't be shown by mistake either.
            if (seen.Seed != 0 || seen.Stock.Count > 0 || seen.Hands.Where((h, s) => s != seat && h.Any(c => !g.Hidden[s].Contains(c))).Any()) return "more than the player may know";
            if (seen.Tricks.Count != g.Tricks.Count) return $"{seen.Tricks.Count} tricks, not {g.Tricks.Count}";
            return null;
        } catch (FormatException e) { return $"unreadable: {e.Message}"; }
    }

    const string Rules = """{"preset":"balanced","forbidBidSumEqualsHandSize":true,"trumpRule":"standard","mayTrumpInsteadOfFollowing":false,"halfBlind":true,"wild":true,"extraColours":1,"cardsPerColour":null,"rounds":7,"short":false,"game":"classic","magicianStart5":true,"later":{"a":[1,null]}}""";
    static string RoomOf(string rules) => $$$"""{"t":"room","room":{"code":"K7QF","status":"lobby","settings":{{{rules}}},"players":[{"id":"a","name":"Ana\n<b>","connected":true,"isHost":true,"bot":null,"standIn":false,"ready":true,"nameTaken":false},{"id":"b","name":"Bob","connected":true,"isHost":false,"bot":"hard","standIn":false,"ready":true,"nameTaken":false}]}}""";

    static string CrowdOf(int n) => $$$"""{"t":"room","room":{"code":"K7QF","status":"lobby","settings":{{{Rules}}},"players":[{{{string.Join(',', Enumerable.Range(0, n).Select(i => $$"""{"id":"p{{i}}","name":"P{{i}}"}"""))}}}]}}""";

    /// <summary>What an evil or broken server could send instead of these recorded messages: each has to be refused as a whole, or
    /// be something the table can show. How many were tried, and what went wrong.</summary>
    internal static (int Tried, int Refused, List<string> Wrong) Nonsense(IEnumerable<string> recorded) {
        var wrong = new List<string>();
        int tried = 0, refused = 0;
        // Each of these must be refused wherever it can happen, and must happen.
        static JsonObject? Last(JsonObject v) => v["history"]!.AsArray().LastOrDefault() as JsonObject;
        static bool Set(JsonNode? of, string name, JsonNode? to) { if (of is not JsonObject o) return false; o[name] = to; return true; }
        (string What, Func<JsonObject, bool> Change)[] never = [
            ("two billion cards that lie face down", v => Set(v, "hiddenCount", 2_000_000_000)), ("fewer cards than none", v => Set(v, "hiddenCount", -1)),
            ("a winner of the coin who was wrong", v => v["duel"] is JsonObject d && d["winner"] is not null && d["tosses"]!.AsArray()[^1] is JsonObject t && Set(d, "winner", $"{t[$"{t["call"]}" == $"{t["result"]}" ? "others" : "callers"]![0]}")),
            ("the end after a tie without a winner", v => $"{v["phase"]}" == "gameOver" && v["duel"] is JsonObject d && Set(d, "winner", null)),
            ("chaos without whose hands", v => Last(v) is { } r && r["chaos"] is not null && r.Remove("handFrom")), ("whose hands without chaos", v => Last(v) is { } r && r["chaos"] is not null && r.Remove("chaos")),
            ("two billion tricks", v => Set(v["players"]![0], "tricksWon", 2_000_000_000)), ("bids that can't be added up", v => Set(v["players"]![0], "bid", 2_000_000_000)), ("points beyond counting", v => Set(v["players"]![0], "score", -2_000_000_000)),
            ("two billion cards in a hand", v => Set(v["players"]![1], "handCount", 2_000_000_000)), ("two billion ranks", v => Set(v["config"]!["deck"], "maxRank", 2_000_000_000)),
            ("everybody plays the same hand", v => v["players"]![0]!["holdsHandOf"] is { } h && v["players"]!.AsArray().All(p => Set(p, "holdsHandOf", h.DeepClone()))),
            ("another number of cards than the round has", v => Set(v, "handSize", (int)v["handSize"]! + 1)), ("no word about the cards of the round", v => v.Remove("handSize")),
            ("a later round of two billion cards", v => v["config"]!["hands"] is JsonArray h && (h[^1] = 2_000_000_000) is not null), ("a round without cards", v => v["config"]!["hands"] is JsonArray h && (h[^1] = 0) is not null),
            ("cards for fewer rounds than there are", v => v["config"]!["hands"] is JsonArray h && h.Remove(h[^1])),
            ("a round that is missing", v => v["history"]!.AsArray() is { Count: > 0 } a && a.Remove(a[0])), ("the same player twice", v => Set(v["players"]![0], "id", $"{v["players"]![1]!["id"]}")),
            ("two cards from one player", v => v["currentTrick"]!.AsArray() is { Count: > 1 } t && Set(t[0], "playerId", $"{t[1]!["playerId"]}")),
        ];
        var met = new int[never.Length];
        JsonNode?[] junk = [null, 0, -1, 1, 7, 2_000_000_000, -2_000_000_000, 1.5, "", "p0", "p1", "H5", "Z1", "playing", "gameOver", "duel", true, false];
        Parallel.ForEach(recorded.Select((r, i) => (Json: r[(r.IndexOf(' ') + 1)..], i)), m => {
            void Try(JsonNode message, string what, bool must) {
                Interlocked.Increment(ref tried);
                var text = message.ToJsonString();
                try {
                    if (Read(text) is Said.GameIs { Game: { } g } said) {
                        if (must) throw new InvalidOperationException("taken for good");
                        Shows(g, said.You);
                    }
                } catch (FormatException) { Interlocked.Increment(ref refused); } catch (Exception e) { lock (wrong) wrong.Add($"message {m.i}, {what}: {e.GetType().Name}, {e.Message}"); }
            }
            for (int k = 0; k < never.Length; k++) {
                var all = JsonNode.Parse(m.Json)!;
                if (!never[k].Change(all["view"]!.AsObject())) continue;
                Interlocked.Increment(ref met[k]);
                Try(all, never[k].What, true);
            }
            // And anything anywhere: a value is another one, or gone.
            var random = new Random(m.i);
            for (int k = 0; k < 12; k++) {
                var all = JsonNode.Parse(m.Json)!;
                JsonNode at = all["view"]!;
                while (true) {
                    var inside = at is JsonObject o ? o.Select(p => (Key: p.Key, I: 0, p.Value)).ToArray() : at.AsArray().Select((v, i) => (Key: "", I: i, Value: v)).ToArray();
                    if (inside.Length == 0) break;
                    var (key, n, value) = inside[random.Next(inside.Length)];
                    if (value is JsonObject or JsonArray && random.Next(12) != 0) { at = value; continue; }
                    var to = junk[random.Next(junk.Length)]?.DeepClone();
                    bool gone = random.Next(4) == 0;
                    var what = $"{at.GetPath()}{(key.Length > 0 ? "." + key : $"[{n}]")} {(gone ? "gone" : $"= {to?.ToJsonString() ?? "null"}")}";
                    if (at is JsonObject of) { if (gone) of.Remove(key); else of[key] = to; } else if (gone) at.AsArray().RemoveAt(n); else at.AsArray()[n] = to;
                    Try(all, what, false);
                    break;
                }
            }
        });
        for (int k = 0; k < never.Length; k++) if (met[k] == 0) wrong.Add($"no message to try: {never[k].What}");
        return (tried, refused, wrong);
    }
    /// <summary>What the table and the results take for granted (Table.cs, TableWords.cs): it must not fail, and nothing may be endless.</summary>
    static void Shows(Game g, int you) {
        var v = new View(g, you);
        Describe(v);
        void Few(long n, string what) => That(n is >= 0 and <= 100, $"{n} {what}");
        Few(v.Hand.Count + (long)v.HiddenCount, "cards in your hand");
        Few(g.Bids.Sum(b => b ?? 0), "tricks bid"); // fails when there are too many to add
        Few(g.Config.Deck.Suits.Length, "colours"); Few(g.Tricks.Count, "tricks"); Few(g.Changes.Count, "changed bids");
        foreach (var h in v.OthersHidden) Few(h.Count, "cards that they can't see");
        foreach (var t in g.Tricks.Where(t => t.Cards.Length > 0)) That(t.Cards.Any(c => c.Seat == t.Winner), "a trick won by nobody in it");
        bool ended = g.Phase is Phase.RoundOver or Phase.GameOver or Phase.Duel;
        if (ended) {
            var r = g.History[^1];
            _ = g.Tricks[^1].Cards[^1];
            if (r.Chaos is { } chaos) for (int s = 0; s < g.Seats; s++) _ = (chaos[s], r.Won[Array.IndexOf(r.HandFrom!, s)], r.Bids[r.HandFrom![s]]);
        } else That(g.Tricks.Count == 0 || g.Phase == Phase.Playing, "tricks before the first card");
        if (g.Phase == Phase.AdjustBids) _ = g.Bids[you]!.Value;
        if (g.Phase == Phase.GameOver) _ = (g.Players[g.Winner!.Value], g.WinningTeam);
        if (g.Duel is { } d) {
            That(ended, "a coin in the middle of a round");
            _ = g.TeamOf(d.Players[0]);
            if (d.Winner is null) _ = g.Players[d.Callers[0]];
            Few(d.Players.Length + d.Tosses.Length, "players at the coin");
        }
    }

    // ---- ranked play: what the server says about it ----------------------------------------------------
    const string Mine = "0123456789abcdef0123456789abcdef0123456789abcdef";
    const string RankingText = """{"t":"ranking","me":{"rating":1216,"best":1240,"games":2,"wins":1,"place":1,"history":[{"at":1766600000000,"place":1,"of":4,"rating":1240,"change":40,"bots":3},{"at":1766700000000,"place":3,"of":3,"rating":1216,"change":-24}]},"ladder":[{"place":1,"name":"Ana\n{b}","rating":1216,"games":2,"wins":1,"me":true},{"place":2,"name":"Bob","rating":990,"games":7,"wins":0,"me":false}],"players":2,"inMatch":true}""";
    const string QueueText = """{"t":"queue","others":1,"bots":{"inMs":5000,"rating":1200}}""";
    static readonly string RankedRoom = RoomOf(Rules).Replace("\"players\":", """ "ranked":{"ratings":{"a":1200,"b":1287},"results":[{"playerId":"b","place":1,"before":1287,"after":1287,"absent":false},{"playerId":"a","place":2,"before":1200,"after":1181,"absent":true}]},"players":""");
    /// <summary>Whatever is changed in these messages: refused, or something that the pages can show.</summary>
    static void ShowsRanked(Said? said) {
        void In(long n, long least, long most, string what) => That(n >= least && n <= most, $"{n} {what}");
        if (said is Said.Ranking r) {
            foreach (int n in (int[])[r.Me.Rating, r.Me.Best, .. r.Me.History.SelectMany(h => (int[])[h.Rating, Math.Abs(h.Change)]), .. r.Ladder.Select(l => l.Rating)]) In(n, 0, 99_999, "points");
            In(r.Me.History.Length, 0, Ranked.MostHistory, "matches"); In(r.Ladder.Length, 0, Ranked.LadderRows, "rows");
            foreach (var h in r.Me.History) { In(h.Place, 1, h.Of, "as a place"); In(h.Bots, 0, h.Of - 1, "bots"); _ = h.At.ToLocalTime(); }
            foreach (var l in r.Ladder) That(l.Name.Length is > 0 and <= 20 && !l.Name.Any(char.IsControl), $"the name {l.Name}");
        }
        if (said is Said.Queue q) { In(q.Others ?? 0, 0, 1_000_000, "others"); That(q.Bots is not { } b || b.InMs is >= 0 and <= 86_400_000, "a wait"); }
        if (said is Said.RoomIs { Room: { Ranked: { } m } room }) That(room.Players.All(p => m.Ratings.ContainsKey(p.Id) && (m.Results is null || m.Results.Count(x => x.Player == p.Id) == 1)), "somebody without a rating");
    }

    public static readonly (string Name, Action Run)[] All = [
        ("ranked play is read: your rating and the ladder, the search, the ratings at the table and what became of them", () => {
            var r = (Said.Ranking)Read(RankingText)!;
            That(r is { Players: 2, InMatch: true, Me: { Rating: 1216, Best: 1240, Games: 2, Wins: 1, Place: 1, History: [{ Place: 1, Of: 4, Change: 40, Bots: 3 }, { Place: 3, Change: -24, Rating: 1216, Bots: 0 }] }, Ladder: [{ Me: true, Name: "Ana(b)" }, { Me: false, Place: 2, Rating: 990, Games: 7 }] }, $"{r}");
            That(r.Me.History[0].At == DateTimeOffset.FromUnixTimeMilliseconds(1766600000000), "another day");
            That(Read("""{"t":"ranking","me":{"rating":1200,"best":1200,"games":0,"wins":0,"place":null,"history":[],"later":{}},"ladder":[],"players":0,"inMatch":false,"later":1}""") is Said.Ranking { Me: { Place: null, History: [] }, Ladder: [], InMatch: false }, "a newcomer");
            That(Read(QueueText) is Said.Queue { Others: 1, Bots: (5000, 1200) } && Read("""{"t":"queue","others":0}""") is Said.Queue { Others: 0, Bots: null } && Read("""{"t":"queue","others":null}""") is Said.Queue { Others: null }, "another queue");
            var room = ((Said.RoomIs)Read(RankedRoom)!).Room;
            That(room.Ranked is { Results: [{ Player: "b", Place: 1, After: 1287, Absent: false }, { Player: "a", Before: 1200, After: 1181, Absent: true }] } m && m.Ratings["a"] == 1200 && m.Ratings["b"] == 1287, "other ratings");
            That(((Said.RoomIs)Read(RoomOf(Rules))!).Room.Ranked is null, "a room of friends is a ranked match");
            // More than there is room for: the best of the ladder, and your latest matches.
            var many = JsonNode.Parse(RankingText)!;
            for (int i = 3; i < 200; i++) { many["ladder"]!.AsArray().Add(JsonNode.Parse($$"""{"place":{{i}},"name":"N{{i}}","rating":900,"games":1,"wins":0,"me":false}""")); many["me"]!["history"]!.AsArray().Add(JsonNode.Parse($$"""{"at":1766700000000,"place":2,"of":3,"change":0,"rating":{{i}} }""")); }
            That(Read(many.ToJsonString()) is Said.Ranking { Ladder: { Length: 20 } l, Me.History: { Length: 50 } h } && l[^1].Place == 20 && h[^1].Rating == 199, "others than those");
        }),
        ("ranked messages that can't be true are refused, and whatever is changed in them does no harm", () => {
            foreach (var (text, was, now) in ((string, string, string)[])[(RankingText, "\"rating\":1216", "\"rating\":2000000000"), (RankingText, "\"rating\":1216", "\"rating\":-1"), (RankingText, "\"place\":3,\"of\":3", "\"place\":4,\"of\":3"), (RankingText, "\"of\":4", "\"of\":4000"), (RankingText, "\"bots\":3", "\"bots\":4"), (RankingText, "1766600000000", "9e18"), (RankingText, "\"inMatch\":true", "\"inMatch\":1"), (RankingText, "\"history\":[", "\"history\":[null,"),
                (QueueText, "\"others\":1", "\"others\":-1"), (QueueText, "\"others\":1,", ""), (QueueText, "5000", "-5"), (QueueText, "5000", "1e300"), (QueueText, ",\"rating\":1200", ""),
                (RankedRoom, "\"a\":1200,", ""), (RankedRoom, "\"a\":1200", "\"a\":1200,\"c\":1200"), (RankedRoom, "\"playerId\":\"b\"", "\"playerId\":\"a\""), (RankedRoom, "\"playerId\":\"b\"", "\"playerId\":\"nobody\""), (RankedRoom, "\"place\":1", "\"place\":0"), (RankedRoom, "\"absent\":true", "\"absent\":\"yes\""),
                ("""{"t":"game","view":null,"turnEndsInMs":44000}""", "44000", "-1"), ("""{"t":"game","view":null,"turnEndsInMs":44000}""", "44000", "\"soon\"")]) {
                That(text.Contains(was), $"no {was} to change");
                int at = text.IndexOf(was);
                try { Read(text[..at] + now + text[(at + was.Length)..]); } catch (FormatException) { continue; }
                That(false, $"taken for good: {now} instead of {was}");
            }
            JsonNode?[] junk = [null, 0, -1, 1, 7, 2_000_000_000, -2_000_000_000, 1e300, 1.5, "", "a", new string('W', 5000), "\u202E\n", true, false, new JsonArray(), new JsonObject()];
            var random = new Random(5);
            int refused = 0;
            for (int n = 0; n < 6000; n++) {
                var all = JsonNode.Parse(((string[])[RankingText, QueueText, RankedRoom])[n % 3])!;
                var at = all;
                while (true) {
                    var inside = at is JsonObject o ? o.Select(p => (Key: p.Key, I: 0, p.Value)).ToArray() : [.. at.AsArray().Select((v, i) => (Key: "", I: i, Value: v))];
                    if (inside.Length == 0) break;
                    var (key, i, value) = inside[random.Next(inside.Length)];
                    if (value is JsonObject or JsonArray && random.Next(8) != 0) { at = value; continue; }
                    var to = junk[random.Next(junk.Length)]?.DeepClone();
                    if (at is JsonObject of) { if (random.Next(4) == 0) of.Remove(key); else of[key] = to; } else at.AsArray()[i] = to;
                    break;
                }
                var text = all.ToJsonString();
                try { ShowsRanked(Read(text)); } catch (FormatException) { refused++; } catch (Exception e) { throw new InvalidOperationException($"{e.GetType().Name}, {e.Message}: {text[..Math.Min(400, text.Length)]}"); }
            }
            That(refused is > 1000 and < 6000, $"{refused} refused");
        }),
        ("who you are in ranked play: one long key for each server, made once, and what else is kept there stays", () => {
            var (key, saved) = RankKey.For("https://a.example", null);
            That(key.Length == 48 && key.All(char.IsAsciiHexDigitLower), "another kind of key than the browser's");
            That(RankKey.For("https://a.example", saved) == (key, saved), "another key the second time");
            var (other, both) = RankKey.For("https://b.example", saved);
            That(other != key && RankKey.For("https://a.example", both).Key == key && RankKey.For("https://b.example", both).Key == other, "one server has the key of another");
            // As the browser and the first desktop program write it (rankkey.ts), and with things in it that nobody knows here.
            That(RankKey.For("http://c", $$"""{"http://c":"{{Mine}}","x":{"y":[1]} }""").Key == Mine && RankKey.For("http://d", $$"""{"http://c":"{{Mine}}","x":{"y":[1]} }""").Saved.Contains(""" "x":{"y":[1]}""".Trim()), "the keys of the browser are not read");
            foreach (var bad in (string[])["", "no", "[]", "7", "null", """{"http://c":7}""", """{"http://c":"short"}""", $$"""{"http://c":"{{Mine}} {{Mine}}"}""", $$"""{"http://c":"{{Mine}}!"}""", """{"http://c":"\ud83d"}""", """{"\ud83d":1}"""]) {
                var (made, now) = RankKey.For("http://c", bad);
                That(made.Length == 48 && RankKey.For("http://c", now).Key == made, $"no key after {bad}");
            }
        }),
        ("messages to the server are as the browser writes them", () => {
            Player[] p = [new("x1", "Ana"), new("y2", "Bob")];
            foreach (var (made, asked) in ((byte[], string)[])[
                (Wire.Create("Zoë"), """{"t":"create","name":"Zo\u00EB"}"""), (Wire.Join("K7QF", "Ana"), """{"t":"join","code":"K7QF","name":"Ana"}"""), (Wire.Resume("tok"), """{"t":"resume","token":"tok"}"""), (Wire.Leave(), """{"t":"leave"}"""),
                (Wire.Ready(true), """{"t":"ready","ready":true}"""), (Wire.Rename("Eve"), """{"t":"rename","name":"Eve"}"""), (Wire.AddBot(Level.Hard), """{"t":"addBot","level":"hard"}"""), (Wire.RemoveBot("b"), """{"t":"removeBot","playerId":"b"}"""),
                (Wire.Ranking(Mine), $$"""{"t":"ranking","key":"{{Mine}}"}"""), (Wire.Queue(Mine, "Ana"), $$"""{"t":"queue","key":"{{Mine}}","name":"Ana"}"""), (Wire.Unqueue(), """{"t":"unqueue"}"""),
                (Wire.Remove("c"), """{"t":"remove","playerId":"c"}"""), (Wire.BotFor("c"), """{"t":"botFor","playerId":"c"}"""), (Wire.Back(), """{"t":"back"}"""),
                (Wire.Start(), """{"t":"start"}"""), (Wire.BackToLobby(), """{"t":"backToLobby"}"""), (Wire.Pong(), """{"t":"pong"}"""),
                (Wire.Act("1", new Move.Bid(2), p), """{"t":"action","actionId":"1","action":{"type":"bid","bid":2}}"""), (Wire.Act("2", new Move.Bid(0, new(1, 3)), p), """{"t":"action","actionId":"2","action":{"type":"bid","bid":0,"sideBet":{"target":"y2","tricks":3}}}"""),
                (Wire.Act("3", new Move.Play(Card.Parse("H13")), p), """{"t":"action","actionId":"3","action":{"type":"play","cardId":"H13"}}"""), (Wire.Act("4", new Move.ChooseTrump(Suit.White), p), """{"t":"action","actionId":"4","action":{"type":"chooseTrump","suit":"white"}}"""),
                (Wire.Act("5", new Move.Adjust(0, -1), p), """{"t":"action","actionId":"5","action":{"type":"adjustBid","target":"x1","delta":-1}}"""), (Wire.Act("6", new Move.SkipAdjust(), p), """{"t":"action","actionId":"6","action":{"type":"skipAdjust"}}"""), (Wire.Act("7", new Move.Call(CoinSide.Cap), p), """{"t":"action","actionId":"7","action":{"type":"callCoin","side":"cap"}}"""),
                (Wire.Act("8", new Move.Bid(2), p, "3|bidding"), """{"t":"action","actionId":"8","action":{"type":"bid","bid":2},"step":"3|bidding"}"""),
            ]) That(Text(made) == asked, $"{Text(made)} instead of {asked}");
        }),
        ("a room is read, and its rules go back as they came, also those that C# doesn't know", () => {
            var room = ((Said.RoomIs)Read(RoomOf(Rules))!).Room;
            var r = room.Rules;
            That(room is { Code: "K7QF", InGame: false, Players: [{ Name: "Ana<b>", Host: true, Bot: null }, { Bot: Level.Hard, Host: false }] }, "another room");
            That(r is { Mods: Mods.HalfBlind | Mods.Wheel, Extra: 1, PerColour: null, Rounds: 7, ForbidEvenBids: true, TrumpRule: TrumpRule.Standard, MayTrump: false, ColourAfterWizard: true, Extreme: false }, $"other rules: {r}");
            var back = Text(Wire.Rules(r with { Short = true }));
            That(back.Contains("\"magicianStart5\":true") && back.Contains("\"later\":{\"a\":[1,null]}") && back.Contains("\"cardsPerColour\":null") && back.Contains("\"short\":true"), back);
            var again = ((Said.RoomIs)Read(RoomOf(back[(back.IndexOf(':', 14) + 1)..^1]))!).Room.Rules;
            That(again with { Short = false } == r, $"{again}\nis not\n{r}");
        }),
        ("a message that can't be read is refused as a whole, one of an unknown kind is left alone", () => {
            That(Read("""{"t":"emote","from":"a"}""") is null, "an unknown kind");
            foreach (var bad in (string[])["", "[]", "7", "{}", """{"t":3}""", """{"t":"joined","code":"ABCD"}""", """{"t":"game"}""", """{"t":"game","view":{"kind":"classic","players":[]}}""", RoomOf("3"), RoomOf(Rules)[..200],
                """{"t":"error","code":"X","message":null}""", """{"t":"error","code":null,"message":"no"}""", """{"t":"joined","code":"ABCD","playerId":"a","token":null}""", $$"""{"t":"joined","code":"{{new string('A', 5000)}}","playerId":"a","token":"b"}""",
                RoomOf(Rules).Replace("K7QF", new string('K', 5000)), RoomOf(Rules).Replace("\"id\":\"a\"", "\"id\":null"), CrowdOf(13)]) {
                try { Read(bad); } catch (FormatException) { continue; }
                That(false, $"taken for good: {bad}");
            }
            That(Read("""{"t":"game","view":null}""") is Said.GameIs { Game: null, Extreme: false }, "no game");
            That(Read("""{"t":"game","view":{"kind":"extreme"}}""") is Said.GameIs { Game: null, Extreme: true }, "Sealed Fate");
        }),
        ("a name from somebody else can do no harm on the screen", () => {
            foreach (var (name, shown) in ((string?, string)[])[(" Ana ", "Ana"), ("a\nb\u202Ec", "abc"), ("{r Eve}", "(r Eve)"), ("\u200B\u200B", "?"), (null, "?"), (new('x', 30), new('x', 20)), (new string('x', 19) + "😀", new('x', 19)), ("Zoë 😀", "Zoë 😀")])
                That(Wire.Clean(name) == shown, $"{name} is shown as {Wire.Clean(name)}");
        }),
        ("half an emoji in a name doesn't make the whole room unreadable", () => {
            // The server cuts names after 20 characters, and an emoji is two of them.
            foreach (var (sent, shown) in ((string, string)[])[("Zoe \\ud83d", "Zoe"), ("\\ude00Zoe", "Zoe"), ("\\ud83d\\ude00", "😀"), ("\\ud83d", "?"), ("a\\\\ud83d", "a\\ud83d"), ("\\ud83d\\ud83d\\ude00", "😀")]) {
                var name = ((Said.RoomIs)Read(RoomOf(Rules).Replace("Bob", sent))!).Room.Players[1].Name;
                That(name == shown, $"{sent} is shown as {name}");
            }
            That(Read("""{"t":"error","code":"X","message":"\ud83d is not ready"}""") is Said.Refused { Why: "is not ready" }, "another reason");
            That(Wire.Clean("Zoe \ud83d") == "Zoe", "half an emoji typed here");
        }),
        ("what the server says to the player is cut to a length that can be read", () => That(((Said.Refused)Read($$"""{"t":"error","code":"X","message":"{{new string('x', 100_000)}}"}""")!).Why.Length <= 300, "all of it")),
        ("a room's options are those of the server, also where they don't fit the number of players", () => {
            var rules = new RoomRules { Mods = Mods.Teams | Mods.Chaos };
            var o = new Options { Online = true, Players = 5 };
            o.Take(rules);
            That(o.Rules(rules) == rules && o.On.Contains("Teams") && o.Problem is { } why && why.Contains("even number"), $"on: {string.Join(", ", o.On)}; {o.Problem}");
            o.Players = 6;
            That(o.Problem is null && o.On.Contains("Teams"), $"{o.Problem}");
            o.Rounds = 20;
            That(o.Problem is not null, "20 rounds with six players");
            // Against bots nobody else has chosen them: with an odd number they rest.
            var alone = new Options { Players = 5, Mods = Mods.Teams };
            That(alone.Problem is null && alone.On.Length == 0 && alone.Setup().Build().Mods == 0, "teams of five alone");
        }),
        ("many players are nothing that can be switched off", () => {
            var o = new Options { Players = 8 };
            That(o.On.Length == 1 && !o.Any, "there is something to switch off");
            o.NoSum = true;
            That(o.Any, "there is nothing to switch off");
        }),
        ("twelve players get the deck that was chosen, also with more colours or another number of cards (D-120)", () => {
            foreach (var (preset, extra, per, deck) in ((string, int, int?, (int, int, int, int))[])[("proportional", 1, null, (26, 8, 8, 5)), ("conservative", 0, 20, (20, 4, 4, 4)), ("proportional", 0, null, (26, 8, 8, 4)), ("balanced", 1, null, (22, 6, 6, 5))]) {
                var d = new Options { Players = 12, Preset = preset, Extra = extra, PerColour = per }.Setup().Build().Deck;
                That((d.MaxRank, d.Wizards, d.Jesters, d.Suits.Length) == deck, $"{preset}, {extra} more: {(d.MaxRank, d.Wizards, d.Jesters, d.Suits.Length)}");
            }
        }),
        ("invite links and addresses lead where they do in the browser", () => {
            foreach (var (typed, origin, code) in ((string, string?, string)[])[
                ("https://jest.example.com/?room=k7qf", "https://jest.example.com", "K7QF"), (" http://192.168.1.20:3001/?a=1&room=K7QF#x ", "http://192.168.1.20:3001", "K7QF"), ("192.168.1.20:3001", "http://192.168.1.20:3001", ""), ("localhost:3001", "http://localhost:3001", ""),
                ("jest.example.com", "https://jest.example.com", ""), ("HTTPS://Jest.Example.com:443/", "https://jest.example.com", ""), ("K7QF", null, ""), ("", null, ""), ("two words.com", null, ""), ("ftp://a.b", null, ""), ("https://", null, ""),
                ("https://jest.example.com@evil.example/?room=K7QF", "https://evil.example", "K7QF"), ("https://a.b:c@evil.example:8443", "https://evil.example:8443", ""),
            ]) That(Wire.Link(typed) == (origin is null ? null : ((string, string)?)(origin, code)), $"\"{typed}\" leads to {Wire.Link(typed)}");
            That(Wire.Address("https://a.b").ToString() == "wss://a.b/ws" && Wire.Address("http://1.2.3.4:3001/").ToString() == "ws://1.2.3.4:3001/ws", "another address");
            That(Wire.Code(" k7-qfz") == "K7QF", Wire.Code(" k7-qfz"));
        }),
        ("the next try comes after half a second, later ones after at most five", () => That(string.Join(' ', Enumerable.Range(0, 6).Select(i => Connection.Wait(i).TotalSeconds)) == "0.5 1 2 4 5 5" && Connection.Wait(100_000).TotalSeconds == 5, "other waits")),
        ("without a server there is no line, nothing can be said, and hanging up doesn't take long", () => {
            var clock = Stopwatch.StartNew();
            using var c = new Connection("http://127.0.0.1:9"); // nobody listens there
            for (; c.Next() is not Said.Lost; Thread.Sleep(5)) That(clock.Elapsed.TotalSeconds < 20, "nothing happened");
            That(c.Line == Line.Reconnecting && !c.Send(Wire.Start()), "something was said to nobody");
            c.Finish();
        }),
        ("a line is lost once, however many tries it takes to get it back", () => {
            using var door = new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback, 0);
            door.Start();
            int tries = 0, lost = 0;
            // Everybody is sent away at once, as Linux does when no server is there; Windows alone takes two seconds for that.
            _ = Task.Run(async () => { try { while (true) { (await door.AcceptTcpClientAsync()).Dispose(); Interlocked.Increment(ref tries); } } catch (Exception) { } });
            using var c = new Connection($"http://127.0.0.1:{((System.Net.IPEndPoint)door.LocalEndpoint).Port}");
            for (var clock = Stopwatch.StartNew(); Volatile.Read(ref tries) < 3; Thread.Sleep(5)) { if (c.Next() is Said.Lost) lost++; That(clock.Elapsed.TotalSeconds < 20, "no third try"); }
            Thread.Sleep(100);
            while (c.Next() is { } what) if (what is Said.Lost) lost++;
            That(lost == 1 && c.Line == Line.Reconnecting, $"lost {lost} times in {tries} tries");
        }),
        ("a ping is answered without anybody looking, and a line on which nothing comes any more is given up", () => {
            using var tcp = new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback, 0);
            tcp.Start();
            int port = ((System.Net.IPEndPoint)tcp.LocalEndpoint).Port;
            tcp.Stop();
            using var server = new System.Net.HttpListener { Prefixes = { $"http://localhost:{port}/" } };
            server.Start();
            var heard = Task.Run(async () => {
                var ws = (await (await server.GetContextAsync()).AcceptWebSocketAsync(null)).WebSocket;
                await ws.SendAsync("""{"t":"ping"}"""u8.ToArray(), System.Net.WebSockets.WebSocketMessageType.Text, true, default);
                var into = new byte[100];
                return Encoding.UTF8.GetString(into, 0, (await ws.ReceiveAsync(into, default)).Count); // and then not another word
            });
            using var c = new Connection($"http://localhost:{port}", silence: TimeSpan.FromSeconds(1));
            That(heard.Wait(10_000) && heard.Result == """{"t":"pong"}""", "no answer");
            That(c.Next() is Said.Opened && c.Line == Line.Open, "the line did not open");
            var clock = Stopwatch.StartNew();
            for (; c.Next() is not Said.Lost; Thread.Sleep(5)) That(clock.Elapsed.TotalSeconds < 10, "still waiting");
        }),
    ];

    // ---- at a real server ------------------------------------------------------------------------------
    /// <summary>Somebody in the C# version, played by a bot. Notes what it is told.</summary>
    sealed class Guest(string origin, string name) : IDisposable {
        public readonly string Name = name;
        public readonly Connection Line = new(origin);
        public RoomView? Room;
        public Said.GameIs? Now;
        public Said.Joined? Seat;
        public Said.GameIs? Missed;
        public int Lost, Left, Returned;
        /// <summary>In ranked play: who they are, and what they heard about it last.</summary>
        public readonly string Key = RankKey.For(origin, null).Key;
        public Said.Ranking? Ranking;
        public Said.Queue? Queue;
        public readonly List<Said.Refused> Refused = [];
        public bool Plays = true;
        string moved = "";
        static int moves;
        public void Look() {
            while (Line.Next() is { } said) {
                switch (said) {
                    case Said.Lost: Lost++; moved = ""; Now = null; break; // what was on the table then may be over: wait for the server
                    case Said.Joined j: That(Seat is null || Seat.You == j.You, "another seat after coming back"); if (Seat is not null) Returned++; Seat = j; break;
                    case Said.RoomIs r: Room = r.Room; break;
                    case Said.GameIs g: Now = g; break;
                    case Said.Missed m: Missed = m.End; break;
                    case Said.Ranking r: Ranking = r; break;
                    case Said.Queue q: Queue = q; break;
                    case Said.Left: Left++; Seat = null; Room = null; Now = null; break;
                    case Said.Refused r: Refused.Add(r); break;
                    case Said.Unreadable u: throw new InvalidOperationException($"{Name} can't read: {u.Why}");
                }
            }
            if (!Plays || Line.Line != Engine.Line.Open || Now is not { Game: { } game, You: var you, Step: { } step } || game.Turn != you) return;
            var v = new View(game, you);
            var at = $"{v.Round} {v.Phase} {Join(v.Bids)} {Join(v.Won)} {v.Table.Count} {v.Changes.Count} {v.Duel?.Tosses.Length}";
            if (at == moved) return;
            moved = at;
            int n = Interlocked.Increment(ref moves);
            Line.Send(Wire.Act($"c#{n}", Bot.Choose(v, (Level)(n % 3), Random.Shared.NextDouble)!, game.Players, step));
        }
        public void Dispose() => Line.Dispose();
    }
    static async Task Until(Guest[] all, Func<bool> done, string what, int seconds = 60) {
        for (var clock = Stopwatch.StartNew(); ; await Task.Delay(2)) {
            foreach (var g in all) g.Look();
            if (done()) return;
            That(clock.Elapsed.TotalSeconds < seconds, $"waited in vain for {what} ({string.Join("; ", all.SelectMany(g => g.Refused.Select(r => $"{g.Name}: {r.Why}")))})");
        }
    }
    static readonly object paper = new();
    static void Tell(string line) { lock (paper) { Console.WriteLine(line); Console.Out.Flush(); } }

    /// <summary>Two in C# and `browsers` others play a whole game by these rules; in its second round the server falls over.</summary>
    static async Task Table(string origin, RoomRules rules, int browsers, Action playing) {
        using Guest ana = new(origin, "Ana"), bob = new(origin, "Bob");
        Guest[] us = [ana, bob];
        await Until(us, () => us.All(g => g.Line.Line == Line.Open), "the line");
        ana.Line.Send(Wire.Create("Ana"));
        await Until(us, () => ana.Room is not null, "a room");
        var code = ana.Room!.Code;
        bob.Line.Send(Wire.Join(code, "Bob"));
        for (int i = 0; i < browsers; i++) Tell($"sit {code} Web{i + 1}");
        ana.Line.Send(Wire.Rules(rules));
        int n = 2 + browsers;
        await Until(us, () => ana.Room!.Players.Length == n && ana.Room.Rules.Rounds == rules.Rounds, "everybody");
        That(ana.Room.Rules with { Rest = rules.Rest } == rules, $"the server made {ana.Room.Rules}\nout of {rules}");
        foreach (var g in us) g.Line.Send(Wire.Ready(true));
        await Until(us, () => ana.Room!.Players.All(p => p.Ready), "everybody to be ready");
        ana.Line.Send(Wire.Start());
        await Until(us, () => us.All(g => g.Now?.Game?.Round == 2), "the second round");
        playing();
        await Until(us, () => us.All(g => g.Now?.Game?.Phase == Phase.GameOver), "the end of the game", 80);
        Game a = ana.Now!.Game!, b = bob.Now!.Game!;
        That(a.Players[ana.Now.You].Name == "Ana" && b.Players[bob.Now.You].Name == "Bob", "in the wrong seats");
        That(a.Scores.SequenceEqual(b.Scores) && a.Winner == b.Winner && a.WinningTeam == b.WinningTeam && a.History.Count == rules.Rounds && ana.Now.Id is { Length: > 5 } id && id == bob.Now.Id, "another end at the same table");
        That(us.All(g => g is { Lost: 1, Returned: 1, Left: 0 }), $"lost {ana.Lost} and {bob.Lost} times, back {ana.Returned} and {bob.Returned} times");
        That(us.All(g => g.Refused.Count == 0), $"refused: {string.Join(", ", us.SelectMany(g => g.Refused.Select(r => r.Why)))}");
        // Bob is away when Ana goes back to the lobby: he gets the end of the game when he is back.
        var (token, played) = (bob.Seat!.Token, ana.Now.Id);
        bob.Dispose();
        await Until([ana], () => ana.Room!.Players.Any(p => p.Name == "Bob" && !p.Connected), "Bob to be away");
        ana.Line.Send(Wire.BackToLobby());
        using Guest again = new(origin, "Bob");
        again.Line.Token = token;
        await Until([ana, again], () => ana.Now is { Game: null } && again is { Now.Game: null, Room.InGame: false, Missed: not null }, "the lobby");
        var end = again.Missed!;
        That(end.Id == played && end.Game is { Phase: Phase.GameOver } over && over.Scores.SequenceEqual(a.Scores) && over.Players[end.You].Name == "Bob", "Bob has missed another game");
    }
    /// <summary>What people do before a game, and what the server says no to.</summary>
    static async Task Lobby(string origin) {
        using Guest ana = new(origin, "Ana"), bob = new(origin, "Bob"), eve = new(origin, "Eve");
        Guest[] us = [ana, bob, eve];
        ana.Plays = bob.Plays = false;
        await Until(us, () => us.All(g => g.Line.Line == Line.Open), "the line");
        async Task No(Guest g, byte[] wish, string code) {
            g.Refused.Clear();
            g.Line.Send(wish);
            await Until(us, () => g.Refused.Count > 0, code);
            That(g.Refused[0].Code == code, $"{g.Refused[0]} instead of {code}");
        }
        await No(bob, Wire.Join("0000", "Bob"), "ROOM_NOT_FOUND");
        ana.Line.Send(Wire.Create("Ana"));
        await Until(us, () => ana.Room is not null, "a room");
        bob.Line.Send(Wire.Join(ana.Room!.Code, "Ana"));
        await Until(us, () => bob.Room?.Players is [_, { NameTaken: true }], "the same name twice");
        await No(bob, Wire.Ready(true), "NAME_TAKEN");
        bob.Line.Send(Wire.Rename("Bob"));
        await Until(us, () => bob.Room!.Players is [_, { NameTaken: false, Name: "Bob" }], "another name");
        await No(bob, Wire.Start(), "NOT_HOST");
        foreach (var level in Enum.GetValues<Level>()) ana.Line.Send(Wire.AddBot(level));
        await Until(us, () => ana.Room!.Players.Length == 5, "the bots");
        That(ana.Room!.Players.Select(p => p.Bot).SequenceEqual([null, null, Level.Easy, Level.Medium, Level.Hard]), "other bots");
        foreach (var p in ana.Room.Players[3..]) ana.Line.Send(Wire.RemoveBot(p.Id));
        ana.Line.Send(Wire.Rules(new() { Rounds = 1 }));
        await Until(us, () => ana.Room!.Players.Length == 3 && ana.Room.Rules.Rounds == 1, "two bots to go");
        // The host takes somebody out, who hears of it.
        eve.Line.Send(Wire.Join(ana.Room!.Code, "Eve"));
        await Until(us, () => ana.Room!.Players.Length == 4 && eve.Seat is not null, "Eve");
        ana.Line.Send(Wire.Remove(eve.Seat!.You));
        await Until(us, () => eve is { Left: 1, Line.Token: null } && eve.Refused.Count > 0 && ana.Room!.Players.Length == 3, "Eve to go");
        That(eve.Refused[^1].Code == "REMOVED", $"{eve.Refused[^1]}");
        ana.Line.Send(Wire.Ready(true));
        bob.Line.Send(Wire.Ready(true));
        await Until(us, () => ana.Room!.Players.All(p => p.Ready), "everybody to be ready");
        ana.Line.Send(Wire.Start());
        await Until(us, () => us[..2].Any(g => g.Now?.Game?.Turn == g.Now?.You && g.Now?.Game is not null), "somebody's turn");
        var next = us[..2].First(g => g.Now?.Game?.Turn == g.Now?.You);
        // A move that isn't allowed comes back with its name.
        await No(next, Wire.Act("mine", new Move.Bid(9), next.Now!.Game!.Players), "INVALID_BID");
        That(next.Refused[0].Action == "mine", "the refused move has no name");
        // A bot for somebody who doesn't move, but not at once. (The server's own tests wind the clock on.)
        await No(us[..2].First(g => g != next), Wire.BotFor(next.Seat!.You), "NOT_YET");
        await No(ana, Wire.Remove(ana.Room!.Players[1].Id), "GAME_IN_PROGRESS");
        // A seat that isn't there any more, and leaving for good.
        eve.Line.Token = "nobody has this one";
        await No(eve, Wire.Resume(eve.Line.Token), "SESSION_EXPIRED");
        That(eve is { Left: 2, Line.Token: null }, "the old seat is still remembered");
        bob.Line.Send(Wire.Leave());
        await Until(us, () => bob is { Left: 1, Line.Token: null }, "leaving");
        // Hanging up right after a word: it still arrives.
        ana.Line.Send(Wire.BackToLobby());
        ana.Line.Finish();
    }

    /// <summary>Several tables at once, everything at a server that falls over once.</summary>
    public static async Task<bool> Play(string origin) {
        var clock = Stopwatch.StartNew();
        (RoomRules Rules, int Browsers)[] tables = [
            (new() { Rounds = 3 }, 1),
            (new() { Rounds = 4, Mods = Mods.HalfBlind | Mods.SideBets | Mods.DoubleEdge | Mods.Chaos | Mods.Teams }, 2),
            (new() { Rounds = 4, Mods = Mods.Wheel | Mods.DoubleEdgeOnce, Extra = 2, PerColour = 9, TrumpRule = TrumpRule.Standard, MayTrump = false, ColourAfterWizard = false, ForbidEvenBids = true }, 3),
        ];
        try {
            await Lobby(origin);
            Tell("ok    online: a room, names, bots, moves that are refused, and leaving");
            // When they are all in the middle of it and the server has had time to write that down.
            int playing = 0;
            void Playing() { if (Interlocked.Increment(ref playing) == tables.Length) Tell("crash"); }
            await Task.WhenAll(tables.Select(t => Table(origin, t.Rules, t.Browsers, Playing)));
            Tell($"ok    online: {tables.Length} whole games with C# and browser players at one table, and everybody back after the server fell over ({clock.Elapsed.TotalSeconds:0.0} s)");
            return true;
        } catch (Exception e) { Tell($"WRONG online: {e.Message}"); return false; }
    }

    // ---- ranked play at a real server ------------------------------------------------------------------
    /// <summary>Asks for the ranked page and waits for it.</summary>
    static async Task<Said.Ranking> Page(Guest g) {
        g.Ranking = null;
        g.Line.Send(Wire.Ranking(g.Key));
        await Until([g], () => g.Ranking is not null, "the ranked page");
        return g.Ranking!;
    }
    /// <summary>Alone: bots fill the table; two turns run out, so a bot plays, until Cyd is back. The match counts. `begun`: others may look for a match now.</summary>
    static async Task Bots(string origin, Action begun) {
        using Guest cyd = new(origin, "Cyd") { Plays = false }, twice = new(origin, "Cyd");
        await Until([cyd, twice], () => cyd.Line.Line == Line.Open && twice.Line.Line == Line.Open, "the line");
        That(await Page(cyd) is { InMatch: false, Players: 0, Ladder: [], Me: { Rating: 1200, Place: null, History: [] } }, "not a newcomer");
        cyd.Line.Send(Wire.Queue(cyd.Key, "Cyd"));
        await Until([cyd], () => cyd.Queue is not null, "the search");
        That(cyd.Queue is { Others: 0, Bots: { InMs: > 1000 and <= 5000, Rating: 1200 } }, $"another search: {cyd.Queue}");
        // The same player in a second program: the first one stops looking, and nobody meets themselves.
        twice.Line.Send(Wire.Queue(cyd.Key, "Cyd"));
        await Until([cyd, twice], () => cyd.Queue is { Others: null } && twice.Queue is { Others: 0 }, "the first one to stop looking");
        twice.Line.Send(Wire.Unqueue());
        await Until([cyd, twice], () => twice.Queue is { Others: null }, "the second one to stop looking");
        cyd.Line.Send(Wire.Queue(cyd.Key, "Cyd"));
        await Until([cyd], () => cyd is { Room.InGame: true, Now.Game: not null }, "the bots", 15);
        That(cyd.Room is { Players: { Length: 4 } all, Ranked: { Results: null } m } && all.Count(p => p.Bot is not null) == 3 && !all.Any(p => p.Host) && m.Ratings.Values.All(r => r == 1200), "another table");
        Tell("shorten 2");
        await Until([cyd], () => cyd is { Lost: 1, Returned: 1, Now.Game.Config.Rounds: 2 }, "the server to be back", 20);
        begun();
        Game Now() => cyd.Now!.Game!;
        int me = cyd.Now!.You;
        bool There() => cyd.Room!.Players.First(p => p.Name == "Cyd").StandIn == false;
        await Until([cyd], () => Now().Turn == me, "Cyd's turn", 20);
        That(cyd.Now!.TurnEnds is > 30_000 and <= 45_000, $"{cyd.Now.TurnEnds} ms for a turn");
        var clock = Stopwatch.StartNew();
        await Until([cyd], () => Now().Bids[me] is not null, "the end of the turn");
        That(clock.Elapsed.TotalSeconds is > 30 and < 50 && There(), $"a bot moved after {clock.Elapsed.TotalSeconds:0.0} s, and {(There() ? "Cyd plays on" : "took over")}");
        await Until([cyd], () => !There(), "a bot to take over");
        cyd.Line.Send(Wire.Back());
        await Until([cyd], There, "Cyd to be back", 5);
        cyd.Plays = true;
        await Until([cyd], () => cyd.Room?.Ranked?.Results is not null && Now().Phase == Phase.GameOver, "the end of the match");
        var results = cyd.Room!.Ranked!.Results!;
        var id = Now().Players[me].Id;
        var mine = results.First(r => r.Player == id);
        That(!mine.Absent && mine.Before == 1200 && results.Where(r => r.Player != id).All(r => r.Before == r.After), $"other ratings: {string.Join(", ", results.Select(r => $"{r}"))}");
        var page = await Page(cyd);
        That(page is { InMatch: false, Me: { Games: 1, History: [{ Of: 4, Bots: 3 } h] } } && h.Rating == mine.After && h.Place == mine.Place && page.Me.Rating == mine.After && page.Ladder.Count(l => l is { Me: true, Name: "Cyd" }) == 1, "the match is not on the page");
    }
    /// <summary>A whole match of ten rounds: two in C#, two who speak like the browser. Ana leaves in the middle of it and comes back.</summary>
    static async Task Match(string origin) {
        using Guest ana = new(origin, "Ana"), bob = new(origin, "Bob");
        Guest[] us = [ana, bob];
        await Until(us, () => us.All(g => g.Line.Line == Line.Open), "the line");
        foreach (var g in us) g.Line.Send(Wire.Queue(g.Key, g.Name));
        await Until(us, () => us.All(g => g.Queue is { Others: 1 }), "each other");
        Tell("rank Web1");
        Tell("rank Web2");
        await Until(us, () => us.All(g => g.Now?.Game is not null), "a match", 20);
        That(ana.Room is { Players.Length: 4, Rules.Rounds: Ranked.Rounds } room && room.Players.All(p => p.Bot is null) && ana.Room.Code == bob.Room!.Code, "another table");
        await Until(us, () => bob.Now!.Game!.Round == 2, "the second round");
        // Nobody can end it for everybody.
        bob.Line.Send(Wire.BackToLobby());
        await Until(us, () => bob.Refused.Count > 0, "a refusal", 10);
        That(bob.Room!.InGame, "one player has ended the match");
        bob.Refused.Clear();
        ana.Line.Send(Wire.Leave());
        await Until(us, () => ana is { Left: 1, Room: null }, "leaving");
        That((await Page(ana)).InMatch, "no way back to the match");
        ana.Line.Send(Wire.Queue(ana.Key, "Ana"));
        await Until(us, () => ana.Now?.Game is not null && ana.Room is not null, "the way back", 10);
        That(ana.Room!.Code == bob.Room!.Code && ana.Now!.Game!.Players[ana.Now.You].Name == "Ana", "another match");
        await Until(us, () => us.All(g => g.Room?.Ranked?.Results is not null && g.Now?.Game?.Phase == Phase.GameOver), "the end of the match", 150);
        var results = ana.Room!.Ranked!.Results!;
        That(ana.Now!.Game!.History.Count == Ranked.Rounds && results.SequenceEqual(bob.Room!.Ranked!.Results!), "another end for each of them");
        That(results.All(r => !r.Absent && r.Before == 1200) && results[0].Place == 1 && results[0].After > 1200 && results[^1].After < 1200 && Math.Abs(results.Sum(r => r.After - r.Before)) <= 3, $"other ratings: {string.Join(", ", results.Select(r => $"{r}"))}");
        foreach (var g in us) {
            var mine = results.First(r => r.Player == g.Seat!.You);
            var page = await Page(g);
            That(page is { InMatch: false, Players: >= 4, Me: { Games: 1, History: [{ Of: 4, Bots: 0 } h] } } && h.Change == mine.After - mine.Before && page.Ladder.Any(l => l.Me && l.Rating == mine.After), $"{g.Name}'s page shows something else");
        }
        // The next one, straight from the end of this one.
        bob.Line.Send(Wire.Queue(bob.Key, "Bob"));
        await Until(us, () => bob is { Left: 1, Room: null, Queue.Others: 0 }, "the next search", 10);
        bob.Line.Send(Wire.Unqueue());
        await Until(us, () => bob.Queue is { Others: null }, "the end of the search", 10);
        That(us.All(g => g.Refused.Count == 0), $"refused: {string.Join(", ", us.SelectMany(g => g.Refused.Select(r => r.Why)))}");
    }
    public static async Task<bool> PlayRanked(string origin) {
        var clock = Stopwatch.StartNew();
        try {
            // The second table begins when the server has been down for the first.
            var begun = new TaskCompletionSource();
            async Task Second() { await begun.Task; await Match(origin); Tell($"ok    ranked: a whole match of C# and browser players, one of them left and came back, and the new ratings are on the page ({clock.Elapsed.TotalSeconds:0.0} s)"); }
            async Task First() { try { await Bots(origin, begun.SetResult); } catch (Exception e) { begun.TrySetException(e); throw; } Tell($"ok    ranked: bots fill the table, turns run out, a bot takes over and gives the seat back, and the match counts ({clock.Elapsed.TotalSeconds:0.0} s)"); }
            await Task.WhenAll(First(), Second());
            return true;
        } catch (Exception e) { Tell($"WRONG ranked: {e.Message}"); return false; }
    }
}
