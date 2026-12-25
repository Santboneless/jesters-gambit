// Somebody who has never played meets the Jester after the title page (intro.tsx, D-093): he offers the tutorial, or lets
// them in at once.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed class Welcome(App app) : IScreen {
    static readonly Card him = Card.Jester(1);
    readonly double start = app.Ui.Now;
    readonly (string Says, string Learn, string Skip, string Note) words = Guide.Welcome;
    bool shown, all;
    public bool Teaches => true;

    public void Frame(double ms) {
        var (d, ui) = (app.Draw, app.Ui);
        double t = ui.Now - start;
        Title.Sky(d, d.Calm ? 20 : 20 + Math.Floor(ui.Now / 80) * .08);
        d.Dim(.45);
        const float wide = 560, z = 1.3f, gap = 84;
        float size = 26, high = d.Height(words.Says, size, wide - 64) + 170, x = d.W / 2 - (CardW * z + gap + wide) / 2, cy = d.H / 2;
        // His card comes down, and he comes out of it.
        float e = d.Calm ? 0 : (float)Math.Clamp(t / 420, 0, 1) - 1, land = 1 + 2.2f * e * e * e + 1.2f * e * e, cx = x + CardW * z / 2, y = cy - (1 - land) * 420;
        if (!shown && t >= 520) { shown = true; app.Effects.Play(him, cx, cy, z, ui.Now); app.Sound.Card(him, cx / d.W, "show"); }
        // His words lie over his tricks: they can be read from the first letter on.
        d.Alive(him, cx, y, z, (1 - land) * -20, (float)((t - 520) / ShowMs(him)), behind: () => app.Particles.Show(true));
        app.Particles.Show(false);

        var b = new Box(x + CardW * z + gap, cy - high / 2, wide, high);
        d.Triangles([(b.X - 24, cy, Ink), (b.X + 4, cy - 20, Ink), (b.X + 4, cy + 20, Ink)]);
        d.Parchment(b);
        d.Triangles([(b.X - 15, cy, Edge), (b.X + 5, cy - 14, Edge), (b.X + 5, cy + 14, Edge)]);
        if (Spoken.Said(words.Says, t - 700) >= words.Says.Length) all = true;
        d.Speak(words.Says, b.X + 32, b.Y + 30, wide - 64, size, 1.2f, all ? 1e9 : t - 700);
        if (ui.Clicked && b.Has(ui.Mx, ui.My)) all = true;
        void Answer(string id, string label, float left, Desktop.Look look, Action go) {
            if (ui.Button(id, new(left, b.B - 104, ui.Wide(label, 22), 50), label, look, size: 22)) app.Then(() => { app.Save.MeetJester(); go(); });
        }
        Answer("learn", words.Learn, b.X + 32, Desktop.Look.Gold, () => Tutor.Start(app, Lessons.Base[0].Id, app.Home));
        Answer("skip", words.Skip, b.X + 46 + ui.Wide(words.Learn, 22), Desktop.Look.Wood, app.Home);
        d.Text(words.Note, b.X + 32, b.B - 30, d.Fit(words.Note, wide - 64, 18), Muted);
        ui.First("learn");
        app.Speaker(new(d.W - 60, 14, 44, 40));
        if (ui.Pressed(Key.Esc)) app.Then(() => app.Go(new Title(app)));
    }
}
