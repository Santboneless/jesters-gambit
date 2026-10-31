// Online play: home (create / join) → lobby → table. All state comes from the server.
import { useEffect, useRef, useState } from 'react';
import type { PlayerView, TrumpRule } from '@wizard/game-engine';
import { MAX_PLAYERS, MIN_PLAYERS } from '@wizard/shared-types';
import type { ClientAction, ClientMessage, GameSettings, RoomView, ServerMessage } from '@wizard/shared-types';
import { GameConnection, loadName, loadSession, saveName, saveSession } from './connection.ts';
import type { ConnectionStatus } from './connection.ts';
import { DeckInfo, SettingsFields } from './practice.tsx';
import { GameTable } from './table.tsx';
import { PixelCard } from './art/PixelCard.tsx';
import { Sprite } from './art/Pixel.tsx';
import { EMBLEM } from './art/data.ts';
import type { Card } from '@wizard/game-engine';

const SHOWCASE: Card[] = [
  { id: 'H13', kind: 'number', suit: 'hearts', rank: 13 },
  { id: 'W1', kind: 'wizard' },
  { id: 'S12', kind: 'number', suit: 'spades', rank: 12 },
  { id: 'J1', kind: 'jester' },
  { id: 'C7', kind: 'number', suit: 'clubs', rank: 7 },
];

