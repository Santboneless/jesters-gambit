// Chat and emotes in online rooms (C01). The games against bots have the emotes only (soloemotes.tsx).
// - In the lobby the chat is a panel on the page.
// - At the table it opens from the Chat button in the top bar, next to Menu; the game goes on behind it.
// - Every message and emote also pops up as a bubble at its sender's seat, so nobody has to keep the chat
//   open. Bubbles look their seat up by `data-seat`, so they work in every table layout.
// - Messages are read aloud and emotes have sounds; under Options you turn either off, or mute a player.
// - Eight emotes have a button; which eight you choose yourself (emotedeck.tsx).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CHAT_HISTORY, MAX_CHAT_LENGTH } from '@wizard/shared-types';
import type { ChatEntry, ClientMessage, Emote, RoomPlayer, ServerMessage } from '@wizard/shared-types';
import { EMOTE_INFO, EmoteFace, EmoteIcon, EmoteVoice, LiveEmote } from './art/emotes.tsx';
import { chatPrefs, setChatPrefs, setPlayerMuted, useChatPrefs } from './chatprefs.ts';
import { play, useSoundSettings } from './fx/audio.ts';
import { DeckIcon, EmoteDeck } from './emotedeck.tsx';
import { canSpeak, hushSpeech, onVoices, sampleVoice, speak } from './fx/speech.ts';
import { useKeys } from './keys.ts';
import './chat.css';

/** Ready-made messages: one tap, so you don't have to type during a game (or on a phone). */
const PHRASES = ['Good luck!', 'Nice trick!', 'Oops…', 'Your turn!', 'Good game!'];
/** Upright, or on its side as low as chat.css says. */
const PHONE = '(max-width: 640px), (max-height: 480px)';

/** How long a bubble stays: long enough to read it. */
export const bubbleMs = (e: ChatEntry) => (e.emote ? 3500 : 3500 + 45 * e.text!.length);

export type Chat = {
  entries: ChatEntry[];
  /** The newest message of each player whose bubble is showing. */
  bubbles: ChatEntry[];
  open: boolean;
  setOpen: (open: boolean) => void;
  unread: number;
  markRead: () => void;
  draft: string;
  setDraft: (text: string) => void;
  /** Why the last message was not sent. */
  notice: string | null;
  say: (text: string) => void;
  react: (emote: Emote) => void;
  /** Feed every server message through this; it picks out the chat ones. */
  receive: (msg: ServerMessage) => void;
};

