// Playing a hand with the keyboard (D-098), at both tables: a number or an arrow chooses (it moves the focus, nothing is
// played yet), Space or Enter plays what is chosen, as on any button.
import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { choose, nearest, onArrows, ready, useKeys, usingKeyboard } from './keys.ts';
import type { Arrow } from './keys.ts';

/** Everything that can be a move, what matters most first. The arrows start at the first of these that is there. */
const MOVES = ['.duel-picks button', '.prompt .suit-btn', '.prompt button.bid', '.de-panel button', '.xpredict .row button', '.prompt .sb-btn', '.hand .cardbtn.legal', '.table-overlay button', '.power', '.coach-next'];
/** Buttons side by side. */
const ROW = '.duel-picks, .xpick, .sb-row, .row, .hand, .powers';
/** Two digits typed within this time are one number (12). */
const TYPING_MS = 900;

/** `on`: not in an example that plays by itself, where the same keys stop it and move it on (showcase.tsx). */
export function useTableKeys(root: RefObject<HTMLElement | null>, myTurn: boolean, on = true): void {
  const all = (sel: string) => [...(root.current?.querySelectorAll<HTMLElement>(sel) ?? [])].filter(ready);
  const main = (): HTMLElement[] => {
    for (const sel of MOVES) {
      const found = all(sel);
      if (found.length) return found;
    }
    return [];
  };
  /** The button that has the focus now, if it can still be pressed. */
  const chosen = (): HTMLElement | null => {
    const a = document.activeElement;
    return a instanceof HTMLElement && a.matches('button, a, input, [tabindex="0"]') && ready(a) ? a : null;
  };

  const arrow = (a: Arrow): void | false => {
    const moves = all(MOVES.join(', '));
    const at = chosen();
    if (!moves.length) return false;
    if (!at || !moves.includes(at)) return choose(a === 'ArrowLeft' ? main().at(-1) : main()[0]);
    if (a === 'ArrowUp' || a === 'ArrowDown') {
      const to = nearest(at, moves, a);
      // The results may be higher than the window (D-127): up and down move them, as no button lies there.
      if (!to) root.current?.querySelector('.overlay-body')?.scrollBy({ top: a === 'ArrowUp' ? -120 : 120 });
      return choose(to);
    }
    const box = at.closest(ROW);
    const row = moves.filter((m) => m.closest(ROW) === box);
    choose(row[(row.indexOf(at) + (a === 'ArrowRight' ? 1 : row.length - 1)) % row.length]);
  };

  const typed = useRef({ text: '', at: 0 });
  /** Bids and the numbers of the die by what is on them, everything else counted from the left. */
  const byNumber = (text: string): HTMLElement | undefined => {
    const picks = main();
    if (!picks.length || picks[0]!.matches('.table-overlay *, .coach-next')) return undefined;
    return picks[0]!.matches('.bid') ? picks.find((b) => b.dataset.n === text) : picks[Number(text) - 1];
  };
  const digit = (d: string): void | false => {
    const now = performance.now();
    const both = now - typed.current.at < TYPING_MS ? typed.current.text + d : d;
    const text = byNumber(both) ? both : d;
    typed.current = { text, at: now };
    const found = byNumber(text);
    if (!found) return false;
    choose(found);
  };

  /** Nothing is chosen: the first press only shows what the next one does. */
  const press = (): void | false => (chosen() || !main().length ? false : choose(main()[0]));

  useKeys({
    ...onArrows(arrow),
    ...Object.fromEntries([...'0123456789'].map((d) => [d, () => digit(d)])),
    Space: press,
    Enter: press,
    // The Road: from one thing you can use to the next.
    p: () => {
      const powers = all('.power');
      const at = chosen();
      return powers.length ? choose(powers[(at ? powers.indexOf(at) + 1 : 0) % powers.length]) : false;
    },
  }, { on });

  // The button you pressed disappears with your move, so the focus would fall back to the page, and you'd have to start
  // from the top every turn (D02). For keyboard players it goes to the first possible move whenever it is lost (on the
  // page itself, or on a button that just got locked, e.g. during the deal). Focus you put somewhere yourself (another
  // bid or card, header buttons, sound menu, score sheet) is left alone.
  useEffect(() => {
    if (!usingKeyboard() || !myTurn || !on) return;
    const active = document.activeElement;
    if (active && active !== document.body && !(active as HTMLButtonElement).disabled) return;
    // Still locked (dealing, trick on the table): nothing is found, and the unlock draws again.
    choose(main().find((m) => !m.matches('.table-overlay *')));
  });
}
