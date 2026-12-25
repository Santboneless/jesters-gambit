// Which lessons of the tutorial somebody has finished. Apart from the tutorial itself: the title page asks for it too (D-107).
import { storage } from './platform.ts';

const KEY = 'wizard.tutorial.v1';
/** The ids of the lessons played to the end, in this browser. */
export function lessonsDone(): Set<string> {
  try {
    return new Set(JSON.parse(storage.get(KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}
export function markDone(id: string): void {
  storage.set(KEY, JSON.stringify([...lessonsDone().add(id)]));
}
