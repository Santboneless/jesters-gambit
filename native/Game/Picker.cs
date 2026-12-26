// Where a theme is chosen (lookpicker.tsx): on the home page and in the game's menu. Each shows three of its cards.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed class Picker(App app) {
    static readonly Card[] fan = [Card.Number(Suit.Hearts, 11), Card.Wizard(1), Card.Number(Suit.Spades, 13)];

    /// <summary>`back`: in a game, to its menu. What was pressed happens after the picture.</summary>
    public void Show(Action close, Action? back = null) {
        var (d, ui) = (app.Draw, app.Ui);
        using var _ = ui.Layer();
        var b = ui.Panel(880, 510 + Honours.PickerHeight, "Theme");
        d.Text("Only you see your theme. Colours, numbers and rules are the same in all of them.", b.Cx, b.Y + 12, 20, Muted, .5f);
        var all = Theme.All;
        float w = (b.W - 16 * (all.Length - 1)) / all.Length;
        for (int i = 0; i < all.Length; i++) {
            var (id, name, about) = all[i];
            var q = new Box(b.X + i * (w + 16), b.Y + 44, w, 292);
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
        Honours.Pick(app, new(b.X, b.Y + 350, b.W, Honours.PickerHeight));
        // From one theme to the next; the buttons below them would be nearer.
        int at = Array.FindIndex(all, t => ui.Focus == $"look:{t.Id}");
        foreach (var (key, step) in ((int, int)[])[(Key.Left, -1), (Key.Right, 1)])
            if (at >= 0 && ui.Pressed(key) && at + step >= 0 && at + step < all.Length && Theme.Fetch(all[at + step].Id).IsCompletedSuccessfully) ui.Choose($"look:{all[at + step].Id}");
        void Leave(Action go) => app.Then(() => { app.Tidy(); go(); });
        var last = back is null ? "Done" : "Resume game";
        float lw = ui.Wide(last), left = b.Cx - (back is null ? lw : lw + 12 + 90) / 2, y = b.B - 44;
        if (back is not null) { if (ui.Button("back", new(left, y, 90, 44), "Back")) Leave(back); left += 102; }
        if (ui.Button("done", new(left, y, lw, 44), last, Desktop.Look.Gold) || ui.Shut()) Leave(close);
        ui.First($"look:{Theme.Worn}");
    }
}
