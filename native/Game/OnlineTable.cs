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

    // What decides whether something has happened, and not only somebody come or gone.
    static string Moment(Game g) => $"{g.Round} {g.Phase} {g.Turn} {g.Tricks.Count} {g.Table.Count} {g.Bids.Count(b => b is not null)} {g.Changes.Count} {g.HandFrom is null} {g.Duel?.Tosses.Length} {g.Duel?.Winner}";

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
        (tosses, tieAt, tossAt) = (g.Duel?.Tosses.Length ?? 0, -1, -1);
        (scoresWere, scoresAt) = ([.. g.Scores], -1e9);
        if (tutor is null && g.Phase is Phase.Bidding or Phase.ChooseTrump && g.Bids.All(b => b is null)) return; // a round begins as always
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
    /// <summary>The moment everybody is waiting in, and since when.</summary>
    (string At, double Since) waiting = ("", 0);
    /// <summary>Who holds everybody up, if it is yours to do something about it (D-156): the host lets a bot play for them. If it is the host who doesn't move, anybody can.</summary>
    RoomPlayer? Idle(int seat) {
        if (net is null) return null;
        if (Moment(g) is var at && at != waiting.At) waiting = (at, now);
        return now - waiting.Since > Wire.IdleAfter && seat != me && Who(seat) is { Bot: null, Connected: true, StandIn: false } p && (net.Hosts || p.Host) ? p : null;
    }
    /// <summary>A bot has your seat because you didn't move.</summary>
    bool Replaced => net?.Mine is { StandIn: true };
    /// <summary>Below the results: what comes next, which is not yours to decide.</summary>
    void Next(Flow f) {
        if (!Over) {
            int s = got?.NextRound is { } ms ? (int)Math.Ceiling((net!.HeardAt + ms - now) / 1000) : 0;
            Say(f, s > 0 ? $"The next round is dealt in {Words.Count(s, "second")}…" : "The next round is dealt in a moment…", 20, Muted, 46);
            return;
        }
        if (net!.Hosts) Press(f, "lobby", "Back to the lobby", () => net.Send(Wire.BackToLobby()), Desktop.Look.Gold); else { Say(f, "Waiting for the host to start another game…", 19, Muted, 34); f.Break(); }
        Press(f, "sheet", "All rounds", () => Open(Menu.Scores));
        Press(f, "home", "Leave room", net.Leave);
    }
}
