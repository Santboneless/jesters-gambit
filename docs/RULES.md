# Rules reference (work package P01)

The single source of truth for what the engine implements. **If the code and this file disagree, one of them is a bug.** Every rule here has a test in `packages/game-engine/test/`. Change a rule only by: (1) updating this file, (2) adding a decision to [DECISIONS.md](DECISIONS.md), (3) changing the test, then (4) the code.

Status: **v0.3**. Since D-077 the group's own way of playing *is* the base game: these rules, without a "house rule" label. Four of them can be changed for a game under **Additional game modes and options** (marked *Option* below). Decided questions are at the bottom.

## 1. Modes and decks

| Mode | Players | Deck | Rounds |
|---|---|---|---|
| Original | 3–6 | 60 cards: 4 suits × ranks 1–13, 4 Sorcerers, 4 Jesters | 60 ÷ P → 20 / 15 / 12 / 10 |
| Expanded (big tables) | 7–12 | Preset (below) | Always 10 |

Expanded "balanced" deck (design notes §3). This preset is a starting hypothesis, not a balanced game yet.

```
S = 4 + ceil((P − 6) / 4)        Sorcerers = Jesters = S
R = ceil((10P − 2S) / 4)         ranks 1..R in each of the 4 suits
D = 4R + 2S
```

| P | Top rank | Sorcerers | Jesters | Deck | Undealt in round 10 |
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
   - Turn up the top undealt card, except in the **final round**, when no card is turned up. (In original mode every card is dealt. In expanded mode this applies even when 2 cards stay undealt.)
   - A **number card** turned up → its suit is trump.
   - A **Sorcerer or Jester** turned up, or **no card** (final round) → there is no trump suit yet. Setting `trumpRule`:
     - **`leadEachTrick` (the rule):** nobody chooses a trump colour, not even the dealer on a Sorcerer. In **each trick**, the first number card played sets the colour everyone must follow for that trick. The winner leads the next trick and so sets the next colour. Only that colour (or a Sorcerer) can win the trick. If the trick opens with Sorcerers and/or Jesters, the first number card after them sets the colour (see §3 and `colourAfterWizardLead`).
     - *Option* "The dealer picks trump" (`standard`): Sorcerer → the dealer chooses a suit after seeing their own hand, and bidding waits until they choose. Jester or no card → no trump.
3. **Bidding.** Bids go clockwise starting left of the dealer, and the dealer bids last. A bid is a whole number from 0 to the hand size. Bids are public.
   - *Option* "Bids can't add up" (`forbidBidSumEqualsHandSize`): the dealer may not make the total of all bids equal the hand size.
4. **Play.** The player left of the dealer leads the first trick. The winner of each trick leads the next.
5. **Score**, then the next round starts. Online, the next round is dealt automatically 6 seconds after the last card; nobody has to click. In solo mode against bots you press **Next round** when you are ready. After the last round the game is over and the highest total wins. A tie for first place is settled by a coin toss (§8).

## 3. Playing a card

- **Led suit** = the suit of the first *number* card in the trick.
  - Jesters played before it do not set a suit.
  - If a **Sorcerer** is played before any number card:
    - Sorcerers are skipped like Jesters, so the first coloured card played after any chain of Sorcerers and Jesters sets the colour everyone after it must follow. The first Sorcerer still wins the trick.
    - *Option* "Any card after a Sorcerer" (`colourAfterWizardLead` off): nobody has to follow suit for the rest of that trick.
- When a suit is led and you hold a card of that suit, you must play that suit **or** a Sorcerer or Jester. Sorcerers and Jesters are always allowed.
  - If the round has a trump colour, you may also play a **trump** instead of following, even though you hold the led colour. Other colours are still not allowed. *Option* "Trump only when you can't follow" (`mayTrumpInsteadOfFollowing` off): you may trump only when you have no card of the led colour.
- When you have no card of the led suit, you may play anything.

## 4. Who wins a trick

1. The **first Sorcerer** played wins.
2. If **every** card is a Jester, the **first Jester** wins.
3. Otherwise the **highest trump** wins. If no trump was played, the **highest card of the led suit** wins. Off-suit, non-trump cards never win.

Ranks are unique within a suit, so ordinary cards cannot tie. Only with stacked decks (§9) the same card can be there twice: then the **first** one counts.

## 5. Scoring (per round)

