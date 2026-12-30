# Items together: what could go wrong in a bag

*29 December 2026.* There are 57 keepsakes on the Road, so 1,596 pairs, and on the endless road bags of forty. Nobody can try that alone. This page is a list of **odd bags to try**, cut into thirteen jobs, one for each agent. Every line says what to carry, what to do, and what has to come out by today's rules ([RULES.md](RULES.md) §12, `packages/game-engine/src/road.ts`).

## What a computer has checked already

Don't do this again; these run in seconds, so run them after every change to the items:

| Command | What it does | Result on 29 December |
|---|---|---|
| `node tools/balance/combos.ts sweep` | Every keepsake alone and with every other one, also two of a kind, in 352 made-up rounds. A second one must never make you hit less, hurt you more or heal you less (Paper Sword and Glass Sword may); it must not matter which was found first; and the lines you read must add up to the blow | One thing is odd, and it is right: whatever protects you leaves the Hedgehog less to give back (ITEM-3) |
| `node tools/balance/combos.ts wild 20000` | Whole fights on all five roads with 2 to 13 items picked by chance and every power pressed by chance. Life stays in its bounds, no card is there twice, every fight ends | All 1,596 pairs were in a bag together; nothing broke |
| `node tools/balance/combos.ts never` | Pairs that can never both do something in one round | 80 pairs, most by their nature (bid 0 and a trick) |
| `node --test apps/web/test/keepsakes.test.ts` | Every item, and 28 odd bags, in real fights against a second set of rules, written only from the words on the cards | The same |
| `npm run test:native` | The same fights in C#, move by move | The same |

So what is left is what a formula doesn't see: **does the player understand it, does the screen show it, do the words fit, does a power pressed at an odd moment do something silly?** While this page was written, two such faults turned up and are repaired: the Bookworm didn't bite through Old Clod's stone although his text says he always does, and Nerine's text forgot two items that she never puts to sleep.

## Start

For the agent that leads the others:

> Read AGENTS.md, docs/SWARM.md and docs/ITEM-TESTS.md of github.com/Santboneless/jesters-gambit. Give each of your agents one job from ITEM-1 to ITEM-13, each with a clone (or git worktree) and a branch of its own from the newest `main`. Look first whether there is an issue or a branch with that code. At the end send me one table: what is broken (with the bag, the boss and the seed), what you repaired, and what is right by the rules but feels wrong. The last kind is for the owner to decide: change no rule yourselves.

For every agent:

> Your job is **ITEM-4** from docs/ITEM-TESTS.md. Read AGENTS.md first. Set up every line of it, in the browser and in C#, play the round, and compare three things: what happened, what the page says happened, and what this page says should happen. Then think of five more bags of the same kind yourself. Make every fault happen twice. One issue for each fault, with the bag, the boss, the seed and a picture.

**A fight with the bag you want:**

```
node tools/balance/combos.ts fight coin,lid boss=witch life=30 level=hard
```

It prints one line to paste into the browser's console and one for the robot of the C# version ([NATIVE.md](NATIVE.md)). More: `bosses=4` (how many are beaten already), `beads=3`, `burnt=1`, `seed=…` (the first seed to try). Bosses: `goblin` Grik, `witch` Wanda, `crusader` Sir Cole, `basilisk` Vesper, `hydra`, `sphinx` Neferu, `dragon` Ignara, `lich` Mortimer, `jester`, `wizard` the Sorcerer, `queen` Maud, `golem` Old Clod, `kraken` Little Dot, `giant` Bertram, `siren` Nerine.

**One round as numbers:** `node tools/balance/combos.ts show steady,drum,beads 2 1` (the bag, your bid, your tricks). More: `past=0` (first round), `life=40`, `gain=30` (the boss scores), `bossBid=2`, `bossMissed=yes`, `others=2`, `sorcerers=1`, `factor=1.5`.

**In Playwright:** `ready(seed, { kit, life, bosses, level })` in [e2e/road.spec.ts](../e2e/road.spec.ts).

