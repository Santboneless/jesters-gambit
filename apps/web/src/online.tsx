// Online play: home (create / join) → lobby → table. All state comes from the server.
import type { OpenRules } from './rules.tsx';
import { CardFan } from './solomenu.tsx';
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_SETTINGS, MAX_PLAYERS, MIN_PLAYERS } from '@wizard/shared-types';
import type { AnyView, ClientAction, ClientMessage, GameSettings, RoomView, ServerMessage } from '@wizard/shared-types';
import { GameConnection, loadName, loadSession, saveName, saveSession } from './connection.ts';
import type { ConnectionStatus } from './connection.ts';
import { DeckInfo, OptionFields, OptionsPanel, BaseRules, activeOptions } from './settings.tsx';
import { Modal } from './dialog.tsx';
import type { MenuOptions } from './menu.tsx';
import { ExtremeTable } from './extreme.tsx';
import { BotLevelPicker, BOT_LEVEL_INFO, botTag } from './bots.tsx';
import type { BotLevel } from '@wizard/game-engine';
import { GameTable } from './table.tsx';
import { LivingCard } from './art/LivingCard.tsx';
import { Sprite } from './art/Pixel.tsx';
import { EMBLEM } from './art/data.ts';
import { say } from './art/theme.ts';
import { LobbyTip } from './intro.tsx';
import { LookPicker, THEME_COLOURS, THEME_ICON } from './lookpicker.tsx';
import type { Card } from '@wizard/game-engine';

const SHOWCASE: Card[] = [
  { id: 'H13', kind: 'number', suit: 'hearts', rank: 13 },
  { id: 'Z1', kind: 'wizard' },
  { id: 'S12', kind: 'number', suit: 'spades', rank: 12 },
  { id: 'N1', kind: 'jester' },
  { id: 'C7', kind: 'number', suit: 'clubs', rank: 7 },
];

const SOLO_CARDS: Card[] = [
  { id: 'solo-goblin', kind: 'number', suit: 'clubs', rank: 2 },
  { id: 'solo-jester', kind: 'jester' },
  { id: 'solo-dragon', kind: 'number', suit: 'hearts', rank: 13 },
];

/** No connection after this long on first load: probably a sleeping free server waking up (B4). */
const WAKE_HINT_AFTER_MS = 4000;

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

