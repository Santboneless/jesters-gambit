// The table online (D-120). It is the same table; only the moves come from the server, one picture of the whole game after
// the other. What has changed between two of them is played as if it had happened here: a card flies in, a trick is won.
namespace JestersGambit.Desktop;
using Engine;
using static Draw;

public sealed partial class Table {
    readonly Net? net;
    /// <summary>What the server showed last, as far as it has been taken in.</summary>
    Said.GameIs? got;
    /// <summary>When you made a move that the server hasn't answered yet.</summary>
    double askedAt = -1e9;
    /// <summary>On its way to the server; after two seconds you may try again.</summary>
    bool Asking => now - askedAt < 2000;

    /// <summary>Where a player stands who isn't simply there: a bot, somebody who is away.</summary>
    RoomPlayer? Who(int seat) => net?.Room?.Players.FirstOrDefault(p => p.Id == g.Players[seat].Id);
    bool IsBot(int seat) => net is null ? fight is null : Who(seat) is { } p && (p.Bot is not null || p.StandIn);
    string? Away(int seat) => Who(seat) is { Connected: false, Bot: null } ? "AWAY" : null;

    // ---- a ranked match (D-150) -----------------------------------------------------------------------
    Ranked? Rated => net?.Room?.Ranked;
    /// <summary>You missed your turns: a bot plays for you until you say that you are there.</summary>
    bool StoodIn => Rated is not null && !Over && Who(me) is { StandIn: true };
    /// <summary>On the plate beside bid and tricks: the rating, or that a bot has taken over. Up there it would cost the name its room.</summary>
    string? Rate(int seat) => Rated is not { } r ? null : Who(seat) is { StandIn: true } ? "BOT PLAYING" : r.Ratings.TryGetValue(g.Players[seat].Id, out int n) ? $"{n}" : null;
    /// <summary>In the bar at the top, where a ranked match has no rules to show: your time runs out, or a bot plays for you. Nothing at the table moves for it.</summary>
    void Clock(float x, float right) {
        if (net is null || net.Tells) return;
        if (StoodIn) {
            const float press = 104;
            var b = new Box(x, 24, Math.Min(right - x, 390), 44);
            d.Sheet(b, "#7a1522", 3, 3);
            float room = b.W - press - 28;
            d.Para($"You missed {Ranked.Misses} turns, so a bot is playing for you.", b.X + 12, b.Y + 4, room, 15, "#fff8e6", 1.2f);
            if (ui.Button("imback", new(b.R - press - 6, b.Y + 5, press, 32), "I'm back", Desktop.Look.Gold, size: 18)) then = () => net.Send(Wire.Back());
            Parts.Add(("clock", b));
        } else if (net.Hurry is { } text) {
            float size = d.Fit(text, Math.Min(right - x, 390) - 28, 19);
            var b = new Box(x, 27, d.Width(text, size) + 28, 38);
            d.Sheet(b, "#7a1522", 3, 3);
            d.Text(text, b.Cx, b.Cy, size, "#fff8e6", .5f);
            Parts.Add(("clock", b));
        }
    }
    /// <summary>What a match has done to the ratings, as columns of the results: the server's places, for whoever left is last.</summary>
    void Rates(List<(string Head, Func<int, (string Text, Color C, string? Small)> Cell)> cols, List<string> notes) {
        RankedResult? Of(int s) => Rated!.Results?.FirstOrDefault(r => r.Player == g.Players[s].Id);
        bool Is(int s) => Who(s)?.Bot is not null;
        cols[0] = ("Player", s => (NameOf(s) + (Of(s) is { Absent: true } ? " (left)" : Is(s) ? " (bot)" : ""), Ink, null));
        cols.Insert(0, ("#", s => (Of(s) is { } r ? $"{r.Place}" : "…", Ink, null)));
        cols.Add(("Rating", s => (Of(s) is not { } r ? $"{Rated!.Ratings.GetValueOrDefault(g.Players[s].Id)}" : Is(s) ? $"{r.After}" : $"{r.Before} → {r.After}", Ink, null)));
        cols.Add(("±", s => Of(s) is not { } r ? ("…", Muted, null) : Is(s) ? ("–", Muted, null) : (RankedPage.Signed(r.After - r.Before), RankedPage.Tone(r.After - r.Before), null)));
        if (Rated!.Results is null) notes.Add("Working out the new ratings…"); else if (Enumerable.Range(0, g.Seats).Any(Is)) notes.Add("A bot keeps its rating. Yours counts as usual.");
    }

