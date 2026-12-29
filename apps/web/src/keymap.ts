// Which key does what (D-170). Every shortcut is an action with a name; screens listen to actions, never to letters
// (keys.ts), and whatever shows a key asks here for the player's own. The C# version has the same table and reads the same
// save (docs/DESIGN.md, "The keys").
import { useSyncExternalStore } from 'react';
import { storage } from './platform.ts';

/**
 * `usual`: the key as the browser calls it (KeyboardEvent.key) in lower case: a space is " ", an arrow "arrowleft". '' is no key.
 * In the order in which Settings show them.
 */
export const ACTIONS = [
  { id: 'left', usual: 'arrowleft', name: 'Choose: left' },
  { id: 'right', usual: 'arrowright', name: 'Choose: right' },
  { id: 'up', usual: 'arrowup', name: 'Choose: up' },
  { id: 'down', usual: 'arrowdown', name: 'Choose: down' },
  { id: 'play', usual: ' ', name: 'Play it, or go on' },
  { id: 'power', usual: 'p', name: 'Your keepsakes' },
  { id: 'chat', usual: 'c', name: 'Chat or emotes' },
  { id: 'scores', usual: 's', name: 'Scoreboard' },
  { id: 'rules', usual: 'h', name: 'Rules of this table' },
  { id: 'again', usual: 'r', name: 'New game' },
  { id: 'leave', usual: 'q', name: 'Main menu' },
  { id: 'settings', usual: 'o', name: 'Settings' },
  { id: 'menuKeys', usual: 'k', name: 'This list' },
  { id: 'sound', usual: 'm', name: 'Sound on or off' },
  { id: 'fullscreen', usual: 'f', name: 'Full screen' },
  { id: 'calm', usual: '', name: 'Less motion on or off' },
] as const;
export type ActionId = (typeof ACTIONS)[number]['id'];
export type Keymap = Readonly<Record<ActionId, string>>;

/** Where it is saved: only what differs from the usual keys, as {"scores":"x"}. */
export const KEYS_KEY = 'jg-keys';
const IDS = ACTIONS.map((a) => a.id);
export const USUAL = Object.fromEntries(ACTIONS.map((a) => [a.id, a.usual])) as Keymap;

/** Why this key can't be given to this action; null: it can. These always do what they do, whatever else is changed. */
export function refusal(key: string, action: ActionId): string | null {
  if (key === USUAL[action]) return null;
  if (key === 'escape') return 'Esc is always the Menu.';
  if (key === 'enter') return 'Enter always presses what is chosen.';
  if (key === 'tab') return 'Tab always goes on to the next button.';
  if (/^\d$/.test(key)) return 'The numbers always choose a bid or a card.';
  if (/^arrow/.test(key)) return 'The arrows always choose. Take another key.';
  if (/^f\d+$/.test(key)) return 'The F keys belong to your browser.';
  if (!key || /^(shift|control|alt|altgraph|meta|os|capslock|numlock|scrolllock|contextmenu|dead|process|compose|unidentified)$/.test(key)) return 'That key can\'t be used alone. Take another one.';
  return null;
}

/** The keys as they count, from what was saved: what somebody chose goes before a usual key, and no key does two things. */
export function keymapOf(saved: unknown): Keymap {
  const chosen = saved && typeof saved === 'object' && !Array.isArray(saved) ? (saved as Record<string, unknown>) : {};
  const taken = new Set<string>();
  const map: Record<string, string> = {};
  const own = (id: ActionId): string | null => {
    const key = chosen[id];
    return typeof key === 'string' && (key === '' || (key === key.toLowerCase() && !refusal(key, id))) ? key : null;
  };
  for (const pass of ['chosen', 'usual']) {
    for (const id of IDS) {
      const key = own(id);
      if ((pass === 'chosen') !== (key !== null)) continue;
      const want = key ?? USUAL[id];
      map[id] = want && taken.has(want) ? '' : want;
      if (want) taken.add(want);
    }
  }
  return map as Keymap;
}
/** What is saved of it. */
export const changed = (map: Keymap): Partial<Record<ActionId, string>> => Object.fromEntries(IDS.filter((id) => map[id] !== USUAL[id]).map((id) => [id, map[id]]));

/** Gives an action a key. Whoever had it gets the old one in exchange, or none, if the old one can't be given away (an arrow). */
export function bind(map: Keymap, action: ActionId, key: string): { map: Keymap; /** Who had the key. */ from: ActionId | null } {
  const from = IDS.find((id) => id !== action && map[id] === key) ?? null;
  const old = map[action];
  return { map: { ...map, ...(from ? { [from]: old && !refusal(old, from) ? old : '' } : {}), [action]: key }, from };
}

// ---- the player's own ----------------------------------------------------------------------------------
function load(): Keymap {
  try { return keymapOf(JSON.parse(storage.get(KEYS_KEY) ?? 'null')); } catch { return USUAL; }
}
let now = load();
const watchers = new Set<() => void>();
const tell = () => { for (const w of watchers) w(); };
export const keymap = (): Keymap => now;
export function setKeymap(map: Keymap): void {
  now = map;
  const other = changed(map);
  if (Object.keys(other).length) storage.set(KEYS_KEY, JSON.stringify(other));
  else storage.remove(KEYS_KEY);
  tell();
}
// Changed in another window: it counts here too.
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEYS_KEY || e.key === null) { now = load(); tell(); } });

/** What this key does now, if it is a shortcut. */
export const actionOf = (key: string): ActionId | null => (key ? (IDS.find((id) => now[id] === key) ?? null) : null);

// ---- as it is written ------------------------------------------------------------------------------------
const WRITTEN: Record<string, string> = { ' ': 'Space', arrowleft: '←', arrowright: '→', arrowup: '↑', arrowdown: '↓', pageup: 'Page up', pagedown: 'Page down', delete: 'Del', insert: 'Ins', backspace: 'Back' };
/** On a keycap: "S", "Space", "←". */
export const written = (key: string): string => WRITTEN[key] ?? (key.length === 1 ? key.toUpperCase() : key.charAt(0).toUpperCase() + key.slice(1));
const SPOKEN: Record<string, string> = { ' ': 'Space', arrowleft: 'ArrowLeft', arrowright: 'ArrowRight', arrowup: 'ArrowUp', arrowdown: 'ArrowDown', pageup: 'PageUp', pagedown: 'PageDown', '+': 'Plus' };

export function useKeymap(): Keymap {
  return useSyncExternalStore((w) => { watchers.add(w); return () => { watchers.delete(w); }; }, keymap);
}
/** For a button that has a shortcut: `title` puts the key behind its words, `aria` says it to a screen reader. */
export function useShortcuts() {
  const map = useKeymap();
  return {
    title: (words: string, action: ActionId): string => (map[action] ? `${words} (${written(map[action])})` : words),
    aria: (action: ActionId): { 'aria-keyshortcuts'?: string } => (map[action] ? { 'aria-keyshortcuts': SPOKEN[map[action]] ?? written(map[action]) } : {}),
  };
}
