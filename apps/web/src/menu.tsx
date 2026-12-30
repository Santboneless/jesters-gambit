// The buttons at the top right of the table: Scoreboard, Sound, Rules and Menu. The Menu is short: go on, start again,
// leave; and small buttons for what you rarely need (How to play, Settings, Full screen). Anything that loses a
// game asks first. Every one of them has a key (keys.ts, D-098), and Settings say which (D-170).
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ConfirmDialog, Modal } from './dialog.tsx';
import { SoundControl } from './fx/SoundControl.tsx';
import { play } from './fx/audio.ts';
import { Sprite } from './art/Pixel.tsx';
import { EMBLEM } from './art/data.ts';
import { COG_COLOURS, COG_ICON } from './menuicons.ts';
import { Prefs } from './prefs.tsx';
import type { GroupId } from './prefslist.ts';
import { bodyClass } from './shell.tsx';
import { fullScreen } from './platform.ts';
import { PadButton } from './controllerhints.tsx';
import { KeyCap } from './keycaps.tsx';
import { useShortcuts } from './keymap.ts';
import { fromController, useKeys } from './keys.ts';
import { Tip } from './ruletips.tsx';
import type { RuleTip } from './ruletips.tsx';

export type MenuOptions = {
  /** Shown at the top of the menu, e.g. "Solo vs bots" or "Room ABCD". */
  title: string;
  /** Solo only: start again with the same players and settings. */
  onNewGame?: () => void;
  /** Boss battles and lessons: what starting again is called there, and what it means. */
  again?: { label: string; title: string; message: ReactNode; /** Ask although this game is over: more is lost by it than this game (the Road). */ always?: boolean };
  onRules?: () => void;
  /** The tutorial: no scoreboard, and leaving goes back to where it was started. */
  lesson?: boolean;
  onMainMenu: () => void;
  /** What leaving means (asked before leaving). No message: leave without asking (e.g. after the game). */
  leaveMessage?: ReactNode;
  /** Online host: end the game for everyone and go back to the lobby. */
  onEndForAll?: () => void;
  /** One more button after the scoreboard and the sound, with a key of its own: the chat online, the emotes against bots. */
  beside?: { label: 'Chat' | 'Emotes'; button: ReactNode };
  /** Called when the menu opens or closes (solo pauses the bots while it is open). */
  onOpenChange?: (open: boolean) => void;
};

type View = 'main' | 'scores' | 'settings' | 'new' | 'leave' | 'end';

function MenuIcon() {
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M3 3h14v1h1v1h-1v1H3V5H2V4h1zM3 9h14v1h1v1h-1v1H3v-1H2v-1h1zM3 15h14v1h1v1h-1v1H3v-1H2v-1h1z" fill="currentColor" />
    </svg>
  );
}

/** A cup, 24 x 24. */
function CupIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M6 2h12v2h4v5h-1v2h-1v1h-2v1h-1v2h-2v1h-2v3h2v1h2v2H7v-2h2v-1h2v-3H9v-1H7v-2H6v-1H4v-1H3V9H2V4h4zM4 6v3h1v1h1V6zM18 6v4h1V9h1V6z" fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}
/** Four corners, 24 x 24; the other way round while it is on. */
function ScreenIcon({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" shapeRendering="crispEdges" aria-hidden="true">
      <path d={on ? 'M7 3h3v7H3V7h4zM14 3h3v4h4v3h-7zM3 14h7v7H7v-4H3zM14 14h7v3h-4v4h-3z' : 'M3 3h7v3H6v4H3zM14 3h7v7h-3V6h-4zM3 14h3v4h4v3H3zM18 14h3v7h-7v-3h4z'} fill="currentColor" />
    </svg>
  );
}

/** Hides the browser's own bars too. Not shown where the browser can't (iPhones). */
function FullScreenTile() {
  const [on, setOn] = useState(fullScreen.now);
  useEffect(() => fullScreen.onChange(() => setOn(fullScreen.now())), []);
  const { title, aria } = useShortcuts();
  if (!fullScreen.possible()) return null;
  return <button className="menu-tile" title={title('Full screen', 'fullscreen')} {...aria('fullscreen')} onClick={() => fullScreen.set(!on)}><ScreenIcon on={on} />{on ? 'Leave full screen' : 'Full screen'}</button>;
}

