# Rules reference (work package P01)

The single source of truth for what the engine implements. **If the code and this file disagree, one of them is a bug.** Every rule here has a test in `packages/game-engine/test/`. Change a rule only by: (1) updating this file, (2) adding a decision to [DECISIONS.md](DECISIONS.md), (3) changing the test, then (4) the code.

Status: **v0.2**. The trump house rule was confirmed by the owner on 2026-10-29. Other open questions are at the bottom.

## 1. Modes and decks

| Mode | Players | Deck | Rounds |
|---|---|---|---|
| Original | 3–6 | 60 cards: 4 suits × ranks 1–13, 4 Wizards, 4 Jesters | 60 ÷ P → 20 / 15 / 12 / 10 |
| Expanded (experimental) | 7–12 | Preset (below) | Always 10 |

Expanded "balanced" deck (design notes §3). This preset is a starting hypothesis, not a balanced game yet.

```
S = 4 + ceil((P − 6) / 4)        Wizards = Jesters = S
R = ceil((10P − 2S) / 4)         ranks 1..R in each of the 4 suits
D = 4R + 2S
```

| P | Top rank | Wizards | Jesters | Deck | Undealt in round 10 |
|---|---|---|---|---|---|
| 7 | 15 | 5 | 5 | 70 | 0 |
| 8 | 18 | 5 | 5 | 82 | 2 |
| 9 | 20 | 5 | 5 | 90 | 0 |
| 10 | 23 | 5 | 5 | 102 | 2 |
| 11 | 25 | 6 | 6 | 112 | 2 |
| 12 | 27 | 6 | 6 | 120 | 0 |

12-player comparison presets: **balanced** 4×27+6+6, **proportional** 4×26+8+8, **conservative** 4×28+4+4. A custom deck can be passed for experiments. It must hold at least P × 10 cards.

Suits are the neutral ♥ ♦ ♣ ♠. They avoid the original game's artwork and carry a symbol as well as a colour, which helps accessibility.

## 2. Round flow

1. **Deal.** The full deck is reshuffled every round. Round *r* deals *r* cards to each player, one at a time, starting left of the dealer. In online and solo games a random player deals round 1, and the deal moves one seat left each round.
2. **Trump.**
   - Turn up the top undealt card, except in the **final round**, when no card is turned up. (In original mode every card is dealt. In expanded mode this is a house rule, applied even when 2 cards stay undealt.)
   - A **number card** turned up → its suit is trump.
   - A **Wizard or Jester** turned up, or **no card** (final round) → there is no trump suit yet. What happens next depends on the room setting `trumpRule`:
     - **`leadEachTrick` (default, our house rule):** nobody chooses a trump colour, not even the dealer on a Wizard. In **each trick**, the first number card played sets the colour everyone must follow for that trick. The winner leads the next trick and so sets the next colour. Only that colour (or a Wizard) can win the trick. If the trick opens with Wizards and/or Jesters, the first number card after them sets the colour (see §3 and `colourAfterWizardLead`).
     - **`standard` (official rules):** Wizard → the dealer chooses a suit after seeing their own hand, and bidding waits until they choose. Jester or no card → no trump.
3. **Bidding.** Bids go clockwise starting left of the dealer, and the dealer bids last. A bid is a whole number from 0 to the hand size. Bids are public.
   - *Optional house rule (off by default):* the dealer may not make the total of all bids equal the hand size.
4. **Play.** The player left of the dealer leads the first trick. The winner of each trick leads the next.
5. **Score**, then the next round starts. Online, the scores stay on screen for 5 seconds and the next round is dealt automatically; nobody has to click. In solo mode against bots you press **Next round** when you are ready. After the last round the game is over and the highest total wins. A tie for first place is settled by the dice duel (§8).

## 3. Playing a card

- **Led suit** = the suit of the first *number* card in the trick.
  - Jesters played before it do not set a suit.
  - If a **Wizard** is played before any number card:
    - **House rule `colourAfterWizardLead` (default on, D-025):** Wizards are skipped like Jesters, so the first coloured card played after any chain of Wizards and Jesters sets the colour everyone after it must follow. The first Wizard still wins the trick.
    - **Off (official rules):** nobody has to follow suit for the rest of that trick.
