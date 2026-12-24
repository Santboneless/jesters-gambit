// Parts of the game that are loaded when somebody opens them (D-107), so that the first page comes sooner: which parts there
// are, and what the player sees meanwhile. A part that was loaded once is there at once from then on.
import { useEffect, useState } from 'react';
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
  extreme: part(() => import('./extreme.tsx')),
  stats: part(() => import('./statspage.tsx')),
  table: part(() => import('./table.tsx')),
  rules: part(() => import('./rules.tsx')),
};
/** Loads parts one after the other before they are needed. If that fails, it shows when one of them is opened. */
export const fetchEarly = (...parts: Part<unknown>[]): void => {
  void (async () => { for (const p of parts) if (!p.now) await p.load(); })().catch(() => {});
};

/** Looking for the server takes at least this long, or nobody sees that "Try again" did something. */
const LOOK_MS = 500;
/**
 * Chromium remembers that a file didn't load for as long as the page is open, so asking for it again is no use: the page
 * itself is loaded again. That also gets the new version, if the game was updated and the old files are gone. But first a
 * look if the server is there: without a connection the page would be lost as well.
 */
async function freshPage(): Promise<boolean> {
  const wait = new Promise((done) => setTimeout(done, LOOK_MS));
  const there = await fetch(location.pathname, { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok, () => false);
  if (there) await forgetFailures();
  await wait;
  if (there) location.reload();
  return there;
}
/**
 * Safari remembers it even when the page is loaded again, and never asks the server for that file (D-119). Fetching the
 * file once puts an end to that. Which one it was, Safari doesn't say, so it is all files of the parts opened so far: Vite
 * puts a link to each of them into the page.
 */
async function forgetFailures(): Promise<void> {
  const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"], link[rel="stylesheet"]')];
  // One that fails again (an updated game no longer has it) doesn't matter: the new page may not need it.
  await Promise.all(links.map((l) => fetch(l.href, { cache: 'reload' }).then((r) => r.arrayBuffer()).catch(() => {})));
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
    if (await freshPage()) return;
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
