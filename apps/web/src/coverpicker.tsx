// Under the themes: the card backs, tablecloths, coins, plates and titles (D-133, D-200), yours to put on and the others with what earns them. Loaded
// when the theme page opens (lookpicker.tsx).
import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, FocusEvent, ReactNode } from 'react';
import { BOSSES, HONOURS } from '@wizard/game-engine';
import { CardBack } from './art/PixelCard.tsx';
import { EMBLEM } from './art/data.ts';
import type { ClothArt, FrameArt, Metal } from './art/cover.ts';
import { COIN } from './art/coin.ts';
import { PACKS, inCostume, useFrame } from './art/theme.ts';
import { sides } from './coin.ts';
import { LISTS, chooseCover, chosenCover, earned } from './covers.ts';
import { KINDS } from './coverlist.ts';
import type { Kind, Reason } from './coverlist.ts';
import { play } from './fx/audio.ts';
import { howOf, notMet } from './honourwords.ts';
import { OLD_TABLE } from './oldhall.ts';
import { pref } from './prefslist.ts';
import { paintScene, stageOf } from './room.ts';
import { isOpen, loadProgress } from './story.ts';

/** What earns it, in one sentence. A boss you haven't met has no name yet, as on the story page. */
function howTo(by: Reason): string {
  const story = loadProgress();
  if ('achievement' in by) {
    const x = HONOURS.find((a) => a.id === by.achievement)!;
    return notMet(x, story) ?? howOf(x);
  }
  const boss = BOSSES.find((b) => b.id === by.boss)!;
  return isOpen(story, boss) ? `Beat ${inCostume(boss).name} in story mode.` : `Beat boss ${BOSSES.indexOf(boss) + 1} of story mode.`;
}

/** A piece of the table, painted like the real one. */
const PIECE = { x: 22, y: 34, w: 52, h: 35 };
function ClothSample({ art }: { art: ClothArt | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const look = useFrame();
  useLayoutEffect(() => {
    const skin = PACKS[look]?.skin;
    const own = skin?.table ?? OLD_TABLE;
    const stage = stageOf(96, 72, { x: 48, y: 42, a: 46, b: 25 }, 42);
    ref.current!.getContext('2d')!.putImageData(paintScene(stage, art ? { ...own, ...art } : own, art?.emblem ?? skin?.emblem ?? EMBLEM, PIECE), 0, 0);
  }, [look, art]);
  return <canvas ref={ref} width={PIECE.w} height={PIECE.h} />;
}

/** The crown, in this metal. */
function CoinSample({ metal }: { metal: Metal | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => { ref.current!.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(sides(metal).crown), COIN, COIN), 0, 0); }, [metal]);
  return <canvas ref={ref} width={COIN} height={COIN} />;
}
/** A small plate like your own at the table. */
const FrameSample = ({ art }: { art: FrameArt | null }) => (
  <span className="frame-sample" {...(art ? { 'data-frame': 'own', style: { '--frame-light': art.light, '--frame-main': art.main, '--frame-dark': art.dark } as CSSProperties } : {})}><b>You</b></span>
);

/** What each of a kind looks like; a title is only its words. `null`: without a choice. */
const picture: { [K in Kind]?: (art: never) => ReactNode } = {
  back: (art) => <span className="cardwrap"><CardBack art={art} /></span>,
  cloth: (art) => <ClothSample art={art} />,
  coin: (art) => <CoinSample metal={art} />,
  frame: (art) => <FrameSample art={art} />,
};
const GROUPS = KINDS.map((kind) => {
  const show = picture[kind] as ((art: unknown) => ReactNode) | undefined;
  return { kind, own: show?.(null), list: LISTS[kind].map(({ id, name, by, art }) => ({ id: id as string, name: name as string, by: by as Reason, picture: show?.(art) })) };
});
/** What there is without having earned anything. */
const OWN: Record<Kind, string> = { back: "The theme's own", cloth: "The theme's own", coin: 'Gold', frame: 'Plain', title: 'None' };

/** Firefox leaves what gets the focus half under the buttons at the lower edge. Not with a mouse: the tile would move away under it. */
const intoSight = (e: FocusEvent<HTMLElement>) => { if (e.currentTarget.matches(':focus-visible')) e.currentTarget.scrollIntoView({ block: 'nearest' }); };

export function CoverPicker() {
  const [mine] = useState(earned);
  const [chosen, setChosen] = useState(() => Object.fromEntries(KINDS.map((k) => [k, chosenCover(k, mine)])) as Record<Kind, string | null>);
  const choose = (kind: Kind, id: string | null) => {
    const now = chooseCover(kind, id);
    setChosen((c) => ({ ...c, [kind]: now }));
    play('page');
  };
  return (
    <>
      {GROUPS.map(({ kind, list, own }) => (
        <section key={kind} className={`covers ${kind}s`}>
          <h3 id={`covers-${kind}`}>{pref(kind).name}</h3>
          {pref(kind).about && <p className="muted">{pref(kind).about}</p>}
          <div role="radiogroup" aria-labelledby={`covers-${kind}`}>
            {[{ id: null, name: OWN[kind], picture: own, by: null }, ...list].map((c) => {
              const yours = c.id === null || mine.has(c.id);
              const on = chosen[kind] === c.id;
              return (
                <button key={c.id ?? 'own'} type="button" role="radio" aria-checked={on} {...(yours ? {} : { 'aria-disabled': true })} data-id={c.id ?? 'own'}
                  className={`cover ${on ? 'on' : ''}`} onFocus={intoSight} onClick={() => { if (yours && !on) choose(kind, c.id); }}>
                  {c.picture && <span className="cover-picture" aria-hidden="true">{c.picture}</span>}
                  <span><b>{c.name}</b>{!yours && <><span className="sr-only">, not yours yet. </span><small>{howTo(c.by!)}</small></>}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}
