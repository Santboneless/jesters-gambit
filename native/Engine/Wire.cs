// What the game server and a player say to each other (packages/shared-types/src/index.ts), so that C# and browser players
// can sit at one table. JSON, one object per message, with its kind in "t". The server decides everything; it sends what
// this player may see, and gets wishes. Pure: the line itself is Connection.cs.
using System.Text;
using System.Text.Json;

namespace JestersGambit.Engine;

/// <summary>Somebody in a room. `StandIn`: a bot plays for them while they are away, or there but don't move. `NameTaken`: somebody who came earlier has this name.</summary>
public sealed record RoomPlayer(string Id, string Name, bool Connected, bool Host, Level? Bot, bool StandIn, bool Ready, bool NameTaken);

/// <summary>The rules of a room, chosen by its host.</summary>
public sealed record RoomRules {
    public Mods Mods { get; init; }
    public string Preset { get; init; } = "balanced";
    /// <summary>0, 1 (white) or 2 (white and black).</summary>
    public int Extra { get; init; }
    public int? PerColour { get; init; }
    /// <summary>With Mods.Stacked: 2 or 3 decks in one.</summary>
    public int Decks { get; init; } = 2;
    public int? Rounds { get; init; }
    public bool Short { get; init; }
    public bool ForbidEvenBids { get; init; }
    public TrumpRule TrumpRule { get; init; }
    public bool MayTrump { get; init; } = true;
    public bool ColourAfterWizard { get; init; } = true;
    /// <summary>Sealed Fate, which this version can't play.</summary>
    public bool Extreme { get; init; }
    /// <summary>What this version doesn't know goes back to the server as it came.</summary>
    public string Rest { get; init; } = "{}";
}
public sealed record RoomView(string Code, bool InGame, RoomPlayer[] Players, RoomRules Rules) {
    /// <summary>A ranked match (Ranked.cs), or null: a room of friends.</summary>
    public Ranked? Ranked { get; init; }
}

/// <summary>What the server says. Two more kinds are not from the server: the line is there, the line is gone.</summary>
public abstract record Said {
    public sealed record Opened : Said;
    public sealed record Lost : Said;
    /// <summary>You have a seat. The token leads back to it later: it is a secret, and belongs into the save file only.</summary>
    public sealed record Joined(string Code, string You, string Token) : Said;
    public sealed record RoomIs(RoomView Room) : Said;
    /// <summary>`Game`: null in the lobby, and in Sealed Fate. `NextRound`: ms until the next round is dealt. `Id` and `BotRounds` are for your statistics (D-110).</summary>
    public sealed record GameIs(Game? Game, int You, bool Extreme, double? NextRound, string? Id, int[] BotRounds) : Said {
        /// <summary>Names this moment of the game for the server; it goes back with your move (D-129). An older server has none.</summary>
        public string? Step { get; init; }
        /// <summary>In a ranked match: ms that are left to the player whose turn it is.</summary>
        public double? TurnEnds { get; init; }
    }
    /// <summary>The end of a game that went on without you, for your statistics (D-129). You are in the lobby.</summary>
    public sealed record Missed(GameIs End) : Said;
    /// <summary>`Code`: for the program, `Why`: for the player. `Action`: the move that was refused.</summary>
    public sealed record Refused(string Code, string Why, string? Action) : Said;
    /// <summary>Ranked play: your rating, the best of this server, how many have one, and whether a match of yours is still going on.</summary>
    public sealed record Ranking(RankedProfile Me, LadderRow[] Ladder, int Players, bool InMatch) : Said;
    /// <summary>You are looking for a match, together with so many others; null: not any more. `Bots`: when they take the empty seats if nobody else comes (ms), and their rating.</summary>
    public sealed record Queue(int? Others, (double InMs, int Rating)? Bots) : Said;
    /// <summary>Your seat is gone: you left, or the room was closed.</summary>
    public sealed record Left : Said;
    public sealed record Ping : Said;
    /// <summary>Something this version can't make sense of. `Why` is for whoever looks for the reason.</summary>
    public sealed record Unreadable(string Why) : Said;
}