let actionCounter = 0;
const newActionId = () => `${Date.now().toString(36)}-${(actionCounter++).toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

function roomFromUrl(): string {
  return new URLSearchParams(location.search).get('room')?.toUpperCase() ?? '';
}
function setUrlRoom(code: string | null): void {
  const url = new URL(location.href);
  if (code) url.searchParams.set('room', code);
  else url.searchParams.delete('room');
  history.replaceState(null, '', url);
}

export function Online({ onPractice, onRules }: { onPractice: () => void; onRules: () => void }) {
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [room, setRoom] = useState<RoomView | null>(null);
  const [view, setView] = useState<PlayerView | null>(null);
  /** Local time at which the server will deal the next round (during a round break). */
  const [nextRoundAt, setNextRoundAt] = useState<number | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resuming, setResuming] = useState(() => loadSession() !== null);
  const conn = useRef<GameConnection | null>(null);
  const errorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const showError = (m: string) => {
      setError(m);
      if (errorTimer.current) clearTimeout(errorTimer.current);
      errorTimer.current = setTimeout(() => setError(null), 5000);
    };
    const onMessage = (msg: ServerMessage) => {
      switch (msg.t) {
        case 'joined':
          saveSession({ token: msg.token, code: msg.code });
          setUrlRoom(msg.code);
          setMe(msg.playerId);
          setResuming(false);
          break;
        case 'room':
          setRoom(msg.room);
          break;
        case 'game':
          setView(msg.view);
          setNextRoundAt(msg.nextRoundInMs !== undefined ? Date.now() + msg.nextRoundInMs : null);
          break;
        case 'left':
          saveSession(null);
          setUrlRoom(null);
          setRoom(null);
          setView(null);
          setMe(null);
          setResuming(false);
          break;
        case 'error':
          if (msg.code === 'SESSION_EXPIRED') showError('Your previous game is no longer available.');
          else showError(msg.message);
          break;
        case 'ping':
          break;
      }
    };
    const c = new GameConnection(onMessage, setStatus);
    conn.current = c;
    return () => c.close();
  }, []);

  const send = (msg: ClientMessage) => {
    if (!conn.current?.send(msg)) setError('Not connected, retrying…');
  };
  const act = (action: ClientAction) => send({ t: 'action', actionId: newActionId(), action });

  const banner = status !== 'open' && (
    <div className="banner" role="status">{status === 'connecting' ? 'Connecting…' : 'Connection lost, reconnecting…'}</div>
  );

  if (!room || !me) {
    return (
      <>
        {banner}
        {resuming && status === 'open' ? (
          <div className="setup"><p className="muted">Rejoining your game…</p></div>
        ) : (
          <Home send={send} error={error} connected={status === 'open'} onPractice={onPractice} onRules={onRules} />
        )}
      </>
    );
  }

  const isHost = room.players.find((p) => p.id === me)?.isHost ?? false;
  const offline = new Set(room.players.filter((p) => !p.connected).map((p) => p.id));

  if (room.status === 'inGame' && view) {
    return (
      <>
        {banner}
        <GameTable
          view={view}
          onAction={act}
          offline={offline}
          nextRoundAt={nextRoundAt}
          disabled={status !== 'open'}
          error={error}
          headerExtra={
            <>
              <span className="muted">Room {room.code}</span>
              {isHost && (
                <button onClick={() => confirm('End the game for everyone and return to the lobby?') && send({ t: 'backToLobby' })}>
                  End game
                </button>
              )}
            </>
          }
          gameOverExtra={
            isHost ? (
              <button className="primary" onClick={() => send({ t: 'backToLobby' })}>Back to lobby</button>
            ) : (
              <p className="muted">Waiting for the host to start another game…</p>
            )
          }
        />
      </>
    );
  }

  return (
    <>
      {banner}
      <Lobby room={room} me={me} isHost={isHost} send={send} error={error} onRules={onRules} />
    </>
  );
}

function Home({ send, error, connected, onPractice, onRules }: {
  send: (m: ClientMessage) => void;
  error: string | null;
  connected: boolean;
  onPractice: () => void;
  onRules: () => void;
}) {
  const [name, setName] = useState(loadName);
  const [code, setCode] = useState(roomFromUrl);
  const invited = roomFromUrl() !== '';
  const ok = name.trim().length > 0 && connected;

  const create = () => {
    saveName(name.trim());
    send({ t: 'create', name });
  };
  const join = () => {
    saveName(name.trim());
    send({ t: 'join', code, name });
  };

  return (
    <div className="setup">
      <h1>Wizard Online <span className="tag">friends beta</span></h1>
      <div className="showcase" aria-hidden="true">
        {SHOWCASE.map((c) => (
          <span key={c.id} className="cardwrap"><PixelCard card={c} /></span>
        ))}
      </div>
      <div className="rules-callout">
        <span>New to the game, or need a reminder?</span>
        <button className="rules-btn" onClick={onRules}>
          <Sprite rows={EMBLEM} size={22} /> How to play
        </button>
      </div>
      <label>
        Your name
        <input
          value={name}
          maxLength={20}
          autoFocus
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && ok && (code.length === 4 ? join() : create())}
          placeholder="e.g. Sam"
        />
      </label>

      <div className="split">
        <section className="panel">
          <h2>Join a room</h2>
          <label>
            Room code
            <input
              value={code}
              maxLength={4}
              className="code-input"
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              placeholder="ABCD"
            />
          </label>
          <button className={invited ? 'primary' : ''} disabled={!ok || code.length !== 4} onClick={join}>Join</button>
        </section>
        <section className="panel">
          <h2>Start a new room</h2>
          <p className="muted">You'll get a link to send to your friends.</p>
          <button className={invited ? '' : 'primary'} disabled={!ok} onClick={create}>Create room</button>
        </section>
      </div>

      {error && <p className="error">{error}</p>}
      <p className="muted small">
        Want to try the rules alone first? <button className="link" onClick={onPractice}>Practice on one screen</button>
      </p>
    </div>
  );
}

function Lobby({ room, me, isHost, send, error, onRules }: {
  room: RoomView;
  me: string;
  isHost: boolean;
  send: (m: ClientMessage) => void;
  error: string | null;
  onRules: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}${location.pathname}?room=${room.code}`;
  const n = room.players.length;
  const s = room.settings;
  const update = (patch: Partial<GameSettings>) => send({ t: 'settings', settings: { ...s, ...patch } });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      prompt('Copy this link:', link);
    }
  };

  return (
    <div className="setup lobby">
      <h1>Room <span className="room-code">{room.code}</span></h1>
      <div className="invite">
        <input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Invite link" />
        <button onClick={copy}>{copied ? 'Copied!' : 'Copy invite link'}</button>
      </div>

      <section className="panel">
        <h2>Players ({n}/{MAX_PLAYERS})</h2>
        <ul className="plist">
          {room.players.map((p) => (
            <li key={p.id}>
              <span className={`dot ${p.connected ? 'on' : 'off'}`} aria-label={p.connected ? 'online' : 'offline'} />
              {p.name}
              {p.id === me && <span className="you"> (you)</span>}
              {p.isHost && <span className="badge">host</span>}
            </li>
          ))}
        </ul>
        {n < MIN_PLAYERS && <p className="muted">Waiting for at least {MIN_PLAYERS} players…</p>}
      </section>

      <section className="panel">
        <h2>Rules {isHost ? '' : <span className="muted small">(set by the host)</span>}</h2>
        <SettingsFields
          playerCount={n}
          preset={s.preset}
          hook={s.forbidBidSumEqualsHandSize}
          mayTrump={s.mayTrumpInsteadOfFollowing}
          trumpRule={s.trumpRule}
          {...(isHost
            ? {
                setPreset: (preset: string) => update({ preset }),
                setHook: (h: boolean) => update({ forbidBidSumEqualsHandSize: h }),
                setMayTrump: (v: boolean) => update({ mayTrumpInsteadOfFollowing: v }),
                setTrumpRule: (trumpRule: TrumpRule) => update({ trumpRule }),
              }
            : {})}
        />
        <DeckInfo playerCount={n} preset={s.preset} />
      </section>

      {error && <p className="error">{error}</p>}
      <div className="row">
        {isHost ? (
          <button className="primary" disabled={n < MIN_PLAYERS} onClick={() => send({ t: 'start' })}>
            Start game with {n} players
          </button>
        ) : (
          <p className="muted">Waiting for the host to start the game…</p>
        )}
        <button className="rules-btn" onClick={onRules}>How to play</button>
        <button onClick={() => send({ t: 'leave' })}>Leave room</button>
      </div>
    </div>
  );
}
