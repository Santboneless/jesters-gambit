// Online (online.tsx, D-120): what this program knows of the room it sits in, the page to get into one, and the room before
// the game. Ranked play has a page of its own (RankedPage.cs). Everything comes from the server, which decides; nothing here changes until it says so.
using System.Text.Json;

namespace JestersGambit.Desktop;
using Engine;
using static Draw;

/// <summary>Your place at a server: one for the whole program, asked once per picture.</summary>
public sealed class Net(App app) {
    // The same as the first desktop program's, so a seat taken in one can be found again in the other.
    const string ServerKey = "jg-server", SessionKey = "wizard.session";
    Connection? line;
    byte[]? first;
    double since, errorAt = -1e9;
    bool everOpen, inside;
    object? at;
    string? error;
    Table? table;
    Counter? counter;
    int moves;

    public RoomView? Room { get; private set; }
    /// <summary>The game as the server last showed it; null in the lobby.</summary>
    public Said.GameIs? Game { get; private set; }
    /// <summary>When that was.</summary>
    public double HeardAt { get; private set; }
    /// <summary>What is on the table is what the server has. After a lost line only its next picture is.</summary>
    public bool Live => Open && !stale;
    bool stale;
    public string? Me { get; private set; }
    /// <summary>The server to talk to, or null: there is none yet.</summary>
    public string? Server => Wire.Link(app.Save[ServerKey] ?? "")?.Origin;
    public string Host => Server is { } s ? s[(s.IndexOf("//", StringComparison.Ordinal) + 2)..] : "";
    public bool Open => line?.Line == Line.Open;
    /// <summary>There was a seat, and the server hasn't said yet whether it is still there.</summary>
    public bool Returning => Me is null && line?.Token is not null;
    /// <summary>A seat is saved: the way in leads back to it.</summary>
    public bool Seated => Server is not null && Saved() is not null;
    public bool Hosts => Mine?.Host ?? false;
    public RoomPlayer? Mine => Room?.Players.FirstOrDefault(p => p.Id == Me);
    public string Invite => $"{Server}/?room={Room?.Code}";
    /// <summary>What went wrong, for five seconds.</summary>
    public string? Error => app.Ui.Now - errorAt < 5000 ? error : null;
    public void Say(string what) => (error, errorAt) = (what, app.Ui.Now);

    string? Saved() {
        try {
            using var doc = JsonDocument.Parse(app.Save[SessionKey] ?? "null");
            return doc.RootElement.ValueKind == JsonValueKind.Object && doc.RootElement.TryGetProperty("token", out var t) ? t.GetString() : null;
        } catch (Exception e) when (e is JsonException or InvalidOperationException) { return null; }
    }
    static string Session(string token, string code) {
        using var s = new MemoryStream();
        using (var j = new Utf8JsonWriter(s)) { j.WriteStartObject(); j.WriteString("token", token); j.WriteString("code", code); j.WriteEndObject(); }
        return System.Text.Encoding.UTF8.GetString(s.ToArray());
    }

