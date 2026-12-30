// What the game says: the rules at a table (ruletips.tsx), the options, why a trick was won.
namespace JestersGambit.Desktop;
using Engine;

/// <summary>One rule in a pop-up: a title and short points.</summary>
public sealed record Tip(string Title, params string[] Points);
public sealed record Badge(string Label, Tip[] Tips);

public static class Words {
    public static string Count(int n, string one) => $"{n} {(n == 1 ? one : one + "s")}";
    public static string Signed(int n) => n > 0 ? $"+{n}" : n < 0 ? $"−{-n}" : "0";
    public static string SuitName(Suit s) => Art.Of(s).Name;

    /// <summary>What the Jester's wheel can land on.</summary>
    public static (string Name, string Short) Wheel(Wild w) => w switch {
        Wild.HalfBlind => ("Half-blind bidding", "some of your cards are face down"), Wild.SideBets => ("Side bets", "bet 10 on someone else's tricks"), Wild.DoubleEdge => ("Double-edged sword", "change a bid, but yours moves twice as far"),
        Wild.Chaos => ("Absolute chaos", "bid, then every hand moves on"), _ => ("Double points", "everything counts twice"),
    };
    static readonly Tip halfBlind = new("Half-blind bidding", "While you bid, half your cards (at most 3) are face down for you. The other players see them.", "You see the cards they can't see, under their seats.", "When the last bid is in, all cards turn over."),
        sideBets = new("Side bets", "With your bid you may bet on how many tricks one other player wins, or choose \"No bet\".", "Right: +10 points. Wrong: −10.", "The bets stay secret until the round ends."),
        sword = new("Double-edged sword", "In rounds with 3 tricks or more, after the bids, each player may change one other player's bid or decline. The last bidder goes first.", "Your own bid then moves twice as far, in the same direction: +1 for them is +2 for you."),
        chaos = new("Absolute chaos", "After the bids every hand passes to the left, and its bid goes with it: you play your right neighbour's cards.", "Bid hit exactly: the bidder and the player holding the cards both get 20 + 10 per trick.", "Too few tricks: the bidder loses 10 for each. Too many: the holder loses 10 for each."),
        doubled = new("Double points", "Every point won or lost in this round counts twice."),
        teams = new("Teams", "Your partner sits opposite you. Everyone bids and plays alone.", "At the end the scores of both partners are added; the best team wins."),
        noSum = new("Bids can't add up", "The last player to bid may not make all bids add up to the number of tricks, so somebody always misses."),
        wheel = new("The Jester's wheel", "Round 1 is plain. From round 2 every round has one special rule, drawn when the cards are dealt.", "It can be half-blind bidding, side bets, the double-edged sword (with 3 tricks or more), chaos, or double points.");
    static Tip Stacked(int decks) => new("Stacked decks", $"{(decks == 3 ? "Three" : "Two")} decks in one, so every coloured card is there {(decks == 3 ? "three times" : "twice")}. But there are only four Sorcerers and four Jesters.",
        "To every trick everybody plays one card, and then everybody one more. You win it with either of yours.", "Of equal cards the first one counts.", "There are half as many tricks as you hold cards.");
    static Tip Of(Wild w) => w switch { Wild.HalfBlind => halfBlind, Wild.SideBets => sideBets, Wild.DoubleEdge => sword, Wild.Chaos => chaos, _ => doubled };

