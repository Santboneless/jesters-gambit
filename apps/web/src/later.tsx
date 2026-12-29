// Parts of the game that are loaded when somebody opens them (D-107), so that the first page comes sooner: which parts there
// are, and what the player sees meanwhile. A part that was loaded once is there at once from then on.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CardBack } from './art/PixelCard.tsx';
import { useKeys } from './keys.ts';

type Part<M> = { id: number; now: M | null; load: () => Promise<unknown> };
let count = 0;
function part<M>(get: () => Promise<M>): Part<M> {
  const p: Part<M> = { id: count++, now: null, load: async () => { p.now = await get(); } };
  return p;
}
export const PARTS = {
  soloMenu: part(() => import('./solomenu.tsx')),
  solo: part(() => import('./solo.tsx')),
  daily: part(() => import('./daily.tsx')),
  story: part(() => import('./boss.tsx')),
  road: part(() => import('./roadpage.tsx')),
  extreme: part(() => import('./extreme.tsx')),
  stats: part(() => import('./statspage.tsx')),
  achievements: part(() => import('./achievementspage.tsx')),
  table: part(() => import('./table.tsx')),
  rules: part(() => import('./howto.tsx')),
  show: part(() => import('./showcase.tsx')),
  chat: part(() => import('./chat.tsx')),
  ranked: part(() => import('./ranked.tsx')),
};
/** Loads parts one after the other before they are needed. If that fails, it shows when one of them is opened. */
export const fetchEarly = (...parts: Part<unknown>[]): void => {
  void (async () => { for (const p of parts) if (!p.now) await p.load(); })().catch(() => {});
};

/** Looking for the server takes at least this long, or nobody sees that "Try again" did something. */
const LOOK_MS = 500;
/** A connection on which nothing comes for this long counts as lost. */
const QUIET_MS = 6000;
/** How long until the next try to fetch what is missing during a solo game. */
const LATER_MS = 10_000;
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

