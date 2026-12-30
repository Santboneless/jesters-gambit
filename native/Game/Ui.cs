// Buttons and keys. A screen is drawn from scratch every frame, and drawing a button also asks whether it was pressed:
//   if (ui.Button("play", box, "Play")) …
// Mouse and keyboard both work everywhere: arrows move the blue frame, Space or Enter presses. What lies on a higher
// layer (a menu over the table) gets the mouse and the keys alone.
namespace JestersGambit.Desktop;
using static Sdl;

public static class Key {
    public const int Esc = 27, Enter = 13, Space = 32, Back = 8, Right = 0x4000004F, Left = 0x40000050, Down = 0x40000051, Up = 0x40000052, Home = 0x4000004A, PageUp = 0x4000004B, End = 0x4000004D, PageDown = 0x4000004E, F4 = 0x4000003D, F11 = 0x40000044;
    /// <summary>Only a controller has the first: the menu; and one thing back or on (Tab).</summary>
    public const int Start = -1, Before = -2, Next = -3;
    public static bool Arrow(int k) => k is >= Right and <= Up;
}
public enum Look { Wood, Gold, Paper, Night, Plum }

public sealed unsafe class Ui(Draw d) {
    readonly record struct Spot(string Id, Box B, int Layer, bool On);
    readonly Draw d = d;
    /// <summary>The time in ms since the program started.</summary>
    public double Now;
    public float Mx = -1, My = -1;
    /// <summary>The keyboard was used last: what is chosen has a frame.</summary>
    public bool Keyboard { get; private set; }
    /// <summary>It was a controller (Controller.cs).</summary>
    public bool Pad { get; private set; }
    /// <summary>For this frame: nothing here is waiting for you, so a controller doesn't wander off to the buttons at the top.</summary>
    public bool Quiet;
    public string? Focus { get; private set; }
    List<Spot> spots = [], before = [];
    readonly List<int> keys = [];
    string typed = "";
    string? down, fired, hot;
    int layer, top, highest;
    bool hand;
    /// <summary>Something has been pressed: its name.</summary>
    public Action<string>? OnPress;
    /// <summary>What stands in the line that is being typed in, in every picture.</summary>
    public Action<string>? OnType;

    // ---- what comes in --------------------------------------------------------------------------------
    /// <summary>The top-most thing under the mouse, as the last frame drew it.</summary>
    string? Under() {
        for (int i = before.Count - 1; i >= 0; i--) if (before[i].Layer == top && before[i].B.Has(Mx, My)) return before[i].On ? before[i].Id : null;
        return null;
    }
    public void MouseMove(int px, int py) {
        (Mx, My) = (px / d.K, py / d.K);
        Keyboard = Pad = false;
        hot = Under();
    }
    public void MouseDown() { Keyboard = Pad = false; Focus = null; down = hot = Under(); if (down is null) Clicked = true; }
    public void MouseUp() { hot = Under(); if (down is not null && down == hot) { fired = down; Clicked = true; } down = null; }
    /// <summary>The mouse was clicked somewhere in this frame.</summary>
    public bool Clicked { get; private set; }
    /// <summary>How far the wheel of the mouse was turned in this frame; up is more than 0.</summary>
    public float Rolled { get; private set; }
    public void Roll(float by) { Keyboard = Pad = false; Rolled += by; }
    /// <summary>The right stick of a controller does the same (Controller.cs).</summary>
    public void PadRoll(float by) => Rolled += by;
    public void KeyDown(int key) { Pad = false; keys.Add(writing || raw ? key : Shortcut.Meant(key)); }
    /// <summary>A controller presses a key. In a line to type in there is nothing to press: it goes on to what comes next.</summary>
    public void PadDown(int key) { Pad = Keyboard = true; keys.Add(key == Key.Enter && writing ? Key.Down : key); }
    /// <summary>Letters are letters: a line to type in, or a key that is being chosen.</summary>
    bool writing, raw;
    public void TextIn(string t) => typed += t;

