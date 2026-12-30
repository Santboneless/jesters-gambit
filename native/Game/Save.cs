// The save file, the same one as the first desktop program's (desktop/src/save.ts), so progress goes on where it was:
// one small JSON file with everything a player would miss. A crash in the middle of writing leaves the old one whole.
using System.Text.Json;

namespace JestersGambit.Desktop;
using Engine;

public sealed class Save {
    const int Version = 1;
    readonly string folder = Environment.GetEnvironmentVariable("JESTERS_GAMBIT_DATA") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData, Environment.SpecialFolderOption.Create), "JestersGambit");
    SortedDictionary<string, string> entries;
    string File => Path.Combine(folder, "save.json");
    /// <summary>Where it lies.</summary>
    public string Folder => folder;

    public Save() {
        Directory.CreateDirectory(folder);
        entries = Load();
    }
    /// <summary>For the test robot: as the next start finds it.</summary>
    public void Reopen() => (entries, story) = (Load(), null);
    static SortedDictionary<string, string> Read(string path) {
        using var doc = JsonDocument.Parse(System.IO.File.ReadAllBytes(path));
        if (doc.RootElement.GetProperty("version").GetInt32() > Version) throw new InvalidDataException("the save file is from a newer version");
        var all = new SortedDictionary<string, string>(StringComparer.Ordinal);
        foreach (var e in doc.RootElement.GetProperty("entries").EnumerateObject()) if (e.Value.ValueKind == JsonValueKind.String) all[e.Name] = e.Value.GetString()!;
        return all;
    }
    /// <summary>The file; if it is damaged, last time's copy. The damaged one is set aside, not deleted.</summary>
    SortedDictionary<string, string> Load() {
        if (System.IO.File.Exists(File)) try {
            var all = Read(File);
            System.IO.File.Copy(File, File + ".backup", true);
            return all;
        } catch (Exception e) {
            var aside = $"{File}.broken-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
            try { System.IO.File.Move(File, aside); } catch (IOException) { }
            Log($"the save file could not be read ({e.Message}); it is now {aside}");
        }
        try { return Read(File + ".backup"); } catch (Exception) { return new(StringComparer.Ordinal); }
    }
    public void Log(string what) {
        try { System.IO.File.AppendAllText(Path.Combine(folder, "game.log"), $"{DateTime.UtcNow:s}Z {what}\n"); } catch (IOException) { }
    }

    public string? this[string key] {
        get => entries.GetValueOrDefault(key);
        set {
            if (entries.GetValueOrDefault(key) == value) return;
            if (value is null) entries.Remove(key); else entries[key] = value;
            if (groups > 0) changed = true; else Write();
        }
    }
    int groups;
    bool changed;
    /// <summary>Until this is disposed nothing is written, and then everything at once: what belongs together is in the file or isn't, whenever the program is stopped.</summary>
    public Group Together() { groups++; return new(this); }
    public readonly struct Group(Save save) : IDisposable { public void Dispose() { if (--save.groups > 0 || !save.changed) return; save.changed = false; save.Write(); } }
    void Write() {
        try {
            using (var s = System.IO.File.Create(File + ".new")) using (var j = new Utf8JsonWriter(s, new() { Indented = true })) {
                j.WriteStartObject();
                j.WriteNumber("version", Version);
                j.WriteString("savedAt", DateTime.UtcNow);
                j.WriteStartObject("entries");
                foreach (var (k, v) in entries) j.WriteString(k, v);
                j.WriteEndObject();
                j.WriteEndObject();
            }
            System.IO.File.Move(File + ".new", File, true);
        } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Log($"could not save: {e.Message}"); }
    }

    public const int NameMax = 20;
    public string Name {
        get { var n = (this["wizard.name"] ?? "").Trim(); return n.Length == 0 ? "You" : n[..Math.Min(n.Length, NameMax)]; }
        set => this["wizard.name"] = value.Trim();
    }

    // ---- the story ------------------------------------------------------------------------------------
    static readonly Difficulty[] levels = Enum.GetValues<Difficulty>();
    static string Id(Difficulty d) => d.ToString().ToLowerInvariant();
    public Difficulty Level {
        get => levels.Cast<Difficulty?>().FirstOrDefault(d => Id(d!.Value) == this["jg-boss-level"]) ?? Difficulty.Medium;
        set => this["jg-boss-level"] = Id(value);
    }
    /// <summary>The stars against each boss at each difficulty, and the battles lost against it.</summary>
    public sealed class Record { public readonly Dictionary<Difficulty, int> Stars = []; public int Losses; public bool Beaten => Stars.Values.Any(s => s > 0); }
    Dictionary<string, Record>? story;
    public Dictionary<string, Record> Story {
        get {
            if (story is not null) return story;
            story = Bosses.All.ToDictionary(b => b.Id, _ => new Record());
            try {
                using var doc = JsonDocument.Parse(this["jg-bosses"] ?? "{}");
                foreach (var e in doc.RootElement.EnumerateObject()) {
                    if (!story.TryGetValue(e.Name, out var r)) continue;
                    if (e.Value.TryGetProperty("losses", out var l) && l.TryGetInt32(out int lost)) r.Losses = Math.Max(0, lost);
                    if (!e.Value.TryGetProperty("stars", out var s)) continue;
                    // Before there were difficulties it was one number: that was today's medium.
                    if (s.ValueKind == JsonValueKind.Number) r.Stars[Difficulty.Medium] = Math.Clamp(s.GetInt32(), 0, 3);
                    else foreach (var d in levels) if (s.TryGetProperty(Id(d), out var n) && n.TryGetInt32(out int stars)) r.Stars[d] = Math.Clamp(stars, 0, 3);
                }
            } catch (JsonException) { }
            return story;
        }
    }
    /// <summary>A battle is over: stars, or a loss.</summary>
    public void Fought(string boss, Difficulty at, int stars) {
        var r = Story[boss];
        if (stars == 0) r.Losses++; else r.Stars[at] = Math.Max(r.Stars.GetValueOrDefault(at), stars);
        using var s = new MemoryStream();
        using (var j = new Utf8JsonWriter(s)) {
            j.WriteStartObject();
            foreach (var (id, x) in Story.Where(x => x.Value.Losses > 0 || x.Value.Stars.Count > 0)) {
                j.WriteStartObject(id);
                j.WriteStartObject("stars");
                foreach (var (d, n) in x.Stars) j.WriteNumber(Id(d), n);
                j.WriteEndObject();
                j.WriteNumber("losses", x.Losses);
                j.WriteEndObject();
            }
            j.WriteEndObject();
        }
        this["jg-bosses"] = System.Text.Encoding.UTF8.GetString(s.ToArray());
    }
}
