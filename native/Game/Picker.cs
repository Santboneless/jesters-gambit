// Where a theme is chosen (lookpicker.tsx): in the Settings. Each shows three of its cards.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed class Picker(App app) {
    static readonly Card[] fan = [Card.Number(Suit.Hearts, 11), Card.Wizard(1), Card.Number(Suit.Spades, 13)];

    public const float High = 292;
    /// <summary>One beside the other, each `High` high. What was pressed happens after the picture.</summary>
    public void Show(float x, float y, float wide) {
        var (d, ui) = (app.Draw, app.Ui);
        var all = Theme.All;
        float w = (wide - 16 * (all.Length - 1)) / all.Length;
        for (int i = 0; i < all.Length; i++) {
            var (id, name, about) = all[i];
            var q = new Box(x + i * (w + 16), y, w, High);
            // The other themes are fetched now, beside the game; a moment later they can be seen and chosen.
            var pack = Theme.Fetch(id);
            bool ready = pack.IsCompletedSuccessfully, worn = Theme.Worn == id;
            var key = $"look:{id}";
            if (ui.Hit(key, q, ready)) app.Then(() => app.Wear(id));
            if (worn) d.Fill(q.Grow(3) with { H = q.H + 10 }, Ink);
            if (worn) d.Fill(q.Grow(3), Gold);
            d.Sheet(q, ui.Hover(key) || ui.Marked(key) ? "#fffaf0" : Light, 3, 0, worn ? Ink : Edge);
            if (ready) d.In(pack.Result, () => d.Fan(fan, q.Cx, q.Y + 106, .62f, middle: true));
            d.Text(name, q.Cx, q.Y + 212, 24, Ink, .5f);
            d.Para(about, q.X + 20, q.Y + 232, q.W - 40, 18, Ink, 1.3f, .5f);
            ui.Mark(key, q);
        }
    }
}
