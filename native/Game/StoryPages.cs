// The way of story mode (storypage.tsx, D-196): all stops in their order, like steps on a map. Above it stands where you are: the
// piece of the tale that is due, letter by letter, then the next stop. Whoever is in a hurry clicks on a boss. And the tale so
// far, to read it again.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed class Story : Page {
    static readonly Dictionary<string, Suit> suits = new() { ["goblin"] = Suit.Clubs, ["witch"] = Suit.Clubs, ["crusader"] = Suit.Diamonds, ["basilisk"] = Suit.Clubs, ["hydra"] = Suit.Spades, ["sphinx"] = Suit.Diamonds, ["dragon"] = Suit.Hearts, ["lich"] = Suit.Spades,
        ["queen"] = Suit.Hearts, ["golem"] = Suit.Diamonds, ["kraken"] = Suit.Spades, ["giant"] = Suit.Clubs, ["siren"] = Suit.Hearts, ["demon"] = Suit.Hearts, ["king"] = Suit.Diamonds };
    /// <summary>The boss as it is; it moves and sounds like the card with its picture.</summary>
    public static Card CardOf(Boss b) => AsCard(b) with { Boss = (byte)(1 + Bosses.All.TakeWhile(x => x.Id != b.Id).Count()) };
    /// <summary>Its card in the deck.</summary>
    public static Card AsCard(Boss b) => b.Card == "wizard" ? Card.Wizard(1) : b.Card == "jester" ? Card.Jester(1) : Card.Number(suits.GetValueOrDefault(b.Id, Suit.Hearts), int.Parse(b.Card));
    /// <summary>For the solo page: how far the story is, who comes next, and three faces for the picture.</summary>
    public static (int Beaten, Boss[] List, Boss? Next, Boss[] Faces) SoFar(Save s) {
        var way = s.Way;
        Boss[] list = [.. way.Listed.Select(Theme.Dress)];
        var next = way.Next();
        int i = Array.FindIndex(Journey.Stops, b => b.Id == next?.Id), mid = Math.Clamp(i < 0 ? Journey.Stops.Length - 2 : i, 1, Journey.Stops.Length - 2);
        return (list.Count(b => way.Of[b.Id].Beaten), list, next is null ? null : Theme.Dress(next), Journey.Stops[(mid - 1)..(mid + 2)]);
    }

    /// <summary>What is told now, on which page, since when, and whether the reader was faster.</summary>
    string? what;
    int page;
    double since;
    bool all;
    public Story(App app) : base(app) => (what, since) = (app.Save.Tale.Now, app.Ui.Now + 250);
    public override void Dressed() => page = 0;
    protected override float Full => RoadPage.Broad(D);

    const int Across = 9;
    const float Gap = 15, Now = 128;
    /// <summary>The way goes to the right in the first row and back in the next.</summary>
    static (int Row, int Col) Spot(int i) => (i / Across, i / Across % 2 == 0 ? i % Across : Across - 1 - i % Across);

    /// <summary>The last one waits to make his entrance.</summary>
    bool Waits => App.Save.Way.Listed.Any(b => b.Secret) && App.Save[Summon.SeenKey] is null;
    /// <summary>Told, or the player has gone on without it.</summary>
    void Told() { if (what is not null) App.Save.Tale = App.Save.Tale.Tell(what); }

    protected override void Inside() {
        var s = App.Save;
        var way = s.Way;
        var level = s.Level;
        Boss[] list = [.. way.Listed.Select(Theme.Dress)];
        bool whole = list.Length > Journey.Stops.Length;
        var next = way.Next() is { } n ? Theme.Dress(n) : null;
        float right = X + Full;
        float w = D.Text("Story mode", X, Top + 22, 40, Ink);
        var tag = $"{list.Count(b => way.Of[b.Id].Stars.GetValueOrDefault(level) > 0)} of {list.Length} beaten on {level}";
        D.Sheet(new(X + w + 14, Top + 9, D.Width(tag, 18) + 20, 29), Light, 2, 0);
        D.Text(tag, X + w + 24, Top + 23, 18, Ink);
        float levels = Enum.GetValues<Difficulty>().Sum(l => Ui.Wide(l.ToString()) + 3) - 9;
        App.Levels(right - levels, Top + 3);
        D.Para(Theme.Story(whole) ?? (whole ? "The Jester was only the messenger. The one who dealt the first card has taken his seat."
            : "The Jester has challenged the whole kingdom, and it is a long way to his table. Points you score hurt your opponent, points you lose hurt you."), X, Top + 48, Full - levels - 30, 18, Muted, 1.05f);

        // Where you are.
        var b = new Box(X, Top + 96, Full, Now);
        if (App.Cover is null && Waits && what is null or "begin") Then = () => Entrance.Choose(App, list[^1]);
        bool night = what is null && next is { Secret: true };
        D.Sheet(b, night ? "#2c1d4d" : "#e2d1a4", 3, 0);
        if (what is not null) Telling(b); else Next(b, next, night, list.Length);

        // The way.
        float y = b.B + 20, h = Math.Min(176, (Bottom - 60 - y - 24) / 2), wide = (Full - (Across - 1) * Gap) / Across, z = Math.Min(.5f, (h - 74) / CardH);
        Box Tile(int i) { var (row, col) = Spot(i); return new(X + col * (wide + Gap), y + row * (h + 24), wide, h); }
        for (int i = 0; i + 1 < list.Length; i++) {
            var (a, c) = (Tile(i), Tile(i + 1));
            var tone = way.Of[list[i].Id] is { Beaten: true } or { Passed: true } ? Crimson : Edge;
            bool down = Spot(i).Row != Spot(i + 1).Row;
            float x0 = down ? a.Cx : Math.Min(a.R, c.R), y0 = down ? a.B + 5 : a.Cy;
            for (int k = 0; k < (down ? 3 : 2); k++) D.Fill(down ? x0 - 2 : x0 + 2 + k * 7, down ? y0 + k * 7 : y0 - 2, 4, 4, tone);
        }
        for (int i = 0; i < list.Length; i++) {
            var boss = list[i];
            bool open = way.Open(boss), here = boss.Id == next?.Id, passed = way.Passed(boss);
            var q = Tile(i);
            var id = $"boss:{boss.Id}";
            bool hit = Ui.Hit(id, q, open), up = open && (Ui.Hover(id) || Ui.Marked(id));
            if (here || (boss.Secret && open)) D.Fill(q.Grow(4), boss.Secret ? "#b18af0" : Gold);
            D.Sheet(q, !open ? "#ded0aa" : boss.Secret ? "#2c1d4d" : here ? "#f6dc95" : up ? "#fff6dd" : Light, 3, open ? 4 : 0);
            var card = (X: q.Cx, Y: q.Y + 8 + CardH * z / 2 - (up ? 3 : 0), Z: z);
            if (App.Cover is Entrance e && e.Boss.Id == boss.Id) { } // its card has left the tile
            else if (open) D.Card(CardOf(boss), card.X, card.Y, z); else D.Back(card.X, card.Y, z, a: .5);
            float below = q.Y + 14 + CardH * z;
            var name = open ? boss.Name : $"Boss {i + 1}";
            var (ink, soft) = boss.Secret ? ((Color)"#ffe9a8", (Color)"#d9c4f5") : (Ink, Muted);
            D.Text(name, q.Cx, below + 8, D.Fit(name, wide - 10, 18), ink, .5f);
            if (open) {
                var place = Theme.Tale.Stops[boss.Id].Place.Replace("The ", ""); // there is little room
                D.Text(place, q.Cx, below + 25, D.Fit(place, wide - 8, 14.5f, 10), soft, .5f);
                App.Stars(q.Cx, below + 41, way.Of[boss.Id].Stars.GetValueOrDefault(level), 15);
            } else D.Text("Locked", q.Cx, below + 26, 15, Muted, .5f);
            if (way.Of[boss.Id].Beaten) Honours.Tick(D, new(q.R - 27, q.Y + 6, 23, 18));
            if (passed) { var band = new Box(q.X + 5, q.Y + 38, q.W - 10, 22); D.Sheet(band, Wood, 2, 0); D.Text("Passed by", band.Cx, band.Cy, 15, Cream, .5f); }
            Ui.Mark(id, q);
            if (hit) { if (boss.Secret && Waits) Then = () => { Told(); Entrance.Choose(App, boss); }; else Then = () => { Told(); Entrance.Choose(App, boss, card); }; }
        }

        // Below it: the way back, and what there is to read and to watch.
        void Again() => App.Go(new Story(App));
        Back(() => App.Go(new Solo(App)));
        float at = X + 98;
        if (what != "begin") { float tw = Ui.Wide("The tale so far", 17); Press("tale", new(at, Bottom - 44, tw, 44), "The tale so far", () => { Told(); App.Go(new TaleBook(App)); }, Desktop.Look.Paper, 17); at += tw + 10; }
        float lesson = Ui.Wide("Play the lesson", 17);
        Press("learn", new(at, Bottom - 44, lesson, 44), "Play the lesson", () => Tutor.Start(App, Lessons.Battle.Id, Again), Desktop.Look.Paper, 17);
        at += lesson + 10;
        float watch = Watch.Wide(D, "Watch a battle", 17);
        Watch.Offer(App, "story", at + watch, Bottom - 22, Again, label: "Watch a battle", high: 44);
        at += watch + 16;
        // A battle that waits is worth more than how it all works.
        if (KeptGames.OfferBattle(App, new(at, Bottom - 48, right - at, 52))) return;
        if (next is null) return;
        Boss[] left = [.. list.Where(way.Passed)];
        var note = "Beat a boss at any difficulty to open the next one." + (left.Length > 0 ? $" You have passed by {(left.Length == 1 ? left[0].Name : $"{left.Length} of them")}. There is one more stop, but only for those who have beaten all {Journey.Stops.Length}."
            : whole ? "" : $" They say something happens when all {Journey.Stops.Length} are beaten.");
        float size = 16;
        while (size > 12 && D.Height(note, size, right - at, 1.1f) > 48) size -= .5f;
        D.Para(note, at, Bottom - 22 - D.Height(note, size, right - at, 1.1f) / 2, right - at, size, Muted, 1.1f);
    }

    /// <summary>One piece of the tale after the other. A first press says all of it, the next one goes on.</summary>
    void Telling(Box b) {
        var pages = Theme.Tale.Pages(what!);
        var (title, text, boss) = pages[Math.Min(page, pages.Length - 1)];
        Picture(b, boss is null ? null : Bosses.ById(boss));
        bool more = page < pages.Length - 1;
        float x = b.X + 100, room = b.W - 100 - 200, size = 19;
        while (size > 15 && D.Height(text, size, room, 1.14f) > b.H - 42) size -= .5f;
        D.Text(title, x, b.Y + 20, 23, Crimson);
        double t = all ? 1e9 : Ui.Now - since;
        D.Speak(text, x, b.Y + 36, room, size, 1.14f, t);
        bool said = D.Calm || Spoken.Said(text, t) >= text.Length;
        void Go() {
            if (!said) { all = true; return; }
            all = false;
            since = Ui.Now;
            if (more) { page++; return; }
            Done();
        }
        void Done() {
            Told();
            (what, page, since, all) = (App.Save.Tale.Now, 0, Ui.Now, false);
            if (what is null && Waits) Then = () => Entrance.Choose(App, Bosses.All.First(x => x.Secret));
        }
        var last = what == "begin" ? "Set out" : Waits ? "Who is there?" : "Go on";
        if (Ui.Button("go", new(b.R - 176, b.Y + (pages.Length > 1 ? 18 : 40), 158, 46), more ? "Go on" : last, Desktop.Look.Gold)) Go();
        Ui.First("go");
        if (pages.Length == 1) return;
        D.Text($"{page + 1} of {pages.Length}", b.R - 28, b.Y + 92, 16, Muted, 1);
        if (more && Ui.Button("skip", new(b.R - 176, b.Y + 76, 80, 34), "Skip", Desktop.Look.Paper, size: 17)) Done();
    }
    void Picture(Box b, Boss? boss) {
        const float z = .48f;
        if (boss is not null) D.Card(CardOf(boss), b.X + 50, b.Cy, z); else D.Back(b.X + 50, b.Cy, z);
    }
    /// <summary>Where the way goes on.</summary>
    void Next(Box b, Boss? next, bool night, int beaten) {
        bool gone = App.Cover is Entrance e && e.Boss.Id == next?.Id;
        if (!gone) Picture(b, next);
        float x = b.X + 100;
        if (next is null) {
            D.Text("The End of the Way", x, b.Y + 40, 26, Crimson);
            D.Text($"All {beaten} are beaten. Whoever wants more finds more stars on the other difficulties.", x, b.Y + 74, 19, Ink);
            return;
        }
        var stop = Theme.Tale.Stops[next.Id];
        bool passed = App.Save.Way.Passed(next);
        D.Text(stop.Place, x, b.Y + 42, 28, night ? "#ffe27a" : Crimson);
        float w = D.Text(next.Secret ? "The last stop: " : passed ? "You have passed by here: " : $"Stop {Array.FindIndex(Journey.Stops, q => q.Id == next.Id) + 1} of {Journey.Stops.Length}: ", x, b.Y + 78, 20, night ? "#d9c4f5" : Muted);
        D.Text($"{next.Name} {next.Title}", x + w, b.Y + 78, D.Fit($"{next.Name} {next.Title}", b.W - 96 - w - 330, 20), night ? "#ffe9a8" : Ink);
        var label = $"{(passed ? "Back to" : "On to")} {stop.Within}";
        float wide = Math.Min(330, Ui.Wide(label) + 10);
        if (Ui.Button("go", new(b.R - wide - 18, b.Cy - 24, wide, 48), label, Desktop.Look.Gold)) Then = () => Entrance.Choose(App, next, (b.X + 50, b.Cy, .48f));
        Ui.First("go");
    }
}