    /// <summary>The special rules of this table. The wheel's rule of the round comes first and isn't listed twice.</summary>
    public static Badge[] Badges(View v) {
        var c = v.Config;
        bool On(Mods m, Wild w) => c.Has(m) && v.Wild != w;
        var all = new List<Badge>();
        if (c.Has(Mods.Wheel)) all.Add(v.Wild is { } now ? new($"Wheel: {Wheel(now).Name}", [Of(now), wheel]) : new("The Jester's wheel", [wheel]));
        if (On(Mods.Chaos, Wild.Chaos)) all.Add(new("Absolute chaos", [chaos]));
        if (On(Mods.DoubleEdge, Wild.DoubleEdge)) all.Add(new("Double-edged sword", [sword]));
        if (On(Mods.SideBets, Wild.SideBets)) all.Add(new("Side bets", [sideBets]));
        if (c.Has(Mods.Teams)) all.Add(new("Teams", [teams]));
        if (c.Has(Mods.Stacked)) all.Add(new("Stacked decks", [Stacked(c.Deck.Copies)]));
        if (On(Mods.HalfBlind, Wild.HalfBlind)) all.Add(new("Half-blind bidding", [halfBlind]));
        return [.. all];
    }
    /// <summary>Everything that applies at this table now: `first` (a boss's rules), the special rules, then the normal game.</summary>
    public static Tip[] Rules(View v, Tip[] first) {
        var c = v.Config;
        return [
            .. first, .. Badges(v).SelectMany(b => b.Tips), .. c.ForbidEvenBids && first.Length == 0 ? [noSum] : (Tip[])[],
            new("Points", "Bid how many tricks you will win.", "Exactly right: {g 20 + 10 per trick}. Wrong: {r −10 per trick} you were off."),
            new("Playing a card", [
                "Follow the colour that was led if you can. Sorcerers and Jesters are always allowed.", .. c.MayTrump ? ["You may also play trump, even if you could follow."] : (string[])[], "If you have neither, play anything.",
                c.ColourAfterWizard ? "If a Sorcerer or Jester opens the trick, the first coloured card after it is the one to follow." : "If a Sorcerer opens the trick, everyone may play any card."]),
            new("Who wins the trick", "The first Sorcerer. Without a Sorcerer the highest trump, then the highest card of the colour that was led. Jesters lose.",
                v.Trump.LeadColour ? "No fixed trump this round: in every trick the colour that was led is the one to beat." : "The trump of this round is at the top of the screen."),
        ];
    }
    /// <summary>The rules of a battle: how it works, then the boss's own rules.</summary>
    public static Tip[] Battle(Boss b, Difficulty d) => [
        new($"Battle: {b.Name} ({d})", [
            b.Strategy, $"Points you score hurt {b.Name}; points you lose hurt you. It works the same the other way round.",
            $"Whoever runs out of life first loses. After {b.Rounds} rounds the one with the greater share of life left wins.",
            "If you both fall in the same round, or are exactly even at the end, it is a draw: the coin decides between the two of you.",
            .. b.Ganged && b.Heads.Length == 0 ? ["Challenge: the others at the table help the boss and play against you."] : (string[])[]]),
        .. b.Twists.Where(t => !t.Modifier).Select(t => new Tip($"Boss rule: {Theme.Say(t.Title)}", t.Text))];

    /// <summary>Why this trick is won, in a few words: most of all when two Sorcerers were played.</summary>
    public static string WhyWon(IReadOnlyList<Played> trick, Suit? trump) {
        var best = trick[Engine.Rules.Winner(trick, trump)].Card;
        if (best.Kind == Kind.Wizard) return trick.Count(p => p.Card.Kind == Kind.Wizard) > 1 ? Theme.Say("The first Sorcerer wins") : Theme.Say("A Sorcerer always wins");
        if (best.Kind == Kind.Jester) return Theme.Say("Only Jesters: the first one wins");
        if (best.IsCrown) return "The Crown wins: no trump is higher";
        if (trick.Count(p => p.Card.IsNumber && p.Card.Suit == best.Suit && p.Card.Rank == best.Rank) > 1) return "Equal cards: the first one wins";
        bool more = trick.Count(p => p.Card.Is(best.Suit)) > 1;
        if (best.Suit == trump) return more ? "The highest trump wins" : "The only trump wins";
        return more ? $"The highest {SuitName(best.Suit)} wins" : $"Nobody else played {SuitName(best.Suit)}";
    }

    public static readonly (string Name, Color Colour)[] Teams = [("A", "#7e1d18"), ("B", "#1b3f80"), ("C", "#2f6b2f"), ("D", "#6a4699"), ("E", "#8a5a12"), ("F", "#2a6f73")];
    public static (string Name, string About) Level(Level l) => l switch {
        Engine.Level.Easy => ("Easy", "Rough bids, often plays a random card. Good for learning."), Engine.Level.Medium => ("Medium (default)", "Plays sensibly to make its bid, but forgets earlier tricks."), _ => ("Hard", "Remembers every card played and reads the other bids."),
    };
    public static string About(Difficulty d) => d switch {
        Difficulty.Easy => "The bosses think less, and you have more life.", Difficulty.Medium => "The story as it is meant to be.", Difficulty.Hard => "The bosses remember every card and go for you.",
        _ => "For masters. The bosses play their very best, and the whole table plays against you.",
    };
}
