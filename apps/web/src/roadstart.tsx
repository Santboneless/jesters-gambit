// The first page of the Road (D-157): which of the four roads (D-162), what it is about, and what there is to find.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { DIFFICULTIES, KEEPSAKES, ROAD } from '@wizard/game-engine';
import type { RoadLevel } from '@wizard/game-engine';
import { LEVELS } from './boss.tsx';
import { tipOf } from './keepsakes.tsx';
import { Thing } from './art/thing.tsx';
import { say } from './art/theme.ts';
import { play } from './fx/audio.ts';
import { lengthOf, saveLevel, scoreText, suggested } from './road.ts';
import type { Saved, Score } from './road.ts';
import { Tip } from './ruletips.tsx';
import { WatchButton } from './watch.tsx';
import './roadstart.css';

const ABOUT: Record<RoadLevel, string> = {
  easy: 'A walk. The bosses make more mistakes, and never hit harder than usual.',
  medium: 'The way it is meant to be. Towards the end the bosses hit a little harder.',
  hard: 'A long way. The bosses remember every card, and the last ones hit hard: you will need more life.',
  challenge: 'All fifteen bosses at their very best, and the whole table helps them. Stack what you find.',
};

/** One of the four: how long it is, and how far you have been on it. */
function Pick({ level, on, best, onPick }: { level: RoadLevel; on: boolean; best: Score | undefined; onPick: () => void }) {
  const length = lengthOf(level);
  const far = best?.bosses ?? 0;
  return (
    <button role="radio" aria-checked={on} data-level={level} className={`road-pick level ${level} ${on ? 'on' : ''}`} onClick={onPick}
      aria-label={`${LEVELS[level].name}, ${length} bosses${best ? `. Your best: ${scoreText(best, level)}` : ''}`}>
      <span className="road-pick-name">{LEVELS[level].name}</span>
      <span className="road-pick-count">{length} bosses</span>
      <span className="road-pips" style={{ '--n': length } as CSSProperties} aria-hidden="true">{Array.from({ length }, (_, i) => <i key={i} className={i < far ? 'done' : ''} />)}</span>
    </button>
  );
}

export function Start({ saved, note, onStart, onBack }: { saved: Saved; note: string | null; onStart: (level: RoadLevel) => void; onBack: () => void }) {
  const [level, setLevel] = useState(() => suggested(saved));
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => { go.current?.focus({ preventScroll: true }); }, []);
  const best = saved.best[level];
  return (
    <div className="setup setup-wide road-start">
      <header className="setup-head">
        <h1>The Road</h1>
        <p className="muted">One life, boss after boss, and whatever you pick up on the way.</p>
      </header>
      <section className="panel road-start-panel">
        <div className="roads" role="radiogroup" aria-label="Which road?">
          {DIFFICULTIES.map((d) => <Pick key={d} level={d} on={d === level} best={saved.best[d]} onPick={() => { play('select'); saveLevel(d); setLevel(d); }} />)}
        </div>
        <p className="road-about">{ABOUT[level]}{best && <span className="muted"> Your best: <b>{scoreText(best, level)}</b>.</span>}</p>
        <ul className="road-how">
          <li>Points you score hurt the boss. Points you lose, and points it scores, hurt you.</li>
          <li>Your life has to last for all of them: a win gives only {ROAD.heal} back.</li>
          <li>Before every fight you choose <b>a keepsake</b>, a small rule that only you have. Found again, most of them <b>count twice</b>.</li>
          <li>Every third boss guards <b>a treasure</b>.</li>
        </ul>
        <ul className="finds" aria-label="What there is to find">
          {KEEPSAKES.map((k) => <li key={k.id}><Tip className={`keep ${k.kind} ${k.treasure ? 'treasure' : ''}`} label={say(k.name)} tips={[tipOf(k)]}><Thing id={k.id} /></Tip></li>)}
        </ul>
        {note && <p role="status">{note}</p>}
      </section>
      <div className="row setup-actions"><button className="primary" ref={go} onClick={() => onStart(level)}>Set out</button><WatchButton id="road">Watch an example</WatchButton><button onClick={onBack}>Back</button></div>
    </div>
  );
}
