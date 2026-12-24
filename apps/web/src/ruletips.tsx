// Rules at hand while you play (D-076): hover, focus or tap a chip and its rules open next to it. The full, illustrated
// rules stay in "How to play" (rules.tsx); here is only what you need to know now.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { PlayerView, WildRule } from '@wizard/game-engine';
import { say } from './art/theme.ts';
import { useKeys } from './keys.ts';

/** One rule in a pop-up: a title and short points. */
export type RuleTip = { title: string; points: readonly ReactNode[] };

const WHEEL_RULES: Record<WildRule, RuleTip> = {
  halfBlind: { title: 'Half-blind bidding', points: ['While you bid, half your cards (at most 3) are face down for you. The other players see them.', "You see the cards they can't see, under their seats.", 'When the last bid is in, all cards turn over.'] },
  sideBets: { title: 'Side bets', points: ["With your bid you may bet on how many tricks one other player wins, or choose \"No bet\".", 'Right: +10 points. Wrong: −10.', 'The bets stay secret until the round ends.'] },
  doubleEdge: { title: 'Double-edged sword', points: ["From round 3, after the bids, each player may change one other player's bid or decline. The last bidder goes first.", 'Your own bid then moves twice as far, in the same direction: +1 for them is +2 for you.'] },
  chaos: { title: 'Absolute chaos', points: ['After the bids every hand passes to the left, and its bid goes with it: you play your right neighbour\'s cards.', 'Bid hit exactly: the bidder and the player holding the cards both get 20 + 10 per trick.', 'Too few tricks: the bidder loses 10 for each. Too many: the holder loses 10 for each.'] },
  doublePoints: { title: 'Double points', points: ['Every point won or lost in this round counts twice.'] },
};
const TEAMS_TIP: RuleTip = { title: 'Teams', points: ['Your partner sits opposite you. Everyone bids and plays alone.', 'At the end the scores of both partners are added; the best team wins.'] };
const NO_SUM_TIP: RuleTip = { title: "Bids can't add up", points: ['The last player to bid may not make all bids add up to the number of cards, so somebody always misses.'] };
const WHEEL_TIP: RuleTip = { title: "The Jester's wheel", points: ['Round 1 is plain. From round 2 every round has one special rule, drawn when the cards are dealt.', 'It can be half-blind bidding, side bets, the double-edged sword (from round 3), chaos, or double points.'] };

/** The normal game in a few lines, as this table plays it. */
function basics(view: PlayerView): RuleTip[] {
  const c = view.config;
  return [
    { title: 'Points', points: ['Bid how many tricks you will win.', <>Exactly right: <b className="pos">20 + 10 per trick</b>. Wrong: <b className="neg">−10 per trick</b> you were off.</>] },
    { title: 'Playing a card', points: [
      'Follow the colour that was led if you can. Wizards and Jesters are always allowed.',
      ...(c.mayTrumpInsteadOfFollowing ? ['You may also play trump, even if you could follow.'] : []),
      'If you have neither, play anything.',
      c.colourAfterWizardLead ? 'If a Wizard or Jester opens the trick, the first coloured card after it is the one to follow.' : 'If a Wizard opens the trick, everyone may play any card.',
    ] },
    { title: 'Who wins the trick', points: [
      'The first Wizard. Without a Wizard the highest trump, then the highest card of the colour that was led. Jesters lose.',
      view.trump.eachTrickLead ? "No fixed trump this round: in every trick the colour that was led is the one to beat." : 'The trump of this round is at the top of the screen.',
    ] },
  ];
}

export type Badge = { label: string; tips: readonly RuleTip[] };

/** The special rules of this table, as chips for the top bar. The wheel's rule of the round comes first and isn't listed twice. */
export function ruleBadges(view: PlayerView): Badge[] {
  const m = view.config.modifiers;
  const on = (r: 'halfBlind' | 'sideBets' | 'doubleEdge' | 'chaos') => view.wild !== r && !!m?.[r];
  const names = { halfBlind: 'Half-blind', sideBets: 'Side bets', doubleEdge: 'Sword', chaos: 'Chaos', doublePoints: 'Double points' };
  return [
    ...(m?.wild ? [{ label: view.wild ? `Wheel: ${names[view.wild]}` : "Jester's wheel", tips: view.wild ? [WHEEL_RULES[view.wild], WHEEL_TIP] : [WHEEL_TIP] }] : []),
    ...(on('chaos') ? [{ label: 'Chaos', tips: [WHEEL_RULES.chaos] }] : []),
    ...(on('doubleEdge') ? [{ label: 'Double edge', tips: [WHEEL_RULES.doubleEdge] }] : []),
    ...(on('sideBets') ? [{ label: 'Side bets', tips: [WHEEL_RULES.sideBets] }] : []),
    ...(m?.teams ? [{ label: 'Teams', tips: [TEAMS_TIP] }] : []),
    ...(on('halfBlind') ? [{ label: 'Half-blind', tips: [WHEEL_RULES.halfBlind] }] : []),
  ];
}