public static class Wire {
    public const string Path = "/ws";
    public const int NameMax = 20, CodeLength = 4;
    static readonly string[] levels = ["easy", "medium", "hard"];

    /// <summary>A name from somebody else: no line breaks, nothing invisible, no curly brackets (they colour words on the screen), and not too long.</summary>
    public static string Clean(string? name, int most = NameMax) {
        var s = new string([.. Whole(name ?? "").Where(c => !char.IsControl(c) && char.GetUnicodeCategory(c) is not (System.Globalization.UnicodeCategory.Format or System.Globalization.UnicodeCategory.LineSeparator or System.Globalization.UnicodeCategory.ParagraphSeparator)).Select(c => c switch { '{' => '(', '}' => ')', _ => c })]).Trim();
        return s.Length == 0 ? "?" : s.Length <= most ? s : s[..(char.IsHighSurrogate(s[most - 1]) ? most - 1 : most)];
    }
    /// <summary>Without halves of characters: an emoji is two of them, and somebody may have cut in between.</summary>
    static string Whole(string s) {
        var whole = new StringBuilder(s.Length);
        for (int i = 0; i < s.Length; i++) {
            if (!char.IsSurrogate(s[i])) whole.Append(s[i]);
            else if (i + 1 < s.Length && char.IsSurrogatePair(s[i], s[i + 1])) whole.Append(s, i++, 2);
        }
        return whole.ToString();
    }
    /// <summary>A text that people have written. .NET refuses one with half a character in it, the browser doesn't.</summary>
    internal static string? Loose(JsonElement e) {
        try { return e.GetString(); } catch (InvalidOperationException) when (e.ValueKind == JsonValueKind.String) {
            var raw = e.GetRawText();
            var s = new StringBuilder(raw.Length);
            for (int i = 1; i < raw.Length - 1; i++) {
                if (raw[i] != '\\') s.Append(raw[i]);
                else if (raw[++i] == 'u') { s.Append((char)Convert.ToInt32(raw.Substring(i + 1, 4), 16)); i += 4; }
                else s.Append(raw[i] switch { 'n' or 'r' or 't' or 'b' or 'f' => ' ', var c => c });
            }
            return Whole(s.ToString());
        }
    }
    /// <summary>Something short that has to be there: an id, a token.</summary>
    internal static string Key(JsonElement e) => e.GetString() is { Length: > 0 and <= 200 } s ? s : throw new FormatException("no name for it, or an endless one");

