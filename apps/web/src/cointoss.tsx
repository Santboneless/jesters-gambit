// The stage the coin is tossed on (D-161). It is one and the same for a draw and for Double or Nothing (D-182), and lies over
// the table: the coin in the middle, what each side would bring beside it, and a heart that beats. The only difference: in a
// draw somebody calls crown or cap, and in Double or Nothing the crown is always yours. How the coin moves is coin.ts. How it
// falls was decided before it is tossed, by the engine: skipping the show, or loading the page again in the middle of it,
// changes nothing.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { CoinSide, Toss } from '@wizard/game-engine';
import './cointoss.css';
import { COIN } from './art/coin.ts';
import { wornMetal } from './art/cover.ts';
import { reducedMotion, useTimers } from './art/motion.ts';
import { Thing } from './art/thing.tsx';
import { FALLEN, HANGS, HOP_MS, LANDS, TOP, clicks, drawCoin, sideAt, sides, tablePixels } from './coin.ts';
import type { Fall } from './coin.ts';
import { duckMusic, play } from './fx/audio.ts';
import { big } from './numbers.ts';
import { bidSound, coinSound } from './fx/synth.ts';
import { choose, onArrows, ready, useKeys } from './keys.ts';

export const SIDE_NAME: Record<CoinSide, string> = { crown: 'Crown', cap: 'Cap' };

const pictures = new Map<string, string>();
function picture(side: CoinSide): string {
  const which = `${side} ${wornMetal()?.[2] ?? ''}`;
  let url = pictures.get(which);
  if (!url) {
    const c = Object.assign(document.createElement('canvas'), { width: COIN, height: COIN });
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(sides()[side]), COIN, COIN), 0, 0);
    pictures.set(which, (url = c.toDataURL()));
  }
  return url;
}
/** One side of the coin, lying there. */
export const CoinFace = ({ side }: { side: CoinSide }) => <img className="coin-face" src={picture(side)} alt="" draggable={false} />;

let top = '';
function tableTop(): string {
  if (!top) {
    const c = Object.assign(document.createElement('canvas'), { width: TOP.w, height: TOP.h });
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(tablePixels()), TOP.w, TOP.h), 0, 0);
    top = c.toDataURL();
  }
  return top;
}

// ---- the coin ----------------------------------------------------------------------------------------
/** The picture it flies in, in its own large pixels: room above for the flight, and a little below for dust. */
const W = 132;
const H = 168;
const GROUND = H - 12;
type Speck = { x: number; y: number; vx: number; vy: number; from: number; life: number; size: number; colour: string };
/** Dust from the table, or sparks. The same specks every time: nothing here has to be random. */
const specks = (n: number, from: number, up: number, wide: number, colours: readonly string[]): Speck[] => Array.from({ length: n }, (_, i) => {
  const r = (k: number) => (Math.sin((i + 1) * 12.9898 * k) * 43758.5453) % 1;
  const side = i % 2 ? 1 : -1;
  return { x: side * (3 + 5 * Math.abs(r(1))), y: 0, vx: side * wide * (0.35 + 0.65 * Math.abs(r(2))), vy: -up * (0.3 + 0.7 * Math.abs(r(3))), from, life: 340 + 300 * Math.abs(r(4)), size: 1 + Math.floor(3 * Math.abs(r(5))), colour: colours[i % colours.length]! };
});
const DUST = ['#8b8077', '#c8bb9b', '#5b4a4e'] as const;
const GOLD = ['#fff2b0', '#f8d050', '#dc9b2a'] as const;
/** Without animations the coin only waits this long before it shows how it fell. */
const STILL_MS = 700;

/**
 * The coin itself. It waits, turning slowly, until there is a `fall`; `id` says which toss this is. `onSide`: which side
 * is up while it hardly turns any more; `onBeat`: a heartbeat; `onFell`: it lies.
 */
