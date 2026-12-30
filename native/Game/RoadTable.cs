// A fight on the Road at the table (RoadTable in roadpage.tsx, keepsakes.tsx, CoinBet in cointoss.tsx): what you carry left of
// your hand, what you can use right of it, what a round did, and Double or Nothing on its stage. The rules: Engine/Road.cs.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

/// <summary>The fight as it stands and the run it belongs to; written down after every move.</summary>
public sealed class RoadPlay {
    readonly App app;
    Runs saved;
    public RoadFight At { get; private set; }
    /// <summary>The cards are about to be dealt; otherwise the fight was left somewhere and goes on there.</summary>
    public bool Fresh { get; }
    /// <summary>The coin is on its stage: the table shows the fight as it was before, until it lies.</summary>
    public bool Betting;
    /// <summary>The run is over, one way or the other.</summary>
    public bool Ended => saved.Run is null;
    public Runs Saved => saved;

    RoadPlay(App app, Runs saved, RoadFight at) => (this.app, this.saved, At, Fresh) = (app, saved, at, at.Run.Steps == 0);
    /// <summary>The table of the fight that is on, or that begins.</summary>
    public static Table Open(App app) {
        var saved = RoadWay.Load(app);
        var f = RoadFight.Open(saved.Run!, app.Save.Name);
        var boss = Theme.Dress(f.Boss);
        var play = new RoadPlay(app, saved, f.Named(Battle.Players(boss, app.Save.Name)));
        var fight = new Fight(app, f.Boss, Road.Plays(f.Run.Level), play);
        return new(app, play.At.Game, _ => default, fight.Title, play.Again, fight, road: play);
    }
    /// <summary>An example (Watch.cs): nothing of it is written down.</summary>
    bool example;
    public static Table Example(App app, RoadFight f, Watch show) {
        f = f.Named(Battle.Players(Theme.Dress(f.Boss), f.Game.Players[0].Name));
        var play = new RoadPlay(app, Runs.Nothing with { Run = f.Run }, f) { example = true };
        return new(app, f.Game, _ => default, "", show.Again, new Fight(app, f.Boss, Road.Plays(f.Run.Level), play, show), show, road: play);
    }
    public void Took(RoadFight next) { At = next; saved = saved.With(next); if (!example) RoadWay.Keep(app, saved); }
    /// <summary>The same with the names of another theme.</summary>
    public void Named(Player[] players) => At = At.Named(players);
    /// <summary>A new run on the same road; after one that is over, the four roads.</summary>
    public void Again() {
        if (!Ended) RoadWay.Keep(app, saved.StartOver(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), app.Seed(), At.Run.Level));
        RoadWay.Go(app);
    }

    /// <summary>What the last round did, line by line: your keepsakes, and what the boss itself did to your blow comes last.</summary>
    public Gain[] Gains() {
        static string Said(Deed x) => string.Join(" ", ((string[])[x.Times > 0 ? $"×{Road.InShort(x.Times)}" : "", x.Hit > 0 ? $"+{Numbers.Big(x.Hit)}" : "", x.Hurt > 0 ? $"−{Numbers.Big(x.Hurt)}" : x.Hurt < 0 ? $"blocks {Numbers.Big(-x.Hurt)}" : "", x.Heal > 0 ? $"+{x.Heal} life" : "", x.Text ?? ""]).Where(t => t != ""));
        static string Does(BossDid x) => x.Times > 0 ? $"×{Road.InShort(x.Times)}" : x.Hit > 0 ? $"+{Numbers.Big(x.Hit)}" : $"−{Numbers.Big(-x.Hit)}";
        var (_, _, _, _, did, _, own) = At.LastRound();
        return [.. did.Select(x => new Gain(x.Hit, x.Times, x.Id, Said(x), Theme.Say(Road.Of(x.Id).Name), x.Hurt > 0)), .. own.Select(x => new Gain(x.Hit, x.Times, null, Does(x), char.ToUpperInvariant(x.What[0]) + x.What[1..]))];
    }
    public RoundBlow Blow() { var (toBoss, toYou, _, _, _, _, _) = At.LastRound(); return new(At.Battle.Blows[^1].Base, Gains(), toBoss, toYou); }

    // ---- words ----------------------------------------------------------------------------------------
    /// <summary>What starting over means.</summary>
    public string Ending => RoadWay.Ending(saved.Run is { } r && At.Battle.Won is not null ? r.Score : At.Score, At.Run.Level);
    public Tip[] Tips(Boss b) => [
        new($"The Road: {b.Name}", [b.Strategy, .. RoadWay.Harder(b) is { } more ? [more] : (string[])[], "Points you score hurt the boss, points you lose hurt you, and the same the other way round. Rounds have 3, 4, 5, 6 and then always 7 cards.",
            "If you both fall in the same round, the coin decides. If you leave, the run goes on where you left it."]),
        .. b.Twists.Where(t => !t.Modifier).Select(t => new Tip($"Boss rule: {Theme.Say(t.Title)}", t.Text)),
        .. At.Run.Kit.Length == 0 ? [] : (Tip[])[new("What you carry", [.. At.Run.Kit.Distinct().Select(id => Road.Of(id, Road.Many(At.Run.Kit, id))).Select(k => $"{{b {k.Name}{(k.Many > 1 ? $" ×{k.Many}" : "")}}}: {k.Text}")])],
    ];
    /// <summary>Some of what you carry shows you the cards of others.</summary>
    public bool Sees => At.Run.Kit.Any(k => k is "hat" or "spyglass" or "keyhole");
}

