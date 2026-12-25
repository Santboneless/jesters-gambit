// The table is wide, so phones play on their side (D-141). Held upright at a table, a phone shows only this page, over
// everything; the menus work both ways. Whether it is there is decided in turnphone.css, so turning the phone is enough.
import { useState } from 'react';
import './turnphone.css';

/** Android can do it by itself, once in full screen; iPhones can't (there it is up to whoever holds it). */
type Lockable = ScreenOrientation & { lock?(to: 'landscape'): Promise<void> };
const canTurn = (): boolean => typeof screen !== 'undefined' && typeof (screen.orientation as Lockable | undefined)?.lock === 'function' && !!document.fullscreenEnabled;

export function TurnPhone() {
  const [able, setAble] = useState(canTurn);
  const turn = async () => {
    try {
      await document.documentElement.requestFullscreen();
      await (screen.orientation as Lockable).lock!('landscape');
    } catch {
      setAble(false); // this one doesn't let us after all: then the words for everybody
    }
  };
  return (
    <section className="turn-phone" aria-labelledby="turn-phone">
      <svg viewBox="0 0 96 96" shapeRendering="crispEdges" aria-hidden="true">
        <g className="turn-phone-it">
          <rect x="29" y="12" width="38" height="72" fill="#f7efd9" />
          <rect x="31" y="14" width="34" height="68" fill="#1d1622" />
          <rect x="33" y="19" width="30" height="58" fill="#27583c" />
          <rect x="35" y="23" width="26" height="50" fill="#2f6b49" />
          <rect x="45" y="79" width="6" height="1" fill="#6b5a40" />
          {/* three cards, as they lie when the phone is on its side */}
          <rect x="37" y="28" width="12" height="9" fill="#9b1c12" /><rect x="37" y="43" width="12" height="9" fill="#e0a92b" /><rect x="37" y="58" width="12" height="9" fill="#24549c" />
        </g>
      </svg>
      <h2 id="turn-phone">Turn your phone sideways</h2>
      <p>The table needs the width.</p>
      {able
        ? <button className="primary" onClick={() => void turn()}>Turn it for me</button>
        : <p className="turn-phone-lock">Nothing happens? Then your phone's rotation is locked: switch that off in its quick settings.</p>}
    </section>
  );
}
