// The turn wheel (turnwheel.tsx): above the words, as long as somebody has to move. It shows whose turn it is, with the
// player before on the left and the next one on the right, and rolls on when the turn passes. It stays where it is (D-102):
// coming and going with every turn was one long flicker with quick players. A turn that passes on while it is still rolling
// lets it roll on from there.
namespace JestersGambit.Desktop;

public sealed class Wheel {
    const float StepDeg = 24, Margin = .02f, Gap = .03f, Side = .26f, Centre = 1 - 2 * (Margin + Gap + Side), Pitch = Centre / 2 + Gap + Side / 2, Leave = .5f;
    public const float W = 520, H = 74;
    const double Spin = 220, PerStep = 170, Longest = 1000, Waits = 60;
    int? shownFor, next;
    double nextAt, start, end = -1e9, cameAt;
    float from, steps, pos, top;

    /// <summary>`actor`: whose turn it is; null: nobody's, and the wheel goes. `wait`: something else is on the screen, it stands still. `calm`: it doesn't roll, the next name is just there.</summary>
    public void Update(int n, int? actor, bool wait, double now, bool calm = false) {
        if (actor is null) shownFor = null;
        if (wait || actor is null) next = null;
        else if (actor != shownFor && next != actor) (next, nextAt) = (actor, now + Waits);
        if (next is { } target && now >= nextAt) {
            bool first = shownFor is null;
            if (first) (pos, cameAt) = (target, now);
            from = pos;
            steps = ((target - from) % n + n) % n;
            (start, end) = (now, now + (first || calm ? 0 : Math.Min(Longest, Spin + steps * PerStep)));
            (shownFor, next) = (target, null);
        }
        float t = end <= start ? 1 : (float)Math.Clamp((now - start) / (end - start), 0, 1);
        pos = t >= 1 && shownFor is { } there ? there : from + steps * (1 - (1 - t) * (1 - t) * (1 - t));
    }
    public bool Shown => shownFor is not null;

    /// <summary>`at`: its upper edge. When the words below need more room or less, it slides there.</summary>
    public void Draw(Draw d, float cx, float at, string[] names, int me, double now, double ms) {
        if (!Shown) return;
        float shown = d.Calm ? 1 : (float)Math.Clamp((now - cameAt) / 250, 0, 1);
        top = shown < 1 || d.Calm ? at : top + (at - top) * (1 - MathF.Exp(-(float)ms / 70));
        using var _ = d.With(shown);
        int n = names.Length;
        d.Clip(new(cx - W / 2, top, W, H));
        // The rim: the top of a big wooden ring; its studs turn with the names.
        const float R = W * .9f;
        float cy = top + 10 + R;
        void Band(float r0, float r1, Color c) {
            const int N = 30;
            Span<(float, float, Color)> tri = new (float, float, Color)[N * 6];
            for (int i = 0; i < N; i++) {
                float a = (i / (float)N - .5f) * 1.24f, b = ((i + 1) / (float)N - .5f) * 1.24f;
                var (sa, ca) = MathF.SinCos(a);
                var (sb, cb) = MathF.SinCos(b);
                (float, float, Color) p0 = (cx + sa * r0, cy - ca * r0, c), p1 = (cx + sb * r0, cy - cb * r0, c), p2 = (cx + sb * r1, cy - cb * r1, c), p3 = (cx + sa * r1, cy - ca * r1, c);
                tri[i * 6] = p0; tri[i * 6 + 1] = p1; tri[i * 6 + 2] = p2; tri[i * 6 + 3] = p0; tri[i * 6 + 4] = p2; tri[i * 6 + 5] = p3;
            }
            d.Triangles(tri);
        }
        Band(R - 70, R - 8, new(47, 35, 80, 31));
        Band(R - 11, R + 3, Desktop.Draw.Ink);
        Band(R - 8, R, Desktop.Draw.Wood);
        for (int k = 0; k < 15; k++) {
            float a = (k * StepDeg - pos * StepDeg) * MathF.PI / 180;
            var (s, c) = MathF.SinCos(a);
            if (c > .8f) d.Fill(cx + s * (R - 4) - 2, cy - c * (R - 4) - 4, 4, 8, Desktop.Draw.Gold);
        }
        for (int i = 0; i < n; i++) {
            // How far this seat is from the pointer. With two players the other one is shown once, as the next.
            float off = ((i - pos) % n + n) % n;
            if (n == 2 ? off >= 1.5f : off >= n / 2f) off -= n;
            float a = Math.Abs(off);
            if (a >= 1 + Leave) continue;
            float t = Math.Min(1, a), leave = a > 1 ? Math.Min(1, (a - 1) / Leave) : 0, w = (Centre + (Side - Centre) * t) * W;
            float x = cx + (a <= 1 ? off * Pitch : Math.Sign(off) * (Pitch + Side / 2 * leave)) * W;
            bool now_ = a < .5f, mine = i == me;
            var name = mine ? "You" : names[i];
            float big = d.Fit(name, Centre * W - 22, 24), small = d.Fit(name, Side * W - 22, 20), size = big + (small - big) * t, h = now_ ? 39 : 47;
            float y = top + 15 + 7 * Math.Min(1, off * off) + h / 2, z = 1 - leave;
            using var __ = d.With((1 - leave) * (.7f + .3f * (1 - t)));
            Color back = !now_ ? Desktop.Draw.Light : mine ? Desktop.Draw.Red : Desktop.Draw.Plum, text = !now_ ? Desktop.Draw.Ink : mine ? Desktop.Draw.Cream : Desktop.Draw.Gold;
            float deg = 5 * Math.Clamp(off, -1, 1);
            if (now_) Plate(d, x, y, w * z + 4, h * z + 4, deg, Desktop.Draw.Gold);
            Plate(d, x, y, w * z, h * z, deg, Desktop.Draw.Ink);
            Plate(d, x, y, w * z - 6, h * z - 6, deg, back);
            if (z > .6f) {
                d.Text(name, x, y - (now_ ? 1 : 7), MathF.Round(size), text, .5f);
                if (!now_) d.Text(off < 0 ? "BEFORE" : "NEXT", x, y + 13, 11, "#6b5a40", .5f, Face.Small);
            }
        }
        d.Triangles([(cx - 8, top + 5, Desktop.Draw.Ink), (cx + 8, top + 5, Desktop.Draw.Ink), (cx, top + 15, Desktop.Draw.Ink)]);
        d.Triangles([(cx - 8, top + 3, Desktop.Draw.Red), (cx + 8, top + 3, Desktop.Draw.Red), (cx, top + 13, Desktop.Draw.Red)]);
        d.Unclip();
    }
    static void Plate(Draw d, float x, float y, float w, float h, float deg, Color c) {
        var m = Mat.One.Move(x, y).Turn(deg);
        (float, float, Color) P(float px, float py) { var (a, b) = m.At(px, py); return (a, b, c); }
        d.Triangles([P(-w / 2, -h / 2), P(w / 2, -h / 2), P(w / 2, h / 2), P(-w / 2, -h / 2), P(w / 2, h / 2), P(-w / 2, h / 2)]);
    }
}

