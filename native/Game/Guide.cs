// How to play (rules.tsx, D-093): one long page to scroll through, the lessons first, then the rules, then the additional
// modes, and a list at the side that leads to every chapter. The words are the web version's (data/guide.json, made by
// tools/share.mjs); here is how a paragraph, a table or an example looks.
using System.Text.Json;

namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed class Guide : Page {
    /// <summary>A part of a page, drawn (or, without `show`, only measured) from (x, y) on, w wide. Returns its height.</summary>
    delegate float Block(float x, float y, float w, bool show);
    /// <summary>What the list leads to. The heading of a part is a chunk without a place in the list.</summary>
    sealed record Chunk(string? Id, string Name, int Number, Block[] Blocks) { public float Top, H; }

    readonly List<Chunk> chunks = [];
    /// <summary>The list: its headings, and which chunk each line leads to.</summary>
    readonly List<(string Title, Chunk[] Items)> groups = [];
    readonly Chunk[] places;
    readonly Action back;
    readonly List<string> done;
    readonly string start;
    /// <summary>All buttons on the long page, in its own measure (from its top), for the keyboard.</summary>
    readonly List<(string Id, Box B)> stops = [];
    Box view;
    float pos, want, tall;
    (float K, float W, float H) made;
    /// <summary>The chapter that was asked for: near the end it can't come to the top.</summary>
    Chunk? picked;
    /// <summary>The keyboard is on the long page, not in the list.</summary>
    bool reading;

    const float Size = 20, Line = 1.24f, Step = 90;
    public bool Teaches => true;
    protected override float Breadth => Math.Min(D.W - 180, 1240);

    /// <summary>`back`: to where it was opened. `at`: the chapter it opens at.</summary>
    public Guide(App app, Action back, string at = Tutorial) : base(app) {
        (this.back, start, done) = (back, at, app.Save.Lessons());
        var guide = text.Value.RootElement;
        // The lessons first.
        var first = new Chunk(Tutorial, "Seven lessons", 0, [Title(Str(guide, "title"), 44), Words(Str(guide, "lessons"), quiet: false), Begin(), LessonList(Named(Lessons.Base), Tutorial)]);
        chunks.Add(first);
        groups.Add(("Tutorial", [first]));
        foreach (var part in guide.GetProperty("parts").EnumerateArray()) {
            bool modes = groups.Count == 2;
            chunks.Add(new(null, "", 0, [Title(Str(part, "title"), 36, line: true), Words(Str(part, "lead"), quiet: false), .. modes ? [LessonList([.. Named(Lessons.Modes), .. SealedLessons.All.Select(l => (l.Id, l.Title, l.About, (string?)SealedSetup.Chapter))], null)] : Theme.Worn != Theme.Old ? [Words(Other(), quiet: true)] : (Block[])[]]));
            var items = part.GetProperty("chapters").EnumerateArray().Select((c, i) => new Chunk(Str(c, "id"), Str(c, "name"), i + 1,
                [Head(Str(c, "id"), i + 1, Str(c, "title"), [.. c.GetProperty("lessons").EnumerateArray().Select(l => l.GetString()!)]), .. c.GetProperty("blocks").EnumerateArray().Select(Read)])).ToArray();
            chunks.AddRange(items);
            groups.Add((Str(part, "title"), items));
        }
        places = [.. groups.SelectMany(g => g.Items)];
    }
    const string Tutorial = "tutorial";
    /// <summary>In another theme: whom the two special cards show there (.look-note in rules.tsx).</summary>
    static string Other() => $"The rules are explained with the cards of {Theme.All[0].Name}. In your theme the Sorcerer (Z) is the {{b {Art.Worn.Figures["wizard"].Name}}} and the Jester (N) is the {{b {Art.Worn.Figures["jester"].Name}}}.";
    static readonly Lazy<JsonDocument> text = new(() => JsonDocument.Parse(Art.Resource("guide.json")));
    static string Str(JsonElement e, string n) => e.GetProperty(n).GetString()!;
    static string? Maybe(JsonElement e, string n) => e.TryGetProperty(n, out var v) ? v.GetString() : null;
    static int? Num(JsonElement e, string n) => e.TryGetProperty(n, out var v) ? v.GetInt32() : null;
    static bool On(JsonElement e, string n) => e.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.True;
    static string[] Strings(JsonElement e) => [.. e.EnumerateArray().Select(x => x.GetString()!)];

    // ---- the page -------------------------------------------------------------------------------------
    protected override void Inside() {
        float left = D.W / 2 - Breadth / 2 + 28, right = D.W / 2 + Breadth / 2 - 24;
        const float list = 252;
        view = new(left + list + 30, 58, right - left - list - 58, D.H - 116);
        if (made != (D.K, view.W, view.H)) Measure();
        Keys();
        float far = Math.Max(0, tall - view.H);
        if (Ui.Active && Ui.Rolled != 0) Scroll(want - Ui.Rolled * Step);
        want = Math.Clamp(want, 0, far);
        pos = Math.Abs(want - pos) < .5f ? want : pos + (want - pos) * (1 - MathF.Exp(-(float)Ms / 70));

        D.Clip(view);
        Ui.Window = view;
        foreach (var c in chunks) {
            if (c.Top + c.H < pos || c.Top > pos + view.H) continue;
            float y = view.Y - pos + c.Top;
            foreach (var b in c.Blocks) y += b(view.X, y, view.W, true);
        }
        Ui.Window = null;
        D.Unclip();
        var bar = new Box(view.R + 10, view.Y, 14, view.H);
        if (far > 0 && Ui.Scrollbar("scroll", bar, pos, view.H, tall, reading && Ui.Keyboard) is { } to) { Scroll(to); pos = want; }

        Chapters(new(left, 58, list, view.H));
        D.Fill(left + list + 13, view.Y, 2, view.H, Edge);
        if (Ui.Clicked) reading = false;
    }
    Chunk Here => picked ?? (tall > view.H && pos >= tall - view.H - 1 ? places[^1] : null) ?? places.LastOrDefault(c => c.Top <= pos + 110) ?? places[0];
    void Scroll(float to) { want = Math.Clamp(to, 0, Math.Max(0, tall - view.H)); picked = null; }
    void Jump(Chunk c) { Scroll(c == places[0] ? 0 : c.Top); picked = c; }
    /// <summary>Where everything is; again when the window changes. The chapter that is being read stays where it is.</summary>
    void Measure() {
        var (here, into) = made.K == 0 ? (places.FirstOrDefault(p => p.Id == start) ?? places[0], 0) : (Here, pos - Here.Top);
        stops.Clear();
        float y = 0;
        foreach (var c in chunks) {
            float top = y;
            foreach (var b in c.Blocks) y += b(view.X, view.Y + y, view.W, false);
            (c.Top, c.H) = (top, y - top);
        }
        tall = y;
        Jump(here);
        if (into != 0) Scroll(here.Top + Math.Min(into, here.H));
        pos = want;
        made = (D.K, view.W, view.H);
    }

    void Chapters(Box b) {
        var here = Here;
        // As high as there is room for.
        float foot = 56, h = Math.Min(30, (b.H - foot) / (places.Length + groups.Count * 1.25f)), y = b.Y, size = Math.Min(19, h * .78f);
        foreach (var (title, items) in groups) {
            D.Text(title, b.X + 4, y + h * .7f, size + 2, Crimson);
            y += h * 1.25f;
            foreach (var c in items) {
                var line = new Box(b.X, y, b.W, h);
                var id = $"go:{c.Id}";
                bool hit = Ui.Hit(id, line);
                if (c == here) { D.Fill(line, Ink); D.Fill(line.Grow(-2), Gold); } else if (Ui.Hover(id)) D.Fill(line, Light);
                if (c.Number > 0) D.Text($"{c.Number}", b.X + 30, line.Cy, size, c == here ? Ink : Muted, 1);
                D.Text(c.Name, b.X + (c.Number > 0 ? 40 : 14), line.Cy, D.Fit(c.Name, b.W - 48, size), Ink);
                Ui.Mark(id, line.Grow(-3));
                if (hit) { Jump(c); if (Ui.Keyboard) Into(); }
                y += h;
            }
        }
        Press("back", new(b.X, b.B - 44, b.W, 44), "Back", back, Desktop.Look.Gold);
        if (Ui.Pressed(Key.Esc)) Then = back;
        if (!reading) Ui.First($"go:{here.Id}", atOnce: false);
    }

    // ---- the keyboard ---------------------------------------------------------------------------------
    // In the list the arrows go from chapter to chapter and the page follows; to the right lies the page itself, where they
    // scroll and stop at every button.
    void Keys() {
        if (!Ui.Active) return;
        if (Ui.Pressed(Key.PageDown)) Scroll(want + view.H - 60);
        if (Ui.Pressed(Key.PageUp)) Scroll(want - view.H + 60);
        if (Ui.Pressed(Key.Home)) Scroll(0);
        if (Ui.Pressed(Key.End)) Scroll(tall);
        if (!reading) {
            int i = Array.FindIndex(places, c => Ui.Focus == $"go:{c.Id}");
            if (i >= 0 && Ui.Pressed(Key.Down)) { if (i + 1 < places.Length) { Jump(places[i + 1]); Ui.Choose($"go:{places[i + 1].Id}"); } else Ui.Choose("back"); }
            if (i > 0 && Ui.Pressed(Key.Up)) { Jump(places[i - 1]); Ui.Choose($"go:{places[i - 1].Id}"); }
            if ((i >= 0 || Ui.Focus == "back") && Ui.Pressed(Key.Right)) Into();
            return;
        }
        if (Ui.Pressed(Key.Down)) Walk(1);
        if (Ui.Pressed(Key.Up)) Walk(-1);
        if (Ui.Pressed(Key.Right)) Aside(1);
        if (Ui.Pressed(Key.Left)) Aside(-1);
        if (!Ui.Chosen && (Ui.Pressed(Key.Space) | Ui.Pressed(Key.Enter))) Scroll(want + view.H - 60);
    }
    bool InView(Box b) => b.Y >= want - 1 && b.B <= want + view.H + 1;
    /// <summary>From the list to the first button of the chapter that can be seen, or only to its words.</summary>
    void Into() {
        reading = true;
        Ui.Choose(stops.FirstOrDefault(s => InView(s.B) && s.B.Y >= Here.Top - 1 && s.B.B <= Here.Top + Here.H + 1).Id);
    }
    void Walk(int way) {
        var at = stops.FirstOrDefault(s => s.Id == Ui.Focus && InView(s.B));
        var all = stops.Where(s => at.Id is not null ? (s.B.Y - at.B.Y) * way > 5 : way > 0 ? s.B.Y >= want : s.B.B <= want + view.H);
        var next = all.OrderBy(s => s.B.Y * way * 100 + Math.Abs(s.B.X - at.B.X)).FirstOrDefault();
        if (next.Id is not null && (way > 0 ? next.B.B + 20 <= want + view.H + Step : next.B.Y - 20 >= want - Step)) {
            Ui.Choose(next.Id);
            Scroll(Math.Min(Math.Max(want, next.B.B + 20 - view.H), next.B.Y - 20));
            return;
        }
        Scroll(want + way * Step);
        if (at.Id is null || !InView(at.B)) Ui.Choose(null);
    }
    void Aside(int way) {
        var at = stops.FirstOrDefault(s => s.Id == Ui.Focus);
        var next = at.Id is null ? default : stops.Where(s => Math.Abs(s.B.Y - at.B.Y) < 5 && (s.B.X - at.B.X) * way > 5).OrderBy(s => Math.Abs(s.B.X - at.B.X)).FirstOrDefault();
        if (next.Id is not null) Ui.Choose(next.Id);
        else if (way < 0) { reading = false; Ui.Choose($"go:{Here.Id}"); }
    }
    /// <summary>A button on the long page.</summary>
    void Stop(string id, Box b, bool show, Action go, Desktop.Look look, Action<Box, Color> inside) {
        if (!show) { stops.Add((id, b with { X = b.X - view.X, Y = b.Y - view.Y })); return; }
        if (Ui.Button(id, b, "", look, inside: inside)) Then = go;
    }

    // ---- lessons --------------------------------------------------------------------------------------
    /// <summary>To the table; it comes back to the chapter it was started from.</summary>
    void Learn(string lesson, string from) => Desktop.Tutor.Start(App, lesson, () => App.Go(new Guide(App, back, from)));
    Block Begin() => (x, y, w, show) => {
        int next = 0;
        while (next < Lessons.Base.Count && done.Contains(Lessons.Base[next].Id)) next++;
        bool all = next == Lessons.Base.Count;
        var label = !Lessons.Base.Any(l => done.Contains(l.Id)) ? "Start the tutorial" : all ? "Play it again from the start" : $"Go on with lesson {next + 1}";
        float wide = Ui.Wide(label, 24);
        Stop("learn", new(x + 4, y + 6, wide, 52), show, () => Learn(Lessons.Base[all ? 0 : next].Id, Tutorial), Desktop.Look.Gold, (b, c) => D.Text(label, b.Cx, b.Cy, 24, c, .5f));
        if (show) D.Text(all ? "You know the game!" : "It takes about five minutes.", x + wide + 24, y + 32, 19, Muted);
        return 78;
    };
    /// <summary>One button for each lesson, in two columns. `from`: the chapter it comes back to; null: its own.</summary>
    static (string Id, string Title, string About, string? Mode)[] Named(IEnumerable<Lesson> all) => [.. all.Select(l => (l.Id, l.Title, l.About, l.Mode))];
    Block LessonList((string Id, string Title, string About, string? Mode)[] all, string? from) => (x, y, w, show) => {
        float col = (w - 8 - 14) / 2;
        const float h = 66;
        for (int i = 0; i < all.Length; i++) {
            var l = all[i];
            int n = i;
            bool over = done.Contains(l.Id);
            Stop($"lesson:{l.Id}", new(x + 4 + i % 2 * (col + 14), y + 4 + i / 2 * (h + 12), col, h), show, () => Learn(l.Id, from ?? l.Mode!), Desktop.Look.Paper, (b, _) => {
                var q = Box.Mid(b.X + 32, b.Cy, 32, 32);
                D.Sheet(q, over ? "#24549c" : Gold, 2, 0);
                if (over) Ui.Tickmark(Box.Mid(q.Cx, q.Cy, 22, 22)); else if (from is null) Triangle(q.Cx, q.Cy, Ink); else D.Text($"{n + 1}", q.Cx, q.Cy, 20, Ink, .5f);
                D.Text(l.Title, b.X + 62, b.Y + 22, 20, Ink);
                D.Text(l.About, b.X + 62, b.Y + 46, D.Fit(l.About, b.W - 72, 16), Muted);
            });
        }
        return (all.Length + 1) / 2 * (h + 12) + 14;
    };
    void Triangle(float cx, float cy, Color c) => D.Triangles([(cx - 5, cy - 8, c), (cx - 5, cy + 8, c), (cx + 8, cy, c)]);

    // ---- words ----------------------------------------------------------------------------------------
    Block Title(string title, float size, bool line = false) => (x, y, w, show) => {
        float top = line ? 26 : 0;
        if (show) { if (line) D.Fill(x, y + 8, w, 3, Edge); D.Text(title, x, y + top + size * .5f, size, Ink); }
        return top + size * 1.12f;
    };
    /// <summary>A chapter's number and name, and its lessons to try.</summary>
    Block Head(string id, int n, string title, string[] lessons) => (x, y, w, show) => {
        if (show) {
            D.Sheet(new(x, y + 20, 34, 34), Gold, 2, 0);
            D.Text($"{n}", x + 17, y + 37, 20, Ink, .5f);
            D.Text(title, x + 46, y + 37, 28, Ink);
        }
        float at = x + 46 + D.Width(title, 28) + 20;
        foreach (var l in lessons) {
            Stop($"try:{l}", new(at, y + 18, 104, 36), show, () => Learn(l, id), Desktop.Look.Wood, (b, c) => { Triangle(b.X + 20, b.Cy, c); D.Text("Try it", b.X + 36, b.Cy, 18, c); });
            at += 114;
        }
        return 66;
    };
    Block Words(string words, bool quiet) => (x, y, w, show) => (show ? D.Para(words, x, y, w - 6, quiet ? 18 : Size, quiet ? Muted : Ink, Line) : D.Height(words, quiet ? 18 : Size, w - 6, Line)) + 11;
    Block List(string[] points, bool numbered) => (x, y, w, show) => {
        float at = y;
        for (int i = 0; i < points.Length; i++) {
            if (show) {
                if (numbered) D.Text($"{i + 1}.", x + 30, at + Size * Line / 2, Size, Crimson, 1); else D.Fill(x + 18, at + Size * Line / 2 - 3, 7, 7, Crimson);
                D.Para(points[i], x + 38, at, w - 44, Size, Ink, Line);
            }
            at += D.Height(points[i], Size, w - 44, Line) + 5;
        }
        return at - y + 8;
    };
    Block Note(string words) => (x, y, w, show) => {
        float h = D.Height(words, Size, w - 50, Line) + 24;
        if (show) { D.Sheet(new(x, y + 2, w - 4, h), "#f6e3a6", 2, 0); D.Fill(x + 2, y + 4, 8, h - 4, Gold); D.Para(words, x + 26, y + 14, w - 50, Size, Ink, Line); }
        return h + 16;
    };
    Block Points(string[][] both) => (x, y, w, show) => {
        float col = (w - 18) / 2;
        if (show) for (int i = 0; i < 2; i++) {
            var b = new Box(x + i * (col + 14), y + 2, col, 72);
            D.Sheet(b, Light, 3, 0);
            D.Fill(b.X + 3, b.Y + 3, 8, b.H - 6, i == 0 ? Green : Red);
            D.Text(both[i][0], b.X + 26, b.Y + 23, 22, i == 0 ? Green : Red);
            D.Text(both[i][1], b.X + 26, b.Y + 50, D.Fit(both[i][1], b.W - 36, 19), Ink);
        }
        return 90;
    };
    Block Shortcuts() => (x, y, w, show) => {
        var rows = App.Shortcuts("Restart the battle, or a new game");
        if (show) for (int i = 0; i < rows.Length; i++) {
            float at = x + 10, cy = y + 16 + i * 32;
            foreach (var k in rows[i].Keys) at += Ui.Cap(k, at, cy) + 8;
            D.Text(rows[i].Does, x + 190, cy, 19, Ink);
        }
        return rows.Length * 32 + 12;
    };

    sealed record Cell(string Text, int Over);
    Block Table(Cell[][] rows, bool head, bool left) {
        int n = rows.Max(r => r.Sum(c => c.Over));
        const float pad = 14, size = 19;
        (float W, float[] Cols, float[] Rows) known = (0, [], []);
        float kept = 0;
        float Room(Cell c, int at, float[] cols) => cols[at..(at + c.Over)].Sum() - 2 * pad;
        void Lay(float w) {
            var cols = new float[n];
            foreach (var r in rows) for (int i = 0, at = 0; i < r.Length; at += r[i++].Over) if (r[i].Over == 1) cols[at] = Math.Max(cols[at], D.Width(Plain(r[i].Text), size) + 2 * pad + 2);
            foreach (var r in rows) for (int i = 0, at = 0; i < r.Length; at += r[i++].Over) {
                float more = D.Width(Plain(r[i].Text), size) + 2 * pad + 2 - cols[at..(at + r[i].Over)].Sum();
                if (more > 0) for (int k = 0; k < r[i].Over; k++) cols[at + k] += more / r[i].Over;
            }
            // Too wide: the widest give way and break their words into lines.
            if (cols.Sum() > w) {
                float share = w / n;
                for (int k = 0; k < n; k++) { var small = cols.Where(c => c <= share).ToArray(); share = (w - small.Sum()) / Math.Max(1, n - small.Length); }
                cols = [.. cols.Select(c => Math.Min(c, share))];
            }
            known = (w, cols, [.. rows.Select(r => { float h = 0; for (int i = 0, at = 0; i < r.Length; at += r[i++].Over) h = Math.Max(h, D.Height(r[i].Text, size, Room(r[i], at, cols), 1.18f)); return h + 14; })]);
            kept = D.K;
        }
        return (x, y, w, show) => {
            if (known.W != w - 8 || kept != D.K) Lay(w - 8);
            float wide = known.Cols.Sum(), high = known.Rows.Sum();
            if (show) {
                var all = new Box(x + 2, y + 4, wide, high);
                D.Fill(all.Grow(2), Ink);
                D.Fill(all, Light);
                float top = all.Y;
                for (int r = 0; r < rows.Length; r++) {
                    float h = known.Rows[r], at = all.X;
                    if (r == 0 && head) D.Fill(all.X, top, wide, h, "#e4cf9a");
                    if (r > 0) D.Fill(all.X, top, wide, r == 1 && head ? 2 : 1.5f, r == 1 && head ? Ink : Edge);
                    for (int i = 0, c = 0; i < rows[r].Length; c += rows[r][i++].Over) {
                        var cell = rows[r][i];
                        float room = Room(cell, c, known.Cols), tall = D.Height(cell.Text, size, room, 1.18f);
                        if (c > 0) D.Fill(at, top, 1.5f, h, Edge);
                        D.Para(cell.Text, at + pad, top + (h - tall) / 2, room, size, Ink, 1.18f, left || (i == 0 && cell.Over > 1) ? 0 : .5f);
                        at += room + 2 * pad;
                    }
                    top += h;
                }
            }
            return high + 24;
        };
    }

    // ---- examples -------------------------------------------------------------------------------------
    /// <summary>Something as it looks in the game: what is drawn round the middle (cx, cy), and how much room it takes when there is `most` of it.</summary>
    sealed record Shot(string Caption, Func<float, float> High, Action<float, float, float> Paint);

    Block Shots(Shot[] all) => (x, y, w, show) => {
        int cols = all.Length == 4 ? 2 : all.Length;
        const float gap = 14;
        float col = (w - 4 - gap * (cols - 1)) / cols, at = y + 4;
        for (int r = 0; r < all.Length; r += cols) {
            var row = all[r..Math.Min(all.Length, r + cols)];
            float high = row.Max(s => s.High(col - 24)), words = row.Max(s => D.Height(s.Caption, 17, col - 28, 1.2f));
            if (show) for (int i = 0; i < row.Length; i++) {
                var b = new Box(x + i * (col + gap), at, col, high + words + 38);
                D.Sheet(b, "#dcc48c", 2, 0);
                D.Fill(b.X + 2, b.Y + high + 24, b.W - 4, words + 12, Light);
                row[i].Paint(b.Cx, b.Y + 12 + high / 2, col - 24);
                D.Para(row[i].Caption, b.X + 14, b.Y + high + 30, col - 28, 17, Muted, 1.2f, .5f);
            }
            at += high + words + 38 + gap;
        }
        return at - y + 4;
    };
    static Card C(JsonElement e) => Card.Parse(e.GetString()!);
    Shot Example(JsonElement s) {
        var caption = Str(s, "caption");
        if (s.TryGetProperty("seats", out var seats)) {
            var them = seats.EnumerateArray().Select(p => (Name: Str(p, "name"), Score: Num(p, "score") ?? 0, Bid: Num(p, "bid"), Won: Num(p, "won") ?? 0, Delta: Num(p, "delta"), Active: On(p, "active"))).ToArray();
            return new(caption, _ => them.Any(p => p.Delta is not null) ? 92 : 78, (cx, cy, w) => {
                float one = Math.Min(170, (w - 20 * (them.Length - 1)) / them.Length), x = cx - (one * them.Length + 20 * (them.Length - 1)) / 2;
                foreach (var p in them) {
                    var b = Box.Mid(x + one / 2, cy + (p.Delta is null ? 0 : 8), one, 62);
                    if (p.Active) { D.Fill(b.Grow(6), Ink); D.Fill(b.Grow(3), Gold); }
                    D.Sheet(b, Light, 3, p.Active ? 0 : 4);
                    Desktop.Table.Shield(D, Box.Mid(b.X + 29, b.Cy, 40, 44), p.Score);
                    D.Text(p.Name, b.X + 58, b.Y + (p.Bid is null ? 31 : 20), 18, Ink);
                    if (p.Bid is { } bid) Desktop.Table.Pips(D, bid, p.Won, b.X + 58, b.Y + 43);
                    if (p.Delta is { } n) {
                        var says = Desktop.Words.Signed(n);
                        float tag = D.Width(says, 18) + 14;
                        D.Sheet(new(b.X + 2, b.Y - 25, tag, 25), Light, 2, 0);
                        D.Text(says, b.X + 2 + tag / 2, b.Y - 12.5f, 18, n >= 0 ? Green : Red, .5f);
                    }
                    x += one + 20;
                }
            });
        }
        if (s.TryGetProperty("played", out var played)) {
            var cards = played.EnumerateArray().Select(p => (Card: C(p.GetProperty("card")), Who: Str(p, "who"), Note: Maybe(p, "note"), Won: On(p, "won"))).ToArray();
            var hand = s.TryGetProperty("hand", out var h) ? h.EnumerateArray().Select(p => (Card: C(p.GetProperty("card")), Can: On(p, "can"))).ToArray() : [];
            const float z = .56f, step = 108;
            return new(caption, _ => CardH * z + 32, (cx, cy, w) => {
                float all = step * cards.Length + (hand.Length > 0 ? 40 + 84 * hand.Length : 0), x = cx - all / 2 + step / 2, mid = cy - 14;
                foreach (var p in cards) {
                    if (p.Won) D.Fill(Box.Mid(x, mid, CardW * z + 12, CardH * z + 12), Gold);
                    D.Card(p.Card, x, mid, z);
                    var who = p.Note is null ? p.Who : $"{p.Who} {p.Note}";
                    float tag = D.Width(who, 16) + 16;
                    D.Sheet(Box.Mid(x, mid + CardH * z / 2 + 18, tag, 24), p.Won ? Gold : Light, 2, 0);
                    D.Text(who, x, mid + CardH * z / 2 + 18, 16, Ink, .5f);
                    x += step;
                }
                if (hand.Length == 0) return;
                D.Fill(x - step / 2 + 16, mid - 50, 2, 100, Edge.Mix(Ink, .3));
                x += 38;
                foreach (var (card, can) in hand) { D.Card(card, x, can ? mid : mid + 8, z, a: can ? 1 : .5); x += 84; }
            });
        }
        if (s.TryGetProperty("ladder", out var ladder)) {
            Card[] cards = [.. ladder.EnumerateArray().Select(C)];
            const float z = .52f;
            return new(caption, _ => CardH * z + 8, (cx, cy, w) => {
                float step = Math.Min(CardW * z + 8, (w - CardW * z) / (cards.Length - 1)), x = cx - step * (cards.Length - 1) / 2;
                foreach (var c in cards) { D.Card(c, x, cy, z); x += step; }
            });
        }
        if (s.TryGetProperty("trump", out var trump)) {
            Card? card = trump.TryGetProperty("card", out var up) ? C(up) : null;
            var (label, why, suit) = (Str(trump, "label"), Maybe(trump, "why"), Num(trump, "suit"));
            return new(caption, _ => 84, (cx, cy, w) => {
                float wide = Math.Min(w, 96 + Math.Max(D.Width(label, 19) + (suit is null ? 0 : 28), why is null ? 0 : D.Width(why, 15)));
                var b = Box.Mid(cx, cy, wide, 78);
                D.Sheet(b, Light, 3, 4);
                if (card is { } c) D.Card(c, b.X + 36, b.Cy, .3f, drop: 2);
                D.Text("Trump", b.X + 72, b.Y + 16, 15, Muted);
                float at = b.X + 72;
                if (suit is { } i) { D.Icon((Suit)i, at + 11, b.Y + 39, 22); at += 28; }
                D.Text(label, at, b.Y + 39, D.Fit(label, b.R - at - 8, 19), suit is { } k ? Art.Of((Suit)k).Dark : Ink);
                if (why is not null) D.Text(why, b.X + 72, b.Y + 61, D.Fit(why, b.W - 80, 15), Muted);
            });
        }
        if (s.TryGetProperty("sign", out var sign)) {
            var lines = Strings(sign);
            return new(caption, _ => 96, (cx, cy, w) => {
                D.Sign(Box.Mid(cx, cy - 3, 280, 88), Plum);
                D.Text(lines[0], cx, cy - 18, 32, Gold, .5f);
                D.Text(lines[1], cx, cy + 16, 19, Cream, .5f);
            });
        }
        if (s.TryGetProperty("bids", out var bids)) {
            var (ask, all) = (Str(s, "ask"), Strings(bids));
            return new(caption, _ => 92, (cx, cy, w) => {
                D.Text(ask, cx, cy - 30, 24, Ink, .5f);
                for (int i = 0; i < all.Length; i++) {
                    var b = Box.Mid(cx + (i - (all.Length - 1) / 2f) * 64, cy + 16, 54, 46);
                    D.Sheet(b, Wood);
                    D.Text(all[i], b.Cx, b.Cy, 24, Cream, .5f);
                }
            });
        }
        if (s.TryGetProperty("unseen", out var unseen)) {
            Card[] cards = [.. unseen.EnumerateArray().Select(C)];
            var label = Str(s, "label");
            return new(caption, _ => 112, (cx, cy, w) => {
                float wide = D.Width(label, 18), x = cx - (wide + 20 + cards.Length * 70) / 2;
                D.Text(label, x, cy, 18, Ink);
                for (int i = 0; i < cards.Length; i++) D.Card(cards[i], x + wide + 20 + 35 + i * 70, cy, .42f);
            });
        }
        if (s.TryGetProperty("seals", out var seals)) {
            var all = seals.EnumerateArray().Select(q => (Kind: q.GetProperty("kind").GetInt32(), N: q.GetProperty("n").GetInt32())).ToArray();
            const float h = 40;
            return new(caption, _ => h + 12, (cx, cy, w) => {
                float x = cx - (all.Sum(q => SealedTable.SealWide(D, q.N, h) + 10) - 10) / 2;
                foreach (var (kind, n) in all) { SealedTable.Seal(D, kind, n, x, cy, h); x += SealedTable.SealWide(D, n, h) + 10; }
            });
        }
        var bar = Strings(s.GetProperty("bar"));
        return new(caption, _ => 44, (cx, cy, w) => {
            float x = cx - bar.Sum(t => D.Width(t, 19) + 34) / 2;
            for (int i = 0; i < bar.Length; i++) {
                float wide = D.Width(bar[i], 19) + 24;
                D.Sheet(new(x, cy - 17, wide, 32), i == 0 ? Light : Plum, 2, 2);
                D.Text(bar[i], x + wide / 2, cy - 1, 19, i == 0 ? Ink : Gold, .5f);
                x += wide + 10;
            }
        });
    }
    Block Read(JsonElement b) =>
        b.TryGetProperty("p", out var p) ? Words(p.GetString()!, On(b, "quiet"))
        : b.TryGetProperty("list", out var list) ? List(Strings(list), On(b, "numbered"))
        : b.TryGetProperty("note", out var note) ? Note(note.GetString()!)
        : b.TryGetProperty("points", out var points) ? Points([.. points.EnumerateArray().Select(Strings)])
        : b.TryGetProperty("table", out var table) ? Table([.. table.EnumerateArray().Select(r => r.EnumerateArray().Select(c => c.ValueKind == JsonValueKind.String ? new Cell(c.GetString()!, 1) : new Cell(Str(c, "text"), c.GetProperty("over").GetInt32())).ToArray())], On(b, "head"), On(b, "left"))
        : b.TryGetProperty("shots", out var shots) ? Shots([.. shots.EnumerateArray().Select(Example)])
        : On(b, "keys") ? Shortcuts() : throw new InvalidDataException($"a block nobody knows: {b}");

    /// <summary>What the Jester says to somebody new, and the two answers.</summary>
    public static (string Says, string Learn, string Skip, string Note) Welcome { get {
        var w = text.Value.RootElement.GetProperty("welcome");
        return (Str(w, "says"), Str(w, "learn"), Str(w, "skip"), Str(w, "note"));
    } }
}
