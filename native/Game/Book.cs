// The story is told in a book that fills the window (book.tsx, D-205): on one page the place, where the picture lives, on the other its
// name and the words, letter by letter. `Book` turns the pages; `Shelf` has the two books, one for each theme. Both lie over the
// page. How long, how big, what moves: BookPlan.cs in the engine. How it looks: BookArt.cs, PlaceArt.cs. What is told when: Tale in
// Journey.cs. When it is opened: StoryPages.cs.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

/// <summary>What fills the window with cells of whole pixels. Its measures in the browser's pixels: `U` units each, so that in a small window nothing is too small to be read.</summary>
public abstract class Reading(App app) : Cover(app) {
    public override string? Mood => "story";
    protected BookLayout L = null!;
    int width, height;
    /// <summary>Units to a cell.</summary>
    protected float Cell => L.Z / D.K;
    protected float U => Math.Max(1, 1 / D.K);
    /// <summary>A low window: a phone on its side, in the browser.</summary>
    protected bool Low => D.H * D.K <= 520;
    protected Box On(Cells c) => new(c.X * Cell, c.Y * Cell, c.W * Cell, c.H * Cell);
    /// <summary>Esc closes it, and nothing else does so by itself.</summary>
    protected override bool Waits => true;
    /// <summary>Measures the window. True: it is another one than before.</summary>
    protected bool Measured() {
        int w = (int)MathF.Round(D.W * D.K), h = (int)MathF.Round(D.H * D.K);
        if (w == width && h == height && L is not null) return false;
        (width, height, L) = (w, h, BookPlan.Layout(w, h));
        return true;
    }
    protected static float Inch(double v) { float k = (float)Math.Clamp(v, 0, 1); return k * k * (3 - 2 * k); }
    protected static float InSteps(float v) => MathF.Round(v * BookPlan.Step) / BookPlan.Step;
    protected static readonly Color dark = "#2c1a1c", soft = "#6a4a34";
    /// <summary>A click beside everything that can be pressed.</summary>
    protected bool Beside() => Ui.Clicked && !Ui.Things.Any(t => t.B.Has(Ui.Mx, Ui.My));
    /// <summary>A small dark button on the table beside the book.</summary>
    protected bool Aside(string id, Box b, string label) {
        bool hit = Ui.Hit(id, b), lit = Ui.Hover(id) || Ui.Marked(id);
        D.Fill(b, "#6a5540");
        D.Fill(b.Grow(-2 * U), lit ? "#33202a" : "#17101a");
        D.Text(label, b.Cx, b.Cy, (Low ? 16 : 17) * U, "#f3e6c8", .5f);
        Ui.Mark(id, b);
        return hit;
    }
}

public sealed class Book : Reading {
    const string Next = "book:next", Prior = "book:back", Out = "book:skip", Part = "book:part:";
    /// <summary>The page that lists everything told so far.</summary>
    const int List = -1;
    enum Does { Come, Still, Turn, Shut }

    readonly TalePage[] pages;
    readonly Chapter[]? chapters;
    readonly string last;
    readonly Action<string>? told;
    readonly Action done;
    readonly string look = Theme.Worn;
    readonly HashSet<string> seen = [];
    int n;
    Does does;
    /// <summary>When that began, when this picture came up, when its boss began his move, and when the words began.</summary>
    double from, up, acted = double.NaN, spoke;
    /// <summary>The page that is on its way, and whether it goes on or back.</summary>
    int to;
    bool on, all, said, over;
    /// <summary>The chapter you came from: it is chosen when you are back on the list.</summary>
    int chosen;
    float scroll, want, size;

    /// <summary>`pages`: what is told, one after the other. `last`: what the button on the last page says. `told`: a piece of the tale is over, and another one begins; `done`: the book is shut.</summary>
    public Book(App app, TalePage[] pages, string last, Action done, Action<string>? told = null) : base(app) {
        (this.pages, this.last, this.done, this.told) = (pages, last, done, told);
        Begin();
    }
    /// <summary>A book to read again: it opens at its list, and the pages are those of the chapters.</summary>
    public Book(App app, Chapter[] chapters, Action done) : base(app) {
        (pages, this.chapters, last, this.done, n, all, chosen) = ([.. chapters.SelectMany(c => c.Pages)], chapters, "Contents", done, List, true, chapters.Length - 1);
        Begin();
    }
    void Begin() {
        if (D.Calm) { Arrived(); return; }
        does = Does.Come;
        SoundAt("book-open", .9);
    }
    /// <summary>For the test robot: the words are there, nothing is on its way.</summary>
    public bool Quiet => does == Does.Still && (said || n == List);