export function Online({ onSolo, onRules }: { onSolo: () => void; onRules: OpenRules }) {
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

  // Cold start (B4): free hosts put the server to sleep, and waking it takes up to a minute. Until the
  // first connection, a slow start reads as "waking up", not as a lost connection; the connection keeps
  // retrying by itself (connection.ts).
  const [everOpen, setEverOpen] = useState(false);
  const [slowStart, setSlowStart] = useState(false);
  useEffect(() => {
    if (status === 'open') setEverOpen(true);
  }, [status]);
  useEffect(() => {
    const t = setTimeout(() => setSlowStart(true), WAKE_HINT_AFTER_MS);
    return () => clearTimeout(t);
  }, []);
  const waking = !everOpen && slowStart && status !== 'open';
  const banner = status !== 'open' && (
    <div className="banner" role="status">
      {waking ? 'Waking up the server… (free hosting can take up to a minute)' : !everOpen ? 'Connecting…' : 'Connection lost, reconnecting…'}
    </div>
  );

  if (!room || !me) {
    return (
      <>
        {banner}
        {resuming && status === 'open' ? (
          <div className="setup"><p className="muted">Rejoining your game…</p></div>
        ) : (
          <Home send={send} error={error} connected={status === 'open'} waking={waking} onSolo={onSolo} onRules={onRules} />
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

  const over = view?.phase === 'gameOver';
  const menu: MenuOptions = {
    title: `Online game · room ${room.code}`,
    onRules: () => onRules(view?.kind === 'extreme' ? 'extreme' : 'base'),
    onMainMenu: () => send({ t: 'leave' }),
    ...(over
      ? {}
      : { leaveMessage: 'You leave the room. A bot plays your seat until you join again with the same name and room code.' }),
    ...(isHost && !over ? { onEndForAll: () => send({ t: 'backToLobby' }) } : {}),
  };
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
          turnTitle
          menu={menu}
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
          turnTitle
          nextRoundAt={nextRoundAt}
          disabled={status !== 'open'}
          error={error}
          menu={menu}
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

function Home({ send, error, connected, waking, onSolo, onRules }: {
  send: (m: ClientMessage) => void;
  error: string | null;
  connected: boolean;
  /** No connection yet after a few seconds: a free host is probably starting up (B4). */
  waking: boolean;
  onSolo: () => void;
  onRules: OpenRules;
}) {
  // "You" is the solo-mode placeholder, not a real name: don't carry it into online play.
  const [name, setName] = useState(() => (/^you$/i.test(loadName().trim()) ? '' : loadName()));
  const [code, setCode] = useState(roomFromUrl);
  const invited = roomFromUrl() !== '';
  const [theme, setTheme] = useState(false);
  // The cards on show come to life one after another.
  const [cue, setCue] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setCue((n) => n + 1), 2600);
    return () => clearInterval(t);
  }, []);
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
    <div className="setup home">
      <header className="hero">
        <h1>Jester's Gambit <span className="tag">friends beta</span></h1>
        <div className="showcase" aria-hidden="true">
          {SHOWCASE.map((c, i) => (
            <span key={c.id} className="cardwrap"><LivingCard card={c} cue={cue % SHOWCASE.length === i ? cue : -1} /></span>
          ))}
        </div>
        <p className="hero-line">{say("Bid exactly the tricks you'll win. Wizards always win, Jesters never do.")}</p>
      </header>

      <div className={`choices ${invited ? 'invited' : ''}`}>
        <section className="panel choice" aria-labelledby="choice-solo">
          <h2 id="choice-solo">Solo</h2>
          <p className="muted">Story mode with nine bosses, or free play against bots.</p>
          <div className="choice-art" aria-hidden="true"><CardFan cards={SOLO_CARDS} /></div>
          <button className={invited ? '' : 'primary'} onClick={onSolo}>Play solo</button>
        </section>
        <section className="panel choice" aria-labelledby="choice-multi">
          <h2 id="choice-multi">Multiplayer</h2>
          <p className="muted">Create a room and send your friends the link, or join with a code.</p>
          <label>
            Your name
            <input
              value={name}
              maxLength={20}
              autoFocus={invited}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && ok && (code.length === 4 ? join() : create())}
              placeholder="e.g. Sam"
            />
          </label>
          <button className={invited ? '' : 'primary'} disabled={!ok} onClick={create}>Create room</button>
          <div className="join-row">
            <label>
              Room code
              <input
                value={code}
                maxLength={4}
                className="code-input"
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                onKeyDown={(e) => e.key === 'Enter' && ok && code.length === 4 && join()}
                placeholder="ABCD"
              />
            </label>
            <button className={invited ? 'primary' : ''} disabled={!ok || code.length !== 4} onClick={join}>Join</button>
          </div>
          <p className="muted small link-note" role="status">
            {connected ? '' : waking ? 'The server is waking up: these buttons unlock by themselves in a moment.' : 'Connecting to the server…'}
          </p>
        </section>
      </div>

      <div className="home-foot">
        <button className="rules-btn" onClick={() => onRules()}>
          <Sprite rows={EMBLEM} size={26} smooth /> How to play
        </button>
        <button className="rules-btn" aria-haspopup="dialog" onClick={() => setTheme(true)}>
          <Sprite rows={THEME_ICON} palette={THEME_COLOURS} size={26} smooth /> Theme
        </button>
      </div>
      {theme && <LookPicker onClose={() => setTheme(false)} />}

      {error && <p className="error">{error}</p>}
    </div>
  );
}

