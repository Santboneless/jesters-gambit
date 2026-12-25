import { useCallback, useEffect, useRef, useState } from 'react';
import { Online } from './online.tsx';
import { Later, PARTS, fetchEarly } from './later.tsx';
import { Intro, introWanted } from './intro.tsx';
import type { RulesPage } from './rules.tsx';
import { Castle } from './art/Castle.tsx';
import { useLook } from './art/theme.ts';
import { SoundControl, toggleSound } from './fx/SoundControl.tsx';
import { TurnPhone } from './turnphone.tsx';
import { choose, fromController, nearest, onArrows, ready, usedKeyboard, useKeys } from './keys.ts';
import type { Arrow } from './keys.ts';
import { Controller } from './controllerhints.tsx';
import { fullScreen } from './platform.ts';
import { play } from './fx/audio.ts';

/**
 * "#solo" opens the choice between story mode ("#story", the bosses) and free play ("#free", a game against bots);
 * "#road" is the Road, a run against the bosses with keepsakes ("#run" too, its old name); "#daily" is the daily deal, "#weekly" the weekly challenge; "#extreme" is Sealed Fate against bots; "#stats" are your own numbers; everything else is online play. (The one-screen practice mode was removed once bots existed; an old "#practice" link opens the home page.)
 * "How to play" opens on top of the current screen, which stays mounted (and connected)
 * underneath, so reading the rules in a lobby never drops your seat.
 * Every page but the home page is loaded when it is first opened (later.tsx).
 */
const go = (page: string) => {
  location.hash = page;
  // The browser reports the change a moment later. Until then a quick next key would still go to the page that closes.
  window.dispatchEvent(new HashChangeEvent('hashchange'));
};
/** Solo games live only in this page. */
const ALONE: Partial<Record<string, typeof PARTS.solo | typeof PARTS.daily | typeof PARTS.story | typeof PARTS.road | typeof PARTS.extreme>> = { '#free': PARTS.solo, '#daily': PARTS.daily, '#weekly': PARTS.daily, '#story': PARTS.story, '#bosses': PARTS.story, '#road': PARTS.road, '#run': PARTS.road, '#extreme': PARTS.extreme };
/** What openRules leaves in the history: a page that is loaded again opens "How to play" where it was. */
const opened = (): { rules?: boolean; page?: RulesPage; at?: string } => history.state ?? {};

