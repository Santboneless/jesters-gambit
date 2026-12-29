// Chat and emotes in online rooms (C01): everything you see of them. What the page has to know all the time is in chatstate.tsx;
// the games against bots have the emotes only (soloemotes.tsx).
// - In the lobby the chat is a panel on the page.
// - At the table it opens from the Chat button in the top bar, next to Menu; the game goes on behind it.
// - Every message and emote also pops up as a bubble at its sender's seat, so nobody has to keep the chat
//   open. Bubbles look their seat up by `data-seat`, so they work in every table layout.
// - Messages are read aloud and emotes have sounds; under Options you turn either off, or mute a player.
// - Eight emotes have a button; which eight you choose yourself (emotedeck.tsx).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { MAX_CHAT_LENGTH } from '@wizard/shared-types';
import type { ChatEntry, Emote, RoomPlayer } from '@wizard/shared-types';
import { EMOTE_INFO, EmoteFace, EmoteIcon, EmoteVoice, LiveEmote } from './art/emotes.tsx';
import { reducedMotion } from './art/motion.ts';
import { isMuted, setChatPrefs, setPlayerMuted, useChatPrefs } from './chatprefs.ts';
import { PHRASES, byKey, focusChatButton } from './chatstate.tsx';
import type { Chat } from './chatstate.tsx';
import { useSoundSettings } from './fx/audio.ts';
import { DeckIcon, EmoteDeck } from './emotedeck.tsx';
import { canSpeak, onVoices, sampleVoice } from './fx/speech.ts';
import { choose, fromController, nearest, onArrows, ready, useKeys, usingKeyboard } from './keys.ts';
import type { Arrow } from './keys.ts';
import { rectOf } from './rect.ts';
import './chat.css';

