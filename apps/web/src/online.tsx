// Online play: home (create / join) → lobby → table. All state comes from the server.
import type { OpenRules } from './howto.tsx';
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_SETTINGS, MAX_PLAYERS, MIN_PLAYERS } from '@wizard/shared-types';
import type { AnyView, ClientAction, ClientMessage, GameSettings, RoomView, ServerMessage } from '@wizard/shared-types';
import { GameConnection, firstServer, loadName, loadSession, onNameSaved, readLink, rememberServer, roomFromUrl, saveName, saveSession, seatElsewhere } from './connection.ts';
import type { ConnectionStatus, GameServer } from './connection.ts';
import { desktop, storage } from './platform.ts';
import { anyUntold } from './newer.ts';
import { NewTag } from './modesign.tsx';
import { SEALED } from './modes.ts';
import { GameFacts, GameLength, OptionFields, OptionsPanel, Problem, SealedOptions, activeOptions, problemOf } from './settings.tsx';
import { LessonButton, WatchButton } from './watch.tsx';
import { Modal } from './dialog.tsx';
import type { MenuOptions } from './menu.tsx';
import { BOT_PLAYING, BotLevelPicker, BOT_LEVEL_INFO, botTag } from './bots.tsx';
import { ChatButton, useChat } from './chatstate.tsx';
import type { Chat } from './chatstate.tsx';
import type { BotLevel, PlayedGame } from '@wizard/game-engine';
import { BotHasYourSeat, LetABotPlay, RemovePerson } from './idle.tsx';
import { Later, PARTS, Soon, fetchEarly } from './later.tsx';
import { LivingCard } from './art/LivingCard.tsx';
import { Sprite } from './art/Pixel.tsx';
import { EMBLEM } from './art/data.ts';
import { HOME_SIGNS } from './art/homesigns.ts';
import { STATS_ICON, countNow, useStats } from './stats.ts';
import { say } from './art/theme.ts';
import { LobbyTip } from './intro.tsx';
import { THEME_COLOURS } from './lookpicker.tsx';
import { COG_COLOURS, COG_ICON, CUP_ICON, ICON_COLOURS } from './menuicons.ts';
import { rankKey } from './rankkey.ts';
import type { Ranking } from './ranked.tsx';
import { play } from './fx/audio.ts';
import type { Card } from '@wizard/game-engine';

const SHOWCASE: Card[] = [
  { id: 'H13', kind: 'number', suit: 'hearts', rank: 13 },
  { id: 'Z1', kind: 'wizard' },
  { id: 'S12', kind: 'number', suit: 'spades', rank: 12 },
  { id: 'N1', kind: 'jester' },
  { id: 'C7', kind: 'number', suit: 'clubs', rank: 7 },
];

/** What a new game mode is worth if nobody finds it: these are one click away (D-158). Their pages are the words after "#". */
const STRAIGHT = [
  { id: 'road', name: 'The Road', line: 'Up to 15 bosses, one life' },
  { id: 'daily', name: 'Daily deal', line: 'The same cards for everybody' },
  { id: 'weekly', name: 'Weekly challenge', line: 'One game with odd rules' },
] as const;

/** If the table can't be loaded (later.tsx). */
const SEAT = 'Your seat at the table is kept.';

/** No connection after this long on first load: probably a sleeping free server waking up (B4). */
const WAKE_HINT_AFTER_MS = 4000;