public sealed partial class Table {
    readonly RoadPlay? road;
    View See(Game of) => road is not null && ReferenceEquals(road.At.Game, of) ? road.At.View : new(of, me);
    /// <summary>Everybody gets new cards in the same round (a Handful of Sand).</summary>
    bool redealt;
    Task<RoadFight?>? walking;
    void RoadBots() {
        walking ??= Task.Run(road!.At.Next);
        if (now < botAt || !walking.IsCompleted) return;
        var next = walking.Result;
        walking = null;
        if (next is not null) Walk(next);
    }
    /// <summary>One step further, whoever made it.</summary>
    public void Walk(RoadFight next) {
        var game = next.Game;
        // One card more, on the table or as the last of a trick.
        var cards = game.Tricks.Count > g.Tricks.Count ? game.Tricks[^1].Cards : [.. game.Table];
        if (game.Round == g.Round && !redealt && cards.Length == g.Table.Count + 1 && game.Phase is Phase.Playing or Phase.RoundOver or Phase.GameOver or Phase.Duel && cards[..^1].SequenceEqual(g.Table)) Throw(cards[^1].Seat, cards[^1].Card);
        walking = null;
        road!.Took(next);
        Take(game);
        redealt = false;
    }
    /// <summary>What you do at a table of the Road: a card, a bid, or something you carry.</summary>
    void Mine(RoadMove m) {
        if (m.Type == "power" && tutor is Watch w && !w.Takes(m, g.Players)) return;
        var hand = g.Hands[me];
        RoadFight next;
        try { next = road!.At.Mine(m); } catch (RuleException e) { error = e.Message; app.Sound.Play("error"); return; }
        sentAt = now;
        if (m.Type != "power") { Walk(next); tutor?.Moved(this); return; }
        if (redealt = m.Id == "sand") revealed = -1;
        Walk(next);
        tutor?.Moved(this);
        if (m.Id is "sleeve" or "fingers") { flipped = [.. g.Hands[me].Except(hand)]; flippedAt = now; app.Sound.Play("deal"); } else if (m.Id != "sand") app.Sound.Play("chip");
    }
    /// <summary>After a round: the coin, the hourglass, or you leave it at that. The table stays as it is.</summary>
    void After(string type) {
        try { road!.Took(road.At.Mine(new(type))); } catch (RuleException e) { error = e.Message; app.Sound.Play("error"); }
    }
    /// <summary>Is there something to lose by starting again?</summary>
    bool AsksAgain => !Over || road is { Ended: false };
    /// <summary>Why there is a trump that nobody turned up.</summary>
    string RoadTrump() => road!.At.Used.Any(u => u.Id == "vane" && u.Round == g.Round) ? "You turned the Weathercock." : "Nothing was turned up that makes a trump, so the Crown brought its own colour along.";

