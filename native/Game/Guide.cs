// How to play (howto.tsx, D-171): nothing to study. The game in three pictures, and then two ways into everything there is:
// watch it (the examples that play by themselves, Watch.cs) or play it (the lessons with the Jester, Tutor.cs). The browser has
// it all on one long page; here it is three, so that nobody has to scroll. The words and the signs of the modes are the web
// version's (data/guide.json, made by tools/share.mjs).
using System.Text.Json;

namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed class Guide : Page {
    /// <summary>What one looks up in the middle of a game. The other places: "start", "modes", or a mode by its name.</summary>
    public const string Glance = "glance";
    /// <summary>A way to play: its sign, its name, what it is, and the lesson that teaches it.</summary>
    public sealed record Way(string Id, string Lesson, string Name, string Line);
    /// <summary>A column of the card at the end: a heading, then lists, tables and sentences.</summary>
    sealed record Column(string Title, JsonElement[] Blocks);

    static readonly Lazy<JsonElement> text = new(() => {
        var all = JsonDocument.Parse(Art.Resource("guide.json")).RootElement;
        // The signs are painted from the letters of the web version, one picture for each.
        var colours = all.GetProperty("colours").EnumerateObject().ToDictionary(c => c.Name[0], c => (Color)c.Value.GetString()!);
        foreach (var s in all.GetProperty("signs").EnumerateObject()) Art.Add($"sign/{s.Name}", Paint(Strings(s.Value), colours));
        return all;
    });
    /// <summary>A picture from lines of letters, with a colour for each letter.</summary>
    public static Pixels Paint(string[] rows, IReadOnlyDictionary<char, Color> colours) => new(rows[0].Length, rows.Length, [.. rows.SelectMany(r => r).Select(c => colours.TryGetValue(c, out var q) ? q.R | q.G << 8 | q.B << 16 | 255 << 24 : 0)]);
    /// <summary>The sign of a mode, also of those that have no tile here.</summary>
    public static void Sign(Draw d, string id, Box b) { _ = text.Value; d.Put($"sign/{id}", b); }
    static string Str(JsonElement e, string n) => e.GetProperty(n).GetString()!;
    static string[] Strings(JsonElement e) => [.. e.EnumerateArray().Select(x => x.GetString()!)];
    static Way[] Ways_(string part) => [.. text.Value.GetProperty(part).GetProperty("tiles").EnumerateArray().Select(t => new Way(Str(t, "id"), Str(t, "lesson"), Str(t, "name"), Str(t, "line")))];
    static readonly Lazy<Way[]> modes = new(() => Ways_("modes")), bosses = new(() => Ways_("bosses"));
    /// <summary>An additional mode as every page shows it: one name each, and what it is in one or two sentences.</summary>
    public static Way Mode(string id) => modes.Value.First(w => w.Id == id);

    readonly Action back;
    /// <summary>Nothing else is waiting: an example may lead to the game itself.</summary>
    readonly bool leads;
    readonly HashSet<string> done;
    int page;
    /// <summary>What the keyboard begins at: what was pressed for a lesson or an example, when one comes back from it.</summary>
    string? first;
    protected override float Full => RoadPage.Broad(D);

    /// <summary>`back`: to where it was opened. `at`: "start", "modes", a mode, "bosses", or "glance".</summary>
    public Guide(App app, Action back, string at = "start", bool leads = false) : base(app) {
        (this.back, this.leads, done) = (back, leads, [.. app.Save.Lessons()]);
        page = at switch { "start" => 0, Glance => 2, _ => 1 };
        if (modes.Value.Concat(bosses.Value).Any(w => w.Id == at)) first = $"watch:{at}";
    }
    /// <summary>Back from the table: the same page, with what was finished ticked off.</summary>
    void Return(string pressed) => App.Go(new Guide(App, back, page switch { 0 => "start", 1 => "modes", _ => Glance }, leads) { first = pressed });
    void Learn(string id, string pressed) => Then = () => Tutor.Start(App, id, () => Return(pressed));
    void Watch_(string id) => Then = () => Watch.Open(App, id, () => Return($"watch:{id}"), leads);

    protected override void Inside() {
        var all = text.Value;
        D.Text(Str(all, "title"), Back(back), Top + 22, 40, Ink);
        // The bosses stand below the modes, on the same page.
        var places = Strings(all.GetProperty("places"));
        float right = X + Full;
        for (int i = 2; i >= 0; i--) {
            int to = i;
            var name = places[i == 2 ? 3 : i];
            float w = Ui.Wide(name, 19);
            right -= w;
            bool on = page == i;
            if (Ui.Button($"page:{i}", new(right, Top, w, 40), on ? "" : name, Desktop.Look.Paper, size: 19, inside: !on ? null : (b, _) => { D.Fill(b.Grow(-3), "#24549c"); D.Text(name, b.Cx, b.Cy, 19, "#fff8e6", .5f); }) && !on) { (page, first) = (to, null); App.Sound.Play("page"); }
            right -= 9;
        }
        float y = Top + 60, end = Bottom;
        if (page == 0) Game(all, y, end); else if (page == 1) Modes(all, y, end); else Card_(all.GetProperty("glance"), y, end);
        Ui.First(first ?? (page == 0 ? "watch:round" : page == 1 ? $"watch:{modes.Value[0].Id}" : "back"), atOnce: false);
    }

    // ---- the game ---------------------------------------------------------------------------------------
    /// <summary>The game in three pictures, the two doors, and the lessons one by one.</summary>
    void Game(JsonElement all, float y, float end) {
        const float gap = 14;
        var steps = Strings(all.GetProperty("steps"));
        bool other = Theme.Worn != Theme.Old;
        float w = (Full - 2 * gap) / 3, words = steps.Max(s => D.Height(s, 21, w - 36, 1.15f)) + 24, picture = Math.Min(150, end - y - words - 296 - (other ? 28 : 0));
        for (int i = 0; i < 3; i++) {
            var b = new Box(X + i * (w + gap), y, w, picture + words);
            D.Sheet(b, Light);
            var stage = new Box(b.X + 3, b.Y + 3, b.W - 6, picture);
            D.Fill(stage, "#241c33");
            D.Fill(stage with { Y = stage.B - 29, H = 29 }, Ink);
            D.Fill(stage with { Y = stage.B - 26, H = 26 }, "#1c2b23");
            D.Fill(stage with { Y = stage.B, H = 3 }, Ink);
            Picture(i, stage);
            D.Para(steps[i], b.X + 18, stage.B + 13, w - 36, 21, Ink, 1.15f);
        }
        y += picture + words + 18;
        var ids = Lessons.Base.Select(l => l.Id).ToArray();
        int next = Array.FindIndex(ids, id => !done.Contains(id));
        var play = all.GetProperty("play");
        Door("watch:round", new(X, y, (Full - gap) / 2, 60), Str(all, "watch"), Desktop.Look.Paper, true, () => Watch_("round"));
        Door("learn", new(X + (Full + gap) / 2, y, (Full - gap) / 2, 60), next == 0 && !ids.Any(done.Contains) ? Str(play, "first") : next < 0 ? Str(play, "again") : Str(play, "on").Replace("{n}", $"{next + 1}"), Desktop.Look.Gold, false, () => Learn(ids[Math.Max(0, next)], "learn"));
        y += 78;
        if (other) { D.Para(Str(all, "clothes").Replace("<wizard>", Art.Name(Card.Wizard(1))).Replace("<jester>", Art.Name(Card.Jester(1))), X, y - 4, Full, 17, Muted, 1.1f); y += 28; }
        var titles = Strings(all.GetProperty("lessons"));
        List(titles[0], Lessons.Base, next, true);
        List(titles[1], Lessons.Tricks, -1, false);

        void List(string title, IReadOnlyList<Lesson> list, int here, bool numbered) {
            D.Text(title, X, y + 12, 22, Ink);
            y += 32;
            float g = 9, one = (Full - (list.Count - 1) * g) / list.Count;
            for (int i = 0; i < list.Count; i++) {
                var l = list[i];
                int n = i + 1;
                bool over = done.Contains(l.Id);
                if (Ui.Button($"lesson:{l.Id}", new(X + i * (one + g), y, one, 54), "", Desktop.Look.Paper, inside: (b, _) => {
                    if (i == here) D.Fill(b.Grow(-3), "#f6dc95");
                    float x = b.X + 11, room = b.R - 9 - (over ? 24 : 0) - x;
                    if (numbered) { D.Fill(x, b.Cy - 12, 24, 24, "#23304a"); D.Text($"{n}", x + 12, b.Cy, 17, Gold, .5f); x += 32; room -= 32; }
                    var name = Theme.Say(l.Title);
                    float size = numbered ? 16.5f : 19;
                    while (size > 13 && D.Height(name, size, room, 1.05f) > 40) size -= .5f;
                    D.Para(name, x, b.Cy - D.Height(name, size, room, 1.05f) / 2, room, size, Ink, 1.05f);
                    if (over) Tick(b.R - 27, b.Cy);
                })) Learn(l.Id, $"lesson:{l.Id}");
            }
            y += 66;
        }
    }
    /// <summary>Your bid; the best card; the points.</summary>
    void Picture(int which, Box b) {
        float z = Math.Min(b.H * .84f / CardH, (b.W - 130) / 3 / CardW), w = CardW * z;
        void Lay(Card c, float x, float size = 1) => D.Card(c, x, b.Cy, z * size);
        if (which == 0) {
            float x = b.Cx - 1.5f * w - 12;
            Lay(Card.Number(Suit.Clubs, 2), x); Lay(Card.Wizard(1), x + w + 8); Lay(Card.Number(Suit.Spades, 9), x + 2 * w + 16);
            var q = Box.Mid(x + 3 * w + 26, b.Cy, 56, 52);
            D.Sheet(q.Grow(3), "#ffe27a", 0, 4);
            D.Sheet(q, Gold, 3, 0);
            D.Text("1", q.Cx, q.Cy, 32, Ink, .5f);
        } else if (which == 1) {
            Lay(Card.Number(Suit.Hearts, 13), b.Cx - w * 1.2f, .88f); Lay(Card.Number(Suit.Hearts, 7), b.Cx + w * 1.2f, .88f);
            D.Fill(Box.Mid(b.Cx, b.Cy, w + 10, CardH * z + 10), Gold);
            Lay(Card.Wizard(1), b.Cx);
        } else foreach (var (label, size, dx, c) in ((string, float, float, Color)[])[("+30", 38, -56, Green), ("−10", 28, 58, Red)]) {
            var q = Box.Mid(b.Cx + dx, b.Cy, D.Width(label, size) + 32, size * 1.55f);
            D.Sheet(q, Light);
            D.Text(label, q.Cx, q.Cy, size, c, .5f);
        }
    }
    /// <summary>One of the two ways in: to look at, or to play.</summary>
    void Door(string id, Box b, string label, Desktop.Look look, bool watch, Action go) {
        if (Ui.Button(id, b, "", look, inside: (q, c) => {
            float w = D.Width(label, 26), x = q.Cx - (w + 32) / 2;
            if (watch) D.Triangles([(x, q.Cy - 11, c), (x, q.Cy + 11, c), (x + 17, q.Cy, c)]); else Playing(x, q.Cy, 20, c);
            D.Text(label, x + 32, q.Cy, 26, c);
        })) go();
    }
    /// <summary>A small card with two pips: something to play.</summary>
    void Playing(float x, float cy, float h, Color c) {
        float k = h / 12;
        D.Fill(x, cy - h / 2, 8 * k, h, c);
        D.Fill(x + 2 * k, cy - 4 * k, 2 * k, 2 * k, Light); D.Fill(x + 4 * k, cy + 2 * k, 2 * k, 2 * k, Light);
    }
    void Tick(float x, float cy) { for (int i = 0; i < 9; i++) D.Fill(x + i * 1.8f, cy + (i < 3 ? i * 2 : 4 - (i - 3) * 2) - 2, 3, 5, Green); }

    // ---- the modes and the bosses -------------------------------------------------------------------------
    void Modes(JsonElement all, float y, float end) {
        var m = all.GetProperty("modes");
        float at = D.Text(Str(m, "title"), X, y + 14, 28, Ink);
        D.Text(Str(m, "lead"), X + at + 18, y + 16, D.Fit(Str(m, "lead"), Full - at - 18, 18), Muted);
        y += 36;
        const float gap = 13;
        // Nine of them, in three rows: low ones, with the two doors on the right.
        int rows = (modes.Value.Length + 2) / 3;
        float w = (Full - 2 * gap) / 3, low = 104, h = Math.Min(low, (end - y - rows * gap - 44 - low) / rows);
        for (int i = 0; i < modes.Value.Length; i++) Tile(modes.Value[i], new(X + i % 3 * (w + gap), y + i / 3 * (h + gap), w, h));
        y += rows * (h + gap) + 4;
        D.Text(Str(all.GetProperty("bosses"), "title"), X, y + 14, 28, Ink);
        y += 36;
        w = (Full - gap) / 2;
        for (int i = 0; i < 2; i++) Tile(bosses.Value[i], new(X + i * (w + gap), y, w, low));
    }
    /// <summary>A way to play: its sign, its name, what it is, and the two doors beside it.</summary>
    void Tile(Way way, Box b) {
        D.Sheet(b, Light);
        float door = 96, x = b.X + 12, top = b.Y + 9;
        D.Put($"sign/{way.Id}", new(x, top, 38, 38));
        bool over = done.Contains(way.Lesson);
        float room = b.R - x - 47 - (over ? 32 : 18) - door - 12, size = D.Fit(way.Name, room, 22, 14);
        float nw = D.Text(way.Name, x + 47, top + 19, size, Ink);
        if (over) Tick(x + 47 + nw + 9, top + 19);
        var line = Theme.Say(way.Line);
        float wide = b.W - 24 - door - 10, tall = b.B - top - 41 - 4, words = 17.5f;
        while (words > 13 && D.Height(line, words, wide, 1.12f) > tall) words -= .5f;
        D.Para(line, x, top + 42, wide, words, Ink, 1.12f);
        var (first, second) = (new Box(b.R - 12 - door, b.Y + 9, door, 36), new Box(b.R - 12 - door, b.Y + 53, door, 36));
        if (Watch.Button(App, $"watch:{way.Id}", first)) Watch_(way.Id);
        // (The Road is learned in its own example: only if that one can be played.)
        if ((way.Id != "road" || Showcases.Yours == way.Id) && Ui.Button($"play:{way.Id}", second, "", Desktop.Look.Paper, inside: (q, c) => { float at = q.Cx - (D.Width("Play", 18) + 18) / 2; Playing(at, q.Cy, 15, c); D.Text("Play", at + 18, q.Cy, 18, c); })) Learn(way.Lesson, $"play:{way.Id}");
    }

    // ---- at a glance --------------------------------------------------------------------------------------
    /// <summary>What one looks up in the middle of a game, on one card.</summary>
    void Card_(JsonElement g, float y, float end) {
        D.Text(Str(g, "title"), X, y + 14, 28, Ink);
        y += 40;
        Column[] all = [.. g.GetProperty("columns").EnumerateArray().Select(c => new Column(Str(c, "title"), [.. c.GetProperty("blocks").EnumerateArray()]))];
        float w = Full / all.Length, high = all.Max(c => Column_(c, 0, 0, w, false));
        var b = new Box(X, y, Full, high);
        D.Sheet(b, Light, 3, 4);
        for (int i = 0; i < all.Length; i++) {
            if (i > 0) D.Fill(X + i * w, y + 14, 2, high - 28, Edge);
            Column_(all[i], X + i * w, y, w, true);
        }
    }
    float Column_(Column c, float x, float y, float w, bool show) {
        const float size = 22, line = 1.18f, pad = 22;
        float from = y, room = w - 2 * pad;
        x += pad;
        y += 20;
        if (show) D.Text(c.Title, x, y + 14, 26, Crimson);
        y += 40;
        foreach (var b in c.Blocks) {
            if (b.TryGetProperty("list", out var list)) {
                bool numbered = b.TryGetProperty("numbered", out _);
                int n = 0;
                foreach (var point in Strings(list).Select(Theme.Say)) {
                    n++;
                    if (show) { if (numbered) D.Text($"{n}.", x, y + size * line / 2, size, Crimson); else D.Fill(x + 3, y + size * line / 2 - 3, 7, 7, Crimson); D.Para(point, x + 28, y, room - 28, size, Ink, line); }
                    y += D.Height(point, size, room - 28, line) + 7;
                }
            } else if (b.TryGetProperty("table", out var rows)) {
                string[][] cells = [.. rows.EnumerateArray().Select(Strings)];
                float col = room / cells[0].Length;
                for (int r = 0; r < cells.Length; r++) {
                    if (show) for (int k = 0; k < cells[r].Length; k++) D.Para(cells[r][k], x + k * col, y + 4, col, r == 0 ? 19 : size, r == 0 ? Muted : Ink, line, .5f);
                    y += 34;
                    if (show && r < cells.Length - 1) D.Fill(x, y - 2, room, r == 0 ? 2 : 1.5f, r == 0 ? Ink : Edge);
                }
                y += 6;
            } else {
                var p = Theme.Say(Str(b, "p"));
                bool quiet = b.TryGetProperty("quiet", out _);
                if (show) D.Para(p, x, y + 4, room, 20, quiet ? Muted : Ink, line);
                y += D.Height(p, 20, room, line) + 12;
            }
        }
        return y - from + 12;
    }

    /// <summary>What the Jester says to somebody new, and the two answers.</summary>
    public static (string Says, string Learn, string Skip, string Note) Welcome { get {
        var w = text.Value.GetProperty("welcome");
        return (Str(w, "says"), Str(w, "learn"), Str(w, "skip"), Str(w, "note"));
    } }
}