    // ---- what comes in --------------------------------------------------------------------------------
    /// <summary>A message; null if it is of a kind this version doesn't know (a newer server). Throws a FormatException if it can't be read.</summary>
    public static Said? Read(ReadOnlyMemory<byte> json) {
        try {
            using var doc = JsonDocument.Parse(json);
            var m = doc.RootElement;
            string Text(string name) => Key(m.GetProperty(name));
            static string CodeOf(string code) => code.Length <= 8 && code.All(char.IsAsciiLetterOrDigit) ? code : throw new FormatException("no code of a room");
            static string Words(JsonElement e) => Loose(e) is { } s ? Clean(s, 300) : throw new FormatException("an error without words");
            return Text("t") switch {
                "joined" => new Said.Joined(CodeOf(Text("code")), Text("playerId"), Text("token")), "room" => ReadRoom(m.GetProperty("room")) is var r && CodeOf(r.Code) == r.Code ? new Said.RoomIs(r) : null, "game" => ReadGame(m), "missed" => new Said.Missed(ReadGame(m)),
                "error" => new Said.Refused(Text("code"), Words(m.GetProperty("message")), m.TryGetProperty("actionId", out var a) ? a.GetString() : null), "left" => new Said.Left(), "ping" => new Said.Ping(),
                "ranking" => ReadRanking(m), "queue" => ReadQueue(m), _ => null,
            };
        } catch (Exception e) when (e is JsonException or KeyNotFoundException or InvalidOperationException or ArgumentException or IndexOutOfRangeException or OverflowException) { throw new FormatException(e.Message, e); }
    }
    static Said.GameIs ReadGame(JsonElement m) {
        var view = m.GetProperty("view");
        double? next = m.TryGetProperty("nextRoundInMs", out var ms) ? ms.GetDouble() : null, turn = m.TryGetProperty("turnEndsInMs", out var left) ? Wait(left) : null;
        var id = m.TryGetProperty("gameId", out var name) && name.ValueKind != JsonValueKind.Null ? Key(name) : null;
        int[] away = m.TryGetProperty("botRounds", out var rounds) ? [.. rounds.EnumerateArray().Select(r => r.GetInt32())] : [];
        if (away.Length > Setup.MaxRounds) throw new FormatException($"{away.Length} rounds played by a bot");
        if (view.ValueKind == JsonValueKind.Null) return new(null, -1, false, next, id, away);
        if (view.GetProperty("kind").GetString() == "extreme") return new(null, -1, true, next, id, away);
        var (game, you) = Game.Seen(view);
        return new(game, you, false, next, id, away) { Step = m.TryGetProperty("step", out var step) && step.ValueKind != JsonValueKind.Null ? Key(step) : null, TurnEnds = turn };
    }
    static RoomView ReadRoom(JsonElement r) {
        static bool Is(JsonElement of, string name) => of.TryGetProperty(name, out var e) && e.ValueKind == JsonValueKind.True;
        if (r.GetProperty("players").GetArrayLength() > Setup.MaxPlayers) throw new FormatException("more players than chairs");
        var room = new RoomView(Key(r.GetProperty("code")), r.GetProperty("status").GetString() == "inGame", [.. r.GetProperty("players").EnumerateArray().Select(p => {
            int bot = p.TryGetProperty("bot", out var level) && level.ValueKind == JsonValueKind.String ? Array.IndexOf(levels, level.GetString()) : -2;
            return new RoomPlayer(Key(p.GetProperty("id")), Clean(Loose(p.GetProperty("name"))), Is(p, "connected"), Is(p, "isHost"), bot == -2 ? null : (Level)Math.Max(0, bot), Is(p, "standIn"), Is(p, "ready"), Is(p, "nameTaken"));
        })], ReadRules(r.GetProperty("settings"))) { Ranked = r.TryGetProperty("ranked", out var ranked) && ranked.ValueKind != JsonValueKind.Null ? ReadRanked(ranked) : null };
        if (room.Ranked is { } match && !match.Ratings.Keys.ToHashSet().SetEquals(room.Players.Select(p => p.Id))) throw new FormatException("the ratings of others than those at the table");
        return room;
    }