    // What decides whether something has happened, and not only somebody come or gone.
    static string Moment(Game g) => $"{g.Round} {g.Phase} {g.Turn} {g.Tricks.Count} {g.Table.Count} {g.Bids.Count(b => b is not null)} {g.Changes.Count} {g.HandFrom is null} {g.Duel?.Rolls.Length} {g.Duel?.Guesses.Count(x => x is not null)} {g.Duel?.Winner}";

    /// <summary>Has the server shown something new?</summary>
    void Receive() {
        if (l is null || net?.Game is not { Game: { } next } said || ReferenceEquals(said, got)) return;
        got = said;
        if (Moment(next) == Moment(g)) { g = next; v = new View(g, me); return; } // what you have half chosen stays
        askedAt = -1e9;
        bool here = next.Round == g.Round;
        // One card more, on the table or as the last of a trick.
        var cards = !here ? null : next.Tricks.Count == g.Tricks.Count ? next.Table.ToArray() : next.Tricks.Count == g.Tricks.Count + 1 && next.Table.Count == 0 ? next.Tricks[^1].Cards : null;
        if (cards is not null && cards.Length == g.Table.Count + 1 && cards[..^1].SequenceEqual(g.Table)) { Throw(cards[^1].Seat, cards[^1].Card); Take(next); }
        else if ((cards is not null && cards.SequenceEqual(g.Table)) || (next.Round == g.Round + 1 && next.Table.Count == 0 && next.Tricks.Count == 0 && g.Phase == Phase.RoundOver)) Take(next);
        else Jump(next);
    }
    /// <summary>More has happened than one move (you were away): the table is set as it stands now.</summary>
    void Jump(Game next) {
        soon.Clear();
        g = null!;
        Take(next);
        Rest();
    }
    /// <summary>Nothing flies in or counts up.</summary>
    void Rest() {
        rolls = g.Duel?.Rolls.Length ?? 0;
        (scoresWere, scoresAt) = ([.. g.Scores], -1e9);
        if (g.Phase is Phase.Bidding or Phase.ChooseTrump && g.Bids.All(b => b is null)) return; // a round begins as always
        (herald, roundAt) = (null, -1e9);
        (revealed, revealEnd) = (TrumpKey, -1e9); // trump has been turned up before
    }
    /// <summary>A move of yours: the server makes it, and shows what became of it.</summary>
    void Ask(Move m) {
        if (Asking) return;
        if (!net!.Live) { Refused("Not connected, retrying…"); return; }
        askedAt = now;
        net.Move(m, g.Players, got?.Step);
    }
    /// <summary>The server says no.</summary>
    public void Refused(string why) { (error, askedAt) = (why, -1e9); app.Sound.Play("error"); }

    string? Waits(int seat) => Who(seat) is { Connected: false, StandIn: false, Bot: null } p ? $"{p.Name} has lost the connection. A bot takes over in a moment." : null;
    /// <summary>Below the results: what comes next, which is not yours to decide.</summary>
    void Next(Flow f) {
        if (!Over) {
            int s = got?.NextRound is { } ms ? (int)Math.Ceiling((net!.HeardAt + ms - now) / 1000) : 0;
            Say(f, s > 0 ? $"The next round is dealt in {Words.Count(s, "second")}…" : "The next round is dealt in a moment…", 20, Muted, 46);
            return;
        }
        if (Rated is not null) {
            Press(f, "another", "Find another match", () => net!.FindMatch(NameOf(me)), Desktop.Look.Gold, net!.Open);
            Press(f, "sheet", "All rounds", () => Open(Menu.Scores));
            Press(f, "home", "Leave", net!.Leave);
            return;
        }
        if (net!.Hosts) Press(f, "lobby", "Back to the lobby", () => net.Send(Wire.BackToLobby()), Desktop.Look.Gold); else { Say(f, "Waiting for the host to start another game…", 19, Muted, 34); f.Break(); }
        Press(f, "sheet", "All rounds", () => Open(Menu.Scores));
        Press(f, "home", "Leave room", net.Leave);
    }
}
