// The keepsakes of the Road (D-157) on the screen (keepsakes.tsx, art/thing.tsx): their pictures, on a tile or in the room of
// their kind, and what they say when you point at them. What they do is in the engine (Road.cs).
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

/// <summary>What the mouse or the keyboard points at. From one tile to the next its words just change: they stay for a moment while the mouse is between two of them. A mouse that only happens to lie there when the page comes points at nothing.</summary>
public sealed class Pointed(Ui ui) {
    const double Stays = 120;
    (Keepsake What, Box At)? last;
    double at;
    (float, float)? lies = (ui.Mx, ui.My);
    public (Keepsake What, Box At)? Now((Keepsake, Box)? seen) {
        if (ui.Keyboard || (ui.Mx, ui.My) != lies) lies = null; else return null;
        if (seen is not null) (last, at) = (seen, ui.Now); else if (ui.Now - at > Stays) last = null;
        return last;
    }
}

public static class Keeps {
    /// <summary>The colours of a kind: its name, the ground of a tile, and the wall behind the words.</summary>
    public static (Color Kind, Color Deep, Color Wall) Of(Keepsake k) {
        var (kind, deep, wall) = k.Kind switch { Trait.Blade => ("#a3261d", "#5a1f24", "#34141f"), Trait.Shield => ("#1f5aa8", "#21406b", "#16253f"), Trait.Heart => ("#26703a", "#28502f", "#1b3122"), _ => ("#6a4699", "#45307a", "#241942") };
        return (kind, deep, k.Treasure ? "#402413" : wall);
    }
    public static string KindName(Trait t) => t switch { Trait.Blade => "Hits harder", Trait.Shield => "Protects you", Trait.Heart => "Life", _ => "Cards" };
    /// <summary>For what you use yourself: "Once a round".</summary>
    public static string? Uses(Keepsake k) => k.Use is null ? null : k.Per is null ? "You decide" : $"{Keepsake.Often(k.Many)} a {k.Per}";
    /// <summary>What you use yourself while cards are played. (The coin and the hourglass belong to the results of a round.)</summary>
    public static bool IsPower(string id) => Road.Of(id).Use is { } use && use != "afterRound";

    /// <summary>What stands at the lower corner of its tile: how long the string is (the drum counts the same), whether there is thunder in this round, how many candles are left, whether the feather is burnt, and who sleeps. `Off`: it does nothing now.</summary>
    public static (string? Text, bool Off) MarkOf(IReadOnlyList<string> kit, string id, int beads, int burnt, string? asleep, bool ash = false, bool thunder = false) =>
        id == asleep ? ("zzz", true) : id is "beads" or "drum" && beads > 0 ? ($"{beads}", false) : id == "jar" && thunder ? ("now!", false) : id == "feather" && ash ? ("ash", true) : id == "candle" && burnt > 0 ? Road.Many(kit, id) - burnt is > 0 and var left ? ($"{left} left", false) : ("out", true) : (null, false);

    /// <summary>What it says when somebody points at it, or in the list of what you carry.</summary>
    public static Tip TipOf(Keepsake k) => new($"{Theme.Say(k.Name)}{(k.Many > 1 ? $" ×{k.Many}" : "")}{(k.Treasure ? " (a treasure)" : "")}", k.Text, k.Tale);

