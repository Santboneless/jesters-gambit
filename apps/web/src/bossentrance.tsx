// A story boss makes its entrance when you choose it.
import { useEffect } from 'react';
import type { Boss } from '@wizard/game-engine';

export function BossEntrance({ onDone }: { boss: Boss; onDone: () => void }) {
  useEffect(onDone, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
