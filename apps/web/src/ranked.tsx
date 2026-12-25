// Ranked play (R01): your rating and the ladder, looking for a match, the clock in a ranked match and what it did to the
// ratings. The server does the matching and the rating (apps/server/src/ratings.ts).
import { useEffect, useState } from 'react';
import type { PointerEvent } from 'react';
import { MIN_PLAYERS, RANKED_BOTS_AFTER_MS, RANKED_MISSES, RANKED_ROUNDS, RANKED_WARN_MS } from '@wizard/shared-types';
import type { RankedMatch, RankedResult, RoomPlayer, ServerMessage } from '@wizard/shared-types';
import { loadName, saveName } from './connection.ts';
import { useKeys } from './keys.ts';
import { storage } from './platform.ts';
import './ranked.css';

// ---- who you are ---------------------------------------------------------------------------------
// No accounts: this browser makes up a secret per server, and whoever has it has the rating. It never leaves this device
// except to that server, which keeps only a hash of it.
const KEYS = 'jg-ranked-keys';
const made = new Map<string, string>();
export function rankKey(origin: string): string {
  let saved: Record<string, unknown> = {};
  try {
    saved = (JSON.parse(storage.get(KEYS) ?? '{}') as Record<string, unknown> | null) ?? {};
  } catch { /* unreadable: a new one */ }
  const known = saved[origin] ?? made.get(origin);
  if (typeof known === 'string' && /^[A-Za-z0-9_-]{32,64}$/.test(known)) return known;
  const key = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
  made.set(origin, key); // a private window may not be able to save it
  storage.set(KEYS, JSON.stringify({ ...saved, [origin]: key }));
  return key;
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');
const Change = ({ by }: { by: number }) => <span className={by > 0 ? 'pos' : by < 0 ? 'neg' : ''}>{signed(by)}</span>;
const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---- the page ------------------------------------------------------------------------------------
export type Ranking = Extract<ServerMessage, { t: 'ranking' }>;

export function RankedPage({ ranking, others, bots, connected, error, onPlay, onStop, onBack }: {
  ranking: Ranking | null;
  /** Looking for a match, with this many others; null: not looking. */
  others: number | null;
  /** When bots of which rating take the empty seats, if nobody else comes. */
  bots: { at: number; rating: number } | null;
  connected: boolean;
  error: string | null;
  onPlay: (name: string) => void;
  onStop: () => void;
  onBack: () => void;
}) {
  const [name, setName] = useState(() => (/^you$/i.test(loadName().trim()) ? '' : loadName()));
  const looking = others !== null;
  useKeys({ Escape: () => (looking ? onStop() : onBack()) });
  const play = () => {
    if (!name.trim() || !connected || looking) return;
    saveName(name.trim());
    onPlay(name.trim());
  };
  const me = ranking?.me;
  return (
    <div className="setup setup-wide ranked">
      <header className="setup-head">
        <h1>Ranked play</h1>
        <p className="muted">You meet two or three others with a rating near yours. The usual rules, {RANKED_ROUNDS} rounds. If nobody comes for {RANKED_BOTS_AFTER_MS / 60_000} minutes, bots of about your strength fill the table.</p>
      </header>
      <div className="setup-cols">
        <div className="setup-col">
          <section className="panel" aria-labelledby="ranked-you">
            <h2 id="ranked-you">Your rating</h2>
            <div className="rating-line">
              <span className="rating-now">{me?.rating ?? '…'}</span>
              {me && <span className="muted">{me.place ? `${ordinal(me.place)} of ${ranking.players} · best ${me.best}` : 'Everyone starts here.'}</span>}
            </div>
            {me && me.games > 0 && <p className="muted">{plural(me.games, 'match', 'matches')}, {plural(me.wins, 'win')}</p>}
            {me && me.history.length > 0 && <RatingChart history={me.history} />}
          </section>
          <section className="panel" aria-label="Find a match">
            {looking ? (
              <Looking others={others} bots={bots} connected={connected} onStop={onStop} />
            ) : (
              <>
                <label>
                  Your name
                  <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && play()} placeholder="e.g. Sam" />
                </label>
                <button className="primary" disabled={!name.trim() || !connected} onClick={play}>{ranking?.inMatch ? 'Back to your match' : 'Find a match'}</button>
                <p className="muted small">
                  {!connected ? 'Connecting to the server…'
                    : ranking?.inMatch ? 'A bot plays for you until you are back. If you stay away, you are placed last.'
                    : 'Stay to the end: whoever leaves is placed last. Your rating belongs to this browser on this device.'}
                </p>
              </>
            )}
            {error && <p className="error" role="alert">{error}</p>}
          </section>
        </div>
        <section className="panel" aria-labelledby="ranked-ladder">
          <h2 id="ranked-ladder">Ladder</h2>
          {ranking && ranking.ladder.length > 0 ? (
            <div className="ladder">
              <table>
                <thead><tr><th scope="col" aria-label="Place">#</th><th scope="col">Player</th><th scope="col">Rating</th><th scope="col">Matches</th><th scope="col">Wins</th></tr></thead>
                <tbody>
                  {ranking.ladder.map((r) => (
                    <tr key={r.place} className={r.me ? 'me' : ''}>
                      <td>{r.place}</td><th scope="row" title={r.name}>{r.name}{r.me && ' (you)'}</th><td>{r.rating}</td><td>{r.games}</td><td>{r.wins}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">{ranking ? 'Nobody has finished a ranked match here yet. The first one is yours to win.' : 'Loading…'}</p>
          )}
        </section>
      </div>
      <div className="row setup-actions"><button onClick={onBack}>Back</button></div>
    </div>
  );
}

function Looking({ others, bots, connected, onStop }: { others: number; bots: { at: number; rating: number } | null; connected: boolean; onStop: () => void }) {
  const [since] = useState(() => Date.now());
  const now = useNow(1000);
  const missing = MIN_PLAYERS - 1 - others;
  return (
    <>
      <h2>Looking for players… <span className="clock">{clock(Math.max(0, now - since))}</span></h2>
      <p role="status">
        {!connected ? 'Connection lost. The search goes on as soon as it is back.'
          : missing > 0 ? `${others === 0 ? 'Nobody else is looking right now' : `${plural(others, 'other player')} looking`}. ${missing} more needed.`
          : `${others} others looking. The match starts in less than a minute.`}
      </p>
      {connected && missing > 0 && bots && <p>If nobody else comes, bots rated {bots.rating} take the empty seats in <span className="clock">{clock(Math.max(0, bots.at - now))}</span>.</p>}
      <button autoFocus onClick={onStop}>Stop looking</button>
    </>
  );
}

function useNow(every: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}

/** The rating after each match, one line; the words below tell about the match under the pointer, or the last one. */
function RatingChart({ history }: { history: readonly RankedMatch[] }) {
  const [at, setAt] = useState<number | null>(null);
  const W = 320, H = 116, L = 40, R = 8, T = 8, B = 8;
  // Before the first match shown, too: so that one match is already a line.
  const values = [history[0]!.rating - history[0]!.change, ...history.map((h) => h.rating)];
  const step = [10, 20, 50, 100, 200, 500].find((s) => (Math.max(...values) - Math.min(...values)) / s <= 3) ?? 1000;
  const lo = Math.floor(Math.min(...values) / step) * step;
  const hi = Math.max(lo + step, Math.ceil(Math.max(...values) / step) * step);
  const x = (i: number) => L + (i * (W - L - R)) / (values.length - 1);
  const y = (v: number) => T + ((hi - v) * (H - T - B)) / (hi - lo);
  const shown = at ?? history.length;
  const m = history[shown - 1];
  const point = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    setAt(Math.max(1, Math.min(history.length, Math.round(((px - L) / (W - L - R)) * (values.length - 1)))));
  };
  return (
    <figure className="rating-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Your rating over the last ${plural(history.length, 'match', 'matches')}: from ${values[0]} to ${values.at(-1)}`}
        onPointerMove={point} onPointerDown={point} onPointerLeave={() => setAt(null)}>
        {Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step).map((v) => (
          <g key={v}><line className="grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} /><text x={L - 6} y={y(v) + 4}>{v}</text></g>
        ))}
        {at !== null && <line className="cross" x1={x(at)} x2={x(at)} y1={T} y2={H - B} />}
        <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
        <circle cx={x(shown)} cy={y(values[shown]!)} r={4.5} />
      </svg>
      {m && (
        <figcaption>
          {at === null ? 'Last match' : new Date(m.at).toLocaleDateString()}: {ordinal(m.place)} of {m.of}{m.bots && ` (${plural(m.bots, 'bot')})`}, <Change by={m.change} /> → {m.rating}
        </figcaption>
      )}
    </figure>
  );
}

// ---- in a match ----------------------------------------------------------------------------------
/** On your own turn, when time runs out; and when a bot has taken over. */
export function RankedClock({ endsAt, myTurn, standIn, onBack }: { endsAt: number | null; myTurn: boolean; standIn: boolean; onBack: () => void }) {
  const left = (endsAt ?? Infinity) - useNow(500);
  if (standIn) {
    return (
      <div className="banner ranked-banner" role="alert">
        You missed {RANKED_MISSES} turns, so a bot is playing for you. <button onClick={onBack}>I'm back</button>
      </div>
    );
  }
  if (!myTurn || left > RANKED_WARN_MS) return null;
  return <div className="banner ranked-banner" role="timer">{Math.max(0, Math.ceil(left / 1000))} s left, then a bot moves for you</div>;
}

/** Below the final scores. */
export function RankedOutcome({ results, players, me, onAgain, onLeave }: {
  results: readonly RankedResult[] | null;
  players: readonly RoomPlayer[];
  me: string;
  onAgain: () => void;
  onLeave: () => void;
}) {
  const seat = (id: string) => players.find((p) => p.id === id);
  return (
    <div className="ranked-outcome">
      {results ? (
        <>
        <table aria-label="New ratings">
          <thead><tr><th scope="col" aria-label="Place">#</th><th scope="col">Player</th><th scope="col">Rating</th><th scope="col" aria-label="Change">±</th></tr></thead>
          <tbody>
            {results.map((r) => (
              <tr key={r.playerId} className={r.playerId === me ? 'me' : ''}>
                <td>{r.place}</td>
                <th scope="row">{seat(r.playerId)?.bot && <><span className="badge bot">bot</span> </>}{seat(r.playerId)?.name}{r.absent && <span className="muted"> (left)</span>}</th>
                <td>{r.after}</td>
                <td>{seat(r.playerId)?.bot ? '–' : <Change by={r.after - r.before} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {players.some((p) => p.bot) && <p className="muted small">A bot keeps its rating. Yours counts as usual.</p>}
        </>
      ) : <p className="muted">Working out the new ratings…</p>}
      <div className="row">
        <button className="primary" onClick={onAgain}>Find another match</button>
        <button onClick={onLeave}>Leave</button>
      </div>
    </div>
  );
}