    // ---- ranked play ----------------------------------------------------------------------------------
    /// <summary>More than the server ever has, and still few enough letters for the screen.</summary>
    const int MostPoints = 99_999, MostMatches = 999_999;
    static int Within(JsonElement e, int least, int most) => e.GetInt32() is var n && n >= least && n <= most ? n : throw new FormatException($"{n} where {least} to {most} can be");
    /// <summary>A time to wait, in ms: at most a day.</summary>
    static double Wait(JsonElement e) => e.GetDouble() is >= 0 and <= 86_400_000 and var ms ? ms : throw new FormatException("a time that nobody waits");
    static Ranked ReadRanked(JsonElement r) {
        var ratings = new Dictionary<string, int>();
        foreach (var p in r.GetProperty("ratings").EnumerateObject()) ratings[p.Name] = Within(p.Value, 0, MostPoints);
        var results = r.GetProperty("results");
        if (ratings.Count > Setup.MaxPlayers) throw new FormatException("more ratings than chairs");
        if (results.ValueKind == JsonValueKind.Null) return new(ratings, null);
        RankedResult[] all = [.. results.EnumerateArray().Take(Setup.MaxPlayers + 1).Select(x => new RankedResult(Key(x.GetProperty("playerId")), Within(x.GetProperty("place"), 1, Setup.MaxPlayers), Within(x.GetProperty("before"), 0, MostPoints), Within(x.GetProperty("after"), 0, MostPoints), x.GetProperty("absent").GetBoolean()))];
        // Everybody who had a rating at the beginning has one at the end, once.
        if (all.Length != ratings.Count || all.DistinctBy(x => x.Player).Count() != all.Length || !all.All(x => ratings.ContainsKey(x.Player))) throw new FormatException("the results of others than those at the table");
        return new(ratings, all);
    }
    static Said.Ranking ReadRanking(JsonElement m) {
        var me = m.GetProperty("me");
        int players = Within(m.GetProperty("players"), 0, int.MaxValue);
        int? place = me.GetProperty("place") is { ValueKind: not JsonValueKind.Null } p ? Within(p, 1, int.MaxValue) : null;
        // The latest, if a newer server remembers more of them; the best, if it shows more.
        RankedMatch[] history = [.. me.GetProperty("history").EnumerateArray().TakeLast(Ranked.MostHistory).Select(h => {
            int of = Within(h.GetProperty("of"), 2, Setup.MaxPlayers);
            return new RankedMatch(DateTimeOffset.FromUnixTimeMilliseconds(h.GetProperty("at").GetInt64()), Within(h.GetProperty("place"), 1, of), of, Within(h.GetProperty("rating"), 0, MostPoints), Within(h.GetProperty("change"), -MostPoints, MostPoints), h.TryGetProperty("bots", out var bots) ? Within(bots, 0, of - 1) : 0);
        })];
        LadderRow[] ladder = [.. m.GetProperty("ladder").EnumerateArray().Take(Ranked.LadderRows).Select(r => new LadderRow(Within(r.GetProperty("place"), 1, int.MaxValue), Clean(Loose(r.GetProperty("name"))), Within(r.GetProperty("rating"), 0, MostPoints), Within(r.GetProperty("games"), 0, MostMatches), Within(r.GetProperty("wins"), 0, MostMatches), r.GetProperty("me").GetBoolean()))];
        return new(new(Within(me.GetProperty("rating"), 0, MostPoints), Within(me.GetProperty("best"), 0, MostPoints), Within(me.GetProperty("games"), 0, MostMatches), Within(me.GetProperty("wins"), 0, MostMatches), place, history), ladder, players, m.GetProperty("inMatch").GetBoolean());
    }
    static Said.Queue ReadQueue(JsonElement m) {
        var others = m.GetProperty("others");
        return new(others.ValueKind == JsonValueKind.Null ? null : Within(others, 0, 1_000_000), m.TryGetProperty("bots", out var b) && b.ValueKind != JsonValueKind.Null ? (Wait(b.GetProperty("inMs")), Within(b.GetProperty("rating"), 0, MostPoints)) : null);
    }
    static readonly string[] known = [.. Game.ModNames, "preset", "extraColours", "cardsPerColour", "decks", "rounds", "short", "forbidBidSumEqualsHandSize", "trumpRule", "mayTrumpInsteadOfFollowing", "colourAfterWizardLead", "game"];
    /// <summary>What an older server doesn't send is as it was before there was a choice.</summary>
    static RoomRules ReadRules(JsonElement s) {
        JsonElement? Get(string name) => s.TryGetProperty(name, out var e) && e.ValueKind != JsonValueKind.Null ? e : null;
        bool Is(string name, bool usual = false) => Get(name)?.GetBoolean() ?? usual;
        return new() {
            Mods = Game.ReadMods(s), Preset = Get("preset")?.GetString() ?? "balanced", Extra = Math.Clamp(Get("extraColours")?.GetInt32() ?? 0, 0, 2), PerColour = Get("cardsPerColour")?.GetInt32(), Decks = Math.Clamp(Get("decks")?.GetInt32() ?? 2, 2, 3), Rounds = Get("rounds")?.GetInt32(), Short = Is("short"),
            ForbidEvenBids = Is("forbidBidSumEqualsHandSize"), TrumpRule = Get("trumpRule")?.GetString() == "standard" ? TrumpRule.Standard : TrumpRule.LeadEachTrick, MayTrump = Is("mayTrumpInsteadOfFollowing", true), ColourAfterWizard = Is("colourAfterWizardLead", true),
            Extreme = Get("game")?.GetString() == "extreme", Rest = $"{{{string.Join(',', s.EnumerateObject().Where(p => !known.Contains(p.Name)))}}}",
        };
    }

