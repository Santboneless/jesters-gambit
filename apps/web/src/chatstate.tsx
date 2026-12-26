// What the page has to know of the chat all the time (C01): the messages, what is unread, what is on its way, and the button in the
// top bar. Everything you see of it, with the drawings of the emotes, is loaded when you sit down in a room (chat.tsx, D-107).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CHAT_HISTORY, isVisible } from '@wizard/shared-types';
import type { ChatEntry, ClientMessage, Emote, ServerMessage } from '@wizard/shared-types';
import { chatPrefs, followMuted, isMuted, useChatPrefs } from './chatprefs.ts';
import { play, useSoundSettings } from './fx/audio.ts';
import { hushSpeech, speak } from './fx/speech.ts';
import { useShortcuts } from './keymap.ts';
import { fromController, useKeys } from './keys.ts';
import { tabStorage } from './platform.ts';

/** Ready-made messages: one tap, so you don't have to type during a game (or on a phone). */
export const PHRASES = ['Good luck!', 'Nice trick!', 'Oops…', 'Your turn!', 'Good game!'];

/** How long a bubble stays: long enough to read it, but it lies over the table. The chat has every message in full. */
export const bubbleMs = (e: ChatEntry) => (e.emote ? 3500 : Math.min(6000, 3500 + 45 * e.text!.length));

/** A text of yours that the server hasn't confirmed yet. `failed`: it was refused, or it got too old while the line was down. */
export type Waiting = { key: number; text: string; at: number; failed: boolean };
/** After a lost connection, what you wrote is sent again by itself, unless it is older than this. */
const TOO_OLD_MS = 120_000;

export type Chat = {
  entries: ChatEntry[];
  /** Yours that nobody has yet, in order; below the messages. */
  waiting: Waiting[];
  again: (key: number) => void;
  drop: (key: number) => void;
  /** The newest message of each player whose bubble is showing. */
  bubbles: ChatEntry[];
  open: boolean;
  setOpen: (open: boolean) => void;
  unread: number;
  /** The messages are on the screen (in the lobby they may lie below it). */
  setInSight: (inSight: boolean) => void;
  draft: string;
  setDraft: (text: string) => void;
  /** Why something was not sent. */
  notice: string | null;
  say: (text: string) => void;
  react: (emote: Emote) => void;
  /** Feed every server message through this; it picks out the chat ones. */
  receive: (msg: ServerMessage) => void;
};

