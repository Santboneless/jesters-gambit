// Playing with a controller (D-117). Its buttons press the keys of keys.ts, so what the keyboard can do works here too,
// without rules of its own per screen. Only what the browser does by itself for a real key is done here: pressing the
// chosen button, going through a list, moving a slider, scrolling a page.
// The Gamepad API has to be asked again and again; that happens only while a controller is connected.
import { reducedMotion } from './art/motion.ts';
import { ARROWS, choose, nearest, pressKey, ready, setMode, usingController } from './keys.ts';
import type { Arrow } from './keys.ts';
import { mouseMoved } from './mouse.ts';
import { rectOf } from './rect.ts';

/** How far a stick has to be pushed to count, and how far it comes back before it no longer does. */
const PUSHED = 0.5;
const LET_GO = 0.35;
/** The right stick scrolls from here on. */
const DEAD = 0.25;
/** A direction that is held goes on after this time (ms), and then again and again. */
const WAIT_MS = 420;
const AGAIN_MS = 130;

/** What each controller did the last time it was asked, by its number: only what is new since then counts. */
type Pad = { down: boolean[]; dir: Arrow | null };
const pads = new Map<number, Pad>();
/** The direction that is held, by whom, when it counts again, and on which screen it was pressed. */
let held: { dir: Arrow; pad: number; next: number; place: unknown[] } | null = null;

// ---- what is on the screen ---------------------------------------------------------------------------
const inGame = (): boolean => document.body.classList.contains('in-game');
const lastOf = (sel: string): HTMLElement | undefined => [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => e.getClientRects().length > 0).at(-1);
/** What lies on top and has the buttons to itself: a dialog, the open sound panel, the open chat, a question; otherwise the page. */
const scope = (): HTMLElement => lastOf('.modal') ?? lastOf('.sound-ctl.open, .sound-tool.open') ?? lastOf('.chat-panel') ?? lastOf('.intro-meet, .summon, .book, .shelf, .guide-nav.open') ?? document.body;
const TYPED = 'textarea, input:not([type=checkbox], [type=radio], [type=range])';
const things = (box: HTMLElement): HTMLElement[] =>
  [...box.querySelectorAll<HTMLElement>('button, a[href], select, input, textarea, [tabindex="0"]')].filter((e) => ready(e) && !e.closest('[inert]') && getComputedStyle(e).visibility !== 'hidden');
/** What has the focus, if it can be pressed. */
function chosen(): HTMLElement | null {
  const at = document.activeElement;
  return at instanceof HTMLElement && at !== document.body && at.tabIndex >= 0 && ready(at) ? at : null;
}
const inSight = (e: HTMLElement): boolean => {
  const r = rectOf(e);
  return r.top >= 0 && r.bottom <= window.innerHeight;
};
/** Where a page starts, as with the arrow keys: at what it wants from you, or at the first thing in sight. */
function begin(): void {
  const all = things(scope()).filter((e) => !e.matches(TYPED));
  choose(all.find((e) => e.matches('.boss-tile.next')) ?? all.find((e) => e.matches('[data-autofocus], .primary')) ?? all.find(inSight) ?? all[0]);
}
/** Changes when another screen or dialog comes up. */
const place = (): unknown[] => [location.hash, scope(), lastOf('.setup, .game, .rules, .be, .vs, .book, .shelf')];

// ---- what the buttons do -------------------------------------------------------------------------------
/** The next choice of a list that would open for a mouse. */
function option(list: HTMLSelectElement, by: number, round: boolean): void {
  const n = list.options.length;
  let i = list.selectedIndex;
  do i = round ? (i + by + n) % n : i + by; while (list.options[i]?.disabled);
  if (!list.options[i] || i === list.selectedIndex) return;
  list.selectedIndex = i;
  list.dispatchEvent(new Event('change', { bubbles: true }));
}

function go(dir: Arrow, repeat: boolean): void {
  const at = chosen();
  const flat = dir === 'ArrowLeft' || dir === 'ArrowRight';
  if (flat && at instanceof HTMLSelectElement) return option(at, dir === 'ArrowRight' ? 1 : -1, false);
  if (flat && at instanceof HTMLInputElement && at.type === 'range') {
    if (dir === 'ArrowRight') at.stepUp(); else at.stepDown();
    at.dispatchEvent(new Event('input', { bubbles: true }));
    at.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); // let go: it can be heard how loud it is now
    return;
  }
  // The sound panel lies over the page without covering it: the page would take the arrows.
  if (!scope().matches('.open') && pressKey(dir, repeat)) return;
  walk(dir);
}

