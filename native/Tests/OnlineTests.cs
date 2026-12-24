// Online play (D-120): what the web version's server sends must become the same table that C# would have made itself, what
// C# sends must be understood, and the line must come back when it is lost. Check compares recorded messages
// (tools/parity.mjs), Play sits down at a real server on this computer (tools/online.mjs).
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text;
using JestersGambit.Engine;

namespace JestersGambit.Tests;

static class OnlineTests {
    static void That(bool ok, string what) { if (!ok) throw new InvalidOperationException(what); }
    static string Text(byte[] message) => Encoding.UTF8.GetString(message);
    static Said? Read(string json) => Wire.Read(Encoding.UTF8.GetBytes(json));
    static string Join<T>(IEnumerable<T>? xs, string sep = ",") => xs is null ? "-" : string.Join(sep, xs.Select(x => x?.ToString() ?? "-"));

    /// <summary>Everything a player sees. Not the cards of earlier tricks: the server leaves those to the memory of the player.</summary>
    static string Describe(View v) {
        var c = v.Config;
        string Result(RoundResult r) => Join<object?>([r.Round, r.Dealer, r.Trump, r.Wild, Join(r.Bids), Join(r.Won), Join(r.Delta), Join(r.Totals), Join(r.SideBets), Join(r.OriginalBids), Join(r.Changes), Join(r.HandFrom), Join(r.Chaos)], ";");
        return Join<object?>([
            v.You, c.Players, c.Expanded, c.Preset, c.Deck.MaxRank, c.Deck.Wizards, c.Deck.Jesters, Join(c.Deck.Suits), c.Rounds, c.ForbidEvenBids, c.TrumpRule, c.MayTrump, c.ColourAfterWizard, c.FirstDealer, c.Mods, v.Mods, v.Wild,
            Join(v.Players.Select(p => $"{p.Id} {p.Name}")), v.Phase, v.Round, v.Dealer, v.Turn, v.Trump, Join(v.Table), v.LastTrick is { } t ? $"{Join(t.Cards)} {t.Winner}" : "-", Join(v.Hand), v.HiddenCount, Join(v.OthersHidden.Select(h => Join(h)), "/"), Join(v.HandCounts),
            Join(v.Bids), Join(v.PlayBids), Join(v.Won), Join(v.Scores), Join(v.HandFrom), v.MySideBet, Join(v.OriginalBids), v.Adjusting, v.Adjusting ? Join(v.Changes) : "", Join(v.Legal), Join(v.History.Select(Result), "\n"),
            v.Duel is { } d ? Join<string>([Join(d.Players), Join(d.Order), Join(d.Guesses), Join(d.Rolls.Select(r => $"{Join(r.Guesses)} {r.Result} {r.Winner}")), $"{d.Winner}"], ";") : "-", v.Winner, Join(v.TeamScores), v.WinningTeam,
        ], "|");
    }
    /// <summary>A recorded message, "seat json", and the game as C# has played it itself: what is different, or null.</summary>
    internal static string? Differs(Game g, string recorded) {
        int cut = recorded.IndexOf(' '), seat = int.Parse(recorded[..cut]);
        try {
            if (Read(recorded[(cut + 1)..]) is not Said.GameIs { Game: { } seen } said) return "no game in it";
            if (said.You != seat || said.Extreme || said.Id is null || said.BotRounds.Length != 1 || said.NextRound is null != (g.Phase != Phase.RoundOver)) return "something else around the game";
            string mine = Describe(new View(g, seat)), theirs = Describe(new View(seen, seat));
            if (mine != theirs) return $"another view\n  {mine}\n  {theirs}";
            // What the player may not know isn't there, so it can't be shown by mistake either.
            if (seen.Seed != 0 || seen.Stock.Count > 0 || seen.Hands.Where((h, s) => s != seat && h.Any(c => !g.Hidden[s].Contains(c))).Any()) return "more than the player may know";
            if (seen.Tricks.Count != g.Tricks.Count) return $"{seen.Tricks.Count} tricks, not {g.Tricks.Count}";
            return null;
        } catch (FormatException e) { return $"unreadable: {e.Message}"; }
    }

