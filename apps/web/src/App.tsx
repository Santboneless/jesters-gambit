import { useCallback, useEffect, useState } from 'react';
import { Online } from './online.tsx';
import { Practice } from './practice.tsx';
import { SoloMode } from './solo.tsx';
import { ExtremeMode } from './extreme.tsx';
import { Rules } from './rules.tsx';
import { Castle } from './art/Castle.tsx';
import { SoundControl } from './fx/SoundControl.tsx';
import { play } from './fx/audio.ts';

/**
 * "#practice" opens the one-screen practice mode, "#solo" the game against bots, "#extreme" Wizard Extreme
 * against bots; everything else is online play.
 * "How to play" opens on top of the current screen, which stays mounted (and connected)
 * underneath, so reading the rules in a lobby never drops your seat.
 */
export function App() {
  const [mode, setMode] = useState(() => location.hash);
  const [rules, setRules] = useState(false);
  useEffect(() => {
    const onHash = () => setMode(location.hash);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // The browser's back button closes the rules.
  useEffect(() => {
    const onPop = () => setRules(false);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  // Interface sounds for every button and tick box (cards, bids and suits have their own sounds).
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const b = (e.target as Element | null)?.closest?.('button');
      if (b && !b.disabled && !b.closest('.cardbtn, .bid, .suit-btn, .sound-ctl')) play('click');
    };
    const onChange = (e: Event) => {
      const t = e.target as HTMLInputElement | null;
      if (t?.type === 'checkbox' || t?.type === 'radio') play('toggle');
    };
    document.addEventListener('click', onClick);
    document.addEventListener('change', onChange);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('change', onChange);
    };
  }, []);

  const openRules = useCallback(() => {
    play('page', { delay: 40 });
    history.pushState({ rules: true }, '');
    setRules(true);
  }, []);
  const closeRules = useCallback(() => {
    if (history.state?.rules) history.back();
    else setRules(false);
  }, []);

  return (
    <Castle>
      <div hidden={rules}>
        {mode === '#practice' ? (
          <Practice onExit={() => (location.hash = '')} onRules={openRules} />
        ) : mode === '#solo' ? (
          <SoloMode onExit={() => (location.hash = '')} onRules={openRules} />
        ) : mode === '#extreme' ? (
          <ExtremeMode onExit={() => (location.hash = '')} onRules={openRules} />
        ) : (
          <Online onPractice={() => (location.hash = 'practice')} onSolo={() => (location.hash = 'solo')} onRules={openRules} />
        )}
      </div>
      {rules && <Rules onClose={closeRules} />}
      <SoundControl />
    </Castle>
  );
}
