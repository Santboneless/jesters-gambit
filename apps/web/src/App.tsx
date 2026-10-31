import { useCallback, useEffect, useState } from 'react';
import { Online } from './online.tsx';
import { Practice } from './practice.tsx';
import { Rules } from './rules.tsx';
import { Castle } from './art/Castle.tsx';

/**
 * "#practice" opens the one-screen practice mode; everything else is online play.
 * "How to play" opens on top of the current screen, which stays mounted (and connected)
 * underneath, so reading the rules in a lobby never drops your seat.
 */
export function App() {
  const [practice, setPractice] = useState(() => location.hash === '#practice');
  const [rules, setRules] = useState(false);
  useEffect(() => {
    const onHash = () => setPractice(location.hash === '#practice');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // The browser's back button closes the rules.
  useEffect(() => {
    const onPop = () => setRules(false);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const openRules = useCallback(() => {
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
        {practice ? (
          <Practice onExit={() => (location.hash = '')} onRules={openRules} />
        ) : (
          <Online onPractice={() => (location.hash = 'practice')} onRules={openRules} />
        )}
      </div>
      {rules && <Rules onClose={closeRules} />}
    </Castle>
  );
}