- Exact bid: **20 + 10 × tricks**. A bid of 0 made exactly scores 20.
- Missed bid: **−10 × |bid − tricks|**.

## 6. Reference cases (all covered by tests)

| # | Situation | Expected |
|---|---|---|
| R1 | 13♥, Sorcerer, Sorcerer, 13♠ (trump ♠) | 1st Sorcerer wins |
| R2 | Jester, Jester, Jester | 1st Jester wins |
| R3 | Jester, Jester, 1♣ | 1♣ wins |
| R4 | Jester, 4♣, 13♥, 9♣ (no trump) | Led suit ♣; 9♣ wins |
| R5 | Sorcerer lead, then 3♣ | The next players must follow ♣ (the Sorcerer still wins). With "Any card after a Sorcerer": no suit to follow for anyone |
| R6 | 13♥, 2♠, 5♠ (trump ♠) | 5♠ wins |
| R7 | 3♥, 13♣ (trump ♦) | 3♥ wins; off-suit never wins |
| R8 | ♥ led, you hold ♥, ♠, Sorcerer, Jester | You may play ♥, Sorcerer or Jester, but not ♠ |
| R9 | `standard`: Jester turned up | No trump |
| R10 | `standard`: Sorcerer turned up | Dealer chooses; nobody else may |
| R11 | `standard`: final round (original, and expanded with 8 players) | No trump |
| R9b | `leadEachTrick`: Sorcerer or Jester turned up | Nobody chooses trump; bidding starts at once; no fixed trump |
| R10b | `leadEachTrick`: a trick opens with 7♣, you have no ♣ and play 13♥ | You can't win it: only ♣ (or a Sorcerer) can |
| R11b | `leadEachTrick`: the next trick's winner leads 4♦ | ♦ is the colour for that trick only |
| R8b | ♥ led, trump ♠, you hold ♥, ♠, ♣ | You may play ♥ or ♠ (or a Sorcerer/Jester), but not ♣. With "Trump only when you can't follow", only ♥ |
| R11c | `leadEachTrick`: final round | No card turned up; each trick follows its lead colour |
| R12 | Bid 0 / made 0 → 20; bid 3 / made 3 → 50; bid 3 / made 1 → −20; bid 0 / made 2 → −20 | as stated |
| R13 | Out-of-turn bid or play, bid > hand size, card not in hand, failing to follow suit | Rejected with an error code; game state unchanged |

## 7. Absent players and bots (Q4, decided and built 2026-11-01)

- A disconnected player keeps their seat. They get it back by refreshing, or by joining with the same name. The host can always end the game; if the host leaves, or is away for a minute, somebody who is there becomes the host.
- **Stand-in bot:** when it is a disconnected player's turn, the game waits **15 s** (counted from the start of their turn, or from when they dropped if later). Then a **medium bot** plays for them, at bot speed, until they reconnect; the seat shows "BOT PLAYING". Their points count as theirs. The moment they are back, the bot steps aside.
- **Somebody who is there but doesn't move:** after 30 s of waiting the host can let a bot play for them until they are back (D-156). In the lobby the host can remove a person; the invitation still works. In ranked matches there is a clock instead.
- If every human is disconnected, nothing moves until someone returns.
- **Bots in a room:** the host can add computer players (easy, medium or hard) in the lobby; they count as players.
- **Solo mode:** "Play solo" on the home page, then **Free play**: you against 2–11 bots of one level, played in your browser. **Daily deal:** the same game against the same 3 medium bots for everybody on the same date; it counts once a day (D-109), and days in a row are counted (D-130). Four rounds with different numbers of cards (3 to 8, the most at the end, 19 to 21 in all), which come from the date; no trump in the last one, as always (D-122). **Weekly challenge:** the same once a week, from Monday to Sunday, with one or two of the additional modes and options: five rounds of 3 to 7 cards (D-137).
- Bots only know what a player in their seat would know (their own hand, the table, the bids; hard bots also remember the cards played earlier in the round). See D-024.

## 8. Ties for first place: the coin toss (Q5; D-161, 2026-12-26)

