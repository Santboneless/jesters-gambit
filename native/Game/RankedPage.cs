// Ranked play (ranked.tsx, D-150): your rating and its course, looking for a match, and the ladder. The server does the
// matching and the rating. The table of a ranked match is the usual one, with what OnlineTable.cs adds to it.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed class RankedPage : OnlinePage {
    string name;
    /// <summary>The match in the chart that keyboard or controller have chosen; null: the last one.</summary>
    int? chosen;
    public RankedPage(App app) : base(app) { name = app.Save.Name == "You" ? "" : app.Save.Name; }

    static string Ordinal(int n) => $"{n}{(n % 100 is >= 11 and <= 13 ? "th" : (n % 10) switch { 1 => "st", 2 => "nd", 3 => "rd", _ => "th" })}";
    public static string Signed(int n) => n == 0 ? "±0" : Words.Signed(n);
    public static Color Tone(int by) => by > 0 ? Green : by < 0 ? Red : Ink;
    static string Clock(double ms) { int s = (int)(Math.Max(0, ms) / 1000); return $"{s / 60}:{s % 60:00}"; }

    const float Half = 408;
    protected override void Inside() {
        Head("Ranked play", $"You meet two or three others with a rating near yours. The usual rules, {Ranked.Rounds} rounds. If nobody comes for {Ranked.BotsAfterMs / 60_000} minutes, bots of about your strength fill the table.");
        float top = Top + 104, bottom = Bottom - 58;
        const float find = 198;
        Rating(new(X, top, Half, bottom - top - find - 14));
        Find(new(X, bottom - find, Half, find));
        Ladder(new(X + Wide - Half, top, Half, bottom - top));
        Press("back", new(X, Bottom - 44, 84, 44), "Back", Net.LeaveRanked);
        Press("guide", new(X + 98, Bottom - 44, 150, 44), "How to play", () => App.Go(new Guide(App, Net.Show)));
        // One thing at a time: first the search ends, then the page.
        if (Ui.Pressed(Key.Esc)) Then = Net.Others is null ? Net.LeaveRanked : Net.StopLooking;
        if (Net.Error is { } wrong) D.Text(wrong, X + 264, Bottom - 22, D.Fit(wrong, Wide - 264, 19), Crimson);
        Ui.First(Net.Others is not null ? "stop" : name.Trim().Length == 0 ? "name" : Net.Open ? "find" : "back", atOnce: false);
    }

    // ---- your rating ----------------------------------------------------------------------------------
    void Rating(Box b) {
        D.Sheet(b, Light);
        D.Text("Your rating", b.X + 19, b.Y + 24, 24, Ink);
        var all = Net.Ranking;
        float w = D.Text(all is null ? "…" : $"{all.Me.Rating}", b.X + 19, b.Y + 66, 50, Ink), x = b.X + 19 + w + 14;
        if (all is null) return;
        var me = all.Me;
        var where = me.Place is { } place ? $"{Ordinal(place)} of {all.Players} · best {me.Best}" : "Everyone starts here.";
        if (me.Games == 0) D.Text(where, x, b.Y + 71, 19, Muted);
        else {
            D.Text(where, x, b.Y + 59, D.Fit(where, b.R - 14 - x, 18), Muted);
            var count = $"{me.Games} {(me.Games == 1 ? "match" : "matches")}, {Words.Count(me.Wins, "win")}";
            D.Text(count, x, b.Y + 80, D.Fit(count, b.R - 14 - x, 18), Muted);
        }
        Course(new(b.X + 14, b.Y + 98, b.W - 28, b.H - 98 - 32), me);
    }

    /// <summary>The rating after each match, one line; the words below it are about the match under the mouse, or the one that was chosen with the arrows, or the last.</summary>
    void Course(Box b, RankedProfile me) {
        var history = me.History;
        // Before the first match shown, too: so that one match is already a line.
        int[] values = history.Length == 0 ? [me.Rating] : [history[0].Rating - history[0].Change, .. history.Select(h => h.Rating)];
        int least = values.Min(), most = values.Max(), step = ((int[])[10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000]).FirstOrDefault(s => (most - least) / (float)s <= 3, 50_000);
        int lo = (int)Math.Floor(least / (double)step) * step, hi = Math.Max(lo + step, (int)Math.Ceiling(most / (double)step) * step);
        if (history.Length == 0) (lo, hi) = (least - step, least + step);
        var plot = new Box(b.X + 46, b.Y + 8, b.W - 58, b.H - 16);
        float Px(int i) => plot.X + (values.Length == 1 ? 0 : i * plot.W / (values.Length - 1));
        float Py(int v) => plot.Y + (hi - v) * plot.H / (float)(hi - lo);
        for (int v = lo; v <= hi; v += step) {
            D.Fill(plot.X, Py(v) - .5f, plot.W, 1, Edge);
            D.Text($"{v}", plot.X - 8, Py(v), 14, Muted, 1);
        }
        int n = history.Length;
        int? at = null;
        if (n > 0) {
            // With the keys it is one thing among the others on the page; left and right go through the matches.
            if (Ui.Keyboard) Ui.Hit("course", b);
            if (Ui.Marked("course") && Ui.Active) {
                int now = Math.Clamp(chosen ?? n, 1, n);
                if (now > 1 && Ui.Pressed(Key.Left)) now--; else if (now < n && Ui.Pressed(Key.Right)) now++;
                at = chosen = now;
                Ui.Mark("course", new(b.X + 4, b.Y + 4, b.W - 8, b.H - 9));
            } else if (!Ui.Keyboard && Ui.Active && b.Has(Ui.Mx, Ui.My)) at = Math.Clamp((int)MathF.Round((Ui.Mx - plot.X) / plot.W * (values.Length - 1)), 1, n);
        }
        int shown = at ?? n;
        if (at is not null) D.Fill(Px(shown) - .5f, plot.Y, 1, plot.H, Muted);
        for (int i = 1; i < values.Length; i++) Line(Px(i - 1), Py(values[i - 1]), Px(i), Py(values[i]), Crimson);
        Ui.Round(Px(shown), Py(values[shown]), 6.5f, Light);
        Ui.Round(Px(shown), Py(values[shown]), 4.5f, Crimson);
        if (n == 0) return;
        var m = history[shown - 1];
        // The text is broken where the change has its colour.
        string head = $"{(at is null ? "Last match" : m.At.ToLocalTime().ToString("d MMM yyyy", System.Globalization.CultureInfo.InvariantCulture))}: {Ordinal(m.Place)} of {m.Of}{(m.Bots > 0 ? $" ({Words.Count(m.Bots, "bot")})" : "")}, ", change = Signed(m.Change), tail = $"{m.Rating}";
        float size = D.Fit(head + change + tail, b.W - 8 - 30, 18), x = b.X + 5, y = b.B + 13;
        x += D.Text(head, x, y, size, Ink);
        x += D.Text(change, x, y, size, Tone(m.Change));
        // An arrow: the fonts have none.
        D.Fill(x + 8, y - 1, 9, 2, Ink);
        D.Triangles([(x + 15, y - 4.5f, Ink), (x + 21, y, Ink), (x + 15, y + 4.5f, Ink)]);
        D.Text(tail, x + 29, y, size, Ink);
    }
    /// <summary>A line two units thick from one point to another.</summary>
    void Line(float x0, float y0, float x1, float y1, Color c) {
        float dx = x1 - x0, dy = y1 - y0, len = MathF.Max(.01f, MathF.Sqrt(dx * dx + dy * dy)), nx = -dy / len * 1.1f, ny = dx / len * 1.1f;
        D.Triangles([(x0 + nx, y0 + ny, c), (x1 + nx, y1 + ny, c), (x1 - nx, y1 - ny, c), (x0 + nx, y0 + ny, c), (x1 - nx, y1 - ny, c), (x0 - nx, y0 - ny, c)]);
    }

    // ---- looking for a match --------------------------------------------------------------------------
    void Find(Box b) {
        D.Sheet(b, Light);
        float x = b.X + 19, w = b.W - 38;
        if (Net.Others is { } others) {
            const string title = "Looking for players… ";
            float tw = D.Text(title, x, b.Y + 26, 23, Ink);
            D.Text(Clock(Ui.Now - Net.LookingSince), x + tw, b.Y + 26, 23, Ink);
            int missing = Setup.MinPlayers - 1 - others;
            var how = !Net.Open ? "Connection lost. The search goes on as soon as it is back."
                : missing > 0 ? $"{(others == 0 ? "Nobody else is looking right now" : $"{Words.Count(others, "other player")} looking")}. {missing} more needed."
                : $"{others} others looking. The match starts in less than a minute.";
            D.Para(how, x, b.Y + 46, w, 18, Ink, 1.15f);
            if (Net.Open && missing > 0 && Net.Bots is { } bots) D.Para($"If nobody else comes, bots rated {bots.Rating} take the empty seats in {Clock(bots.At - Ui.Now)}.", x, b.Y + 92, w, 18, Ink, 1.15f);
            if (Ui.Button("stop", new(x, b.B - 60, w, 46), "Stop looking")) Then = Net.StopLooking;
            return;
        }
        bool again = Net.Ranking?.InMatch == true, can = name.Trim().Length > 0 && Net.Open;
        D.Text("Your name", x, b.Y + 20, 19, Ink);
        bool enter = Ui.Input("name", new(x, b.Y + 34, w, 41), ref name, Save.NameMax, "e.g. Sam");
        if (Ui.Button("find", new(x, b.Y + 85, w, 48), again ? "Back to your match" : "Find a match", Desktop.Look.Gold, can, 22) || (enter && can)) Then = () => { App.Save.Name = name; Net.FindMatch(name.Trim()); };
        D.Para(!Net.Open ? "Connecting to the server…" : again ? "A bot plays for you until you are back. If you stay away, you are placed last."
            : "Stay to the end: whoever leaves is placed last. Your rating belongs to this computer.", x, b.Y + 146, w, 17, Muted, 1.15f);
    }

    // ---- the ladder -----------------------------------------------------------------------------------
    void Ladder(Box b) {
        D.Sheet(b, Light);
        D.Text("Ladder", b.X + 19, b.Y + 24, 24, Ink);
        if (Net.Ranking is not { Ladder: { Length: > 0 } rows }) {
            D.Para(Net.Ranking is null ? "Loading…" : "Nobody has finished a ranked match here yet. The first one is yours to win.", b.X + 19, b.Y + 46, b.W - 38, 19, Muted, 1.2f);
            return;
        }
        float[] right = [b.X + 42, b.X + 264, b.X + 338, b.X + 392]; // where the numbers end: place, rating, matches, wins
        float left = b.X + 54, y = b.Y + 42;
        const float head = 24;
        D.Text("#", right[0], y + head / 2, 17, Muted, 1);
        D.Text("Player", left, y + head / 2, 17, Muted);
        for (int i = 1; i < 4; i++) D.Text(((string[])["Rating", "Matches", "Wins"])[i - 1], right[i], y + head / 2, 17, Muted, 1);
        y += head;
        // All of them fit, also twenty.
        float row = Math.Min(30, (b.B - 9 - y) / Ranked.LadderRows * (rows.Length > 14 ? 1 : 20 / 14f)), size = Math.Min(19, row - 1);
        foreach (var r in rows) {
            D.Fill(b.X + 10, y - 1, b.W - 20, 1.5f, Edge);
            if (r.Me) D.Fill(b.X + 10, y + .5f, b.W - 20, row - 1.5f, "#f3e2b0");
            float cy = y + row / 2, room = right[1] - 52 - left, named = D.Fit(r.Me ? r.Name + " (you)" : r.Name, room, size, 14);
            D.Text($"{r.Place}", right[0], cy, size, Ink, 1);
            const string you = " (you)";
            float nw = D.Text(D.Cut(r.Name, room - (r.Me ? D.Width(you, named) : 0), named), left, cy, named, Ink);
            if (r.Me) D.Text(you, left + nw, cy, named, Ink);
            D.Text($"{r.Rating}", right[1], cy, size, Ink, 1);
            D.Text($"{r.Games}", right[2], cy, D.Fit($"{r.Games}", 62, size), Ink, 1);
            D.Text($"{r.Wins}", right[3], cy, D.Fit($"{r.Wins}", 46, size), Ink, 1);
            y += row;
        }
    }
}
