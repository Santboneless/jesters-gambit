// Online play: home (create / join) → lobby → table. All state comes from the server.
import { useEffect, useRef, useState } from 'react';
import type { TrumpRule } from '@wizard/game-engine';
import { MAX_PLAYERS, MIN_PLAYERS } from '@wizard/shared-types';
import type { AnyView, ClientAction, ClientMessage, GameSettings, RoomView, ServerMessage } from '@wizard/shared-types';
import { GameConnection, loadName, loadSession, saveName, saveSession } from './connection.ts';
import type { ConnectionStatus } from './connection.ts';
import { DeckInfo, SettingsFields } from './practice.tsx';
import { ExtremeTable } from './extreme.tsx';
import { BotLevelPicker, BOT_LEVEL_INFO, botTag } from './bots.tsx';
import type { BotLevel } from '@wizard/game-engine';
import { GameTable } from './table.tsx';
import { PixelCard } from './art/PixelCard.tsx';
import { Sprite } from './art/Pixel.tsx';
import { EMBLEM } from './art/data.ts';
import type { Card } from '@wizard/game-engine';

const SHOWCASE: Card[] = [
  { id: 'H13', kind: 'number', suit: 'hearts', rank: 13 },
  { id: 'Z1', kind: 'wizard' },
  { id: 'S12', kind: 'number', suit: 'spades', rank: 12 },
  { id: 'N1', kind: 'jester' },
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

export function Online({ onPractice, onSolo, onRules }: { onPractice: () => void; onSolo: () => void; onRules: () => void }) {
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [room, setRoom] = useState<RoomView | null>(null);
  const [view, setView] = useState<AnyView | null>(null);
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
          <Home send={send} error={error} connected={status === 'open'} onPractice={onPractice} onSolo={onSolo} onRules={onRules} />
        )}
      </>
    );
  }

  const isHost = room.players.find((p) => p.id === me)?.isHost ?? false;
  // Offline humans; once a bot stands in for one, their seat shows "BOT PLAYING" instead.
  const offline = new Set(room.players.filter((p) => !p.connected && !p.standIn).map((p) => p.id));
  const seatTags = Object.fromEntries(
    room.players.flatMap((p) => (p.bot ? [[p.id, botTag(p.bot)]] : p.standIn ? [[p.id, 'BOT PLAYING']] : [])),
  );

  const endGame = isHost && (
    <button onClick={() => confirm('End the game for everyone and return to the lobby?') && send({ t: 'backToLobby' })}>End game</button>
  );
  const afterGame = isHost ? (
    <button className="primary" onClick={() => send({ t: 'backToLobby' })}>Back to lobby</button>
  ) : (
    <p className="muted">Waiting for the host to start another game…</p>
  );
  if (room.status === 'inGame' && view?.kind === 'extreme') {
    return (
      <>
        {banner}
        <ExtremeTable
          view={view}
          onAction={(a) => a.type !== 'startNextRound' && act(a)}
          error={error}
          seatTags={seatTags}
          headerExtra={<><span className="muted">Room {room.code}</span>{endGame}</>}
          roundOverExtra={<p className="muted">The next round is dealt in a few seconds…</p>}
          gameOverExtra={afterGame}
        />
      </>
    );
  }
  if (room.status === 'inGame' && view && view.kind !== 'extreme') {
    return (
      <>
        {banner}
        <GameTable
          view={view}
          onAction={act}
          offline={offline}
          seatTags={seatTags}
          nextRoundAt={nextRoundAt}
          disabled={status !== 'open'}
          error={error}
          headerExtra={<><span className="muted">Room {room.code}</span>{endGame}</>}
          gameOverExtra={afterGame}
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

function Home({ send, error, connected, onPractice, onSolo, onRules }: {
  send: (m: ClientMessage) => void;
  error: string | null;
  connected: boolean;
  onPractice: () => void;
  onSolo: () => void;
  onRules: () => void;
}) {
  // "You" is the solo-mode placeholder, not a real name: don't carry it into online play.
  const [name, setName] = useState(() => (/^you$/i.test(loadName().trim()) ? '' : loadName()));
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
      <h1>Jester's Gambit <span className="tag">friends beta</span></h1>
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

      <section className="panel solo-panel">
        <h2>Play against bots</h2>
        <p className="muted">No friends around? Play solo against easy, medium or hard computer players.</p>
        <div className="row">
          <button onClick={onSolo}>Play vs bots</button>
          <button onClick={() => (location.hash = 'extreme')} title="The seal-collecting spin-off: predict your tricks by colour; fewest points win">
            Wizard Extreme (experimental)
          </button>
        </div>
      </section>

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
  const [botLevel, setBotLevel] = useState<BotLevel>('medium');
  const mine = room.players.find((p) => p.id === me);
  const [newName, setNewName] = useState(mine?.name ?? '');
  useEffect(() => setNewName(mine?.name ?? ''), [mine?.name]);
  const notReady = room.players.filter((p) => !p.bot && !p.ready);
  const clash = room.players.some((p) => p.nameTaken);
  const rename = () => {
    const name = newName.trim();
    if (!name || name === mine?.name) return;
    saveName(name);
    send({ t: 'rename', name });
  };
  const link = `${location.origin}${location.pathname}?room=${room.code}`;
  const n = room.players.length;
  const canStart = n >= MIN_PLAYERS && notReady.length === 0 && !clash;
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
              {p.nameTaken && <span className="badge clash" title="Someone who joined earlier already has this name">same name</span>}
              {!p.bot && <span className={`ready-mark ${p.ready ? 'yes' : 'no'}`}>{p.ready ? 'ready' : 'not ready'}</span>}
              {p.bot && <span className="badge bot">bot · {BOT_LEVEL_INFO[p.bot].title.toLowerCase()}</span>}
              {p.bot && isHost && (
                <button className="link remove-bot" aria-label={`Remove ${p.name}`} onClick={() => send({ t: 'removeBot', playerId: p.id })}>
                  remove
                </button>
              )}
            </li>
          ))}
        </ul>
        {isHost && (
          <div className="add-bot">
            <BotLevelPicker value={botLevel} onChange={setBotLevel} name="lobby-bot-level" legend="Add a computer player" />
            <button disabled={n >= MAX_PLAYERS} onClick={() => send({ t: 'addBot', level: botLevel })}>
              Add {BOT_LEVEL_INFO[botLevel].title.toLowerCase()} bot
            </button>
          </div>
        )}
        <p className="muted small">If someone disconnects during the game, a medium bot plays their turns until they come back.</p>
        {n < MIN_PLAYERS && <p className="muted">Waiting for at least {MIN_PLAYERS} players…</p>}

        <div className="you-box">
          <label>
            Your name
            <span className="row">
              <input value={newName} maxLength={20} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && rename()} />
              <button disabled={!newName.trim() || newName.trim() === mine?.name} onClick={rename}>Change name</button>
            </span>
          </label>
          {mine?.nameTaken && (
            <p className="error">Someone in this room is already called {mine.name}. Change your name to get ready.</p>
          )}
          <button
            className={`ready-btn ${mine?.ready ? 'on' : ''}`}
            disabled={!mine || mine.nameTaken}
            onClick={() => send({ t: 'ready', ready: !mine?.ready })}
          >
            {mine?.ready ? "✓ I'm ready (click to undo)" : "I'm ready"}
          </button>
        </div>
      </section>

      <section className="panel">
        <h2>Rules {isHost ? '' : <span className="muted small">(set by the host)</span>}</h2>
        <div className="deck-row" role="radiogroup" aria-label="Game">
          <span className="deck-label">Game</span>
          {([['classic', 'Classic'], ['extreme', 'Wizard Extreme (3–5 players)']] as const).map(([value, label]) => (
            <label key={value} className={`chip ${(s.game ?? 'classic') === value ? 'on' : ''}`}>
              <input type="radio" name="game" checked={(s.game ?? 'classic') === value} disabled={!isHost} onChange={() => update({ game: value })} />
              {label}
            </label>
          ))}
        </div>
        {s.game === 'extreme' ? (
          <>
            <p className="muted">
              Predict your tricks by colour with seals; every trick you win lets you give one back; seals left cost
              points, and the fewest points win. Crimson is always trump. See "How to play".
            </p>
            <label className={`rule-toggle ${s.magicianStart5 ? 'on' : ''}`}>
              <input type="checkbox" checked={s.magicianStart5 ?? false} disabled={!isHost} onChange={(e) => update({ magicianStart5: e.target.checked })} />
              <span className="rule-text">
                <b>Black magician starts at 5</b>
                <span className="rule-desc">{s.magicianStart5 ? 'Variant: 5 minus the black seals the others took.' : 'Standard: 4 minus the black seals the others took.'}</span>
              </span>
            </label>
            <p className="muted">{n >= 3 && n <= 5 ? `${n} players: five colours of 1–${({ 3: 9, 4: 12, 5: 15 } as Record<number, number>)[n]}, 15 cards each · ${n === 3 ? 6 : n} rounds` : 'Wizard Extreme needs 3 to 5 players.'}</p>
          </>
        ) : (
        <>
        <SettingsFields
          playerCount={n}
          preset={s.preset}
          hook={s.forbidBidSumEqualsHandSize}
          mayTrump={s.mayTrumpInsteadOfFollowing}
          trumpRule={s.trumpRule}
          afterWizard={s.colourAfterWizardLead ?? true}
          halfBlind={s.halfBlind ?? false}
          teams={s.teams ?? false}
          sideBets={s.sideBets ?? false}
          doubleEdge={s.doubleEdge ?? false}
          doubleEdgeOnce={s.doubleEdgeOnce ?? false}
          chaos={s.chaos ?? false}
          extraColours={s.extraColours ?? 0}
          cardsPerColour={s.cardsPerColour ?? null}
          rounds={s.rounds ?? null}
          {...(isHost
            ? {
                setPreset: (preset: string) => update({ preset }),
                setHook: (h: boolean) => update({ forbidBidSumEqualsHandSize: h }),
                setMayTrump: (v: boolean) => update({ mayTrumpInsteadOfFollowing: v }),
                setTrumpRule: (trumpRule: TrumpRule) => update({ trumpRule }),
                setAfterWizard: (v: boolean) => update({ colourAfterWizardLead: v }),
                setHalfBlind: (v: boolean) => update({ halfBlind: v }),
                setTeams: (v: boolean) => update({ teams: v }),
                setSideBets: (v: boolean) => update({ sideBets: v }),
                setDoubleEdge: (v: boolean) => update({ doubleEdge: v }),
                setDoubleEdgeOnce: (v: boolean) => update({ doubleEdgeOnce: v }),
                setChaos: (v: boolean) => update({ chaos: v }),
                setExtraColours: (v: number) => update({ extraColours: v }),
                setCardsPerColour: (v: number | null) => update({ cardsPerColour: v }),
                setRounds: (v: number | null) => update({ rounds: v }),
              }
            : {})}
        />
        <DeckInfo playerCount={n} preset={s.preset} extraColours={s.extraColours ?? 0} cardsPerColour={s.cardsPerColour ?? null} rounds={s.rounds ?? null} />
        </>
        )}
      </section>

      {error && <p className="error">{error}</p>}
      <div className="row">
        {isHost ? (
          <button className="primary" disabled={!canStart} onClick={() => send({ t: 'start' })}>
            Start game with {n} players
          </button>
        ) : (
          <p className="muted">{notReady.length === 0 && !clash ? 'Everyone is ready. Waiting for the host to start…' : 'The host can start once everyone is ready.'}</p>
        )}
        {isHost && n >= MIN_PLAYERS && !canStart && (
          <p className="muted small">
            {clash ? 'Two players have the same name; one of them must change it. ' : ''}
            {notReady.length > 0 ? `Waiting for ${notReady.map((p) => p.name).join(', ')} to be ready.` : ''}
          </p>
        )}
        <button className="rules-btn" onClick={onRules}>How to play</button>
        <button onClick={() => send({ t: 'leave' })}>Leave room</button>
      </div>
    </div>
  );
}