/// <summary>Everything that has been told, to read it again.</summary>
public sealed class TaleBook(App app) : Page(app) {
    float pos, want, tall;
    protected override float Full => 760;
    protected override void Inside() {
        D.Text("The tale so far", X, Top + 14, 40, Ink);
        var view = new Box(X, Top + 50, Full, Bottom - 58 - (Top + 50));
        float far = Math.Max(0, tall - view.H);
        // The arrows scroll as long as there is more to see.
        if (want < far - 1 && Ui.Pressed(Key.Down)) want += 90;
        if (want > 1 && Ui.Pressed(Key.Up)) want -= 90;
        if (Ui.Pressed(Key.PageDown)) want += 400;
        if (Ui.Pressed(Key.PageUp)) want -= 400;
        if (Ui.Pressed(Key.Home)) want = 0;
        if (Ui.Pressed(Key.End)) want = far;
        if (Ui.Active && Ui.Rolled != 0) want -= Ui.Rolled * 90;
        want = Math.Clamp(want, 0, far);
        pos = App.Calm || Math.Abs(want - pos) < .5f ? want : pos + (want - pos) * (1 - MathF.Exp(-(float)Ms / 70));
        D.Clip(view);
        const float size = 20, line = 1.2f;
        float y = view.Y - pos + 4, w = view.W - 40;
        foreach (var (title, boss, texts) in Theme.Tale.SoFar(App.Save.Way, App.Save.Tale)) {
            float tw = D.Text(title, X, y + 14, 25, Crimson);
            if (boss is not null) D.Text(Theme.Dress(Bosses.ById(boss)).Name, X + tw + 12, y + 16, 18, Muted);
            y += 32;
            foreach (var text in texts) {
                float h = D.Height(text, size, w, line);
                if (y + h > view.Y && y < view.B) D.Para(text, X, y, w, size, Ink, line);
                y += h + 9;
            }
            y += 14;
        }
        tall = y - (view.Y - pos);
        D.Unclip();
        if (far > 0 && Ui.Scrollbar("scroll", new(view.R - 14, view.Y, 14, view.H), pos, view.H, tall, false) is { } to) want = pos = to;
        Back(() => App.Go(new Story(App)));
        Ui.First("back");
    }
}