    // ---- a frame --------------------------------------------------------------------------------------
    public void Begin(double now) {
        Now = now;
        hot = Keyboard ? null : Under(); // a mouse that only lies there
        hand = false;
        layer = highest = 0;
        Quiet = writing = raw = false;
        Never = null;
    }
    public void End() {
        if (mark is { } m) { int more = Pad ? 2 : 0; d.Frame(m.Grow(8 + more), 5 + more, Draw.Light); d.Frame(m.Grow(7 + more), 3 + more, Draw.Blue); }
        mark = null;
        (before, spots) = (spots, before);
        spots.Clear();
        bool same = top == highest;
        top = highest;
        fired = null;
        Clicked = false;
        Rolled = 0;
        typed = "";
        foreach (int k in keys) {
            if (Pad && Quiet && !Chosen && k is not (Key.Next or Key.Before)) continue;
            if (Key.Arrow(k)) { Keyboard = true; Move(k); }
            if (k is Key.Next or Key.Before) { Keyboard = true; Along(k == Key.Next ? 1 : -1); }
            if (k is Key.Enter or Key.Space) {
                Keyboard = true;
                if (Chosen) { fired = Focus; continue; }
                Focus = before.LastOrDefault(s => s.Layer == top && s.On && s.Id == wish).Id ?? before.FirstOrDefault(s => s.Layer == top && s.On).Id;
                if (ready && Focus == wish) fired = Focus;
            }
        }
        keys.Clear();
        if (Keyboard && !Chosen && wish is not null && before.Any(s => s.Layer == top && s.On && s.Id == wish)) Focus = wish;
        // Always somewhere with a controller, also where a screen doesn't say what comes first.
        if (Pad && !Quiet && !Chosen && wish is null && same) Focus = before.FirstOrDefault(s => s.Layer == top && s.On && s.Id != "sound").Id;
        wish = null;
        if (hand != wasHand) { SDL_SetCursor(cursors[hand ? 1 : 0]); wasHand = hand; }
    }
    /// <summary>Another screen: nothing of the old one is chosen or half pressed.</summary>
    public void Reset() { Focus = down = fired = hot = pressed = null; before.Clear(); }
    bool wasHand;
    readonly nint[] cursors = [SDL_CreateSystemCursor(0), SDL_CreateSystemCursor(11)];
    string? wish;
    bool ready;
    /// <summary>What the keyboard starts at on this screen. `atOnce`: Enter presses it even if the frame isn't there yet; a move in the game is only chosen by the first press.</summary>
    public void First(string id, bool atOnce = true) { if (Active) (wish, ready) = (id, atOnce); }
    /// <summary>The frame lies on something that can be pressed now.</summary>
    public bool Chosen => Focus is not null && before.Any(s => s.Id == Focus && s.Layer == top && s.On);
    public void Choose(string? id) { Focus = id; Keyboard = true; }

    /// <summary>One thing on or back, in the order in which they were drawn: everything can be reached this way.</summary>
    void Along(int by) {
        var all = before.Where(s => s.Layer == top && s.On).Select(s => s.Id).ToArray();
        if (all.Length == 0) return;
        int i = Array.IndexOf(all, Focus);
        Focus = all[i < 0 ? by > 0 ? 0 : all.Length - 1 : (i + by + all.Length) % all.Length];
    }
    /// <summary>For this frame: up and down don't lead from this one to that one, however near it is (a list beside what belongs to it).</summary>
    public Func<string, string, bool>? Never;
    /// <summary>To the nearest thing in this direction.</summary>
    void Move(int k) {
        var all = before.Where(s => s.Layer == top && s.On).ToArray();
        if (all.Length == 0) return;
        if (!Chosen) { Focus = wish is not null && all.Any(s => s.Id == wish) ? wish : all[0].Id; return; }
        var at = all.First(s => s.Id == Focus).B;
        var best = (Id: (string?)null, Far: float.MaxValue);
        foreach (var s in all) {
            if (s.Id == Focus) continue;
            float dx = s.B.Cx - at.Cx, dy = s.B.Cy - at.Cy;
            var (along, aside) = k switch { Key.Right => (dx, dy), Key.Left => (-dx, dy), Key.Down => (dy, dx), _ => (-dy, dx) };
            // Things beside each other overlap in height, things below each other in width.
            bool sideways = k is Key.Left or Key.Right;
            float gap = sideways ? Math.Max(0, Math.Abs(dy) - (s.B.H + at.H) / 2) : Math.Max(0, Math.Abs(dx) - (s.B.W + at.W) / 2);
            // What lies below a wide button isn't beside it, though its middle may be further on.
            if (sideways && gap > 0 && Math.Abs(dx) < (s.B.W + at.W) / 2) continue;
            if (along <= 2 || (sideways ? gap > 0 && along < gap : Never?.Invoke(Focus!, s.Id) == true)) continue;
            float far = along + 3 * gap + .2f * Math.Abs(aside);
            if (far < best.Far) best = (s.Id, far);
        }
        if (best.Id is not null) Focus = best.Id;
    }