let actionCounter = 0;
const newActionId = () => `${Date.now().toString(36)}-${(actionCounter++).toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

function setUrlRoom(code: string | null): void {
  if (desktop) return;
  const url = new URL(location.href);
  if (code) url.searchParams.set('room', code);
  else url.searchParams.delete('room');
  history.replaceState(null, '', url);
}

export function Online({ onSolo, onRules, onSettings, onRoom }: { onSolo: () => void; onRules: OpenRules; onSettings: () => void; /** Which room you are in now, if any. */ onRoom: (room: RoomView['status'] | null) => void }) {
  /** The server to talk to. The program may have none yet (D-097): then the home page asks for one. */
  const [server, setServer] = useState<GameServer | null>(firstServer);
  /** What to do as soon as the new server answers. */
  const pending = useRef<ClientMessage | null>(null);
  /** The room to open at our own table if the seat we had there is gone. */
  const otherwise = useRef<ClientMessage | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [room, setRoom] = useState<RoomView | null>(null);
  const [view, setView] = useState<AnyView | null>(null);
  /** For your statistics (D-110): which game this is, and the rounds a bot played for you. */
  const [game, setGame] = useState<{ id: string; botRounds: number[] } | null>(null);
  /** The moment of the game that `view` shows. A move says for which one it was meant. */
  const [step, setStep] = useState<string | undefined>();
  /** Local time at which the server will deal the next round (during a round break). */
  const [nextRoundAt, setNextRoundAt] = useState<number | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resuming, setResuming] = useState(() => loadSession() !== null && !seatElsewhere());
  /** How good the bots in the room are. */
  const levels = useRef<Record<string, BotLevel>>({});
  const conn = useRef<GameConnection | null>(null);
  const errorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Ranked play (R01).
  const [ranked, setRanked] = useState(false);
  const [ranking, setRanking] = useState<Ranking | null>(null);
  const [others, setOthers] = useState<number | null>(null);
  /** Bots that take the empty seats if nobody else comes: when (local time), and their rating. */
  const [bots, setBots] = useState<{ at: number; rating: number } | null>(null);
  /** When the player to act runs out of time (local time). */
  const [turnEndsAt, setTurnEndsAt] = useState<number | null>(null);
  const inRoom = useRef(false);
  inRoom.current = room !== null;
  /** Looking for a match under this name: it goes on after a lost connection. */
  const looking = useRef<string | null>(null);
  const chat = useChat((msg) => conn.current?.send(msg) ?? false);

  /** `stays`: whoever wasn't looking at the page finds it when they come back. */
  const showError = (m: string, stays = false) => {
    setError(m.charAt(0).toUpperCase() + m.slice(1));
    if (errorTimer.current) clearTimeout(errorTimer.current);
    errorTimer.current = stays ? null : setTimeout(() => setError(null), 5000);
  };
  const outOfRoom = () => {
    saveSession(null);
    setRoom(null);
    setView(null);
    setMe(null);
    setResuming(false);
  };
  useEffect(() => {
    if (!server) return;
    const onMessage = (msg: ServerMessage) => {
      chat.receive(msg); // the same function on every render
      switch (msg.t) {
        case 'joined':
          otherwise.current = null;
          setError(null);
          saveSession({ token: msg.token, code: msg.code });
          setUrlRoom(msg.code);
          setMe(msg.playerId);
          setResuming(false);
          if (looking.current) play('select');
          looking.current = null;
          setOthers(null);
          break;
        case 'room':
          setRoom(msg.room);
          levels.current = Object.fromEntries(msg.room.players.flatMap((p) => (p.bot ? [[p.id, p.bot]] : [])));
          setRanked(!!msg.room.ranked); // where to go when it is over
          break;
        case 'game':
          setView(msg.view);
          setStep(msg.step);
          setGame(msg.gameId ? { id: msg.gameId, botRounds: msg.botRounds ?? [] } : null);
          setNextRoundAt(msg.nextRoundInMs !== undefined ? Date.now() + msg.nextRoundInMs : null);
          setTurnEndsAt(msg.turnEndsInMs !== undefined ? Date.now() + msg.turnEndsInMs : null);
          break;
        case 'ranking':
          setRanking(msg);
          break;
        case 'queue':
          if (msg.others === null) looking.current = null;
          else if (inRoom.current) {
            // Asked for on a line that was dead: the server knows nothing of the match before, and doesn't say "left".
            setUrlRoom(null);
            outOfRoom();
          }
          setOthers(msg.others);
          setBots(msg.bots ? { at: Date.now() + msg.bots.inMs, rating: msg.bots.rating } : null);
          break;
        case 'left':
          if (!seatElsewhere()) setUrlRoom(null); // an invitation to another room stays
          outOfRoom();
          break;
        case 'error':
          if (msg.code === 'CHAT_TOO_FAST') break; // shown in the chat
          if (msg.code === 'SESSION_EXPIRED' && otherwise.current) conn.current?.send(otherwise.current);
          else if (msg.code === 'SESSION_EXPIRED') showError('Your previous game is no longer available.');
          else showError(msg.message, msg.code === 'REMOVED');
          break;
        case 'missed': {
          const { view, gameId: id, botRounds } = msg;
          const you = view.you;
          if (!you) break;
          // Who sat there then: they may have left the room by now.
          const others = view.players.filter((p) => p.id !== you);
          const against = others.some((p) => !p.bot) ? 'people' : 'bots';
          const bots = others.flatMap((p) => (p.bot && levels.current[p.id]) || []);
          // Loaded only for this: the first page is there without it (D-107). Before the numbers: what the table finds in them when it is loaded counts as old.
          void import('./achieved.ts').then((m) => m.lookBack({ id, botRounds, against, bots, view })).catch(() => {}).then(() => {
            if (view.kind === 'classic') countNow({ id, botRounds, you, config: view.config, history: view.history, against, won: view.phase === 'gameOver' ? view.winner === you : null });
          });
          break;
        }
        case 'ping':
          break;
      }
    };
    setStatus('connecting');
    const c = new GameConnection(server.origin, onMessage, (s) => {
      setStatus(s);
      if (s === 'open' && looking.current) c.send({ t: 'queue', key: rankKey(server.origin), name: looking.current });
      if (s !== 'open' || !pending.current) return;
      c.send(pending.current);
      pending.current = null;
    });
    conn.current = c;
    return () => {
      conn.current = null;
      c.close();
    };
  }, [server?.origin]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Goes to another server, and does this there first. */
  const moveTo = (next: GameServer | null, first: ClientMessage | null = null) => {
    if (server?.own && !next?.own) void desktop?.closeTable();
    saveSession(null);
    conn.current?.forget();
    rememberServer(next);
    setResuming(false);
    setEverOpen(false);
    if (next && next.origin === server?.origin && status === 'open') {
      if (first) send(first);
      return;
    }
    pending.current = first;
    setServer(next);
  };
  const openTable = async (name: string) => {
    try {
      const t = await desktop!.openTable();
      const own: GameServer = { origin: t.origin, link: `${t.links[0] ?? t.origin}/`, own: true };
      const create: ClientMessage = { t: 'create', name };
      if (!loadSession()) return moveTo(own, create);
      // The program was closed in the middle of a game at this table: the table has kept it, and our seat (connection.ts).
      otherwise.current = create;
      rememberServer(own);
      setServer(own);
    } catch (e) {
      showError(`The table could not be opened: ${(e as Error).message}`);
    }
  };

  // The table is loaded while everybody is still in the lobby: nobody waits for it when the cards are dealt.
  const kind = room?.settings.game;
  useEffect(() => { if (kind) fetchEarly(kind === 'extreme' ? PARTS.extreme : PARTS.table); }, [kind]);

  const place = room?.status ?? null;
  useEffect(() => {
    onRoom(place);
    return () => onRoom(null);
  }, [place]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = (msg: ClientMessage) => {
    if (conn.current?.send(msg)) return;
    if (msg.t !== 'leave') return showError('Not connected, retrying…');
    // Without a line it is enough to forget the seat: the server sees that you are away.
    conn.current?.forget();
    setUrlRoom(null);
    outOfRoom();
  };
  const act = (action: ClientAction) => send({ t: 'action', actionId: newActionId(), action, ...(step ? { step } : {}) });
  const findMatch = (name: string) => {
    looking.current = name;
    conn.current?.forget(); // after a lost line the search goes on, not the match that is over
    send({ t: 'queue', key: rankKey(server!.origin), name });
  };
  const stopLooking = () => {
    looking.current = null;
    setOthers(null);
    conn.current?.send({ t: 'unqueue' });
  };
  const leaveRanked = () => {
    if (others !== null) stopLooking();
    setRanked(false);
  };
  // The ranked page always shows the latest: when it opens, and when the connection comes back.
  const onRankedPage = ranked && !room && status === 'open' && server !== null;
  useEffect(() => {
    if (onRankedPage) conn.current?.send({ t: 'ranking', key: rankKey(server!.origin) });
  }, [onRankedPage]); // eslint-disable-line react-hooks/exhaustive-deps
  // A match that goes on without you ends some time: then there is nothing to go back to, and a new rating.
  const awaited = onRankedPage && !!ranking?.inMatch;
  useEffect(() => {
    if (!awaited) return;
    const t = setInterval(() => conn.current?.send({ t: 'ranking', key: rankKey(server!.origin) }), 3000);
    return () => clearInterval(t);
  }, [awaited]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const banner = server && status !== 'open' && (
    <div className="banner" role="status">
      {waking ? 'Waking up the server… (free hosting can take up to a minute)' : !everOpen ? 'Connecting…' : 'Connection lost, reconnecting…'}
    </div>
  );

  const against = room?.players.some((p) => !p.bot && p.id !== me) ? 'people' : 'bots';
  /** For the achievements (D-131). */
  const record = room && game ? { ...game, against, bots: room.players.flatMap((p) => p.bot ?? []) } as const : null;
  const played = room && game && view?.kind === 'classic' && view.you ? {
    id: game.id, botRounds: game.botRounds, you: view.you, config: view.config, history: view.history, against,
    won: view.phase === 'gameOver' ? view.winner === view.you : null,
  } as const : null;

  if (!room || !me) {
    return (
      <>
        {banner}
        {resuming && status === 'open' ? (
          <div className="setup"><p className="muted">Rejoining your game…</p></div>
        ) : ranked && server ? (
          <Later part={PARTS.ranked} onBack={leaveRanked}>
            {({ RankedPage }) => <RankedPage ranking={ranking} others={others} bots={bots} connected={status === 'open'} error={error} onPlay={findMatch} onStop={stopLooking} onBack={leaveRanked} />}
          </Later>
        ) : (
          <Home resuming={resuming} onRanked={() => { setRanking(null); setRanked(true); }} send={send} error={error} connected={status === 'open'} waking={waking} onSolo={onSolo} onRules={onRules} onSettings={onSettings}
            server={server} onServer={moveTo} onOpenTable={openTable} />
        )}
      </>
    );
  }

  const isHost = room.players.find((p) => p.id === me)?.isHost ?? false;
  // Offline humans; once a bot stands in for one, their seat shows "BOT PLAYING" instead.
  const offline = new Set(room.players.filter((p) => !p.connected && !p.standIn).map((p) => p.id));
  const seatTags = Object.fromEntries(
    room.players.flatMap((p) => (p.bot ? [[p.id, room.ranked ? `BOT · ${room.ranked.ratings[p.id]}` : botTag(p.bot)]] : p.standIn ? [[p.id, BOT_PLAYING]] : room.ranked ? [[p.id, String(room.ranked.ratings[p.id] ?? '')]] : [])),
  );

  const over = view?.phase === 'gameOver';
  const menu: MenuOptions = {
    title: room.ranked ? 'Ranked match' : `Online game · room ${room.code}`,
    onRules: () => onRules(view?.kind === 'extreme' ? 'extreme' : 'glance'),
    onMainMenu: () => send({ t: 'leave' }),
    beside: { label: 'Chat', button: <ChatButton chat={chat} /> },
    ...(over
      ? {}
      : { leaveMessage: room.ranked ? 'A bot plays for you until you come back (Ranked play, Back to your match). If you stay away to the end, you are placed last.' : 'You leave the room. A bot plays your seat until you join again with the same name and room code.' }),
    ...(isHost && !over ? { onEndForAll: () => send({ t: 'backToLobby' }) } : {}),
  };
  /** A bot has your seat because you didn't move (D-156). In a ranked match the clock says so. */
  const botHasYours = !banner && !room.ranked && !over && room.players.find((p) => p.id === me)?.standIn && <BotHasYourSeat onBack={() => send({ t: 'back' })} />;
  const late = <LetABotPlay room={room} me={me} actor={view?.currentPlayer ?? null} step={step} send={send} />;
  const afterGame = room.ranked ? (
    <Soon part={PARTS.ranked}>
      {({ RankedOutcome }) => <RankedOutcome results={room.ranked!.results} players={room.players} me={me} onAgain={() => findMatch(loadName() || 'Player')} onLeave={() => send({ t: 'leave' })} />}
    </Soon>
  ) : isHost ? (
    <button className="primary" onClick={() => send({ t: 'backToLobby' })}>Back to lobby</button>
  ) : (
    <p className="muted">Waiting for the host to start another game…</p>
  );
  if (room.status === 'inGame' && view?.kind === 'extreme') {
    return (
      <>
        {banner}
        {botHasYours}
        <Later part={PARTS.extreme} note={SEAT}>
          {({ ExtremeTable }) => (
            <ExtremeTable
              view={view}
              onAction={(a) => a.type !== 'startNextRound' && act(a)}
              error={error}
              offline={offline}
              seatTags={seatTags}
              turnTitle
              disabled={status !== 'open'}
              menu={menu}
              late={late}
              record={record}
              roundOverExtra={<p className="muted">The next round is dealt in a few seconds…</p>}
              gameOverExtra={afterGame}
            />
          )}
        </Later>
        <Soon part={PARTS.chat}>{({ TableChat }) => <TableChat chat={chat} me={me} code={room.code} players={room.players} />}</Soon>
      </>
    );
  }
  if (room.status === 'inGame' && view && view.kind !== 'extreme') {
    return (
      <>
        {banner}
        {botHasYours}
        {!banner && room.ranked && !over && (
          <Soon part={PARTS.ranked}>
            {({ RankedClock }) => <RankedClock endsAt={turnEndsAt} myTurn={view.currentPlayer === me} standIn={room.players.find((p) => p.id === me)?.standIn ?? false} onBack={() => send({ t: 'back' })} />}
          </Soon>
        )}
        <Later part={PARTS.table} note={SEAT}>
          {({ GameTable }) => (
            <>
            <Counted game={played} />
            <GameTable
              view={view}
              onAction={act}
              offline={offline}
              seatTags={seatTags}
              turnTitle
              nextRoundAt={nextRoundAt}
              record={record}
              disabled={status !== 'open'}
              error={error}
              menu={menu}
              late={late}
              gameOverExtra={afterGame}
            />
            </>
          )}
        </Later>
        <Soon part={PARTS.chat}>{({ TableChat }) => <TableChat chat={chat} me={me} code={room.code} players={room.players} />}</Soon>
      </>
    );
  }

  return (
    <>
      {banner}
      <Lobby room={room} me={me} isHost={isHost} send={send} error={error} onRules={onRules} server={server!} chat={chat} />
    </>
  );
}

/**
 * For your statistics. Only together with the table: it brings the achievements, and what they find in the numbers when they are
 * loaded counts as old. After a reload at the end of a game that was the game itself, and its results said nothing.
 */
function Counted({ game }: { game: PlayedGame | null }) {
  useStats(game);
  return null;
}

function Home({ resuming, onRanked, send, error, connected, waking, onSolo, onRules, onSettings, server, onServer, onOpenTable }: {
  /** Your seat is still being asked for. */
  resuming: boolean;
  onRanked: () => void;
  send: (m: ClientMessage) => void;
  error: string | null;
  connected: boolean;
  /** No connection yet after a few seconds: a free host is probably starting up (B4). */
  waking: boolean;
  onSolo: () => void;
  onRules: OpenRules;
  onSettings: () => void;
  server: GameServer | null;
  onServer: (s: GameServer | null, first?: ClientMessage) => void;
  onOpenTable: (name: string) => Promise<void>;
}) {
  /** An achievement from a game that you left: nobody has told you yet. */
  const [fresh] = useState(anyUntold);
  // "You" is the solo-mode placeholder, not a real name: don't carry it into online play.
  const [name, setName] = useState(() => (/^you$/i.test(loadName().trim()) ? '' : loadName()));
  useEffect(() => onNameSaved(setName), []);
  const [code, setCode] = useState(roomFromUrl);
  /** They came with an invite link: a name and one button (D-143). Everything else is one click away. */
  const [invited, setInvited] = useState(() => roomFromUrl().length === 4);
  // The room in the address was the one with your seat, and it is gone: nobody invites you there any more. (The answer can be there
  // before this page was ever put away for "Rejoining your game".)
  useEffect(() => { if (!resuming && !roomFromUrl()) { setInvited(false); setCode(''); } }, [resuming]);
  const seat = seatElsewhere();
  // The cards on show come to life one after another.
  const [cue, setCue] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setCue((n) => n + 1), 2600);
    return () => clearInterval(t);
  }, []);
  const ok = name.trim().length > 0 && connected;
  /** What went wrong stands right below the field and the button, and comes into sight on a small screen. */
  const note = error && <span className="error" ref={(el) => el?.scrollIntoView({ block: 'nearest' })}>{error}</span>;
  /** The program: an invite link, or the address of a server. */
  const [link, setLink] = useState('');
  const target = readLink(link);
  const follow = () => {
    if (!target || !name.trim()) return;
    saveName(name.trim());
    onServer(target.server, target.code.length === 4 ? { t: 'join', code: target.code, name } : undefined);
  };

  const create = () => {
    saveName(name.trim());
    send({ t: 'create', name });
  };
  const join = () => {
    saveName(name.trim());
    send({ t: 'join', code, name });
  };
  /** Invited, and Enter pressed before the line was there: that is not forgotten, or nothing would seem to happen. */
  const [joinSoon, setJoinSoon] = useState(false);
  useEffect(() => {
    if (!joinSoon || !connected) return;
    setJoinSoon(false);
    if (invited && ok) join();
  }, [joinSoon, connected]); // eslint-disable-line react-hooks/exhaustive-deps
  const wait = waking ? 'The server is waking up: these buttons unlock by themselves in a moment.' : 'Connecting to the server…';
  const notNow = () => {
    setUrlRoom(null);
    setCode('');
    setInvited(false);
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
        <p className="hero-line">{say("Bid exactly the tricks you'll win. Sorcerers always win, Jesters never do.")}</p>
      </header>

      {invited ? (
        <section className="panel choice invited" aria-labelledby="choice-join">
          <h2 id="choice-join">You are invited to room {code}</h2>
          {seat && (
            <p className="muted">
              You were in room {seat.code}: its code and the same name also lead back later.{' '}
              <button className="link" disabled={!connected} onClick={() => send({ t: 'resume', token: seat.token })}>Back to room {seat.code}</button>
            </p>
          )}
          <label>
            Your name
            <input value={name} maxLength={20} autoFocus enterKeyHint="go" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) { if (ok) join(); else setJoinSoon(true); } }} placeholder="e.g. Sam" />
          </label>
          <button className="primary" disabled={!ok} onClick={join}>Join</button>
          <p className="muted small link-note" role="status">{note ? <>{note} </> : connected ? '' : wait}</p>
          <button className="link" onClick={notNow}>Not now: to the menu</button>
        </section>
      ) : (
      <div className="choices">
        <section className="panel choice" aria-labelledby="choice-solo">
          <h2 id="choice-solo">Solo</h2>
          <p className="muted">Nine bosses, free play against bots with eight twists, and more:</p>
          <button className="primary" onClick={onSolo}>Play solo</button>
          <ul className="straight-to" aria-label="Straight to">
            {STRAIGHT.map(({ id, name, line }) => (
              <li key={id}><button onClick={() => (location.hash = id)}><Sprite rows={HOME_SIGNS[id]} /><span><b>{name}{id === 'road' && !storage.get('jg-road') && <> <span className="new-tag">New</span></>}</b><span className="muted">{line}</span></span></button></li>
            ))}
          </ul>
        </section>
        <section className="panel choice" aria-labelledby="choice-multi">
          <h2 id="choice-multi">Multiplayer</h2>
          <p className="muted">{server ? 'Create a room and send your friends the link, or join with a code.' : 'Open a table for your friends, or join theirs with the link they sent you.'}</p>
          <label>
            Your name
            <input
              value={name}
              maxLength={20}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && ok && (code.length === 4 ? join() : create())}
              placeholder="e.g. Sam"
            />
          </label>
          {!server ? (
            <>
              <button className="primary" disabled={!name.trim()} onClick={() => { saveName(name.trim()); void onOpenTable(name); }}>{loadSession() ? 'Back to your table' : 'Open a table'}</button>
              <p className="muted small">The table is on this computer. Friends on the same Wi-Fi join with your link, in a browser or in this program.</p>
              <div className="join-row">
                <label>
                  Invite link
                  <input value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && follow()} placeholder="Paste it here" spellCheck={false} />
                </label>
                <button disabled={!name.trim() || !target} onClick={follow}>{target && !target.code ? 'Connect' : 'Join'}</button>
              </div>
              <p className="muted small link-note" role="status">{note ?? (link.trim() && !target ? "That doesn't look like a link." : '')}</p>
            </>
          ) : (
            <>
              <button className="primary" disabled={!ok} onClick={create}>Create room</button>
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
                <button disabled={!ok || code.length !== 4} onClick={join}>Join</button>
              </div>
              <p className="muted small link-note" role="status">
                {note ? <>{note} </> : connected ? '' : wait}
                {desktop && <> Table: {server.own ? 'this computer' : new URL(server.origin).host}. <button className="link" onClick={() => onServer(null)}>Change</button></>}
              </p>
              {/* On a table of your own there is nobody to be matched with. */}
              {!server.own && <button className="ranked-btn" onClick={onRanked}>Ranked play</button>}
            </>
          )}
        </section>
      </div>
      )}

      <div className="home-foot">
        <button className="rules-btn" onClick={() => onRules()}>
          <Sprite rows={EMBLEM} size={26} smooth /> How to play
        </button>
        {!invited && <>
          <button className="rules-btn" onClick={() => (location.hash = 'achievements')}>
            <Sprite rows={CUP_ICON} palette={ICON_COLOURS} size={26} smooth /> Achievements{fresh && <> <NewTag /></>}
          </button>
          <button className="rules-btn" onClick={() => (location.hash = 'stats')}>
            <Sprite rows={STATS_ICON} palette={THEME_COLOURS} size={26} smooth /> Statistics
          </button>
          <button className="rules-btn" aria-haspopup="dialog" onClick={onSettings}>
            <Sprite rows={COG_ICON} palette={COG_COLOURS} size={26} smooth /> Settings
          </button>
        </>}
        {desktop && <button className="rules-btn" onClick={() => desktop!.quit()}>Quit</button>}
      </div>
    </div>
  );
}

function Lobby({ room, me, isHost, send, error, onRules, server, chat }: {
  room: RoomView;
  me: string;
  isHost: boolean;
  send: (m: ClientMessage) => void;
  error: string | null;
  onRules: OpenRules;
  server: GameServer;
  chat: Chat;
}) {
  const [copied, setCopied] = useState(false);
  /** The clipboard is blocked (e.g. no HTTPS): show the link to copy by hand. */
  const [copyBox, setCopyBox] = useState(false);
  const [botLevel, setBotLevel] = useState<BotLevel>('medium');
  const mine = room.players.find((p) => p.id === me);
  const [newName, setNewName] = useState(mine?.name ?? '');
  useEffect(() => setNewName(mine?.name ?? ''), [mine?.name]);
  const notReady = room.players.filter((p) => !p.bot && !p.ready);
  const others = notReady.filter((p) => p.id !== me);
  const clash = room.players.some((p) => p.nameTaken);
  const rename = () => {
    const name = newName.trim();
    if (!name || name === mine?.name) return;
    saveName(name);
    send({ t: 'rename', name });
  };
  const link = `${server.link}?room=${room.code}`;
  const n = room.players.length;
    // Rooms saved by an older server may miss newer settings.
  const s = { ...DEFAULT_SETTINGS, ...room.settings };
  /** What you asked for last: on a slow line the room doesn't show it yet, and the next choice must not take it back. */
  const asked = useRef<{ settings: GameSettings; at: number } | null>(null);
  const update = (patch: Partial<GameSettings>) => {
    const settings = { ...(asked.current && Date.now() - asked.current.at < 5000 ? asked.current.settings : s), ...patch };
    asked.current = { settings, at: Date.now() };
    send({ t: 'settings', settings });
  };
  const problem = problemOf(s, n);
  const canStart = !problem && notReady.length === 0 && !clash;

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
    <div className="setup setup-wide roomy game-setup lobby">
      <header className="setup-head">
        <h1>Room <span className="room-code">{room.code}</span></h1>
        <div className="invite">
          {isHost && <input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Invite link" />}
          <button onClick={copy}>{copied ? 'Copied!' : 'Copy invite link'}</button>
        </div>
        {server.own && <p className="muted small">For friends on the same Wi-Fi. The table is open as long as this program runs.</p>}
      </header>
      <LobbyTip onLearn={() => onRules('start', 'goal')} />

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
            className={`ready-btn ${mine?.ready ? 'on' : 'primary'}`}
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
              {!p.bot && isHost && p.id !== me && <RemovePerson name={p.name} onRemove={() => send({ t: 'remove', playerId: p.id })} />}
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
        {isHost && <p className="muted small">If someone disconnects during the game, a medium bot plays their turns until they come back.</p>}
        {n < MIN_PLAYERS && <p className="muted">Waiting for at least {MIN_PLAYERS} players…</p>}
      </section>
      </div>

      <div className="setup-col">
      <section className="panel" aria-labelledby="lobby-game">
        <h2 id="lobby-game">The game {isHost ? '' : <span className="muted small">(set by the host)</span>}</h2>
        <div className="game-kind" role="radiogroup" aria-label="Game">
          {([['classic', "Jester's Gambit"], ['extreme', SEALED.name]] as const).map(([value, label]) => (
            <label key={value} className={`chip ${s.game === value ? 'on' : ''}`}>
              <input type="radio" name="game" checked={s.game === value} disabled={!isHost} onChange={() => update({ game: value })} />
              <b>{label}</b>
            </label>
          ))}
        </div>
        <GameLength settings={s} playerCount={n} onChange={isHost ? update : undefined} />
        <GameFacts playerCount={n} settings={s} />
      </section>
      <OptionsPanel active={activeOptions(s, n)} forceOpen={s.game === 'extreme'}>
        {s.game === 'extreme' ? (
          <div className="opts">
            <SealedOptions five={s.magicianStart5} onChange={isHost ? (v) => update({ magicianStart5: v }) : undefined} />
            <div className="row opt-learn"><WatchButton id="extreme">Watch an example</WatchButton><LessonButton id="extreme" of={SEALED.name}>Play the lesson</LessonButton></div>
          </div>
        ) : <OptionFields settings={s} playerCount={n} onChange={isHost ? update : undefined} />}
      </OptionsPanel>
      <Soon part={PARTS.chat}>{({ LobbyChat }) => <LobbyChat chat={chat} me={me} code={room.code} players={room.players} />}</Soon>
      </div>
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
            {mine && notReady.includes(mine) ? "Press \"I'm ready\" when you want to play. " : ''}
            {others.length > 0 ? `Waiting for ${others.map((p) => p.name).join(', ')} to be ready.` : ''}
          </p>
        )}
        <button className="rules-btn" onClick={() => onRules()}>How to play</button>
        <button onClick={() => send({ t: 'leave' })}>Leave room</button>
        <Problem>{n >= MIN_PLAYERS && problem}</Problem>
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