function Coin({ fall, id, skip, onSide, onBeat, onLand, onFell }: {
  fall: Fall | null; id: string | number; skip: boolean;
  onSide?: (s: CoinSide | null) => void; onBeat?: (hard: boolean) => void; onLand?: () => void; onFell: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const now = useRef({ skip, onSide, onBeat, onLand, onFell });
  now.current = { skip, onSide, onBeat, onLand, onFell };
  /** How far it was turned when it was tossed. */
  const waited = useRef(0);
  /** Draws at once, without waiting for the browser's next picture. */
  const atOnce = useRef<(() => void) | null>(null);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g) return;
    const img = g.createImageData(W, H);
    const still = reducedMotion();
    const begin = performance.now();
    const f = fall && { ...fall, from: waited.current % (2 * Math.PI) };
    const [lands, hangs, fell] = f ? [LANDS, HANGS, FALLEN] : [0, 0, 0];
    const dust = f ? [...specks(14, lands, 34, 58, DUST), ...specks(6, lands + HOP_MS, 16, 30, DUST), ...specks(18, fell, 74, 96, GOLD), ...specks(12, fell, 22, 84, DUST)] : [];

    // What happens at which moment. It is gone through with the clock, so a skipped show leaves no sounds behind.
    const plan: [at: number, what: () => void][] = [];
    let ended = false;
    const end = () => { if (!ended) { ended = true; coinSound('coin-fell'); now.current.onSide?.(f!.result); now.current.onFell(); } };
    if (f && !still) {
      duckMusic(0.15, fell / 1000 + 0.4);
      plan.push([130, () => coinSound('coin-up')], [lands, () => { coinSound('coin-land'); now.current.onLand?.(); }], [lands + HOP_MS, () => coinSound('coin-land', 0.4)]);
      for (const at of clicks()) plan.push([at, () => coinSound('coin-click', 0.35 + (0.65 * (at - lands)) / (hangs - lands))]);
      // A heart that beats faster and faster, and stands still when the coin does.
      for (let at = 40, wait = 620; at < hangs - 120; at += wait, wait = Math.max(400, wait * 0.9)) { const hard = at > lands; plan.push([at, () => { bidSound('heart', hard ? 1 : 0.75); now.current.onBeat?.(hard); }]); }
      plan.push([hangs, () => coinSound('coin-hang')]);
      plan.sort((a, b) => a[0] - b[0]);
    }

    let frame = 0;
    let shown: CoinSide | null = null;
    const draw = (t: number) => {
      drawCoin(img, W / 2, GROUND, f, t);
      g.clearRect(0, 0, W, H);
      const high = f ? Math.max(0, GROUND - lowest(img)) : 0;
      g.fillStyle = `rgba(0, 0, 0, ${0.42 / (1 + high / 22)})`;
      const wide = 24 / (1 + high / 60);
      for (let y = -3; y <= 3; y++) { const half = Math.round(wide * Math.sqrt(1 - (y / 3.6) ** 2)); g.fillRect(W / 2 - half, GROUND + y + 1, 2 * half, 1); }
      layer.putImageData(img, 0, 0);
      g.drawImage(layer.canvas, 0, 0);
      for (const s of dust) {
        const k = (t - s.from) / s.life;
        if (k <= 0 || k >= 1) continue;
        const sec = (t - s.from) / 1000;
        g.globalAlpha = 1 - k;
        g.fillStyle = s.colour;
        g.fillRect(Math.round(W / 2 + s.x + s.vx * sec * (1 - 0.4 * k)), Math.round(Math.min(GROUND + 2, GROUND + s.vy * sec + 150 * sec * sec)), s.size, s.size);
      }
      g.globalAlpha = 1;
    };
    const step = () => {
      const t = performance.now() - begin;
      if (!f) waited.current = t / 1100;
      const at = f && now.current.skip && !ended ? fell : t;
      while (plan.length && plan[0]![0] <= at) { const [, what] = plan.shift()!; if (!now.current.skip) what(); }
      if (f && !ended) {
        const side = sideAt(f, at);
        if (side !== shown) { shown = side; now.current.onSide?.(side); }
        if (at >= fell) { late = t - fell; end(); }
      }
      draw(f ? (ended ? t - late : t) : t);
      frame = requestAnimationFrame(step);
    };
    /** So much later than planned it lay there; less than nothing if it was skipped. The knock and the sparks begin then. */
    let late = 0;
    const layer = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d')!;
    // A window in the background draws nothing; the coin falls there all the same.
    const sure = f ? setTimeout(end, still ? STILL_MS : fell + 700) : null;
    if (still) {
      draw(0);
      if (f) setTimeout(() => { if (ref.current) draw(fell + 2000); }, STILL_MS);
    } else {
      step();
      atOnce.current = () => { cancelAnimationFrame(frame); step(); };
    }
    return () => { atOnce.current = null; cancelAnimationFrame(frame); if (sure !== null) clearTimeout(sure); };
  }, [id, !fall]); // eslint-disable-line react-hooks/exhaustive-deps
  // A click ends the show at once, also where a slow computer has not drawn anything for half a second.
  useEffect(() => { if (skip) atOnce.current?.(); }, [skip]);
  return <canvas ref={ref} width={W} height={H} aria-hidden="true" />;
}
/** The lowest row with something of the coin in it. */
function lowest(img: ImageData): number {
  const { data } = img;
  for (let i = data.length - 1; i > 0; i -= 4) if (data[i]! > 120) return Math.floor(i / 4 / W) + 1;
  return GROUND;
}