/** Everything that applies at this table now: `first` (a boss's rules), the special rules, then the normal game. */
export function rulesInPlay(view: PlayerView, first: readonly RuleTip[] = []): RuleTip[] {
  const noSum = view.config.forbidBidSumEqualsHandSize && !first.length ? [NO_SUM_TIP] : [];
  return [...first, ...ruleBadges(view).flatMap((b) => b.tips), ...noSum, ...basics(view)];
}

export function TipList({ tips }: { tips: readonly RuleTip[] }) {
  return (
    <>
      {tips.map((t) => (
        <section key={t.title} className="tip-rule">
          <h3>{t.title}</h3>
          <ul>{t.points.map((p, i) => <li key={i}>{typeof p === 'string' ? say(p) : p}</li>)}</ul>
        </section>
      ))}
    </>
  );
}

/**
 * Whether the mouse really moved with the last pointermove: browsers also send one when the page changes under a mouse at
 * rest. Compared by hand, because movementX was always 0 in the WebKit of the browser tests (D-113).
 */
let mouse: { x: number; y: number } | null = null;
let mouseMoved = false;
window.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  mouseMoved = !!mouse && (mouse.x !== e.clientX || mouse.y !== e.clientY);
  mouse = { x: e.clientX, y: e.clientY };
}, { capture: true, passive: true });

/**
 * A chip whose rules open next to it: while the mouse is over it, or until the next click elsewhere once it was clicked
 * or tapped. `onPin`: it was opened (or closed) with a click; solo games pause meanwhile.
 */
export function Tip({ className, label, title, children, tips, wide, onPin }: {
  className: string;
  title?: string;
  /** For screen readers, when the chip isn't text. */
  label?: string;
  children: ReactNode;
  tips: readonly RuleTip[];
  wide?: boolean;
  onPin?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState<'hover' | 'pinned' | null>(null);
  const chip = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const id = useId();
  const pinned = open === 'pinned';
  const pin = useRef(onPin);
  pin.current = onPin;

  const hover = (on: boolean) => (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(timer.current);
    // A moment to move the mouse from the chip into its pop-up.
    timer.current = window.setTimeout(() => setOpen((o) => (o === 'pinned' ? o : on ? 'hover' : null)), on ? 120 : 160);
  };
  /** Only a mouse that moves opens it: a table that appears under a mouse at rest (after "Try it", "Start") doesn't. */
  const moves = useRef(false);
  const enter = hover(true);
  const move = (e: React.PointerEvent) => {
    if (moves.current || !mouseMoved) return;
    moves.current = true;
    enter(e);
  };
  const leave = (e: React.PointerEvent) => { moves.current = false; hover(false)(e); };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!pinned) return;
    pin.current?.(true);
    return () => pin.current?.(false);
  }, [pinned]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!chip.current?.contains(e.target as Node) && !pop.current?.contains(e.target as Node)) setOpen(null);
    };
    const gone = () => setOpen(null);
    document.addEventListener('pointerdown', away);
    window.addEventListener('resize', gone);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('resize', gone);
    };
  }, [open]);
  useKeys({ Escape: () => setOpen(null) }, { on: !!open });
  // Under the chip, inside the window.
  useLayoutEffect(() => {
    const c = chip.current?.getBoundingClientRect();
    const p = pop.current;
    if (!open || !c || !p) return;
    const w = p.offsetWidth;
    p.style.left = `${Math.max(8, Math.min(c.left + c.width / 2 - w / 2, window.innerWidth - w - 8))}px`;
    p.style.top = `${c.bottom + 8}px`;
    p.style.maxHeight = `${window.innerHeight - c.bottom - 16}px`;
  });
  return (
    <>
      <button ref={chip} type="button" className={`tip-chip ${className}`} aria-label={label} title={title} aria-expanded={!!open} aria-controls={open ? id : undefined}
        onPointerMove={move} onPointerLeave={leave} onClick={() => { clearTimeout(timer.current); setOpen(pinned ? null : 'pinned'); }}>
        {children}
      </button>
      {open && createPortal(
        <div ref={pop} id={id} role="note" className={`tip-pop ${wide ? 'wide' : ''}`} onPointerEnter={hover(true)} onPointerLeave={hover(false)}>
          <TipList tips={tips} />
        </div>,
        document.body,
      )}
    </>
  );
}
