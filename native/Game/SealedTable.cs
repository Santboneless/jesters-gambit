// The table of Sealed Fate (extreme.tsx): a game of its own (Engine/Sealed.cs), so a screen of its own, in the look of
// Table.cs. Below each name lie the seals this player still has, in the middle the pool. What is on the screen comes from
// the view of your seat, never from the game itself. As at the other table the rules answer at once, and the picture
// follows in its own time: a card flies in, the trick stays a while, seals go to and fro, the points come up.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed partial class SealedTable : IScreen {
    const int Land = 420, SaidAfter = Land + 130, TrickHold = 1700, EndHold = 1300, SweepMs = 450, CountMs = 1100, DealMs = 1600, FlyMs = 520;
    const float HandZoom = .62f, CW = 150 / CardW, PlateH = 66;
    /// <summary>A kind of seal: a colour by its place in SealedGame.Colours, a white one, a black one.</summary>
    const int White = SealedGame.White, Black = 6;

    sealed record Shown(int Seat, Card Card, double At, float X, float Y, float Z);
    sealed record Finished(int Winner, double SaidAt, double SweepAt) { public double GoneAt; }
    /// <summary>A seal on its way. From or to a plate (its seat), or the pool (−1).</summary>
    sealed record Flight(int Kind, int From, int To, double At);

    readonly App app;
    readonly Draw d;
    readonly Ui ui;
    readonly int me;
    readonly Action again;
    SealedGame g = null!;
    SealedView v = null!;
    /// <summary>What everybody saw before this trick was won: it counts until it has been said who won it.</summary>
    SealedView? before;
    Layout l = null!;
    double now, was;

    readonly List<Shown> trick = [];
    readonly List<Flight> flights = [];
    readonly Dictionary<int, Box> poolAt = [];
    readonly Dictionary<Card, (float, float, float)> handAt = [];
    readonly List<(double At, Action Go)> soon = [];
    readonly Queue<Action> toDo = [];
    Finished? done;
    double roundAt, botAt, sentAt = -1e9, scoresAt = -1e9, shakeAt = -1e9;
    bool strong, myMove;
    Task<SealedMove?>? thinking;
    int[] pointsWere = [], want = new int[5];
    (string Title, string Sub, double At, double Ms)? herald;
    Card? best, nextBest;
    double bestAt, nextBestAt;
    string? error;
    readonly Wheel wheel = new();
    readonly List<string> moves = [];
    Action? then;
    /// <summary>For the test robot: the big parts of this picture. Each has its own place, and they all lie in the window.</summary>
    public readonly List<(string Id, Box B)> Parts = [];

    /// <summary>`again`: starts the same game afresh. `kept`: it goes on after the program was closed.</summary>
    public SealedTable(App app, SealedGame game, Action again, ICoach<SealedTable, SealedMove>? tutor = null, Kept<SealedGame, SealedMove>? kept = null) {
        (this.app, d, ui, this.again, this.tutor) = (app, app.Draw, app.Ui, again, tutor);
        (this.kept, unsaved, this.game) = (kept, kept is not null, kept?.Id ?? Counter.New());
        me = Array.FindIndex(game.Players, p => p.Id == Battle.You);
        pointsWere = new int[game.Seats];
        Take(game);
        if (tutor is Watch { Fresh: false }) roundAt = -1e9; // it goes on from the middle
        if (kept is { Fresh: false }) Rest();
    }
    /// <summary>What you see of the game.</summary>
    public SealedView View => v;
    public bool Over => v.Phase == SealedPhase.GameOver;
    /// <summary>The rules are open.</summary>
    public bool Reading => pinned;
    /// <summary>With the cards of the old theme, as every lesson.</summary>
    public bool Teaches => tutor is { Teaches: true };
    public void Dressed() { toDo.Clear(); Paint(); }
    /// <summary>Back from another page: the others don't play before you have seen the table again.</summary>
    public void Return() { botAt = Math.Max(botAt, ui.Now + 900); app.Go(this); }

    // ---- the game goes on -----------------------------------------------------------------------------
    /// <summary>A new state: what does it change on the screen, and when do the bots go on?</summary>
    void Take(SealedGame next) {
        var old = v;
        now = ui.Now;
        g = next;
        v = new(g, me);
        (error, thinking) = (null, null);
        if (old is null || v.Round != old.Round) {
            roundAt = now;
            toDo.Clear(); trick.Clear(); flights.Clear();
            Paint();
            (done, best, nextBest, before) = (null, null, null, null);
            want = new int[5];
            if (v.Round == 1) app.Sound.Play("round-start", 1200);
            app.Sound.Play("shuffle");
            for (int i = 0; i < 6; i++) app.Sound.Play("deal", 650 + i * 110, rate: .95 + Random.Shared.NextDouble() * .1);
            herald = tutor is not null ? null : ($"Round {v.Round}", $"{SealedGame.Cards} cards each", now, 1700);
            botAt = now + 1700 + 900 * app.Prefs.Pace;
            return;
        }
        if (!ReferenceEquals(v.LastTrick, old.LastTrick)) {
            // A trick is complete. Its winner may have to choose a seal: until then the cards stay, the choice is about them.
            var t = v.LastTrick!;
            bool end = v.Turn is null, choosing = v.Phase == SealedPhase.GiveBack;
            int hold = Math.Max((int)((end ? EndHold : TrickHold) * app.Prefs.Stay), Land - 60 + (app.Calm ? 0 : ShowMs(t.Cards[^1].Card)) + 80);
            before = old;
            Ends(new(t.Winner, now + SaidAfter, choosing ? double.PositiveInfinity : now + hold));
            if (t.Winner == me) app.Sound.Play("trick-won", hold - 300);
            if (!choosing) Changed(old, done!.SaidAt + 150);
        } else if (old.Phase == SealedPhase.GiveBack) {
            Changed(old, now);
            Ends(done! with { SweepAt = Math.Max(now + FlyMs + 250, done.SaidAt + 500) });
        } else if (old.Phase == SealedPhase.Predict) Changed(old, now);
        botAt = v.Phase switch { SealedPhase.Predict => now + 900 * app.Prefs.Pace, SealedPhase.GiveBack => done!.SaidAt + 1100 * app.Prefs.Pace, _ => Math.Max(now + 1100 * app.Prefs.Pace, done is null || trick.Count == 0 ? 0 : done.GoneAt + 700 * app.Prefs.Pace) };
    }
    void Ends(Finished f) {
        done = f;
        f.GoneAt = f.SweepAt + (app.Calm ? 0 : SweepMs);
        if (double.IsInfinity(f.SweepAt)) return;
        app.Sound.Play("sweep", f.SweepAt - now, .7);
        if (v.Turn is null) { pointsWere = [.. v.Points.Zip(v.History[^1].Penalty, (a, b) => a - b)]; scoresAt = f.GoneAt; }
    }
    /// <summary>The seals that have moved since: they fly, so that everybody sees who gave or took what.</summary>
    void Changed(SealedView old, double at) {
        int n = 0;
        void Fly(int kind, int from, int to) { flights.Add(new(kind, from, to, at + n * 110)); app.Sound.Play("chip", at - now + n++ * 110 + FlyMs - 60, .6); }
        for (int s = 0; s < v.Seats; s++) {
            var (a, b) = (old.Seals[s], v.Seals[s]);
            for (int c = 0; c < 5; c++) {
                // A colour that ran out: from the other player's plate, who gets a white one.
                int pool = old.Phase == SealedPhase.Predict ? Math.Min(old.Pool[c], b.Colours[c] - a.Colours[c]) : 0;
                for (int k = 0; k < b.Colours[c] - a.Colours[c]; k++) Fly(c, k < pool ? -1 : Robbed(old, s, c, k - pool), s);
                if (old.Phase != SealedPhase.Predict) for (int k = 0; k < a.Colours[c] - b.Colours[c]; k++) Fly(c, s, -1);
            }
            if (old.Phase != SealedPhase.Predict && b.White < a.White) Fly(White, s, -1);
            if (b.Black > a.Black) Fly(Black, -1, s);
        }
    }
    int Robbed(SealedView old, int by, int colour, int nth) { foreach (int s in Enumerable.Range(0, v.Seats)) if (s != by) { int lost = old.Seals[s].Colours[colour] - v.Seals[s].Colours[colour]; if (nth < lost) return s; nth -= lost; } return -1; }

    /// <summary>Pictures of the cards of this round, painted a few at a time before they are needed.</summary>
    void Paint() { foreach (var c in g.Hands.SelectMany(h => h)) foreach (var job in d.Prepare(c, HandZoom, .5f)) toDo.Enqueue(job); }
    void Prepare() {
        long start = System.Diagnostics.Stopwatch.GetTimestamp();
        while (toDo.Count > 0 && System.Diagnostics.Stopwatch.GetElapsedTime(start).TotalMilliseconds < 3) toDo.Dequeue()();
    }
    void Bots(double ms) {
        if (Paused) { botAt += ms; return; }
        if (tutor is not null) { HoldTrick(); tutor.Update(this, ms); return; } // the lesson says who plays what
        if (v.Turn is not { } seat || seat == me) return;
        if (thinking is null) { var (its, game) = (new SealedView(g, seat), kept); thinking = Task.Run(() => game is not null ? game.Bot() : SealedBot.Choose(its, Random.Shared.NextDouble)); }
        if (now >= botAt && thinking.IsCompleted) Do(seat, thinking.Result!);
    }
    public bool Paused => menu != Menu.None || pinned;
    /// <summary>A finished trick still lies there. While you choose a seal for it, it does, and it is your turn.</summary>
    bool Holding => done is not null && now < done.GoneAt;
    bool Said => done is null || now >= done.SaidAt;
    bool Announcing => herald is { } h && now < h.At + h.Ms - 200;
    /// <summary>The round is over and its last trick has gone: time for the results.</summary>
    bool Results => v.Turn is null && !Holding;
    /// <summary>As at the other table (Table.cs).</summary>
    public string Mood => Results ? "table-rest" : v.Phase == SealedPhase.Predict ? "table-calm" : v.Round == v.Config.Rounds ? "table-last" : "table-play";
    /// <summary>What counts on the plates and in the pool now.</summary>
    SealedView Now => !Said && before is not null ? before : v;

    public void Do(int seat, SealedMove m) {
        SealedGame next;
        try { next = g.Apply(seat, m); } catch (RuleException e) { error = e.Message; app.Sound.Play("error"); return; }
        Further(seat, m);
        if (m is SealedMove.Play p) Throw(seat, p.Card);
        if (seat == me) sentAt = now;
        Take(next);
    }
    void Mine(SealedMove m) {
        if (now - sentAt < 60 || tutor?.Takes(this, m) == false) return;
        Do(me, m);
        tutor?.Moved(this);
    }
    /// <summary>A card on its way to the table; its character comes out where it lands.</summary>
    void Throw(int seat, Card card) {
        var place = l.Places[Order(seat)];
        var (x, y, z) = seat == me ? handAt.GetValueOrDefault(card, (d.W / 2, d.H - 80, HandZoom)) : (l.Arena.X + place.X + (place.Cx - place.X) * .1f, l.Arena.Y + place.Y + 34 * place.Z, .2f);
        if (done is not null) { trick.Clear(); done = null; best = null; }
        trick.Add(new(seat, card, now, x, y, z));
        Played[] lie = [.. v.Table, new(seat, card)];
        (nextBest, nextBestAt) = (lie[Rules.Winner(lie, SealedGame.Trump)].Card, now + Land + (trick.Count > 1 ? 380 : 120));
        float tx = l.Arena.X + place.Cx;
        app.Sound.Play("play", land: Land);
        soon.Add((now + Land - 60, () => { app.Effects.Play(card, tx, l.Arena.Y + place.Cy, place.Z * CW, now, "show"); app.Sound.Card(card, tx / d.W, "show"); }));
        int force = app.Effects.Quake(card);
        if (force > 0) (shakeAt, strong) = (now + Land - 60 + ShowMs(card) * Art.Of(card).Show.Hit, force == 2);
    }
    int Order(int seat) => (seat - me + v.Seats) % v.Seats;
    string NameOf(int seat) => v.Players[seat].Name;
    string You(int seat) => seat == me ? "You" : NameOf(seat);
    static Color Ink_(int colour) => Art.Of(SealedGame.Colours[colour]).Dark;
    public static string SealName(int kind) => kind == White ? "White" : kind == Black ? "Black" : Words.SuitName(SealedGame.Colours[kind]);

    // ---- the picture ----------------------------------------------------------------------------------
    public void Frame(double ms) {
        (was, now) = (now, ui.Now);
        for (int i = 0; i < soon.Count; i++) if (now >= soon[i].At) { var go = soon[i].Go; soon.RemoveAt(i--); go(); }
        Prepare();
        // The words need room for a sentence, the pool and the turn wheel. In a lesson the Jester's words have a row of their own; with narrower plates the cards are much bigger there.
        l = tutor is null ? Layout.For(v.Seats, d.W, d.H, false, v.Seats > 4 ? 236 : 256, PlateH, 162) : Layout.For(v.Seats, d.W, d.H - CoachRoom, false, 200, PlateH, 40, 112);
        Bots(ms);
        using (app.Save.Together()) {
            if (tutor is null) Honour(); // a lesson counts for nothing
            Keep();
        }
        if (done is not null && now >= done.GoneAt && trick.Count > 0) { trick.Clear(); best = null; }
        flights.RemoveAll(f => now > f.At + FlyMs);
        moves.Clear();
        Parts.Clear();
        poolAt.Clear();
        bool wasMine = myMove;
        goal = Goal(tutor?.Goal(this));
        myMove = v.Turn == me && !Announcing && (tutor?.Asks ?? true) && (v.Phase == SealedPhase.GiveBack ? Said : !Holding);
        if (myMove && !wasMine) app.Sound.Play("turn");
        if (was < scoresAt && now >= scoresAt) Scored();

        Shake();
        Room();
        for (int k = v.Seats - 1; k >= 0; k--) Seat((me + k) % v.Seats);
        Trick();
        if (!Results) { Hand(); Panel(ms); }
        Fly();
        Herald();
        if (Results) { d.Fill(16, 16, d.W - 32, d.H - 32, new(10, 7, 16, 130)); Summary(); }
        if (tutor is not null) Coach();
        d.TornEdge(new(16, 16, d.W - 32, d.H - 32), 16);
        TopBar();
        app.Particles.Show(false);
        Popup();
        Keys();
        Menus();
        var act = then;
        then = null;
        act?.Invoke();
    }

    /// <summary>The points come in. Hardly anybody gets none: whoever has the fewest of this round has done well.</summary>
    void Scored() {
        var last = v.History[^1];
        int fewest = last.Penalty.Min();
        bool good = last.Penalty[me] == fewest;
        app.Sound.Play(Over ? "game-over" : good ? "round-good" : "round-bad");
        app.Sound.Play(good ? "score-up" : "score-down", 250);
        if (good) app.Sound.Play("coins", 400);
        for (int k = 0; k < v.Seats; k++) {
            int s = k;
            soon.Add((now + 200 + k * 120, () => { var b = PlateOf(s); app.Particles.Score(b.X + 29, b.Y + 26, last.Penalty[s] == fewest); if (last.Penalty[s] == fewest) app.Sound.Play("chip", 0, .5, .9 + s * .05); }));
        }
    }
    void Shake() {
        double t = (now - shakeAt) / (strong ? 520 : 380);
        if (app.Calm || !app.Prefs.Shake || t is < 0 or > 1) return;
        float k = (float)(1 - t) * (strong ? 9 : 5);
        (d.Dx, d.Dy) = (MathF.Sin((float)t * 40) * k, MathF.Cos((float)t * 53) * k * .7f);
    }
    void Room() {
        float shape = d.W / d.H;
        var room = Art.Rooms.Where(r => !r.Battle).MinBy(r => Math.Abs((float)r.W / r.H - shape))!;
        var name = $"room/{room.W}x{room.H}";
        var pic = d.Pic(name);
        var box = new Box(16, 16, d.W - 32, d.H - 32);
        float kx = box.W / pic.W, ky = box.H / pic.H;
        d.Put(pic, box);
        foreach (var part in room.Live) {
            int n = app.Calm ? 0 : (int)(now / part.Ms), i = part.Jumpy ? (int)((uint)(n * 7919 + n / 3 * 104729) % (uint)part.Frames) : n % part.Frames;
            var p = d.Pic($"{name}/{part.I}/{i}");
            d.Put(p, new(box.X + part.X * kx, box.Y + part.Y * ky, p.W * kx, p.H * ky));
        }
        Honours.Cloth(d, name, box);
    }

    // ---- seals ----------------------------------------------------------------------------------------
    public static float SealWide(Draw d, int n, float h, bool always = false) => h + (n != 1 || always ? d.Width($"{n}", h * .8f) + h * .2f : 0);
    /// <summary>One kind of seal, with how many there are: coloured, white (a joker, so it has a star) or black (a penalty, so it has a cross). (x, cy) is the middle of its left edge. `always`: also says 1.</summary>
    public static void Seal(Draw d, int kind, int n, float x, float cy, float h, bool always = false) {
        float w = SealWide(d, n, h, always), dot = h / 12;
        var tint = kind < 5 ? Art.Of(SealedGame.Colours[kind]) : null;
        Color edge = tint?.Dark ?? (kind == White ? "#8a8072" : "#0b080d"), fill = tint?.Pale ?? (kind == White ? Draw.White : "#2b2331"), ink = tint?.Dark ?? (kind == White ? Ink : Cream);
        // Round at both ends, in big pixels: a bar for each step of the rounding, the lower ones wider.
        void Round(float by, Color c) {
            float r = h / 2 - by;
            for (int i = 0; i < 6; i++) {
                float up = r - i * dot, inset = r - MathF.Sqrt(Math.Max(0, r * r - (up - dot / 2) * (up - dot / 2)));
                inset = MathF.Round(inset / dot) * dot;
                if (up > 0) d.Fill(x + by + inset, cy - up, w - 2 * by - 2 * inset, 2 * up, c);
            }
        }
        Round(0, edge); Round(2, fill);
        float cx = x + h / 2, q = h * .25f;
        if (kind < 5) d.Icon(SealedGame.Colours[kind], cx, cy, q * 2.2f);
        else if (kind == White) d.Put("icon/star", Box.Mid(cx, cy, q * 2.3f, q * 2.3f), 1, "#a08a5c");
        else for (float k = -q; k < q; k += 1) { d.Fill(cx + k - 1, cy + k, 2.4f, 1.3f, "#e0665a"); d.Fill(cx - k - 1, cy + k, 2.4f, 1.3f, "#e0665a"); }
        if (n != 1 || always) d.Text($"{n}", x + h * .92f, cy, h * .8f, ink);
    }
    static IEnumerable<(int Kind, int N)> Kinds(Seals s) => [.. Enumerable.Range(0, 5).Select(c => (c, s.Colours[c])), (White, s.White), (Black, s.Black)];
    /// <summary>All seals of a player side by side, smaller if there is no room. Returns how wide they are.</summary>
    static float Row(Draw d, Seals seals, float x, float cy, float room, float h, bool show = true) {
        (int Kind, int N)[] all = [.. Kinds(seals).Where(k => k.N > 0)];
        float Wide(float size) => all.Sum(k => SealWide(d, k.N, size) + 3) - 3;
        if (all.Length == 0) { if (show) d.Text("no seals", x, cy, 14, Muted); return d.Width("no seals", 14); }
        while (h > 12 && Wide(h) > room) h -= .5f;
        if (show) foreach (var (kind, n) in all) { Seal(d, kind, n, x, cy, h); x += SealWide(d, n, h) + 3; }
        return Wide(h);
    }
    /// <summary>Seals on their way between the pool and the plates.</summary>
    void Fly() {
        if (app.Calm) return;
        foreach (var f in flights) {
            float t = (float)((now - f.At) / FlyMs);
            if (t is < 0 or > 1) continue;
            Box At(int who) => who >= 0 ? PlateOf(who) is var p ? Box.Mid(p.X + 70, p.B - 18, 1, 1) : default : poolAt.GetValueOrDefault(f.Kind, Box.Mid(d.W / 2, wordsTop + 60, 1, 1));
            var (a, b) = (At(f.From), At(f.To));
            float e = t * t * (3 - 2 * t), x = a.Cx + (b.Cx - a.Cx) * e, y = a.Cy + (b.Cy - a.Cy) * e - MathF.Sin(e * MathF.PI) * 40, h = 24 + 16 * MathF.Sin(e * MathF.PI);
            Seal(d, f.Kind, 1, x - h / 2, y, h);
        }
    }

    // ---- the players ----------------------------------------------------------------------------------
    Box PlateOf(int s) { var p = l.Places[Order(s)]; return Box.Mid(l.Arena.X + p.X, l.Arena.Y + p.Y, l.PlateW, l.PlateH); }
    void Seat(int s) {
        var b = PlateOf(s);
        var see = Now;
        bool active = v.Turn == s && !Results && (!Holding || v.Phase == SealedPhase.GiveBack && Said);
        if (active) {
            float beat = app.Calm ? 3 : 3 + .6f * MathF.Sin((float)now / 180);
            d.Fill(b.Grow(beat + 3) with { Y = b.Y - beat - 3 + 4 }, Ink);
            d.Fill(b.Grow(beat + 3), Ink); d.Fill(b.Grow(beat), Gold);
        }
        d.Sheet(b, s == me ? "#fff6dd" : Light, 3, active ? 0 : 4);
        if (!Results) Parts.Add(($"plate {s}", b)); // the results lie over them
        if (active) {
            var flag = s == me ? "YOUR TURN" : "TURN";
            d.Sheet(new(b.X, b.Y - 20, d.Width(flag, 11, Face.Bold, .9f) + 18, 21), Crimson, 2, 0);
            d.Text(flag, b.X + 9, b.Y - 9.5f, 11, Cream, 0, Face.Bold, .9f);
        }
        // The shield with the points; they count up when a round is over.
        float t = app.Calm ? 1 : (float)Math.Clamp((now - scoresAt) / CountMs, 0, 1);
        int points = now < scoresAt ? pointsWere[s] : t >= 1 ? v.Points[s] : (int)MathF.Round(pointsWere[s] + (v.Points[s] - pointsWere[s]) * (1 - (1 - t) * (1 - t)));
        float bump = t is > 0 and < 1 ? 1 + .06f * MathF.Abs(MathF.Sin((float)now / 90)) : 1;
        Table.Shield(d, Box.Mid(b.X + 29, b.Y + 32, 40 * bump, 44 * bump), points);
        float x = b.X + 57, right = b.R - 9;
        bool predicts = see.Phase == SealedPhase.Predict && !see.Ready[s];
        var won = predicts ? "" : $"won {see.Won[s]}";
        float ww = d.Width("won 15", 14); // the name keeps its size
        d.Text(won, right, b.Y + 19, 14, Muted, 1);
        bool dealer = v.Dealer == s, bot = v.Players[s].Bot;
        float room = right - ww - 8 - x - (dealer ? 23 : 0) - (bot ? 21 : 0);
        float size = d.Fit(NameOf(s), room, 18, 14), nx = x + d.Text(d.Cut(NameOf(s), room, size), x, b.Y + 18, size, Ink) + 4;
        if (dealer) { d.Put("coin", new(nx, b.Y + 8, 20, 20)); nx += 23; }
        if (bot) d.Put("bot", new(nx, b.Y + 9, 18, 18));
        if (see.Doomsayer == s) {
            float w = d.Width("Doomsayer", 13, Face.Bold) + 18;
            d.Sheet(new(x, b.B - 32, w, 23), "#1d1622", 1, 0, Gold);
            d.Text("Doomsayer", x + 9, b.B - 20.5f, 13, Gold, 0, Face.Bold);
        } else if (predicts) d.Text("predicting…", x, b.B - 20, 14, Muted);
        else Row(d, see.Seals[s], x, b.B - 20, right - x, 24);
        Point(tutor?.Shows(s) == true, b);
        // What the round brought.
        if (!Results || v.History.Count == 0) return;
        int lost = v.History[^1].Penalty[s];
        var text = Words.Signed(lost);
        float up = app.Calm ? 0 : 1 - (float)Math.Clamp((now - scoresAt) / 300, 0, 1);
        var q = new Box(b.X + 2, b.Y - 25 + up * 14, d.Width(text, 18) + 14, 25);
        d.Sheet(q, Light, 2, 0);
        d.Text(text, q.Cx, q.Cy, 18, lost == 0 ? Green : Red, .5f);
    }

    // ---- the cards on the table -----------------------------------------------------------------------
    static float Askew(Card c) {
        int h = 0;
        foreach (char ch in c.Id) h = unchecked(h * 31 + ch);
        return (Math.Abs(h % 15) - 7) / 7f * Layout.Tilt;
    }
    void Trick() {
        if (trick.Count == 0) { app.Particles.Show(true); return; }
        if (nextBest is { } nb && now >= nextBestAt && best != nb) (best, bestAt) = (nb, now);
        bool said = done is not null && now >= done.SaidAt;
        float sweep = done is null ? 0 : (float)Math.Clamp((now - done.SweepAt) / SweepMs, 0, 1);
        float ShowT(Shown c) => (float)((now - c.At - (Land - 60)) / ShowMs(c.Card));
        bool Acts(Shown c) => !app.Calm && ShowT(c) is > 0 and < 1;
        Box tag = default;
        var acts = new List<Action>();
        // The nearer cards lie over the farther ones, and a character that is out stands before them all.
        foreach (var c in trick.OrderBy(c => Acts(c) ? 1 : 0).ThenBy(c => l.Places[Order(c.Seat)].Cy)) {
            var p = l.Places[Order(c.Seat)];
            float t = app.Calm ? 1 : (float)Math.Clamp((now - c.At) / Land, 0, 1), e = 1 - MathF.Pow(1 - t, 3), tx = l.Arena.X + p.Cx, ty = l.Arena.Y + p.Cy, z = p.Z * CW;
            float x = c.X + (tx - c.X) * e, y = c.Y + (ty - c.Y) * e - MathF.Sin(e * MathF.PI) * 26, size = c.Z + (z - c.Z) * e, deg = Askew(c.Card) + (1 - e) * (c.Seat == me ? -4 : 12);
            double a = 1;
            bool won = said && c.Seat == done!.Winner;
            if (sweep > 0) {
                var w = l.Places[Order(done!.Winner)];
                bool mine = done.Winner == me;
                float q = sweep * sweep, gx = l.Arena.X + (mine ? w.Cx : w.X), gy = l.Arena.Y + (mine ? w.Cy + 60 : w.Y);
                (x, y, size) = (x + (gx - x) * q, y + (gy - y) * q, size * (1 + ((mine ? 1.25f : .28f) - 1) * q));
                a = 1 - q;
            }
            var box = Box.Mid(x, y, CardW * size, CardH * size);
            if (t >= 1 && sweep == 0) d.Glow(x, box.B - 6, box.W * .7f, 26 * size / .6f, new(8, 6, 14, 150));
            if ((won || (best == c.Card && done is null)) && t >= 1 && a > .5) {
                d.Glow(x, y, box.W * .95f, box.H * .78f, Gold.At(.75 * (won || app.Calm ? 1 : .75f + .25f * MathF.Sin((float)now / 260))));
                if (won) d.Frame(box.Grow(5), 5, Gold);
            }
            if (Acts(c) && sweep == 0) { d.Card(c.Card, x, y, size, deg, empty: true); acts.Add(() => d.Character(c.Card, x, y, size, deg, ShowT(c))); } else d.Card(c.Card, x, y, size, deg, a);
            if (done is null ? best == c.Card : c.Seat == done.Winner) tag = box;
        }
        app.Particles.Show(true);
        foreach (var go in acts) go();
        if (best is null || sweep > 0 || tag.W == 0 || (done is not null && !said)) return;
        // "Winning" on the card that is best so far, "Wins!" when the trick is complete.
        bool small = tag.W < 62;
        var text = small ? "" : said ? "Wins!" : "Winning";
        float hop = app.Calm ? 1 : (float)Math.Clamp((now - (said ? done!.SaidAt : bestAt)) / 420, 0, 1), rise = said ? 0 : MathF.Sin(hop * MathF.PI) * 20 * (1 - hop * .4f), zoom = 1 + (said ? .3f : .12f) * MathF.Sin(hop * MathF.PI);
        float tw = small ? 30 : d.Width(text, 17) + 38, at = tag.B - 10 - rise;
        using var _ = d.With(1, zoom, tag.Cx, at);
        var b = Box.Mid(tag.Cx, at, tw, 30);
        d.Sheet(b, Gold, 3, 3);
        d.Fill(b.X + 3, b.Y + 3, b.W - 6, 12, "#ffe48a");
        d.Put("icon/star", new(small ? b.Cx - 8 : b.X + 9, b.Y + 6.5f, 16, 16), 1, Crimson);
        d.Text(text, b.X + 29, b.Cy, 17, Ink);
    }

    // ---- your hand ------------------------------------------------------------------------------------
    void Hand() {
        handAt.Clear();
        Card[] cards = [.. v.Hand.OrderBy(c => c.Order)];
        int n = cards.Length;
        if (n == 0) return;
        bool playing = myMove && v.Phase == SealedPhase.Playing && now - sentAt >= 60;
        float w = CardW * HandZoom, h = CardH * HandZoom, step = n == 1 ? 0 : Math.Min(w + 6, (d.W - 90 - w) / (n - 1)), x0 = d.W / 2 - step * (n - 1) / 2, y0 = d.H - 26 - h / 2;
        if (playing) d.Glow(d.W / 2, d.H - 16, d.W * .46f, 130, new(255, 214, 92, 120));
        d.Clip(new(16, 16, d.W - 32, d.H - 32));
        (int I, float X, float Y)? raised = null;
        for (int i = 0; i < n; i++) {
            // Dealt one after the other, from above.
            float t = app.Calm ? 1 : (float)Math.Clamp((now - roundAt - i * 70) / 500, 0, 1), e = 1 - MathF.Pow(1 - t, 3), x = x0 + i * step, y = y0 - 260 * (1 - e);
            if (t <= 0) continue;
            var c = cards[i];
            bool legal = playing && v.Legal.Contains(c);
            if (legal) {
                var id = $"card:{c}";
                moves.Add(id);
                if (ui.Hit(id, Box.Mid(x, y - 10, w, h + 20))) then = () => Mine(new SealedMove.Play(c));
                bool up = ui.Hover(id) || ui.Marked(id);
                y -= up ? 24 : 10;
                if (up) raised = (i, x, y);
            }
            handAt[c] = (x, y, HandZoom);
            if (raised?.I != i) d.Card(c, x, y, HandZoom, -14 * (1 - e), 1, playing && !legal ? (Color?)Color.Hex("#777082") : null);
            Point(raised?.I != i && goal == $"card:{c}", Box.Mid(x, y, w, h).Grow(-3));
        }
        if (raised is { } r) {
            d.Card(cards[r.I], r.X, r.Y, HandZoom);
            Point(goal == $"card:{cards[r.I]}", Box.Mid(r.X, r.Y, w, h).Grow(-3));
            if (ui.Marked($"card:{cards[r.I]}")) { var b = Box.Mid(r.X, r.Y, w, h); if (ui.Pad) d.Frame(b.Grow(8), 8, Light); d.Frame(b.Grow(ui.Pad ? 7 : 4), ui.Pad ? 5 : 4, Blue); }
        }
        // The keys for the cards, once somebody plays with the keyboard.
        if (ui.Keyboard && !ui.Pad && playing) {
            int k = 0;
            foreach (var c in cards) if (v.Legal.Contains(c)) { var (x, y, _) = handAt[c]; ui.Cap($"{++k}", x - w / 2 + 4, y + h / 2 - 34); }
        }
        d.Unclip();
    }
    void Herald() {
        if (herald is not { } h) return;
        double t = (now - h.At) / h.Ms;
        if (t >= 1) { herald = null; return; }
        if (app.Calm) t = .5; // it is there, and then it is gone
        float z = t < .12 ? .6f + .46f * (float)(t / .12) : t < .18 ? 1.06f - .06f * (float)((t - .12) / .06) : t < .82 ? 1 : 1 - .04f * (float)((t - .82) / .18), w = Math.Max(d.Width(h.Title, 40, gap: 1.6f), d.Width(h.Sub, 20)) + 76, y = l.Arena.Y + 215;
        using var _ = d.With((float)(t < .12 ? t / .12 : t < .82 ? 1 : (1 - t) / .18), z, d.W / 2, y);
        var b = Box.Mid(d.W / 2, y, w, 99);
        d.Sign(b, Wood);
        d.Text(h.Title, b.Cx, b.Y + 38, 40, Cream, .5f, gap: 1.6f);
        d.Text(h.Sub, b.Cx, b.Y + 71, 20, "#f7dc8c", .5f);
    }

    /// <summary>For the test robot: what to press now, as the Jester asks or as a bot would play in your place.</summary>
    public string? Wanted(Chance dice) {
        if (tutor is not null) return Goal(tutor.Goal(this, always: true));
        if (Results || !myMove) return null;
        var at = (v.Round, v.Phase, v.Hand.Count);
        if (plannedAt != at) (plannedAt, planned) = (at, SealedBot.Choose(v, dice));
        return Goal(planned);
    }
    (int, SealedPhase, int) plannedAt;
    SealedMove? planned;
}
