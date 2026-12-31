// Examples that play by themselves (showcase.tsx, D-158), like a short video, but at the real table and in the player's own
// look: a hand presses the buttons, the Jester says what is going on, and the viewer can stop, go back and go on. What happens
// in them is data (Engine/Showcases.cs); nothing here counts or is kept. The one of the Road can be played as well (`mine`):
// there is no hand then, the Jester says what to press, and you press it.
//
// The table is any table, and this is its coach, as Tutor.cs is in a lesson. Its own buttons lie on a layer above everything:
// so the cards and buttons beneath are there to look at, and only the hand presses them (Ui.Press).
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed class Watch : ICoach<Table, Move>, ICoach<SealedTable, SealedMove> {
    /// <summary>The example that is shown, for the test robot.</summary>
    public static Watch? On { get; private set; }
    readonly App app;
    readonly Draw d;
    readonly Ui ui;
    public Showcase Show { get; }
    readonly bool mine;
    public Action Close { get; }
    /// <summary>To the game itself; null where one was opened in the middle of something else.</summary>
    readonly Action? play;

    /// <summary>The beat that comes next.</summary>
    int at;
    /// <summary>The part it is in: where he spoke last.</summary>
    int part;
    bool paused;
    /// <summary>His last words have been read.</summary>
    public bool Done { get; private set; }
    /// <summary>The hand is on its way to the button of this beat, or it is up to you.</summary>
    bool pressing;
    /// <summary>When he began to speak, and when that has been read; a pause doesn't count.</summary>
    double spoke, read, stopped;
    /// <summary>When the next beat is due, once that is known.</summary>
    double? due;
    Beat.Say? said;
    /// <summary>The scene has just been laid out: the cards are dealt as always. Otherwise one has jumped into the middle of it.</summary>
    public bool Fresh { get; private set; }

    Watch(App app, Showcase show, Action close, Action? play, bool mine) => (this.app, d, ui, Show, Close, this.play, this.mine) = (app, app.Draw, app.Ui, show, close, play, mine);
    /// <summary>`close`: back to where it was opened. `leads`: the buttons at its end may lead to the game itself. `mine`: you are the hand.</summary>
    public static void Open(App app, string id, Action close, bool leads = false, bool mine = false) => (On = new(app, Showcases.ById(id), close, leads ? () => Play(app, id) : null, mine)).Go(0, first: true);

    /// <summary>To the game that was shown. `alone`: with this mode and no other.</summary>
    public static void Play(App app, string id, bool alone = false) {
        if (alone) { app.Options.Mods = 0; if (id != "big") app.Options.Players = 4; }
        switch (id) {
            case "round": First(app); return;
            case "story": app.Go(new Story(app)); return;
            case "road": RoadWay.Go(app); return;
            case SealedSetup.Chapter: app.Go(new SealedSetup(app)); return;
            case "big": app.Options.Players = Math.Max(8, app.Options.Players); break;
            case var mode: app.Options.Mods |= ModOf(mode); if (mode == "teams" && app.Options.Players % 2 != 0) app.Options.Players++; break;
        }
        app.Go(new FreePlay(app));
    }
    /// <summary>What has to be switched on for a mode that is shown.</summary>
    public static Mods ModOf(string id) => id switch { "wheel" => Mods.Wheel, "halfblind" => Mods.HalfBlind, "teams" => Mods.Teams, "sidebets" => Mods.SideBets, "sword" => Mods.DoubleEdge, "chaos" => Mods.Chaos, "stacked" => Mods.Stacked, _ => 0 };
    /// <summary>And the other way round.</summary>
    public static string? Of(Mods m) => m switch { Mods.Wheel => "wheel", Mods.HalfBlind => "halfblind", Mods.Teams => "teams", Mods.SideBets => "sidebets", Mods.DoubleEdge => "sword", Mods.Chaos => "chaos", Mods.Stacked => "stacked", _ => null };
    /// <summary>The first game of somebody who has just arrived (D-143): two easy bots as in the tutorial, and rounds of one to five cards. You bid and lead first, so nobody has to be waited for.</summary>
    public static void First(App app) {
        var bots = Daily.Names.ToArray();
        Random.Shared.Shuffle(bots);
        Player[] seats = [new(Battle.You, app.Save.Name), .. bots.Take(2).Select((n, i) => new Player($"bot{i + 1}", n, true))];
        KeptGames.RoomForFree(app, () => KeptGames.Begin(app, new FreeGame(seats, [Level.Easy, Level.Easy, Level.Easy], new Setup { Players = 3, Rounds = 5, FirstDealer = 2 }.Build(), app.Seed()), "A short game vs 2 bots"));
    }

    /// <summary>The button that opens an example, wherever there is something to see: a small one with a triangle. Was it pressed?</summary>
    public static bool Button(App app, string id, Box b, string label = "Watch", Look look = Look.Paper, float size = 18) => app.Ui.Button(id, b, "", look, inside: (q, c) => {
        var d = app.Draw;
        float w = d.Width(label, size), x = q.Cx - (w + 20) / 2;
        d.Triangles([(x, q.Cy - 7, c), (x, q.Cy + 7, c), (x + 11, q.Cy, c)]);
        d.Text(label, x + 20, q.Cy, d.Fit(label, q.W - 36, size), c);
    });
    public static float Wide(Draw d, string label = "Watch", float size = 18) => d.Width(label, size) + 52;
    /// <summary>The same beside something else, its right edge at `right`; the example leads back to where it was pressed. Returns its left edge.</summary>
    public static float Offer(App app, string show, float right, float cy, Action back, bool leads = true, string label = "Watch", float high = 32) {
        float w = Wide(app.Draw, label, 17);
        if (Button(app, $"watch:{show}", new(right - w, cy - high / 2, w, high), label, size: 17)) app.Then(() => Open(app, show, back, leads));
        return right - w;
    }

    // ---- the scene ------------------------------------------------------------------------------------
    /// <summary>To the part with this number, from its beginning: another start is another table.</summary>
    void Go(int to, bool first = false) {
        part = Math.Clamp(to, 0, Show.Parts.Length - 1);
        at = Show.Parts[part];
        (paused, Done, pressing, due, said, Fresh) = (false, false, false, null, null, part == 0);
        (spoke, read, stopped, Words, wrong) = (-1e9, -1e9, 0, "", 0);
        LetGo();
        ui.Press(null);
        var screen = Screen(ShowState.After(Show, at));
        if (first) { app.Go(screen); return; }
        app.Effects.Stop();
        app.Particles.Clear();
        app.Sound.Hush("show");
        app.Sound.Hush(null);
        app.Under(screen);
    }
    public void Again() => Go(0);
    IScreen Screen(ShowState s) {
        if (s.Fight is { } fight) return RoadPlay.Example(app, fight, this);
        if (s.Run is { } run) return new RoadChoose(app, this, run);
        if (s.Sealed is { } other) return new SealedTable(app, other, Again, this);
        if (Show.Boss is not { } id) return new Table(app, s.Game!, _ => default, "", Again, tutor: this);
        var boss = Theme.Dress(Bosses.ById(id));
        return new Table(app, s.Game!.Named(Battle.Players(boss, s.Game.Players[0].Name)), _ => default, "", Again, new Fight(app, boss, Difficulty.Medium, coach: this), this);
    }

    // ---- the Jester -----------------------------------------------------------------------------------
    public string Label => mine ? "Lesson" : "Example";
    public bool Teaches => false;
    public string Words { get; private set; } = "";
    public double WordsAt { get; private set; }
    bool all;
    /// <summary>How often you have pressed something else than he asked for.</summary>
    int wrong;
    public double NoAt { get; private set; } = -1e9;
    public bool No => wrong > 0;
    public bool Finished => all || d.Calm || Spoken.Said(Words, ui.Now - WordsAt) >= Words.Length;
    public void Hurry() => all = true;
    public bool Own => false;
    public bool Free => false;
    public string? Next => null;
    public void Finish() { }
    public float High => Coaching.HighFor(Show.Scene?.Config.Mods ?? 0, 108);
    public void GoOn(Table t) { }
    public void GoOn(SealedTable t) { }
    /// <summary>A trick he talks about stays on the table, until his words have been read.</summary>
    public bool Holds => said is { Along: false } && !pressing && Beat is not null && (paused || ui.Now < read - 200);
    /// <summary>Your turn is your turn, also while he talks: what there is to press can be seen.</summary>
    public bool Asks => true;
    public bool Shows(string place) => !asked && said?.Place == place;
    public bool Shows(int seat) => !asked && said?.Plates.Contains(seat) == true;
    /// <summary>He has asked for something meanwhile: he no longer points at what he spoke about before.</summary>
    bool asked;

    Beat? Beat => at < Show.Beats.Length ? Show.Beats[at] : null;
    void Say(string text) {
        // The boss goes by the name it has in this theme.
        if (Show.Boss is { } id && Bosses.ById(id) is var boss) text = text.Replace(boss.Name, Theme.Dress(boss).Name);
        (Words, WordsAt, all) = (Theme.SayCards(text), ui.Now, false);
    }
    /// <summary>How long it takes to read this, his speaking included; and what goes along with his words comes a little after they have begun.</summary>
    static double ReadMs(string words) => 900 + words.Length * 47;
    const double AlongMs = 900;

    /// <summary>`pause`: how long after a move he begins to speak. `think`: how long the others think. `free`: when the last trick has gone. `theirs`: somebody else's move.</summary>
    void Step(double pause, double think, double free, Action<Beat> theirs) {
        double now = ui.Now;
        if (paused || Done || pressing) return;
        double heard = said is { Along: true } ? spoke + AlongMs : read;
        if (Beat is not { } beat) { if (now >= read) { Done = true; if (mine) app.Save.Learn(Show.Id); } return; }
        due ??= beat switch {
            Beat.Say => Math.Max(read, now + (at > Show.Parts[part] && Show.Beats[at - 1] is not Beat.Say ? pause : at == Show.Parts[part] ? Fresh && Show.Scene?.Wild is not null ? 800 : 250 : 0)),
            Beat.Play { Seat: not 0 } or Beat.Seal { Seat: not 0 } => Math.Max(heard, now + think), _ => Math.Max(heard, now),
        };
        if (now < due) return;
        switch (beat) {
            case Beat.Say s:
                (spoke, read, said, part, asked) = (now, now + ReadMs(s.Text), s, Array.IndexOf(Show.Parts, at), false);
                Say(s.Text);
                Advance();
                break;
            case Beat.Play { Seat: not 0 } or Beat.Seal { Seat: not 0 }:
                if (now < free + 150) return;
                Advance();
                theirs(beat);
                break;
            default:
                pressing = true;
                lookAt = now + 250;
                if (mine) { if (beat.Ask is { } ask) { asked = true; Say(ask); } if (ui.Keyboard) ui.Choose(null); }
                break;
        }
    }
    void Advance() { at++; (pressing, due, wrong) = (false, null, 0); LetGo(); }
    public void Update(Table t, double ms) => Step(Tutor.Pause(t), Tutor.Think(t.Game) * .85, t.FreeAt, b => { var p = (Beat.Play)b; t.Theirs(p.Seat, p.Move); });
    public void Update(SealedTable t, double ms) {
        var v = t.View;
        Step(v.Turn is null ? Math.Max(0, t.FreeAt - ui.Now) + 200 : v.Phase == SealedPhase.Predict || v.LastTrick is null ? 250 : v.Table.Count == 0 ? 650 : 450, v.Phase == SealedPhase.Playing ? 935 : 765, t.FreeAt, b => { var m = (Beat.Seal)b; t.Do(m.Seat, m.Move); });
    }

    // ---- what is pressed ------------------------------------------------------------------------------
    /// <summary>The move of this beat, once the hand or you may make it.</summary>
    public Move? Goal(Table t, bool always = false) => pressing && Beat is Beat.Play p ? p.Move : null;
    public SealedMove? Goal(SealedTable t, bool always = false) => pressing && Beat is Beat.Seal m ? m.Move : null;
    /// <summary>Not what was asked for: the Jester shakes his head and says it once more.</summary>
    bool Right(bool yes) {
        if (yes || !pressing) return yes;
        wrong++;
        NoAt = ui.Now;
        Say(Beat!.Ask ?? Words);
        return false;
    }
    public bool Takes(Table t, Move m) => Right(pressing && Beat is Beat.Play p && p.Move.Equals(m));
    public bool Takes(SealedTable t, SealedMove m) => Right(pressing && Beat is Beat.Seal s && s.Move.Equals(m));
    /// <summary>The Road: something you carry is used.</summary>
    public bool Takes(RoadMove m, Player[] players) => Right(pressing && Beat is Beat.Use u && m.Id == u.Id && m.Target == players[u.Who].Id);
    public void Moved(Table t) => Advance();
    public void Moved(SealedTable t) => Advance();
    /// <summary>The Road: a keepsake is chosen, and the fight begins.</summary>
    public void Takes(string? what) {
        if (!Right(pressing && Beat is Beat.Take t && t.Id == what)) return;
        app.Sound.Play("coins");
        Advance();
        Fresh = true;
        app.Then(() => app.Go(Screen(ShowState.After(Show, at))));
    }
    /// <summary>The page of the Road before a fight, with the Jester below it: how far down it may go, and what is drawn over it.</summary>
    bool page;
    public float PageEnd => d.H - 34 - High - 14;
    public void OnPage() {
        Step(0, 0, 0, _ => { });
        Coaching.Row(app, this, new(), d.H - 34 - High, true);
        float w = d.Width(Label, 24) + 24;
        d.Sheet(new(27, 27, w, 38), Light, 3, 4);
        d.Text(Label, 39, 46, 24, Ink);
        page = true;
        Over(null);
        page = false;
    }

    // ---- over the picture: the hand, its own buttons, how far it is --------------------------------------
    /// <summary>Whose turn it is to press something: with your own hands, nothing lies over the table then.</summary>
    bool Yours => mine && pressing && !paused;
    Ui.Over? Above() => Yours ? null : ui.Layer(2);
    /// <summary>Returns whether the table may have the keys. `wanted`: the button that is to be pressed there now.</summary>
    public bool Over(string? wanted) {
        string[] find = !pressing ? [] : Beat switch { Beat.Take t => [$"take:{t.Id}"], Beat.Use u => [$"for:{(Show.Scene!.Players[u.Who].Id)}", $"power:{u.Id}"], _ => wanted is null ? [] : [wanted] };
        Wanted = find.FirstOrDefault(id => ui.Where(id) is not null);
        if (mine && Beat is Beat.Take or Beat.Use) foreach (var id in find) if (ui.Where(id) is { } b) { Coaching.Point(app, b.Grow(-3)); break; }
        if (!mine) Hand(find);
        Line();
        using var _ = Above();
        Buttons();
        return Keys();
    }
    /// <summary>How wide its buttons at the top are.</summary>
    public const float Tools = 5 * 44 + 4 * 8;
    void Buttons() {
        float x = d.W - 28 - Tools;
        bool Tool(string id, bool on, Action<float, float, Color> sign) { var b = new Box(x, 26, 44, 40); x += 52; return ui.Button(id, b, "", on: on, inside: (q, c) => sign(q.Cx, q.Cy, c)); }
        void Skip(float cx, float cy, int way, Color c) { d.Triangles([(cx - way * 8, cy - 9, c), (cx - way * 8, cy + 9, c), (cx + way * 5, cy, c)]); d.Fill(cx + way * 6.5f - 1.5f, cy - 9, 3, 18, c); }
        if (Tool("show:back", part > 0 || Done, (cx, cy, c) => Skip(cx, cy, -1, c))) app.Then(Before);
        if (Tool("show:pause", true, (cx, cy, c) => { if (paused || Done) d.Triangles([(cx - 7, cy - 10, c), (cx - 7, cy + 10, c), (cx + 10, cy, c)]); else { d.Fill(cx - 8, cy - 9, 5.5f, 18, c); d.Fill(cx + 2.5f, cy - 9, 5.5f, 18, c); } })) Toggle();
        if (Tool("show:next", part < Show.Parts.Length - 1, (cx, cy, c) => Skip(cx, cy, 1, c))) app.Then(After);
        app.Speaker(new(x, 26, 44, 40));
        x += 52;
        if (Tool("show:close", true, (cx, cy, c) => { for (float k = -8; k < 8; k++) { d.Fill(cx + k - 1.5f, cy + k, 4, 1.3f, c); d.Fill(cx - k - 1.5f, cy + k, 4, 1.3f, c); } })) app.Then(Close);
    }
    void Before() => Go(Done ? Show.Parts.Length - 1 : part - 1);
    void After() { if (part < Show.Parts.Length - 1) Go(part + 1); }
    void Toggle() {
        if (Done) { app.Then(Again); return; }
        paused = !paused;
        if (paused) { stopped = ui.Now; LetGo(); return; }
        double gone = ui.Now - stopped;
        (spoke, read, due) = (spoke + gone, read + gone, null);
        lookAt = ui.Now + 250;
    }
    bool Keys() {
        if (!ui.Active) return false; // the sound panel, or a question of the table
        bool yours = Yours;
        if (ui.Pressed(Key.Esc)) app.Then(Close);
        if (ui.Pressed(Key.Start)) Toggle();
        if (yours) return true;
        if (!Done) {
            if (ui.Pressed(Key.Space)) Toggle();
            if (ui.Pressed(Key.Left) && part > 0) app.Then(Before);
            if (ui.Pressed(Key.Right)) app.Then(After);
        }
        if (ui.Pressed(Cmd.Sound)) app.Sound.Toggle();
        if (ui.Pressed(Cmd.FullScreen)) app.ToggleFull();
        if (ui.Pressed(Cmd.Calm)) app.Calm = !app.Calm;
        ui.First(Done ? Doors()[0].Id : "show:pause");
        return false;
    }
    /// <summary>How far it is, along the lower edge: a piece for everything he says.</summary>
    void Line() {
        int n = Show.Parts.Length;
        const float gap = 3;
        float side = page ? 0 : 16, w = (d.W - 2 * side - (n - 1) * gap) / n, y = d.H - side - 7; // within the frame of the table
        Color still = new(20, 14, 24, 140);
        for (int i = 0; i < n; i++) {
            float x = side + i * (w + gap), full = i < part || Done ? w : i == part && said is not null ? w * (float)Math.Clamp(((paused ? stopped : ui.Now) - spoke) / Math.Max(1, read - spoke), .08, 1) : 0;
            d.Fill(x, y, w, 7, still);
            if (full > 0) d.Fill(x, y, full, 7, Gold);
        }
    }

    // ---- where to go from here ------------------------------------------------------------------------
    /// <summary>The buttons at the end: to the lesson that teaches the same, to the game itself, once more, and back.</summary>
    (string Id, string Label, Action Go, bool Gold)[] Doors() {
        var lesson = mine ? null : Showcases.LessonOf(Show.Id);
        var all = new List<(string, string, Action, bool)>();
        if (lesson is not null) all.Add(("show:try", "Try it yourself", () => Tutor.Start(app, lesson, Close), true));
        if (play is not null) all.Add(("show:play", Show.Id switch { "round" => "Play a short game", "story" => "To the bosses", "road" => "Set out", _ => "Play it" }, play, lesson is null));
        all.Add(("show:again", mine ? "Play it again" : "Watch again", Again, all.Count == 0));
        all.Add(("show:end", "Close", Close, false));
        return [.. all];
    }
    /// <summary>In the Jester's row, beside the results.</summary>
    public void Ends(Flow f) {
        var doors = Doors();
        for (int i = 0; i < doors.Length; i++) {
            var (id, label, go, gold) = doors[i];
            if (i == 2 && doors.Length == 4) f.Break(); // two and two
            float w = ui.Wide(label, 19);
            f.Add(w, 43, (x, y) => { using var _ = Above(); if (ui.Button(id, new(x, y, w, 39), label, gold ? Look.Gold : Look.Wood, size: 19)) app.Then(go); });
        }
    }

    // ---- the hand -------------------------------------------------------------------------------------
    /// <summary>It looks for its button, goes there and presses it, until that has done something.</summary>
    double lookAt, goAt, downAt = -1;
    string? target;
    (float X, float Y)? hand;
    (float X, float Y) from;
    float seen;
    const double GoMs = 550, PressAt = 1150, DownMs = 170;
    void LetGo() => (target, downAt) = (null, -1);
    /// <summary>It is pressing now, for the test robot.</summary>
    public bool Presses => downAt >= 0;
    /// <summary>And what you are to press, if you are the hand.</summary>
    public string? Wanted { get; private set; }
    public bool Mine => Yours;
    void Hand(string[] find) {
        double now = ui.Now;
        if (hand is null) { hand = from = (d.W * .7f, d.H + 40); seen = 0; }
        if (pressing && !paused && now >= lookAt) {
            var id = find.FirstOrDefault(i => ui.Where(i) is not null);
            if (id != target && downAt < 0) (target, goAt, from) = (id, now, hand.Value);
            if (target is not null && downAt < 0 && now >= goAt + PressAt) downAt = now;
            if (downAt >= 0 && now >= downAt + DownMs) { ui.Press(target!); LetGo(); lookAt = now + 450; }
        }
        var goal = target is null ? null : ui.Where(target);
        if (goal is { } b) {
            // Its finger lies on the button, and on a card near the upper edge, where it covers nothing.
            float t = d.Calm ? 1 : (float)Math.Clamp((now - goAt) / GoMs, 0, 1), e = 1 - MathF.Pow(1 - t, 3), x = b.Cx, y = b.Y + Math.Min(b.H * .6f, 90);
            hand = (from.X + (x - from.X) * e, from.Y + (y - from.Y) * e);
            if (Beat is Beat.Take or Beat.Use) Coaching.Point(app, b.Grow(-3));
        }
        bool there = pressing && !paused && (target is not null || now < lookAt);
        seen = d.Calm ? there ? 1 : 0 : Math.Clamp(seen + (there ? 1 : -1) * (float)(now - drawnAt) / 250, 0, 1);
        drawnAt = now;
        if (seen <= 0) return;
        if (!known) {
            // One picture more, painted from the letters of the web version.
            known = true;
            Art.Add("hand", Guide.Paint(Showcases.Hand.Rows, Showcases.Hand.Colours.ToDictionary(c => c.Key, c => (Color)c.Value)));
        }
        bool down = downAt >= 0;
        var h = new Box(hand.Value.X - 14, hand.Value.Y - 4, 60, 60);
        if (down) h = new(h.X + 2 + 60 * .12f * .25f, h.Y + 5 + 60 * .12f * .05f, 60 * .88f, 60 * .88f);
        d.Put("hand", h with { Y = h.Y + 4 }, .35 * seen, Black);
        d.Put("hand", h, seen);
    }
    double drawnAt;
    static bool known;
}

public sealed partial class Table {
    /// <summary>In an example somebody else moves as it says.</summary>
    public void Theirs(int seat, Move m) { if (road is null) Do(seat, m); else Walk(road.At.Theirs(seat, m)); }
    /// <summary>An example can go on where a trick has just been won: it still lies there while he talks about it.</summary>
    void Lie() {
        if (g.Phase != Phase.Playing || g.Table.Count > 0 || g.Tricks.Count == 0) return;
        var t = g.Tricks[^1];
        foreach (var p in t.Cards) trick.Add(new(p.Seat, p.Card, now - 1e6, 0, 0, 0));
        best = t.Cards.First(p => p.Seat == t.Winner).Card;
        done = new(t.Winner, Words.WhyWon(t.Cards, g.Trump.Suit), now, now + 900, now + 900 + (app.Calm ? 0 : SweepMs));
    }
}
