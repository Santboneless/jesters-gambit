import { useCallback, useEffect, useRef, useState } from 'react';
import { Online } from './online.tsx';
import { SoloMode } from './solo.tsx';
import { BossMode } from './boss.tsx';
import { SoloMenu } from './solomenu.tsx';
import { ExtremeMode } from './extreme.tsx';
import { Rules } from './rules.tsx';
import { Intro, introWanted } from './intro.tsx';
import type { RulesPage } from './rules.tsx';
import { Castle } from './art/Castle.tsx';
import { useLook } from './art/theme.ts';
import { SoundControl, toggleSound } from './fx/SoundControl.tsx';
import { choose, fromController, nearest, onArrows, ready, usedKeyboard, useKeys } from './keys.ts';
import type { Arrow } from './keys.ts';
import { Controller } from './controllerhints.tsx';
import { fullScreen } from './platform.ts';
import { play } from './fx/audio.ts';

/**
 * "#solo" opens the choice between story mode ("#story", the bosses) and free play ("#free", a game against bots);
 * "#extreme" is Wizard Extreme against bots; everything else is online play. (The one-screen practice mode was removed once bots existed; an old "#practice" link opens the home page.)
 * "How to play" opens on top of the current screen, which stays mounted (and connected)
 * underneath, so reading the rules in a lobby never drops your seat.
 */
const go = (page: string) => { location.hash = page; };

export function App() {
  useLook(); // names of the special cards are in many texts (say() in art/theme.ts): draw everything again when the look changes
  const [mode, setMode] = useState(() => location.hash);
  const [rules, setRules] = useState(false);
  const [rulesPage, setRulesPage] = useState<RulesPage>('tutorial');
  /** Straight to a lesson, not to the page (a newcomer follows the Jester). */
  const [lesson, setLesson] = useState<string | undefined>();
  const [intro, setIntro] = useState(introWanted);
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
      if (b && !b.disabled && !b.closest('.cardbtn, .bid, .suit-btn, .sound-ctl, .sound-tool')) play('click');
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

  // Keys that work everywhere, and the arrows on the menus (tables, dialogs and the rules have their own: keys.ts).
  const screen = useRef<HTMLDivElement>(null);
  const walk = (a: Arrow | null): void | false => {
    const at = document.activeElement;
    const here = at instanceof HTMLElement && at !== document.body && screen.current?.contains(at) && ready(at) ? at : null;
    if (!here && !usedKeyboard()) return false; // the page scrolls, as always
    // The speaker in the corner isn't part of the screen: Enter presses it.
    if (!here && !a && at instanceof HTMLElement && at.matches('button, input') && ready(at)) return false;
    // At the table, while the others play, a controller doesn't wander off to the buttons at the top.
    if (!here && fromController() && document.body.classList.contains('in-game')) return false;
    const all = [...(screen.current?.querySelectorAll<HTMLElement>('button, a[href], select, input') ?? [])].filter(ready);
    if (here) return a ? choose(nearest(here, all, a)) : false;
    choose(all.find((b) => b.matches('.boss-tile.next')) ?? all.find((b) => b.matches('.primary')) ?? all[0]);
  };
  useKeys({ ...onArrows(walk), Space: () => walk(null), Enter: () => walk(null) });
  useKeys({
    m: toggleSound,
    f: () => (fullScreen.possible() ? fullScreen.set(!fullScreen.now()) : false),
  }, { always: true });

  // Called straight from onClick handlers too, so anything but a page's name opens the tutorial.
  const openRules = useCallback((page?: unknown, at?: string) => {
    setRulesPage(typeof page === 'string' ? (page as RulesPage) : 'tutorial');
    setLesson(typeof at === 'string' ? at : undefined);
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
      <div className="screen" hidden={rules} inert={intro} ref={screen}>
        {mode === '#solo' ? (
          <SoloMenu onStory={() => go('story')} onFree={() => go('free')} onBack={() => go('')} />
        ) : mode === '#free' ? (
          <SoloMode onExit={() => go('')} onBack={() => go('solo')} onRules={openRules} />
        ) : mode === '#story' || mode === '#bosses' ? (
          <BossMode onExit={() => go('')} onBack={() => go('solo')} onRules={openRules} />
        ) : mode === '#extreme' ? (
          <ExtremeMode onExit={() => go('')} onBack={() => go('free')} onRules={openRules} />
        ) : (
          <Online onSolo={() => go('solo')} onRules={openRules} />
        )}
      </div>
      {rules && <Rules onClose={closeRules} page={rulesPage} lesson={lesson} />}
      {intro && <Intro onDone={(learn) => { setIntro(false); if (learn) openRules('tutorial', 'goal'); }} />}
      <SoundControl />
      <Controller />
    </Castle>
  );
}
