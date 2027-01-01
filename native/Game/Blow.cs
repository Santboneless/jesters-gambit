// The blow at the end of a round, on the table and before the results (blow.tsx and roadsum.ts, D-183), so that nothing gives away
// how it ends: your damage stands in the middle; every keepsake that has something to do with it hops in your bag and flies into
// the number, each × harder than the one before; then the number flies to the boss, and in the same moment his to you (Fight.cs). When, how much
// of everything and what is heard: Engine/Force.cs (D-209).
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

/// <summary>One line of the sum: a keepsake (`Id`), or what the boss itself had to do with it. `Says`: "×1.5"; `Bad`: it hurts you; `Seat`: it comes from this player's plate (your partner's); `Sound`: what is heard, where it isn't the step up or the hammer (D-203).</summary>
public readonly record struct Gain(long Hit, double Times, string? Id = null, string Says = "", string Name = "", bool Bad = false, string? Seat = null, string? Sound = null) {
    /// <summary>It changes the number. Everything else (what protects, heals or hurts you) goes to your life in the moment of the blow.</summary>
    public bool Counts => Hit != 0 || Times > 0;
}
/// <summary>A round: what your bid was worth, what came to it, and what both lose in the end. `Word`: what the first number is, where it isn't simply your damage. `Share`: the part of the boss's life that it takes; `Last`: it is the last of it.</summary>
public sealed record RoundBlow(long From, Gain[] Parts, long Total, int Hurt, string? Word = null, double Share = 0, bool Last = false) {
    public Making Making => new(From, [.. Parts.Where(p => p.Counts).Select(p => new Counted(p.Hit, p.Times, p.Sound == "bite" ? "worm" : p.Sound))], Total, Share, Last);
}

public sealed class Blow(App app, RoundBlow blow) {
    const double Strike = Force.Strike, Flight = Force.Flight, Rises = 1100;
    /// <summary>The results come so much later than without a blow (ms).</summary>
    public static double Ms(RoundBlow b) => b.Total + b.Hurt > 0 ? Force.Plan(b.Making).Ends : 0;

    readonly Plan plan = Force.Plan(blow.Making);
    readonly double[] sums = Force.Sums(blow.Making);
    readonly List<Heard> score = Force.Score(blow.Making);
    readonly double size = Force.Size(blow.Total);
    readonly Gain[] real = [.. blow.Parts.Where(p => p.Counts)];
    readonly double began = app.Ui.Now;
    double was = -1, struck = -1e9;
    int strikes;
    Shaking kick;
    double T => app.Ui.Now - began;
    public bool Landed => T >= plan.Lands;
    /// <summary>`rises`: the results wait until his second life covers the table.</summary>
    public bool Over(bool rises) => T >= plan.Ends + (rises ? Rises : 0);
    int Came => plan.At.Count(at => T >= at);
    long Sum(int came) => (long)sums[came];
    /// <summary>The number runs up to where it stands (D-203).</summary>
    long Shown(double t, int came) {
        long to = Sum(came);
        if (came == 0 || (t - plan.At[came - 1]) / plan.Rolls[came - 1] is not (< 1 and var k)) return to;
        long from = Sum(came - 1);
        return from + (long)Math.Round((to - from) * (1 - Math.Pow(1 - k, 3)));
    }

    /// <summary>What the number looks like (blow.css): the more it is, the hotter. From a million on it is molten, from a billion on a night full of stars, and then dawn: several colours from its top to its foot, and a light round it.</summary>
    static readonly Color[] hot = ["#fff2cf", "#ffeaa6", "#ffd43f", "#ff9d2e", "#ff5a30", "#ff9a2e", "#9db8ff", "#ffe2a8"];
    static readonly Color[][] inside = [["#fffbe0", "#fff0a0", "#ffe05a", "#ffb540", "#ff8a2a", "#f0602a", "#e23a1c"], ["#e8f6ff", "#c4e0ff", "#9cc4ff", "#8d9fff", "#7f7bff", "#9865f0", "#b14fe0"], ["#fff6c8", "#ffe08a", "#ffd05a", "#ffb48c", "#ff9ab8", "#c99be0", "#b79bff"]];
    static readonly Color[] lights = ["#ff7a1e", "#6f7dff", "#ffb0dc"];
    void Number(Draw d, string text, double n, float x, float y, float px) {
        int heat = Force.Heat(n);
        if (heat < 5) { d.Outlined(text, x, y, px, hot[heat], Ink, 4); return; }
        float w = d.Width(text, px), swell = .8f + .2f * MathF.Sin((float)app.Ui.Now / 510); // (slowly: nothing flashes, D-102)
        for (int i = 0; i < 2; i++) d.Glow(x, y, w * (.72f + .02f * (float)size), px * (.95f + .05f * (float)size), lights[heat - 5].At(.5 * swell));
        d.Outlined(text, x, y, px, hot[heat], Ink, 4);
        var bands = inside[heat - 5];
        float top = y - px * .42f, high = px * .84f / bands.Length;
        for (int i = 0; i < bands.Length; i++) {
            d.Clip(new(x - w, i == 0 ? top - px : top + i * high, 2 * w, i == 0 ? px + high : i == bands.Length - 1 ? px : high));
            d.Text(text, x, y, px, bands[i], .5f);
        }
        d.Unclip();
        // Stars in it, that come and go, each in its own time.
        if (heat > 5) for (int i = 0; i < 9; i++) {
            float a = .5f + .5f * MathF.Sin((float)app.Ui.Now / 420 + i * 2.1f), sx = x + (((i * 37) % 90) / 90f - .5f) * w * 1.12f, sy = y + (((i * 53) % 80) / 80f - .5f) * px * .95f;
            Color c = new Color(255, 255, 255).At(a * .9f);
            d.Fill(sx - 1, sy - 4, 2, 8, c); d.Fill(sx - 4, sy - 1, 8, 2, c);
        }
    }
    /// <summary>So much larger the number stands there the more it is.</summary>
    static float Growth(double n) => 1 + .45f * (float)Force.Towards(Force.Size(n), 6);
    const float Big = 88;
    static float Cx(Draw d) => d.W / 2;
    static float Cy(Draw d) => (152 + d.H) / 2 - 24;