    TalePage? Page => n == List ? null : pages[n];
    /// <summary>On the list the last place you have come to.</summary>
    string PlaceAt(int k) => (k == List ? pages[^1] : pages[k]).Place;
    string WordsOf(int k) => k == List ? string.Join("  ", chapters!.Select(c => c.Title)) : pages[k].Text;

    // ---- its time ---------------------------------------------------------------------------------------
    void Arrived() {
        (does, from, up, spoke, acted, said) = (Does.Still, T, T, T + 140, double.NaN, n == List || D.Calm);
        if (!D.Calm && BookPlan.Heard(AirOf(PlaceAt(n))) is { } air) SoundAt(air, .8);
    }
    protected override void Go() {
        if (over) return;
        double t = T - from;
        switch (does) {
            case Does.Come when t >= BookPlan.Rise + BookPlan.Open: Arrived(); break;
            case Does.Turn when t >= BookPlan.Turn: n = to; Arrived(); break;
            case Does.Shut when t >= BookPlan.Shut + BookPlan.Gone: Done(); break;
        }
    }
    void Done() { over = true; App.Uncover(); done(); }
    void Hush() => App.Sound.Hush(this);
    void TurnTo(int k) {
        Hush();
        all = k == List || chapters is not null || seen.Contains(pages[k].Id);
        if (D.Calm) { n = k; Arrived(); return; }
        (to, on, does, from) = (k, k > n, Does.Turn, T);
        // Forward the right page goes over, with the new picture on its back; backward the left one, with the old picture.
        Action old = Copy, fresh = () => D.PlaceOf(PlaceAt(k), new(0, 0));
        int was = n;
        Half("book-front", false, false, null, WordsOf(on ? was : k));
        Half("book-back", true, false, on ? fresh : old);
        Half("book-under", true, false, on ? old : fresh);
        Half("book-right", false, false, null, on ? null : WordsOf(was));
        SoundAt("book-leaf", .9);
    }
    void Copy() { if (D.Sheet("book-picture") is { } p) D.Piece(p, new Box(0, 0, BookPlan.PicW, BookPlan.PicH)); else D.PlaceOf(PlaceAt(n), new(2)); }
    /// <summary>Whoever is faster: what is on its way is there at once.</summary>
    bool Hurry() {
        if (does == Does.Still) return false;
        if (does != Does.Shut) { from = -1e9; Go(); }
        return true;
    }
    void Close() {
        if (does == Does.Shut) return;
        Hush();
        if (D.Calm) { Done(); return; }
        if (does == Does.Turn) n = to;
        Half("book-left", true, true, Copy);
        (does, from) = (Does.Shut, T);
        SoundAt("book-shut", .9);
    }
    void Forward() {
        if (Hurry() || Page is not { } page) return;
        if (!all && !said) { all = true; return; }
        seen.Add(page.Id);
        int k = n + 1;
        if (k >= pages.Length) { if (chapters is not null) TurnTo(List); else Close(); return; }
        if (pages[k].What != page.What) told?.Invoke(page.What);
        TurnTo(k);
    }
    void Backward() { if (Hurry() || Page is null) return; if (n > 0) TurnTo(n - 1); else if (chapters is not null) TurnTo(List); }
    /// <summary>At the top right, and Esc.</summary>
    protected override void Skip() { if (chapters is not null && Page is not null) { if (!Hurry()) TurnTo(List); } else Close(); }
    /// <summary>All of it has been said: whoever stands there shows what he can do.</summary>
    void Spoke() {
        said = true;
        if (D.Calm || chapters is not null || !double.IsNaN(acted) || BossAt(Page!.Place) is not { } boss) return;
        acted = T;
        App.Sound.Card(boss, .5f, this);
    }