For every line look at the same things: the count on the table (does each item that did something fly in, with the right number, in the order of the rules?), the lines in the results, both bars, the small signs on the items in the bag, and the tips. At 1366 × 625 and 844 × 390, once in each theme.

---

## ITEM-1. Kept, missed, or in between: the Steady Hand

He makes a third thing out of "off by one": it isn't kept and isn't missed. Everything that asks *kept?* or *missed?* has to agree.

| Bag | Do this | By the rules |
|---|---|---|
| Steady Hand, String of Beads, Marching Drum | Keep two bids, then miss by one, then keep one | The miss hits for half and neither adds a bead nor breaks the string; the drum doesn't beat in that round. Afterwards both go on where they were |
| Steady Hand, Stack of Plates | Miss by one, then by two | No plate for the first, a plate for the second |
| Steady Hand, Safety Net | Miss by one, then by two | The net is still whole after the first and catches the second |
| Steady Hand, Paper Sword | Miss by one | Neither edge of the paper: no ×1.5, no 50 % more |
| Steady Hand, Drawbridge, Warm Soup | Miss by one while the boss scores | No bridge, no soup: both want a kept bid. *Does the player see why?* |
| Steady Hand, Empty Purse, Empty Throne, Soft Slippers | Bid 0, win 1 | +10 (half of a kept 0) and nothing else |
| Steady Hand, Long Shadow | Bid 5, win 4 | +35 and +35 again: the shadow takes the hand's own number |
| Steady Hand, Echo Shell, Glass Sword | Miss by one | Half a kept bid, ×1.5, ×3: a missed bid that hits harder than a kept one without them |
| Steady Hand against the Jester | The round with double points, missed by one | Half of the doubled bid, and nothing of the doubled loss |

## ITEM-2. Several ways not to be hurt

| Bag | Do this | By the rules |
|---|---|---|
| Old Umbrella, Safety Net | Miss in rounds 1 and 2 | The umbrella keeps the net dry: the net catches round 2 |
| Old Umbrella, Cracked Hourglass | Undo round 1 | It never happened, so the next round is the first: the umbrella is open again |
| Two Safety Nets, Cracked Hourglass | Miss twice, undo the second | One net is left again; its sign in the bag says so |
| Safety Net, Paper Sword | Miss by three | The paper adds its half, the net catches all of it. Two lines that cancel each other: can you follow them? |
| Pot Lid against Ignara, from round 3 on | Be hurt for more than 35 | Never more than 35, though every blow counts one and a half times |
| Pot Lid, Double or Nothing | 35 damage, the coin says *double* | 70: the lid is not there for the coin. The text says it; does the page before the toss? |
| Pot Lid, Glass Sword | Be hurt for 90 | The glass makes it more first, then the lid: 35 |
| Drawbridge, Thick Coat, Pot Lid | Keep your bid while the boss scores 90 | Half (45), 7 less (38), then the lid: 35. In this order |
| Thick Coat, Glass Sword | Be hurt for 5 | 8 with the glass, 1 after the coat: the results must not say 0 |
| Double or Nothing | Win the fight in a round that hurt you, too | Is the coin offered? What you lose there is missing in the next fight. By the item's words it should be: *for the owner* |
| Thick Coat against Bertram | He wins one trick and you keep your bid | His step costs 6, the coat takes it all; nothing is left over as life |

## ITEM-3. The Hedgehog and the Long Shadow: what is counted twice

