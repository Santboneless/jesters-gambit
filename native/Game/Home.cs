// The page the program begins with (homepanels.tsx, D-207): three squares, for whoever plays alone, for today, and for playing with
// others. In every line stands how it is going there. And the page of free play (solomenu.tsx): the game, Sealed Fate, and the
// eight twists.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed class Home : Page {
    protected override float Full => RoadPage.Broad(D);
    static readonly Card[] cards = [Card.Number(Suit.Hearts, 13), Card.Wizard(1), Card.Number(Suit.Spades, 12), Card.Jester(1), Card.Number(Suit.Clubs, 7)];
    static readonly RoadLevel[] roads = Enum.GetValues<RoadLevel>();
    readonly Runs runs;
    readonly string story, free, road;
    string? today;
    (string What, string State, bool Done, bool Fresh) daily, weekly;
    string streak = "";
    const float Gap = 16;

    public Home(App app) : base(app) {
        runs = RoadWay.Load(app);
        var (beaten, list, next, _) = Story.SoFar(app.Save);
        story = KeptGames.StoryNote(app) ?? (next is null ? $"All {list.Length} beaten!" : next.Secret ? "All sixteen beaten. But someone else is waiting…" : $"{(beaten == 0 ? "First up" : "Next")}: {next.Name} {next.Title}");
        free = KeptGames.FreeNote(app) ?? $"Against bots, with {FreeGames.Twists.Length} twists to choose from";
        // The hardest road you have been on says the most.
        road = runs.Run is { } run ? $"On the way: {RoadScore.BossesText(run.Bosses, run.Level)}, {Numbers.Big(run.Life)} life"
            : runs.Best.Count > 0 && roads.Last(runs.Best.ContainsKey) is var top ? $"Your best on {top}: {runs.Best[top].Text(top)}" : runs.EndlessOpen ? "Boss after boss, one life" : "Up to 15 bosses, one life";
    }

    /// <summary>What has been played says so, and what it was worth; the rest is still to be done.</summary>
    static string State(SavedDay? d, bool old) => d?.Result is { } r ? $"Played: {r.ToString().Split(", ")[0]}" : d?.Moves.Length > 0 ? "Begun: go on playing" : old ? "Still open" : "Not played yet";
    /// <summary>Read again only when midnight comes while this page is open.</summary>
    void Look() {
        var now = App.Today();
        if (now == today) return;
        today = now;
        var (days, weeks) = (DailyDeal.Load(App), WeeklyChallenge.Load(App));
        var (day, week) = (Daily.DayToPlay(days, now), Weekly.WeekToPlay(weeks, now));
        var (d, w) = (days.GetValueOrDefault(day), weeks.GetValueOrDefault(week));
        bool here = week == Weekly.MondayOf(now);
        daily = (day == now ? $"{Daily.RoundsText(day)}, the same for everybody" : $"The deal of {Daily.Label(day)} isn't finished", State(d, day != now), d?.Result is not null, false);
        weekly = ($"{(here ? "" : "Last week: ")}{Theme.Say(Weekly.MixOf(week).Title)}", State(w, !here), w?.Result is not null, weeks.Count == 0);
        streak = Honours.StreakNow(App).InARow;
    }
    public override void Dressed() => today = null;

    protected override void Inside() {
        Look();
        // The name of the game, and some of those who play in it.
        const float z = .4f;
        D.Text("Jester's Gambit", D.W / 2, Top + 22, 46, Ink, .5f);
        for (int i = 0; i < cards.Length; i++) D.Card(cards[i], D.W / 2 + (i - 2) * (CardW * z + 12), Top + 54 + CardH * z / 2, z);
        var about = Theme.Say("Bid exactly the tricks you'll win. Sorcerers always win, Jesters never do.");
        D.Text(about, D.W / 2, Top + 66 + CardH * z, 19, Muted, .5f);

        float top = Top + 86 + CardH * z, w = (Full - 2 * Gap) / 3;
        Box Square(int i, string name) {
            var b = new Box(X + i * (w + Gap), top, w, Bottom - 44 - Gap - top);
            D.Sheet(b, Light);
            D.Text(name, b.X + 17, b.Y + 25, 28, Ink);
            return new(b.X + 17, b.Y + 48, b.W - 34, b.H - 48 - 19);
        }
        var solo = Square(0, "Solo");
        float h = (solo.H - 2 * 12) / 3;
        Box Line(Box of, int i, float high) => new(of.X, of.Y + i * (high + 12), of.W, high);
        Way("story", "story", Line(solo, 0, h), "Story mode", story, () => App.Go(new Story(App)));
        // A game that waits stands on the page where one is set up.
        Way("free", "round", Line(solo, 1, h), "Free play", free, () => { if (KeptGames.FreeNote(App) is null) App.Go(new FreeGames(App)); else App.Go(new FreePlay(App)); });
        Way("road", "road", Line(solo, 2, h), "The Road", road, () => RoadWay.Go(App), fresh: runs.Run is null && runs.Last is null && runs.Best.Count == 0);

        var now = Square(1, "Today");
        D.Text(Daily.Label(App.Today()), now.X + D.Width("Today", 28) + 12, now.Y - 21, 20, Muted);
        D.Text(streak, now.R, now.Y - 21, 18, Crimson, 1);
        h = (now.H - 12) / 2;
        var clock = DateTime.Now;
        Way("daily", "daily", Line(now, 0, h), "Daily deal", daily.What, () => DailyDeal.Open(App), daily.State, $"New cards {Daily.Until(false, clock)}", daily.Done);
        Way("weekly", "weekly", Line(now, 1, h), "Weekly challenge", weekly.What, () => WeeklyChallenge.Open(App), weekly.State, $"New rules {Daily.Until(true, clock)}", weekly.Done, weekly.Fresh);

        // Online it is another page: a name, a room, a code or a link.
        var multi = Square(2, "Multiplayer");
        float line = multi.Y;
        line += D.Para("With friends at one table, in the browser or in this program: open a room, or join theirs with its code or a link.", multi.X, line, multi.W, 19, Muted, 1.12f) + 8;
        line += D.Para("Or meet others of your strength in ranked play.", multi.X, line, multi.W, 19, Muted, 1.12f);
        float big = Math.Min(144, MathF.Floor((multi.B - 50 - 16 - line - 12) / 24) * 24);
        if (big >= 48) Guide.Sign(D, "online", Box.Mid(multi.Cx, (line + multi.B - 50) / 2, big, big));
        Press("online", new(multi.X, multi.B - 50, multi.W, 50), App.Net.Seated ? "Back to your room" : "Play online", App.Net.Enter, Desktop.Look.Gold, 22);

        // The rest in one row, in the middle.
        (string Id, string Label, Action Go, Action<Box, Color>? Icon)[] foot = [
            ("guide", "How to play", () => App.Go(new Guide(App, App.Home, leads: true)), (b, c) => Icon("emblem", "How to play", b, c)), ("honours", "Achievements", () => App.Go(new HonoursPage(App)), (b, c) => Icon("ranked", "Achievements", b, c)),
            ("stats", "Statistics", () => App.Go(new StatsPage(App)), (b, c) => StatsPage.Label(D, b, c)), ("settings", "Settings", () => App.Go(new SettingsPage(App)), (b, c) => { SettingsPage.Gear(D, b.X + 28, b.Cy, c); D.Text("Settings", b.X + 50, b.Cy, 20, c); }),
            ("quit", "Quit the game", App.Quit, null),
        ];
        void Icon(string sign, string label, Box b, Color c) { Guide.Sign(D, sign, new(b.X + 13, b.Cy - 14, 28, 28)); D.Text(label, b.X + 50, b.Cy, 20, c); }
        const float each = 176, between = 14;
        float x = D.W / 2 - (foot.Length * (each + between) - between) / 2;
        foreach (var (id, label, go, icon) in foot) { Press(id, new(x, Bottom - 44, each, 44), icon is null ? label : "", go, inside: icon); x += each + between; }
        Ui.First("story");
        if (Ui.Pressed(Key.Esc)) Then = () => App.Go(new Title(App));
    }

    /// <summary>A sign, a name, and how it stands: one click. `state` and `until` only for what there is to do today.</summary>
    void Way(string id, string sign, Box b, string name, string line, Action go, string? state = null, string? until = null, bool done = false, bool fresh = false) {
        if (Ui.Button(id, b, "", Desktop.Look.Paper, inside: (q, _) => {
            const float pic = 48;
            float x = q.X + 14 + pic + 14, room = q.R - 12 - x, size = 18;
            float High(float s) => 27 + D.Height(line, s, room, 1.1f) + (state is null ? 0 : 2 * (s + 4) + 3);
            while (size > 14 && High(size) > q.H - 14) size -= .5f;
            float y = q.Cy - High(size) / 2;
            Guide.Sign(D, sign, new(q.X + 14, q.Cy - pic / 2, pic, pic));
            if (done) Honours.Tick(D, new(q.X + 14 + pic - 18, q.Cy + pic / 2 - 17, 27, 21));
            D.Text(name, x, y + 11, 24, Ink);
            y += 27;
            y += D.Para(line, x, y, room, size, Muted, 1.1f);
            if (state is null) return;
            D.Text(state, x, y + size * .5f + 5, D.Fit(state, room, size), done ? Green : Crimson);
            D.Text(until!, x, y + size * 1.5f + 9, D.Fit(until!, room, size), Muted);
        })) Then = go;
        if (fresh) Fresh(D, b.R - 40, b.Y - 10);
    }
    /// <summary>A small sign on what somebody hasn't tried yet.</summary>
    static void Fresh(Draw d, float x, float y) { var q = new Box(x, y, 46, 24); d.Sheet(q, Crimson, 2, 0); d.Text("New", q.Cx, q.Cy, 17, Cream, .5f); }
}