    /// <summary>One that nobody has found yet: only its outline, on an empty place.</summary>
    public static void Unknown(Draw d, string id, Box b, bool lit = false) {
        d.Fill(b, Ink.At(.55));
        d.Fill(b.Grow(-2), lit ? "#d9c79c" : "#c9b88c");
        float side = MathF.Min(b.W, b.H) * .92f;
        d.Put($"thing/{id}", Box.Mid(b.Cx, b.Cy, side, side), .6, new Color(0, 0, 0));
    }
    /// <summary>The thing on a small dark tile in the colour of its kind; a treasure has a golden frame. `many`: how many of it, at the upper corner; `mark` at the lower one.</summary>
    public static void Tile(Draw d, string id, Box b, int many = 1, string? mark = null, bool off = false, bool lit = false) {
        var k = Road.Of(id);
        var (_, deep, _) = Of(k);
        float line = b.W < 34 ? 1.5f : 2;
        if (k.Treasure) d.Fill(b.Grow(line), Ink);
        d.Fill(b, k.Treasure ? Gold : Ink);
        var inner = b.Grow(-line);
        d.Fill(inner, lit ? deep.Mix("#fff0c8", .18) : deep);
        d.Glow(inner.Cx, inner.Y + inner.H * .42f, inner.W * .5f, inner.H * .5f, deep.Mix("#fff0c8", .38));
        float side = MathF.Min(inner.W, inner.H) * .96f;
        d.Put($"thing/{id}", Box.Mid(b.Cx, b.Cy, side, side), off ? .38 : 1);
        float size = Math.Clamp(b.W * .32f, 12, 22);
        if (many > 1) Corner($"×{many}", b.X - 4, b.Y - 4, Gold, Ink, false);
        if (mark is not null) Corner(mark, b.R + 4, b.B + 4 - size * 1.2f, Ink, Cream, true);
        void Corner(string text, float x, float y, Color back, Color ink, bool right) {
            float w = Math.Max(size * 1.2f, d.Width(text, size) + 7), h = size * 1.2f;
            if (right) x -= w;
            d.Fill(x - 1, y - 1, w + 2, h + 2, Ink);
            d.Fill(x, y, w, h, back);
            d.Text(text, x + w / 2, y + h / 2, size, ink, .5f);
        }
    }
    /// <summary>The thing on its ledge, in the room of its kind (136 x 48 pixels), as high as the box; what is wider is cut off at both sides. `lift`: so far from the ledge; `seen`: how much of the thing.</summary>
    public static void InRoom(Draw d, Keepsake k, Box b, float lift = 0, float seen = 1) {
        float px = Math.Max(b.H / 48, b.W / 136);
        d.Clip(b);
        d.Put($"thing/room/{(k.Treasure ? "treasure" : k.Kind.ToString().ToLowerInvariant())}", new(b.Cx - 68 * px, b.B - 48 * px, 136 * px, 48 * px));
        px = b.H / 48;
        d.Put($"thing/{k.Id}", new(b.Cx - 22 * px, b.Y + 1 * px + lift, 44 * px, 44 * px), seen);
        d.Unclip();
    }
    /// <summary>What it says: what you get in large letters, then when, then something to smile about. Returns its height; `foot`: the tale ends there.</summary>
    public static float Says(Draw d, Keepsake k, float x, float y, float w, float big, float align = 0, bool draw = true, float foot = 0) {
        string gain = Theme.Say(k.Gain), when = Theme.Say(k.When), tale = Theme.Say(k.Tale);
        float mid = MathF.Round(big * .77f), small = MathF.Round(big * .68f), from = y;
        if (draw) d.Para(gain, x, y, w, big, Crimson, 1.08f, align);
        y += d.Height(gain, big, w, 1.08f) + 3;
        if (draw) d.Para(when, x, y, w, mid, Ink, 1.15f, align);
        y += d.Height(when, mid, w, 1.15f) + 7;
        float high = d.Height(tale, small, w, 1.12f);
        if (draw) d.Para(tale, x, foot > 0 ? foot - high : y, w, small, Muted, 1.12f, align);
        return y + high - from;
    }
    /// <summary>All about one of them: its room, its name and its words.</summary>
    public static void Sheet(Draw d, Keepsake k, Box b) {
        var (_, deep, _) = Of(k);
        float big = b.H > 280 ? 26 : 22, name = big + 14, words = Says(d, k, 0, 0, b.W - 36, big, .5f, false) + 24;
        if (k.Treasure) d.Fill(b.Grow(3), Gold);
        d.Sheet(b, k.Treasure ? "#fff3cf" : Light, 3, 4);
        var stage = new Box(b.X + 3, b.Y + 3, b.W - 6, b.H - words - name - 6);
        InRoom(d, k, stage);
        d.Fill(b.X + 3, stage.B, b.W - 6, name, Ink);
        var plate = new Box(b.X + 3, stage.B + 3, b.W - 6, name - 6);
        d.Fill(plate, k.Treasure ? "#f4c542" : deep);
        string called = $"{Theme.Say(k.Name)}{(k.Many > 1 ? $" ×{k.Many}" : "")}{(k.Treasure ? " (a treasure)" : "")}", kind = Uses(k) is { } uses ? $"{KindName(k.Kind)} · {uses}" : KindName(k.Kind);
        Color ink = k.Treasure ? Ink : "#fff3d2";
        float size = Math.Min(big, 26), right = d.Width(kind, size * .68f);
        if (b.W > 420) { d.Text(called, plate.X + 15, plate.Cy, size, ink); d.Text(kind, plate.R - 15, plate.Cy + 1, size * .68f, ink.At(.85), 1); } else d.Text(called, plate.Cx, plate.Cy, d.Fit(called, plate.W - 16, size), ink, .5f);
        Says(d, k, b.X + 18, plate.B + 3 + 12, b.W - 36, big, .5f);
    }
    /// <summary>The same beside the tile that is pointed at: over it, or below it if there is no room.</summary>
    public static void Popup(Draw d, Keepsake k, Box tile) {
        const float w = 350;
        float h = 144 + 36 + 6 + Says(d, k, 0, 0, w - 36, 22, .5f, false) + 24;
        float x = Math.Clamp(tile.Cx - w / 2, 14, d.W - w - 14), y = tile.Y - 14 - h;
        Sheet(d, k, new(x, y < 8 ? Math.Min(tile.B + 14, d.H - h - 10) : y, w, h));
    }
}
