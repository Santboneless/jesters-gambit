// The window, and what runs in it: one screen at a time, drawn as often as the monitor shows a picture.
using System.Diagnostics;

namespace JestersGambit.Desktop;
using Engine;
using static Draw;
using static Sdl;

public sealed unsafe class App {
    public readonly Draw Draw;
    public readonly Ui Ui;
    public readonly Controller Controller;
    public readonly Save Save;
    /// <summary>What was chosen in the Settings.</summary>
    public readonly Prefs Prefs;
    public readonly Particles Particles;
    public readonly Effects Effects;
    public readonly Sound Sound;
    public Options Options = new();
    IScreen screen = null!;
    public IScreen Screen => screen;
    /// <summary>Is this the kind of page that is shown?</summary>
    public bool At<T>() => screen is T;
    readonly nint window;
    bool running = true, hidden;
    int pictures;
    double changedAt = -1e9;
    /// <summary>The game fills the monitor.</summary>
    public bool FullScreen => Shape != Shape.Window;
    /// <summary>The seed of the next game; the test robot fixes it.</summary>
    public Func<uint> Seed = () => (uint)Random.Shared.NextInt64(1L << 32);
    /// <summary>The player's own date, for the daily deal; the test robot sets it.</summary>
    public Func<string> Today = () => Daily.Day(DateTime.Now);
    /// <summary>Puts a text on the clipboard; whether that worked. The test robot keeps it to itself: the clipboard belongs to whoever sits at the computer.</summary>
    public Func<string, bool> Copy = text => SDL_SetClipboardText(text) == 0;

    /// <summary>The first line of what is on the clipboard.</summary>
    public Func<string> Paste = () => {
        nint text = SDL_GetClipboardText();
        var s = System.Runtime.InteropServices.Marshal.PtrToStringUTF8(text) ?? "";
        SDL_free(text);
        return s.Trim().Split('\n')[0].Trim();
    };
    /// <summary>Your place at a game server (Online.cs).</summary>
    public readonly Net Net;

    /// <summary>`size`: of the window; without it, as it was last time, or most of the screen.</summary>
    App((int W, int H)? size, bool full, bool wait) {
        Save = new();
        Prefs = new(Save);
        Shortcut.Load(Save);
        SDL_SetHint("SDL_WINDOWS_DPI_AWARENESS", "permonitorv2");
        SDL_SetHint("SDL_RENDER_DRIVER", OperatingSystem.IsWindows() ? "direct3d11" : "");
        SDL_SetHint("SDL_RENDER_BATCHING", "1");
        if (SDL_Init(0x20) != 0 || TTF_Init() != 0) throw new InvalidOperationException($"SDL did not start: {System.Runtime.InteropServices.Marshal.PtrToStringUTF8(SDL_GetError())}");
        var start = full ? Shape.Full : Shape.Window;
        int on = Prefs.Monitor < Monitors ? Prefs.Monitor : 0;
        var (w, h) = framed = size ?? Sized(on, ref start);
        window = SDL_CreateWindow("Jester's Gambit", Centred | on, Centred | on, w, h, 0x20 | 0x2000); // may be resized, all pixels of the screen
        SDL_SetWindowMinimumSize(window, 800, 500);
        var r = SDL_CreateRenderer(window, -1, wait && Prefs.InStep ? 0x2u | 0x4 | 0x8 : 0x2 | 0x8); // on the graphics card, in step with the monitor
        if (r == 0) r = SDL_CreateRenderer(window, -1, 0x1 | 0x8);
        if (r == 0) throw new InvalidOperationException("no way to draw on this computer");
        SDL_SetRenderDrawBlendMode(r, 1);
        Theme.Load(Save[Theme.Key]);
        GC.Collect(2, GCCollectionMode.Aggressive, true, true); // unpacking the art took far more than what is left of it
        Draw = new(r);
        // As it was chosen here, or else as the computer is set; the robot always begins with everything moving.
        lessHere = wait && LessMotion();
        Draw.Calm = CalmAs ?? lessHere;
        Draw.Flying = Prefs.Flying;
        Ui = new(Draw);
        Controller = new(Ui, Draw);
        Particles = new(Draw);
        Effects = new(Particles);
        Sound = new(Save);
        Net = new(this);
        Honours.Start(this);
        Ui.OnPress = Pressed;
        Ui.OnType = text => Secrets.Typed(this, text);
        var icon = Art.Emblem;
        fixed (int* px = icon.Px) SDL_SetWindowIcon(window, SDL_CreateRGBSurfaceWithFormatFrom(px, icon.W, icon.H, 32, icon.W * 4, Rgba));
        SDL_StartTextInput();
        waits = Waits();
        Show(start);
        screen = new Title(this);
    }

    const string WindowKey = "native-window";
    /// <summary>As large as last time, or most of this monitor.</summary>
    (int, int) Sized(int on, ref Shape start) {
        var area = Room(on);
        var was = (Save[WindowKey] ?? "").Split(' ');
        if (was.Length == 3 && int.TryParse(was[0], out int w) && int.TryParse(was[1], out int h)) { if (start == Shape.Window) start = was[2] switch { "full" => Shape.Full, "borderless" => Shape.Borderless, _ => Shape.Window }; return (Math.Clamp(w, 800, Math.Max(800, area.W)), Math.Clamp(h, 500, Math.Max(500, area.H))); }
        h = (int)Math.Min(area.H * .86, area.W * .86 * 9 / 16);
        return (Math.Max(800, h * 16 / 9), Math.Max(500, h));
    }
    /// <summary>The next start is like this.</summary>
    public void RememberWindow() {
        var (w, h) = Framed;
        Save[WindowKey] = $"{w} {h} {Shape.ToString().ToLowerInvariant()}";
    }

    // ---- the window (Settings) ------------------------------------------------------------------------
    const int Centred = 0x2FFF0000;
    /// <summary>In a frame, over the whole monitor, or a window without a frame that is as large as the monitor.</summary>
    public Shape Shape { get; private set; }
    /// <summary>What F leads to, and back.</summary>
    Shape large = Shape.Full;
    (int W, int H) framed;
    /// <summary>The size of the window when it has a frame.</summary>
    public (int W, int H) Framed { get { if (Shape == Shape.Window) { int w, h; SDL_GetWindowSize(window, &w, &h); framed = (w, h); } return framed; } }
    public static int Monitors => Math.Max(1, SDL_GetNumVideoDisplays());
    /// <summary>Which one the window is on.</summary>
    public int Monitor => Math.Max(0, SDL_GetWindowDisplayIndex(window));
    /// <summary>The part of a monitor that is free for windows.</summary>
    static Rect Room(int on) { Rect area; return SDL_GetDisplayUsableBounds(on, &area) == 0 ? area : new(0, 0, 1366, 768); }
    /// <summary>What a monitor is called, and how many pixels it has.</summary>
    public static (string Name, int W, int H) About(int monitor) { Rect all = new(0, 0, 0, 0); SDL_GetDisplayBounds(monitor, &all); return (System.Runtime.InteropServices.Marshal.PtrToStringUTF8(SDL_GetDisplayName(monitor)) ?? "", all.W, all.H); }
    public void Show(Shape to) {
        if (to == Shape) return;
        int on = Monitor;
        var (w, h) = Framed;
        if (Shape == Shape.Full) SDL_SetWindowFullscreen(window, 0);
        if (to == Shape.Full) { if (SDL_SetWindowFullscreen(window, 0x1001) != 0) return; }
        else {
            SDL_RestoreWindow(window); // one that fills the screen because of a double click on its title can't be moved
            SDL_SetWindowBordered(window, to == Shape.Window ? 1 : 0);
        }
        if (to == Shape.Borderless) { Rect all; if (SDL_GetDisplayBounds(on, &all) == 0) { SDL_SetWindowPosition(window, all.X, all.Y); SDL_SetWindowSize(window, all.W, all.H); } }
        Shape = to;
        if (to == Shape.Window) Resize(w, h, on); else large = to;
    }
    /// <summary>The window gets this size, in the middle of the monitor.</summary>
    public void Resize(int w, int h, int? on = null) {
        int at = on ?? Monitor;
        framed = (w, h);
        SDL_RestoreWindow(window);
        SDL_SetWindowSize(window, w, h);
        SDL_SetWindowPosition(window, Centred | at, Centred | at);
    }
    public void MoveTo(int monitor) {
        var was = Shape;
        Show(Shape.Window);
        var (w, h) = Framed;
        var room = Room(monitor);
        Resize(Math.Clamp(w, 800, Math.Max(800, room.W)), Math.Clamp(h, 500, Math.Max(500, room.H)), monitor);
        Show(was);
    }
    /// <summary>The usual sizes a window can have on this monitor.</summary>
    public (int W, int H)[] Sizes { get { var room = Room(Monitor); return [.. ((ValueTuple<int, int>[])[(1024, 640), (1280, 720), (1366, 768), (1600, 900), (1920, 1080), (2560, 1440), (3200, 1800)]).Where(s => s.Item1 <= room.W && s.Item2 <= room.H)]; } }

