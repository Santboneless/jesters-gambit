// The keys the player chose (Settings, "Keys"). Whoever asks for a shortcut asks for what it does, `ui.Pressed(Cmd.Scores)`,
// and every cap and list shows `Shortcut.Cap(Cmd.Scores)`. Esc, the arrows, Space, Enter and the digits belong to nobody.
using System.Text.Json;

namespace JestersGambit.Desktop;

public enum Cmd { Rules, Scores, Keys, Again, Leave, Sound, FullScreen, Power }

public static class Shortcut {
    /// <summary>In the save file, for the browser as well: {"scores":"p"}, only what differs from the usual.</summary>
    public const string Saved = "jg-keys";
    public static readonly (Cmd What, string Id, int Usual, string About)[] All = [
        (Cmd.Rules, "rules", 'h', "Rules of this table"), (Cmd.Scores, "scores", 's', "Scoreboard"), (Cmd.Power, "power", 'p', "On the Road: to a power you can use"), (Cmd.Again, "again", 'r', "New game, or start over (press twice)"),
        (Cmd.Leave, "leave", 'q', "Main menu (press twice)"), (Cmd.Sound, "sound", 'm', "Sound on or off"), (Cmd.FullScreen, "fullscreen", 'f', "Full screen"), (Cmd.Keys, "keys", 'k', "List of the keys"),
    ];
    static readonly int[] usual = [.. Enum.GetValues<Cmd>().Select(w => All.First(a => a.What == w).Usual)];
    static readonly int[] now = [.. usual];
    /// <summary>What the file says about shortcuts only the browser has; it stays as it is.</summary>
    static readonly List<(string Id, string Key)> others = [];

    public static int Of(Cmd what) => now[(int)what];
    public static string Cap(Cmd what) => Cap(Of(what));
    public static int Usual(Cmd what) => usual[(int)what];
    public static bool Changed => !now.SequenceEqual(usual);

    const int Del = 127, Insert = 0x40000049, F1 = 0x4000003A, F12 = 0x40000045;
    /// <summary>Letters and signs as this keyboard has them, F1 to F12 (F11 is full screen on every computer), Insert and Delete.</summary>
    public static bool May(int key) => key is > 32 and < 0x10000 && !char.IsAsciiDigit((char)key) && (key == Del || !char.IsControl((char)key) && !char.IsWhiteSpace((char)key) && !char.IsSurrogate((char)key)) || key is >= F1 and <= F12 and not Key.F11 || key == Insert;
    /// <summary>What is written on the key.</summary>
    public static string Cap(int key) => key switch { Del => "Del", Insert => "Ins", >= F1 and <= F12 => $"F{key - F1 + 1}", _ => ((char)key).ToString().ToUpperInvariant() };
    /// <summary>In the file a key has the browser's name for it.</summary>
    static string Name(int key) => key switch { Del => "Delete", Insert => "Insert", >= F1 and <= F12 => $"F{key - F1 + 1}", _ => ((char)key).ToString() };
    /// <summary>The key of this name, or 0.</summary>
    public static int Named(string name) {
        int key = name switch { "Delete" => Del, "Insert" => Insert, [var c] => char.ToLowerInvariant(c), ['F', ..] when int.TryParse(name.AsSpan(1), out int n) && n is >= 1 and <= 12 => F1 + n - 1, _ => 0 };
        return May(key) ? key : 0;
    }

    public static void Load(Save save) {
        others.Clear();
        usual.CopyTo(now, 0);
        try {
            using var doc = JsonDocument.Parse(save[Saved] ?? "{}");
            foreach (var e in doc.RootElement.EnumerateObject()) {
                if (e.Value.ValueKind != JsonValueKind.String) continue;
                int i = Array.FindIndex(All, a => a.Id == e.Name);
                if (i < 0) others.Add((e.Name, e.Value.GetString()!)); else if (Named(e.Value.GetString()!) is > 0 and var key) now[(int)All[i].What] = key;
            }
        } catch (Exception e) when (e is JsonException or InvalidOperationException) { }
        if (now.Distinct().Count() < now.Length) usual.CopyTo(now, 0); // two on one key: one of them could never be pressed
    }
    static void Store(Save save) {
        var differ = All.Where(a => Of(a.What) != a.Usual).Select(a => (a.Id, Key: Name(Of(a.What)))).Concat(others).ToArray();
        if (differ.Length == 0) { save[Saved] = null; return; }
        using var s = new MemoryStream();
        using (var j = new Utf8JsonWriter(s)) {
            j.WriteStartObject();
            foreach (var (id, key) in differ) j.WriteString(id, key);
            j.WriteEndObject();
        }
        save[Saved] = System.Text.Encoding.UTF8.GetString(s.ToArray());
    }
    /// <summary>Another key for it. If something else has that key, the two change places: that one is the answer.</summary>
    public static Cmd? Bind(Save save, Cmd what, int key) {
        int other = Array.IndexOf(now, key), old = Of(what);
        if (other == (int)what) return null;
        now[(int)what] = key;
        if (other >= 0) now[other] = old;
        Store(save);
        return other >= 0 ? (Cmd)other : null;
    }
    public static void Back(Save save) { usual.CopyTo(now, 0); Store(save); }
}
