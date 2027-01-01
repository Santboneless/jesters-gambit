// The date for pages that may stay open over midnight (#33): the home page and the results of a daily deal or a week.
import { useEffect, useReducer, useState } from 'react';
import { today } from './dailysaves.ts';

/** How long until the next look at the clock, at most: after a computer's sleep nobody waits longer for the new day. */
const LOOK_MS = 60_000;

/** The player's own date. Whoever asks is drawn again when a new day begins, and when somebody comes back to the page. */
export function useToday(): string {
  const [day, setDay] = useState(today);
  const [, again] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    let timer = 0;
    const look = () => {
      clearTimeout(timer);
      setDay(today());
      const now = new Date();
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = window.setTimeout(look, Math.min(LOOK_MS, midnight.getTime() - now.getTime() + 50));
    };
    // Something may have been played in another window as well.
    const back = () => { if (!document.hidden) { look(); again(); } };
    look();
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); };
  }, []);
  return day;
}
