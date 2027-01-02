// The way of story mode (storypage.tsx, D-196, D-205): first the next stop, large, with its place and who sits there; below it all stops
// in their order, one behind the other like steps on a map: small windows on the places, shut where nobody has been. The tale
// itself is told in the book (Book.cs), which opens over this page; when it does is decided here.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed class Story : Page {
    public override string Mood => "story";
    static readonly Dictionary<string, Suit> suits = new() { ["goblin"] = Suit.Clubs, ["witch"] = Suit.Clubs, ["crusader"] = Suit.Diamonds, ["basilisk"] = Suit.Clubs, ["hydra"] = Suit.Spades, ["sphinx"] = Suit.Diamonds, ["dragon"] = Suit.Hearts, ["lich"] = Suit.Spades,
        ["queen"] = Suit.Hearts, ["golem"] = Suit.Diamonds, ["kraken"] = Suit.Spades, ["giant"] = Suit.Clubs, ["siren"] = Suit.Hearts, ["demon"] = Suit.Hearts, ["king"] = Suit.Diamonds };
    /// <summary>The boss as it is; it moves and sounds like the card with its picture.</summary>
    public static Card CardOf(Boss b) => AsCard(b) with { Boss = (byte)(1 + Bosses.All.TakeWhile(x => x.Id != b.Id).Count()) };
    /// <summary>Its card in the deck.</summary>
    public static Card AsCard(Boss b) => b.Card == "wizard" ? Card.Wizard(1) : b.Card == "jester" ? Card.Jester(1) : Card.Number(suits.GetValueOrDefault(b.Id, Suit.Hearts), int.Parse(b.Card));
    /// <summary>For the home page: how far the story is, and who comes next.</summary>
    public static (int Beaten, Boss[] List, Boss? Next) SoFar(Save s) {
        var way = s.Way;
        Boss[] list = [.. way.Listed.Select(Theme.Dress)];
        var next = way.Next();
        return (list.Count(b => way.Of[b.Id].Beaten), list, next is null ? null : Theme.Dress(next));
    }

    // ---- the book ---------------------------------------------------------------------------------------
    static Boss Last => Bosses.All.First(b => b.Secret);
    /// <summary>All the others are beaten: the last one comes by himself, once, as soon as the tale is told so far.</summary>
    static bool Waits(App app) => app.Save.Way.Open(Last) && !app.Save.LastCame;
    static void Told(App app, IEnumerable<string> what) { using var _ = app.Save.Together(); foreach (var w in what.Distinct()) app.Save.Tale = app.Save.Tale.Tell(w); }
    /// <summary>A book was taken from the shelf.</summary>
    bool chosen;
    /// <summary>On the way the book opens by itself as long as there is something new in it; before anything has been told, the two books stand on their shelf.</summary>
    void Tell() {
        var now = App.Save.Tale;
        if (now.AtShelf && !chosen) { App.Lay(new Shelf(App, again: false, () => chosen = true, App.Home)); return; }
        var pages = Theme.Tale.ToTell(now);
        if (pages.Length == 0) { if (Waits(App)) Entrance.Choose(App, Last); return; }
        App.Lay(new Book(App, pages, now.Now == "begin" ? "Set out" : Waits(App) ? "Who is there?" : "Go on", () => Told(App, pages.Select(p => p.What)), what => Told(App, [what])));
    }
    /// <summary>The other book: it only tells of its world, if that hasn't been told. (Whoever has heard nothing yet hears the letter at once: Tell.)</summary>
    void Books() => App.Lay(new Shelf(App, again: true, () => {
        var world = App.Save.Tale.AtShelf ? [] : Theme.Tale.WorldToTell(App.Save.Tale);
        if (world.Length > 0) App.Lay(new Book(App, world, "Go on", () => Told(App, world.Select(p => p.What))));
    }, () => { }));
    /// <summary>To a boss's page. The first time the book tells first what you find there. `from`: where it is on the page.</summary>
    public static void Meet(App app, Boss boss, (float X, float Y, float Z)? from = null) {
        if (boss.Secret && Waits(app)) { Entrance.Choose(app, boss); return; }
        var pages = Theme.Tale.Arrival(boss.Id, app.Save.Tale);
        if (pages.Length == 0) { Entrance.Choose(app, boss, from); return; }
        app.Lay(new Book(app, pages, Meets(boss), () => { Told(app, [boss.Id]); Entrance.Choose(app, boss); }));
    }

    /// <summary>
    /// From the table straight on along the way (D-211): in one book what comes of the fight and what is found at the next stop, and
    /// when it is shut the next one stands there. Whoever wants to choose goes to "All bosses", from the table or from the next page.
    /// </summary>
    public static void Along(App app, string from) {
        var stop = app.Save.Way.Next(from);
        bool comes = Waits(app);
        TalePage[] pages = [.. Theme.Tale.AllToTell(app.Save.Tale), .. stop is null || comes ? [] : Theme.Tale.Arrival(stop.Id, app.Save.Tale)];
        void On() { if (comes) Entrance.Choose(app, Last); else if (stop is null) app.Go(new Story(app)); else Entrance.Choose(app, stop); }
        if (pages.Length == 0) { On(); return; }
        app.Lay(new Book(app, pages, comes ? "Who is there?" : stop is null ? "Go on" : Meets(stop), () => { Told(app, pages.Select(p => p.What)); On(); }, what => Told(app, [what])));
    }
    static string Meets(Boss boss) => Theme.Dress(boss).Name is var name && name.StartsWith("The ", StringComparison.Ordinal) ? $"Meet the {name[4..]}" : $"Meet {name}";
    public static bool News(App app) => Theme.Tale.AllToTell(app.Save.Tale).Length > 0;

    // ---- the page ---------------------------------------------------------------------------------------
    public Story(App app) : base(app) => Art.Book(Theme.Worn); // its pictures, beside the game
    protected override float Full => RoadPage.Broad(D);
    const int Across = 9;
    const float Gap = 14, Down = 14;
    /// <summary>The way goes to the right in the first row and back in the next.</summary>
    static (int Row, int Col) Spot(int i) => (i / Across, i / Across % 2 == 0 ? i % Across : Across - 1 - i % Across);

    protected override void Inside() {
        if (App.Cover is null) { Tell(); if (App.Cover is not null || App.Screen != this) return; }
        var s = App.Save;
        var way = s.Way;
        var level = s.Level;
        Boss[] list = [.. way.Listed.Select(Theme.Dress)];
        bool whole = list.Length > Journey.Stops.Length;
        var next = way.Next() is { } n ? Theme.Dress(n) : null;
        float right = X + Full;
        float at0 = Back(() => App.Go(new Home(App))), w = at0 - X + D.Text("Story mode", at0, Top + 22, 40, Ink);
        var tag = $"{list.Count(b => way.Of[b.Id].Stars.GetValueOrDefault(level) > 0)} of {list.Length} beaten on {level}";
        D.Sheet(new(X + w + 14, Top + 9, D.Width(tag, 18) + 20, 29), Light, 2, 0);
        D.Text(tag, X + w + 24, Top + 23, 18, Ink);
        App.Levels(right - Enum.GetValues<Difficulty>().Sum(l => Ui.Wide(l.ToString()) + 3) + 9, Top);

        // The way first: how much room is left above it is the next stop's.
        float px = Math.Max(1, MathF.Round(D.K)) / D.K, wide = (Full - (Across - 1) * Gap) / Across;
        int cw = Math.Min(BookPlan.PicW, (int)((wide - 6) / px)), ch = Math.Min(BookPlan.PicH, (int)(78 / px));
        float pw = cw * px + 6, ph = ch * px + 6, tall = ph + 57, y = Bottom - 2 * tall - Down + 2;
        Box Tile(int i) { var (row, col) = Spot(i); return new(X + col * (wide + Gap), y + row * (tall + Down), wide, tall); }
        Box Pic(int i) => Tile(i) is var q ? new(q.Cx - pw / 2, q.Y, pw, ph) : default;

        // What there is to read and to watch.
        void Again() => App.Go(new Story(App));
        float line = y - 50, at = X;
        void Small(string id, string label, Action go) { float tw = Ui.Wide(label, 17); Press(id, new(at, line, tw, 38), label, go, Desktop.Look.Paper, 17); at += tw + 8; }
        Small("tale", "The tale so far", () => App.Lay(new Book(App, Theme.Tale.SoFar(App.Save.Way, App.Save.Tale), () => { })));
        Small("books", "The books", Books);
        float watch = Watch.Wide(D, "Watch a battle", 17);
        Watch.Offer(App, "story", at + watch, line + 19, Again, label: "Watch a battle", high: 38);
        at += watch + 8;
        Small("learn", "Play the lesson", () => Tutor.Start(App, Lessons.Battle.Id, Again));
        at += 10;

        NextStop(new(X, Top + 70, Full, line - 12 - Top - 70), next, list.Length);

        for (int i = 0; i + 1 < list.Length; i++) {
            var (a, c) = (Pic(i), Pic(i + 1));
            var tone = way.Of[list[i].Id] is { Beaten: true } or { Passed: true } ? Crimson : Edge;
            bool down = Spot(i).Row != Spot(i + 1).Row;
            // Down beside the words of the last stop of a row, to the right or to the left between the windows.
            float x0 = down ? X + Full + 3 : (Math.Min(a.R, c.R) + Math.Max(a.X, c.X)) / 2, y0 = down ? a.B : a.Cy;
            if (down) { D.Fill(a.R + 1, a.Cy - 3, x0 - a.R + 1, 5, tone); D.Fill(c.R + 1, c.Cy - 3, x0 - c.R + 1, 5, tone); for (float q = a.Cy + 7; q < c.Cy - 8; q += 10) D.Fill(x0 - 3, q, 5, 6, tone); }
            else for (int k = -1; k < 1; k++) D.Fill(x0 + k * 9 + 2, y0 - 3, 5, 5, tone);
        }
        for (int i = 0; i < list.Length; i++) {
            var boss = list[i];
            bool open = way.Open(boss), here = boss.Id == next?.Id, passed = way.Passed(boss);
            Box q = Tile(i), pic = Pic(i);
            var id = $"boss:{boss.Id}";
            bool hit = Ui.Hit(id, q, open), lit = open && (Ui.Hover(id) || Ui.Marked(id));
            if (here) { D.Fill(new Box(pic.X, pic.Y + 6, pic.W, pic.H).Grow(3), Ink.At(.22)); D.Fill(pic.Grow(4), Gold); }
            else if (lit || (boss.Secret && open)) D.Fill(pic.Grow(3), boss.Secret ? "#7a4cff" : "#c98a1b");
            D.Fill(pic, Ink);
            var inner = pic.Grow(-3);
            if (!open) { D.Shutter(inner, cw, ch); continue; }
            D.Window(boss.Id, inner, cw, ch);
            if (way.Of[boss.Id].Beaten) Check(pic.R - 32, pic.Y + 5);
            D.Text(boss.Name, q.Cx, pic.B + 13, D.Fit(boss.Name, wide, 18), Ink, .5f);
            if (passed) D.Text("Passed by", q.Cx, pic.B + 30, 15.5f, Crimson, .5f); else App.Stars(q.Cx, pic.B + 30, way.Of[boss.Id].Stars.GetValueOrDefault(level), 16);
            var place = Theme.Tale.Stops[boss.Id].Place;
            float size = D.Fit(place, wide + 8, 15.5f, 1);
            if (size < 13) place = Theme.Tale.Stops[boss.Id].Within[4..]; // there is little room
            D.Text(place, q.Cx, pic.B + 47, Math.Max(12, D.Fit(place, wide + 8, 15.5f, 1)), Muted, .5f);
            Ui.Mark(id, pic);
            if (hit) Then = () => Meet(App, boss, (pic.Cx, pic.Cy, pic.H * 1.2f / FigureHigh));
        }

        // Beside it, what comes: a battle that waits is worth more than how it all works.
        if (KeptGames.OfferBattle(App, new(at, line - 5, right - at, 46))) return;
        if (next is null) return;
        Boss[] left = [.. list.Where(way.Passed)];
        var note = "Beat a boss at any difficulty to open the next one." + (left.Length > 0 ? $" You have passed by {(left.Length == 1 ? left[0].Name : $"{left.Length} of them")}. There is one more stop, but only for those who have beaten all {Journey.Stops.Length}."
            : whole ? "" : $" They say something happens when all {Journey.Stops.Length} are beaten.");
        float small = 16;
        while (small > 12 && D.Height(note, small, right - at, 1.1f) > 46) small -= .5f;
        D.Para(note, at, line + 19 - D.Height(note, small, right - at, 1.1f) / 2, right - at, small, Muted, 1.1f);
    }

    static readonly string[] check = [".......XX", "......XXX", "XX...XXX.", "XXX.XXX..", ".XXXXX...", "..XXX....", "...X....."];
    /// <summary>It is beaten.</summary>
    void Check(float x, float y) {
        for (int pass = 0; pass < 2; pass++) for (int j = 0; j < check.Length; j++) for (int i = 0; i < 9; i++) if (check[j][i] == 'X') {
            var b = new Box(x + i * 3, y + j * 3, 3, 3);
            D.Fill(pass == 0 ? b.Grow(2) : b, pass == 0 ? Ink : "#3fa757");
        }
    }
    /// <summary>Where the way goes on: the place as in the book, and beside it who sits there.</summary>
    void NextStop(Box b, Boss? next, int beaten) {
        bool night = next is { Secret: true };
        if (night) D.Fill(b.Grow(3), "#b18af0");
        D.Sheet(b, night ? "#2c1d4d" : "#e9d9b0", 3, 0);
        // Whole pixels if that leaves it large enough.
        float most = (b.H - 24) / BookPlan.PicH, z = D.Even(most);
        if (z < most * .8f) z = most;
        var pic = new Box(b.X + 12, b.Cy - BookPlan.PicH * z / 2, BookPlan.PicW * z, BookPlan.PicH * z);
        float x = pic.R + 26, w = b.R - 20 - x;
        if (next is null) {
            D.Fill(pic.Grow(z), Ink);
            D.Window("end2", pic, BookPlan.PicW, BookPlan.PicH);
            D.Text("The End of the Way", x, b.Y + 50, 32, Crimson);
            D.Para($"All {beaten} are beaten. Whoever wants more finds more stars on the other difficulties.", x, b.Y + 78, w, 20, Ink, 1.25f);
            return;
        }
        D.Scene(next.Id, CardOf(next), pic.X, pic.Y, z, Ui.Now);
        var stop = Theme.Tale.Stops[next.Id];
        bool passed = App.Save.Way.Passed(next);
        var (ink, soft) = night ? ((Color)"#ffe9a8", (Color)"#d9c4f5") : (Ink, Muted);
        var find = App.Save.Tale.Told.Contains(next.Id) ? stop.Arrive : Theme.Say(next.Strategy);
        float size = 20;
        while (size > 15 && 24 + 38 + 30 + D.Height(find, size, w, 1.2f) + 10 + 46 > b.H - 16) size -= .5f;
        float y = b.Cy - (24 + 38 + 30 + D.Height(find, size, w, 1.2f) + 10 + 46) / 2;
        D.Text(night ? "The last stop" : passed ? "You have passed by here" : $"Stop {Array.FindIndex(Journey.Stops, q => q.Id == next.Id) + 1} of {Journey.Stops.Length}", x, y + 11, 17, soft);
        D.Text(stop.Place, x, y + 42, 32, night ? "#ffe27a" : Crimson);
        float nw = D.Text(next.Name + " ", x, y + 74, 20, ink);
        D.Text(next.Title, x + nw, y + 74, D.Fit(next.Title, w - nw, 20), soft);
        y += 92;
        y += D.Para(find, x, y, w, size, ink, 1.2f) + 10;
        var label = $"{(passed ? "Back to" : "On to")} {stop.Within}";
        if (Ui.Button("go", new(x, y, Ui.Wide(label) + 10, 44), label, Desktop.Look.Gold)) Then = () => Meet(App, next);
        Ui.First("go");
    }
}
