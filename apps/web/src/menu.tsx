// The in-game Menu button (top right of the table). One button instead of a row of them:
// Resume, New game (solo only, same settings), Scoreboard, Sound, Theme, How to play, Main menu
// (and End game for everyone, for an online host). Anything that loses a game asks first.
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ConfirmDialog, Modal } from './dialog.tsx';
import { SoundPanel } from './fx/SoundControl.tsx';
import { play } from './fx/audio.ts';
import { isClassic } from './art/theme.ts';
import { LookPicker } from './lookpicker.tsx';
import { bodyClass } from './shell.tsx';

export type MenuOptions = {
  /** Shown at the top of the menu, e.g. "Solo vs bots" or "Room ABCD". */
  title: string;
  /** Solo only: start again with the same players and settings. */
  onNewGame?: () => void;
  /** Boss battles: what starting again is called there, and what it means. */
  again?: { label: string; title: string; message: string };
  onRules?: () => void;
  /** The tutorial: no scoreboard, and leaving goes back to where it was started. */
  lesson?: boolean;
  onMainMenu: () => void;
  /** What leaving means (asked before leaving). No message: leave without asking (e.g. after the game). */
  leaveMessage?: ReactNode;
  /** Online host: end the game for everyone and go back to the lobby. */
  onEndForAll?: () => void;
  /** Called when the menu opens or closes (solo pauses the bots while it is open). */
  onOpenChange?: (open: boolean) => void;
};

type View = 'main' | 'scores' | 'sound' | 'theme' | 'new' | 'leave' | 'end';

function MenuIcon() {
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M3 3h14v1h1v1h-1v1H3V5H2V4h1zM3 9h14v1h1v1h-1v1H3v-1H2v-1h1zM3 15h14v1h1v1h-1v1H3v-1H2v-1h1z" fill="currentColor" />
    </svg>
  );
}

/** Hides the browser's own bars too. Not shown where the browser can't (iPhones). */
function FullScreenButton() {
  const [on, setOn] = useState(() => !!document.fullscreenElement);
  useEffect(() => {
    const sync = () => setOn(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  if (!document.fullscreenEnabled) return null;
  const toggle = () => { (on ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); };
  return <button onClick={toggle}>{on ? 'Leave full screen' : 'Full screen'}</button>;
}

export function GameMenu({ options, scoreboard }: { options: MenuOptions; scoreboard: ReactNode }) {
  const [view, setView] = useState<View | null>(null);
  const open = view !== null;
  const { onOpenChange } = options;
  useEffect(() => {
    onOpenChange?.(open);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // In a game the corner speaker is hidden: Sound lives in this menu.
  useEffect(() => {
    return bodyClass('in-game');
  }, []);

  const close = () => setView(null);
  const go = (v: View) => {
    play('page');
    setView(v);
  };
  const leave = () => {
    if (options.leaveMessage) go('leave');
    else {
      close();
      options.onMainMenu();
    }
  };

  return (
    <>
      <button className="menu-btn" aria-haspopup="dialog" aria-expanded={open} onClick={() => go('main')}>
        <MenuIcon /> <span className="menu-label">Menu</span>
      </button>

      {view === 'main' && (
        <Modal title="Menu" onClose={close} className="game-menu">
          <p className="menu-sub muted">{options.title}</p>
          <nav className="menu-list" aria-label="Game menu">
            <button className="primary" data-autofocus onClick={close}>Resume game</button>
            {options.onNewGame && <button onClick={() => go('new')}>{options.again?.label ?? 'New game'}</button>}
            {!options.lesson && <button onClick={() => go('scores')}>Scoreboard</button>}
            <button onClick={() => go('sound')}>Sound</button>
            {!isClassic() && <button onClick={() => go('theme')}>Theme</button>}
            <FullScreenButton />
            {options.onRules && (
              <button onClick={() => {
                close();
                options.onRules!();
              }}>How to play</button>
            )}
            {options.onEndForAll && <button onClick={() => go('end')}>End game for everyone</button>}
            <button onClick={leave}>{options.lesson ? 'Leave the lesson' : 'Main menu'}</button>
          </nav>
        </Modal>
      )}

      {view === 'scores' && (
        <Modal title="Scoreboard" onClose={close} className="game-menu wide">
          {scoreboard ?? <p className="muted">No round has finished yet. The scores of every round appear here.</p>}
          <div className="modal-actions">
            <button onClick={() => go('main')}>Back</button>
            <button className="primary" data-autofocus onClick={close}>Resume game</button>
          </div>
        </Modal>
      )}

      {view === 'sound' && (
        <Modal title="Sound" onClose={close} className="game-menu">
          <SoundPanel />
          <div className="modal-actions">
            <button onClick={() => go('main')}>Back</button>
            <button className="primary" onClick={close}>Resume game</button>
          </div>
        </Modal>
      )}

      {view === 'theme' && <LookPicker onClose={close} back={() => go('main')} />}

      {view === 'new' && (
        <ConfirmDialog
          title={options.again?.title ?? 'Start a new game?'}
          message={options.again?.message ?? "Same players and the same rules, freshly shuffled. This game's scores are lost."}
          confirmLabel={options.again?.label ?? 'New game'}
          cancelLabel="Keep playing"
          onCancel={() => go('main')}
          onConfirm={() => {
            close();
            options.onNewGame?.();
          }}
        />
      )}

      {view === 'leave' && (
        <ConfirmDialog
          title="Leave to the main menu?"
          message={options.leaveMessage}
          confirmLabel="Leave"
          cancelLabel="Keep playing"
          onCancel={() => go('main')}
          onConfirm={() => {
            close();
            options.onMainMenu();
          }}
        />
      )}

      {view === 'end' && (
        <ConfirmDialog
          title="End the game for everyone?"
          message="Every player goes back to the lobby, and this game's scores are lost."
          confirmLabel="End game"
          cancelLabel="Keep playing"
          onCancel={() => go('main')}
          onConfirm={() => {
            close();
            options.onEndForAll?.();
          }}
        />
      )}
    </>
  );
}
