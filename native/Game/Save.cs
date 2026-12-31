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
    public void Reopen() => (entries, way) = (Load(), null);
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
    (string? Text, Journey Way)? way;
    /// <summary>How far it is (Engine/Journey.cs).</summary>
    public Journey Way { get { var text = this[Anew.Story]; if (way is not { } w || w.Text != text) way = w = (text, Journey.Read(text)); return w.Way; } }
    /// <summary>What is remembered of each boss.</summary>
    public IReadOnlyDictionary<string, Fought> Story => Way.Of;
    /// <summary>A battle is over: stars, or a loss. What comes of a first win is told at the next look at the way.</summary>
    public void Fought(string boss, Difficulty at, int stars) {
        bool first = stars > 0 && !Story[boss].Beaten;
        this[Anew.Story] = Way.Fight(boss, at, stars).Text();
        if (first) Tale = Tale.Wait(boss);
    }
    /// <summary>On to the next one, without having beaten this one.</summary>
    public void PassBy(string boss) { this[Anew.Story] = Way.PassBy(boss).Text(); Tale = Tale.Wait("by"); }
    /// <summary>Which pieces of the tale have been told.</summary>
    public Telling Tale { get => Telling.Read(this[Anew.Tale]); set => this[Anew.Tale] = value.Text(); }
    /// <summary>The last one has made his entrance; from then on he waits on the way.</summary>
    public bool LastCame { get => this[Anew.Last] is not null; set => this[Anew.Last] = value ? "1" : null; }
    /// <summary>The old story, once, before it begins anew (D-206); null: that is behind us.</summary>
    public Journey? OldStory => Anew.Before(key => this[key]);
    public void BeginAnew() { using var _ = Together(); Anew.Begin(key => this[key], (key, text) => this[key] = text); this["native-battle"] = null; }
    public bool HadOldStory => Anew.HadOld(key => this[key]);
    /// <summary>Beaten now or in the old story: what a boss has once opened stays open.</summary>
    public string[] EverBeaten => Anew.EverBeaten(key => this[key], Way);
}
