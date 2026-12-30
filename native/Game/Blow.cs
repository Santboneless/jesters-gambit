// The blow at the end of a round, on the table and before the results (blow.tsx and roadsum.ts, D-183), so that nothing gives away
// how it ends: your damage stands in the middle; every keepsake that has something to do with it hops in your bag and flies into
// the number, each × harder than the one before; then the number flies to the boss, and in the same moment his to you (Fight.cs).
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

/// <summary>One line of the sum: a keepsake (`Id`), or what the boss itself had to do with it. `Says`: "×1.5"; `Bad`: it hurts you; `Seat`: it comes from this player's plate (your partner's); `Sound`: what is heard, where it isn't the step up or the hammer (D-203).</summary>
public readonly record struct Gain(long Hit, double Times, string? Id = null, string Says = "", string Name = "", bool Bad = false, string? Seat = null, string? Sound = null) {
    /// <summary>It changes the number. Everything else (what protects, heals or hurts you) goes to your life in the moment of the blow.</summary>
    public bool Counts => Hit != 0 || Times > 0;
}
/// <summary>A round: what your bid was worth, what came to it, and what both lose in the end. `Word`: what the first number is, where it isn't simply your damage.</summary>
public sealed record RoundBlow(long From, Gain[] Parts, long Total, int Hurt, string? Word = null);

public sealed class Blow(App app, RoundBlow blow) {
    /// <summary>The number stands alone for so long; what is added comes this fast, and every × has its moment. Then it hangs in the air, both blows fly, and everybody sees what they did.</summary>
    const double First = 560, Hang = 220, Strike = 240, Flight = 230, Settle = 950, Rises = 1100;
    readonly record struct Plan(double[] At, double Goes, double Lands, double Ends);
    /// <summary>When each part counts (those that do), when both blows set off, when they land, and when the results come (ms).</summary>
    static Plan Timing(Gain[] parts) {
        Gain[] real = [.. parts.Where(p => p.Counts)];
        int many = real.Count(p => p.Times > 0);
        double times = Math.Min(430, 2300.0 / Math.Max(1, many)), adds = Math.Min(150, 900.0 / Math.Max(1, real.Length - many)), now = First;
        var at = new double[real.Length];
        for (int i = 0; i < at.Length; i++) { if (i > 0 || real[i].Times > 0) now += real[i].Times > 0 ? times : adds; at[i] = now; }
        double goes = now + Hang;
        return new(at, goes, goes + Strike, goes + Strike + Settle);
    }
    /// <summary>The results come so much later than without a blow (ms).</summary>
    public static double Ms(RoundBlow b) => b.Total + b.Hurt > 0 ? Timing(b.Parts).Ends : 0;

    readonly Plan plan = Timing(blow.Parts);
    readonly Gain[] real = [.. blow.Parts.Where(p => p.Counts)];
    readonly double began = app.Ui.Now;
    double was = -1, struck = -1e9;
    int strikes, hammers, adds;
    double T => app.Ui.Now - began;
    public bool Landed => T >= plan.Lands;
    /// <summary>`rises`: the results wait until his second life covers the table.</summary>
    public bool Over(bool rises) => T >= plan.Ends + (rises ? Rises : 0);
    int Came => plan.At.Count(at => T >= at);
    long Sum(int came) {
        double sum = blow.From, by = 1; // everything that multiplies becomes one factor first, as in the rules
        foreach (var p in real.Take(came)) {
            if (p.Hit != 0) (sum, by) = (Math.Max(0, Math.Floor(sum * by + .5) + p.Hit), 1);
            if (p.Times > 0) by *= p.Times;
        }
        return came > 0 && came == real.Length ? blow.Total : (long)Math.Floor(sum * by + .5);
    }

    /// <summary>The number runs up to where it stands (D-203).</summary>
    const double Roll = 140;
    long Shown(double t, int came) {
        long to = Sum(came);
        if (came == 0 || (t - plan.At[came - 1]) / Roll is not (< 1 and var k)) return to;
        long from = Sum(came - 1);
        return from + (long)Math.Round((to - from) * (1 - Math.Pow(1 - k, 3)));
    }
    /// <summary>The n-th step up in D major without its half tones, as the music has it: a factor for the pitch. Two octaves are enough.</summary>
    static double StepUp(int n) => Math.Pow(2, Math.Min(24, 12 * (n / 5) + ((int[])[0, 2, 4, 7, 9])[n % 5]) / 12.0);
    /// <summary>The number has passed 100, 1,000, 10,000 …: which of them, or 0.</summary>
    static double Passed(long from, long to) => Math.Pow(10, Math.Floor(Math.Log10(Math.Max(1, to)))) is >= 100 and var mark && from < mark ? mark : 0;

