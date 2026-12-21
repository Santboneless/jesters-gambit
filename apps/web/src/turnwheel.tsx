// The turn wheel: whenever the turn passes, a small wheel turns up above the prompt and rotates
// to the player whose turn it is. Only three names are on show: the player before (left), the player
// to act (centre, under the pointer) and the player after (right). After a moment it fades away.
// It always turns the same way, like the turn order: a trick won by someone further round makes it
// spin past the others to the winner. It waits while the deal, a round banner or a finished trick
// is still on screen, so it never covers them.
import { useEffect, useRef, useState } from 'react';

const STEP_DEG = 24; // angle between two neighbours on the rim
const RADIUS = 230; // px, the rim's radius (the wheel's centre is far below the strip)
const SPIN_MS_PER_STEP = 420;
const SPIN_MAX_MS = 1100;
const SHOW_MS = 1500; // how long it stays after it stops
const FADE_MS = 350;
const START_DELAY_MS = 150;

type Seat = { id: string; name: string };

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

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
      if (duration === 0) setPos(target);
      else {
        const start = performance.now();
        const base = Math.round(from);
        const tick = (now: number) => {
          const t = Math.min(1, (now - start) / duration);
          setPos(base + steps * easeOut(t));
          if (t < 1) frame.current = requestAnimationFrame(tick);
          else setPos(target);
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

  if (phase === 'hidden' || n < 2) return null;

  // Every seat's offset from the pointer, wrapped to the nearest side (−n/2 … n/2).
  const items = players
    .map((p, i) => {
      let d = (((i - pos) % n) + n) % n;
      if (d > n / 2) d -= n;
      return { p, d };
    })
    // With 2 players both neighbours are the same person: keep the one on the right ("next").
    .filter(({ d }) => Math.abs(d) < 1.75 && !(n === 2 && d < -0.5));
  const current = players[((Math.round(pos) % n) + n) % n];

  return (
    <div className={`turn-wheel ${phase === 'out' ? 'out' : ''}`} aria-hidden="true">
      <div className="tw-rim" style={{ transform: `rotate(${-pos * STEP_DEG}deg)` }}>
        {Array.from({ length: Math.ceil(360 / STEP_DEG) }, (_, k) => (
          <span key={k} className="tw-spoke" style={{ transform: `rotate(${k * STEP_DEG}deg)` }} />
        ))}
      </div>
      <span className="tw-pointer" />
      {items.map(({ p, d }) => {
        const a = (d * STEP_DEG * Math.PI) / 180;
        const near = Math.max(0, 1 - Math.abs(d)); // 1 at the pointer, 0 one seat away
        const x = RADIUS * Math.sin(a);
        const y = RADIUS * (1 - Math.cos(a));
        const fade = Math.abs(d) > 1 ? Math.max(0, (1.75 - Math.abs(d)) / 0.75) : 1;
        const isNow = p.id === current?.id && Math.abs(d) < 0.5;
        return (
          <span
            key={p.id}
            className={`tw-name ${isNow ? 'now' : ''} ${p.id === you ? 'me' : ''}`}
            style={{
              transform: `translate(-50%, 0) translate(${x}px, ${y}px) rotate(${d * STEP_DEG * 0.5}deg) scale(${0.78 + 0.3 * near})`,
              opacity: fade * (0.55 + 0.45 * near),
            }}
          >
            {p.id === you ? 'You' : p.name}
            {Math.abs(d) > 0.5 && Math.abs(d) < 1.5 && <small>{d < 0 ? 'before' : 'next'}</small>}
          </span>
        );
      })}
    </div>
  );
}
