// The game table (table.tsx): shows a Game from your seat, lets the bots move after a short pause, and passes your moves on.
// The rules answer at once; what is on the screen follows in its own time: a card flies in, its character acts, a finished
// trick stays a while and goes to its winner, the results come up.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed partial class Table : IScreen {
    const int Land = 420, SaidAfter = Land + 130, TrickHold = 1500, EndHold = 1200, SweepMs = 450, CountMs = 1100, DealMs = 1600;

    sealed record Shown(int Seat, Card Card, double At, float X, float Y, float Z);
    sealed record Finished(int Winner, string Why, double SaidAt, double SweepAt, double GoneAt);

    readonly App app;
    readonly Draw d;
    readonly Ui ui;
    readonly int me;
    readonly Func<string, (Level, Persona?)> bots;
    string title;
    readonly Action again;
    Game g = null!;
    View v = null!;
    Layout l = null!;
    double now;

    readonly List<Shown> trick = [];
    Finished? done;
    double roundAt, botAt, sentAt = -1e9, scoresAt = -1e9, flippedAt = -1e9, shakeAt = -1e9;
    bool strong;
    Task<Move?>? thinking;
    int[] scoresWere = [];
    HashSet<Card> flipped = [];
    (string Title, string Sub, double At, double Ms, Color Back)? herald;
    /// <summary>The card that carries the "Winning" tag, and since when; and the one it is about to go to.</summary>
    Card? best, nextBest;
    double bestAt, nextBestAt;
    string? error;
    readonly Wheel wheel = new();
    SideBet? bet;
    int? betOn, swordAt;
    enum Menu { None, Main, Scores, Keys, Again, Leave, End }
    Menu menu;
    (string Id, Tip[] Tips, float Cx, float Y)? tip;
    bool pinned;
    readonly List<string> moves = [];
    string digits = "";
    double digitAt;

    /// <summary>`bots`: how a player plays, by id. `again`: starts the same game afresh. `net`: the game is on a server. `kept`: it goes on after the program was closed.</summary>
    public Table(App app, Game game, Func<string, (Level, Persona?)> bots, string title, Action again, Fight? fight = null, ICoach<Table, Move>? tutor = null, Net? net = null, RoadPlay? road = null, Kept<Game, Move>? kept = null) {
        (this.app, d, ui, this.bots, this.title, this.again, this.fight, this.tutor, this.net) = (app, app.Draw, app.Ui, bots, title, again, fight, tutor, net);
        (this.road, this.kept, unsaved) = (road, kept, kept is not null);
        now = ui.Now;
        coin = new(d);
        me = net?.Game?.You ?? Array.FindIndex(game.Players, p => p.Id == Battle.You);
        got = net?.Game;
        counter = tutor is not null || net is not null ? null : new(app, fight is null ? Opponents.Bots : Opponents.Bosses, road?.At.Run.FightId ?? kept?.Id);
        scoresWere = new int[game.Seats];
        Take(game);
        if (net is not null || road is { Fresh: false } || kept is { Fresh: false } || tutor is Watch { Fresh: false }) Rest();
        if (tutor is Watch { Fresh: false }) Lie();
    }

    public Game Game => g;
    /// <summary>The rules are open.</summary>
    public bool Reading => pinned;
    /// <summary>The last trick has gone: the results may be seen.</summary>
    public bool Settled => !Holding && road is not { Betting: true };
    public void Swap(Game next) => Take(next);
    readonly Fight? fight;
    /// <summary>Your statistics.</summary>
    readonly Counter? counter;

    // ---- the game goes on -----------------------------------------------------------------------------
    /// <summary>A new state: what does it change on the screen, and when do the bots go on?</summary>
    void Take(Game next) {
        var (was, saw) = (g, v);
        now = ui.Now;
        g = next;
        v = See(g);
        if (g.Duel is null) (tosses, tieAt) = (0, -1);
        (error, bet, betOn, swordAt) = (null, null, null, null);
        bool round = was is null || g.Round != was.Round || redealt;
        if (round) {
            roundAt = now;
            toDo.Clear();
            Paint();
            trick.Clear();
            done = null;
            (best, nextBest) = (null, null);
            // A lesson can begin in the middle of a trick.
            foreach (var p in g.Table) trick.Add(new(p.Seat, p.Card, now - 1e6, 0, 0, 0));
            if (g.Table.Count > 0) best = g.Table[Rules.Winner(g.Table, g.Trump.Suit)].Card;
            var (name, about) = v.Wild is { } w ? Words.Wheel(w) : ("", "");
            if (g.Round == 1) app.Sound.Play("round-start", 1200);
            app.Sound.Play("shuffle");
            for (int i = 0; i < Math.Min(g.Cards, 6); i++) app.Sound.Play("deal", 650 + i * 110, rate: .95 + Random.Shared.NextDouble() * .1);
            herald = tutor is not null && v.Wild is null ? null : redealt ? ("New cards!", "Everybody gets another hand", now, 1700, Wood) : v.Wild is null ? ($"Round {g.Round}", $"{Words.Count(g.Cards, "card")} each{(g.ToWin == g.Cards ? "" : $", {Words.Count(g.ToWin, "trick")}")}", now, 1700, Wood) : ($"{name}!", $"Round {g.Round} · {about}", now, 3000, Crimson);
        }
        if (was is not null && !round && was.HandFrom is null && g.HandFrom is not null) { herald = ("Chaos!", "Every hand passes to the left", now, 2300, Wood); app.Sound.Play("shuffle"); }
        // Half-blind: the cards that lay face down turn over.
        if (was is not null && !round && saw.HiddenCount > 0 && v.HiddenCount == 0) { flipped = g.HandFrom is null ? [.. v.Hand.Except(saw.Hand)] : []; flippedAt = now; }
        if (was is not null && g.Tricks.Count > was.Tricks.Count && !round) {
            bool end = g.Phase != Phase.Playing;
            var t = g.Tricks[^1];
            int hold = Math.Max((int)((end ? EndHold : TrickHold) * app.Prefs.Stay), Land - 60 + (app.Calm ? 0 : ShowMs(t.Cards[^1].Card)) + 80);
            done = new(t.Winner, Words.WhyWon(t.Cards, g.Trump.Suit), now + SaidAfter, now + hold, now + hold + (app.Calm ? 0 : SweepMs));
            if (t.Winner == me) app.Sound.Play("trick-won", hold - 300); // as the last character goes back in
            if (tutor is null) app.Sound.Play("sweep", hold, .7);
            if (end) { scoresWere = [.. g.History[^1].Totals.Zip(g.History[^1].Delta, (a, b) => a - b)]; scoresAt = done.GoneAt; }
        }
        botAt = now + Pause();
        thinking = null;
    }
    /// <summary>How long a bot waits before it moves, so that people can follow (botDelay in shared-types).</summary>
    double Pause() => g.Phase switch {
        Phase.Duel => 700 + (g.Duel!.Tosses.Length > 0 ? 3700 : 4000),
        // After a trick they wait for its cards to go. How fast they think, and how long the cards stay, is chosen in the Settings.
        Phase.Playing => 1100 * app.Prefs.Pace + (g.Table.Count == 0 && g.Tricks.Count > 0 ? Math.Max(500 + TrickHold * app.Prefs.Stay, app.Prefs.Stay < 1 && done is not null ? done.GoneAt - now : 0) : 0), Phase.AdjustBids => 900 * app.Prefs.Pace,
        _ => (g.Phase == Phase.Bidding ? 900 : 1000) * app.Prefs.Pace + (g.Bids.All(b => b is null) ? 2400 : 0),
    };
    bool Over => fight?.Over ?? g.Phase == Phase.GameOver;

    /// <summary>Pictures of the cards of this round that will be needed, painted a few at a time.</summary>
    readonly Queue<Action> toDo = [];
    void Paint() { foreach (var c in g.Hands.SelectMany(h => h).Concat(g.Table.Select(p => p.Card)).Concat(g.Trump.Card is { } up ? [up] : [])) foreach (var job in d.Prepare(c, HandZoom, .5f)) toDo.Enqueue(job); }
    /// <summary>The names in a battle go with the theme, also when it is changed during the battle.</summary>
    public bool Teaches => tutor is { Teaches: true };
    public void Dressed() {
        toDo.Clear();
        Paint();
        if (fight is null) return;
        fight.Dress();
        title = fight.Title;
        var players = Battle.Players(fight.Boss, g.Players[me].Name);
        g = g.Named(players);
        road?.Named(players);
        v = See(g);
    }
    void Prepare() {
        long start = System.Diagnostics.Stopwatch.GetTimestamp();
        while (toDo.Count > 0 && System.Diagnostics.Stopwatch.GetElapsedTime(start).TotalMilliseconds < 3) toDo.Dequeue()();
    }
    void Bots(double ms) {
        if (Paused) { botAt += ms; return; }
        if (net is not null) return; // everybody else is at the server
        if (tutor is { Own: false }) return; // the lesson says who plays what
        if (g.Turn is not { } seat || seat == me || Over) return;
        if (road is not null) { RoadBots(); return; }
        if (thinking is null) {
            var view = new View(g, seat);
            var (level, persona) = bots(g.Players[seat].Id);
            thinking = Task.Run(deal?.Bot(g) ?? (kept is { } game ? game.Bot : () => Bot.Choose(view, level, Random.Shared.NextDouble, persona)));
        }
        if (now < botAt || !thinking.IsCompleted) return;
        Do(seat, thinking.Result!);
    }
    public bool Paused => menu != Menu.None || pinned || asks is not null;
    /// <summary>A finished trick still lies there: nobody plays yet.</summary>
    bool Holding => done is not null && now < done.GoneAt;
    bool Sending => now - sentAt < 60 || Asking;

    /// <summary>Back from another page: the others don't play before you have seen the table again.</summary>
    public void Return() { botAt = Math.Max(botAt, ui.Now + 900); app.Go(this); }
    public void Do(int seat, Move m) {
        Game next;
        try { next = g.Apply(seat, m); } catch (RuleException e) { error = e.Message; app.Sound.Play("error"); return; }
        deal?.Moved(next, seat == me ? m : null);
        Further(seat, m);
        if (m is Move.Play p) Throw(seat, p.Card);
        if (seat == me) sentAt = now;
        Take(next);
    }
    /// <summary>
    /// Where a card lies: at its player's place; with stacked decks (EX10) smaller, and the second one half over the first, both
    /// in the place of one card.
    /// </summary>
    Place Lies(int seat, bool second) {
        var p = l.Places[Order(seat)];
        if (g.Config.PerTrick == 1) return p;
        int side = second ? 1 : -1;
        return p with { Z = p.Z * .76f, Cx = p.Cx + side * .14f * 158 * p.Z, Cy = p.Cy + side * .1f * 224 * p.Z };
    }
    bool IsSecond(Shown c) => trick.Find(x => x.Seat == c.Seat) is { } first && first.Card != c.Card;
    /// <summary>A card on its way to the table, as it stands before that.</summary>
    void Throw(int seat, Card card) {
        if (net is not null) foreach (var job in d.Prepare(card, HandZoom, .5f)) toDo.Enqueue(job); // nobody knew that it would come
        var place = Lies(seat, done is null && trick.Any(c => c.Seat == seat));
        var (x, y, z) = seat == me ? handAt.GetValueOrDefault(card, (d.W / 2, d.H - 80, HandZoom)) : (l.Arena.X + place.X + (place.Cx - place.X) * .1f, l.Arena.Y + place.Y + 34 * place.Z, .2f);
        if (done is not null) { trick.Clear(); done = null; best = null; }
        trick.Add(new(seat, card, now, x, y, z));
        (nextBest, nextBestAt) = (g.Table.Append(new(seat, card)).ElementAt(Rules.Winner([.. g.Table, new(seat, card)], g.Trump.Suit)).Card, now + Land + (trick.Count > 1 ? 380 : 120));
        // It lands, and its character comes out with its effects and its sound; the table shakes at the blow.
        float tx = l.Arena.X + place.Cx;
        app.Sound.Play("play", land: Land);
        Soon(now + Land - 60, () => { app.Effects.Play(card, tx, l.Arena.Y + place.Cy, place.Z * CW, now, "show"); app.Sound.Card(card, tx / d.W, "show"); });
        int force = app.Effects.Quake(card);
        if (force > 0) (shakeAt, strong) = (now + Land - 60 + ShowMs(card) * Art.Of(card).Show.Hit, force == 2);
    }
    void Mine(Move m) {
        if (net is not null) { Ask(m); return; }
        if (Sending || tutor?.Takes(this, m) == false) return;
        if (road is not null) { Mine(RoadMove.Of(m, g.Players)); return; }
        Do(me, m);
        tutor?.Moved(this);
    }
    /// <summary>Seats after you in turn order.</summary>
    int Order(int seat) => (seat - me + g.Seats) % g.Seats;
    string NameOf(int seat) => g.Players[seat].Name;
    string You(int seat) => seat == me ? "You" : NameOf(seat);
    string Whose(int seat) => seat == me ? "your" : $"{NameOf(seat)}'s";

    // ---- the picture ----------------------------------------------------------------------------------
    static readonly Color Dusk = new(255, 255, 255);
    const float HandZoom = .62f;
    /// <summary>On the Road your bag lies beside your hand: two cards to a trick make up to fourteen, and they lie closer together, in the room of seven.</summary>
    const int Widest = 7;
    readonly Dictionary<Card, (float, float, float)> handAt = [];
    bool myMove;
    /// <summary>In a lesson: the button the Jester points at.</summary>
    string? goal;

    /// <summary>What happens a little later, each at its time.</summary>
    readonly List<(double At, Action Go)> soon = [];
    void Soon(double at, Action go) => soon.Add((at, go));
    double before;
    public void Frame(double ms) {
        if (replay is not null) { Rerunning(ms); return; }
        (before, now) = (now, ui.Now);
        for (int i = 0; i < soon.Count; i++) if (now >= soon[i].At) { var go = soon[i].Go; soon.RemoveAt(i--); go(); }
        Receive();
        Prepare();
        Bots(ms);
        bool made = fight is { Making: true };
        var together = app.Save.Together();
        fight?.Update(this);
        // (How a battle ends is heard when its last blow has landed.)
        if (made && fight is { Making: false, Over: true } && g.Phase != Phase.Duel) app.Sound.Play(fight.Won ? "game-over" : "round-bad");
        if (tutor is not null) { HoldTrick(); tutor.Update(this, ms); }
        goal = Goal();
        counter?.Look(g, me, Over ? fight?.Won ?? g.Winner == me : null);
        Honour();
        Keep();
        together.Dispose();
        if (done is not null && now >= done.GoneAt && trick.Count > 0) trick.Clear();
        moves.Clear();
        Parts.Clear();
        bool many = g.Seats > 6;
        // Plates that need a line more while cards lie on the table have the room for it from the start. In half-blind the line is gone by then.
        bool more = Teamed || road is { Sees: true } || ((g.Config.Mods | g.Mods) & (Mods.Chaos | Mods.SideBets | Mods.DoubleEdge)) != 0;
        bool extra = g.Config.ForbidEvenBids || (g.Config.Mods & (Mods.HalfBlind | Mods.Chaos | Mods.Wheel)) != 0;
        // In a lesson the words have a row of their own below the table; with narrower plates the cards are much bigger there.
        l = Layout.For(g.Seats, d.W, tutor is null ? d.H : d.H - CoachRoom, fight is not null, many ? 158 : g.Seats > 4 ? 212 : tutor is null ? 244 : more ? 222 : 200, (many ? 54 : 61) + (more ? 22 : 0), tutor is not null ? tutor.Free ? 74 : 16 : extra ? 152 : 128, tutor is null ? 0 : 112, fight is null ? 0 : many ? 16 : 48);
        Grow(ms);
        bool wasMine = myMove;
        myMove = g.Turn == me && !Holding && !Over && g.Phase != Phase.Duel && (tutor?.Asks ?? true);
        if (myMove && !wasMine) app.Sound.Play("turn");
        if (before < scoresAt && now >= scoresAt) Scored();

        Shake();
        Room();
        bool results = Results;
        Stakes();
        for (int k = g.Seats - 1; k >= 0; k--) Seat((me + k) % g.Seats);
        Notes();
        Trick();
        StakeWord();
        if (!results) { Hand(); Bag(); }
        if (tutor is null && !results && fight is not { Making: true }) Panel(ms);
        if (tutor is not null && !results) Coach(ms);
        Reveal();
        Herald();
        if (results) {
            d.Fill(16, 16, d.W - 32, d.H - 32, new(10, 7, 16, 130));
            if (Tossing) Toss(); else Summary();
            if (tutor is not null) Coach(ms);
        }
        TopBar();
        fight?.Dim();
        fight?.Bar(this);
        // (The frame stays where it is when the table shakes.)
        var (dx, dy) = (d.Dx, d.Dy);
        (d.Dx, d.Dy) = (0, 0);
        d.TornEdge(new(16, 16, d.W - 32, d.H - 32), 16);
        (d.Dx, d.Dy) = (dx, dy);
        fight?.Show(id => id.StartsWith("seat:", StringComparison.Ordinal) ? PlateOf(Array.FindIndex(g.Players, p => p.Id == id[5..])) : bag.TryGetValue(id, out var b) ? b : null);
        if (fight is { Making: true }) Parts.Add(("blow", Box.Mid(d.W / 2, d.H / 2, 300, 120)));
        app.Particles.Show(false);
        Popup();
        PowerAsk();
        Keys();
        Menus();
        // What was pressed happens now, when everything of this frame has been drawn.
        var act = then;
        then = null;
        act?.Invoke();
    }
    Action? then;
    /// <summary>The round is over, its last trick has gone, and in a battle its blow has landed: time for the results.</summary>
    /// <summary>The music leans back for bids and results, and forward while cards are played. It waits for the last trick and for the blow, like the results.</summary>
    public string Mood {
        get {
            string moment = Results && g.Phase != Phase.Duel ? "rest" : g.Phase is Phase.Playing or Phase.RoundOver or Phase.GameOver or Phase.Duel ? "play" : "calm";
            if (fight is not null) return !fight.Low || moment == "rest" ? $"boss-{moment}" : moment == "calm" ? "boss-low-calm" : "boss-low";
            return moment == "play" && g.Config.Rounds > 1 && g.Round == g.Config.Rounds ? "table-last" : $"table-{moment}";
        }
    }
    public bool Results => (g.Phase is Phase.RoundOver or Phase.GameOver or Phase.Duel || Over) && !Holding && fight is not { Making: true };
    /// <summary>Since when they are there.</summary>
    double ResultsAt => Math.Max(scoresAt, fight?.ToldAt ?? -1e9);

    /// <summary>The points of a round come in: a jingle, and coins or smoke over every shield.</summary>
    void Scored() {
        var last = g.History[^1];
        bool good = last.Delta[me] >= 0;
        app.Sound.Play(Over && g.Phase != Phase.Duel && fight is not { Making: true } ? fight is { Won: false } ? "round-bad" : "game-over" : good ? "round-good" : "round-bad");
        app.Sound.Play(good ? "score-up" : "score-down", 250);
        if (good) app.Sound.Play("coins", 400);
        for (int k = 0; k < g.Seats; k++) {
            if (!Scores(k)) continue;
            int s = k, d1 = last.Delta[s];
            Soon(now + 200 + k * 120, () => {
                app.Particles.Score(PlateOf(s).X + 29, PlateOf(s).Y + 26, d1 >= 0);
                if (d1 > 0) app.Sound.Play("chip", 0, .5, .9 + s * .05);
            });
        }
    }

    /// <summary>The room is so much larger while the table shakes that nothing shows at the edges of the window.</summary>
    float wider;
    void Shake() {
        wider = 0;
        if (app.Calm || !app.Prefs.Shake) return;
        if (fight?.Nudge is { Room: > 0 } n) { (d.Dx, d.Dy, wider) = (n.X, n.Y, 2 * (n.Far + 2) / d.H * n.Room); return; }
        double t = (now - shakeAt) / (strong ? 520 : 380);
        if (t is < 0 or > 1) return;
        float k = (float)(1 - t) * (strong ? 9 : 5);
        (d.Dx, d.Dy, wider) = (MathF.Sin((float)t * 40) * k, MathF.Cos((float)t * 53) * k * .7f, 2 * k / d.H);
    }

    void Room() {
        bool battle = fight is not null;
        float shape = d.W / d.H;
        var room = Art.Rooms.Where(r => r.Battle == battle).MinBy(r => Math.Abs((float)r.W / r.H - shape))!;
        var name = $"room/{room.W}x{room.H}{(battle ? "b" : "")}";
        var pic = d.Pic(name);
        var box = Box.Mid(d.W / 2, d.H / 2, (d.W - 32) * (1 + wider), (d.H - 32) * (1 + wider));
        float kx = box.W / pic.W, ky = box.H / pic.H;
        d.Put(pic, box);
        foreach (var part in room.Live) {
            int n = app.Calm ? 0 : (int)(now / part.Ms), i = part.Jumpy ? (int)((uint)(n * 7919 + n / 3 * 104729) % (uint)part.Frames) : n % part.Frames;
            var p = d.Pic($"{name}/{part.I}/{i}");
            d.Put(p, new(box.X + part.X * kx, box.Y + part.Y * ky, p.W * kx, p.H * ky));
        }
        Honours.Cloth(d, name, box);
    }

    void Seat(int s) {
        var p = l.Places[Order(s)];
        bool active = g.Turn == s && !(replay is { } r && laid == r.Cards.Length) && !Results && g.Phase != Phase.Duel, small = g.Seats > 6;
        var b = PlateOf(s);
        Color back = s == me ? "#fff6dd" : Light;
        using var beat_ = d.With(1, s == me ? Beat() : 1, b.Cx, b.Cy);
        StakeLight(s, b, active);
        var side = fight?.Tag(g.Players[s].Id);
        if (Teamed) d.Fill(b.Grow(4), Words.Teams[g.TeamOf(s)].Colour);
        if (fight is { Marked: true }) d.Fill(b.Grow(4), s == me || side is { Yours: true } ? "#2f8f45" : "#b3281c"); // the colours of the life bars
        if (active) {
            float beat = app.Calm ? 3 : 3 + .6f * MathF.Sin((float)now / 180);
            d.Fill(b.Grow(beat + 3) with { Y = b.Y - beat - 3 + 4 }, Ink);
            d.Fill(b.Grow(beat + 3), Ink); d.Fill(b.Grow(beat), Gold);
        }
        if (s == me && Honours.Framing && !active) d.Fill(b.Grow(2) with { H = b.H + 8 }, Ink);
        d.Sheet(b, back, 3, active ? 0 : 4);
        StakePlate(s, b);
        if (s == me) Honours.Frame(d, b, false);
        if (active) {
            var flag = s == me ? "YOUR TURN" : "TURN";
            float fw = d.Width(flag, 11, Face.Bold, .9f) + 18;
            d.Sheet(new(b.X, b.Y - 20, fw, 21), Crimson, 2, 0);
            d.Text(flag, b.X + 9, b.Y - 9.5f, 11, Cream, 0, Face.Bold, .9f);
        }
        // The shield with the points; they count up when a round is over.
        float t = app.Calm ? 1 : (float)Math.Clamp((now - scoresAt) / CountMs, 0, 1);
        int score = t >= 1 ? g.Scores[s] : (int)MathF.Round(scoresWere[s] + (g.Scores[s] - scoresWere[s]) * (1 - (1 - t) * (1 - t)));
        if (now < scoresAt) score = scoresWere[s];
        float sw = small ? 34 : 40, sh = sw * 1.1f, bump = t is > 0 and < 1 && now >= scoresAt ? 1 + .06f * MathF.Abs(MathF.Sin((float)now / 90)) : 1;
        var shield = Box.Mid(b.X + (small ? 6 : 9) + sw / 2, b.Y + (small ? 27 : 30.5f), sw * bump, sh * bump);
        if (Scores(s)) Shield(shield, score);
        float x = Scores(s) ? shield.Cx + sw / 2 + 8 : b.X + 10, room = b.R - x - 8;
        // Name, dealer's coin, robot.
        bool dealer = g.Dealer == s, bot = s != me && IsBot(s);
        string? tag = Away(s);
        float extras = (dealer ? 23 : 0) + (bot ? 21 : 0) + (tag is null ? 0 : d.Width(tag, 12, Face.Bold, .5f) + 5);
        var name = NameOf(s);
        float size = d.Fit(name, room - extras, small ? 16 : 18, 14);
        float nx = x + d.Text(d.Cut(name, room - extras, size), x, b.Y + (small ? 18 : 19), size, Ink) + 4;
        if (dealer) { d.Put("coin", new(nx, b.Y + (small ? 8 : 9), 20, 20)); nx += 23; }
        if (bot) d.Put("bot", new(nx, b.Y + (small ? 9 : 10), 18, 18));
        if (tag is not null) d.Text(tag, nx, b.Y + 20, 12, Muted, 0, Face.Bold, .5f);
        Pips(s, x, b.Y + (small ? 38 : 42));
        // Who it is stands beside the bid, so that the name has its line for itself.
        if (side is { } it) {
            float tw = d.Width(it.Text, 12, Face.Bold, .5f) + 12;
            var at = new Box(b.R - 8 - tw, b.Y + (small ? 29.5f : 33), tw, 18);
            d.Fill(at, it.Yours ? "#23682f" : Crimson);
            d.Text(it.Text, at.X + 6, at.Cy + .5f, 12, Cream, 0, Face.Bold, .5f);
        }
        if (Rate(s) is { } rate) d.Text(rate, b.R - 10, b.Y + 42, char.IsDigit(rate[0]) ? 17 : 14, Muted, 1);
        if (grown[s] > Line * .6f) Marks(s, b);
        Point(tutor is not null && (tutor.Shows(s) || (tutor.Shows("bet") && v.MySideBet?.Target == s)), b);
        // What the round brought.
        if (Results && Scores(s) && g.History.Count > 0 && now - scoresAt >= 0) {
            int delta = g.History[^1].Delta[s];
            var text = Words.Signed(delta);
            float w = d.Width(text, 18) + 14, up = app.Calm ? 0 : 1 - (float)Math.Clamp((now - scoresAt) / 300, 0, 1);
            var q = new Box(b.X + 2, b.Y - 25 + up * 14, w, 25);
            if (fight is not null && q.Y < l.Arena.Y - 4) q = new(b.X - w + 3 + up * 14, b.Y + 8, w, 25); // under the life bars: beside the plate
            d.Sheet(q, Light, 2, 0);
            d.Text(text, q.Cx, q.Cy, 18, delta >= 0 ? Green : Red, .5f);
        }
    }
    void Shield(Box b, int score) => Shield(d, b, score);
    public static void Shield(Draw d, Box b, int score) {
        d.Put("shield", b);
        float k = b.W / 40;
        var text = score is > 9999 ? "9999" : score < -999 ? "-999" : score.ToString();
        float gap = text.Length > 3 ? 1 : 2, w = text.Sum(c => Art.Picture($"digit/{c}").W + gap) - gap, x = MathF.Floor((40 - w) / 2);
        foreach (char c in text) {
            var p = Art.Picture($"digit/{c}");
            d.Put(score < 0 ? $"digit/-/{c}" : $"digit/{c}", new(b.X + x * k, b.Y + 13 * k, p.W * k, p.H * k));
            x += p.W + gap;
        }
    }
    /// <summary>Bid and tricks: gold for a trick won, empty for one still needed, crossed for one too many.</summary>
    void Pips(int s, float x, float y) {
        int won = Won(s);
        if (v.PlayBids[s] is { } bid) Pips(d, bid, won, x, y, stood[s]); else d.Text(won > 0 ? $"won {won}" : "bidding…", x, y, 14, Muted);
    }
    public static void Pips(Draw d, int bid, int won, float x, float y, Stand? stand = null) {
        int n = Math.Max(bid, won);
        if (n == 0) { d.Text("bid 0", x, y, 14, stand == Stand.Exact ? Green : Muted); return; }
        if (n > 6) { d.Text($"{won} of {bid}", x, y, 16, won > bid ? Red : stand == Stand.Exact ? Green : Ink); return; }
        for (int i = 0; i < n; i++) {
            var b = new Box(x + i * 14, y - 6, 11, 11);
            d.Sheet(b, i < Math.Min(bid, won) ? stand == Stand.Exact ? "#78c257" : Gold : i < bid ? Light : Red, 2, 0, stand == Stand.Short && i >= won && i < bid ? (Color?)Red : null);
            if (i < bid) continue;
            // One too many: a cross on red.
            for (float k = 0; k < 6; k++) { d.Fill(b.X + 2 + k, b.Y + 2 + k, 2, 1.01f, Cream); d.Fill(b.X + 7 - k, b.Y + 2 + k, 2, 1.01f, Cream); }
            d.Fill(b.X + 7.5f, b.Y + 8, 1.5f, 1, Cream); d.Fill(b.X + 2, b.Y + 8, 1.5f, 1, Cream);
        }
    }
    /// <summary>The line below: team, whose cards are played, a changed bid, your side bet, cards this player can't see.</summary>
    void Marks(int s, Box b) {
        float x = b.X + 9, y = b.B - 25, right = b.R - 7;
        void Mark(string text, Color back, Color ink) {
            text = d.Cut(text, right - x - 12, 11, Face.Bold);
            float w = d.Width(text, 11, Face.Bold) + 12;
            d.Sheet(new(x, y, w, 17), back, 1, 0);
            d.Text(text, x + 6, y + 8.5f, 11, ink, 0, Face.Bold);
            x += w + 4;
        }
        var unseen = v.OthersHidden[s];
        bool bet = v.MySideBet?.Target == s, changed = g.OriginalBids[s] is { } first && g.Bids[s] != first, passed = g.HandFrom is not null;
        if (Teamed) Mark(unseen.Count > 0 || bet || changed || passed ? Words.Teams[g.TeamOf(s)].Name : $"Team {Words.Teams[g.TeamOf(s)].Name}", Words.Teams[g.TeamOf(s)].Colour, White);
        if (bet) Mark($"{(unseen.Count > 0 ? "bet" : "your bet")}: {v.MySideBet!.Value.Tricks}", Plum, Gold);
        if (changed) Mark($"{(passed ? "bid " : "")}was {g.OriginalBids[s]}", White, Crimson);
        if (passed) {
            var from = g.HandFrom![s] == me ? "Your" : NameOf(g.HandFrom[s]) + "'s";
            // A long name: the first word of it will do.
            if (d.Width(from + " cards", 11, Face.Bold) + 12 > right - x && !from.StartsWith("The ")) from = from.Split(' ')[0].Replace("'s", "") + "'s";
            Mark(from + " cards", "#f6d6a8", "#5a2a0a");
        }
        if (unseen.Count == 0) return;
        float need = unseen.Sum(c => c.IsNumber ? 37 : 23), label = d.Width("can't see", 11, Face.Small) + 5;
        // On the Road you may see more than what they can't see themselves (Bag in RoadTable.cs).
        if (road is { Sees: true } && g.Hidden[s].Count == 0) label = d.Width("you see", 11, Face.Small) + 5;
        if (right - x >= need + label) x += d.Text(road is { Sees: true } && g.Hidden[s].Count == 0 ? "you see" : "can't see", x, y + 9, 11, "#6b5a40", 0, Face.Small) + 5;
        if (need > right - x) { Narrow(unseen, x, y - 1, right - x); return; }
        foreach (var c in unseen) {
            if (c.IsNumber) {
                var suit = Art.Of(c.Suit);
                d.Sheet(new(x, y - 1, 34, 19), suit.Pale, 2, 0, suit.Dark);
                d.Text(c.Rank.ToString(), x + 12, y + 8.5f, 14, suit.Dark, .5f);
                d.Icon(c.Suit, x + 25, y + 8.5f, 12);
                x += 37;
            } else {
                bool z = c.Kind == Kind.Wizard;
                d.Sheet(new(x, y - 1, 20, 19), z ? Plum : "#e6dcf2", 2, 0, z ? Gold : "#7a55b0");
                d.Text(z ? "Z" : "N", x + 10, y + 8.5f, 14, z ? Gold : "#6a4699", .5f);
                x += 23;
            }
        }
    }
    /// <summary>In the middle of an empty table: who begins.</summary>
    void Notes() {
        if (g.Phase != Phase.Playing || trick.Count > 0 || Holding || Announcing || Replaced) return; // (that a bot plays for you needs its room)
        var text = g.Tricks.Count > 0 ? $"Last trick won by {(g.Tricks[^1].Winner == me ? "you" : NameOf(g.Tricks[^1].Winner))}" : $"{(g.Turn == me ? "You lead" : $"{NameOf(g.Turn!.Value)} leads")} the first trick";
        // Above the turn wheel, wherever that has its place.
        float wheelY = l.WordsY - Desktop.Wheel.H - (tutor is not null ? 0 : g.HandFrom is null ? 62 : 90), y = Math.Min(l.Arena.Y + 128, wheelY - 11), w = d.Width(text, 18);
        Parts.Add(("note", new(d.W / 2 - w / 2, y - 8, w, 16)));
        d.Text(text, d.W / 2, y, 18, new Color(236, 220, 179, 170), .5f);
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
        var out_ = new List<Action>();
        // The nearer cards lie over the farther ones, and a character that is out stands before them all.
        foreach (var c in trick.OrderBy(c => Acts(c) ? 1 : 0).ThenBy(c => Lies(c.Seat, IsSecond(c)).Cy)) {
            var p = Lies(c.Seat, IsSecond(c));
            float t = app.Calm ? 1 : (float)Math.Clamp((now - c.At) / Land, 0, 1), e = 1 - MathF.Pow(1 - t, 3), tx = l.Arena.X + p.Cx, ty = l.Arena.Y + p.Cy, z = p.Z * CW;
            float x = c.X + (tx - c.X) * e, y = c.Y + (ty - c.Y) * e - MathF.Sin(e * MathF.PI) * 26, size = c.Z + (z - c.Z) * e, deg = Askew(c.Card) + (1 - e) * (c.Seat == me ? -4 : 12);
            double a = 1;
            bool won = said && c.Seat == done!.Winner && (g.Config.PerTrick == 1 || best == c.Card);
            if (sweep > 0) {
                var w = l.Places[Order(done!.Winner)];
                bool mine = done.Winner == me;
                float q = sweep * sweep, gx = l.Arena.X + (mine ? w.Cx : w.X), gy = l.Arena.Y + (mine ? w.Cy + 60 : w.Y);
                (x, y, size) = (x + (gx - x) * q, y + (gy - y) * q, size * (1 + ((mine ? 1.25f : .28f) - 1) * q));
                a = 1 - q;
            }
            var box = Box.Mid(x, y, CardW * size, CardH * size);
            if (t >= 1 && sweep == 0) d.Glow(x, box.B - 6, box.W * .7f, 26 * size / .6f, new(8, 6, 14, 150)); // its shadow on the cloth
            if ((won || (best == c.Card && done is null)) && t >= 1 && a > .5) {
                float beat = won || app.Calm ? 1 : .75f + .25f * MathF.Sin((float)now / 260);
                d.Glow(x, y, box.W * .95f, box.H * .78f, Gold.At(.75 * beat));
                if (won) d.Frame(box.Grow(5), 5, Gold);
            }
            if (Acts(c) && sweep == 0) { d.Card(c.Card, x, y, size, deg, empty: true); out_.Add(() => d.Character(c.Card, x, y, size, deg, ShowT(c))); } else d.Card(c.Card, x, y, size, deg, a);
            if (best == c.Card || (done is not null && c.Seat == done.Winner && g.Config.PerTrick == 1)) tag = box;
        }
        // What a character throws about lies partly behind it, but over all the cards.
        app.Particles.Show(true);
        foreach (var go in out_) go();
        if (best is null || sweep > 0 || tag.W == 0 || (done is not null && !said && !trick.Any(c => c.Seat == done.Winner && c.Card == best))) return;
        if (done is not null && !said) return;
        WinTag(tag, done is not null);
    }
    const float CW = 150 / CardW;
    void WinTag(Box card, bool final) {
        bool small = card.W < 62;
        var text = small ? "" : final ? "Wins!" : "Winning";
        double since = now - (final ? done!.SaidAt : bestAt);
        float hop = app.Calm ? 1 : (float)Math.Clamp(since / 420, 0, 1), up = final ? 0 : MathF.Sin(hop * MathF.PI) * 20 * (1 - hop * .4f), z = 1 + (final ? .3f : .12f) * MathF.Sin(hop * MathF.PI);
        float w = small ? 30 : d.Width(text, 17) + 38, y = card.B - 10 - up;
        using var _ = d.With(1, z, card.Cx, y);
        var b = Box.Mid(card.Cx, y, w, 30);
        d.Sheet(b, Gold, 3, 3);
        d.Fill(b.X + 3, b.Y + 3, b.W - 6, 12, "#ffe48a");
        d.Put("icon/star", new(small ? b.Cx - 8 : b.X + 9, b.Y + 6.5f, 16, 16), 1, Crimson);
        d.Text(text, b.X + 29, b.Cy, 17, Ink);
    }

    // ---- your hand ------------------------------------------------------------------------------------
    void Hand() {
        handAt.Clear();
        Card[] cards = [.. v.Hand.OrderBy(c => c.Order)];
        int n = cards.Length + v.HiddenCount;
        if (n == 0) return;
        bool playing = myMove && g.Phase == Phase.Playing && !Sending;
        float w = CardW * HandZoom, h = CardH * HandZoom, step = n == 1 ? 0 : Math.Min(w + 6, (road is null ? d.W - 90 - w : (Widest - 1) * (w + 6)) / (n - 1)), x0 = d.W / 2 - (step * (n - 1)) / 2, y0 = d.H - 26 - h / 2;
        if (myMove) d.Glow(d.W / 2, d.H - 16, d.W * .46f, 130, new(255, 214, 92, 120));
        d.Clip(new(16, 16, d.W - 32, d.H - 32));
        (int I, float X, float Y)? raised = null;
        for (int i = 0; i < n; i++) {
            float x = x0 + i * step, y = y0;
            // Dealt one after the other, from above.
            float t = app.Calm ? 1 : (float)Math.Clamp((now - roundAt - i * 70) / 500, 0, 1), e = 1 - MathF.Pow(1 - t, 3);
            if (t <= 0) continue;
            float deg = -14 * (1 - e);
            y -= 260 * (1 - e);
            if (i >= cards.Length) { d.Back(x, y, HandZoom, deg, .92 * Math.Min(1, t * 2)); Point(tutor?.Shows("face-down") == true && t >= 1, Box.Mid(x, y, w, h)); continue; }
            var c = cards[i];
            bool legal = playing && v.Legal.Contains(c);
            var id = $"card:{c}";
            if (legal) {
                moves.Add(id);
                if (ui.Hit(id, Box.Mid(x, y - 10, w, h + 20))) { then = () => Mine(new Move.Play(c)); }
                bool up = ui.Hover(id) || ui.Marked(id);
                y -= up ? 24 : 10;
                if (up) raised = (i, x, y);
            }
            handAt[c] = (x, y, HandZoom);
            float turn = flipped.Contains(c) && !app.Calm ? (float)Math.Clamp((now - flippedAt) / 500, 0, 1) : 1;
            if (raised?.I == i) continue;
            if (turn < .5f) d.Back(x, y, HandZoom, deg, wide: Math.Max(.05f, 1 - 2 * turn)); else d.Card(c, x, y, HandZoom, deg, 1, playing && !legal ? (Color?)Color.Hex("#777082") : null, wide: Math.Max(.05f, 2 * turn - 1));
            Point(goal == id, Box.Mid(x, y, w, h).Grow(-3));
        }
        if (raised is { } r) {
            var c = cards[r.I];
            d.Card(c, r.X, r.Y, HandZoom);
            Point(goal == $"card:{c}", Box.Mid(r.X, r.Y, w, h).Grow(-3));
            if (ui.Marked($"card:{c}")) { var b = Box.Mid(r.X, r.Y, w, h); if (ui.Pad) d.Frame(b.Grow(8), 8, Light); d.Frame(b.Grow(ui.Pad ? 7 : 4), ui.Pad ? 5 : 4, Blue); }
        }
        // The keys for the cards, once somebody plays with the keyboard.
        if (ui.Keyboard && !ui.Pad && playing) {
            int k = 0;
            for (int i = 0; i < cards.Length; i++) if (v.Legal.Contains(cards[i])) {
                var (x, y, _) = handAt[cards[i]];
                k++;
                if (step > 24) ui.Cap(k.ToString(), x - w / 2 + 4, y + h / 2 - 34);
            }
        }
        d.Unclip();
    }

    // ---- trump comes up -------------------------------------------------------------------------------
    const int BackMs = 420, FaceMs = 1800, FlyMs = 560;
    /// <summary>How long it flies to its chip; with less motion not at all: the card is there, face up, and then it is gone.</summary>
    double Fly => app.Calm ? 0 : FlyMs;
    bool Revealing => now < revealEnd;
    /// <summary>The round is being announced, then trump: the words wait until everybody has seen it.</summary>
    bool Announcing => (herald is { } h && now < h.At + h.Ms - 200) || now < revealEnd - Fly / 2;
    double revealEnd;
    int revealed = -1;
    double revealAt;
    int TrumpKey => g.Round * 100 + (g.Phase == Phase.ChooseTrump ? 1 : g.Trump.ByDealer ? 2 : 0) + (road is not null && g.Trump.Suit is { } s ? 10 * ((int)s + 1) : 0);
    void Reveal() {
        if (before < revealEnd && now >= revealEnd && revealed >= 0 && !app.Calm) app.Sound.Play("chip"); // it has landed on its chip
        int key = TrumpKey;
        if ((tutor is null ? g.Phase is Phase.ChooseTrump or Phase.Bidding : tutor.Shows("trump")) && key != revealed) {
            bool turned = revealed / 100 == g.Round; // the Weathercock
            revealed = key;
            revealAt = now + (turned || g.Trump.ByDealer || tutor is not null ? 0 : g.Wild is null ? 1600 : 2850);
            revealEnd = revealAt + BackMs + FaceMs + Fly;
        }
        if (!Revealing) return;
        if ((tutor is null ? g.Phase != Phase.Bidding && g.Phase != Phase.ChooseTrump : !tutor.Shows("trump")) && now < revealEnd - Fly) revealEnd = now + Fly; // cards are being played: off with it
        double t = now - revealAt, fly = app.Calm ? 0 : 1 - (revealEnd - now) / FlyMs, faceAt = app.Calm ? 0 : BackMs;
        if (before - revealAt < faceAt && t >= faceAt) app.Sound.Play("page");
        if (t < 0) return;
        var tr = g.Trump;
        float cx = d.W / 2, cy = l.Arena.Y + (tutor is null ? 182 : 134), z = .95f;
        Color dark = tr.Suit is { } s ? Art.Of(s).Dark : Gold;
        bool back = t < faceAt;
        double a = 1;
        if (fly > 0) {
            float e = (float)(fly * fly * (3 - 2 * fly));
            var to = chipCard;
            cx += (to.Cx - cx) * e; cy += (to.Cy - cy) * e + MathF.Sin(e * MathF.PI) * 20; z += (to.W / CardW - z) * e;
        } else if (!back && !app.Calm) Rays(cx, cy, (t - BackMs) / 2600, dark.Mix("#ffe9a8", .45));
        float drop = back ? 1 - (float)Math.Clamp(t / 300, 0, 1) : 0, turn = back ? 1 - (float)Math.Clamp((t - 300) / 120, 0, 1) : app.Calm ? 1 : (float)Math.Clamp((t - BackMs) / 160, 0, 1);
        if (tr.Card is { } c) {
            if (back) d.Back(cx, cy - 46 * drop, z * (1 - .3f * drop), 0, 1 - drop, Math.Max(.04f, turn)); else d.Card(c, cx, cy, z, 0, a, wide: Math.Max(.04f, turn));
        }
        if (fly > .25) return;
        // What it means.
        string dealer = g.Dealer == me ? "You" : NameOf(g.Dealer);
        bool choosing = g.Phase == Phase.ChooseTrump;
        var head = back ? "Trump is…" : tr.Suit is { } x ? $"{Words.SuitName(x)} is trump" : choosing ? Theme.Say("A Sorcerer!") : "No trump";
        var sub = back ? "" : tr.Suit is not null ? tr.ByDealer ? $"{dealer} chose it" : "It beats every other colour" : choosing ? $"{dealer} {(g.Dealer == me ? "choose" : "chooses")} the trump colour"
            : $"{(tr.Card is null ? "Last round: the" : "The")} colour that is led {(tr.LeadColour ? "is the one to beat" : "wins")}";
        float w = Math.Max(d.Width(head, 32) + (tr.Suit is null || back ? 0 : 40), d.Width(sub, 18)) + 52, y = tr.Card is null ? cy : cy + 158;
        using var _ = d.With(fly > 0 ? 1 - (float)fly * 4 : 1);
        var b = Box.Mid(cx, y, w, 80);
        d.Sheet(b, dark, 4, 5);
        d.Fill(b.Grow(-7), Light);
        float hw = d.Width(head, 32);
        if (tr.Suit is { } q && !back) { d.Icon(q, cx - hw / 2 - 2, b.Y + 29, 30); d.Text(head, cx - hw / 2 + 20, b.Y + 29, 32, dark); } else d.Text(head, cx, b.Y + 29, 32, tr.Suit is null || back ? Ink : dark, .5f);
        d.Text(sub, cx, b.Y + 58, 18, Ink, .5f);
    }
    void Rays(float cx, float cy, double t, Color c) {
        if (t is < 0 or > 1) return;
        double a = t < .14 ? t / .14 * .85 : t < .8 ? .85 - (t - .14) * .38 : .6 * (1 - t) / .2;
        float size = (t < .14 ? .3f + .7f * (float)(t / .14) : 1) * 230, turn = (float)t * .87f;
        for (int i = 0; i < 15; i++) {
            float p = i * MathF.Tau / 15 + turn, q = p + 9 * MathF.PI / 180;
            d.Triangles([(cx, cy, c.At(a)), (cx + MathF.Cos(p) * size, cy + MathF.Sin(p) * size, c.At(0)), (cx + MathF.Cos(q) * size, cy + MathF.Sin(q) * size, c.At(0))]);
        }
    }

    void Herald() {
        if (herald is not { } h) return;
        double t = (now - h.At) / h.Ms;
        if (t >= 1) { herald = null; return; }
        if (app.Calm) t = .5; // it is there, and then it is gone
        float z = t < .12 ? .6f + .46f * (float)(t / .12) : t < .18 ? 1.06f - .06f * (float)((t - .12) / .06) : t < .82 ? 1 : 1 - .04f * (float)((t - .82) / .18);
        double a = t < .12 ? t / .12 : t < .82 ? 1 : (1 - t) / .18;
        float w = Math.Max(d.Width(h.Title, 40, gap: 1.6f), d.Width(h.Sub, 20)) + 76, y = l.Arena.Y + 215 - (t > .82 ? 24 * (float)((t - .82) / .18) : 0);
        using var _ = d.With((float)a, z, d.W / 2, y);
        var b = Box.Mid(d.W / 2, y, w, 99);
        d.Sign(b, h.Back);
        d.Text(h.Title, b.Cx, b.Y + 38, 40, Cream, .5f, gap: 1.6f);
        d.Text(h.Sub, b.Cx, b.Y + 71, 20, "#f7dc8c", .5f);
    }
}