    static readonly Color[] hot = ["#fff2cf", "#ffd95e", "#ffb13b", "#ff7d2e", "#ff4a2e"];
    const float Big = 88;
    static float Cx(Draw d) => d.W / 2;
    static float Cy(Draw d) => (152 + d.H) / 2 - 24;

    /// <summary>The table shakes a little with every × but the first.</summary>
    public (float X, float Y) Nudge {
        get {
            double t = (app.Ui.Now - struck) / 240;
            if (strikes < 2 || t is < 0 or > 1) return (0, 0);
            float far = Math.Min(7, 1.5f * strikes) * (float)(1 - t) * MathF.Sin((float)t * 16);
            return (far, far * .6f);
        }
    }
    /// <summary>How far a keepsake is out of its place in the bag just now: it hops when it sets off.</summary>
    public (float Up, float Z) Hop(string id) {
        for (int i = 0, k = 0; i < blow.Parts.Length; i++) {
            var p = blow.Parts[i];
            double at = p.Counts ? plan.At[k++] - Flight : plan.Goes;
            float t = (float)((T - at) / 380);
            if (p.Id != id || t is < 0 or > 1) continue;
            float up = MathF.Sin(MathF.PI * MathF.Min(1, t * 1.35f));
            return (12 * up, 1 + (p.Times > 0 ? .35f : .18f) * up);
        }
        return (0, 1);
    }