    /// <summary>Showing a picture waits for the monitor.</summary>
    bool waits;
    bool Waits() { var info = stackalloc byte[128]; new Span<byte>(info, 128).Clear(); SDL_GetRendererInfo(Draw.R, info); return (*(uint*)(info + sizeof(nint)) & 4) != 0; }
    /// <summary>How the game is drawn here: "direct3d11".</summary>
    public string Drawn { get { var info = stackalloc byte[128]; new Span<byte>(info, 128).Clear(); return SDL_GetRendererInfo(Draw.R, info) == 0 ? System.Runtime.InteropServices.Marshal.PtrToStringUTF8(*(nint*)info) ?? "" : ""; } }
    /// <summary>In step with the monitor or not, from now on if this computer can change it at once. Whether it is so now.</summary>
    public bool InStep(bool on) {
        Prefs.InStep = on;
        try { SDL_RenderSetVSync(Draw.R, on ? 1 : 0); } catch (EntryPointNotFoundException) { }
        return (waits = Waits()) == on;
    }
    public bool IsInStep => waits;
    /// <summary>Pictures per second of this monitor.</summary>
    int Beat() { var mode = stackalloc int[8]; return SDL_GetCurrentDisplayMode(Monitor, mode) == 0 && mode[3] > 0 ? mode[3] : 60; }

    /// <summary>The same place as the browser's; before, this program had its own.</summary>
    const string MotionKey = "jg-motion", CalmKey = "native-calm";
    /// <summary>Less motion (D-111).</summary>
    public bool Calm {
        get => Draw.Calm;
        set => CalmAs = value;
    }
    bool lessHere;
    /// <summary>As it was chosen, or null: as this computer is set.</summary>
    public bool? CalmAs {
        get => Save[MotionKey] switch { "less" => true, "all" => false, _ => Save[CalmKey] switch { "on" => true, "off" => false, _ => null } };
        set { Save[CalmKey] = null; Save[MotionKey] = value is { } less ? less ? "less" : "all" : null; Draw.Calm = value ?? lessHere; Effects.Stop(); Particles.Clear(); }
    }
    /// <summary>The switch for it.</summary>
    public void CalmSwitch(float x, float cy) { if (Ui.Check("calm", x, cy, "Less motion", Calm)) Calm = !Calm; }

    /// <summary>What lies over the screen for a while: an entrance (Cover.cs).</summary>
    public Cover? Cover { get; private set; }
    /// <summary>From now on this lies over the screen, which goes quiet.</summary>
    public void Lay(Cover next) {
        Uncover();
        Cover = next;
        Effects.Stop();
        Particles.Clear();
        Sound.Hush("show");
    }
    public void Uncover() { Cover?.Free(); Cover = null; }
    /// <summary>Another screen while this one is covered: nobody sees or hears the change.</summary>
    public void Under(IScreen next) {
        screen = next;
        if (Theme.Teach(next.Teaches)) {
            Effects.Dress();
            Particles.Dress();
            Sound.Dress();
            if (!Theme.Teaching) Tidy();
        }
    }
    public void Go(IScreen next) {
        Uncover();
        question = null;
        if (next is Title or Desktop.Home) Entrance.Leave();
        changedAt = Ui.Now;
        Ui.Reset();
        Controller.Rest();
        Effects.Stop();
        Particles.Clear();
        Sound.Hush("show");
        Sound.Hush(null);
        Under(next);
        Sound.Play("page", 40);
    }
    /// <summary>Another theme, at once and everywhere; also a game that is running goes on in it.</summary>
    public void Wear(string theme) {
        Save[Theme.Key] = theme;
        Sound.Play("page");
        if (theme == Theme.Worn) return;
        Theme.Wear(theme);
        Draw.Dress();
        Effects.Dress();
        Particles.Dress();
        Sound.Dress();
        screen.Dressed();
    }
    /// <summary>A theme has been chosen: the others leave the memory.</summary>
    public void Tidy() {
        Theme.Tidy();
        Draw.Tidy();
        GC.Collect(2, GCCollectionMode.Aggressive, true, true);
    }
    public void Home() => Go(new Home(this));
    /// <summary>Back to what is shown now, as it is.</summary>
    public Action Here() { var now = screen; return () => Go(now); }
    /// <summary>It is your turn at an online table: the window says so, for whoever looks elsewhere meanwhile.</summary>
    public void Call(bool yours) {
        if (yours == called) return;
        called = yours;
        SDL_SetWindowTitle(window, yours ? "Your turn · Jester's Gambit" : "Jester's Gambit");
        if (yours && (SDL_GetWindowFlags(window) & 0x200) == 0) try { SDL_FlashWindow(window, 2); } catch (EntryPointNotFoundException) { } // an older SDL2 can't
    }
    bool called;
    public void Quit() => running = false;
    public void ToggleFull() => Show(FullScreen ? Shape.Window : large);
    /// <summary>Opens a folder; the test robot doesn't.</summary>
    public Func<string, bool> Open = folder => SDL_OpenURL(new Uri(folder).AbsoluteUri) == 0;

