// The turn wheel: whenever the turn passes, a small wheel turns up above the prompt and rolls to
// the player whose turn it is. Three fixed slots show three names: the player before (left), the
// player to act (centre, under the pointer) and the player after (right). After a moment it fades.
//
// It is a reel: every seat is on a strip in turn order, and the strip slides along the arc so the
// names pass through the slots (a name leaving at an end shrinks into the rim). It always turns the
// same way, like the turn order: a trick won by someone further round makes it roll past the others
// to the winner. It waits while the deal, a round banner or a finished trick is still on screen.
//
// Long names (up to 20 characters) never overlap or leave the wheel: each name gets the largest font
// of the type scale that fits its slot, down to 12 px, then an ellipsis (the full name is its title).
// The slots are shares of the wheel's width, so the same holds on a 320 px phone. See D-054.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';

const STEP_DEG = 24; // the rim's spokes: how far the rim turns per seat (decoration)
const SPIN_MS_PER_STEP = 420;
const SPIN_MAX_MS = 1100;
const SHOW_MS = 1500; // how long it stays after it stops
const FADE_MS = 350;
const START_DELAY_MS = 150;

// Slots, as shares of the wheel's width: margin · side · gap · centre · gap · side · margin.
const MARGIN = 0.02;
const GAP = 0.03;
const SIDE = 0.26;
const CENTRE = 1 - 2 * (MARGIN + GAP + SIDE);
/** Distance between the centres of two neighbouring slots. */
const PITCH = CENTRE / 2 + GAP + SIDE / 2;
/** A name beyond a side slot shrinks to nothing over this much of a seat. */
const LEAVE = 0.5;
const MAX_TILT_DEG = 5;
const DROP_PX = 7; // the side names sit this much lower, along the arc
const MIN_FONT = 12;
/** Chip padding + border, left and right together (keep in step with .tw-name in styles.css). */
const CHIP_X = 2 * (7 + 3) + 2;

type Seat = { id: string; name: string };

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ---- text fitting ------------------------------------------------------------------------------
let ctx: CanvasRenderingContext2D | null = null;
const widthCache = new Map<string, number>();
/** The text's width in px at a 100 px font (Alagard, as the chips use). */
function width100(text: string, family: string): number {
  const key = `${family}|${text}`;
  const hit = widthCache.get(key);
  if (hit !== undefined) return hit;
  ctx ??= document.createElement('canvas').getContext('2d');
  if (!ctx) return text.length * 55;
  ctx.font = `100px ${family}`;
  const w = ctx.measureText(text).width;
  widthCache.set(key, w);
  return w;
}
/** The largest font size (max … 12 px) at which the text fits the width; below 12 px it is cut. */
export function fitFont(text: string, room: number, max: number, family: string): number {
  const w = width100(text, family);
  if (w <= 0) return max;
  return Math.max(MIN_FONT, Math.min(max, Math.floor((room * 100) / w)));
}

/** Re-render once the web font has loaded (the first measurements may use a fallback font). */
function useFontsReady(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    document.fonts?.ready.then(() => {
      if (!live) return;
      widthCache.clear();
      setN((x) => x + 1);
    });
    return () => {
      live = false;
    };
  }, []);
  return n;
}

