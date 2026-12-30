// Your own statistics (statspage.tsx and stats.ts in the web app, D-110): the page with your numbers, and what keeps them
// in the save file. What counts, and that it counts once, is decided in the engine (Stats.cs).
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

/// <summary>Counts one game while it is played: every table has its own, so a game started again is another one. `known`: a game that can be opened more than once (the day's), and is still one.</summary>
public sealed class Counter(App app, Opponents against, string? known = null) {
    public const string Key = "jg-stats";
    /// <summary>Online the others can change, and a bot may have played some rounds for you: those don't count.</summary>
    public Opponents Against = against;
    public int[] BotRounds = [];
    // Not the seed: the same cards can be played more than once.
    public string Id => id;
    readonly string id = known ?? New();
    /// <summary>A name for a game that nobody has played.</summary>
    public static string New() => $"{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds():x}-{Random.Shared.Next():x}";
    int rounds;
    bool? ended;
    /// <summary>`won`: null until the game is over.</summary>
    public void Look(Game g, int me, bool? won) {
        if (g.History.Count == rounds && won == ended) return;
        (rounds, ended) = (g.History.Count, won);
        var was = app.Save[Key];
        var before = Stats.Read(was);
        var after = before.Count(new(id, Against, me, g.Players[me].Id, g.Config.Mods, g.History, won, BotRounds));
        if (!ReferenceEquals(after, before)) app.Save[Key] = after.Text(was);
    }
}

public sealed class StatsPage(App app) : Page(app) {
    Stats stats = Stats.Read(app.Save[Counter.Key]);
    bool asking;

    /// <summary>Three bars, one letter for every pixel, in the colours of the web version's button.</summary>
    static readonly string[] icon = ["................", "...........KKKK.", "...........KddK.", "...........KddK.", "......KKKK.KddK.", "......KbbK.KddK.", "......KbbK.KddK.", ".KKKK.KbbK.KddK.", ".KaaK.KbbK.KddK.", ".KaaK.KbbK.KddK.", ".KaaK.KbbK.KddK.", "KKKKKKKKKKKKKKKK", "KWWWWWWWWWWWWWWK", "KKKKKKKKKKKKKKKK"];
    /// <summary>What is on the button that leads here.</summary>
    public static void Label(Draw d, Box b, Color c) {
        const float dot = 1.625f;
        float x0 = b.X + 14, y0 = b.Cy - icon.Length * dot / 2 - 1;
        for (int y = 0; y < icon.Length; y++) for (int x = 0, to; x < 16; x = to) {
            char k = icon[y][x];
            for (to = x + 1; to < 16 && icon[y][to] == k;) to++;
            if (k != '.') d.Fill(x0 + x * dot, y0 + y * dot, (to - x) * dot, dot, k switch { 'a' => "#d95763", 'b' => Gold, 'd' => "#4a7fc1", 'W' => "#d9a066", _ => Ink });
        }
        d.Text("Statistics", x0 + 36, b.Cy, 20, c);
    }

    static string Points(long? n) => n is not { } x ? "–" : x < 0 ? $"−{-x}" : $"{x}";
    static string Percent((long Hits, long Made) b) => b.Made == 0 ? "–" : $"{Math.Floor(b.Hits / (double)b.Made * 100 + .5):0}%";

    protected override void Inside() {
        Head("Your statistics", "Only on this device. Nothing is sent anywhere.");
        var all = stats.All;
        var bids = all.AllBids;
        bool empty = bids.Made == 0 && all.Games == 0;
        const string counts = "A round counts as soon as it is over, a game when you play it to its end. With another person at the table it is a game against people. Not counted: games in teams or with chaos, Sealed Fate, the lessons, rounds in which the Jester's wheel or a boss brings chaos, and online rounds that a bot played for you while you were away.";
        float top = Top + 84, note = Bottom - 58 - D.Height(counts, 17, Wide, 1.12f);
        D.Para(counts, X, note, Wide, 17, Muted, 1.12f);
        if (empty) {
            D.Sheet(new(X, top, Wide, 84), Light, 3, 4);
            D.Para("Nothing here yet. Finish a round against bots, friends or a boss, and your numbers appear.", X + 20, top + 16, Wide - 40, 20, Ink, 1.25f);
        } else Numbers(all, bids, top, note - 14);

        Back(() => App.Go(new Solo(App)));
        if (!empty && Danger("zero", new(X + 96, Bottom - 44, Ui.Wide("Start from zero"), 44), "Start from zero")) asking = true;
        Ui.First("back");
        if (asking) Ask();
    }

