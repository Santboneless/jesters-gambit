// The Settings: everything a player can choose for themselves on this computer, in six calm groups. Opened from the home page
// and from the Menu at a table, whose game waits meanwhile. What is chosen counts at once and stays in the save file.
namespace JestersGambit.Desktop;
using static Draw;

public enum Shape { Window, Full, Borderless }

/// <summary>What was chosen, under keys of this program alone ("native-…"). The usual is not written down; what is damaged is the usual.</summary>
public sealed class Prefs {
    readonly Save save;
    static readonly string[] amounts = ["all", "fewer", "none"], speeds = ["slow", "normal", "quick"];
    /// <summary>Most pictures per second; 0: no limit.</summary>
    public static readonly int[] Rates = [30, 60, 120, 144, 0];
    bool inStep, shake, count;
    int most, bits, bots, tricks;

    public Prefs(Save save) {
        this.save = save;
        bool Yes(string key, bool usual) => save[key] switch { "on" => true, "off" => false, _ => usual };
        int One(string key, string[] of, int usual) => Array.IndexOf(of, save[key]) is >= 0 and var i ? i : usual;
        (inStep, shake, count) = (Yes("native-step", true), Yes("native-shake", true), Yes("native-count", false));
        most = int.TryParse(save["native-most"], out int n) && Rates.Contains(n) ? n : 0;
        (bits, bots, tricks) = (One("native-bits", amounts, 0), One("native-bots", speeds, 1), One("native-tricks", speeds, 1));
    }
    void Set(string key, bool on, bool usual) => save[key] = on == usual ? null : on ? "on" : "off";
    void Set(string key, string[] of, int at, int usual) => save[key] = at == usual ? null : of[at];

    /// <summary>The monitor the window opens on.</summary>
    public int Monitor { get => int.TryParse(save["native-monitor"], out int n) && n > 0 ? n : 0; set => save["native-monitor"] = value > 0 ? $"{value}" : null; }
    /// <summary>In step with the monitor.</summary>
    public bool InStep { get => inStep; set => Set("native-step", inStep = value, true); }
    public int Most { get => most; set => save["native-most"] = (most = value) == 0 ? null : $"{value}"; }
    /// <summary>What the characters throw about: 0 all of it, 1 less, 2 nothing.</summary>
    public int Bits { get => bits; set => Set("native-bits", amounts, bits = value, 0); }
    public float Flying => bits switch { 0 => 1, 1 => .4f, _ => 0 };
    /// <summary>The table shakes when a heavy card lands.</summary>
    public bool Shake { get => shake; set => Set("native-shake", shake = value, true); }
    /// <summary>Pictures per second are shown.</summary>
    public bool Count { get => count; set => Set("native-count", count = value, false); }
    /// <summary>How fast the bots play, and how long a finished trick stays: 0 slow, 1 as usual, 2 quick.</summary>
    public int Bots { get => bots; set => Set("native-bots", speeds, bots = value, 1); }
    public int Tricks { get => tricks; set => Set("native-tricks", speeds, tricks = value, 1); }
    /// <summary>So many times as long as usual.</summary>
    public double Pace => bots switch { 0 => 1.7, 2 => .45, _ => 1 };
    public double Stay => tricks switch { 0 => 1.8, 2 => .5, _ => 1 };
}

/// <summary>`under`: the page or the table that waits; `back` leads to it.</summary>
public sealed class SettingsPage : Page {
    enum Group { Sound, Look, Graphics, Animations, Keys, Game }
    /// <summary>As it was left, as long as the program runs.</summary>
    static Group at;
    /// <summary>At the card backs, from the page of those who earned them.</summary>
    public static SettingsPage Backs(App app, Action back) { at = Group.Look; return new(app, null, back); }
    readonly IScreen? under;
    readonly Action? back;
    /// <summary>A game waits.</summary>
    readonly bool table;
    /// <summary>`keys`: at the keys, instead of where it was left.</summary>
    public SettingsPage(App app, IScreen? under = null, Action? back = null, bool keys = false) : base(app) {
        (this.under, this.back, table, picker) = (under, back, under is Table or SealedTable, new(app));
        if (keys) at = Group.Keys;
        shown = at;
        name = app.Save.Name is var n && n == "You" ? "" : n;
    }
    protected override float Full => Math.Min(D.W - 260, 1010);
    const float List = 190;
    Box box;
    float y;
    float Left => box.X + 24;
    float Right => box.R - 24;
    readonly Picker picker;
    bool looked;
    string? last;
    Group shown;