function Lobby({ room, me, isHost, send, error, onRules }: {
  room: RoomView;
  me: string;
  isHost: boolean;
  send: (m: ClientMessage) => void;
  error: string | null;
  onRules: OpenRules;
}) {
  const [copied, setCopied] = useState(false);
  /** The clipboard is blocked (e.g. no HTTPS): show the link to copy by hand. */
  const [copyBox, setCopyBox] = useState(false);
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
  // Rooms saved by an older server may miss newer settings.
  const s = { ...DEFAULT_SETTINGS, ...room.settings };
  const update = (patch: Partial<GameSettings>) => send({ t: 'settings', settings: { ...s, ...patch } });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyBox(true);
    }
  };

  return (
    <div className="setup setup-wide lobby">
      <header className="setup-head">
        <h1>Room <span className="room-code">{room.code}</span></h1>
        <div className="invite">
          <input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Invite link" />
          <button onClick={copy}>{copied ? 'Copied!' : 'Copy invite link'}</button>
        </div>
      </header>
      <LobbyTip onLearn={() => onRules('tutorial', 'goal')} />

      <div className="setup-cols">
      {/* Your name and "I'm ready" first: the one thing everyone in the room has to do. */}
      <div className="setup-col">
        <section className="panel you-box" aria-label="You">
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
        </section>
      <section className="panel">
        <h2>Players ({n})</h2>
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
        {n > 6 && <p className="muted small">{n} players: the bigger deck for big tables is used (up to {MAX_PLAYERS} players).</p>}
      </section>
      </div>

      <section className="panel">
        <h2>Rules {isHost ? '' : <span className="muted small">(set by the host)</span>}</h2>
        {s.game !== 'extreme' && <BaseRules><DeckInfo playerCount={n} settings={s} /></BaseRules>}
        <OptionsPanel active={activeOptions(s, n)} forceOpen={s.game === 'extreme'} onRules={onRules}>
          <div className="deck-row" role="radiogroup" aria-label="Game">
            <span className="deck-label">Game</span>
            {([['classic', 'Classic'], ['extreme', 'Wizard Extreme (3–5 players)']] as const).map(([value, label]) => (
              <label key={value} className={`chip ${s.game === value ? 'on' : ''}`}>
                <input type="radio" name="game" checked={s.game === value} disabled={!isHost} onChange={() => update({ game: value })} />
                {label}
              </label>
            ))}
          </div>
          {s.game === 'extreme' ? (
            <>
              <p className="muted">
                Predict your tricks by colour with seals; every trick you win lets you give one back; seals left cost
                points, and the fewest points win. Crimson is always trump.
              </p>
              <label className={`rule-toggle ${s.magicianStart5 ? 'on' : ''}`}>
                <input type="checkbox" checked={s.magicianStart5} disabled={!isHost} onChange={(e) => update({ magicianStart5: e.target.checked })} />
                <span className="rule-text">
                  <b>Black magician starts at 5</b>
                  <span className="rule-desc">{s.magicianStart5 ? 'Easier: 5 minus the black seals the others took. Whoever goes first will want it.' : 'Standard: 7 minus the black seals the others took.'}</span>
                </span>
              </label>
            </>
          ) : (
            <>
              <p className="muted small">Big tables: with 7 to 12 players in the room, the game uses the expanded deck.</p>
              <OptionFields settings={s} playerCount={n} {...(isHost ? { onChange: update } : {})} />
            </>
          )}
        </OptionsPanel>
        {s.game === 'extreme' && (
          <p className="muted">{n >= 3 && n <= 5 ? `${n} players: five colours of 1–${({ 3: 9, 4: 12, 5: 15 } as Record<number, number>)[n]}, 15 cards each · ${n === 3 ? 6 : n} rounds` : 'Wizard Extreme needs 3 to 5 players.'}</p>
        )}
      </section>
      </div>

      {error && <p className="error">{error}</p>}
      <div className="row setup-actions">
        {isHost ? (
          <button className="primary" disabled={!canStart} onClick={() => send({ t: 'start' })}>
            Start game with {n} {n === 1 ? 'player' : 'players'}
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
        <button className="rules-btn" onClick={() => onRules()}>How to play</button>
        <button onClick={() => send({ t: 'leave' })}>Leave room</button>
      </div>
      {copyBox && (
        <Modal title="Copy the invite link" onClose={() => setCopyBox(false)}>
          <p className="modal-body">Your browser didn't let us copy it. Select the link and copy it, then send it to your friends.</p>
          <input readOnly value={link} data-autofocus onFocus={(e) => e.target.select()} aria-label="Invite link" />
          <div className="modal-actions">
            <button className="primary" onClick={() => setCopyBox(false)}>Done</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