    // ---- sound ----------------------------------------------------------------------------------------
    /// <summary>What a button sounds like.</summary>
    void Pressed(string id) {
        bool Is(params string[] names) => names.Any(n => id.StartsWith(n, StringComparison.Ordinal));
        if (Is("card", "sound", "volume", "loud", "look:")) return;
        Sound.Play(Is("bid:", "suit:", "side:", "tricks:", "sword:", "by:", "pick:", "at:", "set:") ? "select" : Is("mod:", "rule:", "level:", "length:", "calm") ? "toggle" : Is("group:", "rules", "trump", "badge:", "menu", "scores", "more", "keys") ? "page" : "click");
    }
    bool soundOpen;
    Box speaker;
    /// <summary>The button with the speaker; it opens the small panel for sound and music.</summary>
    public void Speaker(Box b) {
        speaker = b;
        var s = Sound.Settings;
        if (Ui.Button("sound", b, "", inside: (q, c) => Draw.Put($"icon/sound{(s.Off ? 0 : s.Volume < .5 ? 1 : 2)}", Box.Mid(q.Cx, q.Cy, 24, 24), 1, c))) soundOpen = true;
    }
    void SoundPanel() {
        if (!soundOpen) return;
        using var _ = Ui.Layer(3); // over the buttons of an example, too
        var s = Sound.Settings;
        var bands = Sound.Bands;
        float more = bands.Length > 1 ? bands.Length * 34 + 8 : 0; // who plays, where a theme leaves the choice
        var b = new Box(Math.Min(speaker.R, Draw.W - 24) - 360, speaker.B + 10, 360, 232 + more);
        Draw.Sheet(b, Paper, 3, 4);
        void Row(string id, string label, float y, bool on, bool can, double value, Func<bool, double, SoundSettings> made, string heard = "chip") {
            using var _ = Draw.With(s.Off && id != "all" ? .55f : 1);
            if (Ui.Check($"sound:{id}", b.X + 14, y, label, on)) { Sound.Settings = made(!on, !on && value == 0 ? .6 : value); if (!on) Sound.Play(heard, 30); }
            double now = Ui.Slide($"volume:{id}", new(b.X + 144, y - 12, 148, 24), value, can, out bool done);
            if (now != value) Sound.Settings = made(now > 0, now);
            if (done) Sound.Play(heard);
            Draw.Text(on ? $"{value * 100:0}%" : "off", b.R - 14, y, 18, Muted, 1);
        }
        Row("all", "All sound", b.Y + 30, !s.Off, !s.Muted, s.Volume, (on, v) => s with { Muted = !on && v > 0, Volume = v });
        s = Sound.Settings;
        Row("music", "Music", b.Y + 72, s.Music && s.MusicVolume > 0, s.Music, s.MusicVolume, (on, v) => s with { Music = on || v == 0, MusicVolume = v });
        s = Sound.Settings;
        Row("effects", "Effects", b.Y + 114, s.Effects && s.EffectsVolume > 0, s.Effects, s.EffectsVolume, (on, v) => s with { Effects = on || v == 0, EffectsVolume = v }, "play");
        s = Sound.Settings;
        Row("signals", "Signals", b.Y + 156, s.Signals && s.SignalsVolume > 0, s.Signals, s.SignalsVolume, (on, v) => s with { Signals = on || v == 0, SignalsVolume = v }, "turn");
        if (more > 0) {
            Draw.Text("Band", b.X + 48, b.Y + 196, 20, Draw.Ink);
            for (int i = 0; i < bands.Length; i++) if (Ui.Check($"sound:band:{bands[i].Id}", b.X + 122, b.Y + 196 + i * 34, bands[i].Name, bands[i].Plays, radio: true)) Sound.Settings = Sound.Settings with { Band = bands[i].Id };
        }
        Draw.Para(s.Off ? "Nothing is heard while all sound is off." : "Effects: cards, characters, fights. Signals: buttons, your turn, jingles.", b.X + 18, b.B - 50, b.W - 36, 16, Muted, 1.15f);
        Ui.First("sound:all", atOnce: false);
        if (Ui.Shut() || (Ui.Active && Ui.Clicked && !b.Has(Ui.Mx, Ui.My))) soundOpen = false;
    }

    // ---- shared by the screens ------------------------------------------------------------------------
    /// <summary>Three stars, `n` of them gold; `since`: they come one after the other from this moment (ms).</summary>
    public void Stars(float cx, float cy, int n, float size, double since = 1e9) {
        if (Calm) since = 1e9;
        for (int i = 0; i < 3; i++) {
            float t = i < n ? (float)Math.Clamp((since - i * 260) / 300, 0, 1) : 0, z = t is > 0 and < 1 ? 1 + .7f * MathF.Sin(t * MathF.PI) : 1;
            var b = Box.Mid(cx + (i - 1) * size * 1.15f, cy, size * z, size * z);
            Draw.Put("icon/star", b with { Y = b.Y + size / 11 }, .8, t > 0 ? Ink : "#a08a5c");
            Draw.Put("icon/star", b, 1, t > 0 ? Gold : "#cdbb8c");
        }
    }
    /// <summary>The four difficulties of the story.</summary>
    public void Levels(float x, float y) {
        var at = Save.Level;
        float left = x;
        foreach (var l in Enum.GetValues<Difficulty>()) {
            var name = l.ToString();
            float w = Ui.Wide(name) - 6;
            bool on = l == at;
            if (Ui.Button($"at:{l}", new(left, y, w, 38), on ? "" : name, Desktop.Look.Paper, size: 19, inside: !on ? null : (b, _) => { Draw.Fill(b.Grow(-3), "#24549c"); Draw.Text(name, b.Cx, b.Cy, 19, "#fff8e6", .5f); })) Save.Level = l;
            left += w + 9;
        }
        Draw.Text(Words.About(at), x, y + 56, 17, Muted);
    }
    /// <summary>A question before something is lost.</summary>
    public void Ask(string title, string text, string yes, Cmd key, Action go, Action no, string stay = "Keep playing") => Ask(title, text, yes, Shortcut.Cap(key), () => Ui.Pressed(key), go, no, stay);
    public void Ask(string title, string text, string yes, char key, Action go, Action no, string stay = "Keep playing") => Ask(title, text, yes, Shortcut.Cap(key), () => Ui.Pressed(key), go, no, stay);
    /// <summary>The same over whatever is shown, before a new game takes the place of an old one. The keyboard starts at the answer that loses nothing.</summary>
    public void Question(string title, string text, string yes, Action go, string stay) => question = () => Ask(title, text, yes, "", () => false, go, () => question = null, stay, "no");
    Action? question;
    void Ask(string title, string text, string yes, string cap, Func<bool> pressed, Action go, Action no, string stay, string first = "yes") {
        var b = Ui.Panel(560, 178 + Draw.Height(text, 20, 500), title);
        Draw.Para(text, b.X, b.Y + 6, b.W, 20, Ink, 1.2f, .5f);
        float w = Ui.Wide(yes) + 34;
        if (Ui.Button("yes", new(b.Cx - w - 8, b.B - 40, w, 44), yes, first == "yes" ? Desktop.Look.Gold : Desktop.Look.Wood, key: cap) || pressed()) { no(); Then(go); }
        if (Ui.Button("no", new(b.Cx + 8, b.B - 40, Math.Max(170, Ui.Wide(stay)), 44), stay, first == "no" ? Desktop.Look.Gold : Desktop.Look.Wood) || Ui.Shut()) no();
        Ui.First(first);
    }
    /// <summary>All the shortcuts. A lesson has no scoreboard, and is left without a question.</summary>
    /// <summary>Without `again` it can't be started again. What has no key isn't there.</summary>
    public static (string[] Keys, string Does)[] Shortcuts(string? again, bool lesson = false) {
        (string[] Keys, string Does)[] all = [
            (["1", "9"], "Choose a bid or a card"), ([Shortcut.Cap(Cmd.Left), Shortcut.Cap(Cmd.Right)], "Choose the one beside it"), ([Shortcut.Cap(Cmd.Play), "Enter"], "Play it, or go on"), ([again is null ? "" : Shortcut.Cap(Cmd.Again)], $"{again} (press twice)"), ([Shortcut.Cap(Cmd.Leave)], lesson ? "Leave the lesson" : "Main menu (press twice)"),
            (["Esc"], "Menu, and close or back"), ([lesson ? "" : Shortcut.Cap(Cmd.Scores)], "Scoreboard"), ([Shortcut.Cap(Cmd.Rules)], "Rules of this table"), ([Shortcut.Cap(Cmd.Settings)], "Settings"), ([Shortcut.Cap(Cmd.Sound)], "Sound on or off"), ([Shortcut.Cap(Cmd.FullScreen)], "Full screen"),
            ([Shortcut.Cap(Cmd.Calm)], "Less motion on or off"), ([Shortcut.Cap(Cmd.Keys)], "This list")];
        return [.. all.Select(r => (Keys: r.Keys.Where(k => k != "").ToArray(), r.Does)).Where(r => r.Keys.Length > 0)];
    }
    /// <summary>The list of them. `change`: to where they are chosen.</summary>
    public void KeyList(string? again, Action close, bool lesson, Action change) {
        if (Ui.Pad) { Controller.List(close, lesson); return; }
        var rows = Shortcuts(again, lesson);
        var b = Ui.Panel(560, 166 + rows.Length * 34, "Keyboard");
        float y = b.Y + 18;
        foreach (var (keys, does) in rows) {
            float x = b.X + 10;
            foreach (var k in keys) x += Ui.Cap(k, x, y) + 8;
            Draw.Text(does, b.X + 190, y, 19, Ink);
            y += 34;
        }
        if (Ui.Button("resume", new(b.Cx - 189, b.B - 40, 180, 44), "Back", Desktop.Look.Gold) || Ui.Pressed(Key.Esc) || Ui.Pressed(Cmd.Keys)) close();
        if (Ui.Button("change", new(b.Cx + 9, b.B - 40, 180, 44), "Other keys", Desktop.Look.Paper) || Ui.Pressed(Cmd.Settings)) Then(change);
        Ui.First("resume");
    }
    /// <summary>After this frame.</summary>
    public void Then(Action go) => then = go;
    Action? then;