    public override void Dressed() => under?.Dressed();

    protected override void Inside() {
        Head("Settings", "How the game looks, sounds and plays on this computer.", Leave, table ? "Resume game" : "Back", esc: false);
        float top = Top + 86;
        // The arrows open what they come to, and back from the right they come to what is open.
        bool from = last?.StartsWith("group:") ?? true;
        if (Ui.Keyboard && !from && Ui.Focus?.StartsWith("group:") == true) Ui.Choose(Id(at));
        foreach (var g in Enum.GetValues<Group>()) {
            if (Ui.Marked(Id(g)) && last != Id(g)) at = g;
            bool on = at == g;
            if (Ui.Button(Id(g), new(X, top + (int)g * 55, List, 46), on ? "" : $"{g}", Desktop.Look.Paper, inside: !on ? null : (b, _) => { D.Fill(b.Grow(-3), "#24549c"); D.Text($"{g}", b.Cx, b.Cy, 20, "#fff8e6", .5f); })) at = g;
        }
        last = Ui.Focus;
        // Up and down stay in the list, or at its right; above both is the way back.
        Ui.Never = (a, b) => a != "back" && b != "back" && a.StartsWith("group:") != b.StartsWith("group:");
        box = new(X + List + 22, top, Full - List - 22, Bottom - top);
        D.Sheet(box, Light, 3, 0);
        y = box.Y + 8;
        switch (at) {
            case Group.Sound: Sounds(); break;
            case Group.Look: Looks(); break;
            case Group.Graphics: Graphics(); break;
            case Group.Animations: Animations(); break;
            case Group.Keys: Bound(); break;
            default: Game(); break;
        }
        if (at != shown) (wants, said, shown) = (null, "", at);
        if (trial is null && !pad && Ui.Shut()) Then = Leave;
        Ui.First(Id(at));
        if (trial is not null) Trial();
        if (pad) using (Ui.Layer()) App.Controller.List(() => pad = false, false);
    }
    static string Id(Group g) => $"group:{g}".ToLowerInvariant();
    void Leave() {
        if (looked) App.Tidy(); // the themes nobody wears
        if (back is null) App.Home(); else back();
    }

    // ---- rows -----------------------------------------------------------------------------------------
    /// <summary>What can be chosen, and what it means in a few words. Returns the middle of the line; what is pressed stands at the right.</summary>
    float Row(string title, string about, float room = 330) {
        const float high = 58;
        if (y > box.Y + 10) D.Fill(Left, y - 1, box.W - 48, 2, Edge);
        float cy = y + high / 2;
        D.Text(title, Left, about == "" ? cy : cy - 10, 20, Ink);
        D.Text(about, Left, cy + 12, D.Fit(about, room, 16), Muted);
        y += high;
        return cy;
    }
    /// <summary>One of several, side by side. Returns the one that was pressed.</summary>
    int? One(string id, float cy, (string Id, string Name)[] of, int now, float? right = null) {
        const float size = 18, gap = 7;
        float Wide(string name) => D.Width(name, size) + 28;
        float x = (right ?? Right) - of.Sum(o => Wide(o.Name)) - gap * (of.Length - 1);
        int? got = null;
        for (int i = 0; i < of.Length; i++) {
            var (what, name) = of[i];
            bool on = i == now;
            if (Ui.Button($"set:{id}:{what}", new(x, cy - 19, Wide(name), 38), on ? "" : name, Desktop.Look.Paper, size: size, inside: !on ? null : (b, _) => { D.Fill(b.Grow(-3), "#24549c"); D.Text(name, b.Cx, b.Cy, size, "#fff8e6", .5f); }) && !on) got = i;
            x += Wide(name) + gap;
        }
        return got;
    }
    /// <summary>On or off. Returns whether it was changed.</summary>
    bool Turn(string id, float cy, ref bool on, float? right = null) {
        if (One(id, cy, [("on", "On"), ("off", "Off")], on ? 0 : 1, right) is not { } i) return false;
        on = i == 0;
        return true;
    }

