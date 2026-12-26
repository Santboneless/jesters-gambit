// How a server stands: rooms, and what it remembers of people and lines. Only this tool looks inside.
import type { RoomManager } from '../../apps/server/src/rooms.ts';

export type Inside = { rooms: number; tokens: number; lines: number; seated: number; queue: number; timers: number; /** MB, after tidying up. */ heap?: number; rss?: number };

export function insideOf(mgr: RoomManager): Omit<Inside, 'timers'> {
  const m = mgr as unknown as { rooms: Map<string, { seats: { clients: Set<unknown> }[] }>; byToken: Map<string, unknown>; byClient: Map<unknown, unknown>; queue: Map<string, unknown> };
  let seated = 0;
  for (const r of m.rooms.values()) for (const s of r.seats) seated += s.clients.size;
  return { rooms: m.rooms.size, tokens: m.byToken.size, lines: m.byClient.size, seated, queue: m.queue.size };
}
