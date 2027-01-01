// The Jester teaches (tutorial.tsx): a lesson of Engine/Lessons.cs at the real table. The others move by themselves, he
// speaks in a row of his own above your cards, waits for your move, says why another one is worse and points at what he
// means. After the last step of the last lesson the round is yours, against bots, and he only advises.
using System.Text.Json;

namespace JestersGambit.Desktop;
using Engine;
using static Draw;

/// <summary>Who speaks in the row above your cards: the Jester in a lesson, or in an example that plays by itself (Watch.cs).</summary>
public interface ICoach {
    /// <summary>In place of the round: "Lesson 2 / 7".</summary>
    string Label { get; }
    /// <summary>Back to where it was started.</summary>
    Action Close { get; }
    /// <summary>With the cards of the old theme, whatever is worn.</summary>
    bool Teaches { get; }
    /// <summary>What he says, since when, and whether all of it is there. Between two things the last one stays.</summary>
    string Words { get; }
    double WordsAt { get; }
    bool Finished { get; }
    void Hurry();
    /// <summary>He has just said no: the bubble shakes.</summary>
    bool No { get; }
    double NoAt { get; }
    /// <summary>The script is over: the round is yours. `Free`: that will come.</summary>
    bool Own { get; }
    bool Free { get; }
    /// <summary>He explains: the table waits, and a finished trick stays on it.</summary>
    bool Holds { get; }
    /// <summary>He has said what you should do now.</summary>
    bool Asks { get; }
    /// <summary>The button to go on, from the moment he begins to explain.</summary>
    string? Next { get; }
    /// <summary>What he points at while he explains: a place at the table, or a plate.</summary>
    bool Shows(string place);
    bool Shows(int seat);
    void Finish();
    /// <summary>How high the row is in which he speaks. The table gets smaller by it, so it has no more than it needs: a side bet or the sword takes three lines.</summary>
    float High { get; }
}
/// <summary>The same at a table: the normal one, or that of Sealed Fate.</summary>
public interface ICoach<TTable, TMove> : ICoach where TMove : class {
    /// <summary>The move he points at. `always`: also while you are still to find it out.</summary>
    TMove? Goal(TTable t, bool always = false);
    /// <summary>You make a move: may it be? If not, he says why.</summary>
    bool Takes(TTable t, TMove m);
    void Moved(TTable t);
    void GoOn(TTable t);
    void Update(TTable t, double ms);
}

public sealed class Tutor : ICoach<Table, Move> {
    public Lesson Lesson { get; }
    public string Label { get; }
    public Action Close { get; }
    public bool Teaches => true;
    public bool Free => Lesson.Free;
    public float High => Coaching.HighFor(Lesson.Scene.Config.Mods, Lesson.Free ? 146 : 120);
    readonly App app;
    int at;
    /// <summary>Which step it is.</summary>
    public int At => at;
    /// <summary>The words of this step are being said, or have been.</summary>
    bool speaking;
    double due;
    Move? wrong;
    string advice = "";

    public string Words { get; private set; } = "";
    public double WordsAt { get; private set; }
    bool all;
    public double NoAt { get; private set; } = -1e9;
    public bool No => wrong is not null;

    Tutor(App app, Lesson lesson, Action close) {
        (this.app, Lesson, Close) = (app, lesson, close);
        int n = Lessons.Base.TakeWhile(l => l != lesson).Count();
        Label = n < Lessons.Base.Count ? $"Lesson {n + 1} / {Lessons.Base.Count}" : "Lesson";
        due = Now + (lesson.Scene.Wild is null ? 300 : 700); // the wheel's rule is announced meanwhile
    }
    /// <summary>A lesson at the table. `close`: where it leads when it is over, or left.</summary>
    public static void Start(App app, string id, Action close) {
        if (id == Showcases.Yours) { Watch.Open(app, id, close, mine: true); return; } // the Road is learned in its own example, with your own hands
        if (SealedLessons.ById(id) is { } other) { SealedTutor.Start(app, other, close); return; }
        var l = Lessons.ById(id);
        // At a boss's table: the same, with both lives above it.
        var tutor = new Tutor(app, l, close);
        app.Go(new Table(app, l.Scene.Start(), _ => (Level.Medium, null), $"Tutorial: {l.Title}", () => Start(app, id, close), l.Boss is { } b ? new Fight(app, Bosses.ById(b), Difficulty.Medium, coach: tutor) : null, tutor));
    }
    /// <summary>Played to the end: it is ticked off, and the next one follows, if there is one.</summary>
    public void Finish() {
        app.Save.Learn(Lesson.Id);
        if (Lessons.After(Lesson) is { } next) Start(app, next.Id, Close); else Close();
    }