    // ---- sound ----------------------------------------------------------------------------------------
    void Sounds() {
        var sound = App.Sound;
        void Line(string id, string title, string about, bool on, bool can, double value, Func<bool, double, SoundSettings> made, string heard = "chip") {
            float cy = Row(title, about, 300);
            double now = Ui.Slide($"loud:{id}", new(Right - 390, cy - 12, 200, 24), value, can, out bool done);
            if (now != value) sound.Settings = made(now > 0, now);
            if (done) sound.Play(heard);
            D.Text(on ? $"{value * 100:0}%" : "off", Right - 130, cy, 18, Muted, 1);
            bool to = on;
            if (Turn(id, cy, ref to)) { sound.Settings = made(to, to && value == 0 ? .6 : value); if (to) sound.Play(heard, 30); }
        }
        var s = sound.Settings;
        Line("sound", "All sound", s.Off ? "Nothing is heard while it is off" : "How loud everything is together", !s.Off, !s.Muted, s.Volume, (on, v) => s with { Muted = !on && v > 0, Volume = v });
        s = sound.Settings;
        Line("music", "Music", "At the table and on the pages", s.Music && s.MusicVolume > 0, s.Music, s.MusicVolume, (on, v) => s with { Music = on || v == 0, MusicVolume = v });
        s = sound.Settings;
        Line("effects", "Effects", "Cards, characters, fights", s.Effects && s.EffectsVolume > 0, s.Effects, s.EffectsVolume, (on, v) => s with { Effects = on || v == 0, EffectsVolume = v }, "play");
        s = sound.Settings;
        Line("signals", "Signals", "Buttons, your turn, jingles", s.Signals && s.SignalsVolume > 0, s.Signals, s.SignalsVolume, (on, v) => s with { Signals = on || v == 0, SignalsVolume = v }, "turn");
        var bands = sound.Bands;
        if (bands.Length < 2) return;
        if (One("band", Row("Band", "Who plays the music of this theme"), [.. bands.Select(b => (b.Id, b.Name))], Array.FindIndex(bands, b => b.Plays)) is { } i) sound.Settings = sound.Settings with { Band = bands[i].Id };
    }

    // ---- look -----------------------------------------------------------------------------------------
    void Looks() {
        looked = true;
        picker.Show(Left, box.Y + 18, box.W - 48);
        D.Text("Only you see your theme. Colours, numbers and rules are the same in all of them.", box.Cx, box.Y + 18 + Picker.High + 25, 17, Muted, .5f);
        Honours.Pick(App, new(Left, box.B - 12 - Honours.PickerHeight, box.W - 48, Honours.PickerHeight));
    }

    // ---- graphics -------------------------------------------------------------------------------------
    /// <summary>It can't be changed while the game runs.</summary>
    bool stepLater;
    void Graphics() {
        var p = App.Prefs;
        var shape = App.Shape;
        if (One("screen", Row("Screen", shape switch { Shape.Full => "Nothing else on this monitor", Shape.Borderless => "As large as the monitor, other windows can lie on it", _ => "A window you can move and pull larger" }), [("window", "Window"), ("full", "Full screen"), ("borderless", "Borderless")], (int)shape) is { } i) Try(() => App.Show((Shape)i));

        var (w, h) = App.Framed;
        var sizes = App.Sizes;
        var (less, more) = (sizes.Where(s => s.W < w).ToArray(), sizes.Where(s => s.W > w).ToArray());
        bool framed = shape == Shape.Window;
        int step = Ui.Step("set:size", Box.Mid(Right - 140, Row("Window size", framed ? "Or pull at its corners" : "When it is a window again"), 280, 40), $"{w} × {h}", framed && less.Length > 0, framed && more.Length > 0);
        if (step != 0) App.Then(() => { var (a, b) = step < 0 ? less[^1] : more[0]; App.Resize(a, b); App.RememberWindow(); });

        int monitors = App.Monitors;
        if (monitors > 1) {
            int on = App.Monitor;
            var (name, a, b) = App.About(on);
            int go = Ui.Step("set:monitor", Box.Mid(Right - 140, Row("Monitor", D.Cut(name, 330, 16)), 280, 40), $"{on + 1}: {a} × {b}", on > 0, on < monitors - 1);
            if (go != 0) Try(() => App.MoveTo(on + go));
        }

        bool yes = p.InStep;
        if (Turn("step", Row("In step with the monitor", stepLater ? "From the next start on, if this computer can" : "Off: a little faster, but pictures can tear"), ref yes)) stepLater = !App.InStep(yes);
        if (One("most", Row("Most pictures per second", "Fewer keep the computer cool and quiet"), [.. Prefs.Rates.Select(r => ($"{r}", r == 0 ? "No limit" : $"{r}"))], Array.IndexOf(Prefs.Rates, p.Most)) is { } m) p.Most = Prefs.Rates[m];
        if (One("bits", Row("What flies about", "Fire, sparks and smoke of the cards"), [("all", "All"), ("fewer", "Less"), ("none", "Nothing")], p.Bits) is { } n) { p.Bits = n; D.Flying = p.Flying; App.Particles.Clear(); }
        yes = p.Shake;
        if (Turn("shake", Row("The table shakes", "When a heavy card or a blow lands"), ref yes)) p.Shake = yes;
        yes = p.Count;
        if (Turn("count", Row("Show pictures per second", "At the top left"), ref yes)) p.Count = yes;
    }

