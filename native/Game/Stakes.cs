// The table, third part: your bid is the drama of every round (stakes.tsx, D-105). The plates show how each bid stands while
// cards are played. Yours lights up when you have exactly what you bid; from then on your heart beats whenever your card is
// about to win a trick you don't want; one too many, and the plate cracks. The others only have green squares, or a crack.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed partial class Table {
    const double BeatMs = 950, WordMs = 2000;
    Stand?[] stood = [];
    double[] stoodAt = [];
    int stoodRound = -1;
    bool danger;
    double beatAt, wordAt = -1e9;
    string word = "";

    /// <summary>The tricks as the table shows them: a finished one counts once it has been said who won it.</summary>
    int Won(int s) => g.Won[s] - (done is not null && done.Winner == s && now < done.SaidAt ? 1 : 0);
    Stand? StandOf(int s) => g.Phase is Phase.Playing or Phase.RoundOver or Phase.GameOver or Phase.Duel && v.PlayBids[s] is { } bid ? Rules.Stands(bid, Won(s), g.ToWin - Enumerable.Range(0, g.Seats).Sum(Won)) : null;
    /// <summary>A plate is a line higher only while there is something to read in it (D-175), and as high as everywhere else again after that.</summary>
    const float Line = 22;
    float[] grown = [];
    bool Marked(int s) => Teamed || v.OthersHidden[s].Count > 0 || v.MySideBet?.Target == s || (g.OriginalBids[s] is { } first && g.Bids[s] != first) || g.HandFrom is not null;
    void Grow(double ms) {
        bool fresh = grown.Length != g.Seats;
        if (fresh) grown = new float[g.Seats];
        for (int s = 0; s < g.Seats; s++) {
            float to = Marked(s) ? Line : 0, step = fresh || app.Calm ? Line : (float)ms * Line / 160;
            grown[s] += Math.Clamp(to - grown[s], -step, step);
        }
    }
    Box PlateOf(int s) {
        var p = l.Places[Order(s)];
        float tall = (g.Seats > 6 ? 54 : 61) + grown[s], y = l.Arena.Y + p.Y - tall / 2;
        float wide = s == me ? l.PlateW : l.Others;
        return new(l.Arena.X + p.X - wide / 2, Math.Max(y, l.Arena.Y + 2), wide, tall); // never up into the life bars
    }

    void Stakes() {
        var stands = Enumerable.Range(0, g.Seats).Select(StandOf).ToArray();
        if (stoodRound != g.Round || stood.Length != g.Seats) (stood, stoodAt, stoodRound, word) = (stands, new double[g.Seats], g.Round, "");
        float crack = 0;
        for (int s = 0; s < g.Seats; s++) {
            if (stands[s] == stood[s]) continue;
            if (stood[s] is not null && stands[s] is { } to) {
                stoodAt[s] = now;
                if (to is Stand.Over or Stand.Short) { crack = Math.Max(crack, s == me ? 1 : .35f); app.Particles.Broken(PlateOf(s)); }
                if (s == me) (word, wordAt) = (to switch { Stand.Exact => "Exactly!", Stand.Over => "One too many!", Stand.Short => "Out of reach", _ => "" }, now);
                if (s == me && to == Stand.Exact) { app.Particles.Kept(PlateOf(s)); app.Sound.Play("bid-exact"); app.Sound.Play("heart", 450); }
            }
            stood[s] = stands[s];
        }
        if (crack > 0) app.Sound.Play("crack", 0, crack);
        // Your card is about to win one too many.
        danger = stood[me] == Stand.Exact && g.Phase == Phase.Playing && (done is null || now < done.SaidAt) && best is { } b && trick.Any(c => c.Seat == me && c.Card == b);
        if (!danger) beatAt = 0;
        else if (now >= beatAt) { beatAt = now + BeatMs; app.Sound.Play("heart"); }
    }
    /// <summary>How big the plate is at this moment of a beat: two quick swells.</summary>
    float Beat() {
        if (!danger || app.Calm) return 1;
        float t = 1 - (float)((beatAt - now) / BeatMs);
        float Swell(float from, float to, float by) => t > from && t < to ? by * MathF.Sin((t - from) / (to - from) * MathF.PI) : 0;
        return 1 + Swell(0, .2f, .035f) + Swell(.21f, .44f, .02f);
    }
    /// <summary>The light round your plate, before it is drawn.</summary>
    void StakeLight(int s, Box b, bool active) {
        if (s != me || stood[s] != Stand.Exact || (active && !danger)) return;
        double a = danger ? .8 : app.Calm ? .5 : .42 + .22 * Math.Sin(now / 510);
        d.Glow(b.Cx, b.Cy, b.W * .72f, b.H * 1.35f, (danger ? (Color)"#c9402f" : "#8fd05a").At(a));
    }
    /// <summary>The plate itself: its colour, its edge, its crack. The words come over it.</summary>
    void StakePlate(int s, Box b) {
        var inner = b.Grow(-3);
        if (stood[s] is Stand.Over or Stand.Short) {
            float t = (float)Math.Clamp((now - stoodAt[s]) / 220, 0, 1);
            if (stoodAt[s] == 0 || app.Calm) t = 1;
            // It runs from the tricks to the edges.
            float cx = b.X + b.W * .55f, cy = b.Y + b.H * .7f, x0 = Math.Max(inner.X, cx - b.W * t), x1 = Math.Min(inner.R, cx + b.W * t), y0 = Math.Max(inner.Y, cy - b.H * 1.5f * t), y1 = Math.Min(inner.B, cy + b.H * 1.5f * t);
            if (t < 1) d.Clip(new(x0, y0, x1 - x0, y1 - y0));
            d.Fill(inner, "#ddcda8");
            d.Put("crack", inner);
            if (t < 1) d.Unclip();
        } else if (s == me && stood[s] == Stand.Exact) {
            d.Fill(inner, danger ? "#f8dccb" : "#e3f1cd");
            d.Frame(inner, 3, danger ? "#c9402f" : "#5aa544");
        }
    }
    /// <summary>What has just happened to your bid, over your plate.</summary>
    void StakeWord() {
        double t = (now - wordAt) / WordMs;
        if (word == "" || t is < 0 or >= 1) return;
        var plate = PlateOf(me);
        if (app.Calm) t = .5; // there at once, and it stays where it is
        float z = t < .09 ? .6f + .52f * (float)(t / .09) : t < .16 ? 1.12f - .12f * (float)((t - .09) / .07) : 1, y = plate.Y - 20 - (t > .82 ? 8 * (float)((t - .82) / .18) : 0);
        float w = d.Width(word, 18) + 24;
        var b = new Box(plate.R - 26 - w, y - 15, w, 31);
        using var _ = d.With((float)(t < .09 ? t / .09 : t > .82 ? (1 - t) / .18 : 1), z, b.Cx, b.Cy);
        d.Sheet(b, stood[me] == Stand.Exact ? Green : Red, 3, 3);
        d.Text(word, b.Cx, b.Cy, 18, Cream, .5f);
    }

    /// <summary>What the sign over a round's results says: did your bid come true? Null where that has no simple answer.</summary>
    (bool Made, string Title, string Sub)? BidVerdict(RoundResult r) {
        if (g.Phase != Phase.RoundOver || Over) return null;
        return Bid(r);
    }
    /// <summary>The same, whenever it was. In a fight with what it was worth, because no table says it there.</summary>
    (bool Made, string Title, string Sub) Bid(RoundResult r) {
        if (r.Chaos is { } chaos) {
            // Your bid was in somebody else's hands, and you played for theirs.
            static string Points(int n) => n > 0 ? $"+{n}" : n < 0 ? $"−{-n}" : "0";
            var (own, hand) = (chaos[me].AsBidder, chaos[me].AsHolder);
            return (own > 0 && hand > 0, $"{Points(r.Delta[me])} points", $"Your bid {Points(own)}, the hand you played {Points(hand)}");
        }
        int bid = r.Bids[me], won = r.Won[me];
        return (won == bid, won == bid ? "Bid made!" : $"Missed by {Math.Abs(won - bid)}", $"You bid {bid} and won {(won == 0 ? "none" : won)}{(fight is null ? "" : $": {Words.Signed(r.Delta[me])} points")}");
    }
    int partied = -1;
}