    // ---- beside your hand -----------------------------------------------------------------------------
    /// <summary>What a keepsake you use asks for: its dialog is open, and the others wait.</summary>
    string? asks;
    /// <summary>From one you can use to the next.</summary>
    string? PowerKey() { string[] all = [.. road!.At.Run.Kit.Distinct().Where(Keeps.IsPower).Where(road.At.CanUse).Select(id => $"power:{id}")]; return all.Length == 0 ? null : all[(Array.IndexOf(all, ui.Focus) + 1) % all.Length]; }
    /// <summary>Where each of them lies, for those that fly from there.</summary>
    readonly Dictionary<string, Box> bag = [];
    void Bag() {
        if (road is null) return;
        var f = road.At;
        (Keepsake K, Box B)? shown = null;
        string[] all = [.. f.Run.Kit.Distinct()], still = [.. all.Where(id => !Keeps.IsPower(id))], powers = [.. all.Where(Keeps.IsPower)];
        // The hand has the middle; what is left on each side of it.
        int cards = Math.Max(g.Cards, 1);
        float w = CardW * HandZoom, side = d.W / 2 - ((w + 6) * (cards - 1) + w) / 2 - 28 - 16, floor = d.H - 30;
        const float tile = 40, gap = 7;
        int row = Math.Max(3, (int)((Math.Min(side, 292) + gap) / (tile + gap)));
        var sleeps = Over ? null : f.Sleeping;
        // Every second round, those that never happened not counted.
        bool thunder = !Over && f.Rounds.Count(r => !r.Undone) % 2 == (g.Phase == Phase.RoundOver ? 0 : 1);
        for (int i = 0; i < still.Length; i++) {
            int many = Road.Many(f.Run.Kit, still[i]);
            var b = new Box(30 + i % row * (tile + gap), floor - tile - i / row * (tile + gap), tile, tile);
            var (mark, off) = Keeps.MarkOf(f.Run.Kit, still[i], f.Battle.Beads, f.Battle.Burnt, sleeps, f.Battle.Ashes > 0, thunder);
            var id = $"keep:{still[i]}";
            ui.Hit(id, b);
            bool lit = ui.Hover(id) || ui.Marked(id);
            var (up, z) = fight!.Hop(still[i]);
            using (d.With(1, z, b.Cx, b.Cy)) Keeps.Tile(d, still[i], b with { Y = b.Y - up }, many, mark, off, lit);
            bag[still[i]] = b;
            ui.Mark(id, b);
            if (lit) shown = (Road.Of(still[i], many), b);
        }
        // Two beside each other, from the lower right corner.
        const float high = 46;
        float wide = Math.Min(142, (Math.Min(side, 292) - 8) / 2);
        for (int i = 0; i < powers.Length; i++) {
            var k = Road.Of(powers[i], Road.Many(f.Run.Kit, powers[i]));
            int left = f.UsesLeft(k.Id);
            bool can = f.CanUse(k.Id) && !Sending && !Holding && !Announcing;
            var b = new Box(d.W - 30 - wide - i % 2 * (wide + 8), floor - high - i / 2 * (high + 8), wide, high);
            var id = $"power:{k.Id}";
            bag[k.Id] = b;
            bool lit = ui.Hover(id) || ui.Marked(id), hit = ui.Hit(id, b);
            using (d.With(can ? 1 : left > 0 ? .72f : .5f)) {
                d.Sheet(b, can ? lit ? "#fff6dd" : Light : "#d9c79c", 3, can ? 4 : 0);
                Keeps.Tile(d, k.Id, new(b.X + 4, b.Y + 4, high - 8, high - 8), left);
                var name = Theme.Say(k.Name);
                float room = b.W - high - 8;
                bool two = d.Width(name, 15) > room && name.Contains(' ');
                if (two) { int cut = name.LastIndexOf(' '); d.Text(name[..cut], b.X + high + 2, b.Cy - 8, d.Fit(name[..cut], room, 15), Ink); d.Text(name[(cut + 1)..], b.X + high + 2, b.Cy + 8, d.Fit(name[(cut + 1)..], room, 15), Ink); } else d.Text(name, b.X + high + 2, b.Cy, d.Fit(name, room, 15), Ink);
            }
            ui.Mark(id, b);
            if (lit) shown = (k, b);
            if (hit && can) then = () => { if (k.Needs is null) Mine(RoadMove.Power(k.Id, default, g.Players)); else asks = k.Id; };
        }
        // From one to the next it stays where it is, and only shows something else: also while the mouse is between two of them.
        if (shown is { } s) (keeps, keptAt) = (s, now);
        if (keeps is { } still0 && !Paused && now - keptAt < 140) Keep(d, still0.K, still0.B);
    }
    (Keepsake K, Box B)? keeps;
    double keptAt = -1e9;
    /// <summary>The thing in its room and what it does, over the tile that is pointed at.</summary>
    public static void Keep(Draw d, Keepsake k, Box at) {
        const float w = 340, pic = 120, size = 18;
        string gain = Theme.Say(k.Gain), when = Theme.Say(k.When), tale = Theme.Say(k.Tale), name = Theme.Say(k.Name) + (k.Many > 1 ? $" ×{k.Many}" : ""), uses = Keeps.Uses(k) ?? "";
        float text = w - 32, h = 6 + pic + 12 + 26 + d.Height(gain, 22, text, 1.1f) + 4 + d.Height(when, size, text, 1.15f) + 6 + d.Height(tale, 16, text, 1.15f) + 12;
        float x = Math.Clamp(at.Cx - w / 2, 24, d.W - w - 24), y = at.Y - h - 14 > 20 ? at.Y - h - 14 : Math.Min(at.B + 14, d.H - h - 20);
        var b = new Box(x, y, w, h);
        d.Sheet(b, k.Treasure ? "#fff3cf" : Light, 3, 5);
        Keeps.InRoom(d, k, new(b.X + 3, b.Y + 3, w - 6, (w - 6) * 48 / 136));
        float at0 = b.Y + 3 + (w - 6) * 48 / 136;
        if (uses != "") { float uw = d.Width(uses, 15) + 14; d.Sheet(new(b.R - 9 - uw, b.Y + 9, uw, 23), Gold, 2, 0); d.Text(uses, b.R - 9 - uw / 2, b.Y + 20.5f, 15, Ink, .5f); }
        y = at0 + 10;
        d.Text(name, b.X + 16, y + 12, 20, Keeps.Of(k).Kind);
        if (k.Treasure) d.Text("a treasure", b.R - 16, y + 12, 15, Muted, 1);
        y += 28;
        y += d.Para(gain, b.X + 16, y, text, 22, Ink, 1.1f) + 4;
        y += d.Para(when, b.X + 16, y, text, size, Ink, 1.15f) + 6;
        d.Para(tale, b.X + 16, y, text, 16, Muted, 1.15f);
    }
    /// <summary>More cards of somebody else than there is room for: only their numbers, in their colours.</summary>
    void Narrow(IReadOnlyList<Card> cards, float x, float y, float room) {
        float step = Math.Min(24, room / cards.Count), w = step - 2;
        foreach (var c in cards.OrderBy(c => c.Order)) {
            bool z = c.Kind == Kind.Wizard;
            Color back = c.IsNumber ? Art.Of(c.Suit).Pale : z ? Plum : "#e6dcf2", ink = c.IsNumber ? Art.Of(c.Suit).Dark : z ? Gold : "#6a4699";
            d.Sheet(new(x, y, w, 19), back, 2, 0, c.IsNumber ? ink : z ? Gold : "#7a55b0");
            d.Text(c.IsNumber ? $"{c.Rank}" : z ? "Z" : "N", x + w / 2, y + 9.5f, w < 20 ? 12 : 14, ink, .5f);
            x += step;
        }
    }

