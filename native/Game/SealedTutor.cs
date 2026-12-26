// The Jester teaches Sealed Fate: a lesson of Engine/SealedLessons.cs at its table. It runs like the other lessons
// (Tutor.cs): the others move by themselves, he speaks in a row of his own above your cards and waits for your move.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed class SealedTutor {
    public SealedLesson Lesson { get; }
    /// <summary>Back to where the lesson was started.</summary>
    public Action Close { get; }
    readonly App app;
    double due;
    bool speaking, wrong, all;
    /// <summary>Which step it is.</summary>
    public int At { get; private set; }
    /// <summary>What he says, and since when.</summary>
    public string Words { get; private set; } = "";
    public double WordsAt { get; private set; }
    /// <summary>He has just said no: the bubble shakes.</summary>
    public double NoAt { get; private set; } = -1e9;
    public bool No => wrong;

    SealedTutor(App app, SealedLesson lesson, Action close) { (this.app, Lesson, Close) = (app, lesson, close); due = Now + 300; }
    /// <summary>A lesson at the table. `close`: where it leads when it is over, or left.</summary>
    public static void Start(App app, SealedLesson l, Action close) => app.Go(new SealedTable(app, l.Scene, () => Start(app, l, close), new(app, l, close)));
    public void Finish() {
        app.Save.Learn(Lesson.Id);
        if (SealedLessons.After(Lesson) is { } next) Start(app, next, Close); else Close();
    }

    double Now => app.Ui.Now;
    SealedStep Step => Lesson.Steps[At];
    /// <summary>He explains: a finished trick stays on the table meanwhile.</summary>
    public bool Holds => Step is SealedStep.Say;
    /// <summary>He has said what you should do now.</summary>
    public bool Asks => speaking && Step is SealedStep.Yours;
    public bool Finished => all || Spoken.Said(Words, Now - WordsAt) >= Words.Length;
    public void Hurry() => all = true;
    public string? Next => speaking && Step is SealedStep.Say s ? s.Next : null;
    public void GoOn(SealedTable t) { if (At == Lesson.Steps.Length - 1) Finish(); else Move(t); }
    public bool Pool => speaking && Step is SealedStep.Say { Pool: true };
    public bool Shows(int seat) => speaking && Step is SealedStep.Say s && s.Plates.Contains(seat);
    /// <summary>The move he points at: at once where there is nothing to find out, otherwise after a wrong one.</summary>
    public SealedMove? Goal(bool always = false) => speaking && Step is SealedStep.Yours y && (always || y.Show || wrong) ? y.Move : null;

    /// <summary>You make a move: may it be? If not, he says why.</summary>
    public bool Takes(SealedMove m) {
        if (!speaking || Step is not SealedStep.Yours y) return false;
        if (y.Move.Equals(m)) return true;
        (wrong, NoAt) = (true, Now);
        Say(y.Answer(m));
        return false;
    }
    void Say(string words) => (Words, WordsAt, all) = (words, Now, false);
    /// <summary>To the next step.</summary>
    public void Move(SealedTable t) {
        At++;
        (speaking, wrong) = (false, false);
        var v = t.View;
        due = Step is SealedStep.Theirs ? Math.Max(Now + (v.Phase == SealedPhase.Playing ? 1100 : 900), t.FreeAt + 150)
            : v.Turn is null ? Math.Max(Now, t.FreeAt) + 200 // when the results are there
            : Now + (v.Phase == SealedPhase.Predict || v.LastTrick is null ? 250 : v.Table.Count == 0 ? 650 : 450);
        if (Step is SealedStep.Theirs x) Say($"{v.Players[x.Seat].Name} {(v.Phase == SealedPhase.Predict ? "predicts" : "plays")}…");
    }
    public void Update(SealedTable t, double ms) {
        if (t.Paused) { due += ms; return; }
        if (speaking || Now < due) return;
        if (Step is SealedStep.Theirs x) { t.Do(x.Seat, x.Move); Move(t); return; }
        speaking = true;
        Say(Step switch { SealedStep.Say s => s.Text, SealedStep.Yours y => y.Text, _ => "" });
    }
}

public sealed partial class SealedTable {
    readonly SealedTutor? tutor;
    /// <summary>The row above your cards where he speaks: the table gets smaller by this much.</summary>
    const float CoachH = 146, CoachRoom = CoachH + 10;
    public SealedTutor? Tutor => tutor;
    /// <summary>When the last trick has gone; while its winner chooses a seal, when that has been said.</summary>
    public double FreeAt => done is null ? 0 : double.IsInfinity(done.GoneAt) ? done.SaidAt : done.GoneAt;

    /// <summary>While he explains, a finished trick stays where it is.</summary>
    void HoldTrick() {
        if (done is { } t && tutor!.Holds && v.Turn is not null && now + 100 > t.SweepAt) done = t with { SweepAt = now + 100, GoneAt = now + 100 + SweepMs };
    }
    /// <summary>What to press for the move he points at; the seals come one after the other.</summary>
    string? Goal(SealedMove? m) {
        switch (m) {
            case SealedMove.Play p: return $"card:{p.Card}";
            case SealedMove.GiveBack b: return $"pick:back{b.Seal}";
            case SealedMove.Doom: return "doom";
            case SealedMove.Predict p: for (int c = 0; c < 5; c++) if (p.Seals[c] != want[c]) return $"pick:{(p.Seals[c] > want[c] ? "more" : "less")}{c}"; return "take";
            default: return null;
        }
    }
    string? goal;
    /// <summary>A golden frame round what he points at.</summary>
    void Point(bool on, Box b) {
        if (!on) return;
        d.Frame(b.Grow(7), 6, Ink);
        d.Frame(b.Grow(6), 4, Gold.Mix("#fff2b0", app.Calm ? 1 : .5f + .5f * MathF.Sin((float)now / 220)));
    }
    void Coach() {
        var t = tutor!;
        var f = new Flow();
        bool said = t.Finished, results = Results;
        if (t.Next is { } next) {
            if (said) { f.Add(ui.Wide(next), 46, (x, y) => { if (ui.Button("coach", new(x, y, ui.Wide(next), 42), next, Desktop.Look.Gold)) then = () => t.GoOn(this); }); ui.First("coach"); } else f.Add(ui.Wide(next), 46, (_, _) => { }); // its place is kept
        }
        const float face = 76, pad = 14, gap = 28;
        var (cw, ch) = f.Size(560);
        float beside = cw > 0 ? cw + 20 : 0, w = Math.Min(720, d.W - 56 - 2 * pad - face - gap - beside), whole = 2 * pad + face + gap + w + beside;
        var box = new Box(d.W / 2 - whole / 2, results ? d.H - 34 - CoachH : d.H - 198 - CoachH, whole, CoachH);
        Parts.Add(("Jester", box));
        d.Sheet(box, myMove ? Paper : "#e4d3a8", 3, 4);
        var him = new Box(box.X + pad, box.Cy - 35, face, 70);
        d.Sheet(him, "#2a2030", 3, 2);
        d.Portrait(Card.Jester(1), him.Grow(-3));
        float size = 22;
        while (size > 15 && d.Height(t.Words, size, w - 32) > CoachH - 38) size -= .5f;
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
    }
}
