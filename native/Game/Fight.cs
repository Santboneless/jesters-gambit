// A battle at the table (boss.tsx): both lives above it, what the boss says, and how it ends. The engine's Battle reads
// the finished rounds; here is what you see of it, one blow at a time.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed class Fight {
    public Boss Boss { get; private set; }
    public Difficulty Level { get; }
    public Tip[] Tips { get; private set; } = [];
    public Badge[] Badges { get; private set; } = [];
    readonly App app;
    Battle state;
    /// <summary>A draw: you and the boss toss the coin for it.</summary>
    public bool Drawn { get; private set; }
    public bool Over => state.Won is not null;
    public bool Won => state.Won == true;
    public string Title => road is not null ? $"The Road: {Boss.Name}" : TitleOf(Boss, Level);
    public static string TitleOf(Boss b, Difficulty l) => $"Battle: {b.Name}, {l}";
    public bool Tossed => Drawn && Over;
    public int Stars => state.Stars;
    bool written;

    // What the bars show: so many rounds, and the numbers of the last blow.
    int shown, heard;
    double blowAt = -1e9;
    bool rose;
    readonly Life you, his;
    string say;
    double sayAt;
    Battle seen;

    /// <summary>A fight on the Road goes by rules of its own (RoadTable.cs): it knows how it stands.</summary>
    readonly RoadPlay? road;
    Battle Now(Game g) => road?.At.Battle.Shown ?? new(Boss, g.Players, g.History, Drawn ? g.Duel?.Winner : null);
    /// <summary>What is over so far: rounds, or on the Road blows (the coin and the hourglass come after one).</summary>
    int Past(Game g) => road?.At.Battle.Blows.Count ?? g.History.Count;

    /// <summary>The Jester explains it, in a lesson or an example: the boss is quiet meanwhile, and nothing is written down.</summary>
    readonly ICoach? coach;
    public Fight(App app, Boss boss, Difficulty level, RoadPlay? road = null, ICoach? coach = null) {
        (this.app, Boss, Level, this.road, this.coach) = (app, boss, level, road, coach);
        Dress();
        seen = state = road?.At.Battle.Shown ?? new(boss, Battle.Players(boss, app.Save.Name), []);
        (shown, Drawn, rose) = (road?.At.Battle.Blows.Count ?? 0, road?.At.Drawn ?? false, state.Risen);
        (you, his) = (new(boss.Life.You, state.YourLife), new(boss.Life.Boss, state.BossLife));
        (say, sayAt) = (Pick("greet"), app.Ui.Now + 500);
    }
    /// <summary>The boss as the worn theme plays it, also when that changes during the battle.</summary>
    public void Dress() {
        if (coach is not { Teaches: true }) Boss = Theme.Dress(Boss);
        if (road is not null) Boss = RoadWay.Dressed(Boss);
        Tips = road is not null ? road.Tips(Boss) : Words.Battle(Boss, Level);
        Badges = [.. Boss.Twists.Where(t => !t.Modifier).Select(t => new Badge(t.Title, [new($"Boss rule: {Theme.Say(t.Title)}", t.Text)]))];
    }
    string Pick(string when) { var l = Boss.Lines[when]; return l[Random.Shared.Next(l.Length)]; }
    public string? Tag(string id) => id == Battle.TheBoss ? "BOSS" : id.StartsWith("head", StringComparison.Ordinal) ? Boss.HeadTag : null;

    public void Update(Table t) {
        var g = t.Game;
        state = Now(g);
        if (state.Draw && !Drawn && t.Settled) { Drawn = true; if (road is not null) t.Walk(road.At.Next()!); else t.Swap(Battle.Toss(g)); return; }
        if (Over && !written && road is null && coach is null) { written = true; app.Save.Fought(Boss.Id, Level, Stars); }
        double now = app.Ui.Now;
        if (t.Settled && Past(g) > shown) {
            var before = seen;
            shown = Past(g);
            seen = Now(g);
            blowAt = now + 250;
            if (seen.Blows.Count > 0 && seen.Blows[^1] is { } b && b.ToYou + b.ToBoss > 0) app.Sound.Play("chip", 370);
            if (g.History.Count > heard || seen.Won is not null) { heard = g.History.Count; Speak(Remark(before, seen, g.History[^1], g.Players), now + 250); }
        }
        else if (road is not null && t.Settled && t.Decided && (state.YourLife, state.BossLife, state.Won) != (seen.YourLife, seen.BossLife, seen.Won)) { seen = state; if (Over) Speak(Won ? "lose" : "win", now + 250); } // you have left it at that: a candle burns, or it is over
        if (Tossed && t.Decided && seen.Won is null) { seen = state; Speak(Won ? "lose" : "win", now + 250); }
        // The bars follow; a boss that rises again runs empty first.
        double since = now - blowAt;
        if (since < 0) return;
        bool fallen = seen.Blows.Count > 0 && seen.Blows[^1].Rose && since < 2400 && blowAt > 0;
        if (fallen && since >= 900 && !rose) { rose = true; Summon.Rise(app, Boss); }
        var (yours, bosses) = Bars();
        Move(you, seen.YourLife, yours, false);
        Move(his, fallen ? 0 : seen.BossLife, bosses, true);
        void Move(Life l, long to, Box bar, bool boss) {
            double from = l.At(now);
            if (l.Set(to, now, app.Calm)) app.Particles.Life(bar, (float)(from / l.Most), (float)(to / (double)l.Most), boss, Life.Ms);
        }
    }
    /// <summary>What a bar shows: it runs evenly to its new length.</summary>
    sealed class Life(long most, double at) {
        public const double Ms = 700;
        public readonly long Most = most;
        double from = at, to = at;
        double since = -1e9;
        public double At(double now) => from + (to - from) * Math.Clamp((now - since) / Ms, 0, 1);
        public bool Set(double goal, double now, bool atOnce) {
            if (goal == to) return false;
            (from, to, since) = (atOnce ? goal : At(now), goal, now);
            return true;
        }
    }
    /// <summary>Where the two bars are: yours, and the boss's.</summary>
    (Box You, Box Boss) Bars() {
        float w = app.Draw.W - 56, half = (w - 84) / 2;
        return (new Box(28, 119, half, 16).Grow(-3), new Box(28 + w - half, 119, half, 16).Grow(-3));
    }
    void Speak(string when, double at) => (say, sayAt) = (Pick(when), at);
    /// <summary>What the boss has to say about a round.</summary>
    string Remark(Battle before, Battle now, RoundResult r, Player[] players) {
        if (now.Draw) return "miss";
        if (now.Won is { } won) return won ? "lose" : "win";
        double low = Boss.Life.Boss * .3;
        if (now.BossLife <= low && before.BossLife > low) return "low";
        if (r.Delta[Array.FindIndex(players, p => p.Id == Battle.You)] < 0) return "youMiss";
        return r.Delta[Array.FindIndex(players, p => p.Id == Battle.TheBoss)] < 0 ? "miss" : "hit";
    }

    public void Bar(Table t) {
        var d = app.Draw;
        double now = app.Ui.Now;
        var b = new Box(28, 91, d.W - 56, 48);
        bool fierce = !Over && (seen.Risen || (road is null ? shown : t.Settled ? t.Game.Round : t.Game.Round - 1) + (road is null ? 1 : 0) >= Boss.FierceFrom);
        t.Parts.Add(("life", b.Grow(8)));
        d.Sheet(b.Grow(8), fierce ? "#f6d3b8" : Light, 3, 4);
        t.Point(coach?.Shows("lives") == true, b.Grow(5));
        float half = (b.W - 84) / 2;
        var blow = seen.Blows.Count > 0 && now - blowAt is > 0 and < 1900 ? seen.Blows[^1] : null;
        double t1 = (now - blowAt) / 1900;
        Side(d, new(b.X, b.Y + 2, half, 44), t.Game.Players[t.Me].Name, you.At(now), seen.YourLife, Boss.Life.You, "#5cb865", "#2f8f45", false, blow?.ToYou ?? 0, (blow as RoadBlow)?.Mended ?? 0, t1);
        Side(d, new(b.R - half, b.Y + 2, half, 44), Boss.Name, his.At(now), seen.BossLife, Boss.Life.Boss, "#e2604c", "#b3281c", true, blow?.ToBoss ?? 0, blow?.Healed ?? 0, t1);
        // Its face between them.
        var face = Box.Mid(b.Cx, b.Cy, 72, 66);
        d.Sheet(face, "#2a2030", 3, 0);
        d.Portrait(Story.CardOf(Boss), face.Grow(-3));
        // What it says, beside its seat.
        double since = now - sayAt;
        if (coach is not null || since < 0 || (since > 4600 && !Over) || !t.Decided || road is { Betting: true }) return; // (not over the stage of the coin)
        const float size = 19;
        float w = Math.Min(300, d.Width(say, size)) + 30, h = d.Height(say, size, 300) + 18;
        float pop = (float)Math.Clamp(since / 180, 0, 1);
        using var _ = d.With(pop);
        var q = new Box(d.W / 2 + 124, 163, w, h);
        if (t.Results && t.Ribbon.Y < q.B + 8) q = q with { X = Math.Max(q.X, t.Ribbon.R + 24) }; // beside the sign over tall results
        d.Triangles([(q.X - 13, q.Y + 17, Ink), (q.X + 2, q.Y + 6, Ink), (q.X + 2, q.Y + 28, Ink)]);
        d.Sheet(q, "#fffaf0", 3, 2);
        d.Triangles([(q.X - 7, q.Y + 17, "#fffaf0"), (q.X + 4, q.Y + 9, "#fffaf0"), (q.X + 4, q.Y + 25, "#fffaf0")]);
        d.Speak(say, q.X + 15, q.Y + 9, 300, size, 1.2f, since);
    }
    static void Side(Draw d, Box b, string name, double shown, long life, long max, Color light, Color dark, bool right, long hit, int healed, double t) {
        d.Text(name, b.X, b.Y + 11, 20, right ? Ink : Muted);
        float w = d.Text($" / {Numbers.Big(max)}", b.R, b.Y + 12, 16, Muted, 1);
        d.Text(Numbers.Big((long)Math.Round(shown)), b.R - w, b.Y + 11, 20, life <= max * .3f ? Red : Ink, 1);
        var bar = new Box(b.X, b.Y + 26, b.W, 16);
        d.Sheet(bar, "#3a2b33", 3, 0);
        var inner = bar.Grow(-3);
        void Fill(float share, Color c, float y, float h) => d.Fill(right ? inner.R - inner.W * share : inner.X, inner.Y + y, inner.W * share, h, c);
        float now = (float)Math.Clamp(shown / max, 0, 1), end = Math.Clamp(life / (float)max, .02f, .88f);
        Fill(now, light, 0, 4.5f); Fill(now, dark, 4.5f, 5.5f);
        if (hit <= 0 && healed <= 0) return;
        using var _ = d.With(t < .1 ? (float)t * 10 : t > .7 ? (float)(1 - t) / .3f : 1);
        float x = right ? inner.R - inner.W * end : inner.X + inner.W * end, y = bar.Cy + 16 - (d.Calm ? 1 : (float)Math.Min(1, t * 2)) * 12;
        x += (right ? -1 : 1) * 30;
        if (hit > 0) d.Outlined($"−{Numbers.Big(hit)}", x, y, 32, "#ffe9a8", Ink, 3);
        if (healed > 0) d.Outlined($"+{healed}", x + (right ? 1 : -1) * 64, y, 32, "#9be38d", Ink, 3);
    }

    /// <summary>What the last round did, in a line.</summary>
    public void Damage(Draw d, float cx, float y) {
        if (state.Blows.Count == 0) return;
        var b = state.Blows[^1];
        var bits = new List<(string N, string Who, Color C)> { (b.ToBoss > 0 ? $"−{b.ToBoss}" : "0", Boss.Name, b.ToBoss > 0 ? Green : Ink), (b.ToYou > 0 ? $"−{b.ToYou}" : "0", "you", b.ToYou > 0 ? Red : Ink) };
        if (b.Healed > 0) bits.Add(($"+{b.Healed}", $"drained by {Boss.Name}", Red));
        if (b.Rose) bits.Add(($"{Boss.Name} rises again!", "", Red));
        float w = bits.Sum(x => d.Width($"{x.N} {x.Who}", 22) + 22) - 22, at = cx - w / 2;
        foreach (var (n, who, c) in bits) { at += d.Text(n + " ", at, y, 22, c); at += d.Text(who, at, y, 22, Ink) + 22; }
    }
    /// <summary>The buttons when it is over.</summary>
    public void Ends(App app, Action<string, string, Action, bool> press, Action again) {
        var next = Story.After(app.Save, Boss);
        if (Won && next is not null) press("next", next.Secret ? "Who is there?" : "Next boss", () => Entrance.Choose(app, next), true);
        press("again", Won ? "Fight again" : "Try again", again, !Won || next is null);
        if (!Won && next is not null) press("next", "Next boss", () => Entrance.Choose(app, next), false);
        press("list", "All bosses", () => app.Go(new Story(app)), false);
    }
}