    /// <summary>The window as it was before the change that is being tried, and until when.</summary>
    (Shape Shape, int Monitor, double Until)? trial;
    /// <summary>Perhaps nobody can see anything afterwards: without an answer it goes back by itself.</summary>
    void Try(Action change) => App.Then(() => { trial = (App.Shape, App.Monitor, Ui.Now + 10_000); change(); });
    void Trial() {
        using var _ = Ui.Layer();
        double left = Math.Ceiling((trial!.Value.Until - Ui.Now) / 1000);
        var b = Ui.Panel(480, 214, "Keep it like this?");
        D.Text($"Without an answer it goes back in {Math.Max(1, left)} s.", b.Cx, b.Y + 22, 20, Ink, .5f);
        if (Ui.Button("keep", new(b.Cx - 158, b.B - 44, 150, 44), "Keep it", Desktop.Look.Gold)) { trial = null; App.Prefs.Monitor = App.Monitor; App.RememberWindow(); }
        if (Ui.Button("undo", new(b.Cx + 8, b.B - 44, 150, 44), "Go back") || Ui.Shut() || left <= 0) App.Then(Settle);
        Ui.First("keep");
    }
    /// <summary>What nobody has said yes to goes back; also when the program ends meanwhile.</summary>
    public void Settle() {
        if (trial is not { } was) return;
        trial = null;
        if (App.Monitor != was.Monitor) App.MoveTo(was.Monitor);
        App.Show(was.Shape);
    }

    // ---- animations -----------------------------------------------------------------------------------
    void Animations() {
        var p = App.Prefs;
        bool? calm = App.CalmAs;
        if (One("calm", Row("Animations", App.Calm ? "Less motion: nothing shakes, flies or flickers" : "Everything moves"), [("off", "On"), ("on", "Less motion"), ("computer", "As my computer says")], calm switch { false => 0, true => 1, _ => 2 }) is { } i) App.CalmAs = i switch { 0 => false, 1 => true, _ => null };
        if (One("bots", Row("The bots play", "How long they think about a bid or a card"), [("slow", "Slowly"), ("normal", "Normally"), ("quick", "Quickly")], p.Bots) is { } b) p.Bots = b;
        if (One("tricks", Row("A finished trick stays", "Before its winner takes it"), [("slow", "Longer"), ("normal", "Normal"), ("quick", "Shorter")], p.Tricks) is { } t) p.Tricks = t;
        D.Para("When you play online, the bots think as long as the server lets them.", Left, y + 10, box.W - 48, 16, Muted);
    }

