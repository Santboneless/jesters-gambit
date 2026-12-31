// The head of a page (D-207): the way back at the top left, always, then its name, and on the right what else belongs there.
import type { ReactNode } from 'react';
import './pagehead.css';

export function PageHead({ title, onBack, back = 'Back', children }: { title: ReactNode; onBack: () => void; back?: string; children?: ReactNode }) {
  return (
    <header className="page-head">
      <button className="back" onClick={onBack}>{back}</button>
      <h1>{title}</h1>
      <div className="head-more">{children}</div>
    </header>
  );
}