    double Now => app.Ui.Now;
    Step? Step => at < Lesson.Steps.Length ? Lesson.Steps[at] : null;
    public bool Own => Step is null;
    public bool Holds => Step is Step.Say;
    public bool Asks => Own || (speaking && Step is Step.Yours);
    public bool Finished => all || Spoken.Said(Words, Now - WordsAt) >= Words.Length;
    public void Hurry() => all = true;
    public string? Next => speaking && Step is Step.Say s ? s.Next : null;
    public void GoOn(Table t) { if (at == Lesson.Steps.Length - 1 && !Lesson.Free) Finish(); else Move(t); }

    public bool Shows(string place) => speaking && Step is Step.Say s && s.Place == place;
    public bool Shows(int seat) => speaking && Step is Step.Say s && s.Plates.Contains(seat);
    /// <summary>The move he points at: at once where there is nothing to find out, otherwise after a wrong one.</summary>
    public Move? Goal(Table t, bool always = false) => speaking && Step is Step.Yours y && (always || y.Show || wrong is not null) ? y.Good(t.Game)[0] : null;

    public bool Takes(Table t, Move m) {
        if (Own) return true;
        if (!speaking || Step is not Step.Yours y) return false;
        if (y.Good(t.Game).Contains(m)) return true;
        (wrong, NoAt) = (m, Now);
        Say(y.Answer(m));
        return false;
    }
    public void Moved(Table t) { if (!Own) Move(t); }

    void Say(string words) => (Words, WordsAt, all) = (words, Now, false);
    /// <summary>To the next step.</summary>
    void Move(Table t) {
        at++;
        (speaking, wrong) = (false, null);
        due = Step is Step.Theirs ? Math.Max(Now + Think(t.Game), t.FreeAt + 150) : Now + Pause(t);
        if (Step is Step.Theirs x) Say($"{t.Game.Players[x.Seat].Name} {t.Game.Phase switch { Phase.Bidding => "bids", Phase.AdjustBids => "thinks about the sword", _ => "plays" }}…");
    }
    public void Update(Table t, double ms) {
        if (t.Paused) { due += ms; return; }
        if (Own) {
            // While your card lies in a trick that isn't over, nobody knows yet whether it is yours: he waits for the end of it.
            var says = t.Game.Phase == Phase.Playing && t.Game.Table.Any(p => p.Seat == t.Me) ? "" : Lessons.Advice(t.Game, t.Me);
            if (says != advice) (advice, due) = (says, Now + (Words == "" ? 0 : Pause(t)));
            if (Words != advice && Now >= due) Say(advice);
            return;
        }
        if (speaking || Now < due) return;
        switch (Step) {
            case Step.Theirs x: t.Do(x.Seat, x.Move); Move(t); break;
            case Step.Say s: speaking = true; Say(s.Text); break;
            case Step.Yours y: speaking = true; Say(y.Text); break;
        }
    }
    /// <summary>How long after a move he begins to speak. Short, because his words take their time (D-099): the card lands while he says the first of them.</summary>
    public static double Pause(Table t) {
        var g = t.Game;
        bool first = g.Tricks.Count == 0, trickOver = g.Table.Count == 0;
        return g.Phase switch {
            Phase.RoundOver => Math.Max(0, t.FreeAt - t.Time) + 200, // when the results are there
            Phase.AdjustBids => 300, Phase.Bidding => 200,
            // The first trick: under chaos the hands pass first, half-blind cards turn over.
            _ => !trickOver ? 450 : !first ? 650 : g.HandFrom is not null ? 1200 : g.Config.Has(Mods.HalfBlind) ? 600 : 200,
        };
    }
    /// <summary>How long the others think. A table full of them doesn't take longer.</summary>
    public static double Think(Game g) => (g.Phase == Phase.Playing ? 1100 : 900) * (g.Seats > 4 ? .55 : 1);
}