/** The chat of the room you are in. `send` returns false when there is no connection. */
export function useChat(send: (msg: ClientMessage) => boolean): Chat {
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [bubbles, setBubbles] = useState<ChatEntry[]>([]);
  const [open, setOpenState] = useState(false);
  const [unread, setUnread] = useState(0);
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  // `receive` is called from the connection, outside React's rendering, so it reads these from refs.
  const now = useRef({ open: false, me: '', lastId: -1, lastText: '' });
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const later = (fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      timers.current.delete(t);
      fn();
    }, ms);
    timers.current.add(t);
  };
  useEffect(() => () => {
    timers.current.forEach(clearTimeout);
    hushSpeech();
  }, []);
  // Whatever you turn off falls silent at once.
  const prefs = useChatPrefs();
  const { muted: soundOff } = useSoundSettings();
  useEffect(() => {
    if (soundOff || !prefs.speak) hushSpeech();
  }, [soundOff, prefs.speak]);
  useEffect(() => prefs.muted.forEach((id) => hushSpeech(id)), [prefs.muted]);
  const heard = useCallback((e: ChatEntry) => !prefs.muted.includes(e.playerId), [prefs.muted]);
  const shown = useMemo(() => entries.filter(heard), [entries, heard]);

  const setOpen = useCallback((v: boolean) => {
    now.current.open = v;
    setOpenState(v);
    if (v) setUnread(0);
  }, []);

  const receive = useCallback((msg: ServerMessage) => {
    const s = now.current;
    if (msg.t === 'joined') s.me = msg.playerId;
    else if (msg.t === 'left') {
      s.lastId = -1;
      setEntries([]);
      setBubbles([]);
      setUnread(0);
      setDraft('');
      setNotice(null);
      s.open = false;
      setOpenState(false);
      hushSpeech();
    } else if (msg.t === 'chatLog') {
      setEntries(msg.entries);
      // After a lost connection: what you missed counts as unread. When you first join, nothing does.
      if (s.lastId >= 0 && !s.open) setUnread((n) => n + msg.entries.filter((e) => e.id > s.lastId && e.playerId !== s.me && !chatPrefs().muted.includes(e.playerId)).length);
      s.lastId = msg.entries.at(-1)?.id ?? 0;
    } else if (msg.t === 'chat') {
      const { entry } = msg;
      s.lastId = entry.id;
      setEntries((es) => [...es, entry].slice(-CHAT_HISTORY));
      setBubbles((bs) => [...bs.filter((b) => b.playerId !== entry.playerId), entry]);
      later(() => setBubbles((bs) => bs.filter((b) => b.id !== entry.id)), bubbleMs(entry));
      // It is kept, in case you change your mind, but nothing shows or sounds.
      if (chatPrefs().muted.includes(entry.playerId)) return;
      const spoken = !!entry.text && chatPrefs().speak && speak(entry.text, entry.playerId, PHRASES.includes(entry.text) ? 'en' : undefined);
      if (entry.playerId === s.me) setNotice(null);
      else {
        if (!entry.emote && !spoken) play('toggle', { delay: 0 }); // emotes have sounds of their own
        if (!s.open) setUnread((n) => n + 1);
      }
    } else if (msg.t === 'error' && msg.code === 'CHAT_TOO_FAST') {
      setNotice('Slow down a little: that was not sent.');
      setDraft((d) => d || s.lastText);
      later(() => setNotice(null), 4000);
    }
  }, []);

  return {
    entries: shown, bubbles: bubbles.filter(heard), open, setOpen, unread, markRead: () => setUnread(0), draft, setDraft, notice, receive,
    say: (text) => {
      const t = text.trim();
      if (!t) return;
      if (!send({ t: 'chat', text: t })) return setNotice('Not connected: that was not sent.');
      // Typed text leaves the box; a ready-made phrase doesn't touch what you were typing.
      now.current.lastText = text === draft ? text : '';
      if (text === draft) setDraft('');
    },
    react: (emote) => {
      now.current.lastText = '';
      if (!send({ t: 'emote', emote })) setNotice('Not connected: that was not sent.');
    },
  };
}

/** The eight emotes of your deck, and the button to change them. */
export function EmoteButtons({ onPick, onDeck, autoFocus = false }: { onPick: (emote: Emote) => void; onDeck: () => void; autoFocus?: boolean }) {
  const { deck } = useChatPrefs();
  return (
    <div className="chat-emote-row">
      <div className="chat-emotes" role="group" aria-label="Emotes">
        {deck.map((e, i) => (
          <button key={e} type="button" autoFocus={autoFocus && i === 0} title={EMOTE_INFO[e]} aria-label={`Emote: ${EMOTE_INFO[e]}`} onClick={() => onPick(e)}>
            <EmoteFace emote={e} />
          </button>
        ))}
      </div>
      <button type="button" className="deck-btn" title="Choose your emotes" aria-label="Choose your emotes" onClick={onDeck}><DeckIcon /><span>Deck</span></button>
    </div>
  );
}

/** The switch for the sounds of the emotes. */
export function EmoteOptions() {
  const { emoteSounds } = useChatPrefs();
  return (
    <label className="check">
      <input type="checkbox" checked={emoteSounds} onChange={(e) => setChatPrefs({ emoteSounds: e.target.checked })} />
      Emote sounds
    </label>
  );
}