    // ---- the loop -------------------------------------------------------------------------------------
    void Events() {
        var e = stackalloc byte[64];
        while (SDL_PollEvent(e) != 0) {
            uint type = *(uint*)e;
            switch (type) {
                case 0x100: running = false; break;
                case 0x300: {
                    int key = *(int*)(e + 20), mod = *(ushort*)(e + 24);
                    bool alt = (mod & 0x300) != 0, again = e[13] != 0;
                    if (key == Key.F11 || (key == Key.Enter && alt)) { if (!again) ToggleFull(); break; }
                    if (key == Key.F4 && alt) { running = false; break; }
                    if (key == 0x40000058) key = Key.Enter; // on the number pad
                    if (*(int*)(e + 16) is >= 30 and <= 39 and var place) key = '0' + (place - 29) % 10; // the row of digits: on a French keyboard they need Shift, the key counts and not the sign
                    if (key == 'v' && (mod & 0xC0) != 0) { Ui.TextIn(Paste()); break; }
                    if (key == 9) key = (mod & 3) != 0 ? Key.Before : Key.Next; // Tab: from one button to the next
                    if (!again || Key.Arrow(Shortcut.Meant(key)) || key is Key.Back or Key.PageUp or Key.PageDown) Ui.KeyDown(key);
                    break;
                }
                case 0x303: Ui.TextIn(System.Runtime.InteropServices.Marshal.PtrToStringUTF8((nint)(e + 12)) ?? ""); break;
                case 0x400: Mouse(e + 20); break;
                case 0x401: if (e[16] == 1) { Mouse(e + 20); Ui.MouseDown(); } break;
                case 0x402: if (e[16] == 1) { Mouse(e + 20); Ui.MouseUp(); } break;
                case 0x403: { float by = *(float*)(e + 32); Ui.Roll(by != 0 ? by : *(int*)(e + 20)); break; }
                case >= 0x650 and <= 0x654: Controller.Event(e); break;
                case 0x200: if (e[12] == 13) Controller.Rest(); else if (e[12] == 12) Controller.Wake(); if (e[12] == 7) hidden = true; else if (e[12] is 1 or 3 or 8 or 9) hidden = false; break; // minimised, and back
                case 0x2000 or 0x2001: Draw.Forget(); Particles.Forget(); Cover?.Forget(); break;
            }
        }
    }
    void Mouse(byte* at) {
        // SDL counts in the window's units; on a scaled screen a unit is more than a pixel.
        int w, h, pw, ph;
        SDL_GetWindowSize(window, &w, &h);
        SDL_GetRendererOutputSize(Draw.R, &pw, &ph);
        Ui.MouseMove((int)(*(int*)at * (double)pw / Math.Max(1, w)), (int)(*(int*)(at + 4) * (double)ph / Math.Max(1, h)));
    }
    void Picture(double now, double ms) {
        Draw.Begin();
        Ui.Begin(now);
        Net.Update();
        Controller.Update(now);
        Particles.Update(now);
        Effects.Update(now);
        Cover?.Step();
        screen.Frame(ms);
        Cover?.Show();
        Sound.Mood = Cover?.Mood ?? screen.Mood;
        if (Cover is null) Secrets.Show(this);
        if (question is { } asks) using (Ui.Layer(3)) asks(); // also over the buttons of an example
        Honours.Notes(this, Cover is null && screen is not Title && screen is not (Table { Rests: false } or SealedTable { Rests: false }), (screen as Table)?.Parts ?? (screen as SealedTable)?.Parts);
        Net.Banner();
        SoundPanel();
        if (Cover is null) Controller.Hints(screen is Table or SealedTable && Ui.Top == 0, Ui.Top > 0 || screen is not (Title or Table or SealedTable) || screen is Table { Reading: true } or SealedTable { Reading: true }, screen.Teaches);
        // A new screen comes out of the dark.
        double dark = 1 - (now - changedAt) / 180;
        if (dark > 0) Draw.Fill(0, 0, Draw.W, Draw.H, new Color(10, 7, 16).At(Math.Min(1, dark)));
        if (Ui.Pressed(Cmd.FullScreen)) ToggleFull();
        if (Ui.Pressed(Cmd.Sound)) Sound.Toggle();
        if (Ui.Pressed(Cmd.Calm)) Calm = !Calm;
        Counted(now);
        Ui.End();
        // A little tidying every few seconds takes a fraction of a millisecond; left alone, .NET lets some 100 MB pile up first.
        if (++pictures % 400 == 0) GC.Collect(pictures % 4000 == 0 ? 1 : 0);
        var go = then;
        then = null;
        go?.Invoke();
    }

    // Pictures per second, in the corner if that was chosen.
    int counted, perSecond;
    double countedFrom;
    void Counted(double now) {
        counted++;
        if (now - countedFrom >= 500) { perSecond = (int)Math.Round(counted * 1000 / (now - countedFrom)); (counted, countedFrom) = (0, now); }
        if (!Prefs.Count) return;
        var text = $"{perSecond}";
        float w = Draw.Width(text, 14, Face.Small) + 12;
        Draw.Fill(0, 0, w, 17, Black);
        Draw.Text(text, 6, 8.5f, 14, "#b9e27f", 0, Face.Small);
    }
    /// <summary>Until the next picture is due. `took`: this one, ms.</summary>
    void Pace(Stopwatch clock, double took) {
        int most = Prefs.Most;
        if (most == 0 && Prefs.InStep && !waits) most = 120; // it can't keep step here: that many are enough
        if (most == 0 || (waits && most >= Beat())) { if (took < 2) Thread.Sleep(1); return; }
        double time = clock.Elapsed.TotalMilliseconds;
        due = Math.Max(due + 1000.0 / most, time - 1000.0 / most);
        for (double left = due - time; left > 0; left = due - clock.Elapsed.TotalMilliseconds) if (left > 1.5) Thread.Sleep((int)(left - .5)); else Thread.SpinWait(40);
    }
    double due;

