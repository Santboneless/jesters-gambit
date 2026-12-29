// Trump, every round (D-080): the card is turned over big in the middle of the table, says what is trump, and flies to
// the trump chip in the top bar, which lights up. So everybody has seen it, and knows where to find it again.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { PlayerView } from '@wizard/game-engine';
import { SUIT_NAME, SuitIcon, suitVars } from './art/Pixel.tsx';
import { CardBack, PixelCard } from './art/PixelCard.tsx';
import { say } from './art/theme.ts';
import { reducedMotion } from './art/motion.ts';
import { play } from './fx/audio.ts';
import { rectOf } from './rect.ts';
import { LOW_QUERY } from './scale.ts';
import { COMPACT_QUERY } from './shell.tsx';

type Stage = 'wait' | 'back' | 'face' | 'fly' | 'done';
const BACK_MS = 420;
const FACE_MS = 1800;
const FLY_MS = 560;
/** The banner of the round comes first. */
const AFTER_ROUND_MS = 1600;
const AFTER_WHEEL_MS = 2850;

/**
 * `show`: this is the moment (a new round, nobody has bid yet; or the tutorial talks about trump). It runs once for each
 * trump. `hurry`: cards are being played, off to the top bar at once.
 */
export function useTrumpReveal(view: PlayerView, show: boolean, hurry: boolean): { card: ReactNode; chip: string; busy: boolean } {
  const choosing = view.phase === 'chooseTrump';
  const key = `${view.round}|${view.trump.suit}|${choosing}`;
  const shown = useRef('');
  if (show) shown.current = key;
  const live = shown.current === key;
  const [at, setAt] = useState<{ key: string; stage: Stage }>({ key: '', stage: 'done' });
  const stage: Stage = !live ? 'done' : at.key === key ? at.stage : 'wait';
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!live) return;
    const go = (s: Stage) => () => setAt({ key, stage: s });
    const start = view.trump.decidedBy === 'dealer' ? 0 : view.wild ? AFTER_WHEEL_MS : AFTER_ROUND_MS;
    const timers = (reducedMotion()
      ? [[start, 'face'], [start + BACK_MS + FACE_MS, 'done']] as const
      : [[start, 'back'], [start + BACK_MS, 'face'], [start + BACK_MS + FACE_MS, 'fly']] as const
    ).map(([ms, s]) => setTimeout(go(s), ms));
    return () => timers.forEach(clearTimeout);
  }, [live, key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (hurry && live && stage !== 'done' && stage !== 'fly') setAt({ key, stage: stage === 'face' && !reducedMotion() ? 'fly' : 'done' });
  }, [hurry, live, stage]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    const el = ref.current;
    if (stage === 'face') play('page');
    if (stage !== 'fly') return;
    const timer = setTimeout(() => { setAt({ key, stage: 'done' }); play('chip'); }, FLY_MS);
    // It lands exactly on the small picture of itself; without a card (last round) on the chip.
    const table = el?.closest('.table');
    const pic = table?.querySelector('.trump-pic .pcard');
    const chip = pic ?? table?.querySelector('.trump-chip');
    const card = el?.querySelector('.reveal-card') ?? el;
    const from = card && rectOf(card);
    const to = chip && rectOf(chip);
    if (el && from?.width && to?.width) {
      const own = el.getBoundingClientRect();
      // Let go of the table: it may shift while the card is in the air (a bid comes in, your buttons appear).
      Object.assign(el.style, { position: 'fixed', inset: 'auto', margin: '0', left: `${own.left}px`, top: `${own.top}px`, width: `${own.width}px` });
      // It shrinks around its own middle: what has to arrive on the chip is the middle of the card.
      const scale = Math.max(0.12, to.height / from.height);
      const dx = to.left + to.width / 2 - (own.left + own.width / 2) - (from.left + from.width / 2 - own.left - own.width / 2) * scale;
      const dy = to.top + to.height / 2 - (own.top + own.height / 2) - (from.top + from.height / 2 - own.top - own.height / 2) * scale;
      el.animate(
        [{ transform: 'none' }, { transform: `translate(${dx * 0.12}px, ${-Math.abs(dy) * 0.02 + 14}px) scale(1.06)`, offset: 0.22 }, { transform: `translate(${dx}px, ${dy}px) scale(${scale})` }],
        { duration: FLY_MS, easing: 'cubic-bezier(0.5, 0, 0.6, 1)', fill: 'forwards' },
      );
    }
    return () => clearTimeout(timer);
  }, [stage]); // eslint-disable-line react-hooks/exhaustive-deps

  const busy = stage !== 'done';
  // As big as the table allows.
  const [zoom, setZoom] = useState(1);
  useLayoutEffect(() => {
    const arena = ref.current?.closest('.arena');
    // Around the table (laptops) the seats above and below stay free; on phones they are a strip of their own.
    if (!arena) return;
    const compact = matchMedia(COMPACT_QUERY).matches;
    if (matchMedia(LOW_QUERY).matches) { setZoom(Math.min(1, Math.max(0.42, (arena.clientHeight - 84) / 216))); return; }
    const words = parseFloat(getComputedStyle(arena).getPropertyValue('--words-b')) || 0; // your card's place stays free
    const big = compact ? 1 : Number(getComputedStyle(document.documentElement).getPropertyValue('--s-text')) || 1;
    setZoom(Math.min(1.05 * big, Math.max(0.42, (arena.clientHeight - words * 0.5 - (compact ? 130 : 185 * big)) / 216)));
  }, [stage === 'back' || stage === 'face']); // eslint-disable-line react-hooks/exhaustive-deps

  const { suit, card, decidedBy, eachTrickLead } = view.trump;
  const dealer = view.players.find((p) => p.isDealer);
  const who = dealer?.id === view.you ? 'You' : (dealer?.name ?? 'The dealer');
  const title = suit ? <><SuitIcon suit={suit} size={30} /> {SUIT_NAME[suit]} is trump</> : choosing ? `${say('A Sorcerer')}!` : 'No trump';
  const sub = suit ? (decidedBy === 'dealer' ? `${who} chose it` : decidedBy === 'you' ? 'You chose it' : 'It beats every other colour')
    : choosing ? `${who} ${who === 'You' ? 'choose' : 'chooses'} the trump colour`
    : `${card ? '' : 'Last round: '}${card ? 'T' : 't'}he colour ${eachTrickLead ? 'that is led is the one to beat' : 'that is led wins'}`;
  return {
    busy,
    chip: busy ? 'waiting' : live && at.key === key ? 'landed' : '',
    card: busy && stage !== 'wait' ? (
      <div className={`trump-reveal ${stage}`} ref={ref} aria-hidden="true" style={suit ? suitVars(suit) : undefined}>
        {card && <span className="reveal-card" style={{ zoom } as CSSProperties} key={stage === 'back' ? 'back' : 'face'}>{stage === 'back' ? <CardBack /> : <PixelCard card={card} />}</span>}
        <span className="reveal-text">
          <b>{stage === 'back' ? 'Trump is…' : title}</b>
          <span>{stage === 'back' ? '\u00a0' : sub}</span>
        </span>
      </div>
    ) : null,
  };
}