| Bag | Do this | By the rules |
|---|---|---|
| Hedgehog, Pot Lid / Thick Coat / Drawbridge | Be hurt | He gives back a third of what **really** arrives. So a better shield makes the blow smaller. Right, but does it feel right? |
| Hedgehog, Old Umbrella | Round 1 | Nothing arrives, he gives nothing back |
| Hedgehog, Safety Net | First miss, the boss scores nothing | The same |
| Hedgehog, Glass Sword, Echo Shell | Boss scores 30 | You take 45, he adds 15, and that is multiplied: 40 + 15, then ×4.5 = 248 |
| Hedgehog, Double or Nothing | He hits back, then the coin says *nothing* | What he gave back stays given, although you weren't hurt in the end. A question of taste |
| Hedgehog, Phoenix Feather | A blow that would kill you | He gives a third of the whole blow, also of the part that was more than your life |
| Long Shadow, Hedgehog | Be hurt for 90 | 30 and 30: the shadow may double the hedgehog |
| Long Shadow, two Whetstones, War Horn | Bid 2 and keep it | Horn +20 is the best, not the stones (+16 together, counted as one) |
| Long Shadow, Whetstone | Miss, win nothing | No shadow and no line of it |

## ITEM-4. The big numbers

Everything adds first and multiplies last. Does the table still look good when it gets silly?

| Bag | Do this | Look for |
|---|---|---|
| 2 Falling Stars, Bottled Thunder, Glass Sword, 2 Echo Shells, 2 Backpacks | Second round, four Sorcerers in one round (against the Sorcerer) | ×256, then the others: more than 700,000. Does the number fit the table, the results, the list of best runs, the text to send? |
| The same on the endless road, five of each | Any round | Numbers stop at a thousand million million; no "e+21", no "Infinity" |
| 20 Whetstones, 10 War Horns (endless) | Keep a bid of 7 | One line each, one flight each, not thirty |
| 12 different items that all do something | Keep a bid | The count stays under six seconds; a click ends it at every moment |
| Marching Drum, Glass Sword | First bead, bid 1 | 30, 35, 103 (not 105): the factors are multiplied before anything is rounded |
| Echo Shell, Glass Sword, and a blow of 0 | Miss without a trick | No "×3" on nothing: no line, no flight |
| Seven-League Boots | Bid 1, win 5 | ×2.5 on nothing is nothing; with a Magpie beside them it is 25 × 2.5 |

## ITEM-5. When life runs out

| Bag | Do this | By the rules |
|---|---|---|
| Phoenix Feather, Second Candle | Die twice in one fight | First the feather, then the candle. In the next fight the feather is back, the candle is not |
| Phoenix Feather, Second Candle, Double or Nothing | A blow that kills you | First the question whether you toss. *Nothing*: you live, nothing burns. *Double*, or you leave it: the feather |
| Double or Nothing, Cracked Hourglass | A blow that kills you | Both can be pressed. Toss, lose, then turn the glass: the toss never happened either |
| Cracked Hourglass, Second Candle | Leave it, the candle burns; then undo a later round | A candle that burnt before it stays burnt |
| Phoenix Feather, Cornered Rat | Rise from the ashes, keep the next bid | A fifth is less than a third: ×2 from now on. With the candle (75 of 150) not |
| Cornered Rat, Big Heart | 60 of 190 life | He bites: a third of 190 is 63. A heart makes him wake up **earlier** |
| Cornered Rat, Warm Soup | 49 of 150, keep your bid | ×2 in this round; the soup comes after the blow |
| Bunch of Herbs | 5 life, a blow of 8 | You live with 1: what heals counts before life is out. Does the bar show it without passing 0? |
| Friendly Leech, Glass Sword | 5 life, a blow of 40, your own of 300 | 5 + 40 − 40: you live. It should look like a rescue, not like a mistake |
| Any, boss at 1 life | Kill the boss and die in the same round with a coin left | First your coin. *Nothing*: you have won. *Double*: a draw, and a second toss decides. Two tosses that look alike: is it clear which one is which? |

## ITEM-6. The Bookworm, the Thumb, and bosses with skin

