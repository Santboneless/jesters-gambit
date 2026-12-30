// The stage the coin is tossed on (cointoss.tsx, D-161). It is one and the same for a draw and for Double or Nothing (D-182):
// the coin in the middle, what each side would bring beside it, and a heart that beats. The only difference: in a draw somebody
// calls crown or cap, and in Double or Nothing the crown is always yours.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed partial class Table {
    /// <summary>The scores of the last round can be read this long before the coin comes; how long everybody can see how it fell; and how long it waits without animations.</summary>
    const int ScoresMs = 1500, FellMs = 1600, StillMs = 700;
    readonly Coin coin;

    // ---- the stage ------------------------------------------------------------------------------------
    /// <summary>One toss: since when the coin waits, when it was tossed (-1: not yet), how far that was in the frame before, and how it falls.</summary>
    sealed class Spin { public double Waits, At = -1, Was; public Fall Fall; }
    double heartAt, heartPace = 1250;
    /// <summary>How long it has been in the air by now, and whether it lies. A click, Space or Enter: the show is over. `twice`: the second click of a double click comes within this time.</summary>
    (double At, bool Fell) Clock(Spin t, int twice = 0) {
        double down = app.Calm ? StillMs : Fall.Fallen, at = now - (t.At < 0 ? t.Waits : t.At);
        if (t.At >= 0 && at >= twice && at < down && (ui.Clicked || ui.Active && (ui.Pressed(Key.Space) || ui.Pressed(Key.Enter)))) { t.At = now - down; (at, t.Was) = (down, down - 1); }
        return (at, t.At >= 0 && at >= down);
    }
    /// <summary>What is to be heard. Before the toss a slow heart; then one that beats faster and faster, and stands still when the coin does. True in the moment in which the coin lies.</summary>
    bool Heard(Spin t, double at, bool fell) {
        bool tossed = t.At >= 0;
        if (!app.Calm && !fell && (!tossed || at < Fall.Hangs - 120) && now - heartAt > heartPace) {
            heartAt = now;
            app.Sound.Play("heart", 0, !tossed ? .6 : at > Fall.Lands ? 1 : .75);
            heartPace = tossed ? Math.Max(400, Math.Min(heartPace, 620) * .9) : 1250;
        }
        if (!tossed) return false;
        double was = t.Was;
        t.Was = at;
        bool Past(double ms) => was < ms && at >= ms;
        if (!app.Calm && !fell) {
            if (Past(130)) app.Sound.Play("coin-up");
            if (Past(Fall.Lands)) app.Sound.Play("coin-land");
            if (Past(Fall.Lands + Fall.Hop)) app.Sound.Play("coin-land", 0, .4);
            foreach (double click in Fall.Clicks) if (Past(click)) app.Sound.Play("coin-click", 0, .35 + .65 * (click - Fall.Lands) / (Fall.Hangs - Fall.Lands));
            if (Past(Fall.Hangs)) app.Sound.Play("coin-hang");
        }
        if (!Past(app.Calm ? StillMs : Fall.Fallen)) return false;
        app.Sound.Play("coin-fell");
        return true;
    }
    /// <summary>`Tone`: 1, it is good for you, -1, it is bad, 0, neither.</summary>
    void Cheer(int tone) {
        if (tone > 0) { app.Sound.Play("coins", 60); app.Sound.Play("round-good", 160); } else app.Sound.Play(tone < 0 ? "round-bad" : "chip", tone < 0 ? 160 : 120);
    }
    /// <summary>What stands on one side of the coin: at x, with its lower edge at y; `won`: the coin is for it.</summary>
    delegate void Beside(float x, float y, float room, bool won, bool lost);
    /// <summary>Everything but the buttons. Gives back where it is.</summary>
    Box Stage(Spin t, double at, bool fell, string title, string after, int tone, string news, (CoinSide? Face, Beside Is) left, (CoinSide? Face, Beside Is) right, float half) {
        float top = fight is null ? 66 : 152;
        var b = new Box(18, top, d.W - 36, d.H - 18 - top);
        Parts.Add(("coin", b));
        d.Fill(b, new Color(18, 12, 24, 244));
        d.Clip(b);
        bool tossed = t.At >= 0;
        float cell = Math.Max(1, MathF.Round(Math.Min(5, Math.Min(b.H * .33f, b.W * .27f) / Coin.Across) * d.K) / d.K), ground = b.B - 114 - 20 * cell;
        d.Glow(b.Cx, ground - 20 * cell, b.W * .5f, b.H * .62f, new Color(74, 49, 66, 200));
        // The edges close in with every beat of the heart.
        double beat = app.Calm || fell || tossed && at >= Fall.Hangs ? 0 : Math.Max(0, 1 - (now - heartAt) / 500);
        if (beat > 0) { var red = (Color)"#8c1c1c"; d.Glow(b.X, b.Cy, b.W * .3f, b.H * .7f, red.At(.5 * beat)); d.Glow(b.R, b.Cy, b.W * .3f, b.H * .7f, red.At(.5 * beat)); }
        string head = fell ? after : title;
        d.Text(head, b.Cx, b.Y + 36, d.Fit(head, b.W - 40, 38), !fell || tone == 0 ? Cream : tone > 0 ? "#9be38d" : "#ff8a75", .5f);
        coin.Show(b.Cx, ground, cell, !tossed || app.Calm && !fell ? null : t.Fall, app.Calm ? fell ? Fall.Fallen + 5000 : 0 : at);
        CoinSide? up = !tossed ? null : fell ? t.Fall.Result : app.Calm ? null : t.Fall.Up(at);
        half = Math.Min(half, b.W / 2 - 75 * cell - 24);
        float away = 75 * cell + 12 + half / 2;
        Half(left, b.Cx - away); Half(right, b.Cx + away);
        d.Unclip();
        d.Text(news, b.Cx, b.B - 92, d.Fit(news, b.W - 40, 23), Cream, .5f);
        return b;

        void Half((CoinSide? Face, Beside Is) side, float x) {
            bool near = up is not null && side.Face == up, lost = fell && !near;
            using var _ = d.With(!tossed || near ? 1 : lost ? .34f : .64f);
            float y = ground + 9 * cell;
            if (side.Face is { } face) {
                float w = 50 + d.Width($"{face}", 21);
                d.Put(Coin.Face(face), Box.Mid(x - w / 2 + 21, y, 42, 42));
                d.Text($"{face}", x - w / 2 + 50, y, 21, Cream);
            } else { ui.Round(x, y, 21, "#8b7560"); ui.Round(x, y, 18, "#1c1320"); d.Text("?", x, y, 22, "#c8bb9b", .5f); }
            side.Is(x, y - 30, half, near && fell, lost);
        }
    }
    /// <summary>Your heart, or the boss's face.</summary>
    void Portrayed(float x, float y, bool boss) {
        d.Sheet(Box.Mid(x, y, 78, 72), "#1c111f", 3, 0);
        if (boss) d.Portrait(Story.CardOf(fight!.Boss), Box.Mid(x, y, 72, 66)); else d.Put("thing/heart", Box.Mid(x, y, 60, 60));
    }

    // ---- a tie ------------------------------------------------------------------------------------------
    /// <summary>How many tosses this table has seen. The rules may be further: what comes after a toss waits until the coin lies.</summary>
    int tosses;
    double tieAt = -1;
    Spin tie = new();
    bool Tossing => g.Duel is { } t && (fight?.Drawn ?? true) && road is not { Betting: true } && (t.Winner is null || tosses < t.Tosses.Length);
    /// <summary>No coin is left to fall.</summary>
    public bool Decided => !Tossing;
    void Toss() {
        var duel = g.Duel!;
        if (tieAt < 0) (tieAt, tie) = (now, new() { Waits = now + ScoresMs });
        if (now < tieAt + ScoresMs) return;
        Toss? made = tosses < duel.Tosses.Length ? duel.Tosses[tosses] : null;
        if (made is { } thrown && tie.At < 0) (tie.At, tie.Was, tie.Fall) = (now, -1, new(thrown.Result, (thrown.Callers.Length * 7 + tosses * 3 + g.Round) % 4, Coin.Waited(now - tie.Waits) % (2 * Math.PI)));
        var (at, fell) = Clock(tie);
        bool last = made is not null && tosses == duel.Tosses.Length - 1 && duel.Winner is not null;
        int tone = made is not { } was ? 0 : was.Out.Contains(me) ? -1 : last && was.Left.Contains(me) ? 1 : 0;
        if (Heard(tie, at, fell)) Cheer(tone);
        if (fell && at >= (app.Calm ? StillMs : Fall.Fallen) + FellMs) {
            (tosses, tie) = (tosses + 1, new() { Waits = now });
            if (Decided) { app.Sound.Play(fight is { Won: false } ? "round-bad" : "game-over"); Summary(); return; }
            (made, at, fell) = (tosses < duel.Tosses.Length ? duel.Tosses[tosses] : null, 0, false);
        }

        // Three teams or more: the lot has put some of them together, so everybody carries the sign of theirs.
        bool signs = g.InTeams && duel.Players.Select(g.TeamOf).Distinct().Count() > 2;
        int score = g.InTeams ? g.TeamScores![g.TeamOf(duel.Players[0])] : g.Scores[duel.Players[0]];
        var (callers, others) = made is { } t ? (t.Callers, t.Others) : (duel.Callers, duel.Others);
        bool bot = Replaced && callers[0] == me; // it has your seat (D-156)
        string who = bot ? "A bot" : You(callers[0]), side = $"{made?.Result}";
        string Names(int[] seats) => string.Join(", ", seats.SkipLast(1).Select(You)) + (seats.Length > 1 ? " and " : "") + You(seats[^1]);
        string news = made is not { } m ? g.Turn == me && !bot ? "You call it: crown or cap?" : $"{who} calls the coin{(bot ? " for you" : "")}…"
            : !fell ? $"{who} {(bot ? "calls for you" : callers[0] == me ? "call" : "calls")}: {m.Call}!"
            : last ? $"{side}! {Names(m.Left)} {(m.Left.Length > 1 || m.Left[0] == me ? "win" : "wins")} the {(fight is null ? "game" : "battle")}."
            : $"{side}! {(m.Out.Length > 3 ? $"{m.Out.Length} players" : Names(m.Out))} {(m.Out.Length > 1 || m.Out[0] == me ? "are" : "is")} out.";
        CoinSide? other = made is { } o ? o.Call == CoinSide.Crown ? CoinSide.Cap : CoinSide.Crown : null;
        var b = Stage(tie, at, fell, fight is not null ? "A draw! The coin decides" : $"Tie for first: {score} points each", $"{side}!", tone, news,
            (made?.Call, (x, y, room, won, lost) => People(callers, x, y, room, won, lost)), (other, (x, y, room, won, lost) => People(others, x, y, room, won, lost)), callers.Length > 3 || others.Length > 3 ? 400 : 300);
        if (made is null && g.Turn == me && !bot) {
            var f = new Flow { GapX = 14 };
            foreach (var one in (CoinSide[])[CoinSide.Crown, CoinSide.Cap]) Press(f, $"call:{one}", $"{one}", () => Mine(new Move.Call(one)), w: 156, h: 54, inside: (q, c) => { d.Put(Coin.Face(one), Box.Mid(q.X + 34, q.Cy, 40, 40)); d.Text($"{one}", q.X + 64, q.Cy, 22, c); });
            f.Draw(b.Cx, b.B - 66, 360);
        }

        void People(int[] seats, float x, float bottom, float half, bool won, bool lost) {
            if (signs) seats = [.. seats.OrderBy(g.TeamOf)];
            bool many = seats.Length > 3;
            float row = many ? 25 : 34, size = many ? 20 : 27;
            int rows = many ? (seats.Length + 1) / 2 : seats.Length;
            if (fight is not null && seats.Length == 1) Portrayed(x, bottom - row - 44, seats[0] != me);
            for (int i = 0; i < seats.Length; i++) {
                float cx = many ? x + (i % 2 == 0 ? -half / 4 : half / 4) : x, cy = bottom - (rows - (many ? i / 2 : i)) * row + row / 2, room = many ? half / 2 - 8 : half;
                var name = You(seats[i]);
                float sign = signs ? size * 1.15f : 0, fit = d.Fit(name, room - sign, size);
                if (signs) {
                    var team = Words.Teams[g.TeamOf(seats[i])];
                    var chip = new Box(cx - (d.Width(name, fit) + sign) / 2, cy - size * .42f, size * .9f, size * .84f);
                    d.Sheet(chip, team.Colour, 2, 0);
                    d.Text(team.Name, chip.Cx, chip.Cy, size * .6f, White, .5f);
                    cx += sign / 2;
                }
                d.Text(name, cx, cy, fit, won ? Gold : Cream, .5f);
                if (lost) d.Fill(cx - d.Width(name, fit) / 2, cy, d.Width(name, fit), 2, Cream);
            }
        }
    }

    // ---- Double or Nothing ----------------------------------------------------------------------------
    Spin bets = new();
    (int Hurt, int Nothing, int Keep, int Double) stake;
    void Bet() {
        var boss = fight!.Boss;
        bool tossed = bets.At >= 0;
        if (!tossed) stake = road!.At.AtStake();
        var (at, fell) = Clock(bets, 200);
        bool good = bets.Fall.Result == CoinSide.Crown;
        if (Heard(bets, at, fell)) Cheer(good ? 1 : -1);
        if (fell && at >= (app.Calm ? StillMs : Fall.Fallen) + FellMs) { (bets, road!.Betting) = (new(), false); Summary(); return; }
        string news = !tossed ? $"{boss.Name} has hit you for {Numbers.Big(stake.Hurt)}. The crown is yours: dare to toss?" : !fell ? "Crown: nothing. Cap: double." : good ? "The coin is on your side." : "The coin has no heart.";
        var b = Stage(bets, at, fell, "Double or nothing", good ? "Nothing!" : "Double!", good ? 1 : -1, news, (CoinSide.Crown, (x, y, _, _, _) => Sum(x, y, true)), (CoinSide.Cap, (x, y, _, _, _) => Sum(x, y, false)), 300);
        if (!tossed) {
            var f = new Flow { GapX = 14 };
            Press(f, "toss", "Toss the coin", () => {
                After("coin");
                bets.Fall = new(road!.At.Battle.Blows[^1].After == Afterwards.Nothing ? CoinSide.Crown : CoinSide.Cap, (stake.Hurt * 7 + stake.Keep * 3) % 4, Coin.Waited(now - bets.Waits) % (2 * Math.PI));
                (bets.At, bets.Was) = (now, -1);
            }, Desktop.Look.Gold, h: 54);
            Press(f, "keep", road!.At.Battle.LastChance ? "Not yet" : $"Keep the −{Numbers.Big(stake.Hurt)}", () => road.Betting = false, h: 54);
            f.Draw(b.Cx, b.B - 66, 600);
        }
        void Sum(float x, float y, bool crown) {
            Portrayed(x, y - 108, !crown);
            d.Text(crown ? "0" : $"−{Numbers.Big(2L * stake.Hurt)}", x, y - 42, 46, crown ? "#9be38d" : "#ff8a75", .5f);
            int life = crown ? stake.Nothing : stake.Double;
            d.Text(life > 0 ? $"{Numbers.Big(life)} life left" : road!.At.Rescue switch { "feather" => "The feather burns", "candle" => "A candle burns down", _ => "The end of your road" }, x, y - 8, 19, Cream, .5f);
        }
    }
}
