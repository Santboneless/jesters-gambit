// What the game server and a player say to each other (packages/shared-types/src/index.ts), so that C# and browser players
// can sit at one table. JSON, one object per message, with its kind in "t". The server decides everything; it sends what
// this player may see, and gets wishes. Pure: the line itself is Connection.cs.
using System.Text;
using System.Text.Json;

namespace JestersGambit.Engine;

/// <summary>Somebody in a room. `StandIn`: a bot plays for them while they are away. `NameTaken`: somebody who came earlier has this name.</summary>
public sealed record RoomPlayer(string Id, string Name, bool Connected, bool Host, Level? Bot, bool StandIn, bool Ready, bool NameTaken);

/// <summary>The rules of a room, chosen by its host.</summary>
public sealed record RoomRules {
    public Mods Mods { get; init; }
    public string Preset { get; init; } = "balanced";
    /// <summary>0, 1 (white) or 2 (white and black).</summary>
    public int Extra { get; init; }
    public int? PerColour { get; init; }
    public int? Rounds { get; init; }
    public bool Short { get; init; }
    public bool ForbidEvenBids { get; init; }
    public TrumpRule TrumpRule { get; init; }
    public bool MayTrump { get; init; } = true;
    public bool ColourAfterWizard { get; init; } = true;
    /// <summary>Wizard Extreme, which this version can't play.</summary>
    public bool Extreme { get; init; }
    /// <summary>What this version doesn't know goes back to the server as it came.</summary>
    public IReadOnlyDictionary<string, string> Rest { get; init; } = new Dictionary<string, string>();

    /// <summary>The game these rules make with so many players. Throws an ArgumentException if there is none.</summary>
    public Setup Setup(int players) {
        var all = new Setup {
            Players = players, Mods = Mods, Rounds = Rounds, ForbidEvenBids = ForbidEvenBids, TrumpRule = TrumpRule, MayTrump = MayTrump, ColourAfterWizard = ColourAfterWizard,
            Extra = Extra switch { 0 => [], 1 => [Suit.White], _ => [Suit.White, Suit.Black] }, CardsPerColour = PerColour, Preset = players == 12 ? Preset : null,
        };
        return Rounds is null && Short ? all with { Rounds = all.ShortRounds() } : all;
    }
}
public sealed record Room(string Code, bool InGame, RoomPlayer[] Players, RoomRules Rules);

/// <summary>What the server says. Two more kinds are not from the server: the line is there, the line is gone.</summary>
public abstract record Said {
    public sealed record Opened : Said;
    public sealed record Lost : Said;
    /// <summary>You have a seat. The token leads back to it later: it is a secret, and belongs into the save file only.</summary>
    public sealed record Joined(string Code, string You, string Token) : Said;
    public sealed record RoomIs(Room Room) : Said;
    /// <summary>`Game`: null in the lobby, and in Wizard Extreme. `NextRound`: ms until the next round is dealt. `Id` and `BotRounds` are for your statistics (D-110).</summary>
    public sealed record GameIs(Game? Game, int You, bool Extreme, double? NextRound, string? Id, int[] BotRounds) : Said;
    /// <summary>`Code`: for the program, `Why`: for the player. `Action`: the move that was refused.</summary>
    public sealed record Refused(string Code, string Why, string? Action) : Said;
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

    /// <summary>A name from somebody else: no line breaks and the like, and not too long.</summary>
    public static string Clean(string? name) {
        var s = new string([.. (name ?? "").Where(c => !char.IsControl(c))]).Trim();
        return s.Length <= NameMax ? s : s[..(char.IsHighSurrogate(s[NameMax - 1]) ? NameMax - 1 : NameMax)];
    }

