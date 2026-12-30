// Where everybody sits and where their card lies: tablelayout.ts. You sit at the near side of a big table, the others
// along its edge in turn order: up the left side, across the back, down the right side. The card lies right in front of its
// player; the middle is free for the words. What is nearer is bigger.
namespace JestersGambit.Desktop;

/// <summary>The middle of a plate, and of the card with its zoom (150 x 216 units at 1), all within the arena.</summary>
public readonly record struct Place(float X, float Y, float Cx, float Cy, float Z);

public sealed class Layout {
    const float CW = 150, CH = 216, Gap = 8, Tag = 20, Apart = 7;
    /// <summary>Played cards lie a little askew, up to this many degrees.</summary>
    public const float Tilt = 2.1f;
    static readonly float lean = MathF.Sin(Tilt * MathF.PI / 180), tiltedW = CW + CH * lean, tiltedH = CH + CW * lean;

    /// <summary>The part of the window with the table in it. In battles there are the life bars above it.</summary>
    public Box Arena { get; private init; }
    public Place[] Places { get; private set; } = [];
    /// <summary>Your own plate; in a fight those of the others have no shield, and are narrower by that (D-194).</summary>
    public float PlateW { get; private init; }
    public float Others { get; private init; }
    public float PlateH { get; private init; }
    /// <summary>The words: their lower edge in the window, and how wide they can be with cards on the table and without.</summary>
    public float WordsY { get; private set; }
    public float WordsW { get; private set; }
    public float WordsWide { get; private set; }

    readonly float w, h, tx, ty, ta, tb, sign;
    Layout(float W, float H, bool battle, float plateW, float plateH, float sign, float shield) {
        this.sign = sign;
        float top = battle ? 155 : 87, bottom = H - 194;
        Arena = new(28, top, W - 56, bottom - top);
        (w, h, PlateW, PlateH, Others) = (Arena.W, Arena.H, plateW, plateH, plateW - shield);
        const float far = 39.2f;
        tb = ((h + (H - 24 - bottom + 12)) * 1.03f - far) / 2;
        (tx, ty, ta) = (w / 2, far + tb, Math.Min(w / 2 - 12, tb * 1.9f));
    }

    static readonly float[] spans = [100, 106, 94, 112, 88, 118, 82, 76, 70, 60], spreads = [1, .92f, 1.1f, .84f, 1.2f], aims = [1.15f, 1.8f, .7f, 3];
    readonly record struct Rc(float X, float Y, float W, float H);
    static bool Touch(Rc a, Rc b, float gap) => Math.Abs(a.X - b.X) < (a.W + b.W) / 2 + gap && Math.Abs(a.Y - b.Y) < (a.H + b.H) / 2 + gap;
    static Rc CardOf(Place p) => new(p.Cx, p.Cy, tiltedW * p.Z, tiltedH * p.Z);
    bool OnTable(Rc c) {
        for (int i = -1; i <= 1; i += 2) for (int j = -1; j <= 1; j += 2) {
            float x = (c.X + i * c.W / 2 - tx) / ta, y = (c.Y + j * c.H / 2 - ty) / tb;
            if (x * x + y * y > .97f) return false;
        }
        return true;
    }

    static readonly Dictionary<(int, int, int, bool, float, float, float, float, float), Layout> known = [];
    /// <summary>`words`: the height kept for the words in the middle. `sign`: beside your plate the others' cards need at least this width, for the "Winning" below a small card.</summary>
    public static Layout For(int n, float W, float H, bool battle, float plateW, float plateH, float words, float sign = 0, float shield = 0) {
        var key = (n, (int)W, (int)H, battle, plateW, plateH, words, sign, shield);
        if (known.TryGetValue(key, out var l)) return l;
        l = new(W, H, battle, plateW, plateH, sign, shield);
        // The cards are as big as they can be with all of them on the table and nothing touching. If one line of words
        // leaves only small cards, the words get narrower.
        float zoom = l.Best(n, 640, words, .72f, .16f);
        foreach (float k in (float[])[.8f]) l.Best(n, 640 * k, words + 44, .72f, Math.Max(zoom, .12f) * 1.12f);
        return known[key] = l;
    }
    float Best(int n, float words, float tall, float from, float to) {
        for (float zoom = from; zoom >= to; zoom -= .02f) foreach (float aim in aims) foreach (float span in spans) foreach (float spread in spreads) {
            var p = Ring(n, zoom, span, spread, aim);
            float zMe = p[0].Z, low = CH * zMe + 12 + Tag;
            if (!Fits(p, words, tall, low)) continue;
            Places = p;
            WordsY = Arena.Y + h - low;
            Widths(p, words, tall, low);
            return zoom;
        }
        if (Places.Length == 0) { Places = Ring(n, .2f, 100, 1, 1); WordsY = Arena.Y + h - CH * Places[0].Z - 32; WordsW = WordsWide = words; }
        return 0;
    }