    const string Rules = """{"preset":"balanced","forbidBidSumEqualsHandSize":true,"trumpRule":"standard","mayTrumpInsteadOfFollowing":false,"halfBlind":true,"wild":true,"extraColours":1,"cardsPerColour":null,"rounds":7,"short":false,"game":"classic","magicianStart5":true,"later":{"a":[1,null]}}""";
    static string RoomOf(string rules) => $$$"""{"t":"room","room":{"code":"K7QF","status":"lobby","settings":{{{rules}}},"players":[{"id":"a","name":"Ana\n<b>","connected":true,"isHost":true,"bot":null,"standIn":false,"ready":true,"nameTaken":false},{"id":"b","name":"Bob","connected":true,"isHost":false,"bot":"hard","standIn":false,"ready":true,"nameTaken":false}]}}""";

    public static readonly (string Name, Action Run)[] All = [
        ("messages to the server are as the browser writes them", () => {
            Player[] p = [new("x1", "Ana"), new("y2", "Bob")];
            foreach (var (made, asked) in ((byte[], string)[])[
                (Wire.Create("Zoë"), """{"t":"create","name":"Zo\u00EB"}"""), (Wire.Join("K7QF", "Ana"), """{"t":"join","code":"K7QF","name":"Ana"}"""), (Wire.Resume("tok"), """{"t":"resume","token":"tok"}"""), (Wire.Leave(), """{"t":"leave"}"""),
                (Wire.Ready(true), """{"t":"ready","ready":true}"""), (Wire.Rename("Eve"), """{"t":"rename","name":"Eve"}"""), (Wire.AddBot(Level.Hard), """{"t":"addBot","level":"hard"}"""), (Wire.RemoveBot("b"), """{"t":"removeBot","playerId":"b"}"""),
                (Wire.Start(), """{"t":"start"}"""), (Wire.BackToLobby(), """{"t":"backToLobby"}"""), (Wire.Pong(), """{"t":"pong"}"""),
                (Wire.Act("1", new Move.Bid(2), p), """{"t":"action","actionId":"1","action":{"type":"bid","bid":2}}"""), (Wire.Act("2", new Move.Bid(0, new(1, 3)), p), """{"t":"action","actionId":"2","action":{"type":"bid","bid":0,"sideBet":{"target":"y2","tricks":3}}}"""),
                (Wire.Act("3", new Move.Play(Card.Parse("H13")), p), """{"t":"action","actionId":"3","action":{"type":"play","cardId":"H13"}}"""), (Wire.Act("4", new Move.ChooseTrump(Suit.White), p), """{"t":"action","actionId":"4","action":{"type":"chooseTrump","suit":"white"}}"""),
                (Wire.Act("5", new Move.Adjust(0, -1), p), """{"t":"action","actionId":"5","action":{"type":"adjustBid","target":"x1","delta":-1}}"""), (Wire.Act("6", new Move.SkipAdjust(), p), """{"t":"action","actionId":"6","action":{"type":"skipAdjust"}}"""), (Wire.Act("7", new Move.Guess(20), p), """{"t":"action","actionId":"7","action":{"type":"duelGuess","guess":20}}"""),
            ]) That(Text(made) == asked, $"{Text(made)} instead of {asked}");
        }),
        ("a room is read, and its rules go back as they came, also those that C# doesn't know", () => {
            var room = ((Said.RoomIs)Read(RoomOf(Rules))!).Room;
            var r = room.Rules;
            That(room is { Code: "K7QF", InGame: false, Players: [{ Name: "Ana<b>", Host: true, Bot: null }, { Bot: Level.Hard, Host: false }] }, "another room");
            That(r is { Mods: Mods.HalfBlind | Mods.Wheel, Extra: 1, PerColour: null, Rounds: 7, ForbidEvenBids: true, TrumpRule: TrumpRule.Standard, MayTrump: false, ColourAfterWizard: true, Extreme: false }, $"other rules: {r}");
            var back = Text(Wire.Rules(r with { Short = true }));
            That(back.Contains("\"magicianStart5\":true") && back.Contains("\"later\":{\"a\":[1,null]}") && back.Contains("\"cardsPerColour\":null") && back.Contains("\"short\":true"), back);
            var again = ((Said.RoomIs)Read(RoomOf(back[(back.IndexOf(':', 14) + 1)..^1]))!).Room.Rules;
            That(again with { Short = false } == r, $"{again}\nis not\n{r}");
        }),
        ("a message that can't be read is refused as a whole, one of an unknown kind is left alone", () => {
            That(Read("""{"t":"emote","from":"a"}""") is null, "an unknown kind");
            foreach (var bad in (string[])["", "[]", "7", "{}", """{"t":3}""", """{"t":"joined","code":"ABCD"}""", """{"t":"game"}""", """{"t":"game","view":{"kind":"classic","players":[]}}""", RoomOf("3"), RoomOf(Rules)[..200]]) {
                try { Read(bad); } catch (FormatException) { continue; }
                That(false, $"taken for good: {bad}");
            }
            That(Read("""{"t":"game","view":null}""") is Said.GameIs { Game: null, Extreme: false }, "no game");
            That(Read("""{"t":"game","view":{"kind":"extreme"}}""") is Said.GameIs { Game: null, Extreme: true }, "Wizard Extreme");
        }),
        ("a name from somebody else can do no harm on the screen", () => {
            foreach (var (name, shown) in ((string?, string)[])[(" Ana ", "Ana"), ("a\nb\u202Ec", "abc"), ("{r Eve}", "(r Eve)"), ("\u200B\u200B", "?"), (null, "?"), (new('x', 30), new('x', 20)), (new string('x', 19) + "😀", new('x', 19)), ("Zoë 😀", "Zoë 😀")])
                That(Wire.Clean(name) == shown, $"{name} is shown as {Wire.Clean(name)}");
        }),
        ("invite links and addresses lead where they do in the browser", () => {
            foreach (var (typed, origin, code) in ((string, string?, string)[])[
                ("https://jest.example.com/?room=k7qf", "https://jest.example.com", "K7QF"), (" http://192.168.1.20:3001/?a=1&room=K7QF#x ", "http://192.168.1.20:3001", "K7QF"), ("192.168.1.20:3001", "http://192.168.1.20:3001", ""), ("localhost:3001", "http://localhost:3001", ""),
                ("jest.example.com", "https://jest.example.com", ""), ("HTTPS://Jest.Example.com:443/", "https://jest.example.com", ""), ("K7QF", null, ""), ("", null, ""), ("two words.com", null, ""), ("ftp://a.b", null, ""), ("https://", null, ""),
            ]) That(Wire.Link(typed) == (origin is null ? null : ((string, string)?)(origin, code)), $"\"{typed}\" leads to {Wire.Link(typed)}");
            That(Wire.Address("https://a.b").ToString() == "wss://a.b/ws" && Wire.Address("http://1.2.3.4:3001/").ToString() == "ws://1.2.3.4:3001/ws", "another address");
            That(Wire.Code(" k7-qfz") == "K7QF", Wire.Code(" k7-qfz"));
        }),
        ("the next try comes after half a second, later ones after at most five", () => That(string.Join(' ', Enumerable.Range(0, 6).Select(i => Connection.Wait(i).TotalSeconds)) == "0.5 1 2 4 5 5" && Connection.Wait(100_000).TotalSeconds == 5, "other waits")),
        ("without a server there is no line, nothing can be said, and hanging up doesn't take long", () => {
            var clock = Stopwatch.StartNew();
            using var c = new Connection("http://127.0.0.1:9"); // nobody listens there
            for (; c.Next() is not Said.Lost; Thread.Sleep(5)) That(clock.Elapsed.TotalSeconds < 20, "nothing happened");
            That(c.Line == Line.Reconnecting && !c.Send(Wire.Start()), "something was said to nobody");
            c.Finish();
        }),
        ("a line is lost once, however many tries it takes to get it back", () => {
            using var door = new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback, 0);
            door.Start();
            int tries = 0, lost = 0;
            // Everybody is sent away at once, as Linux does when no server is there; Windows alone takes two seconds for that.
            _ = Task.Run(async () => { try { while (true) { (await door.AcceptTcpClientAsync()).Dispose(); Interlocked.Increment(ref tries); } } catch (Exception) { } });
            using var c = new Connection($"http://127.0.0.1:{((System.Net.IPEndPoint)door.LocalEndpoint).Port}");
            for (var clock = Stopwatch.StartNew(); Volatile.Read(ref tries) < 3; Thread.Sleep(5)) { if (c.Next() is Said.Lost) lost++; That(clock.Elapsed.TotalSeconds < 20, "no third try"); }
            Thread.Sleep(100);
            while (c.Next() is { } what) if (what is Said.Lost) lost++;
            That(lost == 1 && c.Line == Line.Reconnecting, $"lost {lost} times in {tries} tries");
        }),
        ("a ping is answered without anybody looking, and a line on which nothing comes any more is given up", () => {
            using var tcp = new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback, 0);
            tcp.Start();
            int port = ((System.Net.IPEndPoint)tcp.LocalEndpoint).Port;
            tcp.Stop();
            using var server = new System.Net.HttpListener { Prefixes = { $"http://localhost:{port}/" } };
            server.Start();
            var heard = Task.Run(async () => {
                var ws = (await (await server.GetContextAsync()).AcceptWebSocketAsync(null)).WebSocket;
                await ws.SendAsync("""{"t":"ping"}"""u8.ToArray(), System.Net.WebSockets.WebSocketMessageType.Text, true, default);
                var into = new byte[100];
                return Encoding.UTF8.GetString(into, 0, (await ws.ReceiveAsync(into, default)).Count); // and then not another word
            });
            using var c = new Connection($"http://localhost:{port}", silence: TimeSpan.FromSeconds(1));
            That(heard.Wait(10_000) && heard.Result == """{"t":"pong"}""", "no answer");
            That(c.Next() is Said.Opened && c.Line == Line.Open, "the line did not open");
            var clock = Stopwatch.StartNew();
            for (; c.Next() is not Said.Lost; Thread.Sleep(5)) That(clock.Elapsed.TotalSeconds < 10, "still waiting");
        }),
    ];

    // ---- at a real server ------------------------------------------------------------------------------
    /// <summary>Somebody in the C# version, played by a bot. Notes what it is told.</summary>
    sealed class Guest(string origin, string name) : IDisposable {
        public readonly string Name = name;
        public readonly Connection Line = new(origin);
        public RoomView? Room;
        public Said.GameIs? Now;
        public Said.Joined? Seat;
        public int Lost, Left, Returned;
        public readonly List<Said.Refused> Refused = [];
        public bool Plays = true;
        string moved = "";
        static int moves;
        public void Look() {
            while (Line.Next() is { } said) {
                switch (said) {
                    case Said.Lost: Lost++; moved = ""; Now = null; break; // what was on the table then may be over: wait for the server
                    case Said.Joined j: That(Seat is null || Seat.You == j.You, "another seat after coming back"); if (Seat is not null) Returned++; Seat = j; break;
                    case Said.RoomIs r: Room = r.Room; break;
                    case Said.GameIs g: Now = g; break;
                    case Said.Left: Left++; Seat = null; Room = null; Now = null; break;
                    case Said.Refused r: Refused.Add(r); break;
                    case Said.Unreadable u: throw new InvalidOperationException($"{Name} can't read: {u.Why}");
                }
            }
            if (!Plays || Line.Line != Engine.Line.Open || Now is not { Game: { } game, You: var you } || game.Turn != you) return;
            var v = new View(game, you);
            var at = $"{v.Round} {v.Phase} {Join(v.Bids)} {Join(v.Won)} {v.Table.Count} {v.Changes.Count} {v.Duel?.Rolls.Length} {Join(v.Duel?.Guesses)}";
            if (at == moved) return;
            moved = at;
            int n = Interlocked.Increment(ref moves);
            Line.Send(Wire.Act($"c#{n}", Bot.Choose(v, (Level)(n % 3), Random.Shared.NextDouble)!, game.Players));
        }
        public void Dispose() => Line.Dispose();
    }
    static async Task Until(Guest[] all, Func<bool> done, string what, int seconds = 60) {
        for (var clock = Stopwatch.StartNew(); ; await Task.Delay(2)) {
            foreach (var g in all) g.Look();
            if (done()) return;
            That(clock.Elapsed.TotalSeconds < seconds, $"waited in vain for {what} ({string.Join("; ", all.SelectMany(g => g.Refused.Select(r => $"{g.Name}: {r.Why}")))})");
        }
    }
    static readonly object paper = new();
    static void Tell(string line) { lock (paper) { Console.WriteLine(line); Console.Out.Flush(); } }

    /// <summary>Two in C# and `browsers` others play a whole game by these rules; in its second round the server falls over.</summary>
    static async Task Table(string origin, RoomRules rules, int browsers, Action playing) {
        using Guest ana = new(origin, "Ana"), bob = new(origin, "Bob");
        Guest[] us = [ana, bob];
        await Until(us, () => us.All(g => g.Line.Line == Line.Open), "the line");
        ana.Line.Send(Wire.Create("Ana"));
        await Until(us, () => ana.Room is not null, "a room");
        var code = ana.Room!.Code;
        bob.Line.Send(Wire.Join(code, "Bob"));
        for (int i = 0; i < browsers; i++) Tell($"sit {code} Web{i + 1}");
        ana.Line.Send(Wire.Rules(rules));
        int n = 2 + browsers;
        await Until(us, () => ana.Room!.Players.Length == n && ana.Room.Rules.Rounds == rules.Rounds, "everybody");
        That(ana.Room.Rules with { Rest = rules.Rest } == rules, $"the server made {ana.Room.Rules}\nout of {rules}");
        foreach (var g in us) g.Line.Send(Wire.Ready(true));
        await Until(us, () => ana.Room!.Players.All(p => p.Ready), "everybody to be ready");
        ana.Line.Send(Wire.Start());
        await Until(us, () => us.All(g => g.Now?.Game?.Round == 2), "the second round");
        playing();
        await Until(us, () => us.All(g => g.Now?.Game?.Phase == Phase.GameOver), "the end of the game", 80);
        Game a = ana.Now!.Game!, b = bob.Now!.Game!;
        That(a.Players[ana.Now.You].Name == "Ana" && b.Players[bob.Now.You].Name == "Bob", "in the wrong seats");
        That(a.Scores.SequenceEqual(b.Scores) && a.Winner == b.Winner && a.WinningTeam == b.WinningTeam && a.History.Count == rules.Rounds && ana.Now.Id is { Length: > 5 } id && id == bob.Now.Id, "another end at the same table");
        That(us.All(g => g is { Lost: 1, Returned: 1, Left: 0 }), $"lost {ana.Lost} and {bob.Lost} times, back {ana.Returned} and {bob.Returned} times");
        That(us.All(g => g.Refused.Count == 0), $"refused: {string.Join(", ", us.SelectMany(g => g.Refused.Select(r => r.Why)))}");
        ana.Line.Send(Wire.BackToLobby());
        await Until(us, () => us.All(g => g.Now is { Game: null } && g.Room is { InGame: false }), "the lobby");
    }
    /// <summary>What people do before a game, and what the server says no to.</summary>
    static async Task Lobby(string origin) {
        using Guest ana = new(origin, "Ana"), bob = new(origin, "Bob"), eve = new(origin, "Eve");
        Guest[] us = [ana, bob, eve];
        ana.Plays = bob.Plays = false;
        await Until(us, () => us.All(g => g.Line.Line == Line.Open), "the line");
        async Task No(Guest g, byte[] wish, string code) {
            g.Refused.Clear();
            g.Line.Send(wish);
            await Until(us, () => g.Refused.Count > 0, code);
            That(g.Refused[0].Code == code, $"{g.Refused[0]} instead of {code}");
        }
        await No(bob, Wire.Join("0000", "Bob"), "ROOM_NOT_FOUND");
        ana.Line.Send(Wire.Create("Ana"));
        await Until(us, () => ana.Room is not null, "a room");
        bob.Line.Send(Wire.Join(ana.Room!.Code, "Ana"));
        await Until(us, () => bob.Room?.Players is [_, { NameTaken: true }], "the same name twice");
        await No(bob, Wire.Ready(true), "NAME_TAKEN");
        bob.Line.Send(Wire.Rename("Bob"));
        await Until(us, () => bob.Room!.Players is [_, { NameTaken: false, Name: "Bob" }], "another name");
        await No(bob, Wire.Start(), "NOT_HOST");
        foreach (var level in Enum.GetValues<Level>()) ana.Line.Send(Wire.AddBot(level));
        await Until(us, () => ana.Room!.Players.Length == 5, "the bots");
        That(ana.Room!.Players.Select(p => p.Bot).SequenceEqual([null, null, Level.Easy, Level.Medium, Level.Hard]), "other bots");
        foreach (var p in ana.Room.Players[3..]) ana.Line.Send(Wire.RemoveBot(p.Id));
        ana.Line.Send(Wire.Rules(new() { Rounds = 1 }));
        await Until(us, () => ana.Room!.Players.Length == 3 && ana.Room.Rules.Rounds == 1, "two bots to go");
        ana.Line.Send(Wire.Ready(true));
        bob.Line.Send(Wire.Ready(true));
        await Until(us, () => ana.Room!.Players.All(p => p.Ready), "everybody to be ready");
        ana.Line.Send(Wire.Start());
        await Until(us, () => us[..2].Any(g => g.Now?.Game?.Turn == g.Now?.You && g.Now?.Game is not null), "somebody's turn");
        var next = us[..2].First(g => g.Now?.Game?.Turn == g.Now?.You);
        // A move that isn't allowed comes back with its name.
        await No(next, Wire.Act("mine", new Move.Bid(9), next.Now!.Game!.Players), "INVALID_BID");
        That(next.Refused[0].Action == "mine", "the refused move has no name");
        // A seat that isn't there any more, and leaving for good.
        eve.Line.Token = "nobody has this one";
        await No(eve, Wire.Resume(eve.Line.Token), "SESSION_EXPIRED");
        That(eve is { Left: 1, Line.Token: null }, "the old seat is still remembered");
        bob.Line.Send(Wire.Leave());
        await Until(us, () => bob is { Left: 1, Line.Token: null }, "leaving");
        // Hanging up right after a word: it still arrives.
        ana.Line.Send(Wire.BackToLobby());
        ana.Line.Finish();
    }

    /// <summary>Several tables at once, everything at a server that falls over once.</summary>
    public static async Task<bool> Play(string origin) {
        var clock = Stopwatch.StartNew();
        (RoomRules Rules, int Browsers)[] tables = [
            (new() { Rounds = 3 }, 1),
            (new() { Rounds = 4, Mods = Mods.HalfBlind | Mods.SideBets | Mods.DoubleEdge | Mods.Chaos | Mods.Teams }, 2),
            (new() { Rounds = 4, Mods = Mods.Wheel | Mods.DoubleEdgeOnce, Extra = 2, PerColour = 9, TrumpRule = TrumpRule.Standard, MayTrump = false, ColourAfterWizard = false, ForbidEvenBids = true }, 3),
        ];
        try {
            await Lobby(origin);
            Tell("ok    online: a room, names, bots, moves that are refused, and leaving");
            // When they are all in the middle of it and the server has had time to write that down.
            int playing = 0;
            void Playing() { if (Interlocked.Increment(ref playing) == tables.Length) Tell("crash"); }
            await Task.WhenAll(tables.Select(t => Table(origin, t.Rules, t.Browsers, Playing)));
            Tell($"ok    online: {tables.Length} whole games with C# and browser players at one table, and everybody back after the server fell over ({clock.Elapsed.TotalSeconds:0.0} s)");
            return true;
        } catch (Exception e) { Tell($"WRONG online: {e.Message}"); return false; }
    }
}
