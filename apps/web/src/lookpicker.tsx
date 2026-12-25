// The theme (D-084): the cards' cast with the table, page and tower that go with it. Everybody picks their own, on the
// home page or in the game's menu, and can change it at any moment: the cards in play change with it.
import { useEffect, useState } from 'react';
import type { ComponentType } from 'react';
import type { Card } from '@wizard/game-engine';
import { PixelCard } from './art/PixelCard.tsx';
import { LOOKS, PACKS, chosenLook, loadLook, setLook } from './art/theme.ts';
import type { LookId } from './art/theme.ts';
import type { Grid } from './art/data.ts';
import { Modal } from './dialog.tsx';
import { play } from './fx/audio.ts';
import { choose, nearest, onArrows, ready as canPress } from './keys.ts';

const FAN: Card[] = [
  { id: 'look-11', kind: 'number', suit: 'hearts', rank: 11 },
  { id: 'look-z', kind: 'wizard' },
  { id: 'look-13', kind: 'number', suit: 'spades', rank: 13 },
];
const IDS = Object.keys(LOOKS) as LookId[];

/** The arrows go from choice to choice, although the page is long enough to scroll: it follows. */
const ARROWS = onArrows((a) => {
  const at = document.activeElement;
  if (!(at instanceof HTMLButtonElement)) return false;
  choose(nearest(at, [...(at.closest('.look-picker')?.querySelectorAll('button') ?? [])].filter(canPress), a));
});

/** A painter's palette. */
export const THEME_ICON: Grid = ["........................", "..........KKKK..........", ".......KKKLLLLKKK.......", ".....KKLLLbbbWWWLKK.....", "....KLLLLbbbbbWWWWWK....", "...KLLLWWbbbbbWccccWK...", "..KLLaaaWbbbbbWccccWWK..", "..KLaaaaaWbbbWWccccWWK..", ".KLLaaaaaWWWWWWccccWWwK.", ".KLLaaaaaWWWWWWWWWWWWwK.", ".KLWWaaaWWWWWWWWWWWWWwK.", ".KLWWWWWWWWWWWWWWWWWWwK.", ".KLWWWddWWWWWWWWwwWWwwK.", ".KLWWddddWWWWWwwwwKKwwK.", "..KWWddddWWWWwwwKK..KK..", "..KWWddddWWWWwwK........", "...KWWddWWWWWwK.........", "....KWWWWWWWWWK.........", ".....KKwWWWWwwK.........", ".......KKKwwwwKK........", "..........KKKK..........", "........................"];
export const THEME_COLOURS = { K: '#1d1622', W: '#d9a066', L: '#f0c48a', w: '#a8703c', a: '#d95763', b: '#f4c542', c: '#4f9d69', d: '#4a7fc1' };

export function LookPicker({ onClose, back }: { onClose: () => void; /** In a game: back to its menu. */ back?: () => void }) {
  const [worn, setWorn] = useState(chosenLook);
  const [failed, setFailed] = useState(false);
  const [, ready] = useState(0);
  // The card backs and cloths (D-133) come after the themes. If they can't be loaded, the themes are still there.
  const [Covers, setCovers] = useState<ComponentType | null>(null);
  useEffect(() => {
    let open = true;
    import('./coverpicker.tsx').then((m) => { if (open) setCovers(() => m.CoverPicker); }, () => {});
    return () => { open = false; };
  }, []);
  // The previews need every look's drawings.
  useEffect(() => {
    let open = true;
    void Promise.allSettled(IDS.map(loadLook)).then(() => { if (open) ready((n) => n + 1); });
    return () => { open = false; };
  }, []);
  const wear = (id: LookId) => {
    setLook(id).then(() => { setWorn(id); setFailed(false); play('page'); }, () => setFailed(true));
  };
  return (
    <Modal title="Theme" onClose={onClose} className="look-picker wide" keys={ARROWS}>
      <p className="muted look-lead">Only you see your theme. Colours, numbers and rules are the same in all of them.</p>
      <div className="looks" role="radiogroup" aria-label="Theme">
        {IDS.map((id) => (
          <button key={id} type="button" role="radio" aria-checked={worn === id} className={`look ${worn === id ? 'on' : ''}`} {...(worn === id ? { 'data-autofocus': true } : {})} onClick={() => wear(id)}>
            <span className="card-fan" aria-hidden="true">
              {PACKS[id] && FAN.map((c) => <span key={c.id} className="cardwrap"><PixelCard card={c} look={id} /></span>)}
            </span>
            <b>{LOOKS[id].name}</b>
            <span className="look-about">{LOOKS[id].about}</span>
          </button>
        ))}
      </div>
      {failed && <p className="error" role="alert">That theme could not be loaded. Check your connection and try again.</p>}
      {Covers && <Covers />}
      <div className="modal-actions">
        {back && <button onClick={back}>Back</button>}
        <button className="primary" onClick={onClose}>{back ? 'Resume game' : 'Done'}</button>
      </div>
    </Modal>
  );
}
