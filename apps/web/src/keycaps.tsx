// A key drawn as a key. The list of all of them is a page of Settings (prefs.tsx).
import { useKeymap, written } from './keymap.ts';
import type { ActionId } from './keymap.ts';

/** On a button: the key that presses it, the player's own. Only where there is a keyboard (CSS), and not read out (use aria-keyshortcuts). */
export function KeyCap({ of }: { of: ActionId | 'escape' }) {
  const map = useKeymap();
  const key = of === 'escape' ? 'Esc' : written(map[of]);
  return key ? <kbd className="keycap" aria-hidden="true">{key}</kbd> : null;
}