    void Run(double benchmark) {
        var clock = Stopwatch.StartNew();
        double last = 0, work = 0;
        var frames = new List<double>();
        while (running) {
            double now = clock.Elapsed.TotalMilliseconds, ms = Math.Min(100, now - last);
            if (last > 0) frames.Add(now - last);
            last = now;
            Events();
            if (hidden) { Ui.Now = now; Net.Update(); Thread.Sleep(50); continue; } // what the server says has its time, also the one that is left for a turn
            Picture(now, ms);
            if (pictures == 1) { Sound.Start(); Controller.Start(); } // after the first picture, so that nobody waits for them (looking for controllers takes a tenth of a second)
            work += clock.Elapsed.TotalMilliseconds - now;
            SDL_RenderPresent(Draw.R);
            if (benchmark > 0 && frames.Count == 0) Console.WriteLine($"the first picture {(DateTime.Now - Process.GetCurrentProcess().StartTime).TotalMilliseconds:0} ms after the start");
            if (benchmark > 0 && now > benchmark * 1000) break;
            Pace(clock, clock.Elapsed.TotalMilliseconds - now);
        }
        if (benchmark <= 0) { (screen as SettingsPage)?.Settle(); RememberWindow(); return; }
        frames.Sort();
        var p = Process.GetCurrentProcess();
        Console.WriteLine($"{frames.Count} pictures, half of them within {frames[frames.Count / 2]:0.0} ms, 95 % within {frames[(int)(frames.Count * .95)]:0.0} ms; own work {work / frames.Count:0.0} ms each; {p.WorkingSet64 / 1048576} MB; {Sound.Heard:0.0} s of sound");
    }

    public static int Main(string[] args) {
        string? Arg(string name) => Array.IndexOf(args, name) is >= 0 and var i && i + 1 < args.Length ? args[i + 1] : null;
        App? app = null;
        try {
            (int, int)? size = Arg("--size")?.Split('x') is [var w, var h] ? (int.Parse(w), int.Parse(h)) : null;
            app = new App(size, args.Contains("--full"), Arg("--robot") is null);
            if (Arg("--robot") is { } script) return new Robot(app).Run(File.Exists(script) ? File.ReadAllText(script) : script, Arg("--shots") ?? ".");
            app.Run(double.Parse(Arg("--bench") ?? "0", System.Globalization.CultureInfo.InvariantCulture));
            return 0;
        } catch (Exception e) {
            // Say what went wrong, and leave it in the log next to the save file.
            app?.Save.Log(e.ToString());
            Console.Error.WriteLine(e);
            if (Arg("--robot") is null) SDL_ShowSimpleMessageBox(0x10, "Jester's Gambit", $"Something went wrong, and the game has to stop.\n\n{e.Message}", 0);
            return 1;
        } finally { app?.Net.Close(); app?.Sound.Close(); SDL_Quit(); }
    }