    // ---- what goes out --------------------------------------------------------------------------------
    static byte[] Write(string kind, Action<Utf8JsonWriter>? more = null) {
        using var s = new MemoryStream();
        using (var j = new Utf8JsonWriter(s)) {
            j.WriteStartObject();
            j.WriteString("t", kind);
            more?.Invoke(j);
            j.WriteEndObject();
        }
        return s.ToArray();
    }
    public static byte[] Create(string name) => Write("create", j => j.WriteString("name", name));
    public static byte[] Join(string code, string name) => Write("join", j => { j.WriteString("code", code); j.WriteString("name", name); });
    /// <summary>Back to your seat.</summary>
    public static byte[] Resume(string token) => Write("resume", j => j.WriteString("token", token));
    public static byte[] Leave() => Write("leave");
    public static byte[] Rename(string name) => Write("rename", j => j.WriteString("name", name));
    public static byte[] Ready(bool ready) => Write("ready", j => j.WriteBoolean("ready", ready));
    /// <summary>From here on for the host alone.</summary>
    public static byte[] Start() => Write("start");
    public static byte[] BackToLobby() => Write("backToLobby");
    public static byte[] AddBot(Level level) => Write("addBot", j => j.WriteString("level", levels[(int)level]));
    public static byte[] RemoveBot(string id) => Write("removeBot", j => j.WriteString("playerId", id));
    /// <summary>In the lobby: takes a person out of the room (D-156).</summary>
    public static byte[] Remove(string id) => Write("remove", j => j.WriteString("playerId", id));
    /// <summary>In a game: a bot plays for somebody who is there but doesn't move, until they are back (D-156).</summary>
    public static byte[] BotFor(string id) => Write("botFor", j => j.WriteString("playerId", id));
    /// <summary>"I'm back": the bot gives you your seat.</summary>
    public static byte[] Back() => Write("back");
    /// <summary>So long the table waits for somebody before the host may do that, in ms (IDLE_AFTER_MS).</summary>
    public const double IdleAfter = 30_000;
    public static byte[] Rules(RoomRules r) => Write("settings", j => {
        void Number(string name, int? n) { if (n is { } x) j.WriteNumber(name, x); else j.WriteNull(name); }
        j.WriteStartObject("settings");
        for (int i = 0; i < Game.ModNames.Length; i++) j.WriteBoolean(Game.ModNames[i], ((int)r.Mods >> i & 1) != 0);
        j.WriteString("preset", r.Preset);
        j.WriteNumber("extraColours", r.Extra);
        Number("cardsPerColour", r.PerColour);
        j.WriteNumber("decks", r.Decks);
        Number("rounds", r.Rounds);
        j.WriteBoolean("short", r.Short);
        j.WriteBoolean("forbidBidSumEqualsHandSize", r.ForbidEvenBids);
        j.WriteString("trumpRule", r.TrumpRule == TrumpRule.Standard ? "standard" : "leadEachTrick");
        j.WriteBoolean("mayTrumpInsteadOfFollowing", r.MayTrump);
        j.WriteBoolean("colourAfterWizardLead", r.ColourAfterWizard);
        j.WriteString("game", r.Extreme ? "extreme" : "classic");
        using var rest = JsonDocument.Parse(r.Rest);
        foreach (var p in rest.RootElement.EnumerateObject()) p.WriteTo(j);
        j.WriteEndObject();
    });
    /// <summary>Ranked play: how you stand there. `key`: who you are at this server (RankKey), a secret between the two of you.</summary>
    public static byte[] Ranking(string key) => Write("ranking", j => j.WriteString("key", key));
    /// <summary>Looks for a ranked match, or goes back to the one you are in the middle of.</summary>
    public static byte[] Queue(string key, string name) => Write("queue", j => { j.WriteString("key", key); j.WriteString("name", name); });
    public static byte[] Unqueue() => Write("unqueue");
    /// <summary>The answer to the server's ping: some hosts only stay awake while something comes in.</summary>
    public static byte[] Pong() => Write("pong");
    /// <summary>Something went wrong in this program: a line for the server's log. Nothing about the player.</summary>
    public static byte[] Report(string what) => Write("report", j => j.WriteString("message", what.Length > 300 ? what[..300] : what));
    /// <summary>A move. `id`: another one for every move, so that the server takes none twice. `step`: the one of the table that you saw; the server leaves a move for an earlier one alone.</summary>
    public static byte[] Act(string id, Move move, Player[] players, string? step = null) => Write("action", j => {
        j.WriteString("actionId", id);
        j.WriteStartObject("action");
        switch (move) {
            case Move.ChooseTrump m: j.WriteString("type", "chooseTrump"); j.WriteString("suit", Game.SuitNames[(int)m.Suit]); break;
            case Move.Bid m:
                j.WriteString("type", "bid");
                j.WriteNumber("bid", m.Tricks);
                if (m.Side is not { } side) break;
                j.WriteStartObject("sideBet");
                j.WriteString("target", players[side.Target].Id);
                j.WriteNumber("tricks", side.Tricks);
                j.WriteEndObject();
                break;
            case Move.Adjust m: j.WriteString("type", "adjustBid"); j.WriteString("target", players[m.Target].Id); j.WriteNumber("delta", m.Delta); break;
            case Move.SkipAdjust: j.WriteString("type", "skipAdjust"); break;
            case Move.Play m: j.WriteString("type", "play"); j.WriteString("cardId", m.Card.Id); break;
            case Move.Call m: j.WriteString("type", "callCoin"); j.WriteString("side", m.Side == CoinSide.Crown ? "crown" : "cap"); break;
            default: throw new ArgumentException("the server does this by itself");
        }
        j.WriteEndObject();
        if (step is not null) j.WriteString("step", step);
    });