    void Numbers(Tally all, (long Hits, long Made) bids, float top, float bottom) {
        (string Name, string Value, string About)[] tiles = [
            ("Games", $"{all.Games}", "played to the end"), ("Wins", $"{all.Wins}", all.Games > 0 ? $"{Percent((all.Wins, all.Games))} of your games" : "none yet"), ("Bids come true", Percent(bids), $"{bids.Hits} of {bids.Made}"),
            ("Longest row", $"{stats.LongestRow}", stats.Row > 1 ? $"bids; now {stats.Row}" : "bids that came true"), ("Best round", Points(all.BestRound), "points"), ("Best game", Points(all.BestGame), "points"),
        ];
        int[] made = [.. Enumerable.Range(0, all.Bids.Length).Where(b => all.Bids[b].Made > 0)];
        const float half = 408, title = 30, head = 27, foot = 3, gap = 11;
        // The tiles lie over both tables. With so many different bids that their rows would get too low, the bids have a side for themselves.
        bool beside = (bottom - top - 2 * (72 + gap) - title - head - foot) / made.Length < 23;
        int across = beside ? 2 : 3;
        float w = ((beside ? half : Wide) - gap * (across - 1)) / across, h = beside ? 84 : 72, below = top + tiles.Length / across * (h + gap) + 1;
        for (int i = 0; i < tiles.Length; i++) {
            var b = new Box(X + i % across * (w + gap), top + i / across * (h + gap), w, h);
            var (name, value, about) = tiles[i];
            D.Sheet(b, Light);
            D.Text(name, b.X + 14, b.Y + 18, 19, Ink);
            float wide = D.Text(value, b.X + 14, b.Y + (beside ? 43 : 48), D.Fit(value, w - 28, beside ? 30 : 34), Ink);
            var (x, y) = beside ? (b.X + 14, b.B - 16) : (b.X + 24 + wide, b.Y + 51);
            if (x < b.R - 40) D.Text(about, x, y, D.Fit(about, b.R - 10 - x, 18), Muted);
        }

        var against = Enum.GetValues<Opponents>();
        Rows(X + (beside ? 0 : Wide - half), below, "Against whom", [("", 14), ("Games", 192), ("Wins", 272), ("Bids true", half - 14)], Math.Min(33, (bottom - below - title - head - foot) / 3),
            [.. against.Select(o => (string[])[$"{o}", $"{stats[o].Games}", $"{stats[o].Wins}", Percent(stats[o].AllBids)])]);
        float right = beside ? X + Wide - half : X, y0 = beside ? top : below, row = Math.Min(33, (bottom - y0 - title - head - foot) / Math.Max(1, made.Length));
        if (made.Length > 0) Rows(right, y0, "Bid by bid", [("Bid", 14), ("Made", 190), ("Came true", half - 14)], row, [.. made.Select(b => (string[])[$"{b}", $"{all.Bids[b].Made}", Percent(all.Bids[b])])], (i, y) => {
            var bar = Box.Mid(right + 272, y, 112, Math.Min(12, row - 6));
            D.Sheet(bar, Paper, 2, 0);
            D.Fill(bar.X + 2, bar.Y + 2, (bar.W - 4) * all.Bids[made[i]].Hits / all.Bids[made[i]].Made, bar.H - 4, Green);
        });

        // A table: the first column begins at its number, the others end there.
        void Rows(float x, float y, string name, (string Name, float At)[] columns, float row, string[][] rows, Action<int, float>? more = null) {
            D.Text(name, x, y + 12, 24, Ink);
            var b = new Box(x, y + title, half, head + row * rows.Length + foot);
            D.Sheet(b, Light, 3, 0);
            float size = Math.Min(19, row - 1);
            void Line(string[] words, float mid, float size, Color first, Color c) {
                for (int i = 0; i < words.Length; i++) D.Text(words[i], x + columns[i].At, mid, i == 0 ? size : D.Fit(words[i], i == columns.Length - 1 ? 78 : 86, size, 8), i == 0 ? first : c, i == 0 ? 0 : 1);
            }
            Line([.. columns.Select(c => c.Name)], b.Y + head / 2 + 1, 17, Muted, Muted);
            for (int i = 0; i < rows.Length; i++) {
                float at = b.Y + head + i * row;
                D.Fill(x + 3, at - 1, half - 6, 2, i == 0 ? Ink : Edge);
                Line(rows[i], at + row / 2, size, Ink, Ink);
                more?.Invoke(i, at + row / 2);
            }
        }
    }

    /// <summary>A button for what loses something.</summary>
    bool Danger(string id, Box b, string label) => Ui.Button(id, b, "", inside: (q, _) => { D.Fill(q.Grow(-3), Ui.Hover(id) || Ui.Marked(id) ? "#b3281c" : Red); D.Text(label, q.Cx, q.Cy, 20, Cream, .5f); });

    /// <summary>The safe answer is first, so that Enter never deletes anything by accident.</summary>
    void Ask() {
        using var _ = Ui.Layer();
        const string about = "All your statistics on this device are deleted. This can't be undone. Your progress in story mode stays.", yes = "Delete my statistics";
        var b = Ui.Panel(560, 178 + D.Height(about, 20, 500), "Start from zero?");
        D.Para(about, b.X, b.Y + 6, b.W, 20, Ink, 1.2f, .5f);
        float w = Ui.Wide(yes), left = b.Cx - (w + 122) / 2;
        if (Ui.Button("no", new(left, b.B - 40, 110, 44), "Cancel") || Ui.Shut()) asking = false;
        if (Danger("yes", new(left + 122, b.B - 40, w, 44), yes)) {
            stats = stats.FromZero();
            App.Save[Counter.Key] = stats.Text();
            asking = false;
        }
        Ui.First("no");
    }
}