    // ---- its parts --------------------------------------------------------------------------------------
    Picture? desk, open, cover, gear;
    int gearAt = -1, halfA, halfB;
    void Parts() {
        FreeParts();
        var c = L.Cover;
        (halfA, halfB) = ((L.Tall ? L.Left.H : L.Left.W) + BookPlan.Edge, (L.Tall ? L.Right.H : L.Right.W) + BookPlan.Edge);
        desk = D.Texture(BookArt.Desk(look, L.W, L.H).Pixels);
        open = D.Texture(BookArt.Open(look, L).Pixels);
        cover = D.Texture(BookArt.Closed(look, L.Tall ? BookArt.Cover(look, c.W, halfB, true) : BookArt.Cover(look, halfB, c.H), 0, 2).Pixels);
        // One size of letters for the whole book: the largest in which its longest piece has room.
        float room = L.Words.H * Cell - Foot - 6 * U, w = L.Words.W * Cell;
        var tale = Theme.Tale;
        float px = 30;
        for (; px > 14; px--) if (TitleHigh(px * U) + tale.Texts.Max(t => D.Height(t, px * U, w, Line)) + px * .6f * U <= room) break;
        size = px * U;
        // What was on its way when the window changed is there at once.
        if (does is Does.Come or Does.Turn && T > 0) from = -1e9;
        if (does == Does.Shut) Half("book-left", true, true, () => D.PlaceOf(PlaceAt(n), new(2)));
    }
    void FreeParts() { D.Drop(desk); D.Drop(open); D.Drop(cover); D.Drop(gear); (desk, open, cover, gear, gearAt) = (null, null, null, null, -1); }
    /// <summary>One half of the open book on a sheet of its own, with the cover around it (`edge`) or only the page.</summary>
    void Half(string name, bool left, bool edge, Action? picture, string? words = null) {
        if (open is null) return;
        var c = L.Cover;
        int e = edge ? 0 : BookPlan.Edge;
        var (x, y, w, h) = left ? L.Tall ? (e, e, c.W - 2 * e, halfA - e) : (e, e, halfA - e, c.H - 2 * e) : L.Tall ? (e, halfA, c.W - 2 * e, halfB - e) : (halfA, e, halfB - e, c.H - 2 * e);
        // (a picture may be a sheet itself, but never this one)
        D.Canvas(name, w, h, L.Z, () => {
            D.Piece(open, new Rect(x, y, w, h), new(0, 0, w, h));
            if (picture is not null) {
                (D.Dx, D.Dy) = (L.Pic.X - c.X - x, L.Pic.Y - c.Y - y);
                picture();
                (D.Dx, D.Dy) = (0, 0);
                if (BookArt.Gear(look, L) is { } g && Turning() is { } p) D.Piece(p, new Box(g.X - c.X - x, g.Y - c.Y - y, g.W, g.H));
            }
            if (words is not null) BookArt.Scribble(D, look, words, L.Words.X - c.X - x, L.Words.Y - c.Y - y, L.Words.W, L.Words.H);
        });
    }
    /// <summary>The gear below the picture, as it stands now.</summary>
    Picture? Turning() {
        int at = D.Calm ? 0 : BookArt.Turned(Ui.Now / 1000);
        if (gear is not null && at == gearAt) return gear;
        D.Drop(gear);
        gearAt = at;
        return gear = D.Texture(BookArt.Gear(at).Pixels);
    }
    public override void Forget() { base.Forget(); (desk, open, cover, gear, painted) = (null, null, null, null, -1e9); }
    public override void Free() { base.Free(); FreeParts(); D.Drop("book-"); App.Tidy(); }

