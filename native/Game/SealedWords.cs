// The table of Sealed Fate, second part: the words in the middle and what you can do there, the bar at the top, the rules at
// hand, the results, the scoreboard, keys and menu.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed partial class SealedTable {
    // ---- the middle -----------------------------------------------------------------------------------
    float wordsTop = 300;
    /// <summary>The seal that went back for the last trick, or the black one that was taken; null: neither.</summary>
    int? Gave() {
        if (done is not { } f || before is null || v.Phase == SealedPhase.GiveBack) return null;
        var (a, b) = (before.Seals[f.Winner], v.Seals[f.Winner]);
        if (b.Black > a.Black) return Black;
        for (int c = 0; c < 5; c++) if (b.Colours[c] < a.Colours[c]) return c;
        return b.White < a.White ? White : null;
    }
    void Say(Flow f, string text, float size, Color c, float h = 0) => f.Add(d.Width(text, size), h > 0 ? h : size * 1.25f, (x, y) => d.Text(text, x, y + (h > 0 ? h : size * 1.25f) / 2, size, c));
    void Press(Flow f, string id, string label, Action go, Desktop.Look look = Desktop.Look.Wood, bool on = true, float w = 0, float h = 46, float size = 20, Action<Box, Color>? inside = null) {
        if (on) moves.Add(id);
        w = w > 0 ? w : ui.Wide(label, size);
        f.Add(w, h, (x, y) => { if (ui.Button(id, new(x, y, w, h - 4), label, look, on, size, inside: inside)) then = go; Point(goal == id, new Box(x, y, w, h - 4).Grow(-3)); });
    }

    void Panel(double ms) {
        bool choosing = v.Phase == SealedPhase.GiveBack && Said, asks = myMove && v.Phase == SealedPhase.Predict;
        wheel.Update(v.Seats, v.Turn, (Holding && !choosing) || herald is not null || now - roundAt < DealMs, now, app.Calm);
        if (Announcing) return;
        var f = new Flow();
        if (tutor is not null) { } // the Jester says it
        else if (Holding && !choosing) {
            // Who won it is said once everybody has seen the last card.
            if (!Said) Say(f, "The trick goes to…", 24, Muted, 46);
            else {
                bool mine = done!.Winner == me;
                Say(f, mine ? "You win the trick" : $"{NameOf(done.Winner)} wins the trick", 24, Crimson, 46);
                if (Gave() is { } seal) {
                    Say(f, seal == Black ? $"and {(mine ? "take" : "takes")} a black seal" : $"and {(mine ? "give" : "gives")} back", 18, Muted, 46);
                    f.Add(26, 46, (x, y) => Seal(d, seal, 1, x, y + 22, 26));
                } else if (v.Doomsayer == done.Winner) Say(f, "without a seal to give back", 18, Muted, 46);
            }
        } else if (v.Turn is { } turn) {
            Say(f, v.Phase switch {
                SealedPhase.Predict => myMove ? "Your turn: which tricks will you win?" : $"Waiting for {NameOf(turn)} to predict…", SealedPhase.GiveBack => myMove ? "You won the trick: which seal do you give back?" : $"Waiting for {NameOf(turn)} to give back a seal…",
                _ => myMove ? "Your turn: play a card" : turn == me ? "Your turn" : $"Waiting for {NameOf(turn)} to play…",
            }, 24, Ink, 46);
            if (v.Phase == SealedPhase.Playing && v.Table.Count > 0) Follow(f);
        }
        f.Break();
        Pool(f);
        if (asks) Predict(f);
        if (myMove && choosing) {
            f.Break();
            foreach (int o in v.Options) {
                var label = $"{SealName(o)} seal";
                float w = d.Width(label, 20) + 66;
                Press(f, $"pick:back{o}", label, () => Mine(new SealedMove.GiveBack(o)), Desktop.Look.Paper, w: w, inside: (b, c) => { Seal(d, o, 1, b.X + 12, b.Cy, 26); d.Text(label, b.X + 46, b.Cy, 20, o < 5 ? Ink_(o) : c); });
            }
        }
        if (error is not null) { f.Break(); Say(f, error, 18, Red); }

        // They grow upwards. No card lies in front of you while you predict, but the plates have to stay in sight.
        float cx = d.W / 2, bottom = asks ? PlateOf(me).Y - 26 : l.WordsY + 2, most = (trick.Count > 0 ? l.WordsW : l.WordsWide) - 40;
        if (asks) { most = 760; most = Math.Min(most, Free(bottom - f.Size(most).H - 8, bottom) - 40); }
        var (fw, fh) = f.Size(most);
        var b = new Box(cx - fw / 2 - 20, Math.Max(76, bottom - fh - 8), fw + 40, fh + 8);
        wordsTop = b.Y;
        Parts.Add(("words", b));
        float wheelY = b.Y - Desktop.Wheel.H - 2;
        if (tutor is null && !(myMove && v.Phase != SealedPhase.Playing) && wheelY > l.Arena.Y + l.PlateH + 6 && herald is null) {
            wheel.Draw(d, cx, wheelY, [.. v.Players.Select(p => p.Name)], me, now, ms);
            if (wheel.Shown) Parts.Add(("wheel", new(cx - Desktop.Wheel.W / 2, wheelY, Desktop.Wheel.W, Desktop.Wheel.H)));
        }
        d.Sheet(b, myMove ? Paper : "#e4d3a8", 3, 4);
        f.Draw(cx, b.Y + 4, most);
        if (asks && tutor is null) Aside(b.B + 9);
    }
    /// <summary>How wide something in the middle can be between these heights without touching a plate.</summary>
    float Free(float top, float bottom) => Math.Min(860, Enumerable.Range(0, v.Seats).Select(PlateOf).Where(p => p.B + 8 > top && p.Y - 24 < bottom).Select(p => 2 * (Math.Abs(p.Cx - d.W / 2) - p.W / 2 - 12)).Append(d.W - 60).Min());

    /// <summary>Which colour this trick must follow.</summary>
    void Follow(Flow f) {
        var s = v.Table[0].Card.Suit;
        var tint = Art.Of(s);
        float w = d.Width("Follow ", 18) + d.Width(tint.Name, 18) + 48;
        f.Add(w, 38, (x, y) => {
            d.Sheet(new(x, y, w, 36), "#f3e6c4", 2, 0, WoodDark);
            float at = x + 11 + d.Text("Follow ", x + 11, y + 18, 18, WoodDark);
            d.Icon(s, at + 8, y + 18, 16);
            d.Text(tint.Name, at + 21, y + 18, 18, tint.Dark);
        });
    }
    /// <summary>What lies in the pool, and how many black seals can still be taken. The numbers keep their places, whatever they are.</summary>
    void Pool(Flow f) {
        const float h = 25, step = 49;
        var see = Now;
        const string left = "Black seals left:";
        float label = d.Width("Pool:", 17) + 9, mid = 5 * step + 8, side = d.Width(left, 17) + 8, w = label + mid + side + 46;
        f.Add(w, 32, (x, y) => {
            float cy = y + 15;
            d.Text("Pool:", x, cy, 17, Muted);
            for (int c = 0; c < 5; c++) {
                float at = x + label + c * step;
                using (d.With(see.Pool[c] == 0 ? .5f : 1)) Seal(d, c, see.Pool[c], at, cy, h, always: true);
                poolAt[c] = new(at, cy - h / 2, h, h);
            }
            d.Text(left, x + label + mid, cy, 17, Muted);
            float black = x + label + mid + side;
            using (d.With(see.BlackLeft == 0 ? .5f : 1)) Seal(d, Black, see.BlackLeft, black, cy, h, always: true);
            poolAt[Black] = new(black, cy - h / 2, h, h);
            poolAt[White] = new(x + label + 2.5f * step, cy - h / 2, h, h);
            var all = new Box(x - 4, y - 1, w + 8, 32);
            Opens("pool", all, [pool], above: true);
            Point(tutor?.Shows("pool") == true, all.Grow(-2));
        });
    }
    void Predict(Flow f) {
        bool locked = now - roundAt < DealMs;
        int total = want.Sum();
        f.Break();
        for (int i = 0; i < 5; i++) {
            int c = i;
            var name = Words.SuitName(SealedGame.Colours[c]);
            bool more = total < SealedGame.Cards && v.Sources([.. want.Select((n, k) => k == c ? n + 1 : n)]) is not null;
            if (more) moves.Add($"pick:more{c}");
            float unit = tutor is null ? 132 : 104, key = tutor is null ? 44 : 37, plus = unit - key; // a lesson has less room between the plates
            f.Add(unit, 70, (x, y) => {
                float w = 30 + d.Width(name, 18), left = x + unit / 2 - w / 2;
                Seal(d, c, 1, left, y + 13, 24);
                d.Text(name, left + 30, y + 13, 18, Ink_(c));
                if (ui.Button($"pick:less{c}", new(x, y + 28, key, 37), "−", Desktop.Look.Paper, want[c] > 0, 24)) then = () => want[c]--;
                Point(goal == $"pick:less{c}", new Box(x, y + 28, key, 37).Grow(-3));
                d.Text($"{want[c]}", x + unit / 2, y + 47, 26, Ink, .5f);
                if (ui.Button($"pick:more{c}", new(x + plus, y + 28, key, 37), "+", Desktop.Look.Paper, more, 24)) then = () => want[c]++;
                Point(goal == $"pick:more{c}", new Box(x + plus, y + 28, key, 37).Grow(-3));
            });
        }
        f.Break();
        const string none = "Take no seals (0 tricks)";
        Press(f, "take", total == 0 ? none : $"Take {Words.Count(total, "seal")}", () => Mine(new SealedMove.Predict([.. want])), Desktop.Look.Gold, !locked && v.Sources(want) is not null, w: ui.Wide(none));
        if (v.Doomsayer is null) Press(f, "doom", "Be the doomsayer", () => Mine(new SealedMove.Doom()), on: !locked);
    }
    /// <summary>What a prediction means, beside your plate: no card lies there yet. `top`: above it are the words.</summary>
    void Aside(float top) {
        string[] texts = ["One seal per trick you expect to win, in that trick's colour. No seals = you expect none.",
            $"When a colour's pool is empty, the seal is taken from another player, who gets a white seal instead. The doomsayer takes no seals and scores {v.Config.Start} minus the black seals the others take."];
        var mine = PlateOf(me);
        float x = mine.R + 14, right = Enumerable.Range(0, v.Seats).Select(PlateOf).Where(p => p.X > x && p.B > mine.Y - 30).Select(p => p.X - 14).Append(d.W - 40).Min(), w = Math.Min(560, right - x), size = 15.5f, h;
        do { size -= .5f; h = texts.Sum(t => d.Height(t, size, w - 24, 1.15f)) + 18; } while (mine.B + 16 - h < top && size > 11);
        var b = new Box(x, mine.B - h + 16, w, h);
        d.Sheet(b, "#e4d3a8", 2, 3);
        Parts.Add(("explanation", b));
        float y = b.Y + 7;
        foreach (var t in texts) y += d.Para(t, b.X + 12, y, w - 24, size, Muted, 1.15f) + 4;
    }

    // ---- the bar at the top ---------------------------------------------------------------------------
    void TopBar() {
        const float mid = 46;
        var text = tutor?.Label ?? $"Round {v.Round} / {v.Config.Rounds}";
        float x = 27, w = d.Width(text, 24) + 24;
        d.Sheet(new(x, 27, w, 38), Light, 3, 4);
        d.Text(text, x + 12, mid, 24, Ink);
        Parts.Add(("round", new(x, 27, w, 38)));
        x += w + 14;
        // Always the same trump.
        var name = Words.SuitName(SealedGame.Trump);
        float label = d.Width("TRUMP", 11, Face.Small, 1.1f);
        var chip = new Box(x, 25, 10 + label + 8 + 24 + d.Width(name, 18) + 14, 42);
        d.Sheet(chip, Light, 2, 2);
        d.Text("TRUMP", x + 10, chip.Cy, 11, Muted, 0, Face.Small, 1.1f);
        d.Icon(SealedGame.Trump, x + 27 + label, chip.Cy, 18);
        d.Text(name, x + 42 + label, chip.Cy, 18, Art.Of(SealedGame.Trump).Dark);
        Opens("trump", chip, [new($"Trump: {name}", "Always trump in Sealed Fate.", $"{name} beats every other colour.")]);
        Parts.Add(("trump", chip));
        x = chip.R + 12;
        var badge = new Box(x, mid - 14, d.Width("SEALED FATE", 13, Face.Bold, .8f) + 18, 28);
        d.Sheet(badge, ui.Hover("badge:sealed") ? PlumOver : Plum, 2, 0);
        d.Text("SEALED FATE", badge.X + 9, mid, 13, Gold, 0, Face.Bold, .8f);
        Opens("badge:sealed", badge, [about]);
        Parts.Add(("badge", badge));
        if (tutor is Watch) return; // its own buttons are there
        // On the right: scoreboard, sound, rules, menu.
        var menuBox = new Box(d.W - 28 - 104, 26, 104, 40);
        if (ui.Button("menu", menuBox, "", inside: (b, c) => { d.Put("icon/menu", new(b.X + 13, b.Cy - 10, 20, 20), 1, c); d.Text("Menu", b.X + 43, b.Cy, 18, c); })) then = () => Open(Menu.Main);
        var rules = new Box(menuBox.X - 108, 26, 100, 40);
        d.Sheet(rules, ui.Hover("rules") ? "#fff6dd" : Light, 3, 4);
        d.Text("? Rules", rules.Cx, rules.Cy, 20, Ink, .5f);
        ui.Mark("rules", rules);
        Opens("rules", rules, Rules_(v.Config.Start));
        app.Speaker(new(rules.X - 56, 26, 44, 40));
        if (tutor is null && ui.Button("scores", new(rules.X - 108, 26, 44, 40), "", inside: (b, c) => d.Put("icon/cup", Box.Mid(b.Cx, b.Cy, 24, 24), 1, c))) then = () => Open(Menu.Scores);
    }

    // ---- rules at hand --------------------------------------------------------------------------------
    static readonly Tip about = new("Sealed Fate", "Predict the tricks you will win by colour, with seals.", "Every trick you win hands back one seal of its colour. No fitting seal: you take a black one.",
            "At the end of the round every colour seal you still have costs 2 points, black 3, white 4. The fewest points win.", "Crimson is always trump."),
        pool = new("The pool", "5 Crimson seals and 3 of each other colour, for everybody together.", "Empty? The seal is taken from the player holding the most of that colour, who gets a white seal (a joker) instead.", "A trick without a fitting seal costs its winner a black one. After 6 in a round nobody takes any more.");
    /// <summary>Everything that applies at this table.</summary>
    public static Tip[] Rules_(int start) => [about,
        new("Predicting", "In turn, take one seal for every trick you expect to win, in that trick's colour. No seals means you expect none.", $"Or become the doomsayer (one per round): no seals, and {start} points minus the black seals the others take."),
        new("Playing a card", "Follow the colour if you can; otherwise play anything, Crimson trumps."),
        new("Giving back", "Win a trick, return one seal of the colour that was led. If a Crimson card trumped: Crimson or the colour that was led.", "A white seal fits any trick."), pool];

    (string Id, Tip[] Tips, float Cx, float Y, bool Above)? tip;
    bool pinned;
    /// <summary>Hovering over this shows its rules; a click keeps them open.</summary>
    void Opens(string id, Box b, Tip[] tips, bool above = false) {
        if (ui.Hit(id, b)) { bool same = pinned && tip?.Id == id; (pinned, tip) = (!same, same ? null : (id, tips, b.Cx, above ? b.Y - 12 : b.B + 10, above)); return; }
        if (!pinned && ui.Hover(id)) tip = (id, tips, b.Cx, above ? b.Y - 12 : b.B + 10, above);
        else if (!pinned && tip?.Id == id) tip = null;
    }
    void Popup() {
        if (tip is not { } t) return;
        if (pinned && ui.Clicked && !ui.Hover(t.Id)) { (pinned, tip) = (false, null); return; }
        const float col = 440, size = 17;
        float Tall(Tip x) => 26 + x.Points.Sum(p => d.Height(p, size, col - 22, 1.25f) + 4) + 10;
        int cols = t.Tips.Sum(Tall) > d.H - t.Y - 60 && t.Tips.Length > 1 ? 2 : 1, half = cols == 1 ? t.Tips.Length : 1;
        while (cols == 2 && t.Tips[..half].Sum(Tall) < t.Tips[half..].Sum(Tall)) half++;
        Tip[][] split = cols == 1 ? [t.Tips] : [t.Tips[..half], t.Tips[half..]];
        float h = split.Max(s => s.Sum(Tall)) + 24, w = cols * col + (cols + 1) * 20;
        var b = new Box(Math.Clamp(t.Cx - w / 2, 24, d.W - w - 24), t.Above ? Math.Max(24, t.Y - h) : t.Y, w, h);
        d.Sheet(b, Light, 3, 4);
        ui.Covered(b);
        for (int i = 0; i < cols; i++) {
            float x = b.X + 20 + i * (col + 20), y = b.Y + 14;
            foreach (var one in split[i]) {
                d.Text(one.Title, x, y + 11, 20, Crimson);
                y += 26;
                foreach (var p in one.Points) { d.Fill(x + 7, y + 8, 5, 5, Ink); y += d.Para(p, x + 22, y, col - 22, size, Ink, 1.25f) + 4; }
                y += 10;
            }
        }
    }

    // ---- results --------------------------------------------------------------------------------------
    string Winners() => $"{string.Join(" and ", v.Winners.Select(You))} {(v.Winners.Length > 1 || v.Winners[0] == me ? "win" : "wins")} with {Words.Count(v.Points.Min(), "point")}";
    void Summary() {
        var last = v.History[^1];
        string head = Over ? "Game over" : $"Round {v.Round} complete", sub = Over ? Winners() : "Penalty points are in. The fewest win.";
        int[] order = [.. Enumerable.Range(0, v.Seats).OrderBy(s => last.Totals[s]).ThenBy(Order)];
        const float seal = 25, row = 40, most = 250;
        // What a cell holds: words, or seals.
        float Took(int s, Seals q, float x, float cy, bool show) {
            if (last.Doomsayer != s) return Row(d, q, x, cy, most, seal, show);
            if (show) d.Text("Doomsayer", x, cy, 18, Muted);
            return d.Width("Doomsayer", 18);
        }
        (string Head, Func<int, float, float, bool, float> Cell, bool Right)[] cols = [
            ("Player", (s, x, y, show) => { if (show) d.Text(NameOf(s), x, y, 20, Ink); return d.Width(NameOf(s), 20); }, false),
            ("Took", (s, x, y, show) => Took(s, last.Took[s], x, y, show), false),
            ("Won", (s, x, y, show) => Number(last.Won[s], Ink, x, y, show), true),
            ("Left", (s, x, y, show) => last.Doomsayer == s ? show ? d.Text("–", x, y, 20, Muted) : 0 : Row(d, last.Left[s], x, y, most, seal, show), false),
            ("Points", (s, x, y, show) => Number(last.Penalty[s], last.Penalty[s] == 0 ? Green : Red, x, y, show), true),
            ("Total", (s, x, y, show) => Number(last.Totals[s], Ink, x, y, show), true)];
        float Number(int n, Color c, float x, float y, bool show) { if (show) d.Text($"{n}", x, y, 20, c); return d.Width($"{n}", 20); }
        float[] wide = [.. cols.Select(c => 30 + Math.Max(d.Width(c.Head, 20), order.Max(s => c.Cell(s, 0, 0, false))))];
        float all = wide.Sum(), w = Math.Max(780, all + 80), h = 116 + 14 + 35 + order.Length * row + 34 + (tutor is null ? 66 + 24 : 14), top = 78, y = top + Math.Max(6, ((tutor is null ? d.H - 24 : d.H - 48 - CoachH) - top - h) / 2);
        float pop = app.Calm ? 1 : (float)Math.Clamp((now - scoresAt) / 220, 0, 1);
        using var _ = d.With(pop);
        Parts.Add(("results", new(d.W / 2 - w / 2, y, w, h)));
        var b = new Box(d.W / 2 - w / 2, y + (1 - pop) * 30, w, h);
        d.Parchment(b);
        float rw = Math.Max(d.Width(head, 36), d.Width(sub, 20)) + 80;
        var ribbon = new Box(b.Cx - rw / 2, b.Y + 20, rw, 94);
        bool party = Over && v.Winners.Contains(me);
        d.Sign(ribbon, party ? "#2f6b2f" : Wood);
        if (party && !partied && now - scoresAt > 160) { partied = true; app.Particles.Party(ribbon); }
        d.Text(head, b.Cx, ribbon.Y + 36, 36, Cream, .5f);
        d.Text(sub, b.Cx, ribbon.Y + 68, 20, "#f7dc8c", .5f);
        y = ribbon.B + 18;
        float x0 = b.Cx - all / 2;
        for (int r = -1; r < order.Length; r++) {
            float x = x0, high = r < 0 ? 35 : row, t = r < 0 || app.Calm ? 1 : (float)Math.Clamp((now - scoresAt - 150 - r * 90) / 220, 0, 1);
            using var __ = d.With(t);
            if (r >= 0 && order[r] == me) d.Fill(x0, y + 1, all, high - 2, new(244, 197, 66, 60));
            for (int c = 0; c < cols.Length; c++) {
                var (title, cell, right) = cols[c];
                float cw = r < 0 ? d.Width(title, 20) : right ? cell(order[r], 0, 0, false) : 0, at = right ? x + wide[c] - 15 - cw : x + 15;
                if (r < 0) d.Text(title, at, y + 17, 20, Ink); else cell(order[r], at, y + high / 2 - 1, true);
                x += wide[c];
            }
            y += high;
            d.Fill(x0, y - 2, all, 2, r < 0 ? Ink : Edge);
        }
        // What the points are for.
        y += 22;
        (int Kind, string Text)[] costs = [(0, "2 points each"), (Black, "3 points"), (White, "4 points")];
        float cost = costs.Sum(c => 34 + d.Width(c.Text, 17) + 22) - 22 + d.Width("Left at the end:", 17) + 14, cx = b.Cx - cost / 2;
        cx += d.Text("Left at the end:", cx, y, 17, Muted) + 14;
        foreach (var (kind, text) in costs) { Seal(d, kind, 1, cx, y, 24); cx += 34 + d.Text(text, cx + 30, y, 17, Muted) + 18; }
        y += 18;
        if (tutor is not null) return;
        var f = new Flow { GapX = 12 };
        if (!Over) Press(f, "next", "Next round", () => { Further(-1, null); Take(g.Apply(-1, new SealedMove.Next())); }, Desktop.Look.Gold, w: 190);
        else {
            Press(f, "again", "Play again", again, Desktop.Look.Gold);
            Press(f, "sheet", "All rounds", () => Open(Menu.Scores));
            Press(f, "settings", "Change settings", () => app.Go(new SealedSetup(app)));
            Press(f, "home", "Main menu", app.Home);
        }
        f.Draw(b.Cx, y + 6, w - 60);
    }
    bool partied;

    // ---- keys -----------------------------------------------------------------------------------------
    string digits = "";
    double digitAt;
    void Keys() {
        if (tutor is Watch w && !w.Over(goal ?? Wanted(() => 0))) return;
        if (!ui.Active) return;
        if (ui.Pressed(Key.Esc)) { if (pinned) (pinned, tip) = (false, null); else if (!ui.Pad) Open(Menu.Main); }
        if (ui.Pressed(Key.Start)) Open(Menu.Main);
        if (tutor is null && ui.Pressed(Cmd.Scores)) Open(Menu.Scores);
        if (ui.Pressed(Cmd.Keys)) Open(Menu.Keys);
        if (ui.Pressed(Cmd.Settings)) then = () => Set();
        if (ui.Pressed(Cmd.Again)) Again();
        if (ui.Pressed(Cmd.Leave)) Leave();
        if (ui.Pressed(Cmd.Rules)) { if (pinned) (pinned, tip) = (false, null); else (pinned, tip) = (true, ("rules", Rules_(v.Config.Start), d.W - 190, 76, false)); }
        // A number chooses a colour to take a seal of, a card, or the seal to give back; Space or Enter does it. Two digits typed quickly are one number.
        for (char c = '0'; c <= '9'; c++) {
            if (!ui.Pressed(c) && !ui.Pressed(0x40000059 + (c == '0' ? 9 : c - '1'))) continue;
            string? Find(string n) => int.Parse(n) is var i && moves.Count == 0 ? null : moves[0].StartsWith("pick:more") ? moves.FirstOrDefault(m => m == $"pick:more{i - 1}") : i >= 1 && i <= moves.Count ? moves[i - 1] : null;
            var both = now - digitAt < 900 ? digits + c : $"{c}";
            digits = Find(both) is not null ? both : $"{c}";
            digitAt = now;
            if (Find(digits) is { } id) ui.Choose(id);
        }
        if (moves.Count > 0) ui.First(moves[0], Results);
        ui.Quiet = moves.Count == 0 && tutor?.Next is null;
    }

    // ---- the menu -------------------------------------------------------------------------------------
    enum Menu { None, Main, Scores, Keys, Again, Leave }
    Menu menu;
    void Open(Menu m) { (pinned, tip) = (false, null); menu = m; }
    /// <summary>Both ask first while the game goes on.</summary>
    void Again() { if (Over) again(); else Open(Menu.Again); }
    void Leave() { if (tutor is not null) tutor.Close(); else if (Over) app.Home(); else Open(Menu.Leave); }
    /// <summary>To the Settings, or to the keys there, and back to this table.</summary>
    void Set(bool keys = false) { Open(Menu.None); app.Go(new SettingsPage(app, this, Return, keys)); }
    void Menus() {
        if (menu == Menu.None) return;
        using var _ = ui.Layer();
        var close = () => { menu = Menu.None; };
        var restart = tutor is null ? "New game" : "Start this lesson again";
        switch (menu) {
            case Menu.Main: {
                var b = ui.Panel(430, 428, "Menu");
                d.Text(tutor is null ? "Sealed Fate, solo vs bots" : $"Tutorial: {(tutor as SealedTutor)?.Lesson.Title}", b.Cx, b.Y + 2, 18, Muted, .5f);
                float y = b.Y + 24;
                foreach (var (id, label, key, go) in ((string, string, string, Action)[])[("resume", "Resume game", "Esc", close), ("again", restart, Shortcut.Cap(Cmd.Again), Again), ("leave", tutor is null ? "Main menu" : "Leave the lesson", Shortcut.Cap(Cmd.Leave), Leave)]) {
                    if (ui.Button(id, new(b.X, y, b.W, 44), label, id == "resume" ? Desktop.Look.Gold : Desktop.Look.Wood, key: key)) then = go;
                    y += 54;
                }
                d.Fill(b.X, y + 4, b.W, 2, Edge);
                y += 20;
                (string Id, string Icon, string Label, Action Go)[] tiles = [.. tutor is not null ? [] : ((string, string, string, Action)[])[("guide", "?", "How to play", () => { menu = Menu.None; app.Go(new Guide(app, Return, SealedSetup.Chapter)); })], ("settings", "icon/gear", "Settings", () => Set())];
                float w = (b.W - 8 * (tiles.Length - 1)) / tiles.Length;
                for (int i = 0; i < tiles.Length; i++) {
                    var (id, icon, label, go) = tiles[i];
                    if (ui.Button(id, new(b.X + i * (w + 8), y, w, 76), "", Desktop.Look.Paper, inside: (q, _) => {
                        if (icon == "?") d.Text(icon, q.Cx, q.Y + 27, 34, Ink, .5f); else SettingsPage.Gear(d, q.Cx, q.Y + 26, Ink);
                        d.Text(label, q.Cx, q.B - 18, d.Fit(label, q.W - 14, 17), Ink, .5f);
                    })) then = go;
                }
                app.CalmSwitch(b.X, y + 104);
                ui.First("resume");
                if (ui.Shut()) then = close;
                if (ui.Pressed(Cmd.Again)) then = Again;
                if (ui.Pressed(Cmd.Leave)) then = Leave;
                if (tutor is null && ui.Pressed(Cmd.Scores)) then = () => Open(Menu.Scores);
                if (ui.Pressed(Cmd.Keys)) then = () => Open(Menu.Keys);
                if (ui.Pressed(Cmd.Settings)) then = () => Set();
                break;
            }
            case Menu.Scores: Sheet(close); break;
            case Menu.Keys: app.KeyList(restart, close, tutor is not null, () => Set(true)); break;
            case Menu.Again when tutor is not null: app.Ask("Start this lesson again?", "The same cards from the beginning.", restart, Cmd.Again, again, close); break;
            case Menu.Again: app.Ask("Start a new game?", "Same players and the same rules, freshly shuffled. This game's scores are lost.", "New game", Cmd.Again, again, close); break;
            case Menu.Leave: app.Ask("Leave to the main menu?", KeptGames.Leaves, "Leave", Cmd.Leave, app.Home, close); break;
        }
    }

    /// <summary>Every finished round: the rounds across the top, the players at the side, those with the fewest points first.</summary>
    void Sheet(Action close) {
        var rounds = v.History;
        const float head = 40, row = 50, col = 118;
        float first = v.Players.Max(p => d.Width(p.Name, 19)) + 26, w = Math.Max(660, first + col * rounds.Count + 80), h = rounds.Count == 0 ? 230 : 212 + head + v.Seats * row;
        var b = ui.Panel(w, h, "Scoreboard");
        if (rounds.Count == 0) d.Para("No round has finished yet. The scores of every round appear here.", b.X, b.Y + 16, b.W, 20, Muted, 1.2f, .5f);
        else {
            var t = new Box(b.Cx - (first + col * rounds.Count) / 2, b.Y + 4, first + col * rounds.Count, head + v.Seats * row);
            var last = rounds[^1];
            d.Fill(t.Grow(3), Ink); d.Fill(t, Light);
            d.Fill(t.R - col, t.Y, col, t.H, new(244, 197, 66, 50));
            d.Text("Round", t.X + 12, t.Y + head / 2, 18, Ink);
            for (int k = 0; k < rounds.Count; k++) d.Text($"{rounds[k].Round}", t.X + first + col * (k + 1) - 11, t.Y + head / 2, 18, k == rounds.Count - 1 ? Ink : Muted, 1);
            float y = t.Y + head;
            foreach (int s in Enumerable.Range(0, v.Seats).OrderBy(s => last.Totals[s]).ThenBy(Order)) {
                if (s == me) d.Fill(t.X, y, t.W, row, new(244, 197, 66, 60));
                d.Fill(t.X, y - 2, t.W, 2, y == t.Y + head ? Ink : Edge);
                d.Text(NameOf(s), t.X + 12, y + row / 2 - 1, 19, Ink);
                for (int k = 0; k < rounds.Count; k++) {
                    var r = rounds[k];
                    float right = t.X + first + col * (k + 1) - 11;
                    d.Text($"{r.Totals[s]}", right, y + row * .32f, k == rounds.Count - 1 ? 21 : 18, Ink, 1);
                    var lost = r.Penalty[s] == 0 ? "0" : $"+{r.Penalty[s]}";
                    d.Text(lost, right, y + row * .74f, 14, r.Penalty[s] == 0 ? Green : Red, 1);
                    d.Text(r.Doomsayer == s ? "doomsayer" : $"won {r.Won[s]}", right - d.Width(lost, 14) - 6, y + row * .74f, 14, Muted, 1);
                }
                y += row;
            }
            d.Fill(t.X + first - 2, t.Y, 2, t.H, Ink);
            d.Para("Fewest points win, so the fewest are at the top. In each round: the total, then tricks won and the penalty points.", b.X, y + 10, b.W, 16, Muted, 1.15f, .5f);
        }
        if (ui.Button("resume", Box.Mid(b.Cx, b.B - 12, 180, 44), Over ? "Back" : "Resume game", Desktop.Look.Gold)) then = close;
        ui.First("resume");
        if (ui.Shut() || ui.Pressed(Cmd.Scores)) then = close;
    }
}