    /// <summary>The number in the middle, and what is in the air. `home`: where a keepsake lies, or somebody's plate ("seat:mate"); without one, the boss's face.</summary>
    public void Show(Draw d, Func<string, Box?> home, Box face, Box you) {
        double t = T;
        // Its sounds, sparks and strokes, once each.
        var number = Box.Mid(Cx(d), Cy(d), d.Width($"{Numbers.Big(Sum(Came))}", Big), Big);
        for (int i = 0; i < real.Length; i++) {
            if (was >= plan.At[i] || t < plan.At[i]) continue;
            double pitch = 1;
            if (real[i].Times > 0) {
                (struck, strikes) = (app.Ui.Now, strikes + 1);
                app.Particles.Embers(number, strikes);
                if (real[i].Sound is null) app.Sound.Play("times", 0, Math.Min(1, .7 + .08 * ++hammers), pitch = Math.Pow(2, Math.Min(12, 2 * (hammers - 1)) / 12.0));
                app.Sound.Play("climb", 0, Math.Min(1, .6 + .1 * strikes), pitch);
            } else if (real[i].Sound is null) app.Sound.Play("add", 0, Math.Min(1, .65 + .05 * adds), StepUp(adds++));
            if (real[i].Sound is { } own) app.Sound.Play(own, 0, own == "fury" ? .9 : .8);
            if (Passed(Sum(i), Sum(i + 1)) is > 0 and var mark) app.Sound.Play("mark", 0, .9, StepUp((int)Math.Round(Math.Log10(mark)) - 2));
        }
        if (was < 0 && blow.From > 0) app.Sound.Play("sum", 0, .8);
        if (was < plan.Goes && t >= plan.Goes && blow.Total > 0) app.Sound.Play("wind", 0, Math.Min(1, .55 + .1 * strikes));
        // What has kept something from you, or gives you something back, is heard after the blow.
        if (was < plan.Lands + 130 && t >= plan.Lands + 130) foreach (var s in blow.Parts.Where(p => !p.Counts && p.Sound is not null).Select(p => p.Sound!).Distinct()) app.Sound.Play(s, 0, .7);
        was = t;
        int came = Came;
        if (t < plan.Goes) {
            float a = (float)Math.Clamp(t / 160, 0, 1);
            using var _ = d.With(a);
            for (int i = 0; i < 3; i++) d.Glow(Cx(d), Cy(d) - 10, 330 - 60 * i, 165 - 30 * i, new Color(12, 8, 18, 120));
            d.Outlined(came > 0 ? real[came - 1].Name : blow.Word ?? "Your damage", Cx(d), Cy(d) - 62, 24, hot[0], Ink, 2);
            double since = came > 0 && real[came - 1].Times > 0 ? (app.Ui.Now - struck) / 300 : t / 300;
            float much = came > 0 ? Math.Min(.6f, .24f + .07f * strikes) : .3f, z = since is >= 0 and < 1 ? 1 + much * MathF.Sin(MathF.PI * MathF.Sqrt((float)since)) : 1;
            d.Outlined(Numbers.Big(Shown(t, came)), Cx(d), Cy(d), Big * z, hot[Math.Min(4, real.Take(came).Count(p => p.Times > 0))], Ink, 4);
        }
        for (int i = 0, k = 0; i < blow.Parts.Length; i++) {
            var p = blow.Parts[i];
            double sets = p.Counts ? plan.At[k++] - Flight : plan.Goes, takes = p.Counts ? Flight : Strike;
            float f = (float)((t - sets) / takes);
            if (f is < 0 or >= 1 || ((p.Id ?? (p.Seat is { } seat ? $"seat:{seat}" : null)) is { } id ? home(id) : face) is not { } from) continue;
            var to = p.Counts ? number : you;
            float e = f * f, x = from.Cx + (to.Cx - from.Cx) * e, y = from.Cy + (to.Cy - from.Cy) * e - 46 * 4 * f * (1 - f), w = d.Width(p.Says, 20) + 12;
            var b = Box.Mid(x, y, (p.Seat is null ? 40 : 8) + w, 42);
            d.Sheet(b, Light, 2, 3);
            if (p.Id is { } it) Keeps.Tile(d, it, new(b.X + 4, b.Y + 4, 34, 34));
            if (p.Seat is not null) d.Text(p.Says, b.Cx, b.Cy, 20, Green, .5f);
            else if (p.Times > 0) { d.Fill(new(b.X + 40, b.Y + 7, w - 4, 28), "#b3281c"); d.Text(p.Says, b.X + 38 + w / 2, b.Cy, 20, "#fff3d2", .5f); }
            else d.Text(p.Says, b.X + 38 + w / 2, b.Cy, 20, p.Bad || p.Hit < 0 ? Red : Green, .5f);
        }
        float go = (float)((t - plan.Goes) / Strike);
        if (go is < 0 or >= 1) return;
        float q = go * go;
        if (blow.Total > 0) d.Outlined($"−{Numbers.Big(blow.Total)}", Cx(d) + (face.Cx - Cx(d)) * q, Cy(d) + (face.Cy - Cy(d)) * q, Big * (1 - .25f * go), "#ffd95e", Ink, 4);
        if (blow.Hurt > 0) d.Outlined($"−{Numbers.Big(blow.Hurt)}", face.Cx + (you.Cx - face.Cx) * q, face.Cy + (you.Cy - face.Cy) * q, 54, "#ff8b6e", Ink, 3);
    }
    /// <summary>The red tag of what multiplies.</summary>
    public static void Tag(Draw d, Box b, string says) { d.Fill(b, Ink); d.Fill(b.Grow(-2), "#b3281c"); d.Text(says, b.Cx, b.Cy, 18, "#fff3d2", .5f); }
    /// <summary>What a round did to both sides, in a line of the results: two big numbers, and then the rest.</summary>
    public static void Line(Draw d, float cx, float y, string boss, long total, long hurt, IReadOnlyList<(string N, string Who, Color C)> rest) {
        const float big = 46, size = 22, gap = 34;
        (string N, string Who, Color C, float Size)[] all = [(total > 0 ? $"−{Numbers.Big(total)}" : "0", boss, total > 0 ? Green : Ink, big), (hurt > 0 ? $"−{Numbers.Big(hurt)}" : "0", "you", hurt > 0 ? Red : Ink, big), .. rest.Select(x => (x.N, x.Who, x.C, size))];
        float at = cx - (all.Sum(x => d.Width(x.N, x.Size) + (x.Who == "" ? 0 : 8 + d.Width(x.Who, size)) + gap) - gap) / 2;
        foreach (var (n, who, c, z) in all) { at += d.Text(n, at, y, z, c); if (who != "") at += 8 + d.Text(who, at + 8, y + (z > size ? 7 : 0), size, Ink); at += gap; }
    }
}