    /// <summary>What is drawn until this is disposed lies over the rest and gets mouse and keys alone. `up`: over so many layers.</summary>
    public Over Layer(int up = 1) { highest = Math.Max(highest, layer += up); return new(this, up); }
    public readonly struct Over(Ui ui, int up) : IDisposable { public void Dispose() => ui.layer -= up; }
    /// <summary>How many layers lie over the screen.</summary>
    public int Top => top;
    /// <summary>Nothing lies over this layer.</summary>
    public bool Active => layer == top;

    /// <summary>Was this key pressed? Only the first who asks gets it.</summary>
    public bool Pressed(int key) => Active && keys.Remove(key);
    public bool Pressed(char key) => Pressed((int)key);
    /// <summary>The key the player has for it (Shortcut.cs).</summary>
    public bool Pressed(Cmd what) => (Shortcut.Sent(what) is var key and not 0 && Pressed(key)) | Pressed(Shortcut.Pad(what));
    /// <summary>The first key that was pressed, whatever it is, and nobody else gets any: where a key is chosen (Settings.cs).</summary>
    public int? Take() { if (!Active || keys.Count == 0) return null; int key = keys[0]; keys.Clear(); return key; }
    /// <summary>For the next key that is pressed: itself, not what it means.</summary>
    public void Raw() => raw = true;
    /// <summary>Was the mouse clicked, or any key pressed? Nobody else gets the key. Shift and its like, and the keys for the volume, don't count.</summary>
    public bool Any() {
        if (!Active) return false;
        bool any = Clicked || keys.Any(k => k is < 0x40000000 or >= 0x4000003A and <= 0x40000045 or >= 0x4000004A and <= 0x40000063);
        keys.Clear();
        return any;
    }
    /// <summary>What closes a menu: Esc, or a controller's button to go back or for the menu.</summary>
    public bool Shut() => Pressed(Key.Esc) | Pressed(Key.Start);

    /// <summary>What lies outside of it can't be seen now, and not be pressed: a page that scrolls.</summary>
    public Box? Window;
    static Box Cut(Box b, Box to) { float x = Math.Max(b.X, to.X), y = Math.Max(b.Y, to.Y); return new(x, y, Math.Min(b.R, to.R) - x, Math.Min(b.B, to.B) - y); }
    /// <summary>Something that can be pressed: was it?</summary>
    public bool Hit(string id, Box b, bool on = true) {
        if (Window is { } seen && ((b = Cut(b, seen)).W <= 0 || b.H <= 0)) return false;
        spots.Add(new(id, b, layer, on));
        if (!on) return false;
        if (hot == id && Active) hand = true;
        if (pressed == id) pressed = null; else if (fired == id && Active) fired = null; else return false;
        OnPress?.Invoke(id);
        return true;
    }
    /// <summary>For the hand of an example (Watch.cs): where something is that can be pressed, and it presses it in the next picture, whatever lies over it.</summary>
    public Box? Where(string id) => before.LastOrDefault(s => s.Id == id && s.On) is { Id: not null } s ? s.B : null;
    public void Press(string? id) => pressed = id;
    string? pressed;
    public bool Hover(string id) => hot == id;
    public bool Held(string id) => down == id && hot == id;
    public bool Marked(string id) => Keyboard && Focus == id;
    /// <summary>The frame round what the keyboard has chosen; drawn at the end, over everything beside it.</summary>
    public void Mark(string id, Box b) { if (Marked(id) && Active && (Window is not { } seen || Cut(b, seen) == b)) mark = b; }
    Box? mark;
    /// <summary>Something was drawn here over what can be pressed (the rules at hand): a frame below it isn't seen.</summary>
    public void Covered(Box b) { if (mark is { } m && Math.Min(m.R, b.R) > Math.Max(m.X, b.X) && Math.Min(m.B, b.B) > Math.Max(m.Y, b.Y)) mark = null; }
    /// <summary>All that can be pressed now, by name: for the test robot.</summary>
    public IEnumerable<(string Id, Box B)> Things => before.Where(s => s.Layer == top && s.On).Select(s => (s.Id, s.B));

