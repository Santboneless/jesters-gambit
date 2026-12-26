// Emotes in the games against bots (C01): free play, the daily deal, the story and Sealed Fate. Everything stays in the browser.
// The same emotes, deck, bubbles and settings as online, without text: nobody would read it. One or two bots answer.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ChatEntry, Emote } from '@wizard/shared-types';
import { Bubble, ChatPanel, EmoteButtons, EmoteOptions } from './chat.tsx';
import { bubbleMs, focusChatButton } from './chatstate.tsx';
import { chatPrefs, setChatPrefs, useChatPrefs } from './chatprefs.ts';
import { EmoteDeck } from './emotedeck.tsx';
import { useShortcuts } from './keymap.ts';
import { useKeys } from './keys.ts';

/** What a bot may answer to each emote. */
const ANSWERS: Record<Emote, readonly Emote[]> = {
  laugh: ['laugh', 'cool', 'angry', 'nope'],
  love: ['love', 'thanks', 'wow'],
  wow: ['cool', 'crown', 'laugh', 'thanks'],
  think: ['think', 'sleep', 'sneaky'],
  cry: ['laugh', 'sorry', 'love', 'cheers'],
  angry: ['sorry', 'laugh', 'scared', 'cool'],
  cheers: ['cheers', 'thanks', 'love'],
  crown: ['nope', 'laugh', 'angry', 'wow'],
  sleep: ['angry', 'sorry', 'sleep', 'think'],
  sneaky: ['scared', 'think', 'nope', 'sneaky'],
  scared: ['sneaky', 'laugh', 'cool'],
  sorry: ['love', 'nope', 'thanks', 'cheers'],
  nope: ['angry', 'laugh', 'cry'],
  cool: ['nope', 'angry', 'wow', 'fire'],
  thanks: ['love', 'cheers', 'cool'],
  fire: ['wow', 'scared', 'nope', 'cool'],
};
const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
/** The chance that a second bot joins in. */
const SECOND = 0.35;

function FaceIcon() {
  return (
    <svg viewBox="0 0 12 12" width="24" height="24" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M3 1h6v1h1v1h1v6h-1v1H9v1H3v-1H2V9H1V3h1V2h1zM4 4v2h1V4zM7 4v2h1V4zM3 7v1h1v1h4V8h1V7H8v1H4V7z" fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

/** The button in the top bar, its panel, and the bubbles at the seats. */
export function SoloEmotes({ players, you }: { players: readonly { id: string; name: string }[]; you: string }) {
  const [open, setOpen] = useState(false);
  const [bubbles, setBubbles] = useState<ChatEntry[]>([]);
  const count = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  /** The answers still to come: a new emote of yours replaces them, so many quick ones don't start a storm. */
  const answers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useKeys({ chat: () => setOpen((o) => !o) });
  const { title, aria } = useShortcuts();

  const later = (fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      timers.current.delete(t);
      fn();
    }, ms);
    timers.current.add(t);
    return t;
  };
  const show = (playerId: string, emote: Emote) => {
    const entry: ChatEntry = { id: ++count.current, playerId, name: players.find((p) => p.id === playerId)?.name ?? '', emote };
    setBubbles((bs) => [...bs.filter((b) => b.playerId !== playerId), entry]);
    later(() => setBubbles((bs) => bs.filter((b) => b.id !== entry.id)), bubbleMs(entry));
  };
  const close = () => {
    setOpen(false);
    focusChatButton();
  };
  const react = (emote: Emote) => {
    show(you, emote);
    close(); // there is nothing to read here, and the table is what you want to see
    answers.current.forEach(clearTimeout);
    answers.current = [];
    if (!chatPrefs().botsAnswer) return;
    const bots = players.filter((p) => p.id !== you);
    const first = pick(bots);
    const second = Math.random() < SECOND ? pick(bots) : first;
    const answer = (id: string, ms: number) => answers.current.push(later(() => chatPrefs().botsAnswer && show(id, pick(ANSWERS[emote])), ms));
    answer(first.id, 1300 + Math.random() * 900);
    if (second !== first) answer(second.id, 2700 + Math.random() * 900);
  };

  return (
    <>
      <button className="tool chat-btn" title={title('Emotes', 'chat')} aria-label="Emotes" {...aria('chat')} aria-expanded={open} onClick={() => setOpen(!open)}><FaceIcon /></button>
      {createPortal(
        <>
          {open && <Panel onReact={react} onClose={close} />}
          <div className="bubbles" aria-live="polite">
            {bubbles.map((e) => <Bubble key={e.id} entry={e} mine={e.playerId === you} />)}
          </div>
        </>,
        document.body,
      )}
    </>
  );
}

function Panel({ onReact, onClose }: { onReact: (emote: Emote) => void; onClose: () => void }) {
  const [deck, setDeck] = useState(false);
  const { botsAnswer } = useChatPrefs();
  return (
    <ChatPanel label="Emotes" title={deck ? 'Your emotes' : 'Emotes'} className={deck ? 'choosing' : 'emotes-only'} onClose={onClose}
      button={deck && <button type="button" className="chat-opt-btn" onClick={() => setDeck(false)}>Back</button>}>
      {deck ? <EmoteDeck /> : (
        <>
          <EmoteButtons onPick={onReact} onDeck={() => setDeck(true)} autoFocus />
          <div className="chat-options">
            <EmoteOptions />
            <label className="check">
              <input type="checkbox" checked={botsAnswer} onChange={(e) => setChatPrefs({ botsAnswer: e.target.checked })} />
              Bots answer
            </label>
          </div>
        </>
      )}
    </ChatPanel>
  );
}