/// <summary>Free play: a normal game against bots, Sealed Fate beside it, and the twists, each with its sign and its words. A click leads straight to setting up a game with it.</summary>
public sealed class FreeGames(App app) : Page(app) {
    protected override float Full => RoadPage.Broad(D);
    public static readonly string[] Twists = ["wheel", "halfblind", "sidebets", "chaos", "sword", "teams", "stacked", "big"];
    static readonly Card[] fan = [Card.Number(Suit.Spades, 7), Card.Wizard(1), Card.Number(Suit.Hearts, 11)];
    const float Gap = 16;

    protected override void Inside() {
        Head("Free play", "You against bots, whenever you like.", App.Home);
        void Here() => App.Go(new FreeGames(App));
        float w = (Full - Gap) / 2, top = Top + 88, high = 274;
        void Game(int i, string id, string show, string name, string line, string note, string label, Desktop.Look look, Action<Box> picture, Action go) {
            var b = new Box(X + i * (w + Gap), top, w, high);
            D.Sheet(b, Light);
            var stage = new Box(b.X + 3, b.Y + 3, b.W - 6, 92);
            D.Fill(stage, "#241c33");
            D.Fill(stage with { Y = stage.B - 23, H = 23 }, Ink);
            D.Fill(stage with { Y = stage.B - 20, H = 20 }, "#1c2b23");
            D.Clip(stage);
            picture(stage);
            D.Unclip();
            D.Fill(stage with { Y = stage.B, H = 3 }, Ink);
            float x = b.X + 17, room = b.W - 34, y = stage.B + 14;
            D.Text(name, x, y + 12, 26, Ink);
            Watch.Offer(App, show, b.R - 14, y + 11, Here, high: 30);
            y += 32;
            y += D.Para(line, x, y, room, 18, Ink, 1.1f) + 4;
            D.Para(note, x, y, room, 17, Muted, 1.1f);
            Press(id, new(x, b.B - 58, room, 44), label, go, look, 21);
        }
        Game(0, "setup", "round", "The game", "You choose how many bots there are, how strong they are, and how long it takes.", KeptGames.FreeNote(App) ?? "Or take one of the twists below.", "Set up a game", Desktop.Look.Gold,
            b => D.Fan(fan, b.Cx, b.Cy + 4, .4f), () => App.Go(new FreePlay(App)));
        Game(1, "sealed", SealedSetup.Chapter, "Sealed Fate", "A game of its own: seals instead of bids, and the fewest points win.", KeptGames.SealedNote(App) ?? "Three to five at the table.", "Play Sealed Fate", Desktop.Look.Wood,
            b => { for (int i = 0; i < 5; i++) SealedTable.Seal(D, i, 1, b.Cx - 2.5f * 62 + 6 + i * 62, b.Cy + (i % 2 == 0 ? -4 : 5), 50); }, () => App.Go(new SealedSetup(App)));

        float y = top + high + 22;
        D.Text("Or with a twist", X, y + 8, 26, Ink);
        y += 30;
        const int across = 4;
        float one = (Full - (across - 1) * 12) / across, tall = (Bottom - y - 12) / 2;
        for (int i = 0; i < Twists.Length; i++) {
            var way = Guide.Mode(Twists[i]);
            var b = new Box(X + i % across * (one + 12), y + i / across * (tall + 12), one, tall);
            if (Ui.Button($"twist:{way.Id}", b, "", Desktop.Look.Paper, inside: (q, _) => {
                Guide.Sign(D, way.Id, new(q.X + 10, q.Y + 10, 48, 48));
                float x = q.X + 68, room = q.R - 10 - x, size = 17;
                D.Text(way.Name, x, q.Y + 22, D.Fit(way.Name, room, 21), Ink);
                var line = Theme.Say(way.Line);
                while (size > 13 && D.Height(line, size, room, 1.1f) > q.H - 48) size -= .5f;
                D.Para(line, x, q.Y + 38, room, size, Muted, 1.1f);
            })) Then = () => Watch.Play(App, way.Id, alone: true);
        }
        Ui.First("setup");
    }
}
