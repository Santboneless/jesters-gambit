// The story is told in a book that fills the screen (D-205): on one page the place, where the picture lives, on the other its name
// and the words, letter by letter. `Book` turns the pages; `Shelf` has the two books, one for each look. Both lie over the page.
// How long, how big, what moves: bookplan.ts. How it looks: bookart.ts, art/placeart.ts. What is told when: tales.ts.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { taleTexts } from '@wizard/game-engine';
import { LOOKS, chosenLook, setLook } from './art/theme.ts';
import type { LookId } from './art/theme.ts';
import { reducedMotion } from './art/motion.ts';
import { showMs } from './art/moves.ts';
import { FINE, airOf, bossAtPlace, focusOf, loadPlaces, paintPicture, stillURL, usePlaces } from './art/placeart.ts';
import type { PlaceId } from './art/places.ts';
import { coverGears, drawLeaf, pageGear, paintCover, paintDesk, paintOpen, paintShelf, scribble, sheet } from './bookart.ts';
import { BOOK_MS, EDGE, HEARD, IDLE_MS, PIC, SHELF, bookLayout } from './bookplan.ts';
import type { BookLayout } from './bookplan.ts';
import { bookSound } from './fx/booksounds.ts';
import { cardSound } from './fx/cardsounds.ts';
import { choose, nearest, onArrows, useKeys } from './keys.ts';
import { PageHead } from './pagehead.tsx';
import { Spoken } from './spoken.tsx';
import { taleNow } from './tales.ts';
import type { Chapter, Page } from './tales.ts';
import './book.css';
import { useMusic } from './fx/audio.ts';

type G = CanvasRenderingContext2D;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => { const k = clamp(v); return k * k * (3 - 2 * k); };
const inSteps = (v: number) => Math.round(v * BOOK_MS.step) / BOOK_MS.step;

