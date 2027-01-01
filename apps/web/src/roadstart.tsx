// The first page of the Road (D-157): which of the four roads (D-162) or the endless one behind them (D-179), what it is about,
// what there is to find, and your best runs (D-178).
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { DIFFICULTIES, KEEPSAKES, ROAD, ROAD_LEVELS, STARS, roadStars } from '@wizard/game-engine';
import type { RoadLevel } from '@wizard/game-engine';
import { Stars } from './boss.tsx';
import { tipOf } from './keepsakes.tsx';
import { Thing } from './art/thing.tsx';
import { say } from './art/theme.ts';
import { Modal } from './dialog.tsx';
import { play, useMusic } from './fx/audio.ts';
import { LEVEL_NAME } from './levelname.ts';
import { big } from './numbers.ts';
import { PageHead } from './pagehead.tsx';
import { desktop } from './platform.ts';
import { endlessOpen, lengthOf, saveLevel, scoreText, suggested, walked } from './road.ts';
import type { Saved, Score } from './road.ts';
import { roadText } from './roadtext.ts';
import { Tip } from './ruletips.tsx';
import { ShareResult } from './shareresult.tsx';
import { linkFrom } from './sharetext.ts';
import { WatchButton } from './watch.tsx';
import './roadstart.css';

const ABOUT: Record<RoadLevel, string> = {
  easy: 'A walk. The bosses make more mistakes, and never hit harder than usual.',
  medium: 'The way it is meant to be. Towards the end the bosses hit a little harder.',
  hard: 'A long way. The bosses remember every card, and the last ones hit hard: you will need more life.',
  challenge: 'Fifteen bosses at their very best, and the whole table helps them. Stack what you find.',
  endless: 'No end. Every boss is stronger than the one before, and you can carry as much of a kind as you like. How far do you get?',
};