const isServerThere = (): Promise<boolean> => Promise.race([
  fetch(location.pathname, { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok, () => false),
  pause(QUIET_MS).then(() => false),
]);
/**
 * Chromium remembers that a file didn't load for as long as the page is open, so asking for it again is no use: the page
 * itself is loaded again. That also gets the new version, if the game was updated and the old files are gone. But only if
 * the server is there, looked at right before: without a connection the page would be lost as well. And not once the
 * player has left (`gone`): they may be in a game by then. Returns false if there was no connection.
 */
async function freshPage(gone: AbortSignal): Promise<boolean> {
  const wait = pause(LOOK_MS);
  let there = await isServerThere();
  if (there && !gone.aborted) {
    await forgetFailures(partFiles(), gone);
    there = await isServerThere();
  }
  await wait;
  if (there && !gone.aborted) location.reload();
  return there;
}
/** All files of the parts opened so far, loaded or not: Vite puts a link to each of them into the page. */
const partFiles = (): string[] => [...document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"], link[rel="stylesheet"]')].map((l) => l.href);
/**
 * Safari remembers it even when the page is loaded again, and never asks the server for that file (D-119). Fetching the
 * file once puts an end to that. Which one it was, Safari doesn't say, so it is all of them. Returns those that got no
 * answer; it gives up when nothing comes any more. A file that an updated game no longer has is answered too.
 */
async function forgetFailures(files: string[], gone?: AbortSignal): Promise<string[]> {
  const stop = new AbortController();
  const end = () => stop.abort();
  gone?.addEventListener('abort', end);
  let quiet = 0;
  const heard = () => { clearTimeout(quiet); quiet = window.setTimeout(end, QUIET_MS); };
  heard();
  const missing: string[] = [];
  await Promise.all(files.map(async (file) => {
    try {
      const r = await fetch(file, { cache: 'reload', signal: stop.signal });
      const body = r.body?.getReader();
      do heard(); while (body && !(await body.read()).done);
      if (r.status >= 500) missing.push(file);
    } catch { missing.push(file); }
  }));
  clearTimeout(quiet);
  gone?.removeEventListener('abort', end);
  return missing;
}
let mending = false;
/** The same without loading the page again, while a solo game is running: then it works once the player does that. */
async function mendLater(): Promise<void> {
  if (mending) return;
  mending = true;
  for (let files = partFiles(); (files = await forgetFailures(files)).length;) await pause(LATER_MS);
  mending = false;
}

/**
 * A part beside others that can do without it: nothing until it is there, and if it doesn't come, another try a little later.
 * In Chromium that is no use (see above): there it comes when the page is loaded again, and in an online game nothing is lost by that.
 */
export function Soon<M>({ part, children }: { part: Part<M>; children: (loaded: M) => ReactNode }) {
  const [there, setThere] = useState(part.now !== null);
  useEffect(() => {
    if (part.now) return setThere(true);
    let here = true;
    let again = 0;
    const get = () => { part.load().then(() => here && setThere(true), () => { if (here) again = window.setTimeout(get, LATER_MS); }); };
    get();
    return () => { here = false; clearTimeout(again); };
  }, [part]);
  return there && part.now ? children(part.now) : null;
}

type Props<M> = {
  part: Part<M>;
  children: (loaded: M) => ReactNode;
  /** The way out while it isn't there. */
  onBack?: () => void;
  /** It lies over another screen, which gets no keys. */
  cover?: boolean;
  /** A game below lives only in this page: it can't be loaded again now. */
  keepPage?: boolean;
  /** What else to say when it didn't load. */
  note?: string;
};
/** Shows a part, and loads it first if need be. */
export const Later = <M,>(props: Props<M>) => <Loader key={props.part.id} {...props} />;

function Loader<M>({ part, children, onBack, cover = false, keepPage = false, note }: Props<M>) {
  const [state, setState] = useState<'loading' | 'failed' | 'looking' | 'ready'>(part.now ? 'ready' : 'loading');
  /** "Try again" didn't find the server. */
  const [still, setStill] = useState(false);
  useEffect(() => {
    if (part.now) return setState('ready'); // perhaps it came just now (fetchEarly)
    let here = true;
    part.load().then(() => here && setState('ready'), () => here && setState('failed'));
    return () => { here = false; };
  }, [part]);
  /** Ends "Try again" when the player leaves. */
  const trying = useRef<AbortController | null>(null);
  useEffect(() => () => trying.current?.abort(), []);
  useEffect(() => { if (state === 'failed' && keepPage) void mendLater(); }, [state, keepPage]);
  useKeys({ Escape: () => (onBack ? onBack() : false) }, { on: state !== 'ready', cover });

  if (state === 'ready') return children(part.now!);
  if (state === 'loading') {
    return (
      <div className="part-loading" role="status">
        <span className="cardwrap" aria-hidden="true"><CardBack /></span>
        <p className="muted">Fetching the cards…</p>
      </div>
    );
  }
  const tryAgain = async () => {
    if (state === 'looking') return;
    setState('looking');
    const mine = (trying.current = new AbortController());
    if (await freshPage(mine.signal) || mine.signal.aborted) return;
    setStill(true);
    setState('failed');
  };
  return (
    <div className="setup part-failed">
      <div role="alert">
        <h1>{still ? 'Still no connection' : 'This page got lost on the way'}</h1>
        <p>
          {keepPage ? 'It could not be loaded. Your game is still there: go back to it, and reload the page when it is over.'
            : still ? 'The server does not answer. Check your internet connection, then try again.'
            : 'It could not be loaded. Either the connection was lost for a moment, or the game has been updated since you opened it.'}
        </p>
        {note && <p>{note}</p>}
      </div>
      <div className="row">
        {!keepPage && <button className="primary" autoFocus aria-disabled={state === 'looking'} onClick={() => void tryAgain()}>{state === 'looking' ? 'Trying…' : 'Try again'}</button>}
        {onBack && <button autoFocus={keepPage} className={keepPage ? 'primary' : ''} onClick={onBack}>Back</button>}
      </div>
    </div>
  );
}