| Bag | Do this | By the rules |
|---|---|---|
| Bookworm against Old Clod | Do no damage at all | A tenth of his life is gone. It doesn't bounce off (it did until 29 December) |
| Bookworm, Giant's Thumb | Any round | A tenth of what the thumb left him |
| Bookworm against the Sorcerer | Eat his last bit of life | He rises again like after any blow, and the worm goes on eating a tenth of his **first** full life |
| Bookworm, Echo Shell, Friendly Leech | Any | What is eaten is not multiplied, and the leech gets nothing of it |
| Bookworm against Ignara, from round 3 on | Any | One and a half tenths: "every blow counts" goes for him, too. *Text says a tenth: a question for the owner* |
| Giant's Thumb against the Hydra | Start | The bar begins at two thirds, and is full there |
| Friendly Leech, boss at 5 life | Hit for 300 | The leech drinks from the blow, not from the life that was left: 40 |
| Any × against Old Clod | Hit for 8 before the × | 6 bounce off **after** multiplying: 8 × 3 − 6 |

## ITEM-7. The Crown and whatever moves cards

| Bag | Do this | By the rules |
|---|---|---|
| The Crown, Wide Sleeve / Quick Fingers | Try to give the Crown away | Not possible; is that card dimmed, and does something say why? |
| The Crown, Wide Sleeve | Draw a lower card than the one the Crown replaced | Only at the deal does the lowest card turn: the new low card stays |
| The Crown, Weathercock | Choose a new trump | The Crown changes its colour with it, in your hand and its order there |
| The Crown, Weathercock against Little Dot | Choose Onyx | A black Crown. Is it drawn? |
| The Crown, Handful of Sand | Deal again | A new Crown for a new lowest card, never two |
| The Crown, Spyglass / Keyhole, Quick Fingers | Rob the boss of its best card | The next best is shown now; the card you gave is seen in its hand |
| The Crown against the Sorcerer, risen (chaos) | Play a round | The hands move on, and the Crown turns up in the hand you **play** |
| The Crown against Vesper | Half your cards face down | It never tells you something about a card you can't see |
| The Crown, Small Folk | Win with the Crown | It replaced a low card, but it is no low card: no +15 |
| The Crown, Long Shadow, Last Word | Win the last trick with it | +20, +15, and the shadow +20 |

## ITEM-8. Powers, one after the other

Before your bid you may have six buttons. Try every order.

| Bag | Do this | By the rules |
|---|---|---|
| Weathercock, Handful of Sand | Turn the wind, then deal again | The new deal has a trump of its own, and the wind is used up for this fight. *Is that said before? A question for the owner* |
| Wide Sleeve, Handful of Sand | Swap, then deal again | The swap is used up, too |
| Spyglass, Handful of Sand | Look at a hand, then deal again | You go on seeing that player, with the new cards |
| Spyglass, Quick Fingers | Look at the boss, then rob it | Its hand is up to date at once |
| Quick Fingers, Wide Sleeve | Take its best card, then swap that one | Allowed. And the other way round |
| Three Wide Sleeves | Three swaps | Three different cards; yours goes under the deck and never comes back |
| Any of them against Vesper | Swap a card that lies face down | You know the new one from now on, and the tips of the others don't betray anything |
| Any of them, and the page loaded again after each press | F5 | The same cards, the same trump, the same buttons left |
| Any of them by keyboard and with a controller | P, arrows, Enter, Esc | One can always step back out of a choice, and nothing is used up by it |

## ITEM-9. Bids

| Bag | Do this | By the rules |
|---|---|---|
| Dealer's Chair against Wanda | Sit through a fight | Her law forbids the sum that the chair wants: its +15 can't happen, you only bid last. Bad luck, or a line on her page? |
| Dealer's Chair, Second Thoughts against Wanda | Bid, then change by 1 so that all bids add up | **Today it works**, although her law says it may never happen. *For the owner: a clever trick, or a hole?* |
| Second Thoughts against Sir Cole | Push somebody's bid, then have second thoughts | First his round of pushing, then yours, before your first card |
| Second Thoughts against the Sorcerer, risen | Chaos | Not possible: you play for somebody else's bid |
| Second Thoughts, Odd Sock / Empty Purse | Change 2 to 1, or 1 to 0 | What counts is the bid that stands at the end |
| Hand Mirror, Empty Throne, Empty Purse against Wanda | She bids 0, you too, keep it | 40 × 2 × 2 = 160 in one round. Every round. *Too strong?* |
| Hand Mirror against the Hydra | Bid the same as one of the other heads | Only the head that is *the boss* counts, not Left head and Right head. Do you see which one that is? |
| Hand Mirror, Second Thoughts | Look at its bid, then follow it | Works; that is the idea |
| Pinch of Salt, Black Cat against the Hydra | All heads miss | The salt once, the cat for every head |
| Empty Purse, War Horn | Bid 0 | The horn has nothing to blow: no line "+0" |

