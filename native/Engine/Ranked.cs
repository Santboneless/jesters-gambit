// Ranked play (D-150, D-151): what the server tells about it, and who you are there. The server does the matching and the
// rating (apps/server/src/ratings.ts); nothing of that is here.
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace JestersGambit.Engine;

/// <summary>A match at the table: everybody's rating when it began, by the player's id, and what became of it (best first); null while it goes on.</summary>
public sealed record Ranked(IReadOnlyDictionary<string, int> Ratings, RankedResult[]? Results) {
    // The same numbers as in packages/shared-types; tools/online.mjs compares them.
    public const int Rounds = 10, WarnMs = 15_000, Misses = 2, BotsAfterMs = 120_000, MostHistory = 50, LadderRows = 20;
}
/// <summary>`Absent`: a bot was playing for them at the end, so they were placed last. A bot's rating never changes.</summary>
public sealed record RankedResult(string Player, int Place, int Before, int After, bool Absent);
/// <summary>One finished match of yours. `Bots`: how many of the others were.</summary>
public sealed record RankedMatch(DateTimeOffset At, int Place, int Of, int Rating, int Change, int Bots);
/// <summary>`Place`: on this server's ladder; null before the first match. `History`: oldest first.</summary>
public sealed record RankedProfile(int Rating, int Best, int Games, int Wins, int? Place, RankedMatch[] History);
public sealed record LadderRow(int Place, string Name, int Rating, int Games, int Wins, bool Me);

/// <summary>
/// There are no accounts: this program makes up a long random key for each server, and whoever has it has the rating
/// (rankkey.ts). It is kept in the save file, under the name and in the form of the first desktop program, so both are the
/// same player. It goes to that server only, which keeps a hash of it. Never show it, never write it into the log.
/// </summary>
public static class RankKey {
    public const string Entry = "jg-ranked-keys";
    static bool Good(string? key) => key is { Length: >= 32 and <= 64 } && key.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_');
    /// <summary>The key for this server, and what has to be saved now. Whatever else is saved there stays; only what can't be read at all begins anew.</summary>
    public static (string Key, string Saved) For(string origin, string? saved) {
        var others = new List<JsonProperty>();
        JsonDocument? doc = null;
        try {
            try {
                doc = JsonDocument.Parse(saved ?? "{}");
                if (doc.RootElement.ValueKind == JsonValueKind.Object) foreach (var p in doc.RootElement.EnumerateObject()) {
                    if (p.Name != origin) others.Add(p); else if (p.Value.ValueKind == JsonValueKind.String && p.Value.GetString() is { } known && Good(known)) return (known, saved!);
                }
            } catch (Exception e) when (e is JsonException or InvalidOperationException) { others.Clear(); }
            var key = Convert.ToHexString(RandomNumberGenerator.GetBytes(24)).ToLowerInvariant();
            using var s = new MemoryStream();
            using (var j = new Utf8JsonWriter(s)) {
                j.WriteStartObject();
                foreach (var p in others) p.WriteTo(j);
                j.WriteString(origin, key);
                j.WriteEndObject();
            }
            return (key, Encoding.UTF8.GetString(s.ToArray()));
        } finally { doc?.Dispose(); }
    }
}