/** Little room: an emote or a phrase closes the chat, so that you see the table again. */
const SMALL = '(max-width: 640px), (max-height: 520px)';
/** There is a mouse, so probably a keyboard: the text box may have the focus without a keyboard coming up on the screen. */
const mouse = () => matchMedia('(pointer: fine)').matches;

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
  const toEnd = () => { if (atEnd.current && list.current) list.current.scrollTop = list.current.scrollHeight; };
  useLayoutEffect(toEnd, [chat.entries, chat.waiting]);
  // Also when the box gets lower, for instance because a line below says why something was not sent.
  useEffect(() => {
    const ro = new ResizeObserver(toEnd);
    ro.observe(list.current!);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /** After a click the next letters are the text's, not the game's. With the keys you are where you want to be, and on a phone the keyboard stays away. */
  const backToText = () => { if (mouse() && !usingKeyboard()) input.current?.focus(); };
  const sent = () => {
    atEnd.current = true; // you want to see what you said
    onReact?.();
    backToText();
  };
  const nothing = !chat.draft.trim();

  return (
    <>
      <ol className="chat-log" ref={list} role="log" aria-label="Messages" tabIndex={0}
        onScroll={(e) => {
          const el = e.currentTarget;
          atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
        }}>
        {chat.entries.length === 0 && chat.waiting.length === 0 && <li className="muted chat-empty">No messages yet. Say hello!</li>}
        {chat.entries.map((e) => (
          <li key={e.id} className={e.playerId === me ? 'mine' : ''}>
            <b>{e.playerId === me ? 'You' : e.name}</b>{' '}
            {e.emote ? <EmoteIcon emote={e.emote} size={24} label={EMOTE_INFO[e.emote]} /> : <span className="chat-text">{e.text}</span>}
          </li>
        ))}
        {chat.waiting.map((w) => (
          <li key={`w${w.key}`} className={`mine ${w.failed ? 'failed' : 'waiting'}`}>
            <b>You</b> <span className="chat-text">{w.text}</span>
            {w.failed && (
              <span className="chat-failed">
                {' '}Not sent.{' '}
                <button type="button" onClick={() => { chat.again(w.key); sent(); }}>Send again</button>
                <button type="button" aria-label="Forget this message" onClick={() => { chat.drop(w.key); backToText(); }}>×</button>
              </span>
            )}
          </li>
        ))}
      </ol>
      <EmoteButtons onDeck={onDeck} onPick={(e) => {
        chat.react(e);
        sent();
      }} />
      <div className="chat-phrases" role="group" aria-label="Quick messages">
        {PHRASES.map((p) => (
          <button key={p} type="button" onClick={() => {
            chat.say(p);
            sent();
          }}>{p}</button>
        ))}
      </div>
      <form className="chat-form" onSubmit={(e) => {
        e.preventDefault();
        atEnd.current = true;
        chat.say(chat.draft);
        if (mouse()) input.current?.focus();
      }}>
        <input ref={input} type="text" value={chat.draft} maxLength={MAX_CHAT_LENGTH} aria-label="Message" placeholder="Write a message"
          autoComplete="off" enterKeyHint="send" onChange={(e) => chat.setDraft(e.target.value)} />
        {/* Never `disabled`: it would lose the focus, and your next keys would play cards. On a phone the text box keeps it, with the keyboard. */}
        <button className="primary" aria-disabled={nothing} onMouseDown={(e) => e.preventDefault()}>Send</button>
      </form>
      {chat.notice && <p className="error chat-notice" role="alert">{chat.notice}</p>}
    </>
  );
}

/** What you hear, and whom. Takes the place of the messages while it is open. */
function ChatOptions({ me, code, players }: { me: string; code: string; players: readonly RoomPlayer[] }) {
  const { speak: speaking, voiceVolume } = useChatPrefs();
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
          const off = isMuted(p.id, p.name, code);
          return (
            <li key={p.id} className={off ? 'off' : ''}>
              <span>{p.name}</span>
              <button type="button" aria-label={`${off ? 'Unmute' : 'Mute'} ${p.name}`} onClick={() => setPlayerMuted(p, code, !off)}>{off ? 'Unmute' : 'Mute'}</button>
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

/** The arrows in the chat are the chat's, not the table's behind it: they scroll the messages and go from button to button. */
function arrowIn(box: RefObject<HTMLElement | null>, a: Arrow): void | false {
  const at = document.activeElement;
  if (!(at instanceof HTMLElement) || !box.current?.contains(at)) return false;
  // Left and right move the cursor (keys.ts leaves them alone); up and down would do nothing, so they do nothing.
  if (at.matches('input[type=text]') && !fromController()) return;
  if (at.matches('.chat-log') && (a === 'ArrowUp' || a === 'ArrowDown')) return at.scrollBy({ top: a === 'ArrowUp' ? -60 : 60 });
  choose(nearest(at, [...box.current.querySelectorAll<HTMLElement>('button, input')].filter(ready), a));
}

/** Lobby: the chat as a section of the page. */
export function LobbyChat({ chat, me, code, players }: { chat: Chat; me: string; code: string; players: readonly RoomPlayer[] }) {
  const [view, setView] = useState<View>('messages');
  const box = useRef<HTMLElement>(null);
  const { unread, setInSight } = chat;
  // On most screens it begins below the window: what comes in meanwhile is announced at the lower edge.
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    let inWindow = false;
    const tell = () => {
      const now = inWindow && document.visibilityState === 'visible';
      setSeen(inWindow);
      setInSight(now);
    };
    const io = new IntersectionObserver(([e]) => { inWindow = !!e?.isIntersecting; tell(); }, { threshold: 0.5 });
    io.observe(box.current!.querySelector('.chat-head')!);
    document.addEventListener('visibilitychange', tell);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', tell);
      setInSight(false);
    };
  }, [setInSight]);
  // While you write, up and down don't lead out of the box to a button that Space would press.
  useKeys(onArrows((a) => {
    const at = document.activeElement;
    return at instanceof HTMLElement && at.matches('.chat-lobby :is(.chat-log, .chat-form input)') ? arrowIn(box, a) : false;
  }));
  return (
    <section className="panel chat-lobby" aria-label="Chat" ref={box}>
      <header className="chat-head">
        <h2>{TITLE[view]}</h2>
        <OptionsButton view={view} setView={setView} />
      </header>
      {view === 'options' && <ChatOptions me={me} code={code} players={players} />}
      {view === 'deck' && <EmoteDeck />}
      {view === 'messages' && <ChatBody chat={chat} me={me} onDeck={() => setView('deck')} />}
      {chat.bubbles.map((e) => e.emote && <EmoteVoice key={e.id} emote={e.emote} />)}
      {!seen && unread > 0 && createPortal(
        <button type="button" className="chat-news" onClick={() => box.current?.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' })}>
          {unread === 1 ? '1 new message' : `${unread} new messages`} <span aria-hidden="true">↓</span>
        </button>,
        document.body,
      )}
    </section>
  );
}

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
  useKeys({ Escape: onClose, Space: press('Space'), Enter: press('Enter'), ...onArrows((a) => arrowIn(panel, a)) });
  /** The C that opened the chat is still held down: it doesn't write "ccccc" into the text box. */
  const held = useRef(true);
  useEffect(() => {
    const up = () => { held.current = false; };
    window.addEventListener('keyup', up, true);
    return () => window.removeEventListener('keyup', up, true);
  }, []);
  return (
    <section className={`chat-panel ${className}`} role="dialog" aria-label={label} ref={panel}
      onKeyDown={(e) => {
        if (!e.repeat) held.current = false;
        else if (held.current || (e.key === ' ' && e.target instanceof HTMLButtonElement)) e.preventDefault();
      }}>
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
export function TableChat({ chat, me, code, players }: { chat: Chat; me: string; code: string; players: readonly RoomPlayer[] }) {
  const [view, setView] = useState<View>('messages');
  useEffect(() => {
    if (!chat.open) setView('messages');
  }, [chat.open]);
  // The game is over and you leave the table: in the next one it doesn't open by itself.
  const { setOpen } = chat;
  useEffect(() => () => setOpen(false), [setOpen]);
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
          {view === 'options' && <ChatOptions me={me} code={code} players={players} />}
          {view === 'deck' && <EmoteDeck />}
          {/* On a phone the keyboard would cover the game, so it only opens when you tap the box. */}
          {view === 'messages' && (
            <ChatBody chat={chat} me={me} autoFocus={mouse() || byKey.last} onDeck={() => setView('deck')}
              onReact={() => matchMedia(SMALL).matches && chat.setOpen(false)} />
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

type Side = 'below' | 'above' | 'right' | 'left';
type Place = { x: number; y: number; side: Side | null; tail: number; named: boolean };
/** What a bubble must not lie on, as far as there is another place: the question with its buttons, your cards, played cards, plates. */
const BUSY: readonly [string, number][] = [['.actionbar .action-main', 6], ['.hand .cardbtn', 3], ['.trick figure', 3], ['.seat', 1], ['.topbar', 2], ['.bubble', 2]];
const overlap = (a: DOMRect, b: DOMRect) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** Where the bubble of this player goes now; null: nowhere. `keep`: the side it is on, so that it doesn't jump when a card is played. */
function placeOf(el: HTMLElement, playerId: string, keep: Side | null): Place | null {
  const plate = document.querySelector(`[data-seat="${CSS.escape(playerId)}"]`);
  const seat = plate && rectOf(plate);
  // No seat on screen (e.g. the rules are open): no bubble.
  if (!plate || !seat?.width) return null;
  // At a full table it is no wider than its share of the row, so that neighbours can talk at the same time.
  const apart = [...document.querySelectorAll('[data-seat]')].filter((o) => o !== plate).map(rectOf).filter((o) => o.width && Math.abs(o.top - seat.top) < 60).map((o) => Math.abs(o.left + o.width / 2 - seat.left - seat.width / 2));
  const share = Math.min(...apart) - 8;
  el.style.maxWidth = share < 260 ? `${Math.max(112, share)}px` : '';
  const [W, H, w, h, gap, edge] = [window.innerWidth, window.innerHeight, el.offsetWidth, el.offsetHeight, 10, 6];
  // The results lie over everybody's plate. Beside them if there is room, one below the other; else the number at the Chat button says it.
  const results = document.querySelector('.table-overlay:not(.leaving) .overlay-panel');
  if (results) {
    const free = rectOf(results).left - 2 * edge;
    if (free < Math.min(w, 170)) return null;
    let y = 90;
    for (let b = el.previousElementSibling; b; b = b.previousElementSibling) if ((b as HTMLElement).style.visibility !== 'hidden') y += (b as HTMLElement).offsetHeight + gap;
    return y + h > H - edge ? null : { x: edge, y, side: null, tail: 0, named: true };
  }
  const within = (v: number, size: number, all: number) => Math.max(edge, Math.min(all - size - edge, v));
  const [midX, midY] = [seat.left + seat.width / 2, seat.top + seat.height / 2];
  // In a row of plates that scrolls (many players in a narrow window) the plate may be out of sight: then it only says who.
  const row = plate.closest('.arena.strip') && plate.closest('.seats');
  const shown = row ? rectOf(row) : null;
  if (shown && (midX < shown.left || midX > shown.right)) return { x: within(midX < shown.left ? edge : W, w, W), y: shown.bottom + gap, side: null, tail: 0, named: true };
  const at: Record<Side, [number, number]> = {
    below: [within(midX - w / 2, w, W), seat.bottom + gap], above: [within(midX - w / 2, w, W), seat.top - h - gap],
    right: [seat.right + gap, within(midY - h / 2, h, H)], left: [seat.left - w - gap, within(midY - h / 2, h, H)],
  };
  let best: Side = keep ?? 'below';
  if (!keep) {
    const busy = BUSY.flatMap(([what, weight]) => [...document.querySelectorAll(what)].filter((b) => b !== el && b !== plate).map((b) => [rectOf(b), weight] as const));
    const first = midY < H / 2 ? 'below' : 'above';
    let least = Infinity;
    for (const side of [first, first === 'below' ? 'above' : 'below', 'right', 'left'] as Side[]) {
      const [x, y] = at[side];
      const box = new DOMRect(x, y, w, h);
      const out = w * h - overlap(box, new DOMRect(0, 0, W, H));
      const cost = busy.reduce((sum, [b, weight]) => sum + weight * overlap(box, b), 50 * out) + (side === first ? 0 : side === 'right' || side === 'left' ? 900 : 300);
      if (cost < least) [least, best] = [cost, side];
    }
  }
  const [x, y] = at[best];
  const flat = best === 'left' || best === 'right';
  const tail = flat ? Math.max(12, Math.min(h - 12, midY - y)) : Math.max(14, Math.min(w - 14, midX - x));
  return { x: Math.round(x), y: Math.round(y), side: best, tail: Math.round(tail), named: !!row };
}

/** One bubble beside its seat, where it covers least, never off-screen. */
export function Bubble({ entry, mine }: { entry: ChatEntry; mine: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<Place | null>(null);
  useLayoutEffect(() => {
    let keep: Side | null = null;
    let where = '';
    const place = () => {
      if (!ref.current) return;
      const plate = document.querySelector(`[data-seat="${CSS.escape(entry.playerId)}"]`)?.getBoundingClientRect();
      // Another window or another place for the plate: look around again. Otherwise it stays on its side.
      const here = `${innerWidth} ${innerHeight} ${Math.round(plate?.x ?? -1)} ${Math.round(plate?.y ?? -1)}`;
      if (here !== where) keep = null;
      where = here;
      const next = placeOf(ref.current, entry.playerId, keep);
      keep = next?.side ?? null;
      setAt((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    };
    place();
    // The table can move under a bubble (a round ends, the window is resized).
    const t = setInterval(place, 200);
    return () => clearInterval(t);
  }, [entry.playerId]);
  return (
    <div ref={ref} className={`bubble ${entry.emote ? 'is-emote' : ''} ${mine ? 'mine' : ''} ${at?.side ?? 'loose'}`}
      style={{ left: at?.x ?? 0, top: at?.y ?? 0, visibility: at ? 'visible' : 'hidden', '--tail': `${at?.tail ?? 20}px` } as CSSProperties}>
      {at?.named ? <b className="bubble-name">{mine ? 'You' : entry.name}</b> : <span className="sr-only">{entry.name}: </span>}
      {entry.emote ? <LiveEmote emote={entry.emote} label={EMOTE_INFO[entry.emote]} /> : <span className="bubble-text">{entry.text}</span>}
    </div>
  );
}