## ITEM-10. The hourglass and everything that remembers

For each: do it, undo the round, look at the sign on the item and play on.

| Bag | Undo a round in which | Afterwards |
|---|---|---|
| Hourglass, String of Beads, Marching Drum | the string broke | It is whole again, with as many beads as before |
| Hourglass, Bottled Thunder | the thunder struck (round 2) | The next one is the second again: it strikes once more |
| Hourglass, Phoenix Feather or Second Candle | one of them burnt | It is there again |
| Two Hourglasses | both glasses in one fight, two rounds running | Both rounds are gone; no third button |
| Hourglass against the Sorcerer | he died for the first time | He is in his first life again, without chaos. What do the page and the next deal say? |
| Hourglass against Mortimer | he healed | That is undone, too |
| Hourglass, Friendly Leech | the leech drank | Your life is as before, not as after |
| Hourglass | you have just beaten the boss | It must not be offered: nobody wants to lose a win by a click |
| Hourglass, Double or Nothing | the coin has fallen | The coin can be tossed again in the next round |
| Any of them, points at the end | | An undone round is not counted: neither its kept bid nor as a round that took time |

## ITEM-11. Nerine, and bags that count themselves

| Bag | Do this | By the rules |
|---|---|---|
| Only one item she can put to sleep | A fight against her | That one sleeps in every round |
| Only items she can't touch | The same | Nobody sleeps, and nothing says that somebody does |
| Four Whetstones, one Magpie | The same | All four sleep together, as one |
| String of Beads or Safety Net asleep | Keep or miss in that round | The string neither grows nor breaks, the net isn't used |
| Old Umbrella asleep in round 1 | Be hurt | It doesn't open, and not in round 2 either |
| Bottled Thunder asleep in round 2 | Go on | It strikes in round 4, not in 3 |
| Stuffed Backpack | Carry 10 things, one sleeps | It counts what is awake: fewer than you see in the bag. Does the number on the item say so? |
| Stuffed Backpack, burnt Second Candle | Any round | A burnt candle still counts as something you carry. *Taste* |
| Stuffed Backpack, Acorn, Big Heart, Full Basket | Any | Things that never hit still make the bag heavier: +6 % each |
| Long Shadow, Whetstone, Whetstone asleep | Keep a bid | The shadow takes the next best one, or nothing |

## ITEM-12. A whole road with one idea

Not single rounds but five roads each, with the bot that knows how to choose (`tools/balance/road.ts more <item>`) and once by hand. For each: how far, how many rounds a fight, was it fun, was there anything left to decide?

| The idea | Bag to aim for | The question |
|---|---|---|
| **Never win a trick** | Empty Purse ×3, Empty Throne ×2, Soft Slippers ×3, Safety Net | Is bidding 0 every round the best thing on the whole road? |
| **Never keep a bid** | Stack of Plates ×3, Magpie ×3, Seven-League Boots ×3, Echo Shell, Hedgehog | Can one win by missing on purpose? |
| **Always almost dead** | Cornered Rat ×2, Glass Sword, Phoenix Feather, Pot Lid | Exciting or a slot machine? |
| **Nothing ever happens to me** | Pot Lid, Drawbridge, Thick Coat ×2, Herbs ×3, Leech ×2 | Can one still lose? Does a fight run out of rounds? |
| **I see everything** | Keyhole ×3, Pointed Hat, Spyglass, Dealer's Chair, Quick Fingers | Is it a different game, or only a slower one? |
| **Eat them up** | Bookworm ×2, Giant's Thumb | Every boss is gone after four rounds, whatever you do: is that a win? |
| **My bag is my weapon** | Backpack ×2 and one of everything | From how many items on is it the best one? |
| **One of a kind** | Endless road, only Whetstones; then only Echo Shells up to five | Which stack breaks the endless road, and at which boss? |