export function GameMenu({ options, scoreboard, rules, fight = false }: {
  options: MenuOptions;
  scoreboard: ReactNode;
  /** The scoreboard has the rounds of a fight instead (D-194). */
  fight?: boolean;
  /** Everything that applies at this table, behind the Rules button. */
  rules?: readonly RuleTip[];
}) {
  const [view, setView] = useState<View | null>(null);
  /** The page Settings open with. */
  const [group, setGroup] = useState<GroupId>('general');
  const { title, aria } = useShortcuts();
  const open = view !== null;
  const { onOpenChange } = options;
  useEffect(() => {
    onOpenChange?.(open);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // In a game the speaker is in the top bar, not in the corner.
  useEffect(() => {
    return bodyClass('in-game');
  }, []);

  const close = () => setView(null);
  const go = (v: View) => {
    play('page');
    setView(v);
  };
  const back = () => go('main');
  const settings = (at: GroupId) => { setGroup(at); go('settings'); };
  /** Nothing to lose any more: start again and leave without asking. */
  const over = !options.leaveMessage && !options.lesson;
  const again = () => {
    close();
    options.onNewGame?.();
  };
  const askAgain = options.onNewGame && (() => (over && !options.again?.always ? again() : go('new')));
  const exit = () => {
    close();
    options.onMainMenu();
  };
  const leave = () => (options.leaveMessage ? go('leave') : exit());
  const howToPlay = options.onRules && (() => {
    close();
    options.onRules!();
  });
  const bar = useRef<HTMLDivElement>(null);
  const showRules = () => {
    const chip = bar.current?.querySelector<HTMLElement>('.rules-chip');
    if (chip) chip.click();
    else if (howToPlay) howToPlay();
    else return false;
  };

  // The same keys at the table and while the Menu is open.
  const keys = {
    again: askAgain,
    leave,
    ...(options.lesson ? {} : { scores: () => go('scores') }),
    settings: () => settings('general'),
    menuKeys: () => settings('keys'),
  };
  // A controller has a button of its own for the Menu; its button to go back only goes back.
  useKeys({ ...keys, Escape: () => (fromController() ? false : go('main')), Start: () => go('main'), rules: showRules });

  return (
    <>
      <div className="bar-tools">
        {!options.lesson && (
          <button className="tool" aria-label="Scoreboard" title={title('Scoreboard', 'scores')} aria-haspopup="dialog" aria-expanded={view === 'scores'} {...aria('scores')} onClick={() => go('scores')}>
            <CupIcon />
          </button>
        )}
        <SoundControl inBar />
        {options.beside?.button}
      </div>
      <div className="bar-extra" ref={bar}>
        {rules && (
          <Tip className="rules-chip" label="Rules" title={title('Rules of this table', 'rules')} tips={rules} wide {...(onOpenChange ? { onPin: onOpenChange } : {})}>
            <span aria-hidden="true">?</span> <span className="rules-chip-label">Rules</span>
          </Tip>
        )}
        <button className="menu-btn" title="Menu (Esc)" aria-haspopup="dialog" aria-expanded={open} aria-keyshortcuts="Escape" onClick={() => go('main')}>
          <MenuIcon /> <span className="menu-label">Menu</span>
        </button>
      </div>

      {view === 'main' && (
        <Modal title="Menu" onClose={close} className="game-menu" keys={keys}>
          <p className="menu-sub muted">{options.title}</p>
          <nav className="menu-list" aria-label="Game menu">
            <button className="primary" data-autofocus onClick={close}>Resume game<KeyCap of="escape" /><PadButton name="Start" /></button>
            {askAgain && <button onClick={askAgain} {...aria('again')}>{options.again?.label ?? 'New game'}<KeyCap of="again" /></button>}
            {options.onEndForAll && <button onClick={() => go('end')}>End game for everyone</button>}
            <button onClick={leave} {...aria('leave')}>{options.lesson ? 'Leave the lesson' : 'Main menu'}<KeyCap of="leave" /></button>
          </nav>
          <div className="menu-tiles">
            {howToPlay && <button className="menu-tile" onClick={howToPlay}><Sprite rows={EMBLEM} size={26} smooth />How to play</button>}
            <button className="menu-tile" title={title('Settings', 'settings')} {...aria('settings')} onClick={() => settings('general')}><Sprite rows={COG_ICON} palette={COG_COLOURS} size={26} smooth />Settings</button>
            <FullScreenTile />
          </div>
        </Modal>
      )}

      {view === 'scores' && (
        <Modal title={fight ? 'The fight so far' : 'Scoreboard'} onClose={close} className="game-menu wide" keys={{ scores: close }}>
          {scoreboard ?? <p className="muted">{fight ? 'No round has finished yet. What every round does to both sides appears here.' : 'No round has finished yet. The scores of every round appear here.'}</p>}
          <div className="modal-actions">
            <button className="primary" data-autofocus onClick={close}>Resume game</button>
          </div>
        </Modal>
      )}

      {view === 'settings' && <Prefs at={group} onClose={close} back={back} />}

      {view === 'new' && (
        <ConfirmDialog
          title={options.again?.title ?? 'Start a new game?'}
          message={options.again?.message ?? "Same players and the same rules, freshly shuffled. This game's scores are lost."}
          confirmLabel={options.again?.label ?? 'New game'}
          confirmKey="again"
          cancelLabel="Keep playing"
          onCancel={close}
          onConfirm={again}
        />
      )}

      {view === 'leave' && (
        <ConfirmDialog
          title="Leave to the main menu?"
          message={options.leaveMessage}
          confirmLabel="Leave"
          confirmKey="leave"
          cancelLabel="Keep playing"
          onCancel={close}
          onConfirm={exit}
        />
      )}

      {view === 'end' && (
        <ConfirmDialog
          title="End the game for everyone?"
          message="Every player goes back to the lobby, and this game's scores are lost."
          confirmLabel="End game"
          cancelLabel="Keep playing"
          onCancel={back}
          onConfirm={() => {
            close();
            options.onEndForAll?.();
          }}
        />
      )}
    </>
  );
}
