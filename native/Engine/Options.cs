// The choices before a game: which modes, which deck, how long. Pure, so that the tests can reach them.
namespace JestersGambit.Engine;

/// <summary>What can be chosen before a game: against bots (kept while the program runs), or by the host of an online room.</summary>
public sealed class Options {
    public int Players = 4;
    public Level Level = Level.Medium;
    public Mods Mods;
    public int Extra;
    /// <summary>With Mods.Stacked: 2 or 3 decks in one.</summary>
    public int Decks = 2;
    public int? PerColour, Rounds;
    /// <summary>A short game (D-108); a number of rounds that was typed in wins.</summary>
    public bool Short;
    public string Preset = "balanced";
    public bool DealerPicks, OnlyIfVoid, AnyAfterWizard, NoSum;

    /// <summary>For an online room, where the server has the last word: nothing is left out quietly.</summary>
    public bool Online;
    /// <summary>Why no game can begin like this, or null.</summary>
    public string? Problem {
        get {
            if (Online && Mods.HasFlag(Mods.Teams) && Players % 2 != 0) return $"Teams need an even number of players (now {Players}).";
            try {
                int most = Setup().Limits().Most;
                if (Rounds > most) return $"{Rounds} rounds are too many for {Players} players with this deck: at most {most}.";
                Setup().Build();
                return null;
            } catch (Exception e) when (e is ArgumentException or InvalidOperationException) { return $"{char.ToUpperInvariant(e.Message[0])}{e.Message[1..]}."; }
        }
    }
    /// <summary>Is there anything to switch off?</summary>
    public bool Any => On.Length > (Players > 6 ? 1 : 0); // how many play is not a switch

    /// <summary>Everything as in the normal game; who plays, and whether it is a short one, stays.</summary>
    public void Reset() => (Mods, Extra, Decks, PerColour, Rounds, Preset, DealerPicks, OnlyIfVoid, AnyAfterWizard, NoSum) = (0, 0, 2, null, null, "balanced", false, false, false, false);
    public Setup Setup(int firstDealer = 0) {
        var all = Full(firstDealer);
        return Rounds is null && Short ? all with { Rounds = all.ShortRounds() } : all;
    }
    Setup Full(int firstDealer) => new() {
        Players = Players, Mods = Players % 2 == 0 ? Mods : Mods & ~Mods.Teams, Rounds = Rounds, FirstDealer = firstDealer, ForbidEvenBids = NoSum, TrumpRule = DealerPicks ? TrumpRule.Standard : TrumpRule.LeadEachTrick,
        MayTrump = !OnlyIfVoid, ColourAfterWizard = !AnyAfterWizard, Extra = Extra switch { 0 => [], 1 => [Suit.White], _ => [Suit.White, Suit.Black] }, CardsPerColour = PerColour, Decks = Decks, Preset = Players == 12 ? Preset : null,
    };
    /// <summary>As they are in an online room.</summary>
    public void Take(RoomRules r) => (Mods, Extra, Decks, PerColour, Rounds, Short, Preset, DealerPicks, OnlyIfVoid, AnyAfterWizard, NoSum) = (r.Mods, r.Extra, r.Decks, r.PerColour, r.Rounds, r.Short, r.Preset, r.TrumpRule == TrumpRule.Standard, !r.MayTrump, !r.ColourAfterWizard, r.ForbidEvenBids);
    /// <summary>For an online room; `old` keeps what can't be chosen here.</summary>
    public RoomRules Rules(RoomRules old) => old with { Mods = Mods, Extra = Extra, Decks = Decks, PerColour = PerColour, Rounds = Rounds, Short = Short, Preset = Preset, TrumpRule = DealerPicks ? TrumpRule.Standard : TrumpRule.LeadEachTrick, MayTrump = !OnlyIfVoid, ColourAfterWizard = !AnyAfterWizard, ForbidEvenBids = NoSum };
    /// <summary>What is switched on, in words.</summary>
    public string[] On => [.. new (bool, string)[] {
        (Mods.HasFlag(Mods.Wheel), "The Jester's wheel"), (Mods.HasFlag(Mods.HalfBlind), "Half-blind bidding"), (Mods.HasFlag(Mods.SideBets), "Side bets"), (Mods.HasFlag(Mods.Chaos), "Absolute chaos"),
        (Mods.HasFlag(Mods.DoubleEdge), "Double-edged sword"), (Mods.HasFlag(Mods.Stacked), Decks == 2 ? "Stacked decks" : $"Stacked decks ({Decks})"), (Mods.HasFlag(Mods.Teams) && (Online || Players % 2 == 0), "Teams"), (Players > 6, "Big table"), (Extra > 0, Extra == 1 ? "Pearl" : "Pearl & Onyx"), (PerColour is not null, $"{PerColour} per colour"), (Rounds is not null, $"{Rounds} rounds"),
        (DealerPicks, "Dealer picks trump"), (OnlyIfVoid, "Trump only when you can't follow"), (AnyAfterWizard, "Any card after a Sorcerer"), (NoSum, "Bids can't add up"),
    }.Where(x => x.Item1).Select(x => x.Item2)];
}