    // ---- ranked play (D-150) --------------------------------------------------------------------------
    /// <summary>The ranked page is where you are as long as you have no seat, also after a match.</summary>
    bool ranked;
    /// <summary>The name under which you are looking for a match: it goes on after a lost line. Null: you aren't.</summary>
    string? looking;
    /// <summary>What the server said last about your rating and the ladder.</summary>
    public Said.Ranking? Ranking { get; private set; }
    /// <summary>Looking for a match, together with so many others, and since when; null: not looking.</summary>
    public int? Others { get; private set; }
    public double LookingSince { get; private set; }
    /// <summary>When bots of which rating take the empty seats, if nobody else comes.</summary>
    public (double At, int Rating)? Bots { get; private set; }
    /// <summary>When the player whose turn it is runs out of time.</summary>
    public double? TurnEndsAt { get; private set; }
    /// <summary>Who you are at the server at the other end of the line. For its ears only: never on the screen, never in the log.</summary>
    string Secret() {
        var (key, saved) = RankKey.For(line!.Origin, app.Save[RankKey.Entry]);
        app.Save[RankKey.Entry] = saved;
        return key;
    }
    /// <summary>In a ranked match your time runs out: soon a bot moves for you. Null while there is time, or it is somebody else's turn.</summary>
    public string? Hurry => TurnEndsAt is { } at && Game?.Game is { Phase: not Phase.GameOver } g && g.Turn is { } s && g.Players[s].Id == Me && at - app.Ui.Now is var ms and <= Ranked.WarnMs ? $"{Math.Max(0, (int)Math.Ceiling(ms / 1000))} s left, then a bot moves for you" : null;
    public void EnterRanked() { (ranked, Ranking) = (true, null); AskRanking(); }
    public void LeaveRanked() { StopLooking(); ranked = false; }
    /// <summary>The page always shows the latest: when it opens, and when the line is back.</summary>
    void AskRanking() { if (ranked && Room is null && Open) line!.Send(Wire.Ranking(Secret())); }
    /// <summary>Looks for a match, or goes back to the one you are in the middle of; also from the end of the last one.</summary>
    public void FindMatch(string name) {
        looking = name;
        // The seat at a match that is over isn't needed any more, also if the line is lost just now.
        if (Room is not null) { app.Save[SessionKey] = null; line!.Token = null; }
        Send(Wire.Queue(Secret(), name));
    }
    public void StopLooking() {
        if (looking is not null) line?.Send(Wire.Unqueue());
        NotLooking();
    }
    /// <summary>Not looking any more.</summary>
    void NotLooking() => (looking, Others, Bots) = (null, null, null);

    // ---- in and out -----------------------------------------------------------------------------------
    /// <summary>To the online pages; back to the seat if there is one.</summary>
    public void Enter() {
        (inside, at) = (true, null);
        if (line is null && Server is { } origin) Connect(origin, Saved());
    }
    /// <summary>Away from them. Only from the first page: whoever sits in a room leaves that first.</summary>
    public void Exit() { Hang(); inside = ranked = false; app.Home(); }
    /// <summary>To this server, and this is the first thing to do there. A seat at another one is given up.</summary>
    public void MoveTo(string origin, byte[]? then) {
        if (origin == Server && Open) { if (then is not null) Send(then); return; }
        app.Save[SessionKey] = null;
        app.Save[ServerKey] = origin;
        Hang();
        ranked = false;
        first = then;
        Connect(origin, null);
    }
    void Connect(string origin, string? token) { line = new(origin, token); (since, everOpen) = (app.Ui.Now, false); }
    void Hang() { line?.Dispose(); line = null; first = null; NotLooking(); Forget(); }
    void Forget() { Room = null; TurnEndsAt = null; Game = null; Me = null; table = null; counter = null; app.Call(false); }
    /// <summary>Out of the room. Without a line it is enough to forget it: the server sees that you are away.</summary>
    public void Leave() {
        if (Open) { Send(Wire.Leave()); return; }
        app.Save[SessionKey] = null;
        var origin = Server!;
        Hang();
        Connect(origin, null);
    }
    /// <summary>Every move has a name of its own, so that the server takes none twice. `step`: of the table that you see.</summary>
    public void Move(Move m, Player[] players, string? step) => Send(Wire.Act($"{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds():x}-{moves++:x}-{Random.Shared.Next(0x10000):x}", m, players, step));
    /// <summary>The program ends; the seat stays.</summary>
    public void Close() => line?.Finish();
    /// <summary>Whether it is on its way.</summary>
    public bool Send(byte[] message) {
        if (line?.Send(message) == true) return true;
        Say("Not connected, retrying…");
        return false;
    }
    /// <summary>Goes up when the line is lost or the server says no: whatever was asked for before may never come.</summary>
    public int Upsets { get; private set; }
    int unreadable;

