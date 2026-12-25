// The shortcuts in words: a key drawn as a key, and the list of all of them (the game's Menu, How to play).
import type { ReactNode } from 'react';

/** On a button: the key that presses it. Only where there is a keyboard (CSS), and not read out (use aria-keyshortcuts). */
export function KeyCap({ children }: { children: ReactNode }) {
  return <kbd className="keycap" aria-hidden="true">{children}</kbd>;
}

/** `again`: what starting again is called here (online games can't). `chat`: what the C key opens, if anything. `powers`: on the Road. */
export function KeyList({ again, chat, powers }: { again: string | null; chat?: string; powers?: boolean }) {
  const rows: [ReactNode, string][] = [
    [<><kbd>1</kbd> to <kbd>9</kbd></>, 'Choose a bid or a card'],
    [<><kbd>←</kbd> <kbd>→</kbd></>, 'Choose the one beside it'],
    [<><kbd>Space</kbd> or <kbd>Enter</kbd></>, 'Play it, or go on'],
    ...(powers ? [[<kbd key="p">P</kbd>, 'Your keepsakes to press'] as [ReactNode, string]] : []),
    ...(again ? [[<kbd key="r">R</kbd>, `${again} (press twice)`] as [ReactNode, string]] : []),
    [<kbd key="q">Q</kbd>, 'Main menu (press twice)'],
    [<kbd key="esc">Esc</kbd>, 'Menu, and close or back'],
    [<kbd key="s">S</kbd>, 'Scoreboard'],
    [<kbd key="h">H</kbd>, 'Rules of this table'],
    ...(chat ? [[<kbd key="c">C</kbd>, chat] as [ReactNode, string]] : []),
    [<kbd key="m">M</kbd>, 'Sound on or off'],
    [<kbd key="f">F</kbd>, 'Full screen'],
    [<kbd key="k">K</kbd>, 'This list'],
  ];
  return (
    <dl className="key-list">
      {rows.map(([keys, does]) => <div key={does}><dt>{keys}</dt><dd>{does}</dd></div>)}
    </dl>
  );
}
