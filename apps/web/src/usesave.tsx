// A game against bots at the table, kept after every move (savegame.ts): for free play, the story and Sealed Fate. The bots'
// turns, the way back to a game that waits, and the question before a new one takes its place.
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { YOU } from './daily.ts';
import { ConfirmDialog } from './dialog.tsx';
import { keptWords } from './kept.ts';
import { begin, further, isOver, keep, nextStep, sit, sitting, waiting, yourMove } from './savegame.ts';
import type { Kind, Move, Table } from './savegame.ts';

const ELSEWHERE = 'This game went on in another window. This is how it stands now.';

/**
 * `begun`: has anything happened that would be lost? `lost`: what the question before a new game says about the old one.
 * `onEnd`: the game is over, told once, however many windows show it.
 */
export function useSavedGame<F, S>(kind: Kind<F, S>, { what, begun, lost, onEnd }: {
  what: 'game' | 'battle'; begun: (s: S) => boolean; lost: (t: Table<F, S>) => ReactNode; onEnd?: (t: Table<F, S>) => void;
}) {
  // Loaded again in the middle of a game, the page goes straight back to the table.
  const [table, setTable] = useState(() => sitting(kind));
  const [error, setError] = useState<string | null>(null);
  /** The bots wait while the menu is open. */
  const [paused, setPaused] = useState(false);
  /** Another window has begun a new game since: this one isn't kept any more. */
  const [alone, setAlone] = useState(false);
  /** What was about to begin when a game was found that would be lost. */
  const [asking, setAsking] = useState<{ old: Table<F, S>; go: () => void } | null>(null);
  const over = !!table && isOver(kind, table);

  useEffect(() => {
    if (!table) return;
    const ahead = further(kind, table);
    if (ahead) return setTable(ahead);
    const how = keep(kind, table);
    setAlone(how === 'other');
    if (over && how !== 'known') onEnd?.(table);
  }, [table]); // eslint-disable-line react-hooks/exhaustive-deps

  const id = table && !over ? table.id : null;
  useEffect(() => {
    sit(kind, id);
    return () => sit(kind, null);
  }, [kind, id]);

  // The bots move after a short, readable pause, as online.
  const actor = table && !over ? kind.actor(table.state, table.from) : null;
  const key = table && `${table.id} ${kind.place(table.state, actor)}`;
  useEffect(() => {
    if (!table || paused || actor === null || actor === YOU) return;
    const t = setTimeout(() => setTable((now) => now && (nextStep(kind, now) ?? now)), kind.wait(table.state));
    return () => clearTimeout(t);
  }, [key, paused]); // eslint-disable-line react-hooks/exhaustive-deps

  const show = (t: Table<F, S> | null) => {
    setError(null);
    setTable(t);
  };
  /** Another table, or none. */
  const sitDown = (t: Table<F, S> | null) => {
    setPaused(false);
    setAlone(false);
    show(t);
  };
  /** Counts the looks at what is kept. */
  const [look, setLook] = useState(0);
  /** Whatever has happened in another window comes first. */
  const caughtUp = (): boolean => {
    const ahead = table && further(kind, table);
    if (!ahead) return true;
    setTable(ahead);
    setError(ELSEWHERE);
    return false;
  };
  return {
    table, over, error, alone,
    /** The game that can be continued, while you sit at no table. */
    offer: useMemo(() => (table ? null : waiting(kind)), [table, kind, look]),
    /** Back to it, as it stands now. Null: it was finished in another window meanwhile. */
    goOn(): Table<F, S> | null {
      const t = waiting(kind);
      setLook((n) => n + 1);
      sitDown(t);
      return t;
    },
    start: (from: F) => sitDown(begin(kind, from)),
    leave: () => sitDown(null),
    act(m: Move) {
      if (!table || !caughtUp()) return;
      const r = yourMove(kind, table, m);
      if (r.ok) show(r.table);
      else setError(r.error.message);
    },
    /** The next round: here you decide when to move on (online, the server deals after a short countdown). */
    next() { if (table && caughtUp()) show(nextStep(kind, table) ?? table); },
    /** Asks first if another game would be lost by what comes now. */
    makeRoom(go: () => void) {
      const old = waiting(kind);
      if (old && old.id !== table?.id && begun(old.state)) setAsking({ old, go });
      else go();
    },
    question: asking && (
      <ConfirmDialog title={`Start a new ${what}?`} confirmLabel={`New ${what}`} cancelLabel="Keep the old one"
        message={lost(asking.old)}
        onCancel={() => setAsking(null)} onConfirm={() => { setAsking(null); asking.go(); }} />
    ),
    /** For the Menu. */
    menu: {
      onOpenChange: setPaused,
      ...(over ? {} : { leaveMessage: alone ? `Another ${what} was started in a second window. This one ends here and can't be continued.` : keptWords(what) }),
    },
  };
}

/** On the page where a game is set up: the one that waits, and the button to go on with it. */
export function Waiting({ title, children, label, onGo }: { title: string; children: ReactNode; label: string; onGo: () => void }) {
  return (
    <section className="panel waits" aria-label={title}>
      <p><b>{title}</b> <span>{children}</span></p>
      <button className="primary" onClick={onGo}>{label}</button>
    </section>
  );
}