    // ---- things to press ------------------------------------------------------------------------------
    static (Color Back, Color Over, Color Text) Of(Look l) => l switch {
        Look.Gold => (Draw.Gold, "#f7d36b", Draw.Ink), Look.Paper => (Draw.Light, "#fff6dd", Draw.Ink), Look.Night => ("#23304a", "#2e3f60", Draw.Gold), Look.Plum => (Draw.Plum, Draw.PlumOver, Draw.Gold), _ => (Draw.Wood, Art.Worn.Skin.WoodOver, Draw.Cream),
    };
    public float Wide(string label, float size = 20) => d.Width(label, size) + 40;
    /// <summary>`key`: the key that does the same, shown on it. `inside` draws on it instead of the label.</summary>
    public bool Button(string id, Box b, string label, Look look = Look.Wood, bool on = true, float size = 20, string? key = null, Action<Box, Color>? inside = null) {
        bool hit = Hit(id, b, on);
        if (key == "") key = null; // a shortcut without a key
        if (Pad) key = key == "Esc" ? "Start" : null; // the other keys have no button on a controller
        var (back, over, text) = Of(look);
        using (d.With(on ? 1 : .45f)) {
            bool pressed = Held(id);
            var at = pressed ? b with { Y = b.Y + 2 } : b;
            d.Sheet(at, on && (Hover(id) || Marked(id)) ? over : back, 3, pressed ? 2 : 4);
            if (inside is not null) inside(at, text); else {
                float cap = key is null ? 0 : Math.Max(26, d.Width(key, 15, Face.Small) + 16) + 12, lw = d.Width(label, size);
                d.Text(label, lw + 2 * cap < at.W - 16 ? at.Cx : at.Cx - cap / 2, at.Cy, d.Fit(label, at.W - 16 - cap, size), text, .5f);
            }
            if (key is not null) Cap(key, at.R - 12, at.Cy, right: true);
        }
        Mark(id, b);
        return hit;
    }
    /// <summary>A key, drawn as one. Returns its width.</summary>
    public float Cap(string key, float x, float cy, bool right = false) {
        float w = Math.Max(26, d.Width(key, 15, Face.Small) + 16);
        var b = new Box(right ? x - w : x, cy - 13, w, 26);
        d.Sheet(b, Draw.Light, 2, 2);
        d.Text(key, b.Cx, b.Cy, 15, Draw.Ink, .5f, Face.Small);
        return w;
    }
    /// <summary>A line to tick: a title and what it means. `radio`: one of several.</summary>
    public bool Tick(string id, Box b, string title, string about, bool on, bool radio = false, float size = 16) {
        bool hit = Hit(id, b);
        d.Fill(b with { Y = b.Y + 3 }, Draw.Ink.At(.3));
        d.Sheet(b, on ? "#f6e3a6" : Hover(id) ? "#fbf3de" : Draw.Light, 3, 0);
        var box = new Box(b.X + 15, b.Y + 14, 22, 22);
        if (radio) Dot(box, on); else {
            d.Sheet(box, on ? "#24549c" : Draw.White, 2, 0);
            if (on) Tickmark(box);
        }
        d.Text(title, b.X + 50, b.Y + 23, 20, Draw.Ink);
        d.Para(about, b.X + 50, b.Y + 36, b.W - 62, size, Draw.Muted, 1.22f);
        Mark(id, b);
        return hit;
    }
    void Dot(Box q, bool on) { Round(q.Cx, q.Cy, 11, Draw.Ink); Round(q.Cx, q.Cy, 9, Draw.White); if (on) Round(q.Cx, q.Cy, 5.5f, "#5a3820"); }
    public void Round(float cx, float cy, float r, Color c) { for (float y = -r; y < r; y++) { float w = MathF.Sqrt(r * r - (y + .5f) * (y + .5f)); d.Fill(cx - w, cy + y, 2 * w, 1.2f, c); } }
    /// <summary>One of several values, with an arrow on each side. Returns −1, 0 or 1. `ends`: which arrows still lead somewhere.</summary>
    public int Step(string id, Box b, string value, bool less = true, bool more = true) {
        d.Sheet(b, Draw.Light, 3, 0);
        d.Text(value, b.Cx, b.Cy, d.Fit(value, b.W - 100, 20), Draw.Ink, .5f);
        int step = 0;
        foreach (int side in (int[])[-1, 1]) {
            var a = new Box(side < 0 ? b.X : b.R - 44, b.Y, 44, b.H);
            if (Button($"{id}{(side < 0 ? "-" : "+")}", a, "", Look.Wood, side < 0 ? less : more, inside: (q, c) => {
                float s = side * 7;
                d.Triangles([(q.Cx - s, q.Cy - 9, c), (q.Cx - s, q.Cy + 9, c), (q.Cx + s, q.Cy, c)]);
            })) step = side;
        }
        return step;
    }
    /// <summary>From 0 to 1, in steps of 5 %: dragged with the mouse, or with the arrows when it is chosen. `done`: it has been let go.</summary>
    public double Slide(string id, Box b, double value, bool on, out bool done) {
        bool let = Hit(id, b.Grow(6), on);
        double was = value;
        if (on && down == id) value = (Mx - b.X - 8) / (b.W - 16);
        if (on && Focus == id && Active) {
            if (keys.Remove(Key.Left)) { value -= .05; let = true; }
            if (keys.Remove(Key.Right)) { value += .05; let = true; }
        }
        value = Math.Round(Math.Clamp(value, 0, 1) * 20) / 20;
        done = let;
        using (d.With(on ? 1 : .45f)) {
            float x = b.X + 8 + (b.W - 16) * (float)value;
            d.Sheet(new(b.X, b.Cy - 5, b.W, 10), "#fffaf0", 2, 0);
            d.Fill(b.X + 2, b.Cy - 3, x - b.X - 2, 6, Draw.Gold);
            d.Sheet(Box.Mid(x, b.Cy, 16, 24), Draw.Wood, 3, 2);
        }
        Mark(id, b);
        return value;
    }
    /// <summary>A small box to tick, with a word beside it. `radio`: one of several.</summary>
    public bool Check(string id, float x, float cy, string label, bool on, bool radio = false) {
        var b = new Box(x, cy - 17, 40 + d.Width(label, 20), 34);
        bool hit = Hit(id, b);
        var q = new Box(x + 4, cy - 11, 22, 22);
        if (radio) Dot(q, on); else {
            d.Sheet(q, on ? "#24549c" : Draw.White, 2, 0);
            if (on) Tickmark(q);
        }
        d.Text(label, x + 34, cy, 20, Draw.Ink);
        Mark(id, b);
        return hit;
    }
    public void Tickmark(Box q) { for (int i = 0; i < 9; i++) d.Fill(q.X + 4 + i * 1.5f, q.Y + (i < 3 ? 10 + i * 1.7f : 15 - (i - 3) * 1.7f), 2.5f, 4, Draw.White); }
    /// <summary>A line to type in. `hint`: what belongs there, as long as it is empty. Returns whether Enter was pressed in it.</summary>
    public bool Input(string id, Box b, ref string text, int most, string hint = "") {
        bool done = false;
        if (Hit(id, b)) Focus = id;
        bool on = Focus == id && Active;
        writing |= on;
        // An emoji is two characters: never half of one.
        string Cut(string s, int n) => s.Length <= n ? s : s[..(n > 0 && char.IsHighSurrogate(s[n - 1]) ? n - 1 : n)];
        if (on) {
            text = (text + Cut(typed, most + 100)).TrimStart();
            if (keys.Remove(Key.Back) && text.Length > 0) text = Cut(text, text.Length - 1);
            keys.Remove(Key.Space);
            if (keys.Remove(Key.Enter)) { Focus = null; done = true; }
            keys.RemoveAll(k => k is > 32 and < 0x40000000); // letters belong to the word, not to the shortcuts
        }
        text = Cut(text, most); // also what was pasted with a button
        if (on) OnType?.Invoke(text);
        d.Sheet(b, on ? "#ffffff" : Draw.Light, 3, 0);
        // Of something long its end, where the next letter goes.
        var seen = text;
        while (seen.Length > 1 && d.Width(seen, 20) > b.W - 30) seen = seen[1..];
        float w = text.Length == 0 && !on ? d.Text(hint, b.X + 14, b.Cy, 20, Draw.Muted.At(.6)) : d.Text(seen, b.X + 14, b.Cy, 20, Draw.Ink);
        if (on && Now % 1000 < 500) d.Fill(b.X + 15 + w, b.Y + 11, 2, b.H - 22, Draw.Ink);
        if (on) d.Frame(b.Grow(3), 3, Draw.Blue);
        return done;
    }