/** Coin and stage grow with the room there is: how large one of the coin's pixels is. */
function useCoinSize(stage: { current: HTMLElement | null }) {
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const size = () => {
      const dpr = window.devicePixelRatio || 1;
      const px = Math.min(el.clientHeight * 0.33, el.clientWidth * 0.27) / COIN;
      el.style.setProperty('--px', `${Math.max(1, Math.round(Math.min(5, px) * dpr) / dpr)}px`);
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(el);
    return () => ro.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

/** The second click of a double click on the button that tossed it comes within this time, and doesn't end the show. */
const TWICE_MS = 350;
/** Space, Enter or a click: the show is over. */
function useSkip(on: boolean): [boolean, (click?: { timeStamp: number }) => void] {
  const [skip, setSkip] = useState(false);
  const since = useRef(0);
  useLayoutEffect(() => { if (on) since.current = performance.now(); else setSkip(false); }, [on]);
  // When it was clicked, not when the page got to it: a slow computer still draws the stage when the second click comes.
  const end = (click?: { timeStamp: number }) => { if (on && (click?.timeStamp ?? performance.now()) - since.current >= TWICE_MS) setSkip(true); };
  useKeys({ Space: () => end(), Enter: () => end() }, { on });
  return [skip && on, end];
}

// ---- the stage ---------------------------------------------------------------------------------------
/** How long it is there to see how it fell. */
const FELL_MS = 1600;
/** What stands on one side of the coin. `face`: nobody has called it yet without one. */
type Beside = { face: CoinSide | null; is: ReactNode };
function Stage({ kind, label, id, title, fell: after, fall, left, right, news, aloud = false, onDone, children }: {
  kind: 'draw' | 'bet'; label: string;
  /** Which toss this is. */
  id: number; title: string;
  /** What it says when the coin lies, and whether that is good for you. */
  fell: { title: string; tone: 'good' | 'bad' | '' };
  fall: Fall | null; left: Beside; right: Beside; news: (fell: boolean) => ReactNode;
  /** The words are read out from here (a draw has the narrator for that). */
  aloud?: boolean;
  onDone: () => void; children: ReactNode;
}) {
  const stage = useRef<HTMLElement>(null);
  const dread = useRef<HTMLSpanElement>(null);
  useCoinSize(stage);
  const later = useTimers();
  const [side, setSide] = useState<CoinSide | null>(null);
  const [fell, setFell] = useState(false);
  useLayoutEffect(() => { setFell(false); setSide(null); }, [id, !fall]);
  const [skip, onSkip] = useSkip(!!fall && !fell);
  const near = !fall || !side ? null : side === left.face ? 'left' : 'right';
  const beat = (hard: boolean) => {
    dread.current?.animate([{ opacity: 0.25 }, { opacity: hard ? 1 : 0.6, offset: 0.2 }, { opacity: 0.25 }], { duration: 400, easing: 'ease-out' });
    stage.current?.querySelector('.coin-row')?.animate([{ transform: 'none' }, { transform: `scale(${hard ? 1.018 : 1.01})`, offset: 0.2 }, { transform: 'none' }], { duration: 380 });
  };
  const land = () => !reducedMotion() && stage.current?.animate([0, 5, -4, 2, 0].map((y) => ({ transform: `translateY(${y}px)` })), { duration: 260 });
  // Before the toss: a slow heart.
  useEffect(() => {
    if (fall || reducedMotion()) return;
    const tick = () => { bidSound('heart', 0.6); beat(false); };
    const first = setTimeout(tick, 350);
    const t = setInterval(tick, 1250);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [!fall]); // eslint-disable-line react-hooks/exhaustive-deps
  const half = (me: 'left' | 'right', { face, is }: Beside) => (
    <div className={`coin-half ${me} ${near === me ? (fell ? 'won' : 'near') : near && fell ? 'lost' : ''}`}>
      {is}
      <span className="coin-side" data-side={face ?? ''}>{face ? <><CoinFace side={face} /><b>{SIDE_NAME[face]}</b></> : <i>?</i>}</span>
    </div>
  );
  return (
    <section className={`coin-stage ${kind} ${fall ? (fell ? `fell ${after.tone}` : 'tossed') : 'waits'}`} ref={stage} aria-label={label} {...(kind === 'bet' ? { role: 'dialog' } : {})} onClick={onSkip}>
      <span className="coin-dread" ref={dread} aria-hidden="true" />
      <h3 className="coin-title">{fell ? after.title : title}</h3>
      <div className="coin-row">
        {half('left', left)}
        <div className="coin-air"><img className="coin-table" src={tableTop()} alt="" draggable={false} />
          <Coin fall={fall} id={id} skip={skip} onSide={setSide} onBeat={beat} onLand={land}
            onFell={() => {
              setFell(true);
              if (after.tone === 'good') { play('coins', { delay: 60 }); play('round-good', { delay: 160 }); } else if (after.tone === 'bad') { play('round-bad', { delay: 160 }); land(); } else play('chip', { delay: 120 });
              later(onDone, reducedMotion() ? FELL_MS + 300 : FELL_MS);
            }} />
        </div>
        {half('right', right)}
      </div>
      <p className="coin-news" {...(aloud ? { role: 'status' } : { 'aria-hidden': true })}>{news(fell)}</p>
      <div className="row center coin-calls" role="group" aria-label={kind === 'draw' ? 'Call the coin' : 'Double or nothing?'}>{children}</div>
    </section>
  );
}

// ---- a draw -------------------------------------------------------------------------------------------
/** The scores of the last round can be read this long before the coin comes. */
const SCORES_MS = 1500;

/**
 * Which tosses this table has seen. The game may already be further: what comes after a toss waits until the coin lies.
 * `ready`: the last trick is off the table. `null`: there is no coin to toss, or it is all over.
 */
export function useTosses(duel: { tosses: readonly Toss[]; winner: string | null } | null, ready: boolean): { at: number; open: boolean; next: () => void } | null {
  // What was tossed before the page was opened isn't shown again.
  const [seen, setSeen] = useState(duel?.tosses.length ?? 0);
  const [open, setOpen] = useState(false);
  const on = duel !== null && (duel.winner === null || seen < duel.tosses.length);
  useEffect(() => {
    if (!duel) { setSeen(0); setOpen(false); }
  }, [!duel]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!on || !ready || open) return;
    const t = setTimeout(() => setOpen(true), SCORES_MS);
    return () => clearTimeout(t);
  }, [on, ready, open]);
  return on ? { at: seen, open: open && ready, next: () => setSeen((n) => n + 1) } : null;
}

/** `team`: only where more than two teams toss for it, so that everybody sees who belongs together. */
export type Half = readonly { id: string; name: string; team?: { name: string; colour: string } }[];
const isYou = (p: Half[number]) => p.name === 'You';
const many = (half: Half) => half.length > 1 || half.some(isYou);
/** "You, Ana and Ben": you come first, and also when there are too many to name them all. */
function together(half: Half): string {
  const all = [...half.filter(isYou), ...half.filter((p) => !isYou(p))].map((p) => p.name);
  if (all.length > 3) return all[0] === 'You' ? `You and ${all.length - 1} others` : `${all.length} players`;
  return all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`;
}
/** `toss`: the one that is in the air or has just come down. Without it somebody has to call. */
export function CoinDraw({ id, title, callers, others, toss, caller, byBot = false, last, what, pictures, prompt, onCall, locked, onDone, children }: {
  id: number; title: string; callers: Half; others: Half; toss: Toss | null; caller: string;
  /** A battle: the face of the boss. */
  pictures?: string | undefined;
  /** You would call, but a bot has your seat. */
  byBot?: boolean;
  /** This toss decided it. */
  last: boolean;
  /** What they win. */
  what: string;
  /** You (or whoever has the device) may call now. */
  prompt: string | null;
  onCall: (side: CoinSide) => void; locked: boolean; onDone: () => void;
  children?: ReactNode;
}) {
  const other: CoinSide | null = toss && (toss.call === 'crown' ? 'cap' : 'crown');
  const [won, lost] = toss && toss.result === toss.call ? [callers, others] : [others, callers];
  const news = (fell: boolean) => (!toss ? (prompt ?? `${byBot ? 'A bot' : caller} calls the coin${byBot ? ' for you' : ''}…`)
    : !fell ? `${byBot ? 'A bot calls for you' : `${caller} ${caller === 'You' ? 'call' : 'calls'}`}: ${SIDE_NAME[toss.call]}!`
    : last ? `${SIDE_NAME[toss.result]}! ${together(won)} ${many(won) ? 'win' : 'wins'} the ${what}.` : `${SIDE_NAME[toss.result]}! ${together(lost)} ${many(lost) ? 'are' : 'is'} out.`);
  const half = (people: Half, face: CoinSide | null): Beside => ({
    face,
    is: <>
      {pictures && people[0] && <Portrait src={isYou(people[0]) ? null : pictures} />}
      <ul className={people.length > 3 ? 'many' : ''}>{people.map((p) => <li key={p.id}>{p.team && <span className="coin-team" style={{ background: p.team.colour }}><span className="sr-only">Team </span>{p.team.name}</span>}{p.name}</li>)}</ul>
    </>,
  });
  return (
    <Stage kind="draw" label="Coin toss" id={toss ? id : -1 - id} title={title} left={half(callers, toss?.call ?? null)} right={half(others, other)}
      fall={toss && { result: toss.result, way: (callers.length * 7 + id * 3 + title.length) % 4 }}
      fell={{ title: toss ? `${SIDE_NAME[toss.result]}!` : '', tone: lost.some(isYou) ? 'bad' : last && won.some(isYou) ? 'good' : '' }}
      news={news} onDone={onDone}>
      {!toss && prompt && (['crown', 'cap'] as const).map((s) => (
        <button key={s} data-side={s} disabled={locked} onClick={() => onCall(s)}><CoinFace side={s} />{SIDE_NAME[s]}</button>
      ))}
      {!toss && children}
    </Stage>
  );
}
/** You (a heart, without a picture) or the boss you fight. */
const Portrait = ({ src }: { src: string | null }) => <span className="coin-who">{src ? <img src={src} alt="" draggable={false} /> : <Thing id="heart" />}</span>;

// ---- Double or Nothing -----------------------------------------------------------------------------------
/**
 * All or nothing: first what is at stake, then the coin. `fall` comes as soon as it has been tossed. `after`: the life
 * that is left with nothing, as it is, and with the double.
 */
export function CoinBet({ hurt, after, face, boss, giveUp, candle, fall, onToss, onKeep, onDone }: {
  hurt: number; after: { nothing: number; keep: number; double: number }; face: string; boss: string;
  /** Without the coin it is over. */
  giveUp: boolean;
  /** One is left to burn when your life runs out: it isn't the end. */
  candle: boolean;
  fall: 'double' | 'nothing' | null; onToss: () => void; onKeep: () => void; onDone: () => void;
}) {
  const here = useRef<HTMLSpanElement>(null);
  const good = fall === 'nothing';
  const buttons = () => [...(here.current?.closest('.coin-stage')?.querySelectorAll<HTMLButtonElement>('.coin-calls button') ?? [])].filter(ready);
  // It takes the keys as a dialog does, and gives them back to what comes next in the results.
  useKeys({
    ...onArrows(() => { const all = buttons(); if (!all.length) return false; choose(all[(all.indexOf(document.activeElement as HTMLButtonElement) + 1) % all.length]!); }),
    Escape: () => { if (!fall) onKeep(); }, Start: () => { if (!fall) onKeep(); },
  }, { cover: true });
  useEffect(() => {
    const table = here.current?.closest('.table');
    buttons()[0]?.focus({ preventScroll: true });
    return () => { setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) table?.querySelector<HTMLElement>('.overlay-foot button:not(.danger)')?.focus({ preventScroll: true }); }); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const life = (n: number) => (n > 0 ? <><b>{big(n)}</b> life left</> : <b>{candle ? 'A candle burns down' : 'The end of your road'}</b>);
  return (
    <Stage kind="bet" label="Double or nothing" id={fall ? 1 : 0} title="Double or nothing" aloud
      left={{ face: 'crown', is: <><Portrait src={null} /><b className="bet-sum good">0</b><span className="bet-life">{life(after.nothing)}</span></> }}
      right={{ face: 'cap', is: <><Portrait src={face} /><b className="bet-sum bad">−{big(2 * hurt)}</b><span className="bet-life">{life(after.double)}</span></> }}
      fall={fall && { result: good ? 'crown' : 'cap', way: (hurt * 7 + after.keep * 3) % 4 }}
      fell={{ title: good ? 'Nothing!' : 'Double!', tone: good ? 'good' : 'bad' }} onDone={onDone}
      news={(fell) => (!fall ? <>{boss} has hit you for <b>{big(hurt)}</b>. The crown is yours: dare to toss?</> : !fell ? 'Crown: nothing. Cap: double.' : good ? 'The coin is on your side.' : 'The coin has no heart.')}>
      <span ref={here} hidden />
      {!fall && <button className="primary" onClick={() => { play('select'); onToss(); }}>Toss the coin</button>}
      {!fall && <button className={giveUp ? 'danger' : ''} onClick={onKeep}>{giveUp ? 'Not yet' : `Keep the −${big(hurt)}`}</button>}
    </Stage>
  );
}