    /// <summary>What for? A player, a card, a colour, or one more or one less.</summary>
    void PowerAsk() {
        if (asks is null) return;
        if (!road!.At.CanUse(asks)) { asks = null; return; }
        using var _ = ui.Layer();
        var k = Road.Of(asks);
        var hand = v.Hand.OrderBy(c => c.Order).ToArray();
        bool cards = k.Needs is "card" or "suit";
        const float w = 760;
        string text = Theme.Say(k.Text);
        float words = d.Height(text, 20, w - 60, 1.15f);
        var b = ui.Panel(w, 72 + 136 + 12 + words + 14 + (k.Needs == "card" ? 26 : 58) + (cards ? 142 : 0) + 78, Theme.Say(k.Name));
        Keeps.InRoom(d, k, Box.Mid(b.Cx, b.Y + 62, 385, 136));
        float y = b.Y + 142;
        d.Para(text, b.X, y, b.W, 20, Ink, 1.15f, .5f);
        y += words + 14;
        void Use(PowerChoice c) { var id = asks!; then = () => { asks = null; Mine(RoadMove.Power(id, c, g.Players)); }; }
        string? first = null;
        var f = new Flow { GapX = 12 };
        void One(string id, string label, Action go, bool on = true, Action<Box, Color>? inside = null, float wide = 0) { if (on) first ??= id; f.Add(wide > 0 ? wide : ui.Wide(label), 48, (x, y1) => { if (ui.Button(id, new(x, y1, wide > 0 ? wide : ui.Wide(label), 44), label, Desktop.Look.Wood, on, inside: inside)) go(); }); }
        if (k.Needs == "player") for (int s = 1; s < g.Seats; s++) { int seat = s; One($"for:{g.Players[s].Id}", NameOf(s), () => Use(new(Target: seat))); }
        int bid = g.Bids[me] ?? 0;
        if (k.Needs == "oneMoreOrLess") { One("for:less", $"One less: {Math.Max(0, bid - 1)}", () => Use(new(Delta: -1)), bid > 0); One("for:more", $"One more: {Math.Min(g.Cards, bid + 1)}", () => Use(new(Delta: 1)), bid < g.Cards); }
        if (k.Needs == "suit") foreach (var s in g.Config.Deck.Suits.Where(s => s != g.Trump.Suit)) { var tint = Art.Of(s); One($"for:{s}", tint.Name, () => Use(new(Suit: s)), true, (q, _) => { d.Fill(q.Grow(-3), Light); d.Icon(s, q.X + 24, q.Cy, 22); d.Text(tint.Name, q.X + 42, q.Cy, 20, tint.Dark); }, d.Width(tint.Name, 20) + 60); }
        if (k.Needs != "card") { f.Draw(b.Cx, y, b.W); y += 58; }
        else { d.Text("Which card goes?", b.Cx, y + 8, 21, Ink, .5f); y += 26; }
        if (cards) {
            const float z = .56f;
            float cw = CardW * z, ch = CardH * z, step = Math.Min(cw + 8, (b.W - cw) / Math.Max(1, hand.Length - 1)), x0 = b.Cx - step * (hand.Length - 1) / 2;
            for (int i = 0; i < hand.Length; i++) {
                var c = hand[i];
                var box = Box.Mid(x0 + i * step, y + ch / 2 + 6, cw, ch);
                var id = $"for:{c}";
                bool may = k.Needs == "card" && !c.IsCrown;
                if (may) first ??= id;
                bool up = may && (ui.Hover(id) || ui.Marked(id));
                if (may && ui.Hit(id, box)) Use(new(CardId: c.Id));
                d.Card(c, box.Cx, box.Cy - (up ? 6 : 0), z, tone: k.Needs == "card" && !may ? (Color?)Color.Hex("#777082") : null);
                ui.Mark(id, box);
            }
        }
        if (ui.Button("not-now", Box.Mid(b.Cx, b.B - 12, 150, 44), "Not now", Desktop.Look.Paper)) then = () => asks = null;
        ui.First(first ?? "not-now", false);
        if (ui.Shut()) then = () => asks = null;
    }

