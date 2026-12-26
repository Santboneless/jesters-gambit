// The keepsakes of the Road (D-157) on the screen (keepsakes.tsx, art/thing.tsx): their pictures, on a tile or in the room of
// their kind, and what they say when you point at them. What they do is in the engine (Road.cs).
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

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

    /// <summary>What stands at the lower corner of its tile: how long the string is, how many candles are left, and who sleeps. `Off`: it does nothing now.</summary>
    public static (string? Text, bool Off) MarkOf(IReadOnlyList<string> kit, string id, int beads, int burnt, string? asleep) =>
        id == asleep ? ("zzz", true) : id == "beads" && beads > 0 ? ($"{beads}", false) : id == "candle" && burnt > 0 ? Road.Many(kit, id) - burnt is > 0 and var left ? ($"{left} left", false) : ("out", true) : (null, false);

    /// <summary>What it says when somebody points at it, or in the list of what you carry.</summary>
    public static Tip TipOf(Keepsake k) => new($"{Theme.Say(k.Name)}{(k.Many > 1 ? $" ×{k.Many}" : "")}{(k.Treasure ? " (a treasure)" : "")}", k.Text, k.Tale);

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
    /// <summary>The thing on its ledge, in the room of its kind (136 x 48 pixels).</summary>
    public static void InRoom(Draw d, Keepsake k, Box b) {
        d.Put($"thing/room/{(k.Treasure ? "treasure" : k.Kind.ToString().ToLowerInvariant())}", b);
        float px = b.H / 48;
        d.Put($"thing/{k.Id}", new(b.Cx - 22 * px, b.Y + 1 * px, 44 * px, 44 * px));
    }
}
