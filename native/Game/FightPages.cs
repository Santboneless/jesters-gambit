// The table of a fight, another part (D-197, fightresult.tsx): only damage and your own score count. So the results of a round are
// what both sides lost and why, the end of a fight has no ranking, and the scoreboard is the history of the fight.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed partial class Table {
    /// <summary>In a fight nobody sees the points of the others.</summary>
    bool Scores(int s) => fight is null || s == me;
    /// <summary>Teams with letters and points. In a fight the plates say who belongs to whom.</summary>
    bool Teamed => g.InTeams && fight is null;
    FightRound[] Rounds => fight!.Rounds(g);

    void FightSummary(RoundResult last) {
        bool over = Over;
        var mine = BidVerdict(last);
        string head = mine is { } m ? m.Title : fight!.Won ? road is { Ended: true } ? "The end of the Road!" : "Victory!" : "Defeated";
        string sub = mine is { } q ? q.Sub : $"{fight!.Boss.Name} {(fight.Won ? "is beaten" : "wins this time")}{(fight.Tossed ? ", by the coin" : "")}";
        float w = road is { At.Run.Kit: var bag } && bag.Contains("coin") && bag.Contains("hourglass") ? 890 : 780, room = w - 60; // (room for three buttons side by side)
        float stars = road is null && over && fight!.Won ? 48 : 0;
        float top = 152, bottom = tutor is null ? d.H - 24 : CoachEnd - 14;
        // The end of a road has the most to say. Where the window is too low for all of it, the last round says less: it was told on the table.
        float rest = 0, h = 0;
        foreach (bool less in (bool[])[false, true]) {
            tight = less;
            rest = 20 + 94 + 18 + stars + Did(null, 0, 0, room) + (tutor is { Own: false } ? 0 : 66) + 24;
            h = rest + Extras(room, bottom - top - 6 - rest);
            if (h <= bottom - top - 6 || !over) break;
        }
        float y = top + Math.Max(6, (bottom - top - h) / 2);
        float pop = app.Calm ? 1 : (float)Math.Clamp((now - ResultsAt) / 220, 0, 1);
        using var _ = d.With(pop);
        Parts.Add(("results", new(d.W / 2 - w / 2, y, w, h)));
        y += (1 - pop) * 30;
        var b = new Box(d.W / 2 - w / 2, y, w, h);
        d.Parchment(b);
        float rw = Math.Max(d.Width(head, 36), d.Width(sub, 20)) + 80;
        var ribbon = Ribbon = new Box(b.Cx - rw / 2, b.Y + 20, rw, 94);
        d.Sign(ribbon, over ? fight!.Won ? "#2f6b2f" : Crimson : mine is { Made: true } ? "#2f6b2f" : Wood);
        if (mine is { Made: true } && partied != g.Round && now - ResultsAt > 160) { partied = g.Round; app.Particles.Party(ribbon); }
        d.Text(head, b.Cx, ribbon.Y + 36, 36, Cream, .5f);
        d.Text(sub, b.Cx, ribbon.Y + 68, 20, "#f7dc8c", .5f);
        y = ribbon.B + 18;
        if (stars > 0) { app.Stars(b.Cx, y + 18, fight!.Stars, 34, now - ResultsAt - 500); y += stars; }
        y += Did(d, b.Cx, y, room);
        y = Extras(b.Cx, y, room);
        var f = new Flow { GapX = 12 };
        if (tutor is not null) {
            if (!tutor.Own) return;
            Press(f, "finish", "Finish the tutorial", tutor.Finish, Desktop.Look.Gold);
            Press(f, "retry", "Try it again", again);
        } else if (road is not null) RoadNext(f, over);
        else if (!over) Press(f, "next", $"Next round: deal {Words.Count(g.Config.CardsIn(g.Round + 1), "card")}", () => { var next = Battle.Next(fight!.Boss, g); Further(-1, null); Take(next); }, Desktop.Look.Gold);
        else fight!.Ends(app, (id, label, go, gold) => Press(f, id, label, go, gold ? Desktop.Look.Gold : Desktop.Look.Wood), again);
        f.Draw(b.Cx, y + 10, room);
    }
    bool tight;
    float Did(Draw? to, float cx, float y, float w) => road is not null ? RoadResult(to, cx, y, w) : StoryResult(to, cx, y, w);

    /// <summary>Lines of words in the middle, with a break where one is too long. Returns how high they are; drawn only with a `to`.</summary>
    float Lines(Draw? to, string text, float cx, float y, float w, float size, Color c) {
        float h = d.Height(text, size, w, 1.2f);
        to?.Para(text, cx - w / 2, y, w, size, c, 1.2f, .5f);
        return h + 6;
    }
    /// <summary>After a round of the story, and at its end below what there is to say about all of it.</summary>
    float StoryResult(Draw? to, float cx, float y, float w) {
        var blows = fight!.Blows(g);
        if (blows.Count == 0) return 0;
        float y0 = y;
        var (boss, now) = (fight.Boss, blows[^1]);
        var r = g.History.First(x => x.Round == now.Round);
        if (Over) {
            var rounds = Rounds;
            var n = Words.Count(rounds.Length, "round");
            y += Lines(to, fight.Won ? $"After {n} you have {now.You} of {boss.Life.You} life left." : $"After {n} {boss.Name} had {now.Boss} of {boss.Life.Boss} life left.", cx, y, w, 20, Ink);
            y += Lines(to, FightWords.Best(rounds), cx, y, w, 20, Ink) + 4;
            if (fight.Advice is { } advice) y += Lines(to, advice, cx, y, w, 19, Ink) + 4; // a way out (D-198)
            to?.Fill(cx - w / 2, y, w, 2, Edge);
            y += 10;
            y += Lines(to, $"The last round: {Bid(r).Sub}", cx, y, w, 18, Muted);
        }
        if (to is not null) {
            var rest = new List<(string, string, Color)>();
            if (now.Healed > 0) rest.Add(($"+{now.Healed}", $"drained by {boss.Name}", Red));
            if (now.Rose) rest.Add(($"{boss.Name} rises again!", "", Red));
            Blow.Line(to, cx, y + 22, boss.Name, now.ToBoss, now.ToYou, rest);
        }
        y += 52;
        string[] said = [.. now.ToYou > 0 ? FightWords.WhyHurt(boss, g.Players, r) : [], .. FightWords.RulesDid(boss, now.Stomped, FightWords.Fierce(boss, blows.Take(blows.Count - 1), now.Round)) is { } did ? (string[])[did] : []];
        if (said.Length > 0) y += Lines(to, string.Join(" ", said), cx, y, w, 18, Muted);
        var blow = fight.Made(g)!;
        var parts = blow.Parts.Select(p => (p, After: " " + (p.Seat is null ? char.ToLowerInvariant(p.Name[0]) + p.Name[1..] : $"half of {boss.Mate}'s"))).ToList();
        if (blow.Word is not null && blow.From > 0) parts.Insert(0, (new(blow.From, 0, null, $"+{blow.From}", Seat: Battle.You), " half of your points"));
        // (At the end there is more to say, and these have just flown by.)
        if (!Over) y += Gains(to, [.. parts], cx, y, w);
        if (Notes(r) is { Length: > 0 } notes) y += Lines(to, notes, cx, y, w, 17, Muted);
        return y - y0 + 2;
    }
    /// <summary>What else there is to know about your own points.</summary>
    string Notes(RoundResult r) => string.Join(" ", ((string[])[
        r.OriginalBids is { } was && was[me] != r.Bids[me] ? $"Before the sword your bid was {was[me]}." : "",
        r.SideBets?[me] is { } x ? $"Your side bet is in your points: {NameOf(x.Bet.Target)} {x.Bet.Tricks}, {Words.Signed(x.Points)}." : "",
        r.Wild is { } wild ? $"The Jester's wheel: {Words.Wheel(wild).Name}.{(wild == Wild.DoublePoints ? " All points counted twice." : "")}" : ""]).Where(t => t != ""));

    /// <summary>The keepsakes and what the boss itself did, each with its number, in lines as long as there is room. Returns how high they are.</summary>
    float Gains(Draw? to, (Gain P, string After)[] parts, float cx, float y, float w) {
        const float tile = 30, high = 38;
        var lines = new List<List<(int I, float W)>> { new() };
        float used = 0, y0 = y;
        // A partner has no picture: only the number.
        float Pic(Gain p) => p.Seat is null ? tile + 6 : 0;
        for (int i = 0; i < parts.Length; i++) {
            var (p, after) = parts[i];
            float wide = Pic(p) + d.Width(p.Says, 18) + (p.Times > 0 ? 10 : 0) + (after.Trim() == "" ? 0 : d.Width(after, 18) + 2) + 14;
            if (used > 0 && used + wide > w) { lines.Add([]); used = 0; }
            lines[^1].Add((i, wide));
            used += wide;
        }
        if (parts.Length == 0) return 0;
        foreach (var line in lines) {
            float at = cx - (line.Sum(x => x.W) - 14) / 2;
            if (to is not null) foreach (var (i, wide) in line) {
                var (p, after) = parts[i];
                float up = y + 3, mid = up + tile / 2, says = d.Width(p.Says, 18), x = at + Pic(p);
                if (p.Id is { } id) Keeps.Tile(d, id, new(at, up, tile, tile)); else if (p.Seat is null) { d.Fill(new(at, up, tile, tile), Ink); d.Portrait(Story.CardOf(fight!.Boss), new(at + 1.5f, up + 1.5f, tile - 3, tile - 3)); }
                if (p.Times > 0) { Blow.Tag(d, new(x - 4, up + 2, says + 10, tile - 4), p.Says); says += 8; } else d.Text(p.Says, x, mid, 18, p.Hit < 0 || p.Bad ? Red : Green);
                if (after.Trim() != "") d.Text(after, x + 2 + says, mid, 18, Ink);
                at += wide;
            }
            y += high;
        }
        return y - y0;
    }

    /// <summary>The fight so far, round by round, from the lives it began with to those that are left (key S).</summary>
    void FightSheet(Action close) {
        var rounds = Rounds;
        if (rounds.Length == 0) {
            var e = ui.Panel(620, 230, "The fight so far");
            d.Para("No round has finished yet. What every round does to both sides appears here.", e.X, e.Y + 16, e.W, 20, Muted, 1.2f, .5f);
            if (ui.Button("resume", Box.Mid(e.Cx, e.B - 12, 180, 44), "Resume game", Desktop.Look.Gold)) then = close;
        } else {
            string[] heads = ["Bid", "Won", "Points", "Damage", "Life", "Damage", "Life"];
            const float first = 190, group = 36, head = 32;
            float[] wide = [64, 64, 86, 122, 84, 122, 84];
            float full = first + wide.Sum(), row = Math.Clamp((d.H - 250 - group - head) / (rounds.Length + 1), 24, 38), tall = group + head + (rounds.Length + 1) * row;
            var b = ui.Panel(full + 80, 176 + tall, "The fight so far");
            var t = new Box(b.Cx - full / 2, b.Y + 4, full, tall);
            float his = t.X + first + wide[..5].Sum(), y = t.Y;
            d.Fill(t.Grow(3), Ink); d.Fill(t, Light);
            d.Text("Round", t.X + 12, y + (group + head) / 2, 18, Ink);
            d.Text("You", (t.X + first + his) / 2, y + group / 2, 19, Ink, .5f);
            d.Text(d.Cut(fight!.Boss.Name, t.R - his - 16, 19), (his + t.R) / 2, y + group / 2, 19, Ink, .5f);
            y += group;
            float Right(int k) => t.X + first + wide[..(k + 1)].Sum() - 14;
            for (int k = 0; k < heads.Length; k++) d.Text(heads[k], Right(k), y + head / 2 - 2, 17, Muted, 1);
            y += head;
            d.Text("Start", t.X + 12, y + row / 2, 18, Muted);
            d.Text(Numbers.Big(fight.From), Right(4), y + row / 2, 19, Ink, 1);
            d.Text(Numbers.Big(fight.Boss.Life.Boss), Right(6), y + row / 2, 19, Ink, 1);
            d.Fill(t.X, y - 2, t.W, 2, Ink);
            y += row;
            foreach (var r in rounds) {
                if (r == rounds[^1]) d.Fill(t.X, y, t.W, row, new(244, 197, 66, 60));
                d.Fill(t.X, y - 1, t.W, 2, Edge);
                float mid = y + row / 2, x = t.X + 12 + d.Text($"{r.Round}", t.X + 12, mid, 19, Ink) + 8;
                if (r.Notes.Length > 0) { var note = string.Join(", ", r.Notes); d.Text(note, x, mid + 1, d.Fit(note, t.X + first - x - 6, 14, 10), Muted); }
                // What came back stands behind what was lost.
                void Lost(int k, long hit, long back, bool yours) {
                    Color c = yours ? Red : Green;
                    float right = Right(k);
                    if (back > 0) right -= d.Text($"+{Numbers.Big(back)}", right, mid, 18, yours ? Green : Red, 1) + 7;
                    d.Text(hit > 0 ? $"−{Numbers.Big(hit)}" : "0", right, mid, 18, hit > 0 ? c : Muted, 1);
                }
                d.Text($"{r.Bid}", Right(0), mid, 18, r.Undone ? Muted : Ink, 1);
                d.Text($"{r.Won}", Right(1), mid, 18, r.Undone ? Muted : Ink, 1);
                d.Text(Words.Signed(r.Points), Right(2), mid, 18, r.Undone ? Muted : r.Points < 0 ? Red : Green, 1);
                Lost(3, r.ToYou, r.Mended, true);
                d.Text(Numbers.Big(r.You), Right(4), mid, 19, Ink, 1);
                Lost(5, r.ToBoss, r.Healed, false);
                d.Text(Numbers.Big(r.Boss), Right(6), mid, 19, Ink, 1);
                y += row;
            }
            d.Fill(t.X + first - 2, t.Y, 2, t.H, Ink); d.Fill(his - 1, t.Y, 2, t.H, Ink);
            if (ui.Button("resume", Box.Mid(b.Cx, b.B - 12, 180, 44), Over ? "Back" : "Resume game", Desktop.Look.Gold)) then = close;
        }
        ui.First("resume");
        if (ui.Shut() || ui.Pressed(Cmd.Scores)) then = close;
    }
}
