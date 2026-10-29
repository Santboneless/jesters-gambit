import { useEffect, useState } from 'react';
import { Online } from './online.tsx';
import { Practice } from './practice.tsx';

/** "#practice" opens the one-screen practice mode; everything else is online play. */
export function App() {
  const [practice, setPractice] = useState(() => location.hash === '#practice');
  useEffect(() => {
    const onHash = () => setPractice(location.hash === '#practice');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  if (practice) return <Practice onExit={() => (location.hash = '')} />;
  return <Online onPractice={() => (location.hash = 'practice')} />;
}