    // ---- what comes in --------------------------------------------------------------------------------
    /// <summary>A message; null if it is of a kind this version doesn't know (a newer server). Throws a FormatException if it can't be read.</summary>
    public static Said? Read(ReadOnlyMemory<byte> json) {
        try {
            using var doc = JsonDocument.Parse(json);
            var m = doc.RootElement;
            string Text(string name) => m.GetProperty(name).GetString()!;
            return Text("t") switch {
                "joined" => new Said.Joined(Text("code"), Text("playerId"), Text("token")), "room" => new Said.RoomIs(ReadRoom(m.GetProperty("room"))), "game" => ReadGame(m),
                "error" => new Said.Refused(Text("code"), Text("message"), m.TryGetProperty("actionId", out var a) ? a.GetString() : null), "left" => new Said.Left(), "ping" => new Said.Ping(), _ => null,
            };
        } catch (Exception e) when (e is JsonException or KeyNotFoundException or InvalidOperationException or ArgumentException or IndexOutOfRangeException or OverflowException) { throw new FormatException(e.Message, e); }
    }
    static Said.GameIs ReadGame(JsonElement m) {
        var view = m.GetProperty("view");
        double? next = m.TryGetProperty("nextRoundInMs", out var ms) ? ms.GetDouble() : null;
        var id = m.TryGetProperty("gameId", out var name) ? name.GetString() : null;
        int[] away = m.TryGetProperty("botRounds", out var rounds) ? [.. rounds.EnumerateArray().Select(r => r.GetInt32())] : [];
        if (view.ValueKind == JsonValueKind.Null) return new(null, -1, false, next, id, away);
        if (view.GetProperty("kind").GetString() == "extreme") return new(null, -1, true, next, id, away);
        var (game, you) = Game.Seen(view);
        return new(game, you, false, next, id, away);
    }
    static Room ReadRoom(JsonElement r) {
        static bool Is(JsonElement of, string name) => of.TryGetProperty(name, out var e) && e.ValueKind == JsonValueKind.True;
        return new(r.GetProperty("code").GetString()!, r.GetProperty("status").GetString() == "inGame", [.. r.GetProperty("players").EnumerateArray().Select(p => {
            int bot = p.TryGetProperty("bot", out var level) && level.ValueKind == JsonValueKind.String ? Array.IndexOf(levels, level.GetString()) : -2;
            return new RoomPlayer(p.GetProperty("id").GetString()!, Clean(p.GetProperty("name").GetString()), Is(p, "connected"), Is(p, "isHost"), bot == -2 ? null : (Level)Math.Max(0, bot), Is(p, "standIn"), Is(p, "ready"), Is(p, "nameTaken"));
        })], ReadRules(r.GetProperty("settings")));
    }
    static readonly string[] known = [.. Game.ModNames, "preset", "extraColours", "cardsPerColour", "rounds", "short", "forbidBidSumEqualsHandSize", "trumpRule", "mayTrumpInsteadOfFollowing", "colourAfterWizardLead", "game"];
    /// <summary>What an older server doesn't send is as it was before there was a choice.</summary>
    static RoomRules ReadRules(JsonElement s) {
        JsonElement? Get(string name) => s.TryGetProperty(name, out var e) && e.ValueKind != JsonValueKind.Null ? e : null;
        bool Is(string name, bool usual = false) => Get(name)?.GetBoolean() ?? usual;
        return new() {
            Mods = Game.ReadMods(s), Preset = Get("preset")?.GetString() ?? "balanced", Extra = Math.Clamp(Get("extraColours")?.GetInt32() ?? 0, 0, 2), PerColour = Get("cardsPerColour")?.GetInt32(), Rounds = Get("rounds")?.GetInt32(), Short = Is("short"),
            ForbidEvenBids = Is("forbidBidSumEqualsHandSize"), TrumpRule = Get("trumpRule")?.GetString() == "standard" ? TrumpRule.Standard : TrumpRule.LeadEachTrick, MayTrump = Is("mayTrumpInsteadOfFollowing", true), ColourAfterWizard = Is("colourAfterWizardLead", true),
            Extreme = Get("game")?.GetString() == "extreme", Rest = s.EnumerateObject().Where(p => !known.Contains(p.Name)).ToDictionary(p => p.Name, p => p.Value.GetRawText()),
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
    public static byte[] Rules(RoomRules r) => Write("settings", j => {
        void Number(string name, int? n) { if (n is { } x) j.WriteNumber(name, x); else j.WriteNull(name); }
        j.WriteStartObject("settings");
        for (int i = 0; i < Game.ModNames.Length; i++) j.WriteBoolean(Game.ModNames[i], ((int)r.Mods >> i & 1) != 0);
        j.WriteString("preset", r.Preset);
        j.WriteNumber("extraColours", r.Extra);
        Number("cardsPerColour", r.PerColour);
        Number("rounds", r.Rounds);
        j.WriteBoolean("short", r.Short);
        j.WriteBoolean("forbidBidSumEqualsHandSize", r.ForbidEvenBids);
        j.WriteString("trumpRule", r.TrumpRule == TrumpRule.Standard ? "standard" : "leadEachTrick");
        j.WriteBoolean("mayTrumpInsteadOfFollowing", r.MayTrump);
        j.WriteBoolean("colourAfterWizardLead", r.ColourAfterWizard);
        j.WriteString("game", r.Extreme ? "extreme" : "classic");
        foreach (var (name, value) in r.Rest) { j.WritePropertyName(name); j.WriteRawValue(value); }
        j.WriteEndObject();
    });
    /// <summary>The answer to the server's ping: some hosts only stay awake while something comes in.</summary>
    public static byte[] Pong() => Write("pong");
    /// <summary>Something went wrong in this program: a line for the server's log. Nothing about the player.</summary>
    public static byte[] Report(string what) => Write("report", j => j.WriteString("message", what.Length > 300 ? what[..300] : what));
    /// <summary>A move. `id`: another one for every move, so that the server takes none twice.</summary>
    public static byte[] Act(string id, Move move, Player[] players) => Write("action", j => {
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
            case Move.Guess m: j.WriteString("type", "duelGuess"); j.WriteNumber("guess", m.Number); break;
            default: throw new ArgumentException("the server does this by itself");
        }
        j.WriteEndObject();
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
        return (url.GetLeftPart(UriPartial.Authority), Code(Uri.UnescapeDataString(room)));
    }
    /// <summary>A room's code as it is typed: capitals and digits, at most four.</summary>
    public static string Code(string typed) { var c = new string([.. typed.ToUpperInvariant().Where(char.IsAsciiLetterOrDigit)]); return c.Length > CodeLength ? c[..CodeLength] : c; }
    /// <summary>Where the server listens.</summary>
    public static Uri Address(string origin) => new((origin.StartsWith("https", StringComparison.OrdinalIgnoreCase) ? "wss" : "ws") + origin[origin.IndexOf(':')..].TrimEnd('/') + Path);
}