    // ---- what the server says -------------------------------------------------------------------------
    /// <summary>Once per picture, also while the window is minimised.</summary>
    public void Update() {
        for (int i = 0; i < 200 && line?.Next() is { } said; i++) Heard(said); // whoever says more than that in one picture has to wait
        if (inside && Place() is { } place && !place.Equals(at)) { at = place; Show(); }
    }
    void Heard(Said said) {
        switch (said) {
            case Said.Opened:
                everOpen = true;
                if (first is not null) Send(first);
                first = null;
                if (looking is not null) Send(Wire.Queue(Secret(), looking));
                AskRanking();
                break;
            case Said.Joined j:
                app.Save[SessionKey] = Session(j.Token, j.Code);
                (Me, errorAt) = (j.You, -1e9);
                if (looking is not null) app.Sound.Play("select");
                NotLooking();
                break;
            case Said.RoomIs r: Room = r.Room; ranked = Room.Ranked is not null; break; // where to go when it is over
            case Said.Ranking r: Ranking = r; break;
            case Said.Queue { Others: { } n } q:
                if (Room is not null) { Forget(); AskRanking(); }
                if (Others is null) LookingSince = app.Ui.Now;
                (Others, Bots) = (n, q.Bots is { } b ? (app.Ui.Now + b.InMs, b.Rating) : null);
                break;
            case Said.Queue: NotLooking(); break;
            case Said.Lost: stale = true; Upsets++; break;
            case Said.GameIs g: Shown(g); break;
            case Said.Missed { End: { Game: { } g, Id: { } id } end }: new Counter(app, Against, id) { BotRounds = end.BotRounds }.Look(g, end.You, g.Phase == Phase.GameOver ? g.Winner == end.You : null); Honour(end); break;
            case Said.Left: app.Save[SessionKey] = null; Forget(); AskRanking(); break;
            case Said.Refused { Action: not null } r when table is not null: table.Refused(Whole(r.Why)); break;
            case Said.Refused r: Upsets++; if (Others is null) looking = null; Say(r.Code == "SESSION_EXPIRED" ? "Your previous game is no longer available." : Whole(r.Why)); break;
            case Said.Unreadable u:
                if (++unreadable <= 5) app.Save.Log($"the server sent something unreadable: {Wire.Clean(u.Why, 200)}");
                Say("The server speaks another version of the game. Is there a newer one of this program?");
                break;
        }
    }
    static string Whole(string why) => why.Length > 0 ? $"{char.ToUpperInvariant(why[0])}{why[1..]}" : "The server says no.";
    Opponents Against => Room?.Players.Any(p => p.Bot is null && p.Id != Me) == true ? Opponents.People : Opponents.Bots;
    void Shown(Said.GameIs next) {
        (Game, HeardAt, stale) = (next.Game is null && !next.Extreme ? null : next, app.Ui.Now, false);
        TurnEndsAt = next.TurnEnds is { } left ? HeardAt + left : null;
        if (next.Game is not { } g) { (table, counter) = (null, null); app.Call(false); return; }
        app.Call(g.Turn == next.You);
        // Your statistics (D-110): here, not at the table, which rests while the window is minimised.
        if (next.Id is null) return;
        if (counter?.Id != next.Id) counter = new(app, Opponents.People, next.Id);
        counter.Against = Against;
        counter.BotRounds = next.BotRounds;
        counter.Look(g, next.You, g.Phase == Phase.GameOver ? g.Winner == next.You : null);
        Honour(next);
    }
    /// <summary>The achievements (Honours.cs), for the same reason here.</summary>
    void Honour(Said.GameIs at) => Honours.Look(app, new TableSeen(at.Id!, Against, new(at.Game!, at.You)) { BotRounds = at.BotRounds, Bots = [.. Room?.Players.Select(p => p.Bot).OfType<Level>() ?? []] });
    /// <summary>Which page this is: another one is shown when it changes. Null: the server hasn't told everything yet.</summary>
    object? Place() => Room is null || Me is null ? ranked ? "ranked" : "home" : !Room.InGame ? "room" : Game is null ? null : Game.Extreme ? "room" : ("table", Game.Id);
    /// <summary>The page where you are; also the way back from How to play.</summary>
    public void Show() {
        var place = Place() ?? at;
        if (place is "home") app.Go(new OnlineHome(app));
        else if (place is "ranked") app.Go(new RankedPage(app));
        else if (place is "room" || Game?.Game is not { } g) app.Go(new Lobby(app));
        else app.Go(table = new Table(app, g, _ => default, Room!.Ranked is null ? $"Online game · room {Room.Code}" : "Ranked match", () => { }, net: this));
    }