/** One of the roads: how long it is, and how far you have been on it. `behind`: of the four, how many were walked to the end (only for the endless one, which is shut until then). */
function Pick({ level, on, best, behind, onPick }: { level: RoadLevel; on: boolean; best: Score | undefined; behind: number; onPick: () => void }) {
  const endless = level === 'endless';
  const shut = endless && behind < DIFFICULTIES.length;
  const length = endless ? DIFFICULTIES.length : lengthOf(level);
  const far = endless ? behind : (best?.bosses ?? 0);
  const count = !endless ? `${length} bosses` : shut ? 'Locked' : best ? `${best.bosses} beaten` : 'No end';
  return (
    <button role="radio" aria-checked={on} data-level={level} className={`road-pick level ${level} ${on ? 'on' : ''} ${shut ? 'shut' : ''}`} onClick={onPick}
      aria-label={`${LEVEL_NAME[level]}, ${count}${best && !endless ? `. Your best: ${scoreText(best, level)}, ${roadStars(level, best.points)} of 3 stars` : ''}`}>
      <span className="road-pick-name">{LEVEL_NAME[level]}</span>
      <span className="road-pick-count">{count}</span>
      {!shut && <Stars n={roadStars(level, best?.points ?? 0)} label={false} />}
      {endless && !shut ? <span className="road-forever" aria-hidden="true" /> : <span className="road-pips" style={{ '--n': length } as CSSProperties} aria-hidden="true">{Array.from({ length }, (_, i) => <i key={i} className={i < far ? 'done' : ''} />)}</span>}
    </button>
  );
}

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
/** The best runs on all roads together. */
function TopRuns({ saved, onClose }: { saved: Saved; onClose: () => void }) {
  const best = saved.top[0]!;
  return (
    <Modal title="Your best runs" onClose={onClose} className="top-runs">
      <div className="top-list" tabIndex={0} role="region" aria-label="The list">
        <table>
          <thead><tr><th scope="col"><span className="sr-only">Place</span></th><th scope="col">Points</th><th scope="col">Road</th><th scope="col">Stars</th><th scope="col">Bosses</th><th scope="col">Day</th></tr></thead>
          <tbody>
            {saved.top.map((t, i) => (
              <tr key={t.began} className={t.began === saved.last?.began ? 'newest' : ''}>
                <td>{i + 1}.</td><td><b>{big(t.points)}</b></td><td>{LEVEL_NAME[t.level]}</td><td><Stars n={roadStars(t.level, t.points)} /></td><td>{t.level === 'endless' ? t.bosses : `${t.bosses} of ${lengthOf(t.level)}`}</td><td>{day.format(t.began)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">Points: 100 and more for every boss, 10 for every bid you keep, and some for life left and for quick fights. A harder road counts up to three times.</p>
      <div className="modal-actions"><ShareResult className="" text={roadText(best, best.level, [], desktop ? null : linkFrom(location))} /><button className="primary" data-autofocus onClick={onClose}>Close</button></div>
    </Modal>
  );
}

export function Start({ saved, note, onStart, onBack }: { saved: Saved; note: string | null; onStart: (level: RoadLevel) => void; onBack: () => void }) {
  useMusic('road');
  const [level, setLevel] = useState(() => suggested(saved));
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => { go.current?.focus({ preventScroll: true }); }, []);
  const [list, setList] = useState(false);
  const best = saved.best[level];
  const done = walked(saved);
  const shut = level === 'endless' && !endlessOpen(saved);
  return (
    <div className="setup setup-wide road-start">
      <PageHead title="The Road" onBack={onBack}><p className="muted">One life, boss after boss, and whatever you pick up on the way.</p></PageHead>
      <section className="panel road-start-panel">
        <div className="roads" role="radiogroup" aria-label="Which road?">
          {ROAD_LEVELS.map((d) => <Pick key={d} level={d} on={d === level} best={saved.best[d]} behind={done.length} onPick={() => { play('select'); saveLevel(d); setLevel(d); }} />)}
        </div>
        <p className="road-about">
          {shut ? <><b>Walk all four roads to their ends, and this one opens.</b> {done.length ? `You have walked ${done.length} of them.` : 'It never ends, and the bosses never stop growing.'}</> : ABOUT[level]}
          {level !== 'endless' && !done.includes(level) && <> At its end wait <b>three new keepsakes</b>.</>}
          {best && <span className="muted"> Your best: <b>{scoreText(best, level)}</b>.</span>}
          {!shut && <span className="muted road-stars-at"> Stars for {STARS[level].map(big).join(', ').replace(/, (?=[^ ]*$)/, ' and ')} points.</span>}
        </p>
        <ul className="road-how">
          <li>Points you score hurt the boss. Points you lose, and points it scores, hurt you.</li>
          <li>Your life has to last for all of them: a win gives only {ROAD.heal} back.</li>
          <li>Before every fight you choose <b>a keepsake</b>, a rule that only you have. Found again, most <b>count twice</b>.</li>
          <li>Every third boss guards <b>a treasure</b>.</li>
          <li>What you carry is added up first. Then every <b>×</b> multiplies it.</li>
        </ul>
        <ul className="finds" aria-label="What there is to find" data-tips="">
          {KEEPSAKES.map((k) => {
            const hidden = !!k.behind && !done.includes(k.behind);
            const where = k.behind && `Walk ${LEVEL_NAME[k.behind]} to its end to find it.`;
            return <li key={k.id}><Tip className={`keep ${k.kind} ${k.treasure ? 'treasure' : ''} ${hidden ? 'hidden' : ''}`} label={hidden ? `Not found yet. ${where}` : say(k.name)} tips={[hidden ? { title: 'Not found yet', points: [where] } : tipOf(k)]}><Thing id={k.id} /></Tip></li>;
          })}
        </ul>
        {note && <p role="status">{note}</p>}
      </section>
      <div className="row setup-actions"><button className="primary" ref={go} disabled={shut} onClick={() => onStart(level)}>Set out</button><WatchButton id="road">Watch an example</WatchButton>{saved.top.length > 0 && <button onClick={() => { play('page'); setList(true); }}>Best runs</button>}</div>
      {list && <TopRuns saved={saved} onClose={() => setList(false)} />}
    </div>
  );
}