const SEEN = 'jg-chat-seen';
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/** The chat of the room you are in. `send` returns false when there is no connection. */
export function useChat(send: (msg: ClientMessage) => boolean): Chat {
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [bubbles, setBubbles] = useState<ChatEntry[]>([]);
  const [open, setOpenState] = useState(false);
  const [unread, setUnread] = useState(0);
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  // `receive` is called from the connection, outside React's rendering, so it reads these from refs.
  const now = useRef({ open: false, inSight: false, me: '', code: '', lastId: -1, count: 0, waiting: [] as Waiting[], flight: [] as (number | Emote)[] });
  const sendNow = useRef(send);
  sendNow.current = send;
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
  const heard = useCallback((e: ChatEntry) => !isMuted(e.playerId, e.name, now.current.code), [prefs.muted, prefs.mutedNames]);
  const shown = useMemo(() => entries.filter(heard), [entries, heard]);

  // The server answers what you send in order: with the message itself, or with "too fast". `flight` is what it hasn't answered yet.
  const changeWaiting = (next: Waiting[]) => {
    now.current.waiting = next;
    setWaiting(next);
  };
  const tell = (why: string) => {
    setNotice(why);
    later(() => setNotice((n) => (n === why ? null : n)), 4000);
  };
  const sendText = (w: Waiting) => {
    if (sendNow.current({ t: 'chat', text: w.text })) now.current.flight.push(w.key);
  };
  /** Everything up to now is read: also after the page is loaded again. */
  const read = () => {
    const s = now.current;
    setUnread(0);
    if (s.code && s.lastId >= 0) tabStorage.set(SEEN, `${s.code}:${s.lastId}`);
  };
  const setOpen = useCallback((v: boolean) => {
    now.current.open = v;
    setOpenState(v);
    if (v) read();
  }, []);
  const setInSight = useCallback((v: boolean) => {
    now.current.inSight = v;
    if (v) read();
  }, []);

  const receive = useCallback((msg: ServerMessage) => {
    const s = now.current;
    if (msg.t === 'joined') {
      s.me = msg.playerId;
      s.code = msg.code;
    } else if (msg.t === 'room') followMuted(msg.room.code, msg.room.players);
    else if (msg.t === 'left') {
      s.lastId = -1;
      s.code = '';
      s.flight = [];
      setEntries([]);
      changeWaiting([]);
      setBubbles([]);
      setUnread(0);
      setDraft('');
      setNotice(null);
      s.open = false;
      setOpenState(false);
      tabStorage.remove(SEEN);
      hushSpeech();
    } else if (msg.t === 'chatLog') {
      setEntries(msg.entries);
      setNotice(null);
      const newest = msg.entries.at(-1)?.id ?? 0;
      // What you missed counts as unread: while the line was down, or since you last looked, if the page was loaded again.
      const [code, id] = (tabStorage.get(SEEN) ?? '').split(':');
      const seen = s.lastId >= 0 ? s.lastId : code === s.code && Number(id) <= newest ? Number(id) : newest;
      const missed = msg.entries.filter((e) => e.id > seen && e.playerId !== s.me);
      const mine = msg.entries.filter((e) => e.id > s.lastId && e.playerId === s.me && e.text);
      s.lastId = newest;
      if (s.open || s.inSight) read();
      else {
        const fresh = missed.filter((e) => !isMuted(e.playerId, e.name, s.code)).length;
        setUnread((n) => n + fresh);
        if (!fresh) tabStorage.set(SEEN, `${s.code}:${newest}`);
      }
      // What you wrote while the line was dead: it is here already, goes out now, or is too old to make sense.
      s.flight = [];
      const left = s.waiting.filter((w) => {
        const at = w.failed ? -1 : mine.findIndex((e) => e.text === w.text);
        if (at >= 0) mine.splice(at, 1);
        return at < 0;
      });
      changeWaiting(left.map((w) => (Date.now() - w.at > TOO_OLD_MS ? { ...w, failed: true } : w)));
      s.waiting.filter((w) => !w.failed).forEach(sendText);
    } else if (msg.t === 'chat') {
      const { entry } = msg;
      s.lastId = entry.id;
      setEntries((es) => [...es, entry].slice(-CHAT_HISTORY));
      setBubbles((bs) => [...bs.filter((b) => b.playerId !== entry.playerId), entry]);
      later(() => setBubbles((bs) => bs.filter((b) => b.id !== entry.id)), bubbleMs(entry));
      if (entry.playerId === s.me) {
        const same = s.flight.findIndex((f) => (entry.emote ? f === entry.emote : s.waiting.some((w) => w.key === f && w.text === entry.text)));
        // The server tidies a text up (a hidden sign, a very long one), so without the same words it is the one sent first.
        const [done] = s.flight.splice(same >= 0 ? same : s.flight.findIndex((f) => typeof f === 'number' && !entry.emote), 1);
        if (typeof done === 'number') changeWaiting(s.waiting.filter((w) => w.key !== done));
        setNotice(null);
      }
      if (s.open || s.inSight) read();
      // It is kept, in case you change your mind, but nothing shows or sounds.
      if (isMuted(entry.playerId, entry.name, s.code)) return;
      const spoken = !!entry.text && chatPrefs().speak && speak(entry.text, entry.playerId, PHRASES.includes(entry.text) ? 'en' : undefined);
      if (entry.playerId === s.me) return;
      if (!entry.emote && !spoken) play('toggle', { delay: 0 }); // emotes have sounds of their own
      if (!s.open && !s.inSight) setUnread((n) => n + 1);
    } else if (msg.t === 'error' && msg.code === 'CHAT_TOO_FAST') {
      const refused = s.flight.shift();
      if (typeof refused === 'number') changeWaiting(s.waiting.map((w) => (w.key === refused ? { ...w, failed: true } : w)));
      tell('Slow down a little: that was not sent.');
    }
  }, []);

  const say = (raw: string) => {
    const text = oneLine(raw);
    // Typed text leaves the box; a ready-made phrase doesn't touch what you were typing.
    if (raw === draft) setDraft('');
    if (!isVisible(text)) return;
    const s = now.current;
    const w: Waiting = { key: ++s.count, text, at: Date.now(), failed: false };
    changeWaiting([...s.waiting, w]);
    sendText(w);
  };
  const drop = (key: number) => changeWaiting(now.current.waiting.filter((w) => w.key !== key));
  return {
    entries: shown, waiting, bubbles: bubbles.filter(heard), open, setOpen, unread, setInSight, draft, setDraft, notice, receive, say, drop,
    again: (key) => {
      const w = now.current.waiting.find((x) => x.key === key);
      drop(key);
      if (w) say(w.text);
    },
    react: (emote) => {
      if (send({ t: 'emote', emote })) now.current.flight.push(emote);
      else tell('Not connected: that was not sent.');
    },
  };
}

function ChatIcon() {
  return (
    <svg viewBox="0 0 10 10" width="20" height="20" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M1 1h8v6H5v1H4v1H3V7H1zM2.5 3v1h5V3zM2.5 5v1h3V5z" fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

/** The chat was opened with C: there is a keyboard, whatever the browser says about a mouse, and you want to write. */
export const byKey = { last: false };

/** At the table: the button in the top bar, with the number of messages you haven't seen. */
export function ChatButton({ chat }: { chat: Chat }) {
  const { unread, open } = chat;
  const toggle = (key: boolean) => { byKey.last = key; chat.setOpen(!open); };
  useKeys({ chat: () => toggle(!fromController()) });
  const { title, aria } = useShortcuts();
  return (
    <button className="tool chat-btn" title={title('Chat', 'chat')} {...aria('chat')} aria-expanded={open} aria-label={unread ? `Chat, ${unread} new` : 'Chat'} onClick={() => toggle(false)}>
      <ChatIcon /><span className="chat-label">Chat</span>
      {unread > 0 && <span className="chat-unread" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
    </button>
  );
}

export const focusChatButton = () => document.querySelector<HTMLElement>('.chat-btn')?.focus();
