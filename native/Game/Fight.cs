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
    /// <summary>How it stands, for the achievements.</summary>
    public Battle State => state;
    /// <summary>A draw: you and the boss toss the coin for it.</summary>
    public bool Drawn { get; private set; }
    public bool Over => state.Won is not null;
    public bool Won => state.Won == true;
    public string Title => road is not null ? $"The Road: {Boss.Name}" : TitleOf(Boss, Level);
    public static string TitleOf(Boss b, Difficulty l) => $"Battle: {b.Name}, {l}";
    public bool Tossed => Drawn && Over;
    public int Stars => state.Stars;
    public string Lives => $"{state.YourLife} {state.BossLife}";
    bool written;

    // What the bars show: so many rounds, and the numbers of the last blow.
    int shown, heard;
    /// <summary>When it hit, both of you in the same moment.</summary>
    double blowAt = -1e9;
    /// <summary>The blow that is being made on the table (Blow.cs), how many there are with it, and since when that one is known.</summary>
    Blow? blow;
    int due;
    double dueAt;
    /// <summary>The results wait for it.</summary>
    public bool Making => blow is not null;
    /// <summary>Since when they may be read.</summary>
    public double ToldAt { get; private set; } = -1e9;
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
    /// <summary>`on`: a battle of the story as it stands, that may have been left in the middle.</summary>
    public Fight(App app, Boss boss, Difficulty level, RoadPlay? road = null, ICoach? coach = null, Game? on = null) {
        (this.app, Boss, Level, this.road, this.coach) = (app, boss, level, road, coach);
        Dress();
        seen = state = road?.At.Battle.Shown ?? new(boss, Battle.Players(boss, app.Save.Name), []);
        (due, shown, Drawn) = (road?.At.Battle.Blows.Count ?? 0, road?.At.Battle.Blows.Count ?? 0, road?.At.Drawn ?? false);
        // Its blows have been seen before the program was closed.
        if (on is not null) { Drawn = new Battle(boss, on.Players, on.History).Draw; seen = state = Now(on); due = shown = heard = Past(on); }
        rose = state.Risen;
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
    /// <summary>What stands on somebody's plate, and whose side they are on; `Marked`: two play against two, and the plates have the colour of their side.</summary>
    public (string Text, bool Yours)? Tag(string id) => id == Battle.TheBoss ? ("BOSS", false) : id == Battle.Mate ? ("PARTNER", true) : id.StartsWith("head", StringComparison.Ordinal) ? (Marked ? $"WITH  {Boss.Name.ToUpperInvariant()}" : Boss.HeadTag, false) : null;
    public bool Marked => Boss.Mate is not null;

    public void Update(Table t) {
        var g = t.Game;
        double now = app.Ui.Now;
        bool Enough() => app.Ui.Clicked || app.Ui.Active && (app.Ui.Pressed(Key.Space) || app.Ui.Pressed(Key.Enter));
        state = Now(g);
        if (blow is not null && shown == due && (blow.Over(seen.Blows[^1].Rose) || Enough())) (blow, ToldAt) = (null, now);
        if (Over && !written && road is null && coach is null) { written = true; app.Save.Fought(Boss.Id, Level, Stars); }
        if (t.Settled && Past(g) > shown) {
            if (due != Past(g)) {
                (due, dueAt) = (Past(g), now);
                // The coin and the hourglass only change what came of a blow: that isn't made again.
                blow = !app.Calm && Last(g) is { } made && Blow.Ms(made) > 0 ? new(app, made) : null;
            }
            // It hits when it lands, and at once if somebody has seen enough.
            if (blow is null ? now - dueAt >= 250 : blow.Landed || Enough()) Hits(t, g);
        }
        else if (road is not null && t.Settled && t.Decided && (state.YourLife, state.BossLife, state.Won) != (seen.YourLife, seen.BossLife, seen.Won)) { seen = state; if (Over) Speak(Won ? "lose" : "win", now + 250); } // you have left it at that: a candle burns, or it is over
        if (state.Draw && !Drawn && t.Settled) { Drawn = true; if (road is not null) t.Walk(road.At.Next()!); else t.Swap(Battle.Toss(g)); return; }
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
    /// <summary>What the last round did, if it is still to be made; the Jester waits as long as it takes, too.</summary>
    RoundBlow? Last(Game g) => road is not null ? road.At.Battle.Blows.Count > 0 && road.At.Battle.Blows[^1].After == Afterwards.None ? road.Blow() : null
        : Made(g);
    /// <summary>The last round of a battle of the story, with all that came to it.</summary>
    public RoundBlow? Made(Game g) => Now(g).Blows is { Count: > 0 } all ? FightWords.Blow(Boss, all, g.Players, g.History.First(r => r.Round == all[^1].Round)) : null;
    public double MakesMs(Game g) => !app.Calm && Last(g) is { } b ? Blow.Ms(b) : 0;
    /// <summary>The blow in the middle of the table. `home`: where a keepsake lies.</summary>
    public void Show(Func<string, Box?> home) => blow?.Show(app.Draw, home, Face, Bars().You);
    public (float Up, float Z) Hop(string id) => blow?.Hop(id) ?? (0, 1);
    public (float X, float Y) Nudge => blow?.Nudge ?? (0, 0);
    /// <summary>Both blows land.</summary>
    void Hits(Table t, Game g) {
        double now = app.Ui.Now;
        var before = seen;
        shown = Past(g);
        seen = Now(g);
        blowAt = now;
        if (seen.Blows.Count > 0 && seen.Blows[^1] is { } b) {
            if (app.Calm) { if (b.ToYou + b.ToBoss > 0) app.Sound.Play("chip", 120); }
            else {
                if (b.ToBoss > 0) {
                    int power = Power(b.ToBoss);
                    app.Sound.Play("blow", 0, .55 + .15 * power);
                    app.Particles.Hit(Face, power);
                    if (power == 3) { app.Sound.Play("crush", 0, Math.Min(1, .6 + b.ToBoss / (2.0 * Boss.Life.Boss))); t.Quake(); }
                    if (b.Boss == 0 || b.Rose) app.Sound.Play("fall", 0, .8);
                }
                if (b.ToYou > 0) app.Sound.Play("hurt", 0, Math.Min(1, .6 + b.ToYou / (double)Boss.Life.You));
            }
        }
        if (g.History.Count > heard || seen.Won is not null) { heard = g.History.Count; Speak(Remark(before, seen, g.History[^1], g.Players), now); }
    }
    /// <summary>How hard it was: 1 to 3, by the share of his life.</summary>
    int Power(long hit) => (double)hit / Boss.Life.Boss is > .3 ? 3 : (double)hit / Boss.Life.Boss > .12 ? 2 : 1;
    Box Face => Box.Mid(app.Draw.W / 2, 115, 72, 66);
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
        double t1 = (now - blowAt) / 1900, shakes = (now - blowAt) / 300;
        // Your bar shakes when it is hit.
        float far = app.Calm || blow is not { ToYou: > 0 } || shakes > 1 ? 0 : Math.Min(9, 3 + 14f * blow.ToYou / Boss.Life.You) * (float)(1 - shakes) * MathF.Sin((float)shakes * 18);
        Side(d, new(b.X + far, b.Y + 2 + Math.Abs(far) * .3f, half, 44), Titled(d, t.Game.Players[t.Me].Name, half), you.At(now), seen.YourLife, Boss.Life.You, "#5cb865", "#2f8f45", false, blow?.ToYou ?? 0, (blow as RoadBlow)?.Mended ?? 0, t1);
        Side(d, new(b.R - half, b.Y + 2, half, 44), Boss.Name, his.At(now), seen.BossLife, Boss.Life.Boss, "#e2604c", "#b3281c", true, blow?.ToBoss ?? 0, blow?.Healed ?? 0, t1);
        // Its face between them.
        // He is thrown back when he is hit, and it hurts for a moment; if he wasn't, he lunges at your bar.
        var face = Face;
        Color? tone = null;
        if (!app.Calm && blow is { ToBoss: > 0 }) {
            int power = Power(blow.ToBoss);
            double u = (now - blowAt) / (380 + 90 * power);
            if (u < 1) {
                float k = (float)((1 - u) * (1 - u)), z = 4 + 5 * power;
                face = Box.Mid(face.Cx + z * .7f * MathF.Sin((float)u * 15 + .6f) * k, face.Cy - z * MathF.Cos((float)u * 11) * k, 72 * (1 - .05f * power * k), 66 * (1 - .05f * power * k));
                tone = White.Mix("#ff7a55", Math.Min(1, 1.5 * k));
            }
        }
        if (!app.Calm && blow is { ToBoss: 0, ToYou: > 0 } && (now - blowAt) / 300 is > 0 and < 1 and var lunge) face = face with { X = face.X - 20 * MathF.Sin(MathF.PI * MathF.Sqrt((float)lunge)) };
        d.Sheet(face, "#2a2030", 3, 0);
        d.Portrait(Story.CardOf(Boss), face.Grow(-3), tone);
        // What it says, beside its seat.
        double since = now - sayAt;
        if (coach is not null || since < 0 || (since > 4600 && !Over) || !t.Decided || road is { Betting: true }) return; // (not over the stage of the coin)
        const float size = 19;
        float w = Math.Min(300, d.Width(say, size)) + 30, h = d.Height(say, size, 300) + 18;
        float pop = (float)Math.Clamp(since / 180, 0, 1);
        using var _ = d.With(pop);
        var q = new Box(d.W / 2 + 124, 163, w, h);
        if (t.Results && t.Ribbon.Y < q.B + 8) q = q with { X = Math.Max(q.X, t.Ribbon.R + 24) }; // beside the sign over tall results
        // Two against two (your partner sits below its face), and seven at the table: it speaks from its life bar.
        bool aside = Marked || t.Game.Seats > 6;
        if (aside) {
            q = q with { X = d.W - 34 - w, Y = 165 };
            d.Triangles([(q.R - 52, q.Y + 2, Ink), (q.R - 30, q.Y + 2, Ink), (q.R - 41, q.Y - 13, Ink)]);
        }
        else d.Triangles([(q.X - 13, q.Y + 17, Ink), (q.X + 2, q.Y + 6, Ink), (q.X + 2, q.Y + 28, Ink)]);
        d.Sheet(q, "#fffaf0", 3, 2);
        if (aside) d.Triangles([(q.R - 49, q.Y + 4, "#fffaf0"), (q.R - 33, q.Y + 4, "#fffaf0"), (q.R - 41, q.Y - 7, "#fffaf0")]);
        else d.Triangles([(q.X - 7, q.Y + 17, "#fffaf0"), (q.X + 4, q.Y + 9, "#fffaf0"), (q.X + 4, q.Y + 25, "#fffaf0")]);
        d.Speak(say, q.X + 15, q.Y + 9, 300, size, 1.2f, since);
    }
    /// <summary>With your title, if there is room beside the numbers (D-200).</summary>
    static string Titled(Draw d, string name, float w) => Honours.Title is { } title && $"{name}, {title}" is var both && d.Width(both, 20) < w - 110 ? both : name;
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

    /// <summary>The blows so far, and on the Road what came after them.</summary>
    public IReadOnlyList<Engine.Blow> Blows(Game g) => Now(g).Blows;
    /// <summary>The life you came with.</summary>
    public int From => road is null ? Boss.Life.You : Math.Min(road.At.Run.Life, Boss.Life.You);
    /// <summary>Round by round, for the scoreboard and the end.</summary>
    public FightRound[] Rounds(Game g) => FightWords.History(Boss.Name, road is not null ? road.At.Battle.Blows : Blows(g), g.Players, g.History, From, Boss.Life.Boss);
    /// <summary>The buttons when it is over.</summary>
    public void Ends(App app, Action<string, string, Action, bool> press, Action again) {
        var next = Won ? app.Save.Way.Next(Boss.Id) : null;
        // The first win: what comes of it is told on the way, and there it goes on.
        bool tale = Won && app.Save.Tale.Now == Boss.Id;
        if (tale) press("list", "Go on", () => app.Go(new Story(app)), true);
        else if (next is not null && next.Id != Boss.Id) press("next", next.Secret && app.Save[Summon.SeenKey] is null ? "Who is there?" : "Next boss", () => Entrance.Choose(app, next), true);
        else next = null;
        press("again", Won ? "Fight again" : "Try again", again, !tale && next is null);
        if (Way is Help.Easier easier) press("help", $"Try it on {easier.At}", () => { app.Save.Level = easier.At; Meet.Fight(app, Bosses.ById(Boss.Id)); }, false);
        if (Way is Help.On) press("help", "Go on to the next boss", () => { app.Save.PassBy(Boss.Id); app.Go(new Story(app)); }, false);
        if (!tale) press("list", "All bosses", () => app.Go(new Story(app)), false);
    }
    /// <summary>After too many lost battles in a row (D-198): one calm way out beside the usual buttons.</summary>
    Help? Way => Over && !Won && road is null && coach is null ? app.Save.Way.HelpFor(Boss.Id, Level) : null;
    /// <summary>And a sentence with the results.</summary>
    public string? Advice => Way switch {
        Help.Easier e => $"{app.Save.Story[Boss.Id].Row} lost in a row. On {e.At} it is more of a game, and {Level} can wait.",
        Help.On => $"{app.Save.Story[Boss.Id].Row} lost in a row. You can leave {Boss.Name} for later and come back.", _ => null,
    };
}