/// <summary>Things side by side, as many as fit in a line, every line in the middle.</summary>
public sealed class Flow {
    readonly record struct Item(float W, float H, Action<float, float> Draw);
    readonly List<List<Item>> parts = [[]];
    readonly HashSet<List<Item>> close = [], joined = [];
    public float GapX = 10, GapY = 6;
    public void Add(float w, float h, Action<float, float> draw) => parts[^1].Add(new(w, h, draw));
    /// <summary>What follows begins on a line of its own.</summary>
    public void Break() { parts.Add([]); }
    /// <summary>What follows stays together: all of it behind what is there already, or on lines of its own, each about as long as the others.</summary>
    public void Together() { var next = new List<Item>(); if (parts[^1].Count > 0) joined.Add(next); close.Add(next); parts.Add(next); }
    float Wide(IEnumerable<Item> items) => items.Sum(i => i.W + GapX) - GapX;
    /// <summary>The narrowest lines that are no more of them.</summary>
    float Even(List<Item> items, float most) {
        int Count(float room) { int n = 1; float w = 0; foreach (var i in items) { if (w > 0 && w + GapX + i.W > room) (n, w) = (n + 1, 0); w += (w > 0 ? GapX : 0) + i.W; } return n; }
        int lines = Count(most);
        float widest = items.Max(i => i.W);
        while (most - 8 >= widest && Count(most - 8) == lines) most -= 8;
        return most;
    }
    List<(List<Item> Items, float W, float H)> Lines(float window) {
        var lines = new List<(List<Item>, float, float)>();
        foreach (var part in parts) {
            var line = new List<Item>();
            float w = 0, most = window;
            void Done() { if (line.Count > 0) lines.Add((line, w, line.Max(i => i.H))); line = []; w = 0; }
            if (close.Contains(part) && part.Count > 0) {
                if (joined.Contains(part) && lines[^1].Item2 + GapX + Wide(part) <= most) { (line, w, _) = lines[^1]; line = [.. line]; lines.RemoveAt(lines.Count - 1); }
                else most = Even(part, most);
            }
            foreach (var i in part) {
                if (line.Count > 0 && w + GapX + i.W > most) Done();
                w += (line.Count > 0 ? GapX : 0) + i.W;
                line.Add(i);
            }
            Done();
        }
        return lines;
    }
    public (float W, float H) Size(float most) {
        var l = Lines(most);
        return l.Count == 0 ? (0, 0) : (l.Max(x => x.W), l.Sum(x => x.H) + GapY * (l.Count - 1));
    }
    public void Draw(float cx, float top, float most) {
        foreach (var (items, w, h) in Lines(most)) {
            float x = cx - w / 2;
            foreach (var i in items) { i.Draw(x, top + (h - i.H) / 2); x += i.W + GapX; }
            top += h + GapY;
        }
    }
}