    // ---- the picture of now -----------------------------------------------------------------------------
    double painted = -1e9;
    protected override void Picture() {
        if (over) return;
        if (Measured() | open is null) { Parts(); painted = -1e9; }
        bool still = does == Does.Still;
        float gone = does == Does.Shut ? 1 - MathF.Ceiling((float)Math.Clamp((T - from - BookPlan.Shut) / BookPlan.Gone, 0, 1) * 4) / 4 : 1;
        using (D.With(gone)) {
            D.Piece(desk!, new Box(0, 0, L.W * Cell, L.H * Cell));
            if (does is Does.Come or Does.Shut) Moving(); else Lying();
        }
        if (does != Does.Shut) Controls(still);
    }
    void Shadow(float x, float y, float w, float h) => D.Fill(x * Cell, y * Cell, w * Cell, h * Cell, new Color(8, 4, 10).At(.4));
    /// <summary>It comes in shut and is opened, or is shut again. Shut it lies in the middle; opened, its fold does.</summary>
    void Moving() {
        var c = L.Cover;
        double t = T - from;
        bool comes = does == Does.Come;
        if (comes && D.Sheet("book-left") is null) Half("book-left", true, true, () => D.PlaceOf(PlaceAt(n), new(0, 0)));
        if (D.Sheet("book-blank") is null) Half("book-blank", false, true, null);
        float k = comes ? InSteps(Inch((t - BookPlan.Rise) / BookPlan.Open)) : InSteps(1 - Inch(t / BookPlan.Shut));
        int fold = L.Tall ? L.Right.Y : L.Right.X, middle = (int)MathF.Round((L.Tall ? L.H - halfB : L.W - halfB) / 2f), at = (int)MathF.Round(middle + (fold - middle) * k);
        float rise = comes ? MathF.Round(InSteps(1 - Inch(t / BookPlan.Rise)) * L.H * .9f) : 0;
        D.Dy += rise * Cell;
        Box Half_(int w, int h) => L.Tall ? new(c.X * Cell, at * Cell, w * Cell, h * Cell) : new(at * Cell, c.Y * Cell, w * Cell, h * Cell);
        if (L.Tall) Shadow(c.X + 3, at + 4, c.W, halfB); else Shadow(at + 3, c.Y + 4, halfB, c.H);
        var box = L.Tall ? Half_(c.W, halfB) : Half_(halfB, c.H);
        D.Piece(D.Sheet("book-blank")!, box);
        if (k == 0) D.Piece(cover!, box);
        else BookArt.Leaf(D, Cell, k, cover!, D.Sheet("book-left")!, at, L.Tall ? c.X : c.Y, MathF.Cos(MathF.PI * k) >= 0 ? halfB : halfA, L.Tall ? c.W : c.H, L.Tall);
        D.Dy -= rise * Cell;
    }
    void Lying() {
        var c = L.Cover;
        Shadow(c.X + 3, c.Y + 4, c.W, c.H);
        D.Piece(open!, On(c));
        if (does == Does.Turn) {
            D.Piece(D.Sheet("book-under")!, On(L.Left));
            D.Piece(D.Sheet("book-right")!, On(L.Right));
            float k = InSteps(Inch((T - from) / BookPlan.Turn)), at = on ? k : 1 - k;
            bool right = MathF.Cos(MathF.PI * at) >= 0;
            BookArt.Leaf(D, Cell, at, D.Sheet("book-front")!, D.Sheet("book-back")!, L.Tall ? L.Right.Y : L.Right.X, L.Tall ? L.Left.X : L.Left.Y, L.Tall ? right ? L.Right.H : L.Left.H : right ? L.Right.W : L.Left.W, L.Tall ? L.Left.W : L.Left.H, L.Tall);
            return;
        }
        // The picture: drawn anew with every frame as long as something moves in it, or else now and then.
        var id = PlaceAt(n);
        float act = double.IsNaN(acted) || BossAt(id) is not { } boss ? -1 : (float)((T - acted) / ShowMs(boss)), come = D.Calm ? 1 : Inch((T - up) / BookPlan.Parallax);
        bool acts = act is > 0 and < 1;
        if (D.Sheet("book-picture") is null || acts || come < 1 || T - painted >= BookPlan.Idle) {
            painted = T;
            D.Canvas("book-picture", BookPlan.PicW, BookPlan.PicH, L.Z, () => D.PlaceOf(id, new(D.Calm ? 2 : (T - up) / 1000, 1 - (1 - come) * (1 - come), acts ? act : -1)));
        }
        D.Piece(D.Sheet("book-picture")!, On(L.Pic));
        if (BookArt.Gear(look, L) is { } g && Turning() is { } p) D.Piece(p, On(g));
    }

