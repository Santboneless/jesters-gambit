// The head of every page (D-207): the way back at the top left, the name of the page beside it, and at most a few short things
// after that. It stays in reach on long pages. What Escape does is said by the page itself (keys.ts), because it may mean more.
import type { ReactNode } from 'react';
import './pagehead.css';

const Arrow = () => <svg viewBox="0 0 9 9" shapeRendering="crispEdges" aria-hidden="true"><path d="M4 0h1v1h1v1H5v1H4v1h5v1H4v1h1v1h1v1H5v1H4V8H3V7H2V6H1V5H0V4h1V3h1V2h1V1h1z" /></svg>;

/** `back`: where it leads, if that isn't clear. `children`: a number, a bar, a few buttons; words that need a line of their own belong below it (`.page-lead`). */
export function PageHead({ title, onBack, back = 'Back', children }: { title: ReactNode; onBack: () => void; back?: string; children?: ReactNode }) {
  return (
    <header className="page-head">
      <button className="back" onClick={onBack}><Arrow />{back}</button>
      <h1>{title}</h1>
      {children && <div className="head-more">{children}</div>}
    </header>
  );
}