    // The online pages have a place for what went wrong; the table and How to play don't.
    /// <summary>There is something to say over the page.</summary>
    public bool Tells => inside && line is not null && !(Open && (Error is null || app.At<OnlinePage>()) && (Hurry is null || app.At<Table>()));
    /// <summary>Over every page: that the line isn't there; over How to play also that it is your turn, and not for long.</summary>
    public void Banner() {
        if (!Tells) return;
        var text = Open ? Error ?? Hurry! : everOpen ? "Connection lost, reconnecting…" : app.Ui.Now - since > 4000 ? "Waking up the server… (free hosting can take up to a minute)" : "Connecting…";
        var d = app.Draw;
        text = d.Cut(text, d.W - 120, 19);
        var b = Box.Mid(d.W / 2, 22, d.Width(text, 19) + 44, 34);
        d.Sheet(b, "#7a1522", 3, 3);
        d.Text(text, b.Cx, b.Cy, 19, "#fff8e6", .5f);
    }
}

/// <summary>A page of these: they show what went wrong at the same place.</summary>
public abstract class OnlinePage(App app) : Page(app) {
    protected override void Again() => App.Net.Show(); // the room may be another one meanwhile
    protected readonly Net Net = app.Net;
    protected void Wrong(float y) { if (Net.Error is { } e) D.Text(e, X, y, D.Fit(e, Wide, 19), Crimson); }
}

/// <summary>Into a room: a new one, a friend's, or first of all a server.</summary>
public sealed class OnlineHome : OnlinePage {
    string name, code = "", link = "";
    public OnlineHome(App app) : base(app) { name = app.Save.Name == "You" ? "" : app.Save.Name; } // that is nobody's name among friends

    protected override void Inside() {
        Head("Online", "With friends at one table, whether they play in the browser or in this program.");
        if (Net.Returning) {
            D.Text(Net.Open ? "Back to your seat…" : "Your seat is kept. Waiting for the server…", D.W / 2, D.H / 2 - 40, 26, Ink, .5f);
            Press("give", Box.Mid(D.W / 2, D.H / 2 + 20, 260, 44), "Give up this seat", () => Net.MoveTo(Net.Server!, null), Desktop.Look.Paper);
            Ui.First("back");
            Back(Net.Exit);
            return;
        }
        float y = Top + 92;
        bool named = name.Trim().Length > 0, ok = named && Net.Open;
        D.Text("Your name", X, y + 10, 20, Ink);
        Ui.Input("name", new(X, y + 24, 408, 43), ref name, Save.NameMax, "e.g. Sam");
        if (!named) D.Text("Your friends see it at the table.", X + 424, y + 46, 18, Muted);
        y += 88;
        if (Net.Server is not null) {
            var b = new Box(X, y, 408, 176);
            D.Sheet(b, Light);
            D.Text("Open a room", b.X + 19, b.Y + 30, 26, Ink);
            D.Para("You are its host: you choose the rules and send your friends the link.", b.X + 19, b.Y + 52, 370, 19, Muted, 1.1f);
            if (Ui.Button("create", new(b.X + 19, b.B - 64, 370, 48), "Create a room", Desktop.Look.Gold, ok, 22)) Go(Wire.Create);
            b = b with { X = X + 424 };
            D.Sheet(b, Light);
            D.Text("Join a room", b.X + 19, b.Y + 30, 26, Ink);
            D.Para("Your friend sees its code at the top of the room.", b.X + 19, b.Y + 52, 370, 19, Muted, 1.1f);
            bool enter = Ui.Input("code", new(b.X + 19, b.B - 62, 170, 44), ref code, 12, "ABCD");
            code = Wire.Code(code);
            bool whole = ok && code.Length == Wire.CodeLength;
            if (Ui.Button("join", new(b.X + 203, b.B - 64, 186, 48), "Join", Desktop.Look.Gold, whole, 22) || (enter && whole)) Go(n => Wire.Join(code, n));
            y += 188;
            b = new(X, y, Wide, 62);
            D.Sheet(b, Light);
            D.Text("You meet two or three others with a rating near yours.", b.X + 19, b.Cy, 20, Ink);
            Press("ranked", new(b.R - 205, b.Y + 8, 186, 44), "Ranked play", Net.EnterRanked);
            y += 78;
        }
        // An invite link holds both, the server and the room.
        var target = Wire.Link(link);
        D.Text(Net.Server is null ? "Paste the invite link that a friend has sent you" : "Or paste an invite link", X, y + 10, 20, Ink);
        bool go = Ui.Input("link", new(X, y + 26, 560, 43), ref link, 200, "https://…");
        Press("paste", new(X + 572, y + 25, 90, 44), "Paste", () => link = App.Paste(), Desktop.Look.Paper);
        bool room = target?.Code.Length == Wire.CodeLength, can = target is not null && (named || !room);
        if (Ui.Button("follow", new(X + 674, y + 25, 158, 44), room ? $"Join {target!.Value.Code}" : "Connect", Desktop.Look.Gold, can) || (go && can)) {
            if (room) App.Save.Name = name;
            var (origin, theirs) = target!.Value;
            Net.MoveTo(origin, room ? Wire.Join(theirs, name.Trim()) : null);
            link = "";
        }
        var note = link.Trim().Length > 0 && target is null ? "This is neither a link nor the address of a server." : room && !named ? "First your name, up there." : Net.Server is null
            ? "Somebody has to open the first room in the browser, or a table of their own in the first desktop program. The address of a server works here too, for example 192.168.1.20:3001. The program remembers it." : $"Server: {Net.Host}";
        D.Para(note, X, y + 80, Wide, 18, Muted, 1.15f);
        Wrong(Bottom - 66);
        Ui.First(!named ? "name" : Net.Server is null ? "link" : "create", atOnce: false);
        Back(Net.Exit);
        Press("guide", new(X + 98, Bottom - 44, 150, 44), "How to play", () => App.Go(new Guide(App, Net.Show)));
    }
    void Go(Func<string, byte[]> wish) { App.Save.Name = name; Net.Send(wish(name.Trim())); }
}

