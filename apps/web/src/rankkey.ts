// Who you are in ranked play (R01).
import { storage } from './platform.ts';

// No accounts: this browser makes up a secret per server, and whoever has it has the rating. It never leaves this device
// except to that server, which keeps only a hash of it.
const KEYS = 'jg-ranked-keys';
const made = new Map<string, string>();
export function rankKey(origin: string): string {
  let saved: Record<string, unknown> = {};
  try {
    saved = (JSON.parse(storage.get(KEYS) ?? '{}') as Record<string, unknown> | null) ?? {};
  } catch { /* unreadable: a new one */ }
  const known = saved[origin] ?? made.get(origin);
  if (typeof known === 'string' && /^[A-Za-z0-9_-]{32,64}$/.test(known)) return known;
  const key = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
  made.set(origin, key); // a private window may not be able to save it
  storage.set(KEYS, JSON.stringify({ ...saved, [origin]: key }));
  return key;
}