    // ---- keys -----------------------------------------------------------------------------------------
    /// <summary>Waits for its new key.</summary>
    Cmd? wants;
    string said = "";
    /// <summary>The controller's buttons are shown.</summary>
    bool pad;
    void Bound() {
        if (wants is { } want && Ui.Take() is { } key) {
            if (Ui.Pad || key is Key.Esc) (wants, said) = (null, "");
            else if (Shortcut.Refusal(key, want) is { } no) said = no == "" ? said : no;
            else {
                said = "";
                if (Shortcut.Bind(App.Save, want, key) is { } other) {
                    var (name, now) = (Shortcut.All[(int)other].Name, Shortcut.Cap(other));
                    said = $"{Shortcut.Cap(key)} was taken: \"{name}\"{(other == Cmd.Chat ? " in the browser" : "")} {(now == "" ? "has no key now." : $"is on {now} now.")}";
                }
                wants = null;
                App.Sound.Play("select");
            }
        }
        // In two columns, one after the other.
        var all = Shortcut.All.Where(a => a.What != Cmd.Chat).ToArray();
        const float high = 41;
        int rows = (all.Length + 1) / 2;
        float wide = (box.W - 24 - 16) / 2, top = y;
        bool chosen = false;
        for (int i = 0; i < all.Length; i++) {
            var (what, action, usual, name) = all[i];
            var id = $"bind:{action}";
            var line = new Box(box.X + 12 + i / rows * (wide + 16), top + i % rows * high, wide, high - 3);
            if (Ui.Hit(id, line)) (wants, said, chosen) = (what, "", true);
            bool waits = wants == what;
            if (waits) D.Fill(line, "#24549c"); else if (Ui.Hover(id) || Ui.Marked(id)) D.Fill(line, "#fff6dd");
            D.Text(name, line.X + 12, line.Cy, 19, waits ? "#fff8e6" : Ink);
            float right = line.R - 12;
            var cap = Shortcut.Cap(what);
            if (waits) D.Text("Press a key…", right, line.Cy, 19, "#fff8e6", 1);
            else if (cap == "") D.Text("no key", right, line.Cy, 17, Muted, 1);
            else right -= Ui.Cap(cap, right, line.Cy, right: true) + 12;
            if (!waits && cap != "" && Shortcut.Of(what) != usual && usual != 0) D.Text($"usually {Shortcut.Cap(usual)}", right, line.Cy, 16, Muted, 1);
            Ui.Mark(id, line);
        }
        D.Fill(box.Cx - 1, top + 4, 2, rows * high - 10, Edge);
        y = top + rows * high;
        if (Ui.Clicked && !chosen) wants = null;
        if (wants is not null) Ui.Raw();
        y += 8;
        D.Fill(Left, y, box.W - 48, 2, Edge);
        D.Para(said != "" ? said : "Choose a line, then press its new key. Esc is always the Menu, and closes. Enter, Tab, the arrows and the numbers always do what they do, too.", Left, y + 9, box.W - 48, 17, said != "" ? Crimson : Muted, 1.15f);
        if (Ui.Button("usual", new(Left, box.B - 58, Ui.Wide("Back to the usual keys"), 42), "Back to the usual keys", on: Shortcut.Changed)) { Shortcut.Back(App.Save); (wants, said) = (null, ""); }
        if (Ui.Button("controller", new(Right - 200, box.B - 58, 200, 42), "Controller buttons", Desktop.Look.Paper, size: 18)) pad = true;
    }

    // ---- the game itself ------------------------------------------------------------------------------
    string name;
    void Game() {
        var was = name;
        Ui.Input("name", Box.Mid(Right - 150, Row("Your name", table ? "From your next game on" : "At your table, and when you play online"), 300, 42), ref name, Save.NameMax, "You");
        if (name != was) App.Save.Name = name;
        if (!table && Ui.Button("welcome", Box.Mid(Right - 120, Row("The beginning", "The Jester shows you the game. Nothing is lost."), 240, 42), "Meet the Jester again", size: 18)) Then = () => App.Go(new Welcome(App));
        var folder = App.Save.Folder;
        if (Ui.Button("folder", Box.Mid(Right - 120, Row("Save file", D.Cut(folder, 440, 16), 440), 240, 42), "Open its folder", size: 18)) said = App.Open(folder) ? "" : "This computer doesn't know how to open it.";
        if (typeof(App).Assembly.GetName().Version is { } v) D.Text($"{v.ToString(3)}, drawn with {App.Drawn}", Right, Row("Version", ""), 19, Ink, 1);
        if (said != "") D.Text(said, Left, y + 16, 17, Crimson);
    }

    /// <summary>A small cogwheel.</summary>
    public static void Gear(Draw d, float cx, float cy, Color c) {
        const float cell = 2;
        for (int r = 0; r < gear.Length; r++) for (int i = 0; i < 13; i++) if (gear[r][i] == '#') {
            int from = i;
            while (i < 12 && gear[r][i + 1] == '#') i++;
            d.Fill(cx - 13 + from * cell, cy - 13 + r * cell, (i - from + 1) * cell, cell, c);
        }
    }
    static readonly string[] gear = [".....###.....", "..#..###..#..", ".###########.", "..#########..", "..###...###..", "####.....####", "####.....####", "####.....####", "..###...###..", "..#########..", ".###########.", "..#..###..#..", ".....###....."];
}
