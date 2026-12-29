// The blow at the end of a round (blow.tsx and roadsum.ts, D-181): the number grows by what your keepsakes add, every × flies
// into it and shakes it a little harder than the one before, and then it flies up to the boss. The life bars wait for it (Fight.cs).
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

/// <summary>One line of the sum: a keepsake (`Id`), or what the boss itself had to do with it.</summary>
public readonly record struct Gain(long Hit, double Times, string? Id = null, string Says = "");

public sealed class Blow(App app) {
    /// <summary>The number stands alone for so long; what is added comes this fast, and every × has its moment. Then it hangs in the air, and flies.</summary>
    const double First = 640, Hang = 280, Strike = 210, Flight = 190;
    /// <summary>When each part counts, when the number sets off, and when it lands (ms after the results came).</summary>
    public static (double[] Counts, double Goes, double Lands) Timing(Gain[] parts, long total) {
        int many = parts.Count(p => p.Times > 0);
        double times = Math.Min(430, 2300.0 / Math.Max(1, many)), adds = Math.Min(150, 900.0 / Math.Max(1, parts.Length - many)), at = First;
        var counts = new double[parts.Length];
        for (int i = 0; i < parts.Length; i++) { if (i > 0 || parts[i].Times > 0) at += parts[i].Times > 0 ? times : adds; counts[i] = at; }
        double goes = at + (total > 0 ? Hang : 0);
        return (counts, goes, goes + (total > 0 ? Strike : 0));
    }

    /// <summary>Since when it is counted (before that it waits for the results), and how far that was in the frame before.</summary>
    double began = -1, was;
    bool done = true;
    long from, total;
    Gain[] parts = [];
    (double[] Counts, double Goes, double Lands) plan = ([], 0, 0);
    /// <summary>Where the number and the parts stand on the screen just now.</summary>
    Box number;
    Box[] places = [];
    /// <summary>The last × that struck, and which one it was.</summary>
    double struck = -1e9;
    int strikes;

    /// <summary>A round is over: what it did is still to be counted.</summary>
    public void Due() => (began, was, done, strikes) = (-1, -1, false, 0);
    public bool Counting => !done;
    public bool Begun => began >= 0;
    public void Land() => done = true;
    public bool Lands(double now) => began >= 0 && now - began >= plan.Lands;