    Place[] Ring(int n, float zoom, float span, float spread, float aim) {
        float zMe = Math.Min(zoom * 1.22f, .78f);
        var all = new Place[n];
        all[0] = new(w / 2 - CW * zMe / 2 - Gap - PlateW / 2, h - PlateH / 2 - 8, w / 2, h - CH * zMe / 2 - 6, zMe);
        int others = n - 1;
        bool many = others > 7; // small cards: the far ones must stay easy to read
        float reach = others == 1 ? 0 : others == 2 ? Math.Min(span, 58) : others == 3 ? Math.Min(span, 84) : span;
        for (int i = 0; i < others; i++) {
            float u = others == 1 ? 0 : 2f * i / (others - 1) - 1, phi = Math.Sign(u) * MathF.Pow(Math.Abs(u), spread) * reach * MathF.PI / 180;
            // The plate lies on the rim, the card on the way from there to the middle, as near as it can be.
            float x = Math.Clamp(tx + ta * MathF.Sin(phi) + MathF.Sin(phi) * Others * .12f, Others / 2 + 2, w - Others / 2 - 2), y = Math.Max(PlateH / 2 + 2, ty - tb * MathF.Cos(phi));
            float depth = Math.Min(1, (y + 40) / h), dx = tx - x, dy = (ty - y) * aim, len = MathF.Sqrt(dx * dx + dy * dy);
            if (len == 0) len = 1;
            float z = zoom * (many ? .96f + .22f * depth : .84f + .36f * depth);
            float Far(float d, float room) => Math.Abs(d / len) > .05f ? room / Math.Abs(d / len) : float.PositiveInfinity;
            float k = Math.Min(Far(dx, (Others + CW * z) / 2 + 6), Far(dy, (PlateH + CH * z) / 2 + 6));
            all[i + 1] = new(x, y, x + dx / len * k, y + dy / len * k, z);
        }
        return all;
    }
    bool Fits(Place[] p, float words, float tall, float low) {
        var cards = p.Select(CardOf).ToArray();
        var plates = p.Select((q, i) => new Rc(q.X, q.Y, i == 0 ? PlateW : Others, PlateH)).ToArray();
        // On the table, nobody's nearer than yours, and beside or below its plate: above it, it could be the next player's.
        for (int i = 1; i < p.Length; i++) if (!OnTable(cards[i]) || cards[i].Y + cards[i].H / 2 > h - 7 || cards[i].Y + cards[i].H / 2 < p[i].Y) return false;
        for (int i = 0; i < p.Length; i++) for (int j = 0; j < p.Length; j++) {
            if (Touch(i > 0 && j == 0 ? cards[i] with { W = Math.Max(cards[i].W, sign) } : cards[i], plates[j], i == j ? 3 : 12)) return false;
            if (j < i && (Touch(cards[i], cards[j], Apart) || Touch(plates[i], plates[j], 3))) return false;
        }
        var middle = new Rc(tx, h - low - tall / 2, words + 24, tall);
        for (int i = 1; i < p.Length; i++) if (Touch(cards[i], middle, 3) || Touch(plates[i], middle, 3)) return false;
        return true;
    }
    void Widths(Place[] p, float words, float tall, float low) {
        var middle = new Rc(w / 2, h - low - tall / 2, w, tall);
        float Free(IEnumerable<Rc> boxes) => boxes.Where(b => Touch(b, middle, 0)).Select(b => 2 * (Math.Abs(b.X - w / 2) - b.W / 2 - 10)).Append(w).Min();
        var plates = p.Skip(1).Select(q => new Rc(q.X, q.Y, Others, PlateH)).ToArray();
        WordsWide = Math.Max(words, Free(plates));
        WordsW = Math.Clamp(Free([.. plates, .. p.Skip(1).Select(CardOf)]), words, WordsWide);
    }
}