export function App() {
  useLook(); // names of the special cards are in many texts (say() in art/theme.ts): draw everything again when the look changes
  const [mode, setMode] = useState(() => location.hash);
  const [rules, setRules] = useState(() => !!opened().rules);
  const [rulesPage, setRulesPage] = useState<RulesPage>(() => opened().page ?? 'tutorial');
  /** Straight to a lesson, not to the page (a newcomer follows the Jester). */
  const [lesson, setLesson] = useState(() => opened().at);
  const [intro, setIntro] = useState(introWanted);
  /** Free play begins with a first game, already set up (D-143), instead of its settings. */
  const [first, setFirst] = useState(false);
  useEffect(() => { if (mode !== '#free') setFirst(false); }, [mode]);
  /** The online room you are in, if any. */
  const [room, setRoom] = useState<'lobby' | 'inGame' | null>(null);
  useEffect(() => {
    const onHash = () => setMode(location.hash);
    window.addEventListener('hashchange', onHash);
    onHash(); // it may have changed since the page was drawn, before anybody listened
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // The browser's back button closes the rules.
  useEffect(() => {
    const onPop = () => setRules(false);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  // "How to play" comes along with a solo game: if it failed later, the page couldn't be loaded again without losing the game.
  const alone = ALONE[mode];
  const home = !mode || mode === '#';
  useEffect(() => { if (alone) fetchEarly(alone, PARTS.rules); }, [alone]);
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
    // Beside a boss there are only bosses; if they are still locked, left and right stay where they are.
    const bosses = a === 'ArrowLeft' || a === 'ArrowRight' ? here?.closest('.boss-grid') : null;
    if (here) return a ? choose(nearest(here, bosses ? all.filter((b) => bosses.contains(b)) : all, a)) : false;
    choose(all.find((b) => b.matches('.boss-tile.next')) ?? all.find((b) => b.matches('.primary')) ?? all[0]);
  };
  useKeys({ ...onArrows(walk), Space: () => walk(null), Enter: () => walk(null) });
  useKeys({
    m: toggleSound,
    f: () => (fullScreen.possible() ? fullScreen.set(!fullScreen.now()) : false),
  }, { always: true });

  // Called straight from onClick handlers too, so anything but a page's name opens the tutorial.
  const before = useRef<HTMLElement | null>(null);
  const openRules = useCallback((page?: unknown, at?: string) => {
    const to = { page: typeof page === 'string' ? (page as RulesPage) : 'tutorial', at: typeof at === 'string' ? at : undefined };
    before.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    setRulesPage(to.page);
    setLesson(to.at);
    play('page', { delay: 40 });
    history.pushState({ rules: true, ...to }, '');
    setRules(true);
  }, []);
  // Back from "How to play": the keyboard goes on where it was. The page was hidden meanwhile, and that takes the focus away.
  useEffect(() => { if (!rules) before.current?.focus({ preventScroll: true }); }, [rules]);
  const closeRules = useCallback(() => {
    if (history.state?.rules) history.back();
    else setRules(false);
  }, []);
  // The cards are dealt while you read in the lobby: to the table. (What you open during a game stays open.)
  const roomWas = useRef(room);
  useEffect(() => {
    if (roomWas.current === 'lobby' && room === 'inGame' && rules) closeRules();
    roomWas.current = room;
  }, [room]); // eslint-disable-line react-hooks/exhaustive-deps
  const firstGame = () => {
    setFirst(true);
    // From the tutorial its page in the history becomes the game, so that "back" leads home.
    if (rules) history.replaceState(null, '', '#free');
    else history.pushState(null, '', '#free');
    setRules(false);
    setMode('#free');
  };

  return (
    <Castle>
      <div className="screen" hidden={rules} inert={intro} ref={screen}>
        {mode === '#solo' ? (
          <Later part={PARTS.soloMenu} onBack={() => go('')}>
            {({ SoloMenu }) => <SoloMenu onStory={() => go('story')} onFree={() => go('free')} onRoad={() => go('road')} onDaily={() => go('daily')} onWeekly={() => go('weekly')} onBack={() => go('')} />}
          </Later>
        ) : mode === '#free' ? (
          <Later part={PARTS.solo} onBack={() => go('solo')}>
            {({ SoloMode }) => <SoloMode onExit={() => go('')} onBack={() => go('solo')} onRules={openRules} first={first} />}
          </Later>
        ) : mode === '#daily' || mode === '#weekly' ? (
          <Later part={PARTS.daily} onBack={() => go('solo')}>
            {({ DailyMode }) => <DailyMode key={mode} kind={mode === '#weekly' ? 'weekly' : 'daily'} onExit={() => go('')} onBack={() => go('solo')} onRules={openRules} />}
          </Later>
        ) : mode === '#story' || mode === '#bosses' ? (
          <Later part={PARTS.story} onBack={() => go('solo')}>
            {({ BossMode }) => <BossMode onExit={() => go('')} onBack={() => go('solo')} onRules={openRules} />}
          </Later>
        ) : mode === '#road' || mode === '#run' ? (
          <Later part={PARTS.road} onBack={() => go('solo')}>
            {({ Road }) => <Road onExit={() => go('')} onBack={() => go('solo')} onRules={openRules} />}
          </Later>
        ) : mode === '#extreme' ? (
          <Later part={PARTS.extreme} onBack={() => go('free')}>
            {({ ExtremeMode }) => <ExtremeMode onExit={() => go('')} onBack={() => go('free')} onRules={openRules} />}
          </Later>
        ) : mode === '#stats' ? (
          <Later part={PARTS.stats} onBack={() => go('')}>
            {({ StatsPage }) => <StatsPage onBack={() => go('')} />}
          </Later>
        ) : (
          <Online onSolo={() => go('solo')} onRules={openRules} onRoom={setRoom} />
        )}
      </div>
      {rules && (
        <Later part={PARTS.rules} onBack={closeRules} cover keepPage={!!alone}>
          {({ Rules }) => <Rules onClose={closeRules} page={rulesPage} lesson={lesson} {...(home && !room ? { onPlay: firstGame } : {})} />}
        </Later>
      )}
      {intro && <Intro onDone={(way) => { setIntro(false); if (way === 'learn') openRules('tutorial', 'goal'); if (way === 'play') firstGame(); }} />}
      <SoundControl />
      <Controller />
      <TurnPhone />
    </Castle>
  );
}
