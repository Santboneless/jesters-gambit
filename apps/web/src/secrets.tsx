// Easter eggs on the pages (D-195): the title on the home page is ticklish, somebody lives behind the castle wall, one name is
// a magic word, and a secret on the page of the achievements gives up when it is poked. Each brings somebody out of their card
// for a moment, and the first time a hidden achievement (`FOUND` in the engine). They come again as often as you like.
// One listener for all of them, so the pages themselves know nothing about it. Nothing here takes the focus or a key.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ACHIEVEMENTS, MAGIC_WORD } from '@wizard/game-engine';
import type { FoundId } from '@wizard/game-engine';
import { found } from './achieved.ts';
import { LivingCard } from './art/LivingCard.tsx';
import { Sprite } from './art/Pixel.tsx';
import { reducedMotion } from './art/motion.ts';
import { SIGNS } from './art/signs.ts';
import { EGGS } from './eggs.ts';
import { play } from './fx/audio.ts';
import { Spoken } from './spoken.tsx';
import './secrets.css';

/** Between two taps no more than this. */
const PAUSE_MS = 1500;
const STAYS_MS = 8000;

/** What was touched, if it is one of them. */
function touched(at: Element): { egg: Exclude<FoundId, 'magic'>; el: Element } | null {
  const title = at.closest('.home .hero h1');
  if (title) return { egg: 'tickled', el: title };
  const wall = at.closest('.tower, .battlements');
  if (wall) return { egg: 'knock', el: wall };
  const secret = at.closest('.achievements li[data-id="poke"]');
  return secret ? { egg: 'poke', el: secret } : null;
}
/** It gives way a little, more every time. */
function wobble(el: Element, n: number) {
  if (reducedMotion()) return;
  const a = 0.5 + n * 0.5;
  el.animate([{ rotate: '0deg' }, { rotate: `${-a}deg` }, { rotate: `${a}deg` }, { rotate: `${-a / 2}deg` }, { rotate: '0deg' }], { duration: 260 });
}

export function Secrets({ quiet, page }: { /** Something lies over the pages. */ quiet: boolean; page: string }) {
  const [out, setOut] = useState<{ egg: FoundId; says: string; first: boolean; n: number } | null>(null);
  const tries = useRef({ egg: '', n: 0, at: 0 });
  const said = useRef<Partial<Record<FoundId, number>>>({});
  const come = useCallback((egg: FoundId) => {
    const n = said.current[egg] ?? 0;
    said.current[egg] = n + 1;
    const { says } = EGGS[egg];
    setOut((was) => ({ egg, says: says[n % says.length]!, first: found(egg), n: (was?.n ?? 0) + 1 }));
  }, []);
  useEffect(() => {
    if (quiet) return setOut(null);
    const onClick = (e: MouseEvent) => {
      const hit = e.target instanceof Element ? touched(e.target) : null;
      if (!hit) return;
      const t = tries.current;
      const n = t.egg === hit.egg && e.timeStamp - t.at < PAUSE_MS ? t.n + 1 : 1;
      const done = n >= EGGS[hit.egg].taps;
      tries.current = { egg: hit.egg, n: done ? 0 : n, at: e.timeStamp };
      play(hit.egg === 'knock' ? 'chip' : 'select', { rate: hit.egg === 'knock' ? 0.55 : 0.9 + n * 0.1 });
      wobble(hit.el, n);
      if (done) come(hit.egg);
    };
    // Only the whole word counts.
    const onInput = (e: Event) => {
      const at = e.target;
      if (at instanceof HTMLInputElement && at.value.trim().toLowerCase() === MAGIC_WORD) come('magic');
    };
    document.addEventListener('click', onClick);
    document.addEventListener('input', onInput);
    return () => { document.removeEventListener('click', onClick); document.removeEventListener('input', onInput); };
  }, [quiet, come]);
  useEffect(() => {
    if (!out) return;
    const t = setTimeout(() => setOut(null), STAYS_MS);
    return () => clearTimeout(t);
  }, [out]);

  // Whoever is out stays on their page.
  useEffect(() => setOut(null), [page]);

  return (
    <div className="secret-room" role="status">
      {out && (
        <div key={out.n} className="secret-out" onClick={() => setOut(null)}>
          <span className="secret-who" aria-hidden="true"><span className="cardwrap"><LivingCard card={{ id: `egg-${out.egg}`, ...EGGS[out.egg].card }} delay={350} fx /></span></span>
          <div className="secret-says">
            <p><Spoken wait={500} text={out.says} /></p>
            {out.first && <p className="secret-new"><Sprite rows={SIGNS[out.egg]} className="sign" /><span>New achievement: <b>{ACHIEVEMENTS.find((x) => x.id === out.egg)!.name}</b></span></p>}
          </div>
        </div>
      )}
    </div>
  );
}