/// <summary>The room before a game: who is here, who is ready, and the rules, which the host chooses.</summary>
public sealed class Lobby : OnlinePage {
    readonly Options o = new() { Online = true };
    readonly OptionSheet sheet;
    string name;
    string? was;
    RoomView? seen;
    /// <summary>What was asked for last, and when. Until the server has answered, what it says is still about before.</summary>
    RoomRules? asked;
    double askedAt, copiedAt = -1e9;
    int upsets;
    bool more, copied, leaving;
    /// <summary>"Remove Ben?" is on the screen.</summary>
    RoomPlayer? removing;

    public Lobby(App app) : base(app) { sheet = new(app, o, app.Net.Show); name = was = Net.Mine?.Name ?? ""; }

    /// <summary>For the test robot: what is shown is what the server has.</summary>
    public bool Agrees => asked is null && Net.Room is { } room && o.Rules(room.Rules) == room.Rules;
    /// <summary>What the server has said since the last picture.</summary>
    void Look(RoomView room) {
        if (Net.Mine?.Name is { } now && now != was) name = was = now;
        // No answer, or none that will come: what the server has counts.
        if (Net.Upsets != upsets || (asked is not null && Ui.Now - askedAt > 3000)) (upsets, asked, seen) = (Net.Upsets, null, null);
        if (ReferenceEquals(room, seen)) return;
        seen = room;
        // Nobody should wait for somebody who can't play that game.
        if (room.Rules.Extreme && !room.InGame && Net.Mine is { Ready: true }) Net.Send(Wire.Ready(false));
        o.Players = Math.Max(Setup.MinPlayers, room.Players.Length);
        if (room.Rules == asked) asked = null;
        if (asked is null) o.Take(room.Rules);
    }
    protected override void Inside() {
        if (Net.Room is not { } room || Net.Mine is not { } me) return;
        Look(room);
        bool host = me.Host;
        float w = D.Text("Room", X, Top + 22, 40, Ink);
        D.Text(room.Code, X + w + 14, Top + 22, 40, Crimson, gap: 4);
        string invite = Net.Invite, label = Ui.Now - copiedAt > 2000 ? "Copy invite link" : copied ? "Copied!" : "It could not be copied";
        D.Text(D.Cut(invite, Wide, 20), X, Top + 62, 20, Muted);
        if (Ui.Button("copy", new(X + Wide - 230, Top, 230, 44), label)) (copied, copiedAt) = (App.Copy(invite), Ui.Now);

        // Your name and "I'm ready" first: the one thing everyone in the room has to do.
        float y = Top + 88, right = X + 424;
        bool enter = Ui.Input("name", new(X, y, 270, 43), ref name, Save.NameMax, "Your name"), other = name.Trim().Length > 0 && name.Trim() != me.Name;
        if (Ui.Button("rename", new(X + 280, y, 128, 43), "Change", Desktop.Look.Paper, other, 19) || (enter && other)) { App.Save.Name = name; Net.Send(Wire.Rename(name.Trim())); }
        y += 54;
        if (Ui.Button("ready", new(X, y, 408, 46), "", me.Ready ? Desktop.Look.Wood : Desktop.Look.Gold, !me.NameTaken && !room.Rules.Extreme, inside: (b, c) => {
            var text = me.Ready ? "I'm ready (press to undo)" : "I'm ready";
            D.Text(text, b.Cx + (me.Ready ? 14 : 0), b.Cy, 21, c, .5f);
            if (me.Ready) Ui.Tickmark(new(b.Cx - D.Width(text, 21) / 2 - 18, b.Cy - 11, 22, 22));
        })) Net.Send(Wire.Ready(!me.Ready));
        y += 58;
        if (me.NameTaken) { D.Para($"Someone here is already called {me.Name}. Change your name to get ready.", X, y - 4, 408, 18, Crimson, 1.1f); y += 40; }
        People(room, me, y);

        D.Text(host ? "Rules" : "Rules (chosen by the host)", right, Top + 102, 24, Ink);
        y = Top + 124;
        if (room.Rules.Extreme) {
            y += D.Para("This room is set to Sealed Fate. That game is only in the browser and in the first desktop program so far. Here you can't play it.", right, y, 408, 19, Crimson, 1.15f) + 12;
            if (room.InGame) D.Para("The game is running. Leave the room, and a bot plays for you.", right, y, 408, 19, Muted, 1.15f);
            else if (host) { if (Ui.Button("classic", new(right, y, 408, 46), "Play the classic game")) Ask(room.Rules with { Extreme = false }); } else D.Para("The host can change it.", right, y, 408, 19, Muted);
        } else {
            y += D.Para(Theme.Say(sheet.Deck()), right, y, 408, 18, Muted, 1.15f) + 12;
            if (host) y += sheet.Length(right, y);
            if (host && Ui.Button("more", new(right, y, 408, 50), "Additional game modes and options", Desktop.Look.Plum, size: 19)) more = true;
            if (host) y += 60;
            var on = o.On;
            y += D.Para(on.Length == 0 ? "No additional rules." : Theme.Say($"On: {string.Join(" · ", on)}"), right, y, 408, 18, on.Length == 0 ? Muted : Crimson, 1.15f) + 14;
            D.Para("If someone loses the connection during the game, a medium bot plays for them until they come back.", right, y, 408, 17, Muted, 1.15f);
        }
        if (host && !room.Rules.Extreme && o.Rules(room.Rules) is { } mine && mine != (asked ?? room.Rules)) Ask(mine);

        // Whoever it waits for.
        string[] late = [.. room.Players.Where(p => p.Bot is null && !p.Ready && p.Id != me.Id).Select(p => p.Name)];
        var yours = me.Ready ? "" : "Press \"I'm ready\" when you want to play. ";
        bool clash = room.Players.Any(p => p.NameTaken);
        int n = room.Players.Length;
        var problem = room.Rules.Extreme ? null : o.Problem;
        var wait = room.InGame ? "The game is running." : n < Setup.MinPlayers ? $"Waiting for at least {Setup.MinPlayers} players: send your friends the link, or let the host add bots."
            : problem is not null ? $"The game can't start like this. {problem}"
            : clash ? "Two players have the same name; one of them must change it." : late.Length > 0 ? $"{yours}Waiting for {string.Join(", ", late)} to be ready." : yours != "" ? yours.TrimEnd() : host ? "Everyone is ready." : "Everyone is ready. Waiting for the host to start…";
        if (Net.Error is not null) Wrong(Bottom - 62); else D.Text(D.Cut(wait, Wide, 18), X, Bottom - 62, 18, Muted);
        float at = X;
        if (host) {
            var start = $"Start game with {n} {(n == 1 ? "player" : "players")}";
            if (Ui.Button("start", new(at, Bottom - 44, 300, 44), start, Desktop.Look.Gold, n >= Setup.MinPlayers && problem is null && !clash && late.Length == 0 && !room.InGame && !room.Rules.Extreme)) Net.Send(Wire.Start());
            at += 314;
        }
        Press("guide", new(at, Bottom - 44, 150, 44), "How to play", () => App.Go(new Guide(App, Net.Show)));
        if (Ui.Button("leave", new(at + 164, Bottom - 44, 150, 44), "Leave room", Desktop.Look.Paper) || Ui.Pressed(Key.Esc)) leaving = true;
        Ui.First(!me.Ready ? "ready" : host ? "start" : "copy", atOnce: false);
        if (more) more = sheet.Show();
        if (removing is { } gone && (!host || room.Players.All(p => p.Id != gone.Id))) removing = null; // they have left by themselves
        if (removing is { } out_) using (Ui.Layer()) App.Ask($"Remove {out_.Name} from the room?", "They can come back with the invite link.", "Remove", 'r', () => { Net.Send(Wire.Remove(out_.Id)); removing = null; }, () => removing = null, "Keep");
        if (leaving) using (Ui.Layer()) App.Ask("Leave the room?", host && room.Players.Any(p => p.Bot is null && p.Id != me.Id) ? "Someone else becomes the host. You can come back with the code." : "You can come back with the code as long as somebody is here.", "Leave", 'l', Net.Leave, () => leaving = false, "Stay");
    }
    void Ask(RoomRules rules) { if (Net.Send(Wire.Rules(rules))) (asked, askedAt) = (rules, Ui.Now); else seen = null; }