- When a suit is led and you hold a card of that suit, you must play that suit **or** a Wizard or Jester. Wizards and Jesters are always allowed.
  - **House rule `mayTrumpInsteadOfFollowing` (default on):** if the round has a trump colour, you may also play a **trump** instead of following, even though you hold the led colour. Other colours are still not allowed. Official Wizard rules (setting off): you may trump only when you have no card of the led colour.
- When you have no card of the led suit, you may play anything.

## 4. Who wins a trick

1. The **first Wizard** played wins.
2. If **every** card is a Jester, the **first Jester** wins.
3. Otherwise the **highest trump** wins. If no trump was played, the **highest card of the led suit** wins. Off-suit, non-trump cards never win.

Ranks are unique within a suit, so ordinary cards cannot tie.

## 5. Scoring (per round)

- Exact bid: **20 + 10 × tricks**. A bid of 0 made exactly scores 20.
- Missed bid: **−10 × |bid − tricks|**.

## 6. Reference cases (all covered by tests)

| # | Situation | Expected |
|---|---|---|
| R1 | 13♥, Wizard, Wizard, 13♠ (trump ♠) | 1st Wizard wins |
| R2 | Jester, Jester, Jester | 1st Jester wins |
| R3 | Jester, Jester, 1♣ | 1♣ wins |
| R4 | Jester, 4♣, 13♥, 9♣ (no trump) | Led suit ♣; 9♣ wins |
| R5 | Wizard lead, then 3♣ | House rule on (default): the next players must follow ♣ (the Wizard still wins). Off: no suit to follow for anyone |
| R6 | 13♥, 2♠, 5♠ (trump ♠) | 5♠ wins |
| R7 | 3♥, 13♣ (trump ♦) | 3♥ wins; off-suit never wins |
| R8 | ♥ led, you hold ♥, ♠, Wizard, Jester | You may play ♥, Wizard or Jester, but not ♠ |
| R9 | `standard`: Jester turned up | No trump |
| R10 | `standard`: Wizard turned up | Dealer chooses; nobody else may |
| R11 | `standard`: final round (original, and expanded with 8 players) | No trump |
| R9b | `leadEachTrick`: Wizard or Jester turned up | Nobody chooses trump; bidding starts at once; no fixed trump |
| R10b | `leadEachTrick`: a trick opens with 7♣, you have no ♣ and play 13♥ | You can't win it: only ♣ (or a Wizard) can |
| R11b | `leadEachTrick`: the next trick's winner leads 4♦ | ♦ is the colour for that trick only |
| R8b | ♥ led, trump ♠, you hold ♥, ♠, ♣ (house rule on) | You may play ♥ or ♠ (or a Wizard/Jester), but not ♣. With the setting off, only ♥ |
| R11c | `leadEachTrick`: final round | No card turned up; each trick follows its lead colour |
| R12 | Bid 0 / made 0 → 20; bid 3 / made 3 → 50; bid 3 / made 1 → −20; bid 0 / made 2 → −20 | as stated |
| R13 | Out-of-turn bid or play, bid > hand size, card not in hand, failing to follow suit | Rejected with an error code; game state unchanged |

## 7. Absent players and bots (Q4, decided and built 2026-11-01)

- A disconnected player keeps their seat. They get it back by refreshing, or by joining with the same name. The host can always end the game.
- **Stand-in bot:** when it is a disconnected player's turn, the game waits **15 s** (counted from the start of their turn, or from when they dropped if later). Then a **medium bot** plays for them, at bot speed, until they reconnect; the seat shows "BOT PLAYING". Their points count as theirs. The moment they are back, the bot steps aside.
- If every human is disconnected, nothing moves until someone returns.
- **Bots in a room:** the host can add computer players (easy, medium or hard) in the lobby; they count as players.
- **Solo mode:** "Play vs bots" on the home page: you against 2–11 bots of one level, played in your browser.
- Bots only know what a player in their seat would know (their own hand, the table, the bids; hard bots also remember the cards played earlier in the round). See D-024.

## 8. Ties for first place: the dice duel (Q5, decided 2026-11-01)

Built (F06, 3 Nov). If two or more players share the highest total at the end:

1. A 20-sided die (d20) is rolled for the tied players.
2. Before each roll, every tied player guesses a number from 1 to 20, one after another. **A number already taken this roll cannot be chosen** by another tied player.
3. The die is rolled (by the server). The player whose number comes up **wins the game**. If nobody guessed it, the duel goes on with another roll.
4. **The first guesser changes every roll** (rotating through the tied players), so nobody always gets first pick.

- **The duel only decides the winner** (D-031). With 3+ tied players the others stay tied on points; the final list shows the winner first.
- The first roll starts with the tied player in the lowest seat. Bots guess a random free number. The die has its own random stream from the secret game seed, so it can't be predicted and doesn't change any deal.
- With 2 tied players a duel takes about 10 rolls on average; each roll animates for about 1.5 s.

## 9. Experimental modifiers (off by default)

Optional rules ticked under **Experimental game modes** (solo setup and lobby; the in-app guide has a page with examples for each). Ideas and plans for the others are in [ROADMAP.md](ROADMAP.md#experimental-features-after-m5).

**Half-blind bidding (EX4, built 2026-11-04).**
1. After the deal, ⌊round / 2⌋ random cards of every hand are **face down for their owner** (round 1: none; rounds 2–3: one; rounds 4–5: two; …).
2. Everyone else **can see** those cards: they are shown on that player's seat ("can't see"). So you see the other players' hidden cards, and they see yours.
3. This lasts through choosing trump (standard trump rule) and bidding. When the **last bid** is in, every card turns face up and play goes on as usual.
4. Bots bid on the cards they can see, count each hidden card as an average card, and use the other players' hidden cards as known cards.
5. The hidden cards come from their own random stream of the game seed, so the deal itself is the same with the modifier on or off.

**Teams (EX6, built 2026-11-04).**
1. Even player counts only (the game won't start otherwise). You play with the player sitting **opposite** you: seat *i* with seat *i + n/2* (4 players: 1 & 3, 2 & 4; 6 players: 1 & 4, 2 & 5, 3 & 6).
2. Everyone still bids, plays and scores alone; partners can't see each other's cards (with half-blind, you see your partner's hidden cards like everyone else's).
3. The **team total** (sum of the partners' scores) decides: the highest team wins.
4. If two or more teams tie for first, **all players of those teams** play the dice duel (§8); the team of the player whose number comes up wins.

**Side bets (EX5, built 2026-11-04).**
1. With your bid you may also bet how many tricks **one other player** wins this round, or choose "No bet".
2. Side bets are **secret** until the round ends; then the summary shows them.
3. A side bet scores like a bid on that player's tricks: exact = 20 + 10 per trick, otherwise −10 per trick off.
4. If your own bid **and** your side bet are both exact: **+20 bonus**.
5. *Example, round 3:* you bid 1 and bet 0 on Anna. You win 2, Anna 0: −10 + 20 = **+10**. You win 1, Anna 0: 30 + 20 + 20 = **+70**. You win 0, Anna 1: −10 − 10 = **−20**.
6. Bots never make side bets.
7. With absolute chaos on, "your bid exact" (for the bonus) means: the player who held your cards won exactly your bid.

**Double-edged sword (EX7, built 2026-11-04).**
1. From **round 3**, after all bids are placed, each player in bidding order may change **one other player's bid by any amount *k***; their **own bid changes by 2*k*** in the same direction. Or they decline.
2. No bid may go below 0 or above the number of cards in hand, for the target **and** for yourself: such a change is refused (the game only offers the valid ones). Each change is checked against the bids as they stand at that moment.
3. Targeting rule (host's choice): a player can be targeted **any number of times** (default), or **at most once per round**.
4. The "bids can't add up" house rule only applies to the original bids.
5. Everyone sees the changes; seats show the earlier bid ("was 1"), and the round summary shows "2 (was 1)".
6. *Examples:* round 4, bids 0 / 1 / 2: the first bidder gives the second +1 → 2 / 2 / 2. Round 5, bids 3 and 2: the first gives the second −1 → 1 and 1.
7. Bots always decline.

**Absolute chaos (EX8, built 2026-11-04).**
1. You bid on your own cards. Then **every hand passes to the left**: you play your right neighbour's cards, and **their bid goes with them**.
2. Scoring, for each hand: **exact** → the bidder **and** the holder both get 20 + 10 per trick. **Fewer** tricks than bid → the **bidder** gets −10 per missing trick, the holder 0. **More** tricks than bid → the **holder** gets −10 per extra trick, the bidder 0.
3. So everyone scores twice each round: as bidder and as holder. The summary shows both ("Bidder / holder").
4. *Example, round 2:* P1 bids 1 and P2 plays P1's cards. P2 wins 0 → P1 −10. P2 wins 1 → P1 +30 and P2 +30. P2 wins 2 → P2 −10, P1 0.

**Deck and length (EX2, EX3, built 2026-11-04).**
1. **Extra colours:** the host adds 0, 1 or 2 colours: **Pearl** (white, a pearl) and **Onyx** (black, a tower). They play exactly like the four: they can be led, must be followed, and can be trump (turned up, or chosen by the dealer).
2. **Cards per colour:** 5 to 30 instead of the standard (13 in original mode; the deck formula in expanded mode).
3. With either of them, the game has as many rounds as the deck allows: ⌊deck / players⌋. *Examples:* 4 players with both extra colours: 6 × 13 + 8 = 86 cards → 21 rounds. 3 players with 10 cards per colour: 4 × 10 + 8 = 48 cards → 16 rounds.
4. **Rounds:** in any game the host may choose to play fewer rounds than the deck allows. The last round still has no turned-up card.
5. Original mode only uses a different deck when extra colours or cards per colour are switched on.

**Order within a round when several modifiers are on:** deal → hide (half-blind) → bids and side bets → double-edged sword → reveal (half-blind) → hands pass left (chaos) → play → score. All modifiers can be combined (teams still need an even number of players).

## 10. Wizard Extreme (EX1, built 2026-11-04; solo against bots and in online rooms)

A separate game, after the official spin-off. **You predict how many tricks you win and in which colours**, and the fewest penalty points win.

1. **Cards:** five colours, no Wizards or Jesters. **Crimson is always trump**; the others are Gold, Azure, Verdant and Onyx (the spin-off's purple). 3 players use 1–9 of each colour, 4 players 1–12, 5 players 1–15, so everyone gets **15 cards**.
2. **Rounds:** as many as players, except 6 with 3 players. The dealer moves on each round.
3. **Prediction**, clockwise from the dealer's left: take seals in the colours of the tricks you expect to win (pool: 5 Crimson, 3 of each other colour), or become the **black magician** (one player per round, takes no seals). Taking nothing means you expect no tricks.
4. **Empty pool:** if a colour runs out, the seal comes from the other player holding the most of it (the nearest to your left on a tie), who gets a **white joker seal** instead.
5. **Play:** follow the led colour if you can; otherwise discard or trump with Crimson. Highest Crimson wins, else the highest card of the led colour.
6. **Giving back:** the trick's winner returns one seal of the led colour. Crimson led: a Crimson seal. A Crimson card that trumped another colour: Crimson or the led colour. A white seal fits any trick. With more than one option, the winner chooses.
7. **Black seals:** a winner with no fitting seal takes a black seal, at most 6 per round (after that, nobody does). The black magician gives back nothing and never takes a black seal.
8. **Penalties at the end of a round:** each coloured seal left 2, black 3, white 4. The black magician scores 4 minus all the black seals the others took (never below 0); variant: start at 5.
9. **Winner:** the fewest penalty points. Players tied on the fewest share the win.
10. Bots predict a seal for each strong card (high Crimson, the top cards of other colours) and become the black magician when they expect almost nothing.

## Decided questions

| # | Question | Decision (2026-11-01) |
|---|---|---|
| Q1 | "Bids can't add up" on by default? | **No, keep it off by default**; the host can tick it in the lobby (D-008, confirmed). |
| Q2 | "Last trick" review button? | **No, only the trick on the table.** Remembering played cards is part of the challenge (D-019). |
| Q3 | Expanded mode: ranks 1–27 as numbers or bands? | **Deferred** to the expanded-deck phase (X01–X02). |
| Q4 | Disconnect mid-game? | After 15 s on their turn, a **medium bot stands in** until they reconnect; bots can also be added to rooms, and there is a solo mode (§7, D-020, D-024; built 1 Nov). |
| Q5 | Ties in the final score? | **Dice duel** for first place (§8, D-021). |
| Q6 | Project name? | **Jester's Gambit** (chosen 1 Nov, D-023). A trademark/domain check and the rights review still come before any public launch. |