/** Nobody wanted the arrow: to the next thing in that direction, or, where there is none near by, the page moves. */
function walk(dir: Arrow): void {
  const box = scope();
  const all = things(box);
  const at = chosen();
  const flat = dir === 'ArrowLeft' || dir === 'ArrowRight';
  const by = dir === 'ArrowDown' ? 1 : -1;
  if (!at || !all.includes(at)) {
    if (box === document.body && inGame()) return;
    if (flat || !scroll(0, by * window.innerHeight * 0.4, true)) begin();
    return;
  }
  if (box.matches('.open') && at.matches('button')) return choose(all.find((e) => e !== at)); // from the speaker into its panel, whichever way that lies
  const next = nearest(at, all, dir);
  if (next && !flat) {
    const r = rectOf(next);
    const far = by > 0 ? r.bottom - window.innerHeight : -r.top;
    if (far > window.innerHeight * 0.4 && scroll(0, by * window.innerHeight * 0.4, true)) return;
  }
  if (next) choose(next);
  else if (!flat) scroll(0, by * window.innerHeight * 0.4, true);
}

/** One after the other, as with Tab: this way everything can be reached, also the buttons at the top of the table. */
function step(by: 1 | -1): void {
  const all = things(scope());
  const i = all.indexOf(chosen()!);
  choose(all[i < 0 ? (by > 0 ? 0 : all.length - 1) : (i + by + all.length) % all.length]);
}

function confirm(): void {
  const at = chosen();
  if (at?.matches(TYPED)) return go('ArrowDown', false); // nothing to press here: on to what comes next
  if (at instanceof HTMLSelectElement) return option(at, 1, true);
  if (pressKey('Enter')) return;
  if (at) at.click();
  else if (!inGame() || scope() !== document.body) begin();
}

function back(): void {
  // The panel that closes takes the focus with it.
  const sound = scope();
  if (sound.matches('.open') && sound.contains(document.activeElement)) choose(sound.querySelector('button'));
  pressKey('Escape');
}

function start(): void {
  if (lastOf('.tip-pop, .trump-chip-wrap.open, .sound-tool.open')) back();
  pressKey('Start');
}

/** By the numbers of the "standard" layout. */
const BUTTONS: Record<number, () => void> = {
  0: confirm, // the lowest of the four on the right
  1: back, // the right one
  2: () => pressKey('rules'), // the left one: rules of this table
  3: () => pressKey('scores'), // the upper one: scoreboard
  4: () => step(-1),
  5: () => step(1),
  6: () => scroll(0, -window.innerHeight * 0.8, true),
  7: () => scroll(0, window.innerHeight * 0.8, true),
  8: () => pressKey('menuKeys'), // Select: what the buttons do
  9: start,
};
const DPAD: readonly [number, Arrow][] = [[12, 'ArrowUp'], [13, 'ArrowDown'], [14, 'ArrowLeft'], [15, 'ArrowRight']];

// ---- scrolling -----------------------------------------------------------------------------------------
const roomy = (e: Element, flat: boolean): boolean =>
  (flat ? e.scrollWidth > e.clientWidth + 1 : e.scrollHeight > e.clientHeight + 1) && (e === document.scrollingElement || /auto|scroll/.test(flat ? getComputedStyle(e).overflowX : getComputedStyle(e).overflowY));
/** Moves what lies in the middle of the page, the dialog or the open rules. Is there anything to move? */
function scroll(x: number, y: number, smooth = false): boolean {
  const flat = Math.abs(x) > Math.abs(y);
  const box = lastOf('.tip-pop') ?? scope();
  const r = box === document.body ? { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight } : rectOf(box);
  let e = document.elementFromPoint((Math.max(0, r.left) + Math.min(window.innerWidth, r.right)) / 2, (Math.max(0, r.top) + Math.min(window.innerHeight, r.bottom)) / 2);
  while (e && !roomy(e, flat)) e = e === box ? null : e.parentElement;
  if (!e && box === document.body && !inGame() && roomy(document.scrollingElement!, flat)) e = document.scrollingElement;
  if (!e) return false;
  const was = flat ? e.scrollLeft : e.scrollTop;
  const end = flat ? e.scrollWidth - e.clientWidth : e.scrollHeight - e.clientHeight;
  const by = flat ? x : y;
  if (by < 0 ? was <= 0 : was >= end - 1) return false;
  e.scrollBy({ left: flat ? x : 0, top: flat ? 0 : y, behavior: smooth && !reducedMotion() ? 'smooth' : 'instant' });
  return true;
}