    void People(RoomView room, RoomPlayer me, float y) {
        int n = room.Players.Length;
        D.Text($"Players ({n})", X, y + 14, 24, Ink);
        y += 30;
        float bottom = Bottom - 84 - (me.Host ? 46 : 0), row = Math.Min(30, (bottom - y) / Math.Max(n, 8));
        foreach (var p in room.Players) {
            float cy = y + row / 2, size = Math.Min(20, row * .8f), end = X + 408;
            Ui.Round(X + 9, cy, 6, Ink);
            Ui.Round(X + 9, cy, 4.5f, p.Connected ? "#5aa845" : "#b9ab8a");
            if (p.Bot is not null && me.Host) {
                if (Ui.Button($"remove:{p.Id}", new(end - 74, cy - row / 2 + 1, 74, row - 3), "Remove", Desktop.Look.Paper, size: size - 3)) Net.Send(Wire.RemoveBot(p.Id));
                end -= 84;
            } else if (p.Bot is null && me.Host && p.Id != me.Id) {
                if (Ui.Button($"out:{p.Id}", new(end - 74, cy - row / 2 + 1, 74, row - 3), "Remove", Desktop.Look.Paper, size: size - 3)) removing = p;
                end -= 84;
            }
            var (tag, colour) = p.NameTaken ? ("same name", Crimson) : p.Bot is { } level ? ($"{level.ToString().ToLowerInvariant()} bot", Muted) : p.Ready ? ("ready", Green) : ("not ready", Muted);
            if (p.Host) tag = $"host · {tag}";
            D.Text(tag, end, cy, size - 2, colour, 1);
            D.Text(D.Cut(p.Id == me.Id ? $"{p.Name} (you)" : p.Name, end - D.Width(tag, size - 2) - X - 36, size), X + 24, cy, size, Ink);
            y += row;
        }
        if (!me.Host) return;
        D.Text("Add a bot", X, Bottom - 104, 19, Ink);
        for (int i = 0; i < 3; i++) if (Ui.Button($"bot:{(Level)i}", new(X + 96 + i * 105, Bottom - 122, 98, 36), $"{(Level)i}", Desktop.Look.Paper, n < Setup.MaxPlayers, 18)) Net.Send(Wire.AddBot((Level)i));
    }
}
