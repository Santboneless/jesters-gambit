// Rules at hand while you play (D-076): hover, focus or tap a chip and its rules open next to it. The full, illustrated
// rules are what "How to play" teaches (howto.tsx); here is only what you need to know now.
import { useId, useLayoutEffect, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { PlayerView, WildRule } from '@wizard/game-engine';
import { say } from './art/theme.ts';
import { modeName } from './modes.ts';
import { useTipState } from './tipstate.ts';
import { WILD_INFO } from './wildinfo.ts';

/** One rule in a pop-up: a title and short points. */
export type RuleTip = { title: string; points: readonly ReactNode[]; /** Instead of points: a picture with its words. */ more?: ReactNode };

const WHEEL_RULES: Record<WildRule, RuleTip> = {
  halfBlind: { title: 'Half-blind bidding', points: ['While you bid, half your cards (at most 3) are face down for you. The other players see them.', "You see the cards they can't see, under their seats.", 'When the last bid is in, all cards turn over.'] },
  sideBets: { title: 'Side bets', points: ["With your bid you may bet on how many tricks one other player wins, or choose \"No bet\".", 'Right: +10 points. Wrong: −10.', 'The bets stay secret until the round ends.'] },
  doubleEdge: { title: 'Double-edged sword', points: ["In rounds with 3 tricks or more, after the bids, each player may change one other player's bid or decline. The last bidder goes first.", 'Your own bid then moves twice as far, in the same direction: +1 for them is +2 for you.'] },
  chaos: { title: 'Absolute chaos', points: ['After the bids every hand passes to the left, and its bid goes with it: you play your right neighbour\'s cards.', 'Bid hit exactly: the bidder and the player holding the cards both get 20 + 10 per trick.', 'Too few tricks: the bidder loses 10 for each. Too many: the holder loses 10 for each.'] },
  doublePoints: { title: 'Double points', points: ['Every point won or lost in this round counts twice.'] },
};
const TEAMS_TIP: RuleTip = { title: 'Teams', points: ['Your partner sits opposite you. Everyone bids and plays alone.', 'At the end the scores of both partners are added; the best team wins.'] };
const STACKED_TIP = (decks: number): RuleTip => ({ title: 'Stacked decks', points: [`${decks === 3 ? 'Three' : 'Two'} decks in one, so every coloured card is there ${decks === 3 ? 'three times' : 'twice'}. But there are only four Sorcerers and four Jesters.`, 'To every trick everybody plays one card, and then everybody one more. You win it with either of yours.', 'Of equal cards the first one counts.', 'There are half as many tricks as you hold cards.'] });
const NO_SUM_TIP: RuleTip = { title: "Bids can't add up", points: ['The last player to bid may not make all bids add up to the number of tricks, so somebody always misses.'] };
const WHEEL_TIP: RuleTip = { title: "The Jester's wheel", points: ['Round 1 is plain. From round 2 every round has one special rule, drawn when the cards are dealt.', 'It can be half-blind bidding, side bets, the double-edged sword (with 3 tricks or more), absolute chaos, or double points.'] };

/** The normal game in a few lines, as this table plays it. */
function basics(view: PlayerView): RuleTip[] {
  const c = view.config;
  return [
    { title: 'Points', points: ['Bid how many tricks you will win.', <>Exactly right: <b className="pos">20 + 10 per trick</b>. Wrong: <b className="neg">−10 per trick</b> you were off.</>] },
    { title: 'Who goes first', points: ['The player after the dealer (the gold coin) bids first and plays the first card.', 'Every round has a new dealer, one seat further on, no matter who won the last trick.', 'Within a round the winner of a trick plays the next card.'] },
    { title: 'Playing a card', points: [
      'Follow the colour that was led if you can. Sorcerers and Jesters are always allowed.',
      ...(c.mayTrumpInsteadOfFollowing ? ['You may also play trump, even if you could follow.'] : []),
      'If you have neither, play anything.',
      c.colourAfterWizardLead ? 'If a Sorcerer or Jester opens the trick, the first coloured card after it is the one to follow.' : 'If a Sorcerer opens the trick, everyone may play any card.',
    ] },
    { title: 'Who wins the trick', points: [
      'The first Sorcerer. Without a Sorcerer the highest trump, then the highest card of the colour that was led. Jesters lose.',
      view.trump.eachTrickLead ? "No fixed trump this round: in every trick the colour that was led is the one to beat." : 'The trump of this round is at the top of the screen.',
    ] },
  ];
}

export type Badge = { label: string; tips: readonly RuleTip[] };

/** The special rules of this table, as chips for the top bar. The wheel's rule of the round comes first and isn't listed twice. */
export function ruleBadges(view: PlayerView): Badge[] {
  const m = view.config.modifiers;
  const on = (r: 'halfBlind' | 'sideBets' | 'doubleEdge' | 'chaos') => view.wild !== r && !!m?.[r];
  return [
    ...(m?.wild ? [{ label: view.wild ? `Wheel: ${WILD_INFO[view.wild].name}` : modeName('wheel'), tips: view.wild ? [WHEEL_RULES[view.wild], WHEEL_TIP] : [WHEEL_TIP] }] : []),
    ...(on('chaos') ? [{ label: modeName('chaos'), tips: [WHEEL_RULES.chaos] }] : []),
    ...(on('doubleEdge') ? [{ label: modeName('sword'), tips: [WHEEL_RULES.doubleEdge] }] : []),
    ...(on('sideBets') ? [{ label: modeName('sidebets'), tips: [WHEEL_RULES.sideBets] }] : []),
    ...(m?.teams ? [{ label: modeName('teams'), tips: [TEAMS_TIP] }] : []),
    ...(m?.stacked ? [{ label: modeName('stacked'), tips: [STACKED_TIP(view.config.deck.decks ?? 2)] }] : []),
    ...(on('halfBlind') ? [{ label: modeName('halfblind'), tips: [WHEEL_RULES.halfBlind] }] : []),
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
          {t.points.length > 0 && <ul>{t.points.map((p, i) => <li key={i}>{typeof p === 'string' ? say(p) : p}</li>)}</ul>}
          {t.more}
        </section>
      ))}
    </>
  );
}