    // ---- words and buttons ------------------------------------------------------------------------------
    const float Line = 1.32f;
    float Foot => (Low ? 38 : 44) * U;
    float TitleHigh(float s) => s * (1.32f * 1.1f + .33f);
    void Controls(bool still) {
        bool beside = Beside();
        var w = On(L.Words);
        float skip = D.Width(chapters is null ? "Skip" : "Contents", 17 * U) + 32 * U, high = (Low ? 32 : 36) * U, edge = (Low ? 6 : 10) * U;
        if (Aside(Out, new(D.W - edge - skip, (Low ? 6 : 8) * U, skip, high), chapters is null ? "Skip" : Page is null ? "Close" : "Contents")) { Skip(); return; }
        if (!still) {
            if (beside || Ui.Pressed(Key.Enter) || Ui.Pressed(Key.Space) || Ui.Pressed(Key.Right) || Ui.Pressed(Key.Left)) Hurry();
            return;
        }
        if (Page is { } page) Told(page, w, beside); else Contents(w);
    }
    void Told(TalePage page, Box w, bool beside) {
        float title = size * 1.32f;
        D.Text(page.Title, w.X, w.Y + title * .55f, D.Fit(page.Title, w.W - (Low ? 62 * U : 0), title), Crimson);
        double since = all || D.Calm ? 1e9 : T - spoke;
        if (since >= 0) D.Speak(page.Text, w.X, w.Y + TitleHigh(size), w.W, size, Line, since, dark);
        if (!said && since >= 0 && (D.Calm || Spoken.Said(page.Text, since) >= page.Text.Length)) Spoke();
        // Below: back, which page this is, and on.
        float s = (Low ? 18 : 20) * U, y = w.B - Foot;
        var label = n < pages.Length - 1 ? "Go on" : last;
        float wide = Math.Max(112 * U, D.Width(label, s) + 36 * U);
        var next = new Box(w.R - wide, y, wide, Foot - 4);
        if (pages.Length > 1) D.Text($"{n + 1} of {pages.Length}", next.X - 10 * U, next.Cy, 16 * U, soft, 1);
        bool goes = Ui.Button(Next, next, label, Desktop.Look.Gold, size: s);
        Ui.First(Next);
        bool returns = false;
        if (n > 0 || chapters is not null) {
            var words = n > 0 ? "Back" : "Contents";
            float ww = D.Width(words, s);
            var b = new Box(w.X - 6 * U, y, ww + 12 * U, Foot - 4);
            returns = Ui.Hit(Prior, b);
            D.Text(words, w.X, b.Cy, s, Ui.Hover(Prior) || Ui.Marked(Prior) ? Crimson : dark);
            D.Fill(w.X, b.Cy + s * .5f, ww, 1.5f * U, dark);
            Ui.Mark(Prior, b);
        }
        if (goes || beside || Ui.Pressed(Key.Right)) Forward(); else if (returns || Ui.Pressed(Key.Left)) Backward();
    }
    /// <summary>What has been told so far.</summary>
    void Contents(Box w) {
        float head = (Low ? 21 : 26) * U;
        D.Text("The tale so far", w.X, w.Y + head * .55f, head, Crimson);
        var view = w with { Y = w.Y + head * 1.1f + (Low ? 4 : 8) * U, H = w.H - head * 1.1f - (Low ? 4 : 8) * U };
        int across = Math.Max(1, (int)((view.W + 10 * U) / (240 * U)));
        float gap = 10 * U, wide = (view.W - (across - 1) * gap) / across, tall = 48 * U, step = tall + 5 * U;
        int rows = (chapters!.Length + across - 1) / across;
        float far = Math.Max(0, rows * step - 5 * U - view.H);
        if (far > 0) { wide -= 8 * U; if (Ui.Active && Ui.Rolled != 0) want -= Ui.Rolled * step; }
        // The keyboard takes the list along.
        if (Ui.Keyboard && Ui.Focus is { } f && f.StartsWith(Part, StringComparison.Ordinal) && Array.FindIndex(chapters, c => c.Id == f[Part.Length..]) is >= 0 and var k) want = Math.Clamp(want, k / across * step + tall - view.H, k / across * step);
        else if (!Ui.Keyboard && scroll == 0 && want == 0 && chosen / across * step + tall > view.H && T - from < 100) want = far;
        want = Math.Clamp(want, 0, far);
        scroll = D.Calm || Math.Abs(want - scroll) < .5f ? want : scroll + (want - scroll) * (1 - MathF.Exp(-(float)Past / 70));
        D.Clip(view.Grow(4 * U));
        Ui.Window = view.Grow(4 * U);
        int go = -1;
        for (int i = 0; i < chapters.Length; i++) {
            var c = chapters[i];
            var b = new Box(view.X + i % across * (wide + gap), view.Y + i / across * step - scroll, wide, tall);
            if (b.B < view.Y - tall || b.Y > view.B + tall) continue;
            if (Ui.Hit(Part + c.Id, b)) go = i;
            if (Ui.Hover(Part + c.Id) || Ui.Marked(Part + c.Id)) D.Fill(b, new Color(94, 48, 20).At(.14));
            var pic = new Box(b.X + 4 * U, b.Cy - 20 * U, 52 * U, 40 * U);
            D.Fill(pic.Grow(2 * U), Ink);
            D.Window(c.Place, pic, 52, 40);
            float x = pic.R + 10 * U, room = b.R - x;
            D.Text(c.Title, x, c.Boss is null ? b.Cy : b.Cy - 9 * U, D.Fit(c.Title, room, 18 * U), dark);
            if (c.Boss is { } boss) { var who = Theme.Dress(Bosses.ById(boss)).Name; D.Text(who, x, b.Cy + 11 * U, D.Fit(who, room, 16 * U), soft); }
            Ui.Mark(Part + c.Id, b);
        }
        Ui.Window = null;
        D.Unclip();
        if (far > 0 && Ui.Scrollbar("book:scroll", new(view.R - 8 * U, view.Y, 8 * U, view.H), scroll, view.H, view.H + far, false) is { } at) want = scroll = at;
        Ui.First(Part + chapters[chosen].Id);
        if (go < 0) return;
        chosen = go;
        TurnTo(Array.FindIndex(pages, p => p.What == chapters[go].Id));
    }
}