// ---- asking the controllers ------------------------------------------------------------------------------
function stick(x: number, y: number, was: Arrow | null): Arrow | null {
  const far: Record<Arrow, number> = { ArrowLeft: -x, ArrowRight: x, ArrowUp: -y, ArrowDown: y };
  const most = ARROWS.reduce((a, b) => (far[b] > far[a] ? b : a));
  // A little slanted is still the direction it was.
  if (was && far[was] > LET_GO && far[most] < far[was] * 1.5) return was;
  return far[most] > PUSHED ? most : null;
}

/** `awake`: the game is in front. If not, what is pressed is only remembered, so that nothing happens when you come back either. */
function read(p: Gamepad, t: number, ms: number, awake: boolean): void {
  const was = pads.get(p.index);
  const down = p.buttons.map((b) => b.pressed || b.value > 0.5);
  const dir = DPAD.find(([i]) => down[i])?.[1] ?? stick(p.axes[0] ?? 0, p.axes[1] ?? 0, was?.dir ?? null);
  pads.set(p.index, { down, dir });
  if (!awake) return;
  // Just plugged in, or the browser shows it only now that a button is pressed: this press wakes it up and does nothing else.
  if (!was) { if (dir || down.some(Boolean)) setMode('pad'); return; }
  for (const [i, press] of Object.entries(BUTTONS)) {
    if (!down[Number(i)] || was.down[Number(i)]) continue;
    held = null;
    setMode('pad');
    press();
  }
  if (dir !== was.dir) {
    if (held?.pad === p.index) held = null;
    if (dir) {
      setMode('pad');
      go(dir, false);
      held = { dir, pad: p.index, next: t + WAIT_MS, place: place() };
    }
  }
  const [x, y] = [p.axes[2] ?? 0, p.axes[3] ?? 0];
  if (Math.max(Math.abs(x), Math.abs(y)) > DEAD) {
    setMode('pad');
    if (Math.abs(x) > Math.abs(y)) scroll(x * ms * 1.3, 0); else scroll(0, y * ms * 1.3);
  }
}

let raf = 0;
let last = 0;
function ask(t: number): void {
  raf = 0;
  // Only those whose buttons the browser knows: of others (wheels, pedals) nobody can say what is what.
  const here = [...navigator.getGamepads()].filter((p): p is Gamepad => !!p && p.connected && p.mapping === 'standard');
  for (const i of pads.keys()) if (!here.some((p) => p.index === i)) { pads.delete(i); if (held?.pad === i) held = null; }
  if (!here.length) return;
  const awake = !document.hidden && document.hasFocus();
  if (!awake) held = null;
  for (const p of here) read(p, t, Math.min(50, t - last), awake);
  last = t;
  if (held && t >= held.next) {
    // Another screen has come up meanwhile: the direction counts again once it has been let go.
    const now = place();
    if (now.some((x, i) => x !== held!.place[i])) held = null;
    else {
      held.next = t + AGAIN_MS;
      go(held.dir, true);
    }
  }
  // A new page: show at once where you are. The table does that itself when it is your turn (tablekeys.ts), and the title
  // page while it opens has nothing behind it yet. A page that is still being loaded (later.tsx) has nothing either: only the
  // speaker in the corner is there, and the frame would stay on it.
  if (awake && usingController() && !inGame() && !lastOf('.intro, .part-loading') && (!document.activeElement || document.activeElement === document.body)) begin();
  raf = requestAnimationFrame(ask);
}

/** Listens for controllers until the returned function is called. */
export function startController(): () => void {
  if (!('getGamepads' in navigator)) return () => {};
  const on = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(ask); } };
  // A mouse that really moves takes over again; the one that only lies there reports a move too when the page changes under it.
  const mouse = () => { if (usingController() && mouseMoved()) setMode('mouse'); };
  window.addEventListener('gamepadconnected', on);
  window.addEventListener('pointermove', mouse);
  on();
  return () => {
    window.removeEventListener('gamepadconnected', on);
    window.removeEventListener('pointermove', mouse);
    cancelAnimationFrame(raf);
    raf = 0;
    pads.clear();
    held = null;
  };
}