    // ---- which server ---------------------------------------------------------------------------------
    /// <summary>Reads what somebody was sent: a whole invite link, or only the address of a server ("192.168.1.20:3001" too). The same as readLink in connection.ts.</summary>
    public static (string Origin, string Code)? Link(string text) {
        var t = text.Trim();
        if (t.Length == 0 || t.Any(char.IsWhiteSpace)) return null;
        bool full = t.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || t.StartsWith("https://", StringComparison.OrdinalIgnoreCase);
        if (!full) {
            // On the own network there is no lock on the door; everywhere else there is.
            var host = t.Split(':', '/')[0];
            t = (host == "localhost" || host.All(c => char.IsAsciiDigit(c) || c == '.') ? "http://" : "https://") + t;
        }
        if (!Uri.TryCreate(t, UriKind.Absolute, out var url) || url.Scheme is not ("http" or "https") || (!url.Host.Contains('.') && url.Host != "localhost")) return null;
        var room = url.Query.TrimStart('?').Split('&').FirstOrDefault(q => q.StartsWith("room=", StringComparison.Ordinal))?[5..] ?? "";
        // Never what stands before an @: "https://jest.example.com@evil.example" is evil.example, and has to look like it.
        return ($"{url.Scheme}://{url.IdnHost}{(url.IsDefaultPort ? "" : $":{url.Port}")}", Code(Uri.UnescapeDataString(room)));
    }
    /// <summary>A room's code as it is typed: capitals and digits, at most four.</summary>
    public static string Code(string typed) { var c = new string([.. typed.ToUpperInvariant().Where(char.IsAsciiLetterOrDigit)]); return c.Length > CodeLength ? c[..CodeLength] : c; }
    /// <summary>Where the server listens.</summary>
    public static Uri Address(string origin) => new((origin.StartsWith("https", StringComparison.OrdinalIgnoreCase) ? "wss" : "ws") + origin[origin.IndexOf(':')..].TrimEnd('/') + Path);
}
