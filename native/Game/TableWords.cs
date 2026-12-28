// The table, second part: the words in the middle and what you can do there, the bar at the top, results, the coin, menu.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed partial class Table {
    // ---- the middle -----------------------------------------------------------------------------------
    void Say(Flow f, string text, float size, Color c, float h = 0) => f.Add(d.Width(text, size), h > 0 ? h : size * 1.25f, (x, y) => d.Text(text, x, y + (h > 0 ? h : size * 1.25f) / 2, size, c));
    void Press(Flow f, string id, string label, Action go, Desktop.Look look = Desktop.Look.Wood, bool on = true, float w = 0, float h = 46, float size = 20, Action<Box, Color>? inside = null, bool move = true) {
        if (on && move) moves.Add(id);
        f.Add(w > 0 ? w : ui.Wide(label, size), h, (x, y) => { if (ui.Button(id, new(x, y, w > 0 ? w : ui.Wide(label, size), h - 4), label, look, on, size, inside: inside)) then = go; Point(goal == id, new Box(x, y, w > 0 ? w : ui.Wide(label, size), h - 4).Grow(-3)); });
    }

    /// <summary>The upper edge of the words, also while there are none.</summary>
    float wordsTop;
    void Panel(double ms) {
        // The turn wheel stays above the words while the round goes on; a finished trick stops it until it has gone.
        bool turns = g.Phase is not Phase.Duel && !Results;
        wheel.Update(g.Seats, turns ? g.Turn : null, Holding || herald is not null || Revealing || now - roundAt < DealMs, now, app.Calm);
        if (Announcing) return;
        // The wheel first: when the words need more room it is still on its way up, and goes behind them.
        var words = Say();
        float wheelY = wordsTop - Desktop.Wheel.H - 2;
        if (wheelY > l.Arena.Y + Math.Max(l.PlateH, (g.Seats > 6 ? 54 : 61) + grown.DefaultIfEmpty().Max()) + 6 && !Revealing && herald is null) {
            wheel.Draw(d, d.W / 2, wheelY, [.. g.Players.Select(p => p.Name)], me, now, ms);
            if (wheel.Shown) Parts.Add(("wheel", new(d.W / 2 - Desktop.Wheel.W / 2, wheelY, Desktop.Wheel.W, Desktop.Wheel.H)));
        }
        words?.Invoke();
    }
    /// <summary>What there is to say now and to press, and how much room it needs; the answer draws it.</summary>
    Action? Say() {
        var f = new Flow();
        bidsY = null;
        bool mine = g.Turn == me && !Over;
        Color ink = Ink;
        if (Holding) {
            if (now < done!.SaidAt || now > done.SweepAt + 200) return null;
            Say(f, done.Winner == me ? "You win the trick" : $"{NameOf(done.Winner)} wins the trick", 24, Crimson, 46);
            var why = done.Why + (done.Winner == me && v.PlayBids[me] is { } bid && g.Won[me] >= bid ? g.Won[me] == bid ? ", exactly your bid" : $", but you bid {bid}" : "");
            Say(f, why, 18, Muted, 46);
        } else if (g.Turn is { } turn) {
            string who = mine ? "Your turn: " : $"Waiting for {NameOf(turn)} to ";
            Say(f, g.Phase switch {
                Phase.ChooseTrump => mine ? Theme.Say("Your turn: a Sorcerer was turned up, choose trump") : who + "choose trump…", Phase.Bidding => who + (mine ? "how many tricks?" : "bid…"),
                Phase.AdjustBids => who + (mine ? "change another player's bid?" : "decide on the double-edged sword…"), _ => who + (mine ? "play a card" : "play…"),
            }, 24, ink, 46);
            if (g.Phase == Phase.Playing && g.Table.Count > 0) Follow(f);
            if (Waits(turn) is { } away) { f.Break(); Say(f, away, 17, Muted); }
            if (Idle(turn) is { } late) Press(f, "instead", "Let a bot play", () => net!.Send(Wire.BotFor(late.Id)), size: 18, move: false);
            if (Replaced) { f.Break(); Say(f, "You were away, so a bot is playing for you.", 18, Crimson, 46); Press(f, "back", "I'm back", () => net!.Send(Wire.Back()), Desktop.Look.Gold, move: false); f.Break(); }
            if (g.Phase == Phase.ChooseTrump && mine) {
                f.Break();
                foreach (var s in g.Config.Deck.Suits) {
                    var tint = Art.Of(s);
                    float w = d.Width(tint.Name, 20) + 66;
                    Press(f, $"suit:{s}", tint.Name, () => Mine(new Move.ChooseTrump(s)), Desktop.Look.Paper, w: w, inside: (b, _) => { d.Icon(s, b.X + 22, b.Cy, 22); d.Text(tint.Name, b.X + 42, b.Cy, 20, tint.Dark); });
                }
            }
            if (g.Phase == Phase.Bidding && mine) Bidding(f);
            if (g.Phase == Phase.AdjustBids) Sword(f, mine);
            if (g.Phase == Phase.Bidding && v.HiddenCount > 0) { f.Break(); Say(f, $"Half-blind: {(v.HiddenCount == 1 ? "1 of your cards stays" : $"{v.HiddenCount} of your cards stay")} face down until every bid is in.", 17, Muted); }
            if (g.Phase == Phase.Playing && g.HandFrom is { } from) { f.Break(); Say(f, $"Chaos: you're playing {Whose(from[me])} cards, for that bid of {v.PlayBids[me]}.", 17, "#8a4a12"); }
        } else return null;
        if (error is not null) { f.Break(); Say(f, error, 18, Red); }

        bool cards = trick.Count > 0;
        float most = (cards ? l.WordsW : l.WordsWide) - 40, cx = d.W / 2;
        var (fw, fh) = f.Size(most);
        // They grow upwards, but never onto the bar at the top (and the trump card that hangs from it): what is left goes down.
        float left = cx - fw / 2 - 20, top = fight is not null ? 152 : left < chipCard.R + 6 ? 92 : 72;
        var b = new Box(left, Math.Max(top, l.WordsY - fh - 14), fw + 40, fh + 8);
        wordsTop = b.Y;
        Parts.Add(("words", b));
        return () => { d.Sheet(b, mine && !Holding ? Paper : "#e4d3a8", 3, 4); f.Draw(cx, b.Y + 4, most); if (bidsY is { } y) Hint(cx, y); };
    }

    /// <summary>Which colour this trick must follow, or that anything goes.</summary>
    void Follow(Flow f) {
        var led = Rules.Led(g.Table, g.Config.ColourAfterWizard);
        bool free = led is null && !g.Config.ColourAfterWizard && g.Table.Any(p => p.Card.Kind == Kind.Wizard);
        if (led is { } s) {
            var tint = Art.Of(s);
            float w = d.Width("Follow ", 18) + d.Width(tint.Name, 18) + 48;
            f.Add(w, 38, (x, y) => {
                d.Sheet(new(x, y, w, 36), "#f3e6c4", 2, 0, WoodDark);
                float at = x + 11 + d.Text("Follow ", x + 11, y + 18, 18, WoodDark);
                d.Icon(s, at + 8, y + 18, 16);
                d.Text(tint.Name, at + 21, y + 18, 18, tint.Dark);
            });
        } else Say(f, free ? Theme.Say("Sorcerer led: play any card") : "No colour yet: the first coloured card sets it", 17, Muted, 46);
    }

    /// <summary>The bids are grey until the side bet has its number. The reason lies over them, so that nothing moves.</summary>
    float? bidsY;
    void Hint(float cx, float y) {
        const string why = "Your side bet needs a number";
        float w = d.Width(why, 18) + 28;
        d.Sheet(new(cx - w / 2, y - 17, w, 34), Light, 2, 0, Plum);
        d.Text(why, cx, y, 18, Plum, .5f);
    }

    void Bidding(Flow f) {
        bool sides = v.Has(Mods.SideBets), locked = now - roundAt < DealMs || Sending;
        if (sides) {
            f.Break();
            Say(f, "Side bet (secret):", 17, Muted, 40);
            Press(f, "side:none", "No bet", () => { bet = null; betOn = null; }, betOn is null ? Desktop.Look.Gold : Desktop.Look.Paper, h: 40, size: 17, move: false);
            for (int k = 1; k < g.Seats; k++) {
                int s = (me + k) % g.Seats;
                Press(f, $"side:{s}", NameOf(s), () => { betOn = s; bet = null; }, betOn == s ? Desktop.Look.Gold : Desktop.Look.Paper, h: 40, size: 17, move: false);
            }
            if (betOn is { } on) {
                f.Break();
                f.Together();
                Say(f, $"{NameOf(on)} wins", 18, Ink, 40);
                for (int t = 0; t <= g.Cards; t++) { int n = t; Press(f, $"tricks:{t}", $"{t}", () => bet = new(on, n), bet?.Tricks == t ? Desktop.Look.Gold : Desktop.Look.Paper, w: 40, h: 40, size: 18, move: false); }
            }
            f.Break();
        }
        f.Together();
        if (sides) f.Add(d.Width("Your bid", 18), 46, (x, y) => { d.Text("Your bid", x, y + 23, 18, Ink); if (betOn is not null && bet is null && tutor is null) bidsY = y + 23; });
        int? never = Bot.Forbidden(v);
        for (int b = 0; b <= g.Cards; b++) {
            int n = b;
            Press(f, $"bid:{b}", $"{b}", () => Mine(new Move.Bid(n, bet)), on: b != never && !locked && (betOn is null || bet is not null), w: g.Cards > 14 ? 42 : 48, h: 47, size: 24);
        }
        if (never is >= 0 && never <= g.Cards) { f.Break(); Say(f, $"{never} is not allowed: the bids may not add up to {g.Cards}.", 16, Muted); }
    }

    void Sword(Flow f, bool mine) {
        f.Break();
        if (g.Changes.Count > 0) {
            foreach (var c in g.Changes) { Say(f, $"{You(c.By)} gave {(c.Target == me ? "you" : NameOf(c.Target))} {Words.Signed(c.Delta)} (own bid {Words.Signed(2 * c.Delta)})", 16, Crimson); f.Break(); }
        }
        if (!mine && tutor is not null) return; // the Jester explains it
        if (!mine) { Say(f, "Each player may change one bid or decline, last bidder first.", 16, Muted); return; }
        int own = g.Bids[me]!.Value;
        if (tutor is null) Say(f, $"Change one bid by any amount: yours moves twice as far. Your bid: {own}.", 16, Muted);
        f.Break();
        int[] Deltas(int s) => [.. Enumerable.Range(-g.Cards, 2 * g.Cards + 1).Where(x => v.AdjustProblem(s, x) is null)];
        for (int k = 1; k < g.Seats; k++) {
            int s = (me + k) % g.Seats;
            Press(f, $"sword:{s}", $"{NameOf(s)} ({g.Bids[s]})", () => swordAt = s, swordAt == s ? Desktop.Look.Gold : Desktop.Look.Paper, Deltas(s).Length > 0, h: 40, size: 17);
        }
        Press(f, "sword:none", "Decline", () => Mine(new Move.SkipAdjust()), h: 40, size: 17);
        if (swordAt is not { } at) return;
        f.Break();
        foreach (int x in Deltas(at)) {
            var label = $"{Words.Signed(x)}: {NameOf(at)} {g.Bids[at] + x}, you {own + 2 * x}";
            Press(f, $"by:{x}", label, () => Mine(new Move.Adjust(at, x)), h: 40, size: 16);
        }
    }

    // ---- the bar at the top ---------------------------------------------------------------------------
    Box chipCard;
    /// <summary>For the test robot: the big parts of this picture. Each has its own place, and they all lie in the window.</summary>
    public readonly List<(string Id, Box B)> Parts = [];
    void TopBar() {
        const float mid = 46;
        var text = tutor?.Label ?? $"Round {g.Round} / {g.Config.Rounds}";
        float x = 27, w = d.Width(text, 24) + 24;
        d.Sheet(new(x, 27, w, 38), Light, 3, 4);
        d.Text(text, x + 12, mid, 24, Ink);
        Parts.Add(("round", new(x, 27, w, 38)));
        x += w + 14;
        x = Trump(x) + 12;
        float from = x;
        x = BidMeter(x) + 12;
        Parts.Add(("bids", new(from, 28, x - 12 - from, 36)));
        Point(tutor?.Shows("bids") == true, new Box(from, 28, x - 12 - from, 36).Grow(-3));
        // On the right: scoreboard, rules, menu.
        var menuBox = new Box(d.W - 28 - 104, 26, 104, 40);
        var rules = new Box(menuBox.X - 108, 26, 100, 40);
        var cup = new Box(rules.X - 108, 26, 44, 40);
        if (tutor is not Watch) { // an example has buttons of its own there
            if (ui.Button("menu", menuBox, "", inside: (b, c) => { d.Put("icon/menu", new(b.X + 13, b.Cy - 10, 20, 20), 1, c); d.Text("Menu", b.X + 43, b.Cy, 18, c); })) then = () => Open(Menu.Main);
            d.Sheet(rules, ui.Hover("rules") ? "#fff6dd" : Light, 3, 4);
            d.Text("? Rules", rules.Cx, rules.Cy, 20, Ink, .5f);
            ui.Mark("rules", rules);
            Opens("rules", rules, AllRules());
            app.Speaker(new(rules.X - 56, 26, 44, 40));
            if (tutor is null && ui.Button("scores", cup, "", inside: (b, c) => d.Put("icon/cup", Box.Mid(b.Cx, b.Cy, 24, 24), 1, c))) then = () => Open(Menu.Scores);
        }
        float room = tutor is null ? cup.X - 12 : tutor is Watch ? d.W - 38 - Watch.Tools : cup.R, teams = g.InTeams ? Teams(room) : room;
        Point(tutor?.Shows("teams") == true, new(teams, 30, room - teams, 32));
        if (g.InTeams) Parts.Add(("teams", new(teams, 27, room - teams, 38)));
        // The special rules in play, as many as there is room for; the last chip then holds the rest.
        float end = teams - 8;
        Badge[] all = [.. fight?.Badges ?? deal?.Badges ?? [], .. Words.Badges(v)];
        float Chip(Badge b) => d.Width(b.Label.ToUpperInvariant(), 13, Face.Bold, .8f) + 18;
        for (int i = 0; i < all.Length; i++) {
            var b = all[i];
            if (x + Chip(b) + (i < all.Length - 1 ? 50 : 0) > end) b = new($"+{all.Length - i}", [.. all[i..].SelectMany(q => q.Tips)]);
            var box = new Box(x, mid - 14, Chip(b), 28);
            d.Sheet(box, ui.Hover($"badge:{b.Label}") ? PlumOver : Plum, 2, 0);
            d.Text(b.Label.ToUpperInvariant(), x + 9, mid, 13, Gold, 0, Face.Bold, .8f);
            Opens($"badge:{b.Label}", box, b.Tips);
            Parts.Add(($"badge:{b.Label}", box));
            Point(tutor?.Shows("mode") == true, box);
            if (b.Label.StartsWith('+')) break;
            x = box.R + 6;
        }
    }
    Tip[] AllRules() => Words.Rules(v, fight?.Tips ?? deal?.Tips ?? []);

    float Trump(float x) {
        var t = g.Trump;
        bool hidden = Revealing && now < revealEnd - 40;
        var name = t.Suit is { } s ? Words.SuitName(s) : t.LeadColour ? "Lead colour" : "No trump";
        float label = d.Width("TRUMP", 11, Face.Small, 1.1f), w = 10 + label + 8 + (t.Card is null ? 0 : 52) + (t.Suit is null ? 0 : 24) + d.Width(name, 18) + 14;
        var b = new Box(x, 25, w, 42);
        chipCard = new(x + 18 + label, 22, 46, 65);
        if (hidden) return b.R;
        float glow = app.Calm ? 0 : 1 - (float)Math.Clamp((now - revealEnd) / 700, 0, 1);
        if (glow > 0 && revealed >= 0) d.Glow(b.Cx, b.Cy, b.W * .8f, 70, Gold.At(glow * .9));
        d.Sheet(b, Light, 2, 2);
        d.Text("TRUMP", x + 10, b.Cy, 11, Muted, 0, Face.Small, 1.1f);
        float at = x + 18 + label;
        if (t.Card is { } c) { d.Card(c, chipCard.Cx, chipCard.Cy, 46 / CardW, drop: 8); at += 54; }
        if (t.Suit is { } q) { d.Icon(q, at + 9, b.Cy, 18); at += 24; }
        d.Text(name, at, b.Cy, 18, t.Suit is { } z ? Art.Of(z).Dark : Ink);
        Point(tutor?.Shows("trump") == true, b);
        var why = road is not null && t.Suit is not null && !(t.Card is { IsNumber: true } up && up.Suit == t.Suit) ? RoadTrump() : t.Card?.Kind == Kind.Wizard ? t.Suit is null ? "A Sorcerer was turned up." : "A Sorcerer was turned up, and the dealer chose." : t.Card?.Kind == Kind.Jester ? "A Jester was turned up." : t.Card is null ? "The last round: no card was turned up." : $"{Art.FullName(t.Card.Value)}, was turned up.";
        Opens("trump", b, [new($"Trump: {name}", why, t.Suit is not null ? $"{name} beats every other colour." : t.LeadColour ? "In every trick the colour that is led is the one to beat." : "The highest card of the colour that is led wins.")]);
        return b.R;
    }
    /// <summary>The sum of the bids against the cards in hand: under, somebody gets tricks nobody wants; over, there is a fight for them.</summary>
    float BidMeter(float x) {
        int[] bids = [.. g.Bids.OfType<int>()];
        int sum = bids.Sum(), diff = sum - g.Cards;
        var verdict = bids.Length == 0 ? "no bids" : diff == 0 ? "even" : diff < 0 ? $"{-diff} under" : $"{diff} over";
        Color back = bids.Length == 0 ? Light : diff == 0 ? "#f6e3a6" : diff < 0 ? "#dbe6f2" : "#f4d3c8", ink = bids.Length == 0 || diff == 0 ? Muted : diff < 0 ? Blue : Red;
        var text = $"Bids {sum} · Cards {g.Cards} · ";
        float tw = d.Width(text, 18), w = tw + d.Width(verdict, 18) + 24;
        d.Sheet(new(x, 28, w, 36), back, 2, 0);
        d.Text(text, x + 12, 46, 18, Ink);
        d.Text(verdict, x + 12 + tw, 46, 18, ink);
        return x + w;
    }
    float Teams(float right) {
        var scores = g.TeamScores!;
        // Four teams and more stand in two rows, or they would lie on the bids.
        int rows = scores.Length > 3 ? 2 : 1, cols = (scores.Length + rows - 1) / rows;
        float size = rows == 1 ? 18 : 15, high = rows == 1 ? 32 : 19;
        for (int c = cols - 1; c >= 0; c--) {
            string Text(int t) => $"{Words.Teams[t].Name} {scores[t]}";
            int[] here = [.. Enumerable.Range(0, rows).Select(r => c + r * cols).Where(t => t < scores.Length)];
            float w = here.Max(t => d.Width(Text(t), size)) + (rows == 1 ? 20 : 14);
            right -= w + 5;
            foreach (int t in here) {
                var b = new Box(right, rows == 1 ? 30 : 26 + t / cols * 21, w, high);
                d.Sheet(b, Words.Teams[t].Colour, 2, 0);
                d.Text(Text(t), b.X + (rows == 1 ? 10 : 7), b.Cy, size, White);
            }
        }
        return right;
    }

    // ---- rules at hand --------------------------------------------------------------------------------
    /// <summary>Hovering over this shows its rules; a click keeps them open.</summary>
    void Opens(string id, Box b, Tip[] tips) {
        if (ui.Hit(id, b)) { bool same = pinned && tip?.Id == id; (pinned, tip) = (!same, same ? null : (id, tips, b.Cx, b.B + 10)); return; }
        if (!pinned && ui.Hover(id)) tip = (id, tips, b.Cx, b.B + 10);
        else if (!pinned && tip?.Id == id) tip = null;
    }
    void Popup() {
        if (tip is not { } t) return;
        if (pinned && ui.Clicked && !ui.Hover(t.Id)) { (pinned, tip) = (false, null); return; }
        // In one column, in two, or in three; a long list (what you carry on the Road) may go on in the next one.
        float room = d.H - t.Y - 60, col = 440, size = 17, high = 0;
        int cols = 1;
        List<(string? Title, string[] Points, float H)> bits = [];
        foreach (var (n, w0, s0) in ((int, float, float)[])[(1, 440, 17), (2, 440, 17), (3, 405, 17), (3, 405, 15.5f), (3, 405, 14)]) {
            (cols, col, size) = (n, w0, s0);
            float Tall(string p) => d.Height(Theme.Say(p), size, col - 22, 1.25f) + 4;
            bits = [.. t.Tips.SelectMany(x => x.Points.Length > 6 ? x.Points.Select((p, i) => (i == 0 ? x.Title : null, (string[])[p], (i == 0 ? 26 : 0) + Tall(p) + (i == x.Points.Length - 1 ? 10 : 0))) : [((string?)x.Title, x.Points, 26 + x.Points.Sum(Tall) + 10)])];
            float whole = bits.Sum(b => b.H);
            for (high = Math.Max(whole / cols, bits.Max(b => b.H)); Fill(null) > cols; high += 6) { }
            if (high <= room) break;
        }
        float w = cols * col + (cols + 1) * 20, left = Math.Clamp(t.Cx - w / 2, 24, d.W - w - 24);
        var all = new Box(left, t.Y, w, high + 24);
        d.Sheet(all, Light, 3, 4);
        ui.Covered(all);
        Fill((i, y, bit) => {
            float x = left + 20 + i * (col + 20);
            y += t.Y + 14;
            if (bit.Title is not null) { d.Text(bit.Title, x, y + 11, 20, Crimson); y += 26; }
            foreach (var p in bit.Points) { d.Fill(x + 7, y + 8, 5, 5, Ink); y += d.Para(Theme.Say(p), x + 22, y, col - 22, size, Ink, 1.25f) + 4; }
        });
        // One after the other, down to `high` and on in the next column; how many columns that takes.
        int Fill(Action<int, float, (string? Title, string[] Points, float H)>? draw) {
            int c = 0;
            float y = 0;
            foreach (var bit in bits) {
                if (y > 0 && y + bit.H > high + .5f) (c, y) = (c + 1, 0);
                draw?.Invoke(c, y, bit);
                y += bit.H;
            }
            return c + 1;
        }
    }

    // ---- results --------------------------------------------------------------------------------------
    /// <summary>Where the sign over the results stands: what a boss says makes room for it.</summary>
    public Box Ribbon { get; private set; }
    void Summary() {
        var last = g.History[^1];
        bool over = Over;
        if (road is { Betting: true }) { Bet(); return; }
        var mine = BidVerdict(last);
        string head = mine is { } m ? m.Title : over ? fight is null ? "Game over" : fight.Won ? road is { Ended: true } ? "The end of the Road!" : "Victory!" : "Defeated" : $"Round {g.Round} complete";
        string sub = mine is { } q ? q.Sub : !over ? "Scores are in" : fight is not null ? $"{fight.Boss.Name} {(fight.Won ? "is beaten" : "wins this time")}{(fight.Tossed ? ", by the coin" : "")}" : Winner() + (g.Duel is null ? "" : ", after a coin toss");
        // The rows, best first, and their columns.
        int[] order = [.. Enumerable.Range(0, g.Seats).OrderByDescending(s => last.Totals[s]).ThenByDescending(s => s == g.Winner)];
        var cols = new List<(string Head, Func<int, (string Text, Color C, string? Small)> Cell)> { ("Player", s => (NameOf(s), Ink, null)) };
        Color Tone(int n) => n >= 0 ? Green : Red;
        if (last.Chaos is { } chaos) {
            var from = last.HandFrom!;
            cols.Add(("Own bid", s => { int h = Array.IndexOf(from, s); int was = last.OriginalBids?[s] ?? last.Bids[s]; return (Words.Signed(chaos[s].AsBidder), Tone(chaos[s].AsBidder), $"bid {last.Bids[s]}{(was != last.Bids[s] ? $" (was {was})" : "")}, {(h == me ? "you" : NameOf(h))} won {last.Won[h]}"); }));
            cols.Add(("Hand played", s => (Words.Signed(chaos[s].AsHolder), Tone(chaos[s].AsHolder), $"{Whose(from[s])} bid {last.Bids[from[s]]}, won {last.Won[s]}")));
        } else {
            cols.Add(("Bid", s => (last.Bids[s] + (last.OriginalBids is { } o && o[s] != last.Bids[s] ? $" (was {o[s]})" : ""), Ink, null)));
            cols.Add(("Won", s => ($"{last.Won[s]}", Ink, null)));
        }
        if (last.SideBets is { } bets) cols.Add(("Side bet", s => bets[s] is { } x ? ($"{(x.Bet.Target == me ? "you" : NameOf(x.Bet.Target))} {x.Bet.Tricks}: {Words.Signed(x.Points)}", Tone(x.Points), null) : ("–", Muted, null)));
        cols.Add(("Points", s => (Words.Signed(last.Delta[s]), Tone(last.Delta[s]), null)));
        cols.Add(("Total", s => ($"{last.Totals[s]}", Ink, null)));
        float[] wide = [.. cols.Select(c => 26 + Math.Max(d.Width(c.Head, 20), order.Max(s => { var (t, _, small) = c.Cell(s); return Math.Max(d.Width(t, 20), small is null ? 0 : d.Width(small, 14)); })))];
        var notes = new List<string>();
        if (last.Wild is { } wild) notes.Add($"The Jester's wheel: {Words.Wheel(wild).Name}.{(wild == Wild.DoublePoints ? " All points counted twice." : "")}");
        float hit = road is not null ? RoadResult(null, 0, 0, 0) : fight is null ? 0 : 34, stars = road is null && over && fight is { Won: true } ? 44 : 0, w = Math.Max(road is { At.Run.Kit: var bag } && bag.Contains("coin") && bag.Contains("hourglass") ? 890 : 780, wide.Sum() + 80); // (room for three buttons side by side)
        float top = fight is null ? 78 : 152, bottom = tutor is null ? d.H - 24 : CoachEnd - 14;
        // Everything but the rows; those of a big table move together, so that the buttons below them stay in the window.
        float rest = 116 + 14 + 35 + notes.Count * 24 + hit + stars + (over ? deal?.EndRoom ?? 0 : 0) + (tutor is { Own: false } ? 0 : over && net is { Hosts: false } ? 100 : 66) + 24;
        rest += Extras(w - 60, bottom - top - 6 - rest - (last.Chaos is null ? 27 : 35) * order.Length); // (after chaos every row has two lines)
        // At the end of a fight on the Road there may be more to say than there is room for: then who had how many points can be read on the plates.
        if (road is not null && over && (bottom - top - 6 - rest) / order.Length < (last.Chaos is null ? 23 : 30)) { order = []; rest -= 35; }
        float row = Math.Min(last.Chaos is null ? g.Seats > 8 ? 28 : 33 : 40, (bottom - top - 6 - rest) / Math.Max(1, order.Length)), h = rest + order.Length * row;
        float y = top + Math.Max(6, (bottom - top - h) / 2);
        float pop = app.Calm ? 1 : (float)Math.Clamp((now - scoresAt) / 220, 0, 1);
        using var _ = d.With(pop);
        Parts.Add(("results", new(d.W / 2 - w / 2, y, w, h)));
        y += (1 - pop) * 30;
        var b = new Box(d.W / 2 - w / 2, y, w, h);
        d.Parchment(b);
        float rw = Math.Max(d.Width(head, 36), d.Width(sub, 20)) + 80;
        var ribbon = new Box(b.Cx - rw / 2, b.Y + 20, rw, 94);
        Ribbon = ribbon;
        d.Sign(ribbon, over && fight is not null ? fight.Won ? "#2f6b2f" : Crimson : mine is { Made: true } ? "#2f6b2f" : Wood);
        if (mine is { Made: true } && partied != g.Round && now - scoresAt > 160) { partied = g.Round; app.Particles.Party(ribbon); }
        d.Text(head, b.Cx, ribbon.Y + 36, 36, Cream, .5f);
        d.Text(sub, b.Cx, ribbon.Y + 68, 20, "#f7dc8c", .5f);
        y = ribbon.B + 18;
        float x0 = b.Cx - wide.Sum() / 2;
        for (int r = order.Length > 0 ? -1 : 0; r < order.Length; r++) {
            float x = x0, hh = r < 0 ? 35 : row, t = r < 0 || app.Calm ? 1 : (float)Math.Clamp((now - scoresAt - 150 - r * 90) / 220, 0, 1);
            using var __ = d.With(t);
            if (r >= 0 && order[r] == me) d.Fill(x0, y + 1, wide.Sum(), hh - 2, new(244, 197, 66, 60));
            for (int c = 0; c < cols.Count; c++) {
                float right = x + wide[c] - 13;
                if (r < 0) d.Text(cols[c].Head, c == 0 ? x + 13 : right, y + 17, 20, Ink, c == 0 ? 0 : 1);
                else {
                    var (text, tone, small) = cols[c].Cell(order[r]);
                    d.Text(text, c == 0 ? x + 13 : right, y + (small is null ? hh / 2 : hh * .35f), 20, tone, c == 0 ? 0 : 1);
                    if (small is not null) d.Text(small, right, y + hh * .75f, hh < 36 ? 13 : 14, Muted, 1);
                }
                x += wide[c];
            }
            y += hh;
            d.Fill(x0, y - 2, wide.Sum(), 2, r < 0 ? Ink : Edge);
        }
        y += 8;
        foreach (var n in notes) { d.Text(n, b.Cx, y + 10, 18, Muted, .5f); y += 24; }
        if (road is not null) { RoadResult(d, b.Cx, y, w - 60); y += hit; } else if (fight is not null) { fight.Damage(d, b.Cx, y + 14); y += hit; }
        if (stars > 0) { app.Stars(b.Cx, y + 18, fight!.Stars, 34, now - scoresAt - 500); y += stars; }
        y = Extras(b.Cx, y, w - 60);
        var f = new Flow { GapX = 12 };
        if (tutor is not null) {
            if (!tutor.Own) return;
            Press(f, "finish", "Finish the tutorial", tutor.Finish, Desktop.Look.Gold);
            Press(f, "retry", "Try it again", again);
        } else if (net is not null) Next(f);
        else if (road is not null) RoadNext(f, over);
        else if (!over) Press(f, "next", $"Next round: deal {Words.Count(g.Config.CardsIn(g.Round + 1), "card")}", () => Take(fight is null ? Dealt() : Battle.Next(fight.Boss, g)), Desktop.Look.Gold);
        else if (deal is not null) deal.Ends(f, (text, size, c, high) => Say(f, text, size, c, high), (id, label, go, gold, w) => Press(f, id, label, go, gold ? Desktop.Look.Gold : Desktop.Look.Wood, w: w));
        else if (fight is null) {
            Press(f, "again", "Play again", again, Desktop.Look.Gold);
            Press(f, "sheet", "All rounds", () => Open(Menu.Scores));
            Press(f, "settings", "Change settings", () => app.Go(new FreePlay(app)));
            Press(f, "home", "Main menu", app.Home);
        } else fight.Ends(app, (id, label, go, gold) => Press(f, id, label, go, gold ? Desktop.Look.Gold : Desktop.Look.Wood), again);
        f.Draw(b.Cx, y + 10, w - 60);
    }
    string Winner() => g.WinningTeam is { } t ? $"Team {Words.Teams[t].Name} ({string.Join(" & ", g.Players.Where((_, s) => g.TeamOf(s) == t).Select(p => p.Name))}) wins with {g.TeamScores![t]} points" : $"{(g.Winner == me ? "You win" : $"{NameOf(g.Winner!.Value)} wins")} with {g.Scores[g.Winner!.Value]} points";

    // ---- a tie: the coin (cointoss.tsx) -----------------------------------------------------------------
    /// <summary>The scores of the last round can be read this long before the coin comes; and how long everybody can see how it fell.</summary>
    const int ScoresMs = 1500, FellMs = 1500, StillMs = 700;
    readonly Coin coin;
    /// <summary>How many tosses this table has seen. The rules may be further: what comes after a toss waits until the coin lies.</summary>
    int tosses;
    /// <summary>Since when there is a tie, since when the coin waits, and when it was tossed; how far that was in the frame before.</summary>
    double tieAt = -1, waitsAt, tossAt = -1, tossed;
    Fall fall;
    bool Tossing => g.Duel is { } t && (fight?.Drawn ?? true) && road is not { Betting: true } && (t.Winner is null || tosses < t.Tosses.Length);
    /// <summary>No coin is left to fall.</summary>
    public bool Decided => !Tossing;
    void Toss() {
        var duel = g.Duel!;
        if (tieAt < 0) (tieAt, waitsAt) = (now, now + ScoresMs);
        if (now < tieAt + ScoresMs) return;
        Toss? made = tosses < duel.Tosses.Length ? duel.Tosses[tosses] : null;
        if (made is { } thrown && tossAt < 0) (tossAt, tossed, fall) = (now, -1, new(thrown.Result, (thrown.Callers.Length * 7 + tosses * 3 + g.Round) % 4, Coin.Waited(now - waitsAt) % (2 * Math.PI)));
        // A click, Space or Enter: the show is over.
        double down = app.Calm ? StillMs : fall.Fallen, at = made is null ? now - waitsAt : now - tossAt;
        if (made is not null && at < down && (ui.Clicked || ui.Active && (ui.Pressed(Key.Space) || ui.Pressed(Key.Enter)))) { tossAt = now - down; (at, tossed) = (down, down - 1); }
        bool fell = made is not null && at >= down, last = made is not null && tosses == duel.Tosses.Length - 1 && duel.Winner is not null;
        bool Past(double ms) => tossed < ms && at >= ms;
        if (made is not null) {
            if (!app.Calm && !fell) {
                if (Past(90)) app.Sound.Play("coin-up");
                if (Past(fall.Lands)) app.Sound.Play("coin-land");
                if (Past(fall.Lands + fall.Hop)) app.Sound.Play("coin-land", 0, .4);
                foreach (double click in fall.Clicks) if (Past(click)) app.Sound.Play("coin-click", 0, .35 + .65 * (click - fall.Lands) / (fall.Hangs - fall.Lands));
            }
            if (Past(down)) { app.Sound.Play("coin-fell", 0, .8); app.Sound.Play(last && made.Value.Left.Contains(me) ? "round-good" : "chip", 120); }
            tossed = at;
            if (at >= down + FellMs) {
                (tosses, tossAt, waitsAt) = (tosses + 1, -1, now);
                if (Decided) { app.Sound.Play(fight is { Won: false } ? "round-bad" : "game-over"); Summary(); return; }
            }
        }

        // The stage: the coin in the middle, everybody on one side of it.
        float top = fight is null ? 66 : 152;
        var b = new Box(18, top, d.W - 36, d.H - 18 - top);
        Parts.Add(("coin", b));
        d.Fill(b, new Color(18, 12, 24, 244));
        float cell = Math.Max(1, MathF.Round(Math.Min(5, Math.Min(b.H * .33f, b.W * .27f) / Coin.Across) * d.K) / d.K), ground = b.B - 112 - 22 * cell;
        d.Clip(b);
        d.Glow(b.Cx, ground - 20 * cell, b.W * .5f, b.H * .62f, new Color(74, 49, 66, 200));
        // Three teams or more: the lot has put some of them together, so everybody carries the sign of theirs.
        bool signs = g.InTeams && duel.Players.Select(g.TeamOf).Distinct().Count() > 2;
        int score = g.InTeams ? g.TeamScores![g.TeamOf(duel.Players[0])] : g.Scores[duel.Players[0]];
        d.Text(fight is not null ? "A draw! The coin decides" : $"Tie for first: {score} points each", b.Cx, b.Y + 34, 32, Cream, .5f);
        var up = made is null ? null : fell ? made.Value.Result : app.Calm ? null : fall.Up(at);
        var (callers, others) = made is { } t ? (t.Callers, t.Others) : (duel.Callers, duel.Others);
        float half = Math.Min(callers.Length > 3 || others.Length > 3 ? 400 : 300, b.W / 2 - 75 * cell - 24), away = 75 * cell + 12 + half / 2;
        Half(callers, made?.Call, b.Cx - away);
        Half(others, made is { } o ? o.Call == CoinSide.Crown ? CoinSide.Cap : CoinSide.Crown : null, b.Cx + away);
        if (made is null) coin.Show(b.Cx, ground, cell, null, app.Calm ? 0 : at); else coin.Show(b.Cx, ground, cell, app.Calm && !fell ? null : fall, app.Calm ? fell ? fall.Fallen + 5000 : 0 : at);
        d.Unclip();

        bool bot = Replaced && callers[0] == me; // it has your seat (D-156)
        string who = bot ? "A bot" : You(callers[0]), side = $"{made?.Result}";
        string Names(int[] seats) => string.Join(", ", seats.SkipLast(1).Select(You)) + (seats.Length > 1 ? " and " : "") + You(seats[^1]);
        string news = made is not { } m ? g.Turn == me && !bot ? "You call it: crown or cap?" : $"{who} calls the coin{(bot ? " for you" : "")}…"
            : !fell ? $"{who} {(bot ? "calls for you" : callers[0] == me ? "call" : "calls")}: {m.Call}!"
            : last ? $"{side}! {Names(m.Left)} {(m.Left.Length > 1 || m.Left[0] == me ? "win" : "wins")} the {(fight is null ? "game" : "battle")}."
            : $"{side}! {(m.Out.Length > 3 ? $"{m.Out.Length} players" : Names(m.Out))} {(m.Out.Length > 1 || m.Out[0] == me ? "are" : "is")} out.";
        d.Text(news, b.Cx, b.B - 92, d.Fit(news, b.W - 40, 23), Cream, .5f);
        if (made is null && g.Turn == me && !bot) {
            var f = new Flow { GapX = 14 };
            foreach (var one in (CoinSide[])[CoinSide.Crown, CoinSide.Cap]) Press(f, $"call:{one}", $"{one}", () => Mine(new Move.Call(one)), w: 156, h: 54, inside: (q, c) => { d.Put(Coin.Face(one), Box.Mid(q.X + 34, q.Cy, 40, 40)); d.Text($"{one}", q.X + 64, q.Cy, 22, c); });
            f.Draw(b.Cx, b.B - 66, 360);
        }

        void Half(int[] seats, CoinSide? face, float x) {
            if (signs) seats = [.. seats.OrderBy(g.TeamOf)];
            bool near = up is not null && face == up, lost = fell && !near;
            bool many = seats.Length > 3;
            float row = many ? 25 : 34, size = (many ? 20 : 27) + (near && fell ? 4 : 0), bottom = ground + 12 * cell;
            int rows = many ? (seats.Length + 1) / 2 : seats.Length;
            using (d.With(made is null || near ? 1 : lost ? .38f : .66f)) {
                float y = bottom - rows * row - 48;
                if (face is { } f) { d.Put(Coin.Face(f), Box.Mid(x, y, 56, 56)); d.Text($"{f}", x, y + 40, 17, Cream, .5f); }
                else { ui.Round(x, y, 28, "#8b7560"); ui.Round(x, y, 25, "#1c1320"); d.Text("?", x, y, 26, "#c8bb9b", .5f); }
                for (int i = 0; i < seats.Length; i++) {
                    float cx = many ? x + (i % 2 == 0 ? -half / 4 : half / 4) : x, cy = bottom - (rows - (many ? i / 2 : i)) * row + row / 2 + 8, room = many ? half / 2 - 8 : half;
                    var name = You(seats[i]);
                    float sign = signs ? size * 1.15f : 0, fit = d.Fit(name, room - sign, size);
                    if (signs) {
                        var team = Words.Teams[g.TeamOf(seats[i])];
                        var chip = new Box(cx - (d.Width(name, fit) + sign) / 2, cy - size * .42f, size * .9f, size * .84f);
                        d.Sheet(chip, team.Colour, 2, 0);
                        d.Text(team.Name, chip.Cx, chip.Cy, size * .6f, White, .5f);
                        cx += sign / 2;
                    }
                    d.Text(name, cx, cy, fit, near && fell ? Gold : Cream, .5f);
                    if (lost) d.Fill(cx - d.Width(name, fit) / 2, cy, d.Width(name, fit), 2, Cream);
                }
            }
        }
    }

    // ---- keys -----------------------------------------------------------------------------------------
    void Keys() {
        if (tutor is Watch w && !w.Over(Wanted())) return;
        if (!ui.Active) return;
        if (ui.Pressed(Key.Esc)) { if (pinned) (pinned, tip) = (false, null); else if (!ui.Pad) Open(Menu.Main); }
        if (ui.Pressed(Key.Start)) Open(Menu.Main);
        if (tutor is null && ui.Pressed(Cmd.Scores)) Open(Menu.Scores);
        if (ui.Pressed(Cmd.Keys)) Open(Menu.Keys);
        if (ui.Pressed(Cmd.Settings)) then = () => Set();
        if (road is not null && ui.Pressed(Cmd.Power) && PowerKey() is { } power) ui.Choose(power);
        if (MayAgain && ui.Pressed(Cmd.Again)) Open(AsksAgain ? Menu.Again : Menu.None, again);
        if (ui.Pressed(Cmd.Leave)) Leave();
        if (ui.Pressed(Cmd.Rules)) { if (pinned) (pinned, tip) = (false, null); else (pinned, tip) = (true, ("rules", AllRules(), d.W - 190, 76)); }
        // A number chooses a bid or a card, Space or Enter plays it. Two digits typed quickly are one number.
        for (char c = '0'; c <= '9'; c++) {
            if (!ui.Pressed(c) && !ui.Pressed(0x40000059 + (c == '0' ? 9 : c - '1'))) continue;
            string? Find(string n) => moves.FirstOrDefault(m => m == $"bid:{n}") ?? (moves.Count > 0 && !moves[0].StartsWith("bid:") && int.Parse(n) is var i && i >= 1 && i <= moves.Count ? moves[i - 1] : null);
            var both = now - digitAt < 900 ? digits + c : $"{c}";
            digits = Find(both) is not null ? both : $"{c}";
            digitAt = now;
            if (Find(digits) is { } id) ui.Choose(id);
        }
        if (moves.Count > 0) ui.First(moves[0], Results && g.Phase != Phase.Duel);
        ui.Quiet = moves.Count == 0;
    }

    // ---- the menu -------------------------------------------------------------------------------------
    void Open(Menu m, Action? instead = null) {
        (pinned, tip) = (false, null);
        if (m == Menu.None) instead?.Invoke(); else menu = m;
    }
    /// <summary>To the main menu, after a question while the game goes on; a lesson leads back to where it was started.</summary>
    void Leave() { if (tutor is null) Open(Over ? Menu.None : Menu.Leave, net is null ? app.Home : net.Leave); else tutor.Close(); }
    /// <summary>To the Settings, or to the keys there, and back to this table.</summary>
    void Set(bool keys = false) { (menu, pinned, tip) = (Menu.None, false, null); app.Go(new SettingsPage(app, this, Return, keys)); }
    void Menus() {
        if (menu == Menu.None) { if (deal is { Reading: true }) deal.Read(g); return; }
        using var _ = ui.Layer();
        var close = () => { menu = Menu.None; };
        var restart = tutor is not null ? "Start this lesson again" : deal is not null ? "Play again" : fight is null ? "New game" : road is not null ? "Start over" : "Restart battle";
        switch (menu) {
            case Menu.Main: {
                bool end = net is { Hosts: true } && !Over;
                var b = ui.Panel(430, MayAgain || end ? 428 : 374, "Menu");
                d.Text(title, b.Cx, b.Y + 2, 18, Muted, .5f);
                float y = b.Y + 24;
                bool Line(string id, string label, string key, Desktop.Look look = Desktop.Look.Wood) { y += 54; return ui.Button(id, new(b.X, y - 54, b.W, 44), label, look, key: key.Length > 0 ? key : null); }
                if (Line("resume", "Resume game", "Esc", Desktop.Look.Gold)) then = close;
                if (MayAgain && Line("again", restart, Shortcut.Cap(Cmd.Again))) then = () => Open(AsksAgain ? Menu.Again : Menu.None, again);
                if (end && Line("end", "End the game for everybody", "")) then = () => Open(Menu.End);
                if (Line("leave", net is not null ? "Leave room" : tutor is null ? "Main menu" : "Leave the lesson", Shortcut.Cap(Cmd.Leave))) then = Leave;
                d.Fill(b.X, y + 4, b.W, 2, Edge);
                y += 20;
                var tiles = new List<(string Id, string Icon, string Label, Action Go)> { ("settings", "icon/gear", "Settings", () => Set()) };
                if (tutor is null) tiles.Insert(0, ("guide", "?", "How to play", (Action)(() => { menu = Menu.None; app.Go(new Guide(app, Return, Guide.Glance)); })));
                float w = (b.W - 8 * (tiles.Count - 1)) / tiles.Count;
                for (int i = 0; i < tiles.Count; i++) {
                    var (id, icon, label, go) = tiles[i];
                    if (ui.Button(id, new(b.X + i * (w + 8), y, w, 76), "", Desktop.Look.Paper, inside: (q, _) => { if (icon == "?") d.Text(icon, q.Cx, q.Y + 27, 34, Ink, .5f); else SettingsPage.Gear(d, q.Cx, q.Y + 26, Ink); d.Text(label, q.Cx, q.B - 18, d.Fit(label, q.W - 14, 17), Ink, .5f); })) then = go;
                }
                app.CalmSwitch(b.X, y + 104);
                ui.First("resume");
                if (ui.Shut()) then = close;
                if (MayAgain && ui.Pressed(Cmd.Again)) then = () => Open(AsksAgain ? Menu.Again : Menu.None, again);
                if (ui.Pressed(Cmd.Leave)) then = Leave;
                if (tutor is null && ui.Pressed(Cmd.Scores)) then = () => Open(Menu.Scores);
                if (ui.Pressed(Cmd.Keys)) then = () => Open(Menu.Keys);
                if (ui.Pressed(Cmd.Settings)) then = () => Set();
                break;
            }
            case Menu.Scores: Sheet(close); break;
            case Menu.Keys: app.KeyList(MayAgain ? restart : null, close, tutor is not null, () => Set(true)); break;
            case Menu.Again when tutor is not null: app.Ask("Start this lesson again?", "The same cards from the beginning.", restart, Cmd.Again, again, close); break;
            case Menu.Again: app.Ask(road is not null ? "Start the Road over?" : deal is not null ? "Start this deal again?" : fight is null ? "Start a new game?" : "Restart this battle?", road is not null ? road.Ending : deal is not null ? DailyDeal.AgainText : fight is null ? "Same players and the same rules, freshly shuffled. This game's scores are lost." : $"You start again from round 1 against {fight.Boss.Name}, with full life and fresh cards. It doesn't count as a loss.", restart, Cmd.Again, again, close); break;
            case Menu.End: app.Ask("End the game for everybody?", "All go back to the lobby. This game's scores are lost.", "End it", 'e', () => net!.Send(Wire.BackToLobby()), close); break;
            case Menu.Leave when net is not null: app.Ask("Leave the room?", "A bot plays your seat until you join again with the same name and room code.", "Leave", Cmd.Leave, net.Leave, close); break;
            case Menu.Leave: app.Ask("Leave to the main menu?", road is not null ? "Your run is kept. Next time it goes on right here." : deal is not null ? deal.LeaveText : fight is null ? "This game against the bots ends and can't be continued." : "This battle ends and can't be continued.", "Leave", Cmd.Leave, app.Home, close); break;
        }
    }

    /// <summary>Every finished round (scores.tsx, D-103): the rounds across the top, the players at the side with the best first. A cell: the total, then bid and tricks and the points of that round.</summary>
    void Sheet(Action close) {
        var rounds = g.History;
        int n = g.Seats;
        const float head = 40;
        float first = g.Players.Max(p => d.Width(p.Name, 19)) + 26, col = rounds.Count == 0 ? 0 : Math.Clamp((d.W - 150 - first) / rounds.Count, 50, 92);
        // Many rounds: narrow cells, in three lines if there is room for them.
        bool narrow = col < 74, three = narrow && n <= 8;
        float row = three ? 56 : n > 10 ? 38 : 46, w = Math.Max(620, first + col * rounds.Count + 80), h = rounds.Count == 0 ? 230 : 190 + head + n * row;
        var b = ui.Panel(w, h, "Scoreboard");
        float y = b.Y + 4, x0 = b.Cx - (first + col * rounds.Count) / 2;
        if (rounds.Count == 0) d.Para("No round has finished yet. The scores of every round appear here.", b.X, y + 12, b.W, 20, Muted, 1.2f, .5f);
        else {
            var t = new Box(x0, y, first + col * rounds.Count, head + n * row);
            var last = rounds[^1];
            d.Fill(t.Grow(3), Ink); d.Fill(t, Light);
            d.Fill(t.R - col, t.Y, col, t.H, new(244, 197, 66, 50));
            d.Text("Round", x0 + 12, y + head / 2, 18, Ink);
            for (int k = 0; k < rounds.Count; k++) {
                float right = x0 + first + col * (k + 1) - 11;
                if (rounds[k].Trump is { } suit) d.Icon(suit, right - 8, y + head / 2, 16);
                d.Text($"{rounds[k].Round}", rounds[k].Trump is null ? right : right - 21, y + head / 2, 18, k == rounds.Count - 1 ? Ink : Muted, 1);
            }
            y += head;
            foreach (int s in Enumerable.Range(0, n).OrderByDescending(s => last.Totals[s]).ThenBy(Order)) {
                if (s == me) d.Fill(x0, y, t.W, row, new(244, 197, 66, 60));
                d.Fill(x0, y - 2, t.W, 2, y == t.Y + head ? Ink : Edge);
                d.Text(NameOf(s), x0 + 12, y + row / 2 - 1, 19, Ink);
                for (int k = 0; k < rounds.Count; k++) {
                    var r = rounds[k];
                    float right = x0 + first + col * (k + 1) - 11;
                    bool now = k == rounds.Count - 1;
                    var points = Words.Signed(r.Delta[s]);
                    Color tone = r.Delta[s] >= 0 ? Green : Red;
                    d.Text($"{r.Totals[s]}", right, y + (three ? 13 : row * .32f), now ? 21 : 18, Ink, 1);
                    float pw = d.Text(points, right, three ? y + 45 : y + row * .72f, 14, tone, 1);
                    if (three) d.Text($"{r.Bids[s]}/{r.Won[s]}", right, y + 30, 14, Muted, 1); else if (!narrow) d.Text($"{r.Bids[s]}/{r.Won[s]}", right - pw - 6, y + row * .72f, 14, Muted, 1);
                }
                y += row;
            }
            d.Fill(x0 + first - 2, t.Y, 2, t.H, Ink);
            d.Text($"Best first. In each round: the total, then {(narrow && !three ? "" : "bid / won and ")}the points.", b.Cx, y + 20, 17, Muted, .5f);
        }
        if (ui.Button("resume", Box.Mid(b.Cx, b.B - 12, 180, 44), Over ? "Back" : "Resume game", Desktop.Look.Gold)) then = close;
        ui.First("resume");
        if (ui.Shut() || ui.Pressed(Cmd.Scores)) then = close;
    }
}