/// <summary>What the save file knows about lessons, under the names of the web version (tutorial.tsx, intro.tsx).</summary>
public static class Learned {
    const string Done = "wizard.tutorial.v1", Met = "jg-met-jester";
    /// <summary>Things only somebody who has played before has in the file.</summary>
    static readonly string[] traces = ["jg-story", "jg-story-old", "jg-boss-met", "jg-bosses", "jg-look", "wizard.name"];

    /// <summary>The ids of the lessons played to the end: a list, also of lessons that are only in the web version.</summary>
    public static List<string> Lessons(this Save s) {
        try {
            using var doc = JsonDocument.Parse(s[Done] ?? "[]");
            return doc.RootElement.ValueKind != JsonValueKind.Array ? [] : [.. doc.RootElement.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.String).Select(x => x.GetString()!)];
        } catch (JsonException) { return []; }
    }
    public static void Learn(this Save s, string id) {
        var all = s.Lessons();
        if (all.Contains(id)) return;
        using var m = new MemoryStream();
        using (var j = new Utf8JsonWriter(m)) {
            j.WriteStartArray();
            foreach (var x in all.Append(id)) j.WriteStringValue(x);
            j.WriteEndArray();
        }
        s[Done] = System.Text.Encoding.UTF8.GetString(m.ToArray());
    }
    /// <summary>Never met the Jester, never finished a lesson, never played.</summary>
    public static bool Newcomer(this Save s) => s[Met] is null && s.Lessons().Count == 0 && traces.All(t => string.IsNullOrEmpty(s[t]));
    public static void MeetJester(this Save s) => s[Met] = "1";
    /// <summary>For the test robot: as if nobody had ever played.</summary>
    public static void Forget(this Save s) { foreach (var k in traces.Append(Done).Append(Met)) s[k] = null; }
}

public sealed partial class Table {
    readonly ICoach<Table, Move>? tutor;
    float CoachH => tutor!.High;
    float CoachRoom => CoachH + 10;
    public int Me => me;
    public double Time => now;
    /// <summary>When the last trick has gone, and after a round the blow has landed.</summary>
    public double FreeAt => (done?.GoneAt ?? 0) + (g.Phase == Phase.RoundOver || Over ? fight?.MakesMs(g) ?? 0 : 0);
    /// <summary>The upper edge of his row, when the results are above it.</summary>
    float CoachEnd => d.H - 34 - CoachH;

    /// <summary>While he explains, a finished trick stays where it is.</summary>
    void HoldTrick() {
        if (done is not { } t) return;
        if (tutor!.Holds && g.Phase == Phase.Playing && now + 100 > t.SweepAt) done = t = t with { SweepAt = now + 100, GoneAt = now + 100 + SweepMs };
        if (before < t.SweepAt && now >= t.SweepAt) app.Sound.Play("sweep", 0, .7);
    }
    /// <summary>The button for the move he points at; a side bet comes before the bid, a player before the change.</summary>
    string? Goal(bool always = false) => tutor?.Goal(this, always) switch {
        Move.Play p => $"card:{p.Card}", Move.Bid { Side: { } s } when betOn != s.Target => $"side:{s.Target}", Move.Bid { Side: { } s } when bet?.Tricks != s.Tricks => $"tricks:{s.Tricks}",
        Move.Bid { Side: null } when betOn is not null => "side:none", Move.Bid b => $"bid:{b.Tricks}", Move.Adjust a => swordAt == a.Target ? $"by:{a.Delta}" : $"sword:{a.Target}", Move.SkipAdjust => "sword:none", _ => null,
    };
    /// <summary>For the test robot: what to press now.</summary>
    public string Wanted() => Goal(always: true)!;
    public ICoach<Table, Move>? Tutor => tutor;
    /// <summary>A golden frame round what he points at.</summary>
    public void Point(bool on, Box b) { if (on) Coaching.Point(app, b); }