/** What opens next to a chip, a button or a thing, and when (tipstate.ts). */
function usePop(tips: readonly RuleTip[], wide = false, onPin?: (open: boolean) => void, look = '') {
  const chip = useRef<HTMLElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const id = useId();
  const state = useTipState((n) => !!chip.current?.contains(n) || !!pop.current?.contains(n), onPin);
  const { open } = state;
  // Under the chip, inside the window; above it if the chip is far down. In a list (`data-tips`) it stands beside the whole
  // list, on the side where it fits: so it lies on none of the others, and stays at its height while you go from one to the next.
  useLayoutEffect(() => {
    const c = chip.current?.getBoundingClientRect();
    const p = pop.current;
    if (!open || !c || !p) return;
    const w = p.offsetWidth;
    p.style.left = `${Math.max(8, Math.min(c.left + c.width / 2 - w / 2, window.innerWidth - w - 8))}px`;
    p.style.maxHeight = '';
    const list = chip.current!.closest('[data-tips]')?.getBoundingClientRect();
    const [over, under] = list ? [list.top - 16, window.innerHeight - list.bottom - 16] : [0, 0];
    const beside = list && Math.max(over, under) >= p.offsetHeight ? list : c;
    const above = beside === list ? under < p.offsetHeight : c.top > window.innerHeight * 0.6;
    p.style.maxHeight = `${(above ? beside.top : window.innerHeight - beside.bottom) - 16}px`;
    p.style.top = `${above ? beside.top - 8 - p.offsetHeight : beside.bottom + 8}px`;
  });
  return {
    ...state, chip, id, over: state.chip,
    note: open && createPortal(
      <div ref={pop} id={id} role="note" className={`tip-pop ${look} ${wide ? 'wide' : ''} ${open.goesOn ? 'goes-on' : ''}`} {...state.pop}>
        <TipList tips={tips} />
      </div>,
      document.body,
    ),
  };
}

/**
 * A chip whose rules open next to it: while the mouse is over it or the keyboard is on it, or until the next click elsewhere
 * once it was clicked or tapped. `onPin`: it was opened (or closed) with a click; solo games pause meanwhile.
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
  const { open, chip, id, over, toggle, note } = usePop(tips, wide, onPin);
  return (
    <>
      <button ref={chip as RefObject<HTMLButtonElement | null>} type="button" className={`tip-chip ${className}`} aria-label={label} title={title} aria-expanded={!!open} aria-controls={open ? id : undefined} {...over} onClick={toggle}>
        {children}
      </button>
      {note}
    </>
  );
}

/** The same around a button that does something itself: a click is for the button, and closes the words. */
export function WithTip({ tips, children }: { tips: readonly RuleTip[]; children: ReactNode }) {
  const { chip, over, close, note } = usePop(tips);
  return <><span ref={chip} className="with-tip" {...over} onClick={close}>{children}</span>{note}</>;
}

/**
 * The same for a whole entry of a list, which has nothing to press: point at it, choose it with the arrows, or tap it. The mouse
 * goes through the words to the next entry, which they may cover. `unseen`: the same for a screen reader, always there.
 */
export function TipItem({ tips, unseen, children, ...item }: { tips: readonly RuleTip[]; unseen: string; children: ReactNode; className?: string; 'data-id'?: string }) {
  const { chip, over, toggle, note } = usePop(tips, false, undefined, 'passes');
  return <li ref={chip as RefObject<HTMLLIElement | null>} tabIndex={0} data-choose="" {...item} {...over} onClick={toggle}>{children}<span className="sr-only">{unseen}</span>{note}</li>;
}
