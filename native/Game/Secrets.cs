// Easter eggs on the pages (secrets.tsx, D-195): the name on the title page is ticklish, somebody lives behind the castle wall,
// one name is a magic word, and a secret on the page of the achievements gives up when it is poked. Who comes out and what
// they say is in Engine/data/honours.json (tools/badges.mjs). They come again as often as you like; the first time brings a
// hidden achievement. Nothing here takes a key.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public static class Secrets {
    /// <summary>Between two taps no more than this; and how long somebody stays.</summary>
    const double PauseMs = 1500, StaysMs = 8000;
    static (string Id, int N, double At) taps = ("", 0, double.NegativeInfinity);
    static readonly Dictionary<string, int> said = [];
    static (Egg Egg, string Says, bool First, double Since, IScreen On)? guest;
    static bool stepped;
    static string word = "";

    static Egg Of(string id) => Achieved.Eggs.First(e => e.Id == id);
    /// <summary>Clicked on something that is no button, and lies here.</summary>
    static bool At(Ui ui, Box b) => ui.Clicked && ui.Active && b.Has(ui.Mx, ui.My) && !ui.Things.Any(t => t.B.Has(ui.Mx, ui.My));
    /// <summary>Tapped once more. True when that brought somebody out who had never been seen.</summary>
    static bool Tap(App app, string id) {
        double now = app.Ui.Now;
        int n = taps.Id == id && now - taps.At < PauseMs ? taps.N + 1 : 1;
        bool enough = n >= Of(id).Taps;
        taps = (id, enough ? 0 : n, now);
        app.Sound.Play(id == "knock" ? "chip" : "select", rate: id == "knock" ? .55 : .9 + n * .1);
        return enough && Come(app, Of(id));
    }
    static bool Come(App app, Egg egg) {
        int n = said.GetValueOrDefault(egg.Id);
        said[egg.Id] = n + 1;
        bool first = Honours.Found(app, egg);
        app.Effects.Stop(typeof(Secrets));
        (guest, stepped) = ((egg, egg.Says[n % egg.Says.Length], first, app.Ui.Now, app.Screen), false);
        return first;
    }
    /// <summary>What is tapped gives way a little: -1 to 1.</summary>
    public static float Sway(App app, string id) => taps.Id != id || app.Calm || app.Ui.Now - taps.At is not (>= 0 and < 260 and var t) ? 0 : MathF.Sin((float)t / 260 * MathF.PI * 3);

    /// <summary>The game's name on the title page.</summary>
    public static void Tickled(App app, Box name) { if (At(app.Ui, name)) Tap(app, "tickled"); }
    /// <summary>The secret on the page of the achievements. True if it has given up just now.</summary>
    public static bool Poked(App app, Box plate) => At(app.Ui, plate) && Tap(app, "poke");
    /// <summary>The castle beside a page.</summary>
    public static void Knocked(App app, Box paper) {
        var (d, ui) = (app.Draw, app.Ui);
        if (paper.Has(ui.Mx, ui.My)) return;
        var (left, right) = Theme.Towers(d);
        if (At(ui, left) || At(ui, right)) Tap(app, "knock");
    }
    /// <summary>What stands in a line for a name after a letter was typed.</summary>
    public static void Typed(App app, string text) {
        text = text.Trim().ToLowerInvariant();
        if (text == word) return;
        word = text;
        if (text == Achieved.MagicWord) Come(app, Of("magic"));
    }

    /// <summary>Whoever is out, over the page: their card, their words, and what it has brought.</summary>
    public static void Show(App app) {
        if (guest is not { } g) return;
        var (d, ui) = (app.Draw, app.Ui);
        double t = ui.Now - g.Since;
        if (t > StaysMs || g.On != app.Screen || ui.Top > 0) { guest = null; app.Effects.Stop(typeof(Secrets)); return; }
        const float z = .8f, wide = 360, gap = 34, size = 21;
        string? news = g.First ? Achieved.Of(g.Egg.Id).Name : null;
        float words = d.Height(g.Says, size, wide - 40), high = words + 34 + (news is null ? 0 : 50), x = d.W / 2 - (CardW * z + gap + wide) / 2;
        float e = d.Calm ? 0 : (float)Math.Clamp(t / 420, 0, 1) - 1, land = 1 + 2.2f * e * e * e + 1.2f * e * e, cy = 150 - (1 - land) * 330, cx = x + CardW * z / 2;
        if (!stepped && t >= 420) { stepped = true; app.Effects.Play(g.Egg.Who, cx, cy, z, ui.Now, typeof(Secrets)); app.Sound.Card(g.Egg.Who, cx / d.W); }
        d.Alive(g.Egg.Who, cx, cy, z, 0, (float)((t - 420) / ShowMs(g.Egg.Who)), behind: () => app.Particles.Show(true));
        app.Particles.Show(false);
        var b = new Box(x + CardW * z + gap, cy - high / 2, wide, high);
        d.Triangles([(b.X - 20, cy, Ink), (b.X + 4, cy - 17, Ink), (b.X + 4, cy + 17, Ink)]);
        d.Sheet(b, Light, 4, 5);
        d.Triangles([(b.X - 13, cy, Light), (b.X + 5, cy - 12, Light), (b.X + 5, cy + 12, Light)]);
        d.Speak(g.Says, b.X + 20, b.Y + 17, wide - 40, size, 1.2f, t - 500);
        if (news is not null) {
            Honours.Sign(d, g.Egg.Id, new(b.X + 18, b.B - 50, 36, 36));
            d.Text("New achievement", b.X + 66, b.B - 41, 15, Crimson);
            d.Text(news, b.X + 66, b.B - 22, d.Fit(news, wide - 84, 19), Ink);
        }
        // Any click sends them away again, and does what it does: nothing here is a button.
        if (ui.Clicked && t > 700) guest = null;
    }
}
