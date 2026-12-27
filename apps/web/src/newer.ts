// Saves from a newer version of the game. It happens: a window that is still open from before an update, or an update that is
// taken back. What this version doesn't know it can't show, but it stays in the save, and the newer version finds it again.
import { storage } from './platform.ts';

type Bag = Record<string, unknown>;
const isBag = (v: unknown): v is Bag => typeof v === 'object' && v !== null && !Array.isArray(v);
export const bag = (v: unknown): Bag => (isBag(v) ? v : {});
/** What is there under this key, just as it was written. Damaged: nothing. */
export function asWritten(key: string): Bag {
  try { return bag(JSON.parse(storage.get(key) ?? '{}')); } catch { return {}; }
}
/** `next`, and whatever else was `there`. */
export const withRest = <T extends object>(there: unknown, next: T): T => ({ ...bag(there), ...next });

/** Is there an achievement that you haven't been told of (achieved.ts)? Read here from the save alone, because the first page loads neither the list nor the rules. */
export function anyUntold(): boolean {
  let told: unknown = null;
  try { told = JSON.parse(storage.get('jg-told') ?? 'null'); } catch { /* damaged */ }
  return Array.isArray(told) && Object.keys(bag(asWritten('jg-achievements')['have'])).some((id) => !told.includes(id));
}