    // ---- what a round did -----------------------------------------------------------------------------
    /// <summary>Under the results of a round: the damage, what the boss's own rules had to do with it, and your keepsakes. How high it is; drawn only with a `to`.</summary>
    float RoadResult(Draw? to, float cx, float y, float w) {
        var b = road!.At.Battle;
        if (b.Blows.Count == 0) return 0;
        var boss = fight!.Boss;
        var last = b.Blows[^1];
        var all = b.Blows.Where(x => x.Round == last.Round).ToArray();
        var first = all[0];
        bool undone = last.After == Afterwards.Undone;
        var coin = all.FirstOrDefault(x => x.After is Afterwards.Double or Afterwards.Nothing);
        var (toBoss, toYou, mended, healed, did, fierce, own) = road.At.LastRound();
        var parts = road.Gains();
        float y0 = y;
        if (to is not null) {
            var rest = new List<(string, string, Color)> { (toYou > 0 ? $"−{Numbers.Big(toYou)}" : "0", "you", toYou > 0 ? Red : Ink) };
            if (mended > 0) rest.Add(($"+{mended}", "life", Green));
            if (healed > 0) rest.Add(($"+{healed}", $"drained by {boss.Name}", Red));
            if (!undone && first.Rose) rest.Add(($"{boss.Name} rises again!", "", Red));
            Blow.Line(d, cx, y + 16, boss.Name, toBoss, rest);
        }
        y += 38;
        void Line(string text, float size, Color c) { if (to is not null) d.Text(text, cx, y + size * .6f, d.Fit(text, w == 0 ? 700 : w, size), c, .5f); y += size * 1.3f; }
        if (!undone && coin?.After != Afterwards.Nothing && road.At.Bite is { } bite)
            Line($"{(bite.Heads > 1 ? "A third of " : "")}{boss.Name}{(boss.Name.EndsWith('s') ? "'" : "'s")} {bite.Points} points {(bite.Heads > 1 ? "counts" : "count")} as {bite.Counts}{(bite.Further ? " this far down the road" : "")}.", 18, Muted);
        if (!undone) {
            var said = new List<string>();
            if (first.Bounced > 0) said.Add($"{first.Bounced} of your damage bounced off.");
            if (first.Stomped > 0) said.Add($"{first.Stomped} of its damage came from its steps.");
            if (first.Asleep is { } id) said.Add($"{Theme.Say(Road.Of(id).Name)} {boss.Slept}.");
            if (fierce && !Over) said.Add("Every blow counted one and a half times, those of your keepsakes too.");
            if (said.Count > 0) Line($"{(boss.Rises is null ? boss.Twists[0] : boss.Twists[^1]).Title}: {string.Join(" ", said)}", 18, Muted);
        }
        if (undone) Line("This round never happened.", 20, Crimson); else if (coin is not null) Line(coin.After == Afterwards.Nothing ? "Nothing! The coin is on your side." : "Double. The coin has no heart.", 20, coin.After == Afterwards.Nothing ? Green : Red);
        if (b.LastChance) Line(road.At.Rescue is { } saves ? $"Your life has run out, but {(saves == "feather" ? "the feather" : "a candle")} is left to burn." : $"That would be the end of your road. {(b.MayToss && b.MayUndo ? "Two things are" : "One thing is")} left to try.", 20, Red);
        if (parts.Length > 0) {
            // In lines as long as there is room.
            const float tile = 30, high = 38;
            float room = w == 0 ? 720 : w;
            var lines = new List<List<(int I, float W)>> { new() };
            float used = 0;
            string After(int i) => i < did.Length ? "" : $" {own[i - did.Length].What}";
            for (int i = 0; i < parts.Length; i++) {
                float wide = tile + 6 + d.Width(parts[i].Says, 18) + (parts[i].Times > 0 ? 10 : 0) + d.Width(After(i), 18) + 14;
                if (used > 0 && used + wide > room) { lines.Add([]); used = 0; }
                lines[^1].Add((i, wide));
                used += wide;
            }
            foreach (var line in lines) {
                float at = cx - (line.Sum(x => x.W) - 14) / 2;
                if (to is not null) foreach (var (i, wide) in line) {
                    var p = parts[i];
                    {
                        float top = y + 3, mid = top + tile / 2, says = d.Width(p.Says, 18);
                        if (p.Id is { } id) Keeps.Tile(d, id, new(at, top, tile, tile)); else { d.Fill(new(at, top, tile, tile), Ink); d.Portrait(Story.CardOf(boss), new(at + 1.5f, top + 1.5f, tile - 3, tile - 3)); }
                        if (p.Times > 0) { Blow.Tag(d, new(at + tile + 2, top + 2, says + 10, tile - 4), p.Says); says += 8; }
                        else d.Text(p.Says, at + tile + 6, mid, 18, p.Hit < 0 || p.Bad ? Red : Green);
                        if (After(i) is { Length: > 0 } more) d.Text(more, at + tile + 8 + says, mid, 18, Ink);
                    }
                    at += wide;
                }
                y += high;
            }
        }
        if (Over) {
            var level = road.At.Run.Level;
            var score = road.At.Score;
            if (!road.Ended) Line($"So far: {score.Text(level)}. You go on with {Numbers.Big(road.Saved.Run!.Life)} life{(road.Saved.Run.Life > b.You ? $" (+{Numbers.Big(road.Saved.Run.Life - b.You)} for the win)" : "")}.", 20, Ink);
            else {
                // The run is over: its stars, by its points alone (D-180).
                int stars = Road.Stars(level, score.Points);
                if (to is not null) {
                    var more = stars < 3 ? $"{(stars > 0 ? "The next star" : "The first star")}: {Numbers.Big(Road.StarsAt(level)[stars])} points" : "";
                    float room1 = more == "" ? 0 : d.Width(more, 17) + 18;
                    app.Stars(cx - room1 / 2, y + 16, stars, 34, now - ResultsAt - 500);
                    d.Text(more, cx - room1 / 2 + 74, y + 17, 17, Muted);
                }
                y += 38;
                RoadScore? best = road.Saved.Best.TryGetValue(level, out var most) ? most : null;
                Line($"{(fight.Won ? $"You have walked the whole Road on {level}" : "Your road ends here")}: {score.Text(level)}{(best == score ? ". Your best so far!" : "")}", 20, Ink);
                if (best is { } b1 && b1 != score) Line($"Your best on {level}: {b1.Text(level)}", 17, Muted);
            }
            // What the fight was worth (D-178).
            var p = road.At.Points;
            string[] worth = [.. ((string[])[p.Boss > 0 ? $"{p.Boss} for the boss" : "", p.Bids > 0 ? $"{p.Bids} for kept bids" : "", p.Life > 0 ? $"{p.Life} for life left" : "", p.Fast > 0 ? $"{p.Fast} for a quick fight" : "", p.End > 0 ? $"{p.End} for the whole road" : ""]).Where(t => t != "")];
            Line($"This fight: +{Numbers.Big(p.All)} points.{(worth.Length > 1 || p.Times > 1 ? $" {string.Join(", ", worth)}{(p.Times > 1 ? $", all ×{Road.InShort(p.Times)}" : "")}." : "")}", 17, Muted);
            // What is found behind the end of a road, the first time (D-177).
            if (road.Ended && fight.Won && road.Saved.Opened(road.At.Run.Open) is { } opened) {
                string[] found = Road.FoundBehind(opened);
                var says = road.Saved.EndlessOpen ? "Behind it you find three new keepsakes, and a fifth road, one without an end." : "Behind it you find three new keepsakes. They can turn up on every road now.";
                const float tile = 32, high = 74;
                float wide = found.Sum(id => tile + 8 + d.Width(Theme.Say(Road.Of(id).Name), 19) + 20) - 20, all1 = Math.Max(wide, d.Width(says, 18)) + 40;
                y += 6;
                if (to is not null) {
                    var box = new Box(cx - all1 / 2, y, all1, high);
                    d.Fill(box.Grow(5), Ink); d.Fill(box.Grow(3), Gold); d.Fill(box, "#fff3cf");
                    d.Text(says, cx, y + 17, 18, Ink, .5f);
                    float at = cx - wide / 2;
                    foreach (var id in found) { Keeps.Tile(d, id, new(at, y + 34, tile, tile)); at += tile + 8; at += d.Text(Theme.Say(Road.Of(id).Name), at, y + 34 + tile / 2, 19, Ink) + 20; }
                }
                y += high + 8;
            }
        }
        return y - y0 + 6;
    }
    double sentTo = -1e9;
    bool sent;
    bool CandleLeft => road!.At.Rescue is not null;
    void RoadNext(Flow f, bool over) {
        var b = road!.At.Battle;
        if (over) {
            Press(f, "on", road.Ended ? "New run" : Road.TreasureAt(road.Saved.Run!.Bosses) ? "To the treasure" : "Choose a keepsake", () => RoadWay.Go(app), Desktop.Look.Gold);
            if (road.Ended) {
                const string failed = "It could not be copied";
                Press(f, "copy", now - sentTo > 2000 ? "Copy result" : sent ? "Copied!" : failed, () => (sent, sentTo) = (app.Copy(road.At.Score.Share(road.At.Run.Level, road.At.Run.Kit)), now), w: ui.Wide(failed));
            }
            Press(f, "home", road.Ended ? "Back to Solo" : "Stop for today", app.Home);
            return;
        }
        void Thing(string id, string press, string label, Action go) { float w = d.Width(label, 18) + 66; Press(f, press, label, go, w: w, inside: (q, c) => { Keeps.Tile(d, id, new(q.X + 6, q.Cy - 16, 32, 32)); d.Text(label, q.X + 48, q.Cy, 18, c); }); }
        if (b.MayToss) Thing("coin", "coin", $"Double or nothing: −{2 * b.Blows[^1].ToYou} or 0", () => (road.Betting, bets) = (true, new() { Waits = now }));
        if (b.MayUndo) Thing("hourglass", "hourglass", "It never happened", () => { After("hourglass"); app.Sound.Play("page"); });
        if (b.LastChance) Press(f, "give-up", road.At.Rescue switch { "feather" => "Let the feather burn", "candle" => "Let a candle burn", _ => "Give up" }, () => After("take"), CandleLeft ? Desktop.Look.Gold : Desktop.Look.Paper);
        else Press(f, "next", "Next round", () => { if (road.At.Next() is { } next) Walk(next); }, Desktop.Look.Gold);
    }
}