/// <summary>Two books, one for each theme. Whoever opens one puts that theme on.</summary>
public sealed class Shelf : Reading {
    readonly bool again;
    readonly Action opened, back;
    string? taken;
    double since;
    Picture? wall;
    readonly Dictionary<string, (Board Closed, Picture Pic, int At)> covers = [];
    (int Board, int W, int H) made;

    /// <summary>`again`: not for the first time; `opened`: a book was taken, its theme is worn; `back`: none.</summary>
    public Shelf(App app, bool again, Action opened, Action back) : base(app) {
        (this.again, this.opened, this.back) = (again, opened, back);
        foreach (var (id, _, _) in Theme.All) Theme.Fetch(id); // beside the game, so that nobody waits for it later
    }
    protected override void Go() {
        if (taken is not { } look || T - since < (D.Calm ? 0 : BookPlan.Taken) || !Theme.Fetch(look).IsCompleted) return;
        if (look != Theme.Worn) App.Wear(look);
        App.Uncover();
        opened();
    }
    protected override void Skip() { if (taken is null) { App.Uncover(); back(); } }
    void Take(string look) {
        if (taken is not null) return;
        (taken, since) = (look, T);
        SoundAt("book-out", .9);
        Art.Book(look);
    }
    void FreeParts() { D.Drop(wall); foreach (var c in covers.Values) D.Drop(c.Pic); wall = null; covers.Clear(); }
    public override void Forget() { base.Forget(); wall = null; covers.Clear(); }
    public override void Free() { base.Free(); FreeParts(); App.Tidy(); }

