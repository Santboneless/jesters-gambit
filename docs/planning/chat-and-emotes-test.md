# Test of chat and emotes, 24 December 2026

> **Repaired on 25 December** (D-153): all of CHAT-1 to CHAT-6. The browser tests for them are in `e2e/chat.spec.ts`, those for the server in `apps/server/test/rooms.test.ts`. What is still open stands under *To decide* and *Not tried*.

Two agents tried Martin's branch (`Martin`, commit `40cbdb9`), one at a real server with real sockets, one in Chromium on computers and phones. Everything here was **seen to happen, at least twice**, unless it says otherwise. The tasks made of it are CHAT-1 to CHAT-6 in [the plan](../PLAN.md#for-your-agent). Line numbers are those of that commit; the branch has moved on since.

The base is good: all 16 emotes are drawn and move, 100 messages scroll without jumping, nothing leaks into the log or to the wrong player, about 1,100 reconnects lost and doubled nothing, and with eight people writing all the time bots and timers kept their pace.

## CHAT-1: while you write, the keys belong to you

1. **Arrow up or down in the text box makes you bid or play a card.** *Serious.* Online, your turn: C, type `good`, arrow down, type ` game`. The card is played. In the lobby, arrow up and Space call out "Your turn!" to everybody. `keys.ts:64` hands these two arrows on even inside a text box, `ChatPanel` (`chat.tsx:343`) stops only Escape, Space and Enter, and `tablekeys.ts:34` moves the focus to a bid. Against bots the same in the emote panel: C, arrow right, Space bids. *Idea:* stop all four arrows while the focus is in the panel: nothing in the text box, scrolling in the list, moving between the emotes.
2. **After Send, your next keys go to the game.** *Serious.* Click Send and write on: the word "equal" opens "Leave to the main menu?", where a second Q means yes. By keyboard: Tab to Send, Space, Space: a bid of 0. The button switches itself off when the box is empty (`chat.tsx:215`), the focus is lost, and the table takes it (`tablekeys.ts:73`). *Idea:* back to the box after sending, `aria-disabled` instead of `disabled`; the same after an emote or a ready-made phrase.
3. **Holding C opens the chat and types "ccccc".** Ignore repeats until C is let go (`chat.tsx:315`).

## CHAT-2: a phone held sideways

*Repaired on 25 December on the branch `Martin` (the layout; tests in `e2e/phones.spec.ts`).*

4. **The chat can't be read and some emotes can't be tapped.** *Serious.* On a touch screen of 844 × 390 there are 45 px left for the messages, at 667 × 375 30 px, at 568 × 320 12 px; the Deck button covers emotes 6 and 7, and the eighth is outside. `styles.css:164` makes every button at least 44 × 44 px on touch screens, which beats the small sizes in `chat.css:119`. The tests don't notice, because they don't use `hasTouch`. *Idea:* no smallest size for the emotes in that block, the panel from the top edge and wider, the phrases beside the emotes.

## CHAT-3: whose bubble, and what it covers

5. **With 6 or more players on a phone a bubble can point at the wrong player.** *Serious.* 390 × 844, 7 players: four people wrote, all four bubbles pointed at a fifth. The row of plates scrolls, and `Bubble` (`chat.tsx:402`) pushes the bubble of somebody outside it to the edge. *Idea:* the name in the bubble whenever the plates are a row, and no tail if the plate is out of sight.
6. **Bubbles cover the question, the bid buttons and played cards.** At 320 × 568 one long message hides "how many tricks?" and both bids for 12.5 s, although only four lines of it are shown. *Idea:* 6 s at most, two lines on small windows.
7. **Bubbles cover "Game over", the winner and the scores**, and belong to nobody there, because the results hide the plates (`chat.css:57`: 57 above 30). *Idea:* under the results, or small at the edge.
8. An open chat stays on top of How to play.

## CHAT-4: nothing gets lost, and you notice it

9. **A message on a dead line disappears without a word.** The box is emptied as soon as the browser takes the text (`chat.tsx:125`). *Idea:* keep it until your own message comes back.
10. **In the lobby you don't notice messages.** The chat begins below the window (1280 × 720: y = 743), without a bubble or a number, because everything counts as read at once (`chat.tsx:287`). *Idea:* read only when it is in sight, else a small "2 new messages".
11. **An open chat opens by itself in the next game** and takes the keyboard. Close it when `TableChat` goes.
12. Small ones: "Not connected" stays after the line is back (`chat.tsx:128`); "Slow down" hides the newest message, and of two refused messages the first is lost (`:118`); after scrolling up, a phrase you send doesn't come into view (`:202`); a reload forgets what was unread (`:100`).

## CHAT-5: muted stays muted

13. **A muted player is heard again after leaving the lobby and coming back**, because muting goes by an id that is new then (`chatprefs.ts:53`). *Idea:* in the same room by name too, or the server keeps the id.
14. With two tabs open, a setting changed in one undoes a mute made in the other (`chatprefs.ts:48`).

## CHAT-6: the server

15. **The speed limit can be got round in the lobby by leaving and joining again**: 102 messages in 82 ms with a small script, and the real ones are pushed out of the history. The counter hangs on the seat (`rooms.ts:395`, `:1076`). In a game it holds. *Idea:* count for each connection as well, and limit joins per room.
16. **A message can be invisible**: a lone zero-width character. `cleanChat` (`:1116`) only knows ordinary spaces. *Idea:* drop it unless it matches `/[^\s\p{Cc}\p{Cf}\p{Cs}\p{M}\p{Default_Ignorable_Code_Point}\u2800]/u`.
17. **Names are not cleaned like messages** (`cleanName`, `:1103`, older than the chat): "Sam" and "Sam" with an invisible character can sit side by side, so one can pass for the other. *Idea:* the same cleaning, cut by characters, not by halves of an emoji.
18. If the saved `chat` of a room is no list, its chat stays broken (`:325`); if the computer's clock is set back, nobody who just wrote can write until it has caught up (`:395`); a flag as the 200th character is cut in half (only without our page).

## Older faults found on the way (FIX-12, FIX-13, also in `main`)

- **Two quick joins make a ghost of yourself**: you sit in the lobby twice, and the real you is told that the name is taken. Two `join` messages from one connection are enough; a double-click on a slow line should do it (not tried). *Idea:* ignore a join from somebody who is in that room already (`rooms.ts`, `join`).
- **One damaged room in `rooms.json` keeps the whole server from starting** (seen with `null` and with a room without `seats`). Only invalid JSON is put aside. *Idea:* a `try` around each room in `restore`.

## To decide

- Your own messages are read aloud to you as well. Good or silly?
- The emotes are played by the characters of the Old Kingdom, also in the Clockwork Court.

## Not tried

Firefox and Safari (there the list may jump while you read once it has 100 messages, only suspected), a real phone's keyboard, real voices, chat in a ranked match on the screen, weak phones (without a graphics card two emotes at once went down to 22 pictures a second here).