export function TurnWheel({ players, actor, you, wait }: {
  /** Seats in turn order (the turn passes from index i to i + 1). */
  players: Seat[];
  /** Whose turn it is; null: nobody (round over, game over…). */
  actor: string | null;
  /** Your id, shown as "You". */
  you: string | null;
  /** True while something else is on screen (deal, banner, finished trick): the wheel waits. */
  wait: boolean;
}) {
  const n = players.length;
  const indexOf = (id: string | null) => players.findIndex((p) => p.id === id);
  /** Wheel position: the index under the pointer, a float while turning (can grow past n). */
  const [pos, setPos] = useState(() => Math.max(0, indexOf(actor)));
  const [phase, setPhase] = useState<'hidden' | 'in' | 'out'>('hidden');
  const [spinning, setSpinning] = useState(false);
  const posRef = useRef(pos);
  posRef.current = pos;
  /** The player the wheel last showed (its resting place). */
  const shownFor = useRef<string | null>(null);
  const frame = useRef(0);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    if (wait || !actor || n < 2) return;
    if (shownFor.current === actor) return;
    // Start a moment later: the round banner and the deal switch "wait" on one render after the
    // turn changes, and this cancels the start if they do.
    const pending = window.setTimeout(() => {
      const target = indexOf(actor);
      if (target < 0) return;
      const first = shownFor.current === null;
      shownFor.current = actor;

      cancelAnimationFrame(frame.current);
      timers.current.forEach(clearTimeout);
      timers.current = [];

      // Turn forward (the direction of play) by the number of seats between the two players.
      const from = posRef.current;
      const steps = ((target - Math.round(from)) % n + n) % n;
      const duration = first || reducedMotion() ? 0 : Math.min(SPIN_MAX_MS, steps * SPIN_MS_PER_STEP);
      setPhase('in');
      if (duration === 0) {
        setPos(target);
        setSpinning(false);
      } else {
        setSpinning(true);
        const start = performance.now();
        const base = Math.round(from);
        const tick = (now: number) => {
          const t = Math.min(1, (now - start) / duration);
          setPos(base + steps * easeOut(t));
          if (t < 1) frame.current = requestAnimationFrame(tick);
          else {
            setPos(target);
            setSpinning(false);
          }
        };
        frame.current = requestAnimationFrame(tick);
      }
      timers.current.push(window.setTimeout(() => setPhase('out'), duration + SHOW_MS));
      timers.current.push(window.setTimeout(() => setPhase('hidden'), duration + SHOW_MS + FADE_MS));
    }, START_DELAY_MS);
    return () => clearTimeout(pending);
  }, [actor, wait, n]); // eslint-disable-line react-hooks/exhaustive-deps

  // Nobody to act (round over): forget the last turn, so the next round starts from a still wheel.
  useEffect(() => {
    if (actor === null) shownFor.current = null;
  }, [actor]);

  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      timers.current.forEach(clearTimeout);
    },
    [],
  );

  // ---- size: the slots are shares of the wheel's width, measured once it is on screen ----------
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; family: string; big: number; small: number } | null>(null);
  const visible = phase !== 'hidden' && n >= 2;
  useLayoutEffect(() => {
    const el = box.current;
    if (!visible || !el) return;
    const measure = () => {
      const cs = getComputedStyle(el);
      const w = el.clientWidth;
      const big = parseFloat(cs.getPropertyValue('--tw-font-now')) || 24;
      const small = parseFloat(cs.getPropertyValue('--tw-font-side')) || 20;
      setSize((s) => (s && s.w === w && s.big === big && s.small === small ? s : { w, family: cs.fontFamily, big, small }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [visible]);
  const fonts = useFontsReady();

  // Each seat's label and its fitted font size in the centre slot and in a side slot.
  const labels = useMemo(() => {
    const m = new Map<string, { text: string; now: number; side: number }>();
    if (!size) return m;
    for (const p of players) {
      const text = p.id === you ? 'You' : p.name;
      m.set(p.id, {
        text,
        now: fitFont(text, size.w * CENTRE - CHIP_X, size.big, size.family),
        side: fitFont(text, size.w * SIDE - CHIP_X, size.small, size.family),
      });
    }
    return m;
  }, [players, you, size, fonts]);

  if (!visible) return null;

  const W = size?.w ?? 0;
  // Every seat's offset from the pointer, wrapped to the nearest side. With 2 players the one
  // neighbour is shown once, as "next" (offsets −0.5 … 1.5); otherwise −n/2 … n/2.
  const items = players
    .map((p, i) => {
      let d = (((i - pos) % n) + n) % n;
      if (n === 2 ? d >= 1.5 : d >= n / 2) d -= n;
      return { p, d };
    })
    .filter(({ d }) => Math.abs(d) < 1 + LEAVE);
  const current = players[((Math.round(pos) % n) + n) % n];

  return (
    <div ref={box} className={`turn-wheel ${phase === 'out' ? 'out' : ''} ${spinning ? 'spinning' : ''}`} aria-hidden="true"
      style={W ? ({ '--tw-r': `${Math.round(W * 0.9)}px` } as CSSProperties) : undefined}>
      <div className="tw-rim" style={{ transform: `translateX(-50%) rotate(${-pos * STEP_DEG}deg)` }}>
        {Array.from({ length: Math.ceil(360 / STEP_DEG) }, (_, k) => (
          <span key={k} className="tw-spoke" style={{ transform: `rotate(${k * STEP_DEG}deg)` }} />
        ))}
      </div>
      <span className="tw-pointer" />
      {W > 0 && items.map(({ p, d }) => {
        const a = Math.abs(d);
        const t = Math.min(1, a); // 0 in the centre slot, 1 in a side slot
        const label = labels.get(p.id);
        if (!label) return null;
        // Past a side slot the name shrinks into the wheel's edge: its outer edge stays put.
        const leave = a > 1 ? Math.min(1, (a - 1) / LEAVE) : 0;
        const scale = 1 - leave;
        const slotW = lerp(CENTRE, SIDE, t) * W;
        const centreX = a <= 1 ? d * PITCH * W : Math.sign(d) * (PITCH + (SIDE / 2) * leave) * W;
        const isNow = p.id === current?.id && a < 0.5;
        const style = {
          left: `calc(50% + ${centreX.toFixed(2)}px)`,
          width: `${slotW.toFixed(2)}px`,
          fontSize: `${lerp(label.now, label.side, t).toFixed(2)}px`,
          transform: `translate(-50%, ${(DROP_PX * Math.min(1, d * d)).toFixed(2)}px) rotate(${(MAX_TILT_DEG * Math.max(-1, Math.min(1, d))).toFixed(2)}deg) scale(${scale.toFixed(3)})`,
          opacity: (1 - leave) * (0.7 + 0.3 * (1 - t)),
        } as CSSProperties;
        return (
          <span key={p.id} className={`tw-name ${isNow ? 'now' : ''} ${p.id === you ? 'me' : ''}`} style={style} title={p.name}>
            <span className="tw-text">{label.text}</span>
            {a > 0.5 && <small>{d < 0 ? 'before' : 'next'}</small>}
          </span>
        );
      })}
    </div>
  );
}
