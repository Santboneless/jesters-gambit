// How long until there are new cards (the daily deal) and new rules (the weekly challenge): for the home page (D-207).
/** The player's own midnight, tonight or before the next Monday. */
export function nextDeal(kind: 'daily' | 'weekly', now: Date): Date {
  const days = kind === 'daily' ? 1 : 7 - ((now.getDay() + 6) % 7);
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
}
/** "in 3 days", "in 5 h", "in 20 min". */
export function untilDeal(kind: 'daily' | 'weekly', now: Date): string {
  const minutes = Math.max(1, Math.ceil((nextDeal(kind, now).getTime() - now.getTime()) / 60_000));
  const hours = Math.round(minutes / 60);
  return minutes < 60 ? `in ${minutes} min` : hours < 36 ? `in ${hours} h` : `in ${Math.round(hours / 24)} days`;
}