If two or more players share the highest total at the end, a coin decides. It has a **crown** on one side and a **cap** (the fool's cap) on the other.

1. **Two players:** one of them calls crown or cap, the other has the other side. One toss, and it is decided.
2. **More than two:** they stand in two halves, drawn by lot (of an odd number one half is smaller). One of a half calls for all of them; the half that is wrong is out. Then the next toss, until one is left. Twelve players need four tosses at most.
3. **Who calls:** of all who are still in, the first by seat, people before bots. He calls for the half he stands in.
4. **Teams** always stand together, so two tied teams need one toss.

- **The toss only decides the winner** (D-031). The others who tied stay tied on points; the final list shows the winner first.
- Everybody has the same chance, whoever calls and whatever is called (tested with thousands of ties between 2, 3 and 5).
- The coin and the lots have random streams of their own from the secret game seed: they can't be predicted, and they change no deal. Bots call at random.
- Until 26 December it was a 20-sided die: everybody guessed a number, until one of them came up. With two players that took about ten rolls.

## 9. Additional game modes (off by default)

Optional rules ticked under **Additional game modes and options** (free play and lobby; the in-app guide has a page with examples for each). Ideas and plans for the others are in [ROADMAP.md](ROADMAP.md#experimental-features-after-m5).

**Half-blind bidding (EX4, built 2026-11-04).**
1. After the deal, ⌊round / 2⌋ random cards of every hand, **at most 3**, are **face down for their owner** (round 1: none; rounds 2–3: one; rounds 4–5: two; from round 6: three).
2. Everyone else **can see** those cards: they are shown on that player's seat ("can't see"). So you see the other players' hidden cards, and they see yours.
3. This lasts through choosing trump (standard trump rule) and bidding. When the **last bid** is in, every card turns face up and play goes on as usual.
4. Bots bid on the cards they can see, count each hidden card as an average card, and use the other players' hidden cards as known cards.
5. The hidden cards come from their own random stream of the game seed, so the deal itself is the same with the modifier on or off.

**Teams (EX6, built 2026-11-04).**
1. Even player counts only (the game won't start otherwise). You play with the player sitting **opposite** you: seat *i* with seat *i + n/2* (4 players: 1 & 3, 2 & 4; 6 players: 1 & 4, 2 & 5, 3 & 6).
2. Everyone still bids, plays and scores alone; partners can't see each other's cards (with half-blind, you see your partner's hidden cards like everyone else's).
3. The **team total** (sum of the partners' scores) decides: the highest team wins.
4. If two or more teams tie for first, the coin decides (§8): the players of a team stand together, and the half that is wrong is out.

**Side bets (EX5, built 2026-11-04).**
1. With your bid you may also bet how many tricks **one other player** wins this round, or choose "No bet".
2. Side bets are **secret** until the round ends; then the summary shows them.
3. Right: **+10**. Wrong: **−10**, however far off (D-068; before, a side bet scored like a bid and paid more than the game itself).
4. *Example, round 3:* you bid 1 and bet 0 on Anna. You win 1, Anna 0: 30 + 10 = **+40**. You win 2, Anna 0: −10 + 10 = **0**. You win 0, Anna 1: −10 − 10 = **−20**.
5. Bots bet when they are sure enough: in about 1 round of 7 with 4 players, 1 of 2 with 6.

**Double-edged sword (EX7, built 2026-11-04).**
1. From **round 3**, after all bids are placed, each player, **last bidder first** (D-068), may change **one other player's bid by any amount *k***; their **own bid changes by 2*k*** in the same direction. Or they decline.
2. No bid may go below 0 or above the number of cards in hand, for the target **and** for yourself: such a change is refused (the game only offers the valid ones). Each change is checked against the bids as they stand at that moment.
3. Targeting rule (host's choice): a player can be targeted **any number of times** (default), or **at most once per round**.
4. The "bids can't add up" option only applies to the original bids.
5. Everyone sees the changes; seats show the earlier bid ("was 1"), and the round summary shows "2 (was 1)".
6. *Examples:* round 4, bids 0 / 1 / 2: the first bidder gives the second +1 → 2 / 2 / 2. Round 5, bids 3 and 2: the first gives the second −1 → 1 and 1.
7. Bots use it when it helps them.

**Absolute chaos (EX8, built 2026-11-04).**
1. You bid on your own cards. Then **every hand passes to the left**: you play your right neighbour's cards, and **their bid goes with them**.
2. Scoring, for each hand: **exact** → the bidder **and** the holder both get 20 + 10 per trick. **Fewer** tricks than bid → the **bidder** gets −10 per missing trick, the holder 0. **More** tricks than bid → the **holder** gets −10 per extra trick, the bidder 0.
3. So everyone scores twice each round: as bidder and as holder. The summary shows both ("Bidder / holder").
4. *Example, round 2:* P1 bids 1 and P2 plays P1's cards. P2 wins 0 → P1 −10. P2 wins 1 → P1 +30 and P2 +30. P2 wins 2 → P2 −10, P1 0.

**The Jester's wheel (EX9, built 2026-12-22, D-069).**
1. Round 1 is a plain round. From **round 2** every round has **one special rule**, drawn when the cards are dealt and announced to everyone: half-blind, side bets, the double-edged sword (from round 3), absolute chaos, or **double points** (every point of the round counts twice).
2. The same rule never comes twice in a row. A mode that is also ticked by itself counts in every round and is not on the wheel.
3. The draw has its own random stream of the game seed, so the deals are the same with the wheel on or off.

**Stacked decks (EX10, built 2026-12-29, D-190).**
1. **Two decks** (the host can take **three**) are shuffled into one. So every **coloured** card is there twice or three times. But there are never more than **four Sorcerers and four Jesters**, however many decks and players there are (D-192). *Example:* two usual decks are 2 × 52 + 8 = 112 cards.
2. A trick is **two laps**: everybody plays one card, then everybody plays another one, in the same order. Only then is the trick decided.
3. So round *n* has **2 × *n* cards** in every hand and ***n* tricks**, and you bid 0 to *n*. *Example, round 5:* 10 cards each, 5 tricks, bids from 0 to 5.
4. The first coloured card of the trick sets the colour **for both laps**, and you follow it with both cards as long as you have it (§3). A Sorcerer or a Jester is always allowed.
5. All cards of both laps count together, and either of your two can win (§4). Of **equal cards the first one played counts**. *Example:* the Dragon of Crimson is led, and somebody plays the other one in the second lap: the first one wins.
6. **At most 10 rounds**, and as many as the deck allows. Scoring stays as it is.
7. It goes together with every other mode, but it is not on the Jester's wheel, and there is none of it in ranked play, story mode, on the Road, in the daily deal or the weekly challenge.

**Deck and length (EX2, EX3, built 2026-11-04).**
1. **Extra colours:** the host adds 0, 1 or 2 colours: **Pearl** (white, a pearl) and **Onyx** (black, a tower). They play exactly like the four: they can be led, must be followed, and can be trump (turned up, or chosen by the dealer).
2. **Cards per colour:** 5 to 30 instead of the standard (13 in original mode; the deck formula in expanded mode).
3. A different deck doesn't change the usual number of rounds, unless it is too small (D-068). *Examples:* 4 players with both extra colours: 6 × 13 + 8 = 86 cards → 15 rounds, as usual. 3 players with 10 cards per colour: 4 × 10 + 8 = 48 cards → 16 rounds.
4. **Rounds:** in any game the host may choose fewer rounds, or, with a bigger deck, more: up to what the deck allows, at most 20. The last round still has no turned-up card.
5. Original mode only uses a different deck when extra colours or cards per colour are switched on.

**Order within a round when several modifiers are on:** deal → hide (half-blind) → bids and side bets → double-edged sword → reveal (half-blind) → hands pass left (chaos) → play → score. All modifiers can be combined (teams still need an even number of players).

## 10. Sealed Fate (EX1, built 2026-11-04; solo against bots and in online rooms)

A separate game. Its rules follow a published card game by Stefan Dorra; its name, its words and the pictures are ours (D-124). **You predict how many tricks you win and in which colours**, and the fewest penalty points win.

1. **Cards:** five colours, no Sorcerers or Jesters. **Crimson is always trump**; the others are Gold, Azure, Verdant and Onyx (purple in the published game). 3 players use 1–9 of each colour, 4 players 1–12, 5 players 1–15, so everyone gets **15 cards**.
2. **Rounds:** as many as players, except 6 with 3 players. The dealer moves on each round.
3. **Prediction**, clockwise from the dealer's left: take seals in the colours of the tricks you expect to win (pool: 5 Crimson, 3 of each other colour), or become the **doomsayer** (one player per round, takes no seals). Taking nothing means you expect no tricks.
4. **Empty pool:** if a colour runs out, the seal comes from the other player holding the most of it (the nearest to your left on a tie), who gets a **white joker seal** instead.
5. **Play:** follow the led colour if you can; otherwise discard or trump with Crimson. Highest Crimson wins, else the highest card of the led colour.
6. **Giving back:** the trick's winner returns one seal of the led colour. Crimson led: a Crimson seal. A Crimson card that trumped another colour: Crimson or the led colour. A white seal fits any trick. With more than one option, the winner chooses.
7. **Black seals:** a winner with no fitting seal takes a black seal, at most 6 per round (after that, nobody does). The doomsayer gives back nothing and never takes a black seal.
8. **Penalties at the end of a round:** each coloured seal left 2, black 3, white 4. The doomsayer scores **7** minus all the black seals the others took (never below 0); easier variant: start at 5. (The published game starts at 4 or 5; see D-071.)
9. **Winner:** the fewest penalty points. Players tied on the fewest share the win.
10. Bots play each possible prediction out in their heads (40 imagined deals) and take the seals, or the doomsayer, that cost the least on average.

## 11. Boss battles (Play solo → Story mode, built 2026-12-22, D-070)

Short games against one opponent with a character of its own, at a normal table for 4 (you, the boss opposite you, two others who only play cards). Two bosses have another table (D-196): Dax plays two against two, and at King Ralf's there are seven.

1. The card game is unchanged. On top of it, both sides have **life**. After every round, **points you score hit the boss and points you lose hurt you**; the boss's points work the same way against you.
2. Whoever runs out of life first loses. After the last round the side with the greater share of its life left wins. **Draw:** if both fall in the same round, or are exactly even after the last one, you and the boss settle it with the **coin toss** of §8, and you call.
3. **Difficulty:** Easy, Medium, Hard or Challenge, chosen on the list or before a battle. It changes how well the boss plays and both life totals; on Challenge the others at the table help the boss (never your own partner). **Stars** are counted per difficulty: one for winning, two with a third of your life left, three with two thirds.
4. Beat a boss at any difficulty to open the next. What an older save had open (another order, and three lost battles opened the next boss) stays open, with everybody who stands before it now. Progress is kept in the browser.
   - **Stuck** (D-198): after the fifth lost battle in a row against a boss, and after every further one, the results offer one way out. Above Easy: the next lower difficulty, if this boss was never fought to the end on any lower one. On Easy: *Go on to the next boss*; the boss then counts as **passed by**, not as beaten, and waits. A win ends the row, a battle given up is no loss. Nobody comes after the Jester, so there is no such offer there.
   - **The tale** (D-196) is told once, in small pieces: a beginning, what you find at every stop, what comes of the first win, an end. All of it can be read again on the page of the way.
5. Bosses never see more than a player in their seat would.

| # | Boss | How it plays | Its own rule |
|---|---|---|---|
| 1 | Grik, the Coin Thief | greedy, often bids one too many | none |
| 2 | Old Clod, the Golem | slow and honest | stone skin: in every round the first 6 of your damage bounce off; what his own missed bid costs him, he feels |
| 3 | Bertram, the Giant | greedy | big feet: every trick he wins costs you 6 life, whatever he bid |
| 4 | Queen Maud | thinks her bid through | court manners: whoever has the colour that was led must follow it; no trump instead (Sorcerers and Jesters as always) |
| 5 | Wanda of the Bog | always bids 0 and ducks every trick she can | bids can't add up (if her 0 is forbidden she bids 1) |
| 6 | The Hydra | three heads that help each other and share one life; each counts a third | three against one |
| 7 | Ignara, the Dragon | hurts you even at her own cost | from round 5 every blow counts 1.5 times |
| 8 | Little Dot, the Kraken | often bids one too many | ink: the deck has a fifth colour, black |
| 9 | Sir Cole, the Crusader | careful, spoils your bid | double-edged sword |
| 10 | Vesper, the Basilisk | reads your hidden cards | half-blind bidding |
| 11 | Neferu, the Sphinx | bets on what the others will do | side bets |
| 12 | Dax, the Demon | he and his imp help each other, and so do your partner and you | teams, two against two: half of what each of the two scores and loses counts |
| 13 | King Ralf | wants his guests to look good | the banquet: seven at the table, 8 rounds; every one of his five guests who misses a bid costs him 4 life |
| 14 | Nerine, the Siren | thinks her bid through, glad when you miss yours | stacked decks: two decks in one, two cards from everybody to a trick, 8 rounds |
| 15 | Mortimer, the Lich | remembers every card | heals what you lose when you miss |
| 16 | The Jester | the strongest bidder | the Jester's wheel |

First those who play plain cards, then one new rule after the other. The seven that were not in the story before D-196 are 2, 3, 4, 8, 12, 13 and 14; five of them came from the Road (§12), where Nerine has another rule. In the team battle **your partner** sits opposite you and Dax to your left; a draw is still between you and him. A guest **misses** the bid they played for: under chaos that would be the one that came with their cards.

**Secret (spoiler!):** when all sixteen are beaten, at any difficulty, the seventeenth boss appears: **the Sorcerer**, the hardest of all. Two rules of his own: the deck holds **eight Sorcerers** instead of four (64 cards), and he has a **second life**: the first time his life runs out he rises with 60% of it, and from then on every round is played with **absolute chaos** (§9) and every blow counts 1.5 times, both ways (D-079). If you fall in the round he rises in, you have lost.

## 12. The Road (Play solo → The Road, built 2026-12-25, D-157)

Battles as in §11, one after the other, with one life for all of them, against three opponents.

1. **Four roads** (D-162): *Easy* with 6 bosses, *Medium* with 9, *Hard* with 12, *Challenge* with 15. The bosses play as they do in the story at this difficulty. Who stands where is another matter every time: the simple ones first, shuffled three by three (not on *Easy*, where the very first is always one of the three simplest), and always the Sorcerer at the end. On *Challenge* and on the endless road there are seventeen to be met (D-201): the first eight of the list always come, two of the meaner ones stay at home every time, by lot. You begin with 150 life and get 20 back after every win. If your life runs out, the road ends.
2. **A fight** has rounds of 3, 4, 5 and 6 cards, then of 7. After twelve rounds the side with the greater share of its life left wins. Every boss has a life of its own for the Road (`road` in `boss.ts`, `life` in `roadbosses.ts`), whatever it has in the story. The first one begins with about a quarter of that; the last one has 0.7 times as much on *Easy*, 1.05 times on *Medium*, 1.7 times on *Hard* and 2.2 times on *Challenge*.
3. **The further, the harder they hit:** what a boss scores costs you more and more life, up to 1.2 times on *Medium*, 1.6 times on *Hard* and twice as much on *Challenge*. Your own missed bids always cost what they cost.
4. **Before every fight** you choose one of three **keepsakes**, small rules that only you have until the road ends. Instead you can rest (50 life), except before the first fight. After every third boss the three are **treasures**: rare and strong.
5. **Found again, they count again:** most keepsakes can be in your bag more than once (`most` in `KEEPSAKES`: two to six). Damage, life and protection add up, what multiplies multiplies again (6); what you press yourself can be pressed once more. One you have already is offered twice as often as a new one, and one that is full never.
6. **Damage** (D-176): first what the round was worth to you by the card game and what the boss's own missed bid costs it (D-202), then everything your keepsakes add, whatever kind they are, and then every × multiplies all of it, one after the other: two Paper Swords are ×2.25, with an Echo Shell ×3.38. Only what is a share of the boss's life comes on top and is not multiplied: what the Bookworm eats, and King Ralf's guests (13). Then what protects you, then what heals. No side hits for less than nothing.
7. Keepsakes that you press yourself can be used once in a fight or once in a round for each one you have, at the moment their text says. A saved run remembers what was used. **The Spyglass** opens a hand of your choice until the round is over; in the next round you choose again, somebody else or the same.
8. **The Crown** is a card of the trump colour with a number above every other. All rules of §3 and §4 hold for it. If a round has no trump, the Crown's colour is trump. Under chaos it comes into the hand you play, after the hands have moved. **The Weathercock** makes another colour trump before you bid; bids that are made already stay, and the Crown changes with it.
9. **Behind the end of a road** (D-177) wait three keepsakes that are not found before: from the next run on they can turn up on every road, and twice as often as others. *Easy:* Marching Drum, Acorn, Seven-League Boots. *Medium:* Empty Throne, Friendly Leech, Long Shadow. *Hard:* Falling Star, Bookworm, Phoenix Feather. *Challenge:* Stuffed Backpack, Bottled Thunder, Glass Sword.
10. **The endless road** (D-179) opens when all four were walked to their ends, in any order. The first fifteen bosses are those of *Challenge*; then fifteen of the seventeen come again and again, another two missing and in another order every time, the Sorcerer always as the last of them. Every boss has more life than the one before, and the steps grow, too; they also hit harder and harder. What hits harder and what gives life can be in your bag as often as you find it (what multiplies five times); what protects you as often as elsewhere, and the Pot Lid isn't there at all. It ends when you do.
11. **Points** (D-178), for every fight: 100 for the boss and 10 more for each one before it; 10 for every bid you kept; up to 50 for the share of life you have left; 10 for every round it took less than five. A lost fight: up to 50 for what the boss has lost, and the bids. The end of a road: 500. All of it ×1 on *Easy*, ×1.5 on *Medium*, ×2 on *Hard*, ×3 on *Challenge* and *Endless*. **Stars** (D-180) are for the points of a whole run, when it is over: *Easy* 750, 1,500 and 1,750; *Medium* 1,700, 3,300 and 3,750; *Hard* 3,000, 6,000 and 6,700; *Challenge* 5,500, 11,300 and 12,700; *Endless* 3,000, 10,000 and 30,000. Single bosses give none here.
12. **Score:** bosses beaten, then points, then all the damage you dealt. The best on each road, the last run and the ten with the most points (*Best runs*) are kept in the browser, and a run can be copied as text for your friends. You can start over at any time (D-159): the run ends as it stands, and counts.

**Five bosses were on the Road first** (now they are in the story, too: §11). Four play the same way in both; Nerine sings only here, and not on the two long roads (13):

| Boss | Rule |
|---|---|
| Queen Maud | Whoever has the colour that was led must follow it; no trump instead. (Sorcerers and Jesters as always.) |
| Old Clod, the Golem | In every round the first 6 of your damage bounce off. What a missed bid costs him, he feels, and the Bookworm eats through stone |
| Little Dot, the Kraken | The deck has a fifth colour, black |
| Bertram, the Giant | Every trick he wins costs you 6 life, whatever he bid |
| Nerine, the Siren | In every round one of your keepsakes sleeps and does nothing, all you have of it. Never one that would take away life, a boss's lost third or what you see or press |

13. **The two long roads, *Challenge* and *Endless*, have three tables that the others don't** (D-201):
   - **Dax: two against two.** What you and your partner score hits him with its half, and what each of you loses costs you half. What a keepsake *adds* counts whole, and what *multiplies* takes your partner's half along. Everything that looks at *your bid* looks at yours alone: Steady Hand, Safety Net, Paper Sword, String of Beads and all the others that say "keep" or "miss". Your partner's missed bid is something that hurts you, like the boss's points: the Thick Coat, the Pot Lid, the Drawbridge, the Old Umbrella and the coin help against it. A Pinch of Salt works when Dax or his imp has missed; for the Hand Mirror, the Keyhole and Quick Fingers the boss is Dax himself. A half of a half is rounded to whole points.
   - **King Ralf: seven at the table.** Every guest who misses a bid costs him a fortieth of his life (in the story it is 4), which no keepsake multiplies. The Black Cat counts all six.
   - **Nerine: two cards to a trick,** as in the story, instead of her lullaby. Every Jester and every Sorcerer you play counts, also two in one trick; Small Folk and the Crown count when it is *that* card that has won the trick. A trick is one trick for the Magpie, the War Horn and the boots, however many cards lie in it, and "all bids add up" means the tricks. The Crown is one of your cards, not two.
   - A run that began before that goes on with the fifteen it began with.

The texts of all 57 keepsakes are in `packages/game-engine/src/road.ts`, and what each is worth is in [BALANCE.md](BALANCE.md) §9.

## Decided questions

| # | Question | Decision (2026-11-01) |
|---|---|---|
| Q1 | "Bids can't add up" on by default? | **No, keep it off by default**; the host can tick it in the lobby (D-008, confirmed). |
| Q2 | "Last trick" review button? | **No, only the trick on the table.** Remembering played cards is part of the challenge (D-019). |
| Q3 | Expanded mode: ranks 1–27 as numbers or bands? | **Deferred** to the expanded-deck phase (X01–X02). |
| Q4 | Disconnect mid-game? | After 15 s on their turn, a **medium bot stands in** until they reconnect; bots can also be added to rooms, and there is a solo mode (§7, D-020, D-024; built 1 Nov). |
| Q5 | Ties in the final score? | A **coin toss** for first place (§8, D-161; before that a dice duel, D-021). |
| Q6 | Project name? | **Jester's Gambit** (chosen 1 Nov, D-023). A trademark/domain check and the rights review still come before any public launch. |