/** The window, again whenever it changes. */
function useLayout(): BookLayout {
  const read = () => bookLayout(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
  const [l, set] = useState(read);
  useEffect(() => {
    const on = () => set(read());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return l;
}

/** While it lies over the page, nothing of that can be reached; afterwards the focus is where it was, or on what comes next. */
function useOver(): void {
  useLayoutEffect(() => {
    const page = document.getElementById('root')!;
    const before = document.activeElement;
    page.inert = true;
    return () => {
      page.inert = false;
      // (One may follow the other: then the new one has it already.)
      setTimeout(() => {
        if (page.inert || (document.activeElement && document.activeElement !== document.body)) return;
        const back = before instanceof HTMLElement && before !== document.body && before.isConnected ? before : document.querySelector<HTMLElement>(':is(.story-now, .boss-meet) .primary');
        back?.focus({ preventScroll: true });
      }, 0);
    };
  }, []);
}

/** A small picture of a place: its middle, or the head of whoever stands there. */
export function SmallPicture({ look, id, w, h }: { look: LookId; id: PlaceId; /** What is seen of it, in its own pixels. */ w: number; h: number }) {
  const ready = usePlaces(look);
  const [x, y] = focusOf(look, id, w, h);
  return <span className="place-pic" style={{ '--w': w, '--h': h, '--fx': x, '--fy': y } as CSSProperties}>{ready && <img src={stillURL(look, id)} width={PIC.w} height={PIC.h} alt="" draggable={false} />}</span>;
}

// ---- the parts it is put together from ----------------------------------------------------------
type Parts = { desk: HTMLCanvasElement; open: HTMLCanvasElement; cover: HTMLCanvasElement; halves: { a: number; b: number }; /** Empty, with the cover around it. */ blank: { left: HTMLCanvasElement; right: HTMLCanvasElement } };
function partsOf(look: LookId, L: BookLayout): Parts {
  const { cover: C, tall } = L;
  const a = (tall ? L.left.h : L.left.w) + EDGE;
  const b = (tall ? L.right.h : L.right.w) + EDGE;
  const p = { desk: paintDesk(look, L.W, L.H), open: paintOpen(look, L), cover: enlarged(tall ? paintCover(look, C.w, b, true) : paintCover(look, b, C.h)), halves: { a, b } };
  // The gears behind its window stand still while it is opened.
  const g = p.cover.getContext('2d')!;
  g.scale(FINE, FINE);
  coverGears(g, look, 0, 0, tall ? C.w : b, tall ? b : C.h, 0);
  return { ...p, blank: { left: half(p, L, 'left', true), right: half(p, L, 'right', true) } };
}
function enlarged(c: HTMLCanvasElement): HTMLCanvasElement {
  const out = sheet(c.width * FINE, c.height * FINE);
  const g = out.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.drawImage(c, 0, 0, out.width, out.height);
  return out;
}
/** One half of the open book, with the cover around it (`edge`) or only the page. */
function half(p: Pick<Parts, 'open' | 'halves'>, L: BookLayout, side: 'left' | 'right', edge: boolean, picture?: HTMLCanvasElement | null, look?: LookId, words?: string): HTMLCanvasElement {
  const { cover: C, tall } = L;
  const e = edge ? 0 : EDGE;
  const [x, y, w, h] = side === 'left'
    ? tall ? [e, e, C.w - 2 * e, p.halves.a - e] : [e, e, p.halves.a - e, C.h - 2 * e]
    : tall ? [e, p.halves.a, C.w - 2 * e, p.halves.b - e] : [p.halves.a, e, p.halves.b - e, C.h - 2 * e];
  const out = sheet(w * FINE, h * FINE);
  const g = out.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.drawImage(p.open, x, y, w, h, 0, 0, out.width, out.height);
  if (picture) {
    g.drawImage(picture, (L.pic.x - C.x - x) * FINE, (L.pic.y - C.y - y) * FINE);
    g.save();
    g.scale(FINE, FINE);
    g.translate(-C.x - x, -C.y - y);
    pageGear(g, chosenLook(), L, performance.now() / 1000);
    g.restore();
  }
  if (words && look) { g.scale(FINE, FINE); scribble(g, look, words, L.words.x - C.x - x, L.words.y - C.y - y, L.words.w, L.words.h); }
  return out;
}

type Mode =
  | { kind: 'come'; from: number; left: HTMLCanvasElement | null }
  | { kind: 'still'; from: number }
  | { kind: 'turn'; from: number; on: boolean; to: number; front: HTMLCanvasElement; back: HTMLCanvasElement; under: HTMLCanvasElement; right: HTMLCanvasElement }
  | { kind: 'shut'; from: number; left: HTMLCanvasElement };

/** The page that lists everything told so far. */
const LIST = -1;
/**
 * `pages`: what is told, one after the other. `last`: what the button on the last page says. `chapters`: a book to read again: it
 * opens at its list, and the pages are those of the chapters. `onTold`: a piece of the tale is over; `onDone`: the book is shut.
 */
export function Book({ pages, last, chapters, onTold, onDone }: { pages: readonly Page[]; last: string; chapters?: readonly Chapter[]; onTold?: (what: string) => void; onDone: () => void }) {
  useMusic('story');
  const look = chosenLook();
  const L = useLayout();
  useOver();
  const ready = usePlaces(look);
  const [calm] = useState(reducedMotion);
  const [n, setN] = useState(chapters ? LIST : 0);
  const [all, setAll] = useState(!!chapters);
  const [said, setSaid] = useState(false);
  /** Nothing is on its way: the words are there. */
  const [still, setStill] = useState(calm);
  const seen = useRef(new Set<string>());
  const page = pages[n] ?? null;
  /** On the list the last place you have come to. */
  const pictureOf = (k: number): PlaceId => (pages[k] ?? pages.at(-1)!).place;
  const place = pictureOf(n);
  const parts = useMemo(() => partsOf(look, L), [look, L]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLCanvasElement | null>(null);
  picture.current ??= sheet(PIC.w * FINE, PIC.h * FINE);
  const mode = useRef<Mode | null>(null);
  /** When this picture came up, and when the one who stands there began his move. */
  const up = useRef(0);
  const act = useRef<number | null>(null);
  const hush = useRef(() => {});
  const live = useRef({ L, parts, place, n, ready });
  live.current = { L, parts, place, n, ready };

  /** The picture of a page before it moves. */
  const first = (id: PlaceId): HTMLCanvasElement => {
    const c = sheet(PIC.w * FINE, PIC.h * FINE);
    paintPicture(c.getContext('2d')!, look, id, { t: 0, come: 0 });
    return c;
  };
  const copy = (): HTMLCanvasElement => { const c = sheet(PIC.w * FINE, PIC.h * FINE); c.getContext('2d')!.drawImage(picture.current!, 0, 0); return c; };
  const wordsOf = (k: number) => pages[k]?.text ?? (chapters ?? []).map((c) => c.title).join('  ');

  const arrived = (now: number, k: number) => {
    mode.current = { kind: 'still', from: now };
    up.current = now;
    act.current = null;
    const air = airOf(look, pictureOf(k));
    if (air && HEARD[air] && !calm) bookSound(HEARD[air]!, 0.8);
    setStill(true);
  };

  useEffect(() => {
    const g = canvas.current!.getContext('2d')!;
    const paint = (now: number) => {
      const { L, parts } = live.current;
      const { cover: C, tall } = L;
      const m = mode.current!;
      const fold = tall ? L.right.y : L.right.x;
      const whole = { start: tall ? C.x : C.y, len: tall ? C.w : C.h };
      const pages2 = { start: tall ? L.left.x : L.left.y, len: tall ? L.left.w : L.left.h };
      const put = (c: HTMLCanvasElement, x: number, y: number) => g.drawImage(c, x, y, c.width / FINE, c.height / FINE);
      g.setTransform(FINE, 0, 0, FINE, 0, 0);
      g.imageSmoothingEnabled = false;
      g.globalAlpha = 1;
      g.drawImage(parts.desk, 0, 0);
      const t = now - m.from;
      if (m.kind === 'come' || m.kind === 'shut') {
        // Shut it lies in the middle; opened, its fold does.
        const k = m.kind === 'come' ? inSteps(ease((t - BOOK_MS.rise) / BOOK_MS.open)) : inSteps(1 - ease(t / BOOK_MS.shut));
        const middle = Math.round((tall ? L.H - parts.halves.b : L.W - parts.halves.b) / 2);
        const at = Math.round(middle + (fold - middle) * k);
        const rise = m.kind === 'come' ? Math.round(inSteps(1 - ease(t / BOOK_MS.rise)) * L.H * 0.9) : 0;
        g.save();
        g.translate(0, rise);
        g.fillStyle = 'rgba(8, 4, 10, 0.4)';
        if (tall) g.fillRect(C.x + 3, at + 4, C.w, parts.halves.b); else g.fillRect(at + 3, C.y + 4, parts.halves.b, C.h);
        if (tall) put(parts.blank.right, C.x, at); else put(parts.blank.right, at, C.y);
        const front = parts.cover;
        if (k === 0) { if (tall) put(front, C.x, at); else put(front, at, C.y); coverGears(g, look, tall ? C.x : at, tall ? at : C.y, front.width / FINE, front.height / FINE, now / 1000); } else {
          // The two halves may differ in height when one lies above the other: each side of the cover has its own size.
          const size = Math.cos(Math.PI * k) >= 0 ? parts.halves.b : parts.halves.a;
          drawLeaf(g, k, front, m.left ?? parts.blank.left, { fold: at, ...whole, size }, tall, FINE);
        }
        g.restore();
        return;
      }
      g.fillStyle = 'rgba(8, 4, 10, 0.4)';
      g.fillRect(C.x + 3, C.y + 4, C.w, C.h);
      g.drawImage(parts.open, C.x, C.y);
      if (m.kind === 'turn') {
        put(m.under, L.left.x, L.left.y);
        put(m.right, L.right.x, L.right.y);
        const k = inSteps(ease(t / BOOK_MS.turn));
        const at = m.on ? k : 1 - k;
        const size = Math.cos(Math.PI * at) >= 0 ? (tall ? L.right.h : L.right.w) : tall ? L.left.h : L.left.w;
        drawLeaf(g, at, m.front, m.back, { fold, ...pages2, size }, tall, FINE);
        return;
      }
      g.drawImage(picture.current!, L.pic.x, L.pic.y, PIC.w, PIC.h);
      pageGear(g, look, L, calm ? 0 : now / 1000);
    };
    const card = () => bossAtPlace(live.current.place);
    const now0 = performance.now();
    if (calm) arrived(now0, live.current.n);
    else if (!mode.current) {
      mode.current = { kind: 'come', from: now0, left: null };
      bookSound('book-open', 0.9);
    }
    let raf = 0;
    let last = -IDLE_MS;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const m = mode.current!;
      const t = now - m.from;
      if (m.kind === 'come') {
        m.left ??= live.current.ready || t > BOOK_MS.rise ? half(live.current.parts, live.current.L, 'left', true, first(live.current.place)) : null;
        if (t >= BOOK_MS.rise + BOOK_MS.open) arrived(now, live.current.n);
      } else if (m.kind === 'turn' && t >= BOOK_MS.turn) { setN(m.to); live.current = { ...live.current, n: m.to, place: pictureOf(m.to) }; arrived(now, m.to); }
      if (mode.current!.kind === 'still') {
        const c = card();
        const on = act.current !== null && c ? (now - act.current) / showMs(c) : 0;
        const come = ease((now - up.current) / BOOK_MS.parallax);
        if (now - last < IDLE_MS && !(on > 0 && on < 1) && come >= 1) return;
        last = now;
        paintPicture(picture.current!.getContext('2d')!, look, live.current.place, { t: calm ? 2 : (now - up.current) / 1000, come: calm ? 1 : 1 - (1 - come) ** 2, ...(on > 0 && on < 1 ? { act: on } : {}) });
      }
      paint(now);
      if (calm) cancelAnimationFrame(raf);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [parts, ready, calm ? n : 0]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => hush.current(), []);

  const turnTo = (to: number) => {
    hush.current();
    setSaid(false);
    setAll(to === LIST || !!chapters || seen.current.has(pages[to]!.id));
    if (calm) return setN(to);
    const on = to > n;
    // Forward the right page goes over, with the new picture on its back; backward the left one, with the old picture.
    const [old, next] = [half(parts, L, 'left', false, copy()), half(parts, L, 'left', false, first(pictureOf(to)))];
    const written = (k: number) => half(parts, L, 'right', false, null, look, wordsOf(k));
    mode.current = { kind: 'turn', from: performance.now(), on, to, front: written(on ? n : to), back: on ? next : old, under: on ? old : next, right: on ? half(parts, L, 'right', false) : written(n) };
    setStill(false);
    bookSound('book-leaf', 0.9);
  };
  /** Whoever is faster: what is on its way is there at once. */
  const hurry = (): boolean => {
    const m = mode.current;
    if (still || !m) return false;
    if (m.kind !== 'shut') m.from = -1e9;
    return true;
  };
  const shut = () => {
    if (mode.current?.kind === 'shut') return;
    hush.current();
    if (calm) return onDone();
    const left = half(parts, L, 'left', true, copy());
    mode.current = { kind: 'shut', from: performance.now(), left };
    setStill(false);
    bookSound('book-shut', 0.9);
    root.current?.classList.add('gone');
    setTimeout(onDone, BOOK_MS.shut + BOOK_MS.gone);
  };
  const next = () => {
    if (hurry() || !page) return;
    if (!all && !said) return setAll(true);
    seen.current.add(page.id);
    const to = n + 1;
    if (to >= pages.length) return chapters ? turnTo(LIST) : shut();
    if (pages[to]!.what !== page.what) onTold?.(page.what);
    turnTo(to);
  };
  const back = () => { if (hurry() || !page) return; if (n > 0) turnTo(n - 1); else if (chapters) turnTo(LIST); };
  /** At the top right, and Escape. */
  const leave = () => { if (chapters && page) { if (!hurry()) turnTo(LIST); } else shut(); };
  const spoken = () => {
    setSaid(true);
    const card = bossAtPlace(place);
    if (calm || chapters || act.current !== null || !card || !ready) return;
    act.current = performance.now();
    hush.current = cardSound(card);
  };

  // Enter and Space go on, unless another button of the book was chosen; so does a press anywhere.
  const press = () => { const at = document.activeElement; return !page || (at instanceof HTMLButtonElement && root.current?.contains(at) && !at.matches('.primary')) ? false : next(); };
  useKeys({
    Escape: leave, Enter: press, Space: press,
    ...(page ? { ArrowRight: next, ArrowLeft: back } : onArrows((a) => {
      const at = document.activeElement;
      const list = [...root.current!.querySelectorAll<HTMLElement>('button')];
      choose(at instanceof HTMLElement && list.includes(at) ? nearest(at, list, a) : list.find((b) => b.matches('.book-part')));
    })),
  }, { cover: true });
  const main = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLOListElement>(null);
  /** Back on the list the chapter you came from is chosen. */
  const from = useRef(chapters ? chapters.length - 1 : 0);
  useEffect(() => { if (page) main.current?.focus({ preventScroll: true }); else (list.current?.children[from.current]?.firstElementChild as HTMLElement | null)?.focus(); }, [!page]); // eslint-disable-line react-hooks/exhaustive-deps

  // One size of letters for the whole book: the largest in which its longest piece has room.
  const words = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(20);
  useLayoutEffect(() => {
    const room = words.current!.querySelector<HTMLElement>('.book-room');
    if (!room) return;
    const probe = room.cloneNode(false) as HTMLElement;
    probe.innerHTML = '<h2>The Lawyer’s Office</h2><p class="tale"></p>';
    Object.assign(probe.style, { position: 'absolute', visibility: 'hidden', height: 'auto', width: `${room.clientWidth}px`, flex: 'none' });
    probe.querySelector('p')!.textContent = taleTexts(taleNow()).map(([, x]) => x).sort((a, b) => b.length - a.length)[0]!;
    room.parentElement!.append(probe);
    let px = 30;
    for (; px > 14; px--) { probe.style.fontSize = `${px}px`; if (probe.scrollHeight + px * 0.6 <= room.clientHeight) break; }
    probe.remove();
    setSize(px);
  }, [L, look, !page]); // eslint-disable-line react-hooks/exhaustive-deps

  const at = (b: { x: number; y: number; w: number; h: number }): CSSProperties => ({ left: b.x * L.z, top: b.y * L.z, width: b.w * L.z, height: b.h * L.z });
  const click = (e: MouseEvent) => { if (page && !(e.target as Element).closest('button')) next(); };
  return createPortal(
    <div className={`book ${L.tall ? 'tall' : ''} ${still ? '' : 'moving'} ${page ? '' : 'at-list'}`} data-page={page?.id ?? 'list'} ref={root} role="dialog" aria-modal="true" aria-label={chapters ? 'The tale so far' : 'The tale'} onClick={click}>
      <canvas ref={canvas} width={L.W * FINE} height={L.H * FINE} style={{ width: L.W * L.z, height: L.H * L.z }} aria-hidden="true" />
      <div className="book-words" ref={words} style={at(L.words)}>
        {page ? (
          <>
            <div className="book-room" style={{ fontSize: size }}>
              <div aria-live="polite"><h2>{page.title}</h2><p className="tale"><Spoken key={`${page.id}${still}`} text={page.text} all={all && still} wait={still ? 140 : 1e9} onSaid={spoken} /></p></div>
            </div>
            <div className="book-foot">
              {(n > 0 || chapters) && <button className="ghost" onClick={back}>{n > 0 ? 'Back' : 'Contents'}</button>}
              {pages.length > 1 && <span className="book-count">{n + 1} of {pages.length}</span>}
              <button className="primary" ref={main} onClick={next}>{n < pages.length - 1 ? 'Go on' : last}</button>
            </div>
          </>
        ) : (
          <>
            <h2 className="book-title">The tale so far</h2>
            <ol className="book-list" ref={list}>
              {(chapters ?? []).map((c, i) => (
                <li key={c.id}><button className="book-part" onClick={() => { from.current = i; if (!hurry()) turnTo(pages.findIndex((p) => p.what === c.id)); }}>
                  <SmallPicture look={look} id={c.place} w={52} h={40} /><span><b>{c.title}</b>{c.who && <small>{c.who}</small>}</span>
                </button></li>
              ))}
            </ol>
          </>
        )}
      </div>
      <button className="book-skip" onClick={leave}>{!chapters ? 'Skip' : page ? 'Contents' : 'Close'}</button>
    </div>,
    document.body,
  );
}

// ---- the shelf ----------------------------------------------------------------------------------
const BOOKS = Object.keys(LOOKS) as LookId[];
function Cover({ look, w, h, z }: { look: LookId; w: number; h: number; z: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current!.getContext('2d') as G;
    const c = paintCover(look, w, h);
    const paint = (t: number) => { g.clearRect(0, 0, w, h); g.drawImage(c, 0, 0); coverGears(g, look, 0, 0, w, h, t); };
    paint(0);
    if (look !== 'clockwork' || reducedMotion()) return;
    const every = setInterval(() => paint(performance.now() / 1000), 1000 / 6);
    return () => clearInterval(every);
  }, [look, w, h]);
  return <canvas ref={ref} width={w} height={h} style={{ width: w * z, height: h * z }} />;
}

/** Two books, one for each look. Whoever opens one puts that look on. `again`: not for the first time; `anew`: the old story is gone (D-206). */
export function Shelf({ again = false, anew = false, onOpen, onBack }: { again?: boolean; anew?: boolean; onOpen: (look: LookId) => void; onBack: () => void }) {
  useMusic('story');
  const { z, W, H } = useLayout();
  useOver();
  useEffect(() => { root.current!.querySelector<HTMLElement>('.shelf-book.worn')?.focus({ preventScroll: true }); }, []);
  const root = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const [taken, setTaken] = useState<LookId | null>(null);
  /** A book is on its way: until it is open nothing leads back any more, or it would open over the home page. */
  const taking = useRef(false);
  const back = () => { if (!taking.current) onBack(); };
  const [lost, setLost] = useState(false);
  const wide = W * z >= 640;
  /** Below the board: a name and a line. */
  const label = wide ? (H * z < 420 ? 72 : 100) : W * z < 360 ? 150 : 128;
  const [free, setFree] = useState(0);
  useLayoutEffect(() => { setFree(window.innerHeight - label - Math.ceil(head.current!.getBoundingClientRect().bottom)); }, [z, W, H, label, lost]);
  const h = Math.max(36, Math.min(100, Math.floor((free - 26) / z)));
  const w = Math.min(Math.round(h * 0.78), Math.floor(W / 2) - 12);
  /** Where there is a lot of room the shelf hangs higher. */
  const up = Math.max(0, Math.round((free - 40 - h * z) * 0.4));
  const board = H - Math.round((label + up) / z);
  const ground = useRef<HTMLCanvasElement>(null);
  useEffect(() => { ground.current!.getContext('2d')!.drawImage(paintShelf(W, H, board), 0, 0); }, [W, H, board]);
  const take = (look: LookId) => {
    if (taking.current) return;
    taking.current = true;
    setTaken(look);
    setLost(false);
    bookSound('book-out', 0.9);
    // While it is taken out the look is loaded, if it isn't there yet, and its pictures after it.
    const time = new Promise<void>((done) => setTimeout(done, reducedMotion() ? 0 : BOOK_MS.taken));
    Promise.all([setLook(look), time]).then(() => { void loadPlaces(look).catch(() => {}); onOpen(look); }, () => { taking.current = false; setTaken(null); setLost(true); });
  };
  useKeys({ Escape: back, ...onArrows((a) => {
    const all = [...root.current!.querySelectorAll<HTMLElement>('button')];
    const at = document.activeElement;
    choose(at instanceof HTMLElement && all.includes(at) ? nearest(at, all, a) : all.find((b) => b.matches('.shelf-book')));
  }) }, { cover: true });
  return createPortal(
    <div className={`shelf ${taken ? 'taking' : ''}`} ref={root} role="dialog" aria-modal="true" aria-label={again ? SHELF.again : SHELF.title}>
      <canvas ref={ground} width={W} height={H} style={{ width: W * z, height: H * z }} aria-hidden="true" />
      <div className="shelf-head" ref={head}>
        <PageHead title={again ? SHELF.again : SHELF.title} onBack={back} />
        <p>{SHELF.about}</p>
        {anew && <p className="shelf-anew">{SHELF.anew}</p>}
        {lost && <p className="error" role="alert">{SHELF.lost}</p>}
      </div>
      <div className="shelf-books">
        {BOOKS.map((look) => (
          <button key={look} className={`shelf-book ${taken === look ? 'taken' : ''} ${look === chosenLook() ? 'worn' : ''}`} onClick={() => take(look)} style={{ '--label': `${label + up}px`, '--book-w': `${w * z}px` } as CSSProperties}>
            <span className="shelf-cover" aria-hidden="true"><Cover look={look} w={w} h={h} z={z} /></span>
            <span className="shelf-label"><b>{LOOKS[look].name}</b><small>{SHELF.lines[look]}</small></span>
          </button>
        ))}
      </div>
    </div>,
    document.body,
  );
}