## ITEM-13. The three tables of the long roads (D-201)

On *Challenge* and *Endless* only: `node tools/balance/combos.ts fight <bag> boss=demon level=challenge` (also `king`, `siren`). Pictures of all three with a full bag: `node tools/look/roads.mts <folder>`. The rules are in [RULES.md](RULES.md) §12, 13. With a test of their own: the halves, whose bid a keepsake looks at, the fortieth, two cards in a trick, Second Thoughts, the chair.

| Bag, and against whom | Do this | By the rules |
|---|---|---|
| Echo Shell, Whetstone, against Dax | Keep your bid while your partner keeps theirs | (half of yours + 8 + half of theirs) ×1.5. *Is it clear that the partner's half is multiplied, too?* |
| Steady Hand, Safety Net, against Dax | Keep your bid while your partner misses by one | Neither helps: 5 for every trick they are off. *Does somebody expect the Steady Hand to forgive the partner?* |
| Steady Hand, against Dax | Bid 1, win none | +8: a half of a half, in whole points |
| Pinch of Salt, Hand Mirror, against Dax | The imp misses, Dax keeps the bid that you have, too | +15 for the imp, ×2 for Dax |
| Spyglass, against Dax | Choose your partner | Allowed: "another player" |
| Black Cat ×3, Echo Shell, against King Ralf | Four guests and he miss | 5 × 18, ×1.5; his fortieths come on top and are not multiplied |
| Empty Purse ×3, Empty Throne ×2, against King Ralf | Bid 0 in every round | It is easier among seven. *Too easy?* |
| Giant's Thumb, against King Ralf | Any round | The fortieth is of the life he begins with, a third is gone already |
| Falling Star ×2, Pointed Hat, against Nerine | Two Sorcerers into one trick | ×16, and +30. The other one is lost for a trick of its own |
| Small Folk, Fool's Rattle, against Nerine | A 3 that wins beside a Jester | +15 and +15; the 3 beside a 9 that wins: nothing |
| The Crown, Wide Sleeve, against Nerine | Any round | One Crown among up to fourteen cards |
| Dealer's Chair, against Nerine | Make all bids add up to the *tricks* | +15 |
| Everything you press, against Nerine at 844 × 390 | Round 5 or later | Fourteen cards lie in the room of seven, and nothing covers one |

---

## For the owner: right by the rules, but is it what you want?

Nobody changes these without his yes.

1. **Second Thoughts can break Wanda's law** (ITEM-9). Leave it as a clever trick, or forbid that one bid?
2. **Weathercock, then Handful of Sand:** the wind is lost (ITEM-8). Keep the chosen trump for the new deal?
3. **The Dealer's Chair does half its work against Wanda** (ITEM-9). A line on her page?
4. **Double or Nothing twice over the Pot Lid** (ITEM-2): 70 with a lid that says "never more than 35".
5. **The Bookworm eats one and a half times as much when Ignara is in her fury** (ITEM-6), and from the risen Sorcerer too.
6. **A burnt candle still weighs in the Backpack** (ITEM-11).
7. **Hand Mirror, Empty Throne and Empty Purse against Wanda** (ITEM-9): 160 damage in every round for bidding nothing.

A line leaves this page when a test of its own watches over it (`packages/game-engine/test/road.test.ts` for rules, `e2e/road.spec.ts` for what one sees).