/// <summary>Setting up a game of Sealed Fate, with its rules in short.</summary>
public sealed class SealedSetup(App app) : Page(app) {
    /// <summary>Where How to play opens.</summary>
    public const string Chapter = "extreme";
    static readonly string[] names = ["Gnome Gus", "Witch Wanda", "Sir Kay", "Necro Nell"];
    /// <summary>As it was chosen last, as long as the program runs.</summary>
    static int bots = 3;
    static bool low;
    string name = app.Save.Name;

    protected override void Inside() {
        var cfg = SealedConfig.For(bots + 1, low ? SealedConfig.Low : SealedConfig.Standard);
        Head("Sealed Fate", "A game of its own: seals instead of bids, and the fewest points win.");
        float y = Top + 88, right = X + 424;
        D.Text("Your name", X, y + 10, 20, Ink);
        Ui.Input("name", new(X, y + 24, 408, 43), ref name, Save.NameMax);
        D.Text("Opponents", X, y + 92, 20, Ink);
        bots += Ui.Step("bots", new(X, y + 106, 408, 43), $"{bots} bots ({bots + 1} players)", bots > SealedConfig.Least - 1, bots < SealedConfig.Most - 1);
        D.Para($"{cfg.Players} players: five colours of 1–{cfg.MaxRank} ({Words.SuitName(SealedGame.Trump)} is always trump), {SealedGame.Cards} cards each · {cfg.Rounds} rounds", X, y + 160, 408, 17, Muted, 1.2f);
        if (Ui.Tick("rule:doom", new(X, y + 218, 408, 84), "Doomsayer starts at 5", low ? "Easier: the doomsayer scores 5 minus the black seals the others took." : "Standard: 7 minus the black seals the others took.", low)) low = !low;

        var box = new Box(right, y, 408, 456);
        D.Sheet(box, Light, 3, 0);
        float at = box.Y + 16;
        foreach (var rule in (string[])["{b Predict} how many tricks you'll win and in which colours: take one seal for each, in the colour of that trick.", "{b Play} 15 tricks. Follow the colour that was led if you can; otherwise play anything, Crimson trumps.",
            "{b Win a trick} and give back one seal of its colour. No fitting seal: you take a black one.", "{b Or be the doomsayer:} no seals, and you hope that the others fail."]) {
            D.Fill(right + 18, at + 8, 6, 6, Ink);
            at += D.Para(rule, right + 34, at, 356, 18, Ink, 1.15f) + 8;
        }
        D.Fill(right + 18, at + 3, 372, 2, Edge);
        D.Text("Every seal left at the end of a round costs", right + 18, at + 22, 18, Ink);
        at += 40;
        foreach (var (kind, text) in ((int, string)[])[(0, "a coloured one 2 points"), (SealedGame.White + 1, "a black one 3 points"), (SealedGame.White, "a white one 4 points. You get it when a colour has run out and somebody takes yours; it fits any trick.")]) {
            SealedTable.Seal(D, kind, 1, right + 18, at + 13, 26);
            at += Math.Max(32, D.Para(text, right + 54, at + 3, 336, 17, Ink, 1.15f) + 8);
        }

        var label = $"Start: you vs {bots} bots";
        float w = Ui.Wide(label);
        bool waits = KeptGames.OfferSealed(App, new(X, box.B - 60, 408, 60));
        Press("start", new(X, Bottom - 44, w, 44), label, Start, waits ? Desktop.Look.Wood : Desktop.Look.Gold);
        Press("guide", new(X + w + 12, Bottom - 44, 150, 44), "How to play", () => App.Go(new Guide(App, () => App.Go(new SealedSetup(App)), Chapter)));
        void Here() => App.Go(new SealedSetup(App));
        float lesson = Ui.Wide("Play the lesson", 18);
        Press("lesson", new(X + Wide - lesson, Top, lesson, 40), "Play the lesson", () => SealedTutor.Start(App, SealedLessons.All[0], Here), Desktop.Look.Paper, 18);
        Watch.Offer(App, Chapter, X + Wide - lesson - 10, Top + 20, Here, label: "Watch an example", high: 40);
        Press("back", new(X + w + 174, Bottom - 44, 84, 44), "Back", App.Home);
        if (Ui.Pressed(Key.Esc)) Then = App.Home;
        if (!waits) Ui.First("start");
    }
    void Start() {
        var mine = name.Trim() is { Length: > 0 } typed ? typed : "You";
        if (mine != "You") App.Save.Name = mine; // "You" is nobody's name when you play online
        var seats = names.Take(bots).Select((n, i) => new Player($"bot{i + 1}", n, true)).ToList();
        seats.Insert(Random.Shared.Next(bots + 1), new(Battle.You, mine)); // at a random seat among the bots
        var cfg = SealedConfig.For(bots + 1, low ? SealedConfig.Low : SealedConfig.Standard);
        KeptGames.RoomForSealed(App, () => KeptGames.Begin(App, new SealedFate([.. seats], cfg, App.Seed())));
    }
}
