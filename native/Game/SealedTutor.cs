// The Jester teaches Sealed Fate: a lesson of Engine/SealedLessons.cs at its table. It runs like the other lessons
// (Tutor.cs): the others move by themselves, he speaks in a row of his own above your cards and waits for your move.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed class SealedTutor : ICoach<SealedTable, SealedMove> {
    public SealedLesson Lesson { get; }
    public string Label => "Lesson";
    public Action Close { get; }
    public bool Teaches => true;
    public bool Own => false;
    public bool Free => false;
    public float High => 120;
    readonly App app;
    double due;
    bool speaking, wrong, all;
    /// <summary>Which step it is.</summary>
    public int At { get; private set; }
    public string Words { get; private set; } = "";
    public double WordsAt { get; private set; }
    public double NoAt { get; private set; } = -1e9;
    public bool No => wrong;

    SealedTutor(App app, SealedLesson lesson, Action close) { (this.app, Lesson, Close) = (app, lesson, close); due = Now + 300; }
    /// <summary>A lesson at the table. `close`: where it leads when it is over, or left.</summary>
    public static void Start(App app, SealedLesson l, Action close) => app.Go(new SealedTable(app, l.Scene, () => Start(app, l, close), new SealedTutor(app, l, close)));
    public void Finish() {
        app.Save.Learn(Lesson.Id);
        if (SealedLessons.After(Lesson) is { } next) Start(app, next, Close); else Close();
    }

    double Now => app.Ui.Now;
    SealedStep Step => Lesson.Steps[At];
    public bool Holds => Step is SealedStep.Say;
    public bool Asks => speaking && Step is SealedStep.Yours;
    public bool Finished => all || Spoken.Said(Words, Now - WordsAt) >= Words.Length;
    public void Hurry() => all = true;
    public string? Next => speaking && Step is SealedStep.Say s ? s.Next : null;
    public void GoOn(SealedTable t) { if (At == Lesson.Steps.Length - 1) Finish(); else Moved(t); }
    public bool Shows(string place) => place == "pool" && speaking && Step is SealedStep.Say { Pool: true };
    public bool Shows(int seat) => speaking && Step is SealedStep.Say s && s.Plates.Contains(seat);
    /// <summary>The move he points at: at once where there is nothing to find out, otherwise after a wrong one.</summary>
    public SealedMove? Goal(SealedTable t, bool always = false) => speaking && Step is SealedStep.Yours y && (always || y.Show || wrong) ? y.Move : null;

    public bool Takes(SealedTable t, SealedMove m) {
        if (!speaking || Step is not SealedStep.Yours y) return false;
        if (y.Move.Equals(m)) return true;
        (wrong, NoAt) = (true, Now);
        Say(y.Answer(m));
        return false;
    }
    void Say(string words) => (Words, WordsAt, all) = (words, Now, false);
    /// <summary>To the next step.</summary>
    public void Moved(SealedTable t) {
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
        if (Step is SealedStep.Theirs x) { t.Do(x.Seat, x.Move); Moved(t); return; }
        speaking = true;
        Say(Step switch { SealedStep.Say s => s.Text, SealedStep.Yours y => y.Text, _ => "" });
    }
}

public sealed partial class SealedTable {
    readonly ICoach<SealedTable, SealedMove>? tutor;
    float CoachH => tutor!.High;
    float CoachRoom => CoachH + 10;
    public ICoach<SealedTable, SealedMove>? Tutor => tutor;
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
    void Point(bool on, Box b) { if (on) Coaching.Point(app, b); }
    void Coach() {
        var t = tutor!;
        var f = new Flow();
        if (t.Next is { } next) {
            if (t.Finished) { f.Add(ui.Wide(next), 46, (x, y) => { if (ui.Button("coach", new(x, y, ui.Wide(next), 42), next, Desktop.Look.Gold)) then = () => t.GoOn(this); }); ui.First("coach"); } else f.Add(ui.Wide(next), 46, (_, _) => { }); // its place is kept
        }
        if (Results && t is Watch w) w.Ends(f);
        Parts.Add(("Jester", Coaching.Row(app, t, f, Results ? d.H - 34 - CoachH : d.H - 198 - CoachH, myMove)));
    }
}
