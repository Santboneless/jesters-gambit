// The keys the player chose (Settings, "Keys"; keymap.ts in the browser, D-170). Whoever asks for a shortcut asks for what it
// does, `ui.Pressed(Cmd.Scores)`, and every cap and list shows `Shortcut.Cap(Cmd.Scores)`. Other keys for the arrows and Space
// become these before anybody sees them (Meant). Esc, Enter, Tab, the digits and the arrows always do what they do.
using System.Text.Json;

namespace JestersGambit.Desktop;

/// <summary>In the order of the browser's table: where two want the same key, the first one has it.</summary>
public enum Cmd { Left, Right, Up, Down, Play, Power, Chat, Scores, Rules, Again, Leave, Settings, Keys, Sound, FullScreen, Calm }

public static class Shortcut {
    /// <summary>In the save file, the same for the browser: {"scores":"x"}, only what differs from the usual; "" is no key.</summary>
    public const string Saved = "jg-keys";
    public static readonly (Cmd What, string Id, int Usual, string Name)[] All = [
        (Cmd.Left, "left", Key.Left, "Choose: left"), (Cmd.Right, "right", Key.Right, "Choose: right"), (Cmd.Up, "up", Key.Up, "Choose: up"), (Cmd.Down, "down", Key.Down, "Choose: down"),
        (Cmd.Play, "play", Key.Space, "Play it, or go on"), (Cmd.Power, "power", 'p', "Your keepsakes"),
        (Cmd.Chat, "chat", 'c', "Chat or emotes"), // only the browser has them; its key is kept for it
        (Cmd.Scores, "scores", 's', "Scoreboard"), (Cmd.Rules, "rules", 'h', "Rules of this table"), (Cmd.Again, "again", 'r', "New game"), (Cmd.Leave, "leave", 'q', "Main menu"),
        (Cmd.Settings, "settings", 'o', "Settings"), (Cmd.Keys, "menuKeys", 'k', "List of the keys"), (Cmd.Sound, "sound", 'm', "Sound on or off"), (Cmd.FullScreen, "fullscreen", 'f', "Full screen"), (Cmd.Calm, "calm", 0, "Less motion on or off"),
    ];
    static readonly int[] now = [.. All.Select(a => a.Usual)];

    /// <summary>Its key, or 0.</summary>
    public static int Of(Cmd what) => now[(int)what];
    public static bool Changed => !now.SequenceEqual(All.Select(a => a.Usual));

    const int Del = 127, Insert = 0x40000049, F1 = 0x4000003A, F12 = 0x40000045;
    /// <summary>The keys without a letter: as the file calls them (KeyboardEvent.key in lower case), and what is written on them.</summary>
    static readonly (int Key, string Name, string Cap)[] named = [
        (Key.Space, " ", "Space"), (Key.Left, "arrowleft", "Left"), (Key.Right, "arrowright", "Right"), (Key.Up, "arrowup", "Up"), (Key.Down, "arrowdown", "Down"), (Key.Back, "backspace", "Back"), (Del, "delete", "Del"), (Insert, "insert", "Ins"), (0x40000048, "pause", "Pause"),
        (Key.Home, "home", "Home"), (Key.End, "end", "End"), (Key.PageUp, "pageup", "Page up"), (Key.PageDown, "pagedown", "Page down"), .. Enumerable.Range(0, 12).Select(i => (F1 + i, $"f{i + 1}", $"F{i + 1}")),
    ];
    static bool Letter(int key) => key is > 32 and < 0x10000 and not Del && !char.IsControl((char)key) && !char.IsWhiteSpace((char)key) && !char.IsSurrogate((char)key);
    /// <summary>What is written on the key; nothing if there is none.</summary>
    public static string Cap(int key) => key == 0 ? "" : named.FirstOrDefault(n => n.Key == key).Cap ?? ((char)key).ToString().ToUpperInvariant();
    public static string Cap(Cmd what) => Cap(Of(what));
    static string Name(int key) => key == 0 ? "" : named.FirstOrDefault(n => n.Key == key).Name ?? ((char)key).ToString();
    /// <summary>The key of this name, or 0.</summary>
    public static int Named(string name) {
        name = name.ToLowerInvariant();
        return named.FirstOrDefault(n => n.Name == name).Key is var key and not 0 ? key : name.Length == 1 && Letter(name[0]) ? name[0] : 0;
    }
    /// <summary>Why this key can't have this meaning; null: it can. Nothing to say about Shift and its like: they come before another key.</summary>
    public static string? Refusal(int key, Cmd what) => key == All[(int)what].Usual ? null : key switch {
        Key.Esc => "Esc is always the Menu.", Key.Enter => "Enter always presses what is chosen.", 9 or Key.Next or Key.Before => "Tab always goes on to the next button.", >= '0' and <= '9' or >= 0x40000059 and <= 0x40000062 => "The numbers always choose a bid or a card.",
        >= Key.Right and <= Key.Up => "The arrows always choose. Take another key.", Key.F11 => "F11 is always full screen.", >= 0x400000E0 and <= 0x400000E7 => "",
        _ => Letter(key) || named.Any(n => n.Key == key) ? null : "This key can't be used. Take another one.",
    };

