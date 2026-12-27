// What a controller's buttons do, in pictures and words; only seen while one is used (D-117). No letters or signs of a
// maker: the four buttons on the right are shown by where they are, and Start, Select, L and R are what most people say.
import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { startController } from './controller.ts';
import { useController } from './keys.ts';
import './controller.css';

type Side = 'bottom' | 'right' | 'left' | 'top';
const AT: Record<Side, [number, number]> = { top: [7, 1], left: [1, 7], right: [13, 7], bottom: [7, 13] };
/** Four buttons as on a controller, one of them lit. */
function Four({ lit }: { lit: Side }) {
  return (
    <svg className="pad-four" viewBox="0 0 20 20" width="22" height="22" shapeRendering="crispEdges" role="img" aria-label={`${lit} button`}>
      {(Object.keys(AT) as Side[]).map((s) => {
        const [x, y] = AT[s];
        return <path key={s} className={s === lit ? 'lit' : ''} d={`M${x + 1} ${y}h4v1h1v4h-1v1h-4v-1h-1v-4h1z`} />;
      })}
    </svg>
  );
}
/** On a button, in place of its key: the controller's button that presses it. */
export function PadButton({ name }: { name: string }) {
  return <kbd className="keycap for-pad" aria-hidden="true">{name}</kbd>;
}

/** The list of all of them (Settings). */
export function ControllerList() {
  const rows: [ReactNode, string][] = [
    ['D-pad or left stick', 'Choose'],
    [<Four key="b" lit="bottom" />, 'Play it, or go on'],
    [<Four key="r" lit="right" />, 'Close, or back'],
    [<Four key="t" lit="top" />, 'Scoreboard'],
    [<Four key="l" lit="left" />, 'Rules of this table'],
    [<kbd key="s">Start</kbd>, 'Menu'],
    [<><kbd>L</kbd> <kbd>R</kbd></>, 'One after the other, also the buttons at the top'],
    ['Right stick', 'Scroll'],
    [<kbd key="k">Select</kbd>, 'This list'],
  ];
  return (
    <dl className="key-list pad-list">
      {rows.map(([keys, does]) => <div key={does}><dt>{keys}</dt><dd>{does}</dd></div>)}
    </dl>
  );
}

/** Listens for controllers, and says in a corner what the buttons do here while one is used. Which of them count on this screen: controller.css. */
export function Controller() {
  useEffect(startController, []);
  if (!useController()) return null;
  return createPortal(
    <div className="pad-hints" aria-hidden="true">
      <span><Four lit="bottom" /> OK</span>
      <span className="pad-back"><Four lit="right" /> Back</span>
      <span className="pad-table pad-more"><Four lit="left" /> Rules</span>
      <span className="pad-table pad-more"><Four lit="top" /> Scores</span>
      <span className="pad-table"><kbd>Start</kbd> Menu</span>
    </div>,
    document.body,
  );
}
