// Playing with a controller (D-117). Its buttons press keys of Ui.cs, so every screen works with it without rules of its
// own. SDL knows the layouts of a few hundred controllers and tells us the place of a button, whatever is written on it.
namespace JestersGambit.Desktop;
using static Sdl;

public sealed unsafe class Controller(Ui ui, Draw d) {
    /// <summary>How far a stick has to be pushed to count (of 32767), and how far it comes back before it no longer does.</summary>
    const int Pushed = 16000, LetGo = 11000;
    /// <summary>A direction that is held goes on after this time, and then again and again. What is held as the game wakes up doesn't count.</summary>
    const double WaitMs = 420, AgainMs = 130, WakeMs = 150;
    /// <summary>By their number: how the left stick of each controller stands.</summary>
    readonly Dictionary<int, (int X, int Y, int Key)> sticks = [];
    (int Key, int Who, double Next, int Layer)? held;
    double wakes = -1e9, looked;
    /// <summary>How far the right stick is pushed up or down: a long page (How to play) moves with it.</summary>
    int roll;

    /// <summary>Those that are plugged in are reported as events right away, those that come later too. Without the functions for it (an older SDL2) the game goes on without.</summary>
    public void Start() {
        try {
            SDL_SetHint("SDL_GAMECONTROLLER_USE_BUTTON_LABELS", "0"); // the place counts, not the letter
            SDL_InitSubSystem(0x2000);
        } catch (Exception e) when (e is EntryPointNotFoundException or DllNotFoundException) { }
    }
    public void Event(byte* e) {
        int who = *(int*)(e + 8);
        switch (*(uint*)e) {
            case 0x650: Stick(who, e[12], *(short*)(e + 16)); break;
            case 0x651: Down(who, e[12]); break;
            case 0x652: if (held is { } h && h.Who == who && h.Key == KeyOf(e[12])) held = null; break;
            case 0x653: wakes = ui.Now + WakeMs; SDL_GameControllerOpen(who); break; // here `who` counts what is plugged in
            case 0x654: {
                var gone = SDL_GameControllerFromInstanceID(who);
                if (gone != 0) SDL_GameControllerClose(gone);
                sticks.Remove(who);
                if (held?.Who == who) held = null;
                roll = 0;
                break;
            }
        }
    }
    /// <summary>Another screen, or another program in front: a held direction counts again once it has been let go.</summary>
    public void Rest() => held = null;
    /// <summary>The window is in front again.</summary>
    public void Wake() => wakes = ui.Now + WakeMs;

    static int KeyOf(int button) => button switch {
        0 => Key.Enter, 1 => Key.Esc, 2 => Shortcut.Pad(Cmd.Rules), 3 => Shortcut.Pad(Cmd.Scores), 4 => Shortcut.Pad(Cmd.Keys), 6 => Key.Start, 9 => Key.Before, 10 => Key.Next, 11 => Key.Up, 12 => Key.Down, 13 => Key.Left, 14 => Key.Right, _ => 0,
    };
    void Down(int who, int button) {
        int key = KeyOf(button);
        if (key == 0 || ui.Now < wakes) return;
        held = Key.Arrow(key) ? (key, who, ui.Now + WaitMs, ui.Top) : null;
        ui.PadDown(key);
    }
    void Stick(int who, int axis, int to) {
        if (axis == 3) roll = Math.Abs(to) > LetGo ? to : 0;
        if (axis > 1) return;
        var s = sticks.GetValueOrDefault(who);
        if (axis == 0) s.X = to; else s.Y = to;
        int Far(int key) => key switch { Key.Left => -s.X, Key.Right => s.X, Key.Up => -s.Y, Key.Down => s.Y, _ => 0 };
        int most = ((int[])[Key.Left, Key.Right, Key.Up, Key.Down]).MaxBy(Far), was = s.Key;
        // A little slanted is still the direction it was.
        if (was == 0 || Far(was) <= LetGo || Far(most) >= Far(was) * 1.5) s.Key = Far(most) > Pushed ? most : 0;
        sticks[who] = s;
        if (s.Key == was) return;
        if (held?.Who == who) held = null;
        if (s.Key == 0 || ui.Now < wakes) return;
        held = (s.Key, who, ui.Now + WaitMs, ui.Top);
        ui.PadDown(s.Key);
    }
    /// <summary>Before every picture: a direction that is still held.</summary>
    public void Update(double now) {
        double past = Math.Clamp(now - looked, 0, 50);
        looked = now;
        if (roll != 0) ui.PadRoll((float)(-roll / 32767.0 * past * .016)); // at most 16 turns of a mouse wheel in a second
        if (held is not { } h || now < h.Next) return;
        if (h.Layer != ui.Top) { held = null; return; }
        held = h with { Next = now + AgainMs };
        ui.PadDown(h.Key);
    }