    // A number that is being typed: which, what is there so far, whether the next digit begins it anew, when it was last drawn.
    string? editing;
    string draft = "";
    bool anew;
    double drawnAt;
    /// <summary>
    /// A number: typed in, or one more or less with the arrows. `usual`: what it is when there is none (null). What is typed
    /// too low becomes the lowest, too high the highest. Returns whether it changed.
    /// </summary>
    public bool Number(string id, Box b, ref int? value, int usual, int least, int most) {
        var was = value;
        int? Made(int n) { n = Math.Clamp(n, least, most); return n == usual ? null : n; }
        int at = value ?? usual, step = 0;
        d.Sheet(b, Draw.Light, 3, 0);
        foreach (int side in (int[])[-1, 1]) {
            var a = new Box(side < 0 ? b.X : b.R - 44, b.Y, 44, b.H);
            if (Button($"{id}{(side < 0 ? "-" : "+")}", a, "", Look.Wood, side < 0 ? at > least : at < most, inside: (q, c) => {
                float s = side * 7;
                d.Triangles([(q.Cx - s, q.Cy - 9, c), (q.Cx - s, q.Cy + 9, c), (q.Cx + s, q.Cy, c)]);
            })) step = side;
        }
        var mid = new Box(b.X + 41, b.Y, b.W - 82, b.H);
        if (Hit(id, mid)) Focus = id;
        if (editing == id && Now - drawnAt > 200) editing = null; // left in a hurry
        bool on = Focus == id && Active;
        if (on && editing != id) (editing, draft, anew) = (id, value?.ToString() ?? "", true);
        if (editing == id) {
            drawnAt = Now;
            writing |= on;
            if (on) {
                foreach (char c in typed) if (char.IsAsciiDigit(c)) { if (anew) draft = ""; anew = false; if (draft.Length < 3) draft += c; }
                if (keys.Remove(Key.Back)) { draft = anew || draft.Length == 0 ? "" : draft[..^1]; anew = false; }
                keys.Remove(Key.Space);
                if (keys.Remove(Key.Enter)) { Focus = null; on = false; }
            }
            // What fits counts at once; the rest when the field is left.
            if (draft.Length == 0) value = null;
            else if (int.Parse(draft) is var n && (!on || (n >= least && n <= most))) value = Made(n);
            if (!on) editing = null;
        }
        if (step != 0) value = Made(at + step);
        d.Sheet(mid, on ? "#ffffff" : Hover(id) ? "#fff6dd" : Draw.Light, 3, 0);
        string text = on ? draft : value?.ToString() ?? $"Standard ({usual})";
        float w = d.Width(text, 20);
        if (on && anew && w > 0) d.Fill(mid.Cx - w / 2 - 3, mid.Y + 8, w + 6, mid.H - 16, "#b9cdea");
        d.Text(text, mid.Cx, mid.Cy, 20, Draw.Ink, .5f);
        if (on && Now % 1000 < 500) d.Fill(mid.Cx + w / 2 + 2, mid.Y + 10, 2, mid.H - 20, Draw.Ink);
        if (on) { d.Frame(mid.Grow(3), 3, Draw.Blue); d.Text($"{least} to {most}", mid.R - 12, mid.Cy, 15, Draw.Muted, 1); }
        return value != was;
    }