    /// <summary>What it stands at, and how many of the parts are in it. `drawn`: the results are really on the screen, so it begins.</summary>
    public (long Sum, int Came) Count(long from, Gain[] parts, long total, bool drawn) {
        double now = app.Ui.Now;
        if (done) return (total, parts.Length);
        if (began < 0) {
            if (!drawn) return (from, 0);
            (began, this.from, this.parts, this.total, plan, places) = (now, from, parts, total, Timing(parts, total), new Box[parts.Length]);
        }
        double t = now - began;
        int came = plan.Counts.Count(at => t >= at);
        double sum = from;
        for (int i = 0; i < came && i < parts.Length; i++) sum = Math.Max(0, Math.Floor((sum + parts[i].Hit) * (parts[i].Times > 0 ? parts[i].Times : 1) + .5));
        return (parts.Length > 0 && came == parts.Length ? total : (long)sum, came);
    }
    static int Heat(Gain[] parts, int came) => Math.Min(4, parts.Take(came).Count(p => p.Times > 0));
    static readonly Color[] hot = [Ink, "#a8480f", "#c4330f", "#b3131c", "#8f0d2c"];
    /// <summary>Its sounds, sparks and strokes, once a frame.</summary>
    public void Tick() {
        if (done || began < 0) return;
        double now = app.Ui.Now, t = now - began;
        for (int i = 0; i < parts.Length; i++) {
            if (was >= plan.Counts[i] || t < plan.Counts[i]) continue;
            if (parts[i].Times > 0) {
                (struck, strikes) = (now, strikes + 1);
                app.Sound.Play("times", 0, Math.Min(1, .7 + .08 * strikes), Math.Pow(2, Math.Min(12, 2 * (strikes - 1)) / 12.0));
                app.Particles.Embers(number, strikes);
            } else if (parts[i].Hit != 0) { app.Sound.Play("chip", 0, .35); struck = now - 1e6; }
        }
        was = t;
    }
    /// <summary>The results shake a little with every × but the first.</summary>
    public (float X, float Y) Nudge {
        get {
            double t = (app.Ui.Now - struck) / 240;
            if (done || strikes < 2 || t is < 0 or > 1) return (0, 0);
            float far = Math.Min(7, 1.5f * strikes) * (float)(1 - t) * MathF.Sin((float)t * 16);
            return (far, far * .6f);
        }
    }
    /// <summary>What the round did, in a line: the number, large, and then the rest. `Later`: isn't told before it lands; it has its room.</summary>
    public void Line(Draw d, float cx, float y, string boss, long sum, int came, Gain[] parts, long total, IReadOnlyList<(string N, string Who, Color C, bool Later)> rest) {
        const float big = 40, size = 22;
        string all = total > 0 ? $"−{Numbers.Big(total)}" : "0", now = sum > 0 ? $"−{Numbers.Big(sum)}" : "0";
        float room = Math.Max(d.Width(all, big), d.Width(now, big)), wide = room + 8 + d.Width(boss, size) + rest.Sum(x => 22 + d.Width($"{x.N} {x.Who}", size)), at = cx - wide / 2;
        number = new(at, y - big / 2, room, big);
        int heat = Heat(parts, came);
        // It swells and falls back with every ×: only as a picture, nothing around it moves.
        double t = (app.Ui.Now - struck) / 300;
        float z = !done && t is >= 0 and < 1 ? 1 + Math.Min(.75f, .3f + .09f * strikes) * MathF.Sin(MathF.PI * MathF.Sqrt((float)t)) : 1;
        using (d.With(1, z, at + room * .6f, y)) {
            if (heat > 1) d.Text(now, at + room, y + 2, big, "#ffd95e", 1);
            d.Text(now, at + room, y, big, heat > 0 ? hot[heat] : done && total > 0 ? Green : Ink, 1);
        }
        at += room + 8;
        at += d.Text(boss, at, y + 3, size, Ink) + 22;
        foreach (var (n, who, c, later) in rest) {
            if (later && !done) { at += d.Width($"{n} {who}", size) + 22; continue; }
            at += d.Text(n + " ", at, y + 3, size, c);
            at += d.Text(who, at, y + 3, size, Ink) + 22;
        }
    }
    /// <summary>Where this part stands, so that it can fly from there; and how far it is out of its place just now: it hops when its turn has come.</summary>
    public (float Up, float Z) Place(int i, Box b) {
        if (done || began < 0 || i >= places.Length) return (0, 1);
        places[i] = b;
        double t = (app.Ui.Now - began - plan.Counts[i]) / (parts[i].Times > 0 ? 420 : 200);
        if (t is < 0 or > 1) return (0, 1);
        float k = MathF.Sin(MathF.PI * (float)Math.Min(1, t * 1.4));
        return parts[i].Times > 0 ? (9 * k, 1 + .22f * k) : (4 * k, 1);
    }
    /// <summary>What is in the air: a keepsake with its ×, or in the end the number, on its way to the boss's face.</summary>
    public void Fly(Draw d, Box face) {
        if (done || began < 0) return;
        double t = app.Ui.Now - began;
        for (int i = 0; i < parts.Length; i++) {
            float k = (float)((t - plan.Counts[i] + Flight) / Flight);
            if (k is < 0 or >= 1 || parts[i] is { Hit: 0, Times: <= 0 } || places[i].W == 0) continue;
            var (p, q) = (places[i], parts[i]);
            float e = k * k, x = p.Cx + (number.Cx - p.Cx) * e, y = p.Cy + (number.Cy - p.Cy) * e - (q.Times > 0 ? 26 : 10) * 4 * k * (1 - k);
            if (q.Times > 0) {
                float w = d.Width(q.Says, 18) + 10, left = x - (w + 32) / 2;
                if (q.Id is { } id) Keeps.Tile(d, id, new(left, y - 15, 30, 30));
                Tag(d, new(left + 32, y - 13, w, 26), q.Says);
            } else d.Outlined(q.Says, x, y, 20, "#ffd95e", Ink, 2);
        }
        float go = (float)((t - plan.Goes) / Strike);
        if (total <= 0 || go is < 0 or >= 1) return;
        float f = go * go;
        d.Outlined($"−{Numbers.Big(total)}", number.Cx + (face.Cx - number.Cx) * f, number.Cy + (face.Cy - number.Cy) * f, 40 * (1 + .5f * go), "#ffd95e", Ink, 3);
    }
    /// <summary>The red tag of what multiplies.</summary>
    public static void Tag(Draw d, Box b, string says) { d.Fill(b, Ink); d.Fill(b.Grow(-2), "#b3281c"); d.Text(says, b.Cx, b.Cy, 18, "#fff3d2", .5f); }
}