    // ---- what the buttons do, in pictures and words ---------------------------------------------------
    public enum Side { Bottom, Right, Left, Top }
    /// <summary>The four buttons on the right of a controller, one of them lit.</summary>
    public void Four(Side lit, float cx, float cy, float size = 1) {
        foreach (var s in Enum.GetValues<Side>()) {
            var (x, y) = s switch { Side.Bottom => (0, 1), Side.Right => (1, 0), Side.Left => (-1, 0), _ => (0, -1) };
            ui.Round(cx + x * 7.5f * size, cy + y * 7.5f * size, 4.6f * size, Draw.Ink);
            ui.Round(cx + x * 7.5f * size, cy + y * 7.5f * size, 3.2f * size, s == lit ? Draw.Crimson : Draw.Light);
        }
    }
    /// <summary>In the corner, only while a controller is used. `table`: nothing lies over the table. `back`: there is something to go back from.</summary>
    public void Hints(bool table, bool back, bool lesson) {
        if (!ui.Pad) return;
        var all = new List<(Side? At, string Text)> { (Side.Bottom, "OK") };
        if (back) all.Add((Side.Right, "Back"));
        if (table) all.AddRange([(Side.Left, "Rules"), .. lesson ? [] : ((Side?, string)[])[(Side.Top, "Scores")], (null, "Menu")]);
        const float size = 17, gap = 16, pic = 32;
        float start = d.Width("Start", 15, Face.Small) + 24;
        float w = all.Sum(a => (a.At is null ? start : pic) + d.Width(a.Text, size) + gap) + 8, x = d.W - 24 - w, cy = d.H - 21;
        d.Sheet(new(x, cy - 17, w, 34), Draw.Light, 2, 2);
        x += 10;
        foreach (var (at, text) in all) {
            if (at is { } side) { Four(side, x + 13, cy); x += pic; } else { ui.Cap("Start", x, cy - 1); x += start; }
            x += d.Text(text, x, cy, size, Draw.Ink) + gap;
        }
    }
    /// <summary>The list of all of them, in place of the keys.</summary>
    public void List(Action close, bool lesson) {
        (Side? At, string[] Keys, string Does)[] rows = [(null, ["D-pad", "Left stick"], "Choose"), (Side.Bottom, [], "Play it, or go on"), (Side.Right, [], "Close, or back"), (Side.Top, [], "Scoreboard"), (Side.Left, [], "Rules of this table"),
            (null, ["Start"], "Menu"), (null, ["L", "R"], "One after the other"), (null, ["Select"], "This list")];
        if (lesson) rows = [.. rows.Where(r => r.At != Side.Top)]; // no scoreboard there
        var b = ui.Panel(560, 166 + rows.Length * 38, "Controller");
        float y = b.Y + 18;
        foreach (var (at, keys, does) in rows) {
            float x = b.X + 10;
            if (at is { } side) Four(side, x + 14, y);
            foreach (var k in keys) x += ui.Cap(k, x, y) + 8;
            d.Text(does, b.X + 230, y, 19, Draw.Ink);
            y += 38;
        }
        if (ui.Button("resume", Box.Mid(b.Cx, b.B - 18, 180, 44), "Back", Look.Gold) || ui.Shut() || ui.Pressed(Cmd.Keys)) close();
        ui.First("resume");
    }
}