    /// <summary>Beside a page that is `whole` high, of which `view` can be seen from `at` on. Returns where it is dragged to, or clicked.</summary>
    public float? Scrollbar(string id, Box b, float at, float view, float whole, bool chosen) {
        Hit(id, b);
        float high = Math.Max(40, b.H * view / whole), way = b.H - high;
        d.Fill(b, "#d6c290");
        var grip = new Box(b.X, b.Y + way * Math.Clamp(at / (whole - view), 0, 1), b.W, high);
        d.Sheet(grip, chosen ? Draw.Blue : down == id || Hover(id) ? "#8f5d2c" : Draw.Wood, 2, 0);
        if (down != id) { grab = null; return null; }
        grab ??= grip.Has(b.Cx, My) ? My - grip.Y : high / 2;
        return Math.Clamp((My - grab.Value - b.Y) / way, 0, 1) * (whole - view);
    }
    float? grab;

    // ---- panels ---------------------------------------------------------------------------------------
    /// <summary>A sheet in the middle of the window over everything else; what it holds goes into the box that comes back.</summary>
    public Box Panel(float w, float h, string? title = null, float dim = .55f) {
        if (dim > 0) d.Dim(dim);
        var b = Box.Mid(d.W / 2, d.H / 2, w, h);
        d.Parchment(b);
        if (title is null) return new(b.X + 30, b.Y + 26, w - 60, h - 52);
        d.Text(title, b.Cx, b.Y + 42, 30, Draw.Ink, .5f);
        return new(b.X + 30, b.Y + 72, w - 60, h - 98);
    }
}