    /// <summary>What somebody chose goes before a usual key, and no key does two things. What is damaged or not allowed counts as not there.</summary>
    public static void Load(Save save) {
        var chosen = new int?[All.Length];
        try {
            using var doc = JsonDocument.Parse(save[Saved] ?? "{}");
            foreach (var e in doc.RootElement.EnumerateObject()) {
                if (Array.FindIndex(All, a => a.Id == (e.Name == "keys" ? "menuKeys" : e.Name)) is var i && i < 0 || e.Value.ValueKind != JsonValueKind.String) continue; // ("keys": so it was called for an evening)
                var name = e.Value.GetString()!;
                if (name == "") chosen[i] = 0; else if (name.Length == 1 && name != name.ToLowerInvariant()) continue; else if (Named(name) is var key and not 0 && Refusal(key, All[i].What) is null) chosen[i] = key;
            }
        } catch (Exception e) when (e is JsonException or InvalidOperationException) { }
        var taken = new HashSet<int>();
        foreach (bool pass in (bool[])[true, false]) for (int i = 0; i < All.Length; i++) {
            if (chosen[i].HasValue != pass) continue;
            int want = chosen[i] ?? All[i].Usual;
            now[i] = want != 0 && taken.Add(want) ? want : 0;
        }
    }
    static void Store(Save save) {
        if (!Changed) { save[Saved] = null; return; }
        using var s = new MemoryStream();
        using (var j = new Utf8JsonWriter(s)) {
            j.WriteStartObject();
            foreach (var a in All) if (Of(a.What) != a.Usual) j.WriteString(a.Id, Name(Of(a.What)));
            j.WriteEndObject();
        }
        save[Saved] = System.Text.Encoding.UTF8.GetString(s.ToArray());
    }
    /// <summary>Another key for it. Whoever had that key gets the old one in exchange, or none if the old one can't be given away (an arrow): that one is the answer.</summary>
    public static Cmd? Bind(Save save, Cmd what, int key) {
        int other = Array.IndexOf(now, key), old = Of(what);
        if (other == (int)what) return null;
        now[(int)what] = key;
        if (other >= 0) now[other] = old != 0 && Refusal(old, (Cmd)other) is null ? old : 0;
        Store(save);
        return other >= 0 ? (Cmd)other : null;
    }
    public static void Back(Save save) { for (int i = 0; i < now.Length; i++) now[i] = All[i].Usual; Store(save); }

    // ---- when one is pressed --------------------------------------------------------------------------
    /// <summary>The key Space while it does something else than play.</summary>
    const int Spare = -32;
    /// <summary>A key that means an arrow, or to play, becomes that one.</summary>
    public static int Meant(int key) {
        for (var c = Cmd.Left; c <= Cmd.Play; c++) if (key == Of(c)) return All[(int)c].Usual;
        return key == Key.Space && now.Contains(key) ? Spare : key;
    }
    /// <summary>What a press of its key looks like after that; 0: it has none.</summary>
    public static int Sent(Cmd what) => Of(what) is Key.Space ? Spare : Of(what);
    /// <summary>What a controller sends, whose buttons don't change with the keys.</summary>
    public static int Pad(Cmd what) => -100 - (int)what;
}