    /// <summary>The table shakes a little with every ×.</summary>
    public (Shaking Kick, double Since) Kick => (kick, app.Ui.Now - struck);
    /// <summary>Before a huge one lands the table gets darker, 0 to 1; afterwards it is as light as before.</summary>
    public double Dark {
        get {
            double t = T, deep = .62 * Force.Towards(size - 2, 4), hit = plan.Lands + plan.Stop;
            if (Force.Breath(size) < 30) return 0;
            return deep * Math.Clamp(Math.Min((t - plan.Draws - 40) / (plan.Goes - plan.Draws), 1 - (t - hit) / 450), 0, 1);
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
        float grown = Big * Growth(Sum(Came));
        var number = Box.Mid(Cx(d), Cy(d), d.Width($"{Numbers.Big(Sum(Came))}", grown), grown);
        foreach (var h in score) if (was < h.After && t >= h.After) app.Sound.Hit(h);
        for (int i = 0; i < real.Length; i++) {
            if (was >= plan.At[i] || t < plan.At[i] || real[i].Times <= 0) continue;
            (struck, strikes) = (app.Ui.Now, strikes + 1);
            double force = Force.Size(Sum(i + 1)) + Math.Min(1.5, .3 * strikes);
            bool quick = i + 1 < real.Length && plan.At[i + 1] - plan.At[i] < 150;
            kick = Force.Kick(force);
            if (quick) kick = kick with { Far = kick.Far / 2 };
            app.Particles.Embers(number, Sum(i + 1), quick ? force / 2 : force);
        }
        // A huge one holds its breath first: it gets darker, light runs into the number, and the music is all but gone.
        if (was < plan.Draws + 40 && t >= plan.Draws + 40 && Force.Breath(size) >= 30) {
            app.Sound.Duck(.12f, (plan.Lands - plan.Draws + plan.Stop) / 1000 + .35);
            app.Particles.Gather(number, blow.Total, size, plan.Goes - plan.Draws);
        }
        if (was < 0) app.Sound.Duck(.55f, plan.Lands / 1000 + .3);
        // What has kept something from you, or gives you something back, is heard after the blow.
        if (was < plan.Lands + plan.Stop + 130 && t >= plan.Lands + plan.Stop + 130) foreach (var s in blow.Parts.Where(p => !p.Counts && p.Sound is not null).Select(p => p.Sound!).Distinct()) app.Sound.Play(s, 0, .7);
        was = t;
        int came = Came;
        if (t < plan.Goes) {
            float a = (float)Math.Clamp(t / 160, 0, 1);
            using var _ = d.With(a);
            for (int i = 0; i < 3; i++) d.Glow(Cx(d), Cy(d) - 10, 330 - 60 * i, 165 - 30 * i, new Color(12, 8, 18, 120));
            d.Outlined(came > 0 ? real[came - 1].Name : blow.Word ?? "Your damage", Cx(d), Cy(d) - 62, 24, hot[0], Ink, 2);
            double since = came > 0 && real[came - 1].Times > 0 ? (app.Ui.Now - struck) / 300 : t / 300;
            long shown = Shown(t, came);
            float much = came > 0 ? Math.Min(.6f, .2f + .07f * (float)Force.Size(shown)) : .3f, z = since is >= 0 and < 1 ? 1 + much * MathF.Sin(MathF.PI * MathF.Sqrt((float)since)) : 1;
            if (Force.Breath(size) >= 30) z *= 1 - .1f * (float)(Force.Towards(size, 5) * Math.Pow(Math.Clamp((t - plan.Draws) / (plan.Goes - plan.Draws), 0, 1), 3));
            float px = Big * Growth(shown);
            Number(d, Numbers.Big(shown), shown, Cx(d), Cy(d) + (px - Big) * .38f, px * z);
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
        // Both numbers fly, stick where they hit for as long as the world stands still, and burst.
        double after = t - plan.Lands - plan.Stop;
        if (t < plan.Goes || after >= 90) return;
        float go = (float)Math.Min(1, (t - plan.Goes) / Strike), q = go * go, gone = (float)Math.Clamp(after / 90, 0, 1);
        using var fading = d.With(1 - gone);
        if (blow.Total > 0) Number(d, $"−{Numbers.Big(blow.Total)}", blow.Total, Cx(d) + (face.Cx - Cx(d)) * q, Cy(d) + (face.Cy - Cy(d)) * q, Big * Growth(blow.Total) * (1 - .25f * go) * (1 + .5f * gone));
        if (blow.Hurt > 0) d.Outlined($"−{Numbers.Big(blow.Hurt)}", face.Cx + (you.Cx - face.Cx) * q, face.Cy + (you.Cy - face.Cy) * q, 54 * (1 + .4f * gone), "#ff8b6e", Ink, 3);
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
