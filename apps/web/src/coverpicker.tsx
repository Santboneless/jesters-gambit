// Under the themes: the card backs and tablecloths (D-133), yours to put on and the others with what earns them. Loaded
// when the theme page opens (lookpicker.tsx).
import { useLayoutEffect, useRef, useState } from 'react';
import type { FocusEvent } from 'react';
import { ACHIEVEMENTS, BOSSES } from '@wizard/game-engine';
import { CardBack } from './art/PixelCard.tsx';
import { EMBLEM } from './art/data.ts';
import type { ClothArt } from './art/cover.ts';
import { PACKS, inCostume, say, useFrame } from './art/theme.ts';
import { BACKS, CLOTHS, chooseCover, chosenCover, earned } from './covers.ts';
import type { Kind, Reason } from './coverlist.ts';
import { play } from './fx/audio.ts';
import { OLD_TABLE } from './oldhall.ts';
import { paintScene, stageOf } from './room.ts';
import { isOpen, loadProgress } from './story.ts';

/** What earns it, in one sentence. A boss you haven't met has no name yet, as on the story page. */
function howTo(by: Reason): string {
  if ('achievement' in by) return say(ACHIEVEMENTS.find((a) => a.id === by.achievement)!.how);
  const boss = BOSSES.find((b) => b.id === by.boss)!;
  return isOpen(loadProgress(), boss) ? `Beat ${inCostume(boss).name} in story mode.` : `Beat boss ${BOSSES.indexOf(boss) + 1} of story mode.`;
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

const GROUPS = [
  { kind: 'back', title: 'Card back', list: BACKS.map((c) => ({ ...c, picture: <span className="cardwrap"><CardBack art={c.art} /></span> })), own: <span className="cardwrap"><CardBack art={null} /></span> },
  { kind: 'cloth', title: 'Tablecloth', list: CLOTHS.map((c) => ({ ...c, picture: <ClothSample art={c.art} /> })), own: <ClothSample art={null} /> },
] as const;

/** Firefox leaves what gets the focus half under the buttons at the lower edge. Not with a mouse: the tile would move away under it. */
const intoSight = (e: FocusEvent<HTMLElement>) => { if (e.currentTarget.matches(':focus-visible')) e.currentTarget.scrollIntoView({ block: 'nearest' }); };

export function CoverPicker() {
  const [mine] = useState(earned);
  const [chosen, setChosen] = useState(() => ({ back: chosenCover('back', mine), cloth: chosenCover('cloth', mine) }));
  const choose = (kind: Kind, id: string | null) => {
    const now = chooseCover(kind, id);
    setChosen((c) => ({ ...c, [kind]: now }));
    play('page');
  };
  return (
    <>
      {GROUPS.map(({ kind, title, list, own }) => (
        <section key={kind} className={`covers ${kind}s`}>
          <h3 id={`covers-${kind}`}>{title}</h3>
          <div role="radiogroup" aria-labelledby={`covers-${kind}`}>
            {[{ id: null, name: "The theme's own", picture: own, by: null }, ...list].map((c) => {
              const yours = c.id === null || mine.has(c.id);
              const on = chosen[kind] === c.id;
              return (
                <button key={c.id ?? 'own'} type="button" role="radio" aria-checked={on} {...(yours ? {} : { 'aria-disabled': true })} data-id={c.id ?? 'own'}
                  className={`cover ${on ? 'on' : ''}`} onFocus={intoSight} onClick={() => { if (yours && !on) choose(kind, c.id); }}>
                  <span className="cover-picture" aria-hidden="true">{c.picture}</span>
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
