// The Jester teaches (tutorial.tsx): a lesson of Engine/Lessons.cs at the real table. The others move by themselves, he
// speaks in a row of his own above your cards, waits for your move, says why another one is worse and points at what he
// means. After the last step of the last lesson the round is yours, against bots, and he only advises.
using System.Text.Json;

namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed class Tutor {
    public Lesson Lesson { get; }
    /// <summary>In place of the round: "Lesson 2 / 7".</summary>
    public string Label { get; }
    /// <summary>Back to where the lesson was started.</summary>
    public Action Close { get; }
    readonly App app;
    int at;
    /// <summary>Which step it is.</summary>
    public int At => at;
    /// <summary>The words of this step are being said, or have been.</summary>
    bool speaking;
    double due;
    Move? wrong;
    string advice = "";

    /// <summary>What he says, since when, and whether all of it is there at once. Between two things the last one stays.</summary>
    public string Words { get; private set; } = "";
    public double WordsAt { get; private set; }
    bool all;
    /// <summary>He has just said no: the bubble shakes.</summary>
    public double NoAt { get; private set; } = -1e9;
    public bool No => wrong is not null;

    Tutor(App app, Lesson lesson, Action close) {
        (this.app, Lesson, Close) = (app, lesson, close);
        int n = Lessons.Base.TakeWhile(l => l != lesson).Count();
        Label = lesson.Mode is null ? $"Lesson {n + 1} / {Lessons.Base.Count}" : "Lesson";
        due = Now + (lesson.Scene.Wild is null ? 300 : 700); // the wheel's rule is announced meanwhile
    }
    /// <summary>A lesson at the table. `close`: where it leads when it is over, or left.</summary>
    public static void Start(App app, string id, Action close) {
        if (SealedLessons.ById(id) is { } other) { SealedTutor.Start(app, other, close); return; }
        var l = Lessons.ById(id);
        app.Go(new Table(app, l.Scene.Start(), _ => (Level.Medium, null), $"Tutorial: {l.Title}", () => Start(app, id, close), tutor: new(app, l, close)));
    }
    /// <summary>Played to the end: it is ticked off, and the next one follows, if there is one.</summary>
    public void Finish() {
        app.Save.Learn(Lesson.Id);
        if (Lessons.After(Lesson) is { } next) Start(app, next.Id, Close); else Close();
    }

    double Now => app.Ui.Now;
    Step? Step => at < Lesson.Steps.Length ? Lesson.Steps[at] : null;
    /// <summary>The script is over: the round is yours.</summary>
    public bool Own => Step is null;
    /// <summary>He explains: the table waits, and a finished trick stays on it.</summary>
    public bool Holds => Step is Step.Say;
    /// <summary>He has said what you should do now.</summary>
    public bool Asks => Own || (speaking && Step is Step.Yours);
    public bool Finished => all || Spoken.Said(Words, Now - WordsAt) >= Words.Length;
    public void Hurry() => all = true;
    /// <summary>The button to go on, from the moment he begins to explain.</summary>
    public string? Next => speaking && Step is Step.Say s ? s.Next : null;
    public void GoOn(Table t) { if (at == Lesson.Steps.Length - 1 && !Lesson.Free) Finish(); else Move(t); }

    /// <summary>What he points at while he explains: a place at the table, or a plate.</summary>
    public bool Shows(string place) => speaking && Step is Step.Say s && s.Place == place;
    public bool Shows(int seat) => speaking && Step is Step.Say s && s.Plates.Contains(seat);
    /// <summary>The move he points at: at once where there is nothing to find out, otherwise after a wrong one.</summary>
    public Move? Goal(Game g, bool always = false) => speaking && Step is Step.Yours y && (always || y.Show || wrong is not null) ? y.Good(g)[0] : null;

    /// <summary>You make a move: may it be? If not, he says why.</summary>
    public bool Takes(Game g, Move m) {
        if (Own) return true;
        if (!speaking || Step is not Step.Yours y) return false;
        if (y.Good(g).Contains(m)) return true;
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
            var says = Lessons.Advice(t.Game, t.Me);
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
    static double Pause(Table t) {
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
    static double Think(Game g) => (g.Phase == Phase.Playing ? 1100 : 900) * (g.Seats > 4 ? .55 : 1);
}

/// <summary>What the save file knows about lessons, under the names of the web version (tutorial.tsx, intro.tsx).</summary>
public static class Learned {
    const string Done = "wizard.tutorial.v1", Met = "jg-met-jester";
    /// <summary>Things only somebody who has played before has in the file.</summary>
    static readonly string[] traces = ["jg-bosses", "jg-boss-met", "jg-look", "wizard.name"];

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
    readonly Tutor? tutor;
    /// <summary>The row above your cards where he speaks: the table gets smaller by this much.</summary>
    const float CoachH = 146, CoachRoom = CoachH + 10;
    public int Me => me;
    public double Time => now;
    /// <summary>When the last trick has gone.</summary>
    public double FreeAt => done?.GoneAt ?? 0;
    /// <summary>The upper edge of his row, when the results are above it.</summary>
    float CoachEnd => d.H - 34 - CoachH;

    /// <summary>While he explains, a finished trick stays where it is.</summary>
    void HoldTrick() {
        if (done is not { } t) return;
        if (tutor!.Holds && g.Phase == Phase.Playing && now + 100 > t.SweepAt) done = t = t with { SweepAt = now + 100, GoneAt = now + 100 + SweepMs };
        if (before < t.SweepAt && now >= t.SweepAt) app.Sound.Play("sweep", 0, .7);
    }
    /// <summary>The button for the move he points at; a side bet comes before the bid, a player before the change.</summary>
    string? Goal(bool always = false) => tutor?.Goal(g, always) switch {
        Move.Play p => $"card:{p.Card}", Move.Bid { Side: { } s } when betOn != s.Target => $"side:{s.Target}", Move.Bid { Side: { } s } when bet?.Tricks != s.Tricks => $"tricks:{s.Tricks}",
        Move.Bid { Side: null } when betOn is not null => "side:none", Move.Bid b => $"bid:{b.Tricks}", Move.Adjust a => swordAt == a.Target ? $"by:{a.Delta}" : $"sword:{a.Target}", Move.SkipAdjust => "sword:none", _ => null,
    };
    /// <summary>For the test robot: what to press now.</summary>
    public string Wanted() => Goal(always: true)!;
    public Tutor? Tutor => tutor;
    /// <summary>A golden frame round what he points at.</summary>
    void Point(bool on, Box b) {
        if (!on) return;
        float beat = app.Calm ? 1 : .5f + .5f * MathF.Sin((float)now / 220);
        d.Frame(b.Grow(7), 6, Ink);
        d.Frame(b.Grow(6), 4, Gold.Mix("#fff2b0", beat));
    }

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
        bool said = t.Finished;
        if (t.Next is { } next) {
            if (said) { Press(f, "coach", next, () => t.GoOn(this), Desktop.Look.Gold, move: false); ui.First("coach"); } else f.Add(ui.Wide(next), 46, (_, _) => { }); // its place is kept
        }

        const float face = 76, pad = 14, gap = 28;
        var (cw, ch) = f.Size(560);
        float beside = cw > 0 ? cw + 20 : 0, w = Math.Min(720, d.W - 56 - 2 * pad - face - gap - beside), whole = 2 * pad + face + gap + w + beside;
        var box = new Box(d.W / 2 - whole / 2, results ? CoachEnd : d.H - 198 - CoachH, whole, CoachH);
        d.Sheet(box, myMove ? Paper : "#e4d3a8", 3, 4);
        var him = new Box(box.X + pad, box.Cy - 35, face, 70);
        d.Sheet(him, "#2a2030", 3, 2);
        d.Portrait(Card.Jester(1), him.Grow(-3));
        // As big as there is room for.
        float size = 22;
        while (size > 15 && d.Height(t.Words, size, w - 32) > CoachH - 38) size -= .5f;
        float shake = !app.Calm && now - t.NoAt < 350 ? MathF.Sin((float)(now - t.NoAt) / 350 * MathF.Tau * 2) * 7 : 0, tall = Math.Max(52, d.Height(t.Words, size, w - 32) + 18);
        var b = Box.Mid(him.R + gap + w / 2 + shake, box.Cy, w, tall);
        Color back = t.No ? "#fbe3d6" : "#fffaf0";
        d.Triangles([(b.X - 15, b.Cy, Ink), (b.X + 2, b.Cy - 12, Ink), (b.X + 2, b.Cy + 12, Ink)]);
        d.Sheet(b, back, 3, 2);
        d.Triangles([(b.X - 9, b.Cy, back), (b.X + 4, b.Cy - 9, back), (b.X + 4, b.Cy + 9, back)]);
        if (said) d.Para(t.Words, b.X + 16, b.Cy - (tall - 18) / 2 + (tall - 18 - d.Height(t.Words, size, w - 32)) / 2, w - 32, size, Ink);
        else d.Speak(t.Words, b.X + 16, b.Cy - d.Height(t.Words, size, w - 32) / 2, w - 32, size, 1.2f, now - t.WordsAt);
        f.Draw(box.R - pad - cw / 2, box.Cy - ch / 2, 560);
        // While the others move there is nothing to press: a Space too many shouldn't land on some button at the top.
        if (ui.Active && t.Next is null && !t.Asks && !ui.Chosen) { ui.Pressed(Key.Space); ui.Pressed(Key.Enter); }
        // A click on his words, or Space where he only explains, and all of them are there.
        if (!said && ui.Active && ((ui.Clicked && b.Has(ui.Mx, ui.My)) || (t.Next is not null && (ui.Pressed(Key.Space) || ui.Pressed(Key.Enter))))) t.Hurry();
    }
}
