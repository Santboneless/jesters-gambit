// The whole table shakes when a blow lands, and a little with every × on the way (D-209); how: `tremor` in force.ts.
import { reducedMotion } from '../art/motion.ts';
import { tremor } from '../force.ts';

const STEP = 16;
const running = new WeakMap<Element, Animation[]>();
/**
 * Whole pixels only, so that the drawings stay sharp. The room behind the table grows by as much as it is moved, so that
 * nothing shows at the edges of the window, and is its own size again when it stands.
 */
export function tremble(table: Element | null, by: { far: number; ms: number; turn: number }): void {
  if (!table || reducedMotion()) return;
  running.get(table)?.forEach((a) => a.cancel());
  const size = Math.min(1.3, Math.max(0.6, innerHeight / 768));
  const real = { ...by, far: by.far * size };
  const all = Array.from({ length: Math.ceil(by.ms / STEP) }, (_, i) => tremor(real, i * STEP));
  const grow = (2 * (real.far + (innerWidth / 2) * ((by.turn * Math.PI) / 180) + 2)) / innerHeight;
  const room = table.querySelector(':scope > .table-scene');
  running.set(table, [
    table.animate([...all.map(({ x, y, turn }) => ({ translate: `${Math.round(x)}px ${Math.round(y)}px`, rotate: `${turn.toFixed(3)}deg`, easing: 'steps(1)' })), { translate: '0px 0px', rotate: '0deg' }], { duration: by.ms }),
    ...(room ? [room.animate([...all.map((t) => ({ scale: `${1 + t.room * grow}`, easing: 'steps(1)' })), { scale: '1' }], { duration: by.ms })] : []),
  ]);
}