    /// <summary>His face, his words, and beside them what you can do.</summary>
    void Coach(double ms) {
        var t = tutor!;
        bool results = Results;
        if (t.Own && !results) {
            // Your own round: the turn wheel and the colour to follow are there as in a real game.
            wheel.Update(g.Seats, g.Turn, Holding || Revealing || now - roundAt < DealMs, now, app.Calm);
            wheel.Draw(d, d.W / 2, l.WordsY - Desktop.Wheel.H, [.. g.Players.Select(p => p.Name)], me, now, ms);
            if (wheel.Shown) Parts.Add(("wheel", new(d.W / 2 - Desktop.Wheel.W / 2, l.WordsY - Desktop.Wheel.H, Desktop.Wheel.W, Desktop.Wheel.H)));
        }
        var f = new Flow();
        if (!results) {
            if (t.Own && g.Phase == Phase.Playing && g.Table.Count > 0 && !Holding) Follow(f);
            if (myMove && g.Phase == Phase.Bidding) Bidding(f);
            if (g.Phase == Phase.AdjustBids) Sword(f, myMove);
        }
        if (t.Next is { } next) {
            if (t.Finished) { Press(f, "coach", next, () => t.GoOn(this), Desktop.Look.Gold, move: false); ui.First("coach"); } else f.Add(ui.Wide(next), 46, (_, _) => { }); // its place is kept
        }
        if (results && t is Watch w) w.Ends(f);
        Coaching.Row(app, t, f, results ? CoachEnd : d.H - 198 - CoachH, myMove);
    }
}

/// <summary>The Jester's row, the same at every table.</summary>
public static class Coaching {
    public static float HighFor(Mods m, float usual) => (m & (Mods.SideBets | Mods.DoubleEdge)) != 0 ? 146 : usual;

    /// <summary>A golden frame round what he points at.</summary>
    public static void Point(App app, Box b) {
        float beat = app.Calm ? 1 : .5f + .5f * MathF.Sin((float)app.Ui.Now / 220);
        app.Draw.Frame(b.Grow(7), 6, Ink);
        app.Draw.Frame(b.Grow(6), 4, Gold.Mix("#fff2b0", beat));
    }
    /// <summary>His face, his words, and beside them what you can do. `y`: its upper edge; `mine`: it is your turn.</summary>
    public static Box Row(App app, ICoach t, Flow f, float y, bool mine) {
        var (d, ui, now) = (app.Draw, app.Ui, app.Ui.Now);
        bool said = t.Finished;
        const float face = 76, pad = 14, gap = 28;
        var (cw, ch) = f.Size(560);
        float beside = cw > 0 ? cw + 20 : 0, w = Math.Min(720, d.W - 56 - 2 * pad - face - gap - beside), whole = 2 * pad + face + gap + w + beside, high = t.High;
        var box = new Box(d.W / 2 - whole / 2, y, whole, high);
        d.Sheet(box, mine ? Paper : "#e4d3a8", 3, 4);
        var him = new Box(box.X + pad, box.Cy - 35, face, 70);
        d.Sheet(him, "#2a2030", 3, 2);
        d.Portrait(Card.Jester(1), him.Grow(-3));
        // As big as there is room for.
        float size = 22;
        while (size > 15 && d.Height(t.Words, size, w - 32) > high - 34) size -= .5f;
        float words = d.Height(t.Words, size, w - 32), shake = !app.Calm && now - t.NoAt < 350 ? MathF.Sin((float)(now - t.NoAt) / 350 * MathF.Tau * 2) * 7 : 0;
        var b = Box.Mid(him.R + gap + w / 2 + shake, box.Cy, w, Math.Max(52, words + 18));
        Color back = t.No ? "#fbe3d6" : "#fffaf0";
        d.Triangles([(b.X - 15, b.Cy, Ink), (b.X + 2, b.Cy - 12, Ink), (b.X + 2, b.Cy + 12, Ink)]);
        d.Sheet(b, back, 3, 2);
        d.Triangles([(b.X - 9, b.Cy, back), (b.X + 4, b.Cy - 9, back), (b.X + 4, b.Cy + 9, back)]);
        if (said) d.Para(t.Words, b.X + 16, b.Cy - words / 2, w - 32, size, Ink); else d.Speak(t.Words, b.X + 16, b.Cy - words / 2, w - 32, size, 1.2f, now - t.WordsAt);
        f.Draw(box.R - pad - cw / 2, box.Cy - ch / 2, 560);
        // While the others move there is nothing to press: a Space too many shouldn't land on some button at the top.
        if (ui.Active && t.Next is null && !t.Asks && !ui.Chosen) { ui.Pressed(Key.Space); ui.Pressed(Key.Enter); }
        // A click on his words, or Space where he only explains, and all of them are there.
        if (!said && ui.Active && ((ui.Clicked && b.Has(ui.Mx, ui.My)) || (t.Next is not null && (ui.Pressed(Key.Space) || ui.Pressed(Key.Enter))))) t.Hurry();
        return box;
    }
}