    protected override void Picture() {
        Measured();
        float u = U, side = 20 * u;
        bool low = Low;
        // The head: the way back, the name, what this is about.
        float title = (low ? 24 : 34) * u, words = (low ? 16 : 19) * u, y = (low ? 8 : 14) * u, tall = Math.Max(low ? 38 * u : 44, title), room = Math.Min(D.W - 2 * side, low ? 1e9f : 760 * u);
        float under = y + tall + 6 * u, line = low ? 1.2f : 1.3f;
        bool anew = !again && App.Save.HadOldStory;
        float foot = under + D.Height(BookPlan.About, words, room, line) + (anew ? D.Height(BookPlan.WrittenAnew, words, room, line) + 4 * u : 0);
        // The board, and how high the books are. Where there is a lot of room the shelf hangs higher.
        float label = (low ? 72 : 100) * u, cell = Cell, free = D.H - label - foot;
        int h = Math.Clamp((int)MathF.Floor((free - 26 * u) / cell), 36, 100), w = Math.Min((int)MathF.Round(h * .78f), L.W / 2 - 12);
        float rise = Math.Max(0, MathF.Round((free - 40 * u - h * cell) * .4f)), floor = D.H - label - rise;
        int board = (int)MathF.Round(floor / cell);
        floor = board * cell;
        if (wall is null || made != (board, L.W, L.H)) { FreeParts(); made = (board, L.W, L.H); wall = D.Texture(BookArt.Shelf(L.W, L.H, board).Pixels); }
        D.Piece(wall, new Box(0, 0, L.W * cell, L.H * cell));
        float faint = taken is null ? 1 : 1 - .75f * MathF.Ceiling((float)Math.Clamp((T - since) / 200, 0, 1) * 4) / 4;
        using (D.With(faint)) {
            var name = again ? BookPlan.Again : BookPlan.Title;
            float bw = D.Width("Back", 20 * u) + 62 * u;
            if (Page.BackAt(App, new(side, y, bw, tall), "Back", u)) { Skip(); return; }
            D.Text(name, side + bw + 18 * u, y + tall / 2, title, "#ffe9a8");
            float at = under + D.Para(BookPlan.About, side, under, room, words, "#f3e6c8", line) + 4 * u;
            if (anew) D.Para(BookPlan.WrittenAnew, side, at, room, words, "#ffe27a", line);
        }
        var all = Theme.All;
        float each = Math.Min(300 * u, D.W * .46f), gap = Math.Clamp(D.W * .09f, 12 * u, 150 * u), left = D.W / 2 - (all.Length * (each + gap) - gap) / 2;
        for (int i = 0; i < all.Length; i++) {
            var (id, called, _) = all[i];
            var spot = $"shelf:{id}";
            float cx = left + i * (each + gap) + each / 2, bw = w * cell, bh = h * cell;
            bool own = taken == id, hit = Ui.Hit(spot, new(cx - each / 2, floor - bh, each, bh + label - 8 * u), taken is null), lit = taken is null && (Ui.Hover(spot) || Ui.Marked(spot));
            int tick = BookArt.Ticks(id) && !D.Calm ? (int)(Ui.Now / 1000 * 6) % 151 : 0;
            if (!covers.TryGetValue(id, out var c) || c.At != tick) {
                var closed = c.Closed ?? BookArt.Cover(id, w, h);
                if (c.Pic is not null) D.Drop(c.Pic);
                covers[id] = c = (closed, D.Texture(BookArt.Closed(id, closed, tick / 6f, 1).Pixels), tick);
            }
            // Pointed at, it comes up a little; taken, it comes to you.
            float k = own && !D.Calm ? MathF.Ceiling((float)Math.Clamp((T - since) / 360, 0, 1) * 8) / 8 : 0, z = 1 + .16f * k, lift = own ? 14 * u + 32 * u * k : lit ? 14 * u : 0;
            var b = Box.Mid(cx, floor - bh / 2 - lift, bw * z, bh * z);
            using (D.With(own ? 1 : faint)) {
                if (Ui.Marked(spot) && taken is null) { D.Fill(b.Grow(8 * u), "#ffe27a"); D.Fill(b.Grow(4 * u), "#1b1118"); }
                D.Piece(c.Pic, b);
            }
            using (D.With(faint)) {
                float ny = floor + (low ? 15 : 22) * u, ns = (low ? 19 : 24) * u, ls = (low ? 15 : 17) * u;
                D.Text(called, cx, ny + ns / 2, D.Fit(called, each, ns), "#ffe9a8", .5f);
                D.Para(BookPlan.Line(id), cx - each / 2, ny + ns + 4 * u, each, ls, "#f3e6c8", low ? 1.1f : 1.2f, .5f);
            }
            if (hit) Take(id);
        }
        Ui.First($"shelf:{Theme.Worn}");
    }
}
