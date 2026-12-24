// Your own statistics (D-110), from the home page: the numbers that stats.ts keeps on this device.
import { useEffect, useRef, useState } from 'react';
import { OPPONENTS, sumTallies } from '@wizard/game-engine';
import type { Opponents, Tally } from '@wizard/game-engine';
import type { Grid } from './art/data.ts';
import { ConfirmDialog } from './dialog.tsx';
import { useKeys } from './keys.ts';
import { clearStats, loadStats } from './stats.ts';
import './stats.css';

/** Three bars, in the colours of the Theme button. */
export const STATS_ICON: Grid = ["................", "...........KKKK.", "...........KddK.", "...........KddK.", "......KKKK.KddK.", "......KbbK.KddK.", "......KbbK.KddK.", ".KKKK.KbbK.KddK.", ".KaaK.KbbK.KddK.", ".KaaK.KbbK.KddK.", ".KaaK.KbbK.KddK.", "KKKKKKKKKKKKKKKK", "KWWWWWWWWWWWWWWK", "KKKKKKKKKKKKKKKK"];

const NAMES: Record<Opponents, string> = { bots: 'Bots', people: 'People', bosses: 'Bosses' };
const points = (n: number | null) => (n === null ? '–' : n < 0 ? `−${-n}` : `${n}`);
const percent = (hits: number, made: number) => (made ? `${Math.round((hits / made) * 100)}%` : '–');
/** All bids together. */
const bidsOf = (t: Tally) => t.bids.reduce(([a, b], [hits, made]) => [a + hits, b + made] as [number, number], [0, 0] as [number, number]);

/** The arrows scroll as long as there is more to see; then they choose a button, as on the other pages. */
function scroll(way: 1 | -1): void | false {
  const page = document.documentElement;
  const left = way > 0 ? page.scrollHeight - page.clientHeight - window.scrollY : window.scrollY;
  if (left < 2) return false;
  window.scrollBy(0, way * 90);
}

export function StatsPage({ onBack }: { onBack: () => void }) {
  const [stats, setStats] = useState(loadStats);
  const [asking, setAsking] = useState(false);
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => { window.scrollTo(0, 0); }, []);
  useKeys({ Escape: onBack, ArrowDown: () => scroll(1), ArrowUp: () => scroll(-1) });

  const all = sumTallies(OPPONENTS.map((o) => stats[o]));
  const [hits, made] = bidsOf(all);
  const empty = made === 0 && all.games === 0;
  const tiles: [name: string, value: string | number, note: string][] = [
    ['Games', all.games, 'played to the end'],
    ['Wins', all.wins, all.games ? `${percent(all.wins, all.games)} of your games` : 'none yet'],
    ['Bids come true', percent(hits, made), `${hits} of ${made}`],
    ['Longest row', stats.longestRow, stats.row > 1 ? `bids; now ${stats.row}` : 'bids that came true'],
    ['Best round', points(all.bestRound), 'points'],
    ['Best game', points(all.bestGame), 'points'],
  ];
  return (
    <div className="setup setup-wide stats-page">
      <header className="setup-head">
        <h1>Your statistics</h1>
        <p className="muted">Only on this device. Nothing is sent anywhere.</p>
      </header>
      {empty ? (
        <p className="panel">Nothing here yet. Finish a round against bots, friends or a boss, and your numbers appear.</p>
      ) : (
        <>
          <dl className="stats-tiles">
            {tiles.map(([name, value, note]) => (
              <div key={name}><dt>{name}</dt><dd><b>{value}</b> <span className="muted">{note}</span></dd></div>
            ))}
          </dl>
          <div className="setup-cols">
            <table className="stats-table">
              <caption>Bid by bid</caption>
              <thead><tr><th scope="col">Bid</th><th scope="col">Made</th><th scope="col">Came true</th></tr></thead>
              <tbody>
                {all.bids.map(([h, m], bid) => m > 0 && (
                  <tr key={bid}>
                    <th scope="row">{bid}</th>
                    <td>{m}</td>
                    <td className="stats-share"><span className="stats-bar" aria-hidden="true"><span style={{ width: `${(h / m) * 100}%` }} /></span><span>{percent(h, m)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table className="stats-table">
              <caption>Against whom</caption>
              <thead><tr><th scope="col"><span className="stats-unseen">Opponents</span></th><th scope="col">Games</th><th scope="col">Wins</th><th scope="col">Bids true</th></tr></thead>
              <tbody>
                {OPPONENTS.map((o) => (
                  <tr key={o}>
                    <th scope="row">{NAMES[o]}</th>
                    <td>{stats[o].games}</td>
                    <td>{stats[o].wins}</td>
                    <td>{percent(...bidsOf(stats[o]))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="muted small stats-note">
        A round counts as soon as it is over, a game when you play it to its end. With another person at the table it is a game against people.
        Not counted: games in teams or with chaos, Wizard Extreme, the lessons, rounds in which the Jester's wheel or a boss brings chaos,
        and online rounds that a bot played for you while you were away.
      </p>
      <div className="row setup-actions">
        <button ref={back} onClick={onBack}>Back</button>
        {!empty && <button className="danger" onClick={() => setAsking(true)}>Start from zero</button>}
      </div>
      {asking && (
        <ConfirmDialog
          title="Start from zero?"
          message="All your statistics on this device are deleted. This can't be undone. Your progress in story mode stays."
          confirmLabel="Delete my statistics"
          onCancel={() => setAsking(false)}
          onConfirm={() => { setStats(clearStats()); setAsking(false); back.current?.focus(); }}
        />
      )}
    </div>
  );
}