/** The messages, the emotes, ready-made phrases and the text box. */
function ChatBody({ chat, me, autoFocus = false, onReact, onDeck }: { chat: Chat; me: string; autoFocus?: boolean; onReact?: () => void; onDeck: () => void }) {
  const list = useRef<HTMLOListElement>(null);
  const input = useRef<HTMLInputElement>(null);
  /** Keep to the newest message, unless you scrolled up to read. */
  const atEnd = useRef(true);
  useLayoutEffect(() => {
    if (atEnd.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [chat.entries]);
  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <ol className="chat-log" ref={list} role="log" aria-label="Messages" tabIndex={0}
        onScroll={(e) => {
          const el = e.currentTarget;
          atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
        }}>
        {chat.entries.length === 0 && <li className="muted chat-empty">No messages yet. Say hello!</li>}
        {chat.entries.map((e) => (
          <li key={e.id} className={e.playerId === me ? 'mine' : ''}>
            <b>{e.playerId === me ? 'You' : e.name}</b>{' '}
            {e.emote ? <EmoteIcon emote={e.emote} size={24} label={EMOTE_INFO[e.emote]} /> : <span className="chat-text">{e.text}</span>}
          </li>
        ))}
      </ol>
      <EmoteButtons onDeck={onDeck} onPick={(e) => {
        chat.react(e);
        onReact?.();
      }} />
      <div className="chat-phrases" role="group" aria-label="Quick messages">
        {PHRASES.map((p) => (
          <button key={p} type="button" onClick={() => {
            chat.say(p);
            onReact?.();
          }}>{p}</button>
        ))}
      </div>
      <form className="chat-form" onSubmit={(e) => {
        e.preventDefault();
        atEnd.current = true;
        chat.say(chat.draft);
      }}>
        <input ref={input} type="text" value={chat.draft} maxLength={MAX_CHAT_LENGTH} aria-label="Message" placeholder="Write a message"
          autoComplete="off" enterKeyHint="send" onChange={(e) => chat.setDraft(e.target.value)} />
        <button className="primary" disabled={!chat.draft.trim()}>Send</button>
      </form>
      {chat.notice && <p className="error chat-notice" role="alert">{chat.notice}</p>}
    </>
  );
}

/** What you hear, and whom. Takes the place of the messages while it is open. */
function ChatOptions({ me, players }: { me: string; players: readonly RoomPlayer[] }) {
  const { speak: speaking, voiceVolume, muted } = useChatPrefs();
  const { muted: soundOff, volume } = useSoundSettings();
  const [voices, setVoices] = useState(canSpeak);
  useEffect(() => onVoices(() => setVoices(canSpeak())), []);
  const others = players.filter((p) => p.id !== me && !p.bot);
  return (
    <div className="chat-options">
      <label className="check">
        <input type="checkbox" checked={speaking && voices} disabled={!voices} onChange={(e) => setChatPrefs({ speak: e.target.checked })} />
        Read messages aloud
      </label>
      {voices && (
        <div className="voice-volume">
          <span aria-hidden="true">Loudness</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            aria-label="Loudness of the reading voice"
            disabled={!speaking}
            value={Math.round(voiceVolume * 100)}
            onChange={(e) => setChatPrefs({ voiceVolume: Number(e.target.value) / 100 })}
            onPointerUp={sampleVoice}
            onKeyUp={(e) => /^(Arrow|Page|Home|End)/.test(e.key) && sampleVoice()}
          />
          <span className="sound-pct">{speaking && voiceVolume > 0 ? `${Math.round(voiceVolume * 100)}%` : 'off'}</span>
        </div>
      )}
      {!voices && <p className="muted small">This device has no voice of its own installed.</p>}
      <EmoteOptions />
      {(soundOff || volume === 0) && <p className="muted small">The game&apos;s sound is off, so you hear neither.</p>}
      <h3>Mute a player</h3>
      {others.length === 0 && <p className="muted small">Nobody to mute yet. Everyone who joins gets a button of their own here (bots don&apos;t chat).</p>}
      <ul>
        {others.map((p) => {
          const off = muted.includes(p.id);
          return (
            <li key={p.id} className={off ? 'off' : ''}>
              <span>{p.name}</span>
              <button type="button" aria-label={`${off ? 'Unmute' : 'Mute'} ${p.name}`} onClick={() => setPlayerMuted(p.id, !off)}>{off ? 'Unmute' : 'Mute'}</button>
            </li>
          );
        })}
      </ul>
      {others.length > 0 && <p className="muted small">You no longer see or hear that player&apos;s messages and emotes; the others stay as they are. They aren&apos;t told.</p>}
    </div>
  );
}

/** What the chat shows: the messages, or in their place the options or the emote deck. */
type View = 'messages' | 'options' | 'deck';
function OptionsButton({ view, setView }: { view: View; setView: (view: View) => void }) {
  const away = view !== 'messages';
  return <button type="button" className="chat-opt-btn" aria-label={away ? 'Back to the messages' : 'Chat options'} onClick={() => setView(away ? 'messages' : 'options')}>{away ? 'Back' : 'Options'}</button>;
}
const TITLE: Record<View, string> = { messages: 'Chat', options: 'Chat', deck: 'Your emotes' };

/** Lobby: the chat as a section of the page. */
export function LobbyChat({ chat, me, players }: { chat: Chat; me: string; players: readonly RoomPlayer[] }) {
  const [view, setView] = useState<View>('messages');
  // Here the messages are on the page, so nothing stays unread.
  const { unread, markRead } = chat;
  useEffect(() => {
    if (unread) markRead();
  }, [unread]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="panel chat-lobby" aria-label="Chat">
      <header className="chat-head">
        <h2>{TITLE[view]}</h2>
        <OptionsButton view={view} setView={setView} />
      </header>
      {view === 'options' && <ChatOptions me={me} players={players} />}
      {view === 'deck' && <EmoteDeck />}
      {view === 'messages' && <ChatBody chat={chat} me={me} onDeck={() => setView('deck')} />}
      {chat.bubbles.map((e) => e.emote && <EmoteVoice key={e.id} emote={e.emote} />)}
    </section>
  );
}

function ChatIcon() {
  return (
    <svg viewBox="0 0 10 10" width="20" height="20" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M1 1h8v6H5v1H4v1H3V7H1zM2.5 3v1h5V3zM2.5 5v1h3V5z" fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

/** At the table: the button in the top bar, with the number of messages you haven't seen. */
export function ChatButton({ chat }: { chat: Chat }) {
  const { unread, open } = chat;
  useKeys({ c: () => chat.setOpen(!open) });
  return (
    <button className="tool chat-btn" title="Chat (C)" aria-keyshortcuts="C" aria-expanded={open} aria-label={unread ? `Chat, ${unread} new` : 'Chat'} onClick={() => chat.setOpen(!open)}>
      <ChatIcon /><span className="chat-label">Chat</span>
      {unread > 0 && <span className="chat-unread" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
    </button>
  );
}

export const focusChatButton = () => document.querySelector<HTMLElement>('.chat-btn')?.focus();

/** At the table: the frame of the open chat, and its keys. */
export function ChatPanel({ label, title, className, button, onClose, children }: {
  label: string;
  title: string;
  className: string;
  /** In the head, before the cross. */
  button: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  // Space and Enter in the chat are the chat's: without this they would choose something on the table behind it.
  const press = (key: 'Space' | 'Enter') => (): void | false => {
    const at = document.activeElement;
    if (!(at instanceof HTMLElement) || !panel.current?.contains(at)) return false;
    if (at.matches(key === 'Space' ? 'button, input[type=checkbox]' : 'button')) at.click();
  };
  useKeys({ Escape: onClose, Space: press('Space'), Enter: press('Enter') });
  return (
    <section className={`chat-panel ${className}`} role="dialog" aria-label={label} ref={panel}
      onKeyDown={(e) => e.repeat && e.key === ' ' && e.target instanceof HTMLButtonElement && e.preventDefault()}>
      <header className="chat-head">
        <h2>{title}</h2>
        {button}
        <button type="button" className="chat-close" aria-label={`Close ${label.toLowerCase()}`} onClick={onClose}>×</button>
      </header>
      {children}
    </section>
  );
}

/** At the table: the open chat, and the bubbles. */
export function TableChat({ chat, me, players }: { chat: Chat; me: string; players: readonly RoomPlayer[] }) {
  const [view, setView] = useState<View>('messages');
  useEffect(() => {
    if (!chat.open) setView('messages');
  }, [chat.open]);
  /** What was said before you sat down (in the lobby) gets no bubble. */
  const [before] = useState(() => chat.entries.at(-1)?.id ?? 0);
  const close = () => {
    chat.setOpen(false);
    focusChatButton();
  };
  return createPortal(
    <>
      {chat.open && (
        <ChatPanel label="Chat" title={TITLE[view]} className={view === 'deck' ? 'choosing' : ''} onClose={close} button={<OptionsButton view={view} setView={setView} />}>
          {view === 'options' && <ChatOptions me={me} players={players} />}
          {view === 'deck' && <EmoteDeck />}
          {/* On a phone the keyboard would cover the game, so it only opens when you tap the box. */}
          {view === 'messages' && (
            <ChatBody chat={chat} me={me} autoFocus={matchMedia('(pointer: fine)').matches} onDeck={() => setView('deck')}
              onReact={() => matchMedia(PHONE).matches && chat.setOpen(false)} />
          )}
        </ChatPanel>
      )}
      <div className="bubbles" aria-live={chat.open ? 'off' : 'polite'}>
        {chat.bubbles.filter((e) => e.id > before).map((e) => <Bubble key={e.id} entry={e} mine={e.playerId === me} />)}
      </div>
    </>,
    document.body,
  );
}

/** One bubble: below its seat in the upper half of the window, above it in the lower half, never off-screen. */
export function Bubble({ entry, mine }: { entry: ChatEntry; mine: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ x: number; y: number; tail: number; below: boolean } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const el = ref.current;
      const seat = document.querySelector(`[data-seat="${CSS.escape(entry.playerId)}"]`)?.getBoundingClientRect();
      // No seat on screen (e.g. the rules are open): no bubble.
      if (!el || !seat?.width) return setAt(null);
      const mid = seat.left + seat.width / 2;
      const w = el.offsetWidth;
      const x = Math.max(6, Math.min(window.innerWidth - w - 6, mid - w / 2));
      const below = seat.top + seat.height / 2 < window.innerHeight / 2;
      const y = Math.round(below ? seat.bottom + 10 : seat.top - el.offsetHeight - 10);
      const next = { x: Math.round(x), y, tail: Math.round(Math.max(14, Math.min(w - 14, mid - x))), below };
      setAt((old) => (old && old.x === next.x && old.y === next.y && old.tail === next.tail && old.below === next.below ? old : next));
    };
    place();
    // The table can move under a bubble (a round ends, the window is resized).
    const t = setInterval(place, 200);
    return () => clearInterval(t);
  }, [entry.playerId]);
  return (
    <div ref={ref} className={`bubble ${entry.emote ? 'is-emote' : ''} ${mine ? 'mine' : ''} ${at?.below ? 'below' : 'above'}`}
      style={{ left: at?.x ?? 0, top: at?.y ?? 0, visibility: at ? 'visible' : 'hidden', '--tail': `${at?.tail ?? 20}px` } as CSSProperties}>
      <span className="sr-only">{entry.name}: </span>
      {entry.emote ? <LiveEmote emote={entry.emote} label={EMOTE_INFO[entry.emote]} /> : <span className="bubble-text">{entry.text}</span>}
    </div>
  );
}