    /// <summary>
    /// Plays by itself for the tests, with a clock of its own (60 pictures to a second, however long they take):
    ///   real [off] (time runs as on a clock: with a server) · clip N (so many letters on the clipboard) · quick MS (the last pictures took no longer) · rules MODES (those the server has) · agree (the room shows the server's rules) · wrong TEXT (something went wrong online) · act (waits for your turn, and makes your move) · walk [NAME] (the rest of a run on the Road, with pictures) · show CARD MS (a card, so long after its blow) · click ID · key NAME · wait MS · until ID (or ID|ID|…; part:NAME is a big part of the table) · on PAGE (the name of its class) · shot NAME · record [NAME] (mixes the sound, and writes it down) · pad BUTTON [down|up] (a controller) · unplug · play ROUNDS · known / newcomer (whether somebody has met the Jester) · lesson ID (starts it) · learn [NAME] (does what the Jester asks to the end of the lesson; a picture whenever he has spoken) · watch ID [mine] (opens an example) · see [NAME] (lets it play to its end, with pictures) · roll N (the mouse wheel) · seed N · date YYYY-MM-DD · save ENTRY VALUE (into the save file) · saved ENTRY VALUE (is it there like this?) · bound ACTION KEY (has it this key?) · copied TEXT (what was copied begins like this) · restart (the program as it is killed and started again, with what is in the save file) · forget (no game waits any more) · mark, and later: same (the table still stands like that) or once (one more game was counted) · gone ID (it isn't there) · size W H · tap (a click in the middle of the window) · beaten (all nine bosses, for the Sorcerer) · say TEXT
    /// In every picture it looks whether something can't be pressed because it lies outside of the window or under something else, and whether the big parts of the table lie on each other. Then it says WRONG, and ends with 1.
    /// </summary>
    sealed class Robot(App app) {
        double now, tick = 1000 / 60.0;
        readonly List<double> costs = [];
        string? tape;
        string copied = "";
        /// <summary>At a server time can't be hurried, and it doesn't wait for slow pictures either.</summary>
        bool real;
        long stepped = Stopwatch.GetTimestamp();
        void Step(int n = 1) {
            for (; n > 0; n--) { app.Events(); if (real) { tick = Math.Clamp(Stopwatch.GetElapsedTime(stepped).TotalMilliseconds, 1, 100); stepped = Stopwatch.GetTimestamp(); } now += tick; long t = Stopwatch.GetTimestamp(); app.Picture(now, tick); app.Sound.Tape(tick); if (real) Thread.Sleep((int)Math.Max(0, 1000 / 60.0 - Stopwatch.GetElapsedTime(t).TotalMilliseconds)); Look(); costs.Add(Stopwatch.GetElapsedTime(t).TotalMilliseconds); SDL_RenderPresent(app.Draw.R); }
        }
        /// <summary>What can be pressed has to lie in the window, and not on something else that can be pressed (cards in a hand do).</summary>
        void Look() {
            if (app.Cover is not (null or Reading) || app.screen is Title) return; // (whose button falls out of the picture)
            var all = app.Ui.Things.Where(t => !t.Id.StartsWith("card", StringComparison.Ordinal)).ToArray();
            void Bad(string who, string what) { if (bad.Add(who)) Console.WriteLine($"WRONG {what}"); }
            for (int i = 0; i < all.Length; i++) {
                var (id, b) = all[i];
                if (b.X < 0 || b.Y < 0 || b.R > app.Draw.W + .5f || b.B > app.Draw.H + .5f) Bad(id, $"\"{id}\" lies outside of the window, {b.X:0} {b.Y:0} to {b.R:0} {b.B:0} in {app.Draw.W:0} x {app.Draw.H:0}");
                for (int k = 0; k < i; k++) if (all[k].B is var c && Math.Min(b.R, c.R) - Math.Max(b.X, c.X) > 4 && Math.Min(b.B, c.B) - Math.Max(b.Y, c.Y) > 4) Bad($"{id} {all[k].Id}", $"\"{id}\" lies on \"{all[k].Id}\"");
            }
            // The big parts of the table as well: the bar at the top, the words, the results.
            var (parts, at) = app.screen switch { Table t => (t.Parts, $"{t.Game.Seats} players, round {t.Game.Round}"), SealedTable t => (t.Parts, $"Sealed Fate, {t.View.Seats} players, round {t.View.Round}"), _ => ([], "") };
            for (int i = 0; i < parts.Count; i++) {
                var (id, b) = parts[i];
                if (b.X < 0 || b.Y < 0 || b.R > app.Draw.W + .5f || b.B > app.Draw.H + .5f) Bad($"part {id}", $"the {id} lie outside of the window, {b.X:0} {b.Y:0} to {b.R:0} {b.B:0} in {app.Draw.W:0} x {app.Draw.H:0}, {at}");
                for (int k = 0; k < i; k++) if (parts[k].B is var c && Math.Min(b.R, c.R) - Math.Max(b.X, c.X) > 1 && Math.Min(b.B, c.B) - Math.Max(b.Y, c.Y) > 1) Bad($"part {id} {parts[k].Id}", $"the {id} lie on the {parts[k].Id}, {at}");
            }
        }
        /// <summary>What has been told, with the worlds of all themes.</summary>
        static IEnumerable<string> Told(App app) => app.Save.Tale.Told.Concat(Theme.All.Select(t => Tale.In(t.Id).WorldId));
        readonly HashSet<string> bad = [];
        /// <summary>One card on an empty table that shows what it can do.</summary>
        sealed class Stage(App app, Card card) : IScreen {
            readonly double since = app.Ui.Now;
            bool on;
            public void Frame(double ms) {
                var d = app.Draw;
                d.Fill(0, 0, d.W, d.H, "#2c4a2e");
                float cx = d.W / 2, cy = d.H / 2 + 60, z = 1;
                if (!on) { on = true; app.Effects.Play(card, cx, cy, z, since); app.Sound.Card(card, .5f); }
                d.Alive(card, cx, cy, z, 0, (float)((app.Ui.Now - since) / ShowMs(card)), behind: () => app.Particles.Show(true));
                app.Particles.Show(false);
            }
        }
        /// <summary>To a moment of its show, counted from the blow.</summary>
        void Show(string what) {
            var w = what.Split(' ');
            var c = w[0] switch { "wizard" => Card.Wizard(1), "jester" => Card.Jester(1), _ => Card.Number((Suit)(int.Parse(w[0]) % 4), int.Parse(w[0])) };
            app.Go(new Stage(app, c));
            app.changedAt = -1e9;
            Step((int)((Art.Of(c).Show.Ms * Art.Of(c).Show.Hit + (w.Length > 1 ? double.Parse(w[1]) : 0)) / tick));
        }
        /// <summary>What SDL would tell about a controller, through the same events as a real one. None has this number.</summary>
        static void Tell(uint type, int button, int down) {
            var e = stackalloc byte[64];
            new Span<byte>(e, 64).Clear();
            (*(uint*)e, *(int*)(e + 8), e[12], e[13]) = (type, 4711, (byte)button, (byte)down);
            if (type == 0x650) *(short*)(e + 16) = (short)down;
            SDL_PushEvent(e);
        }
        /// <summary>A button by its place, or the left stick; pressed and let go, unless only one of the two is asked for.</summary>
        void Pad(string[] w) {
            var how = w.Length > 1 ? w[1] : "";
            var (axis, to) = w[0] switch { "stick-left" => (0, -30000), "stick-right" => (0, 30000), "stick-up" => (1, -30000), "stick-down" => (1, 30000), "right-up" => (3, -30000), "right-down" => (3, 30000), _ => (-1, 0) };
            int button = axis >= 0 ? 0 : Array.IndexOf((string[])["bottom", "right", "left", "top", "select", "", "start", "", "", "l", "r", "d-up", "d-down", "d-left", "d-right"], w[0]);
            if (button < 0) throw new InvalidOperationException($"a controller has no \"{w[0]}\"");
            if (how != "up") { if (axis >= 0) Tell(0x650, axis, to); else Tell(0x651, button, 1); Step(3); }
            if (how != "down") { if (axis >= 0) Tell(0x650, axis, 0); else Tell(0x652, button, 0); Step(3); }
        }
        /// <summary>What lies on the table, and how many games were counted.</summary>
        string marked = "";
        long games;
        long Games => Stats.Read(app.Save[Counter.Key]).All.Games;
        string Stands() {
            static string All<T>(IEnumerable<T> list) => string.Join(' ', list);
            if (app.screen is SealedTable { View: var v }) return $"{v.Phase}, round {v.Round}, turn {v.Turn}, hand {All(v.Hand)}, {All(v.HandCounts)} cards, table {All(v.Table)}, seals {All(v.Seals.Select(s => $"{string.Join('.', s.Colours)}+{s.White}+{s.Black}"))}, won {All(v.Won)}, points {All(v.Points)}";
            var t = (Table)app.screen;
            var g = t.Game;
            return $"{All(g.Players)}, {g.Phase}, round {g.Round}, turn {g.Turn}, hands {string.Join(" / ", g.Hands.Select(All))}, table {All(g.Table)}, bids {string.Join(',', g.Bids)}, won {All(g.Won)}, points {All(g.Scores)}{(t.Foe is { } f ? $", life {f.Lives}" : "")}";
        }
        Box? Find(string id) => id.Contains('|') ? id.Split('|').Select(Find).FirstOrDefault(b => b is not null) : id.StartsWith("part:", StringComparison.Ordinal) ? (app.screen as Table)?.Parts.Where(p => p.Id == id[5..]).Select(p => (Box?)p.B).FirstOrDefault() : app.Ui.Things.Where(t => t.Id == id || (id.EndsWith('*') && t.Id.StartsWith(id[..^1], StringComparison.Ordinal))).Select(t => (Box?)t.B).FirstOrDefault();
        void Click(Box b) {
            app.Ui.MouseMove((int)(b.Cx * app.Draw.K), (int)(b.Cy * app.Draw.K));
            Step();
            app.Ui.MouseDown(); Step(); app.Ui.MouseUp(); Step(2);
        }
        public int Run(string script, string folder) {
            this.folder = folder;
            var clock = Stopwatch.StartNew();
            app.Copy = text => { copied = text; return true; };
            app.Paste = () => copied;
            app.Open = _ => true;
            foreach (var line in script.Split((char[])['\n', ';'], StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)) {
                if (line.StartsWith('#')) continue;
                var w = line.Split(' ', 2, StringSplitOptions.None);
                var what = w.Length > 1 ? w[1] : "";
                switch (w[0]) {
                    case "wait": if (real) for (double end = now + double.Parse(what); now < end;) Step(); else Step((int)(double.Parse(what) / 1000 * 60)); break;
                    case "click": Click(Wait(what, 20_000)); break;
                    case "on": if (app.screen.GetType().Name is var page && page != what) throw new InvalidOperationException($"this is {page}, not {what}"); break;
                    case "until": Wait(what, 60_000); break;
                    case "hover": { var b = Wait(what, 5000); app.Ui.MouseMove((int)(b.Cx * app.Draw.K), (int)(b.Cy * app.Draw.K)); Step(20); break; }
                    case "key": app.Ui.KeyDown(what switch { "left" => Key.Left, "right" => Key.Right, "up" => Key.Up, "down" => Key.Down, "enter" => Key.Enter, "space" => Key.Space, "esc" => Key.Esc, "back" => Key.Back, "pagedown" => Key.PageDown, "home" => Key.Home, "end" => Key.End, "tab" => Key.Next, _ => Shortcut.Named(what) is > 0 and var named ? named : what[0] }); Step(3); break;
                    case "roll": app.Ui.Roll(-float.Parse(what, System.Globalization.CultureInfo.InvariantCulture)); Step(30); break;
                    case "real": real = what != "off"; break;
                    case "mood": if (app.Sound.Mood != what) throw new InvalidOperationException($"the music is {app.Sound.Mood}, not {what}"); break;
                    case "act" when app.screen is SealedTable fate:
                        while (fate.View.Turn is { } turn && turn != fate.View.You) Step();
                        for (var (was, i) = (Stands(), 0); i < 300 && Stands() == was; i++) Act(Level.Hard, i);
                        break;
                    case "act": while (app.screen is Table at && at.Game.Turn != at.Me) Step(); for (int i = 0; i < 300 && app.screen is Table my && my.Game.Turn == my.Me; i++) Act(Level.Hard, i); break;
                    case "known": app.Save.MeetJester(); break;
                    case "restart": app.Save.Reopen(); KeptGames.Anew(); Honours.Start(app); app.Go(new Title(app)); break;
                    case "mark": (marked, games) = (Stands(), Games); break;
                    case "same": if (Stands() is var stands && stands != marked) throw new InvalidOperationException($"the table is another one:\n{marked}\n{stands}"); break;
                    case "once": if (Games != games + 1) throw new InvalidOperationException($"{Games - games} games were counted since then"); break;
                    case "gone": if (Find(what) is not null) throw new InvalidOperationException($"\"{what}\" is still there"); break;
                    case "forget": foreach (var key in (string[])[FreeGame.Store, StoryBattle.Store, SealedFate.Store]) app.Save[key] = null; break;
                    case "newcomer": app.Save.Forget(); app.Go(new Title(app)); break;
                    case "lesson": Tutor.Start(app, what, () => app.Go(new Guide(app, app.Home, (SealedLessons.ById(what) is null ? Lessons.ById(what).Mode : SealedSetup.Chapter) ?? "start"))); Step(); break;
                    case "learn": Learn(what); break;
                    case "watch": { var q = what.Split(' '); Watch.Open(app, q[0], () => app.Go(new Guide(app, app.Home)), true, q.Length > 1); Step(); break; }
                    case "see": See(what); break;
                    case "tap": { // in the middle, or at a place: "tap 20 300"; a number below 0 counts from the other side
                        var q = what.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(float.Parse).ToArray();
                        float Of(int i, float all) => q.Length < 2 ? all / 2 : q[i] < 0 ? all + q[i] : q[i];
                        app.Ui.MouseMove((int)(Of(0, app.Draw.W) * app.Draw.K), (int)(Of(1, app.Draw.H) * app.Draw.K)); Step(); app.Ui.MouseDown(); Step(); app.Ui.MouseUp(); Step(2);
                        break;
                    }
                    case "beaten":
                        if (Environment.GetEnvironmentVariable("JESTERS_GAMBIT_DATA") is null) throw new InvalidOperationException("\"beaten\" writes into the save file: only with one of its own (JESTERS_GAMBIT_DATA)");
                        foreach (var b in Bosses.All) if (!b.Secret && !app.Save.Story[b.Id].Beaten) app.Save.Fought(b.Id, Difficulty.Medium, 1);
                        app.Save.Tale = new([.. Told(app).Append("begin").Distinct()], []); // the tale is another matter: see `told`
                        break;
                    case "told": // nothing of the tale is new any more: the book stays shut. `told -`: nothing has been told
                        app.Save.Tale = what == "-" ? new([], []) : new([.. Told(app), "begin", .. Bosses.All.Select(b => b.Id)], []);
                        break;
                    // boss, difficulty, stars: a battle of the story as if it had been fought (0: lost)
                    case "fought": { var q = what.Split(' '); app.Save.Fought(q[0], Enum.Parse<Difficulty>(q[1], true), int.Parse(q[2])); break; }
                    case "pad": Pad(what.Split(' ')); break;
                    case "unplug": Tell(0x654, 0, 0); Step(3); break;
                    case "type": app.Ui.TextIn(what); Step(2); break;
                    case "seed": { uint s = uint.Parse(what); app.Seed = () => s++; break; }
                    case "calm": app.Calm = what != "off"; break;
                    case "road": { // a fight on the Road: level, bosses beaten, life, what you carry, and the seed
                        var q = what.Split(' ');
                        string[] bag = q.Length > 3 && q[3] != "-" ? q[3].Split(',') : [];
                        RoadWay.Keep(app, RoadWay.Load(app) with { Run = new(1, Enum.Parse<RoadLevel>(q[0], true), RoadWay.Load(app).Walked, uint.Parse(q.Length > 4 ? q[4] : "7"), new(int.Parse(q[1]), 150 * int.Parse(q[1]), 100 * int.Parse(q[1])), bag, int.Parse(q[1]) + 1, Math.Min(int.Parse(q[2]), Road.LifeWith(bag, int.Parse(q[1]))), 0, 0, [], 0) });
                        app.Go(RoadWay.TableOf(app));
                        Step(2);
                        break;
                    }
                    case "story": { // a battle of the story, whether or not it is open: the boss, and the difficulty
                        var q = what.Split(' ');
                        if (q.Length > 1) app.Save.Level = Enum.Parse<Difficulty>(q[1], true);
                        Meet.Fight(app, Bosses.ById(q[0]));
                        Step(2);
                        break;
                    }
                    case "enters": Entrance.Choose(app, Bosses.ById(what), (app.Draw.W / 2, app.Draw.H / 2, .5f)); Step(2); break; // a boss is chosen in the story: its entrance
                    case "date": app.Today = () => what; break;
                    case "save": { // an entry of the save file, as another program may have left it, and the keys read anew
                        if (Environment.GetEnvironmentVariable("JESTERS_GAMBIT_DATA") is null) throw new InvalidOperationException("\"save\" writes into the save file: only with one of its own (JESTERS_GAMBIT_DATA)");
                        var q = what.Split(' ', 2);
                        app.Save[q[0]] = q.Length > 1 ? q[1] : null;
                        Shortcut.Load(app.Save);
                        break;
                    }
                    case "saved": { var q = what.Split(' ', 2); if ((app.Save[q[0]] ?? "") is var there && there != (q.Length > 1 ? q[1] : "")) throw new InvalidOperationException($"{q[0]} is saved as {there}, not as {(q.Length > 1 ? q[1] : "nothing")}"); break; }
                    case "bound": { // the key an action has now: "space" is Space, "none" is none
                        var q = what.Split(' ', 2);
                        int has = Shortcut.Of(Shortcut.All.First(a => a.Id == q[0]).What), want = q[1] switch { "none" => 0, "space" => Key.Space, _ => Shortcut.Named(q[1]) };
                        if (has != want) throw new InvalidOperationException($"{q[0]} is on \"{Shortcut.Cap(has)}\", not on \"{q[1]}\"");
                        break;
                    }
                    case "copied": if (!copied.StartsWith(what, StringComparison.Ordinal)) throw new InvalidOperationException($"copied was \"{copied}\""); Console.WriteLine($"copied: {copied}"); break;
                    case "size": { var q = what.Split(' '); SDL_SetWindowSize(app.window, int.Parse(q[0]), int.Parse(q[1])); Step(5); break; }
                    case "tie": if (app.screen is Table t) t.Swap(t.Game.WithDuel([.. Enumerable.Range(0, t.Game.Seats).OrderBy(s => t.Game.Players[s].Bot)])); Step(); break;
                    case "show": Show(what); break;
                    case "memory": Memory(); break;
                    case "record": app.Sound.Record(what.Length > 0); tape = what; break;
                    case "clip": copied = new string('x', int.Parse(what)); break;
                    case "quick": if (costs.TakeLast(4).Max() is var worst && worst > double.Parse(what)) throw new InvalidOperationException($"a picture took {worst:0} ms"); break;
                    case "rules": if (app.Net.Room?.Rules.Mods is var mods && mods != Enum.Parse<Mods>(what)) throw new InvalidOperationException($"the server's rules are {mods}, not {what}"); break;
                    case "agree": if (app.screen is not Lobby { Agrees: true }) throw new InvalidOperationException("the room shows other rules than the server has"); break;
                    case "wrong": app.Net.Say(what); Step(2); break;
                    case "say": Console.WriteLine(what.Replace("CODE", app.Net.Room?.Code)); break;
                    case "shot": Shot(Path.Combine(folder, what + ".bmp")); break;
                    case "walk": Walk(what); break;
                    case "play": Play(what.Length > 0 ? int.Parse(what) : 99); break;
                    default: throw new InvalidOperationException($"the robot does not know \"{line}\"");
                }
            }
            if (tape is { Length: > 0 }) app.Sound.Write(Path.Combine(folder, tape + ".wav"));
            if (bad.Count > 0) { Console.WriteLine($"the robot found {bad.Count} faults"); return 1; }
            costs.Sort();
            Console.WriteLine($"the robot is done: {now / 1000:0} s of play in {clock.Elapsed.TotalSeconds:0} s; a picture took {costs[costs.Count / 2]:0.0} ms, 99 % less than {costs[(int)(costs.Count * .99)]:0.0} ms, {Process.GetCurrentProcess().WorkingSet64 / 1048576} MB");
            return 0;
        }
        static void Memory() {
            var i = GC.GetGCMemoryInfo();
            Console.WriteLine($"memory {Process.GetCurrentProcess().WorkingSet64 / 1048576} MB; own objects {GC.GetTotalMemory(false) / 1048576} MB of {i.TotalCommittedBytes / 1048576} MB, {GC.GetTotalAllocatedBytes() / 1048576} MB made so far, tidied up {GC.CollectionCount(0)}/{GC.CollectionCount(1)}/{GC.CollectionCount(2)} times");
        }
        Box Wait(string id, double most) {
            for (double t = 0; t < most; t += real ? tick : 1000 / 60.0) { if (Find(id) is { } b) return b; Step(); }
            throw new InvalidOperationException($"\"{id}\" never came; there is: {string.Join(", ", app.Ui.Things.Select(t => t.Id))}");
        }
        /// <summary>Plays as a hard bot would, by pressing the buttons, until so many rounds are over (or the game is).</summary>
        void Play(int rounds) {
            if (!real) tick = 500; // getting through, not looking: nearly every animation is over in one picture
            for (int i = 0, done = 0, round = 0; ; i++) {
                if (i > 200_000) throw new InvalidOperationException("the game never ended");
                if (app.Cover is not null) { if (rises is { } rise) { (rises, tick) = (null, 1000 / 60.0); Step(130); rise(); tick = 500; } Step(); continue; } // you against the boss, or the Sorcerer who rises
                if ((Find("again") ?? Find("lobby") ?? Find("on") ?? Find("another")) is not null) break;
                if (Find("give-up") is { } end) { Click(end); continue; }
                if (Find("next") is { } next) { if ((app.screen is SealedTable t ? t.View.Round : ((Table)app.screen).Game.Round) is var r && r != round) (round, done) = (r, done + 1); if (done >= rounds) break; Click(next); continue; }
                Act(Level.Hard, i);
            }
            tick = 1000 / 60.0;
        }
        /// <summary>The rest of a run on the Road, from a choice on: the first keepsake, the boss, the fight as a hard bot plays it, and on until the run is over. With a name it takes pictures.</summary>
        Action? rises;
        void Walk(string shots) {
            for (int n = 1; ; n++) {
                void Take(string what) { if (shots.Length > 0) Shot(Path.Combine(folder, $"{shots}-{n:00}-{what}.bmp")); }
                void Covered(string what) { for (bool first = true; app.Cover is not null; first = false) { Step(65); if (first) Take(what); app.Ui.KeyDown(Key.Space); Step(2); } }
                var offer = Wait("take:*", 5000);
                Step(60); Take("choose"); Click(offer);
                Covered("enters");
                var fight = Wait("fight", 5000);
                Step(30); Take("boss"); Click(fight);
                Covered("versus");
                rises = () => Take("rises");
                Play(99);
                rises = null;
                Step(60); Take("end");
                Click(Wait("on", 5000));
                if (Find("set") is not null) { Step(20); Take("over"); Console.WriteLine($"the run is over: {RoadWay.Load(app).Last?.Score}"); return; }
            }
        }
        /// <summary>Your move as a bot would make it; if it isn't your turn, some time passes.</summary>
        void Act(Level level, int i) {
            if (app.screen is SealedTable t) { if (t.Wanted(new Rng((uint)i).Next) is { } what && Find(what) is { } at) Click(at); else Step(2); return; }
            var v = new View(((Table)app.screen).Game, ((Table)app.screen).Me);
            var id = Bot.Choose(v, level, new Rng((uint)i).Next) switch { Move.Play m => $"card:{m.Card}", Move.Bid m => $"bid:{m.Tricks}", Move.ChooseTrump m => $"suit:{m.Suit}", Move.Call m => $"call:{m.Side}", Move m => "sword:none", _ => "" };
            if (id != "" && Find(id) is { } b) Click(b); else Step(2);
        }
        /// <summary>Plays the lesson at the table as the Jester asks, with the mouse, up to its last button.</summary>
        void Learn(string shots) {
            if (app.screen is SealedTable s) { Taught(s, shots); return; }
            var table = (Table)app.screen;
            var t = (Tutor)table.Tutor!;
            int n = 0;
            for (int i = 0; app.screen == table; i++) {
                if (i > 100_000) throw new InvalidOperationException($"the lesson \"{t.Lesson.Id}\" never ended; he says: {t.Words}");
                if (!t.Asks && t.Next is null || !t.Finished) { Step(); continue; }
                if (t.Own) { // the rest of it as a bot would
                    if (Find("finish") is null) { Act(Level.Medium, i); continue; }
                    if (shots.Length > 0) Shot(Path.Combine(folder, $"{shots}-{t.Lesson.Id}-{++n:00}.bmp"));
                    Click(Wait("finish", 5000));
                    return;
                }
                Step(30); // the card has landed
                if (shots.Length > 0) Shot(Path.Combine(folder, $"{shots}-{t.Lesson.Id}-{++n:00}.bmp"));
                if (t.Next is not null) { Click(Wait("coach", 5000)); continue; }
                var was = t.At;
                while (t.At == was) Click(Wait(table.Wanted(), 5000)); // a bet takes more than one click
            }
        }
        /// <summary>Lets an example play to its end; with a name, a picture whenever he has spoken, and one of the hand.</summary>
        void See(string shots) {
            var w = Watch.On!;
            var was = "";
            bool hand = false;
            int n = 0;
            tick = 50; // it takes its time, and has to be got through
            for (int i = 0; !w.Done; i++) {
                if (i > 20_000) throw new InvalidOperationException($"the example \"{w.Show.Id}\" never ended; he says: {w.Words}");
                Step();
                if (w.Mine && w.Finished && w.Wanted is { } id) { if (shots.Length > 0) { Step(6); Shot(Path.Combine(folder, $"{shots}-{w.Show.Id}-{++n:00}-you.bmp")); } Click(Wait(id, 5000)); continue; }
                if (shots.Length == 0) continue;
                if (w.Words != was && w.Finished) { was = w.Words; hand = false; Shot(Path.Combine(folder, $"{shots}-{w.Show.Id}-{++n:00}.bmp")); }
                if (!hand && w.Presses) { hand = true; Shot(Path.Combine(folder, $"{shots}-{w.Show.Id}-{++n:00}-hand.bmp")); }
            }
            tick = 1000 / 60.0;
            Step(5);
        }
        /// <summary>The same at the table of Sealed Fate.</summary>
        void Taught(SealedTable table, string shots) {
            var t = (SealedTutor)table.Tutor!;
            for (int n = 0, i = 0; app.screen == table; i++) {
                if (i > 100_000) throw new InvalidOperationException($"the lesson \"{t.Lesson.Id}\" never ended; he says: {t.Words}");
                if ((!t.Asks && t.Next is null) || !t.Finished) { Step(); continue; }
                Step(30);
                if (shots.Length > 0) Shot(Path.Combine(folder, $"{shots}-{t.Lesson.Id}-{++n:00}.bmp"));
                if (t.Next is not null) { Click(Wait("coach", 5000)); continue; }
                for (int was = t.At; t.At == was;) Click(Wait(table.Wanted(() => 0)!, 5000)); // seals take more than one click
            }
        }
        string folder = ".";
        void Shot(string path) {
            int w, h;
            SDL_GetRendererOutputSize(app.Draw.R, &w, &h);
            app.Picture(now, 0); // what is shown is gone from memory: once more
            var px = new byte[w * h * 4];
            fixed (byte* b = px) SDL_RenderReadPixels(app.Draw.R, null, 372645892, b, w * 4); // blue, green, red
            SDL_RenderPresent(app.Draw.R);
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(path))!);
            using var f = new BinaryWriter(File.Create(path));
            f.Write((ushort)0x4D42); f.Write(54 + px.Length); f.Write(0); f.Write(54); f.Write(40); f.Write(w); f.Write(-h); f.Write((ushort)1); f.Write((ushort)32);
            for (int i = 0; i < 6; i++) f.Write(i == 1 ? px.Length : 0);
            f.Write(px);
        }
    }
}
