// Story mode (solo): sixteen opponents with a character of their own along one way, opened one after another, and one more who
// comes when they are all beaten (D-196). Four difficulties, each with its own stars. The rules of a battle live in the engine
// (boss.ts); here are the screens: meet a boss, fight it at the normal table. The way: storypage.tsx. The book that tells the
// tale on it: book.tsx (D-205); when it is opened is decided here.
import type { OpenRules } from './howto.tsx';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  BOSSES,
  BOSS_ID,
  MATE_ID,
  DIFFICULTIES,
  YOU_ID,
  battlePlayers,
  battleStars,
  battleState,
  bossAt,
  bossById,
  cardsInRound,
  getPlayerView,
} from '@wizard/game-engine';
import type { Battle, Blows, Boss, BossId, BossLines, Difficulty, GameState, PlayerView, RoundResult, RunSeen, StoryBossId } from '@wizard/game-engine';
import { MAX_NAME_LENGTH } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import { faceURL } from './art/cardart.ts';
import { useTitle } from './art/cover.ts';
import { PACKS, chosenLook, inCostume, say as inLook } from './art/theme.ts';
import { BossEntrance, Versus } from './bossentrance.tsx';
import { reducedMotion, useCountUp, useTimers } from './art/motion.ts';
import { loadName } from './connection.ts';
import { play, useLowLife, useMusic } from './fx/audio.ts';
import { blowEffect, lifeEffect } from './fx/cardfx.ts';
import { tremble } from './fx/tremble.ts';
import { hitSound } from './fx/synth.ts';
import { BlowStage } from './blow.tsx';
import { forceOf, painOf, shakeOf, sizeOf, stopOf, thrownBack, towards } from './force.ts';
import { landing, landingOnYou, roundBlow } from './roadsum.ts';
import { fightHistory, whyHurt } from './fightsum.ts';
import { FightSheet, LastRound, StoryDeeds, StoryEnd, StoryRound } from './fightresult.tsx';
import { bidVerdict } from './stakes.tsx';
import type { RoundBlow } from './roadsum.ts';
import { Tip } from './ruletips.tsx';
import type { RuleTip } from './ruletips.tsx';
import type { MenuOptions } from './menu.tsx';
import { Summon } from './summon.tsx';
import { LessonButton, WatchButton } from './watch.tsx';
import { GameTable } from './table.tsx';
import type { Coach } from './table.tsx';
import { SoloEmotes } from './soloemotes.tsx';
import { storage } from './platform.ts';
import { useKeys } from './keys.ts';
import { LAST_KEY, WAY, STUCK, bossCard, deckCard, hadOldStory, helpFor, isBeaten, isOpen, listed, loadProgress, nextStop, passBy, record } from './story.ts';
import { allToTell, arrival, atShelf, due, soFar, taleNow, toTell, told, worldToTell } from './tales.ts';
import type { Page } from './tales.ts';
import { StoryPage } from './storypage.tsx';
import { Book, Shelf } from './book.tsx';
import { MeetPlace } from './meetplace.tsx';
import { Stars } from './stars.tsx';
import { LEVEL_NAME } from './levelname.ts';
import { big } from './numbers.ts';
import { Spoken } from './spoken.tsx';
import { BATTLE, battleBegun, battleOf, bossOf } from './savekinds.ts';
import type { BattleTable } from './savekinds.ts';
import { useStats } from './stats.ts';
import { Waiting, useSavedGame } from './usesave.tsx';

// ---- what is remembered in this browser (the progress itself: story.ts) -------------------------
const LEVEL_KEY = 'jg-boss-level';
/** The bosses that have made their entrance: next time it is a short one. */
const MET_KEY = 'jg-boss-met';
const store = storage;
export { Stars };
const WIZARD = BOSSES.find((b) => b.secret)!;
const sheOf = (b: Boss) => (PACKS[chosenLook()]?.bosses?.[b.id]?.she ? { she: true } : {});

export const LEVELS: Record<Difficulty, { name: string; text: string }> = {
  easy: { name: LEVEL_NAME.easy, text: 'The bosses think less, and you have more life.' },
  medium: { name: LEVEL_NAME.medium, text: 'The story as it is meant to be.' },
  hard: { name: LEVEL_NAME.hard, text: 'The bosses remember every card and go for you.' },
  challenge: { name: LEVEL_NAME.challenge, text: 'For masters. The bosses play their very best, and the whole table plays against you.' },
};
function loadLevel(): Difficulty {
  const v = store.get(LEVEL_KEY);
  return DIFFICULTIES.find((d) => d === v) ?? 'medium';
}
function LevelPicker({ level, onChange }: { level: Difficulty; onChange: (d: Difficulty) => void }) {
  return (
    <div className="level-picker">
      <div className="level-row" role="radiogroup" aria-label="Difficulty">
        {DIFFICULTIES.map((d) => (
          <button key={d} role="radio" aria-checked={d === level} className={`level ${d} ${d === level ? 'on' : ''}`} onClick={() => { play('select'); store.set(LEVEL_KEY, d); onChange(d); }}>
            {LEVELS[d].name}
          </button>
        ))}
      </div>
      <p className="muted small">{LEVELS[level].text}</p>
    </div>
  );
}

// ---- small pieces -----------------------------------------------------------------------------
const pick = (lines: readonly string[]) => lines[Math.floor(Math.random() * lines.length)] ?? '';

/** How a boss arrives, with a greeting: at full length the first time, short from then on. */
export type Arrival = { boss: Boss; from: Element | null; short: boolean; line: string };
export function arrive(b: Boss, from: Element | null = null): Arrival {
  const met = (store.get(MET_KEY) ?? '').split(' ');
  if (!met.includes(b.id)) store.set(MET_KEY, [...met, b.id].join(' ').trim());
  return { boss: b, from, short: met.includes(b.id), line: pick(inCostume(b).lines.greet) };
}
/** The Sorcerer comes out of the cards of all the others: those of the deck, on which whoever lost to him ended up. */
export function SecretEntrance({ onDone }: { onDone: () => void }) {
  return <Summon mode="appear" cards={WAY.map(deckCard)} name={inCostume(WIZARD).name} {...sheOf(WIZARD)} quote={inCostume(WIZARD).lines.greet[0]!} onDone={onDone} />;
}
export const yourName = () => loadName().trim().slice(0, MAX_NAME_LENGTH) || 'You';

// ---- the mode ---------------------------------------------------------------------------------
/** `onExit`: to the home page. `onBack`: to the solo page. */
type Props = { onExit: () => void; onRules: OpenRules };

export function BossMode({ onExit, onBack, onRules }: Props & { onBack: () => void }) {
  const [progress, setProgress] = useState(loadProgress);
  const { table, over: decided, error, offer, goOn, start, leave, act, next: nextRound, makeRoom, question, menu } = useSavedGame(BATTLE, {
    what: 'battle', begun: battleBegun, lost: (t) => <>Your last battle is still open: {foeOf(t)}, {standOf(t)} It can't be continued after that, and doesn't count as a loss.</>,
    // Written down once, as soon as it is decided.
    onEnd: ({ state, from }) => {
      const stars = battleStars(battleOf(state, from));
      if (stars && !isBeaten(loadProgress(), bossById(from.boss))) due(from.boss);
      setProgress(record(from.boss, from.level, stars));
    },
  });
  const [level, setLevel] = useState(() => table?.from.level ?? loadLevel());
  const [chosen, setChosen] = useState<BossId | null>(() => table?.from.boss ?? null);
  const [summon, setSummon] = useState(false);
  /** The book is open (D-205): what it tells, and what comes when it is shut. */
  const [book, setBook] = useState<{ pages: readonly Page[]; last: string; then: () => void } | null>(null);
  /** The two books on their shelf: before anything has been told, and whenever somebody wants the other one. */
  const [shelf, setShelf] = useState<'first' | 'again' | null>(() => (!table && atShelf() ? 'first' : null));
  const [reading, setReading] = useState(false);
  /** A boss was chosen: its entrance lies over the page, which becomes the boss's own as soon as it is covered. */
  const [entering, setEntering] = useState<Arrival | null>(null);
  /** Fight was pressed: you against the boss, once per boss and visit; the table is laid out below. */
  const [versus, setVersus] = useState<BossId | null>(null);
  const [fought] = useState(() => new Set<BossId>());
  const boss = chosen && inCostume(bossById(chosen));
  useEffect(() => { window.scrollTo(0, 0); }, [chosen, table?.id]);

  const enter = (b: Boss | null, from: Element | null = null) => {
    if (!b || b.secret || reducedMotion()) { setEntering(null); setChosen(b?.id ?? null); leave(); return; }
    setEntering(arrive(b, from));
  };
  /** To its page. The first time the book tells first what you find there. */
  const meet = (b: Boss | null, from: Element | null = null) => {
    const pages = b ? arrival(b.id) : [];
    if (!b || !pages.length) return enter(b, from);
    setBook({ pages, last: meetLabel(b), then: () => { told(b.id); enter(b); } });
  };
  const meetLabel = (b: Boss) => `Meet ${inCostume(b).name.replace(/^The /, 'the ')}`;
  // Back, one page at a time (a battle has its Menu).
  useKeys({ Escape: () => (boss && table ? false : boss ? enter(null) : onBack()) });
  const begin = (id = chosen, at = level) => id && start({ boss: id as StoryBossId, level: at, name: yourName(), dealer: Math.floor(Math.random() * battlePlayers(bossById(id), '').length), seed: randomSeed() });
  const fight = () => makeRoom(() => {
    if (!chosen || reducedMotion() || fought.has(chosen)) return begin();
    fought.add(chosen);
    setVersus(chosen);
  });
  /** Back to the battle that waits, whichever boss it is against. */
  const goBack = () => {
    const t = goOn();
    if (t) { setChosen(t.from.boss); setLevel(t.from.level); }
  };
  const over = entering ? (
    <BossEntrance key={`enter-${entering.boss.id}`} boss={inCostume(entering.boss)} card={bossCard(entering.boss)} from={entering.from} line={entering.line} short={entering.short}
      onCover={() => { setChosen(entering.boss.id); leave(); }} onDone={() => setEntering(null)} />
  ) : versus ? (
    <Versus boss={bossAt(inCostume(bossById(versus)), level)} card={bossCard(bossById(versus))} you={yourName()}
      onCover={() => begin(versus)} onDone={() => setVersus(null)} />
  ) : null;
  /** All the others are beaten: he comes by himself, once, as soon as the tale is told so far. After that he waits at the end of the way. */
  const secretWaits = isOpen(progress, WIZARD) && !store.get(LAST_KEY);
  const callWizard = () => { enter(null); setSummon(true); };
  /** On the way: the book opens by itself as long as there is something new in it, then he comes who waits. */
  const tell = () => {
    const now = toTell();
    if (!now) return void (secretWaits && callWizard());
    const more = isOpen(loadProgress(), WIZARD) && !store.get(LAST_KEY);
    setBook({ pages: now.pages, last: now.what === 'begin' ? 'Set out' : more ? 'Who is there?' : 'Go on', then: () => { for (const p of now.pages) told(p.what); tell(); } });
  };
  /**
   * From the table straight on along the way (D-211): in one book what comes of the fight and what is found at the next stop, and
   * when it is shut the next one stands there. Whoever wants to choose goes to "All bosses", from the table or from the next page.
   */
  const goAlong = (from: BossId) => {
    const p = loadProgress();
    const stop = nextStop(p, bossById(from));
    const news = allToTell();
    const comes = isOpen(p, WIZARD) && !store.get(LAST_KEY);
    const ahead = stop && !comes ? arrival(stop.id) : [];
    const on = () => (comes ? callWizard() : enter(stop));
    const pages = [...news, ...ahead];
    if (!pages.length) return on();
    setBook({ pages, last: comes ? 'Who is there?' : stop ? meetLabel(stop) : 'Go on', then: () => { for (const x of pages) told(x.what); on(); } });
  };
  useLayoutEffect(() => { if (!chosen && !table && !summon && !shelf && !book) tell(); }, [chosen, !table, summon, shelf]); // eslint-disable-line react-hooks/exhaustive-deps
  /** After the page, so that it takes the focus from it, and gives it back. */
  const tales = shelf ? (
    <Shelf again={shelf === 'again'} anew={shelf === 'first' && hadOldStory()} onBack={shelf === 'again' ? () => setShelf(null) : onBack}
      onOpen={() => {
        const world = worldToTell();
        // The first time the letter follows at once; later the other book only tells of its world.
        if (!atShelf() && world.length) setBook({ pages: world, last: 'Go on', then: () => { for (const p of world) told(p.what); } });
        setShelf(null);
      }} />
  ) : reading ? (
    (() => { const chapters = soFar(progress, listed(progress)); return <Book pages={chapters.flatMap((c) => c.pages)} chapters={chapters} last="Contents" onDone={() => setReading(false)} />; })()
  ) : book ? (
    <Book key={book.pages[0]!.id} pages={book.pages} last={book.last} onTold={told} onDone={() => { setBook(null); book.then(); }} />
  ) : null;

  if (summon) return <SecretEntrance onDone={() => { store.set(LAST_KEY, '1'); setSummon(false); meet(WIZARD); }} />;
  if (boss && table) {
    const from = table.from;
    const stop = nextStop(progress, bossById(from.boss));
    const along = () => goAlong(from.boss);
    // The first win: the tale goes on.
    const next = allToTell().length ? { label: 'Go on', go: along }
      : secretWaits ? { label: 'Who is there?', go: along }
      : stop && stop.id !== from.boss ? { label: 'Next boss', go: along } : null;
    const way = helpFor(progress, bossById(from.boss), from.level);
    const lost = `${progress[from.boss]?.row ?? STUCK} lost in a row.`;
    const help = !way ? null : 'easier' in way ? {
      text: `${lost} On ${LEVELS[way.easier].name} it is more of a game, and ${LEVELS[from.level].name} can wait.`, label: `Try it on ${LEVELS[way.easier].name}`,
      go: () => makeRoom(() => { store.set(LEVEL_KEY, way.easier); setLevel(way.easier); begin(from.boss, way.easier); }),
    } : {
      text: `${lost} You can leave ${boss.name} for later and come back.`, label: 'Go on to the next boss',
      go: () => { due('by'); setProgress(passBy(from.boss)); along(); },
    };
    return (
      <>
      {over}
      {question}
      <StoryBattle key={table.id} table={table} over={decided} error={error} menu={menu} next={next} help={help} onAction={act} onNextRound={nextRound}
        onAgain={() => makeRoom(() => begin(table.from.boss, table.from.level))} onList={() => enter(null)} onExit={onExit} onRules={onRules} />
      {tales}
      </>
    );
  }
  if (boss) {
    return (
      <>
      {over}
      {question}
      <Meet key={boss.id} arriving={entering ? (entering.short ? 'short' : 'long') : null} {...(entering ? { said: entering.line } : {})} boss={bossAt(boss, level)} level={level} onLevel={setLevel} place={taleNow().stops[boss.id].place} stars={progress[boss.id]?.stars[level] ?? 0}
        onFight={fight} onBack={() => enter(null)} {...(offer?.from.boss === boss.id ? { waits: { label: `Go on: round ${offer.state.game.round}`, go: goBack } } : {})} {...(boss.secret ? { onSummon: () => setSummon(true) } : {})} />
      {tales}
      </>
    );
  }

  return (
    <>
    {over}
    <StoryPage progress={progress} level={level} levelName={LEVELS[level].name} picker={<LevelPicker level={level} onChange={setLevel} />}
      waits={offer && <Waiting title="Your battle is waiting:" label="Go on fighting" onGo={goBack}>{foeOf(offer)}, {standOf(offer)}</Waiting>}
      onMeet={(b, from) => (b.secret && secretWaits ? callWizard() : meet(b, from))} onRead={() => setReading(true)} onShelf={() => setShelf('again')} onBack={onBack} />
    {tales}
    </>
  );
}

/** "Grik (Medium)" */
const foeOf = ({ from }: BattleTable): string => `${inCostume(bossOf(from)).name} (${LEVELS[from.level].name})`;
/** "round 3. Life: you 240, Grik 90." */
function standOf({ state, from }: BattleTable): string {
  const { you, boss } = battleOf(state, from);
  return `round ${state.game.round}. Life: you ${you}, ${inCostume(bossOf(from)).name} ${boss}.`;
}

/** The rules of a battle, for the pop-ups at the table: how it works, then the boss's own rules. */
function battleTips(boss: Boss, level: Difficulty): RuleTip[] {
  return [
    { title: `Battle: ${boss.name} (${LEVELS[level].name})`, points: [
      boss.strategy,
      `Points you score hurt ${boss.name}; points you lose hurt you. It works the same the other way round.`,
      `Whoever runs out of life first loses. After ${boss.rounds} rounds the one with the greater share of life left wins.`,
      'If you both fall in the same round, or are exactly even at the end, it is a draw: the coin decides between the two of you.',
      ...(boss.ganged && !boss.heads.length ? ['Challenge: the others at the table help the boss and play against you.'] : []),
    ] },
    ...boss.twists.filter((t) => !t.modifier).map((t) => ({ title: `Boss rule: ${inLook(t.title)}`, points: [t.text] })),
  ];
}

/** Before the battle: who it is, how it plays, what its own rules do. */
export function Meet({ boss, arriving, said, place, level = 'medium', onLevel, stars = 0, run, waits, onFight, onBack, onSummon }: {
  /** Its entrance is still on: it isn't at its place yet. After the long one it has already shown what it can do. */
  arriving: 'long' | 'short' | null;
  /** The greeting it came with. */
  said?: string;
  /** Where it sits (D-196). */
  place?: string;
  boss: Boss; level?: Difficulty; onLevel?: (d: Difficulty) => void; stars?: number; onFight: () => void; onBack: () => void;
  /** On the Road (D-157): how the run stands, instead of the choice of a difficulty, the words about life, and what the way back is called. */
  run?: { head: ReactNode; life: ReactNode; back: string; more: ReactNode };
  /** A battle against this boss that can be continued. */
  waits?: { label: string; go: () => void };
  /** The Sorcerer: his entrance again. */
  onSummon?: () => void;
}) {
  useMusic('boss', 'calm');
  const [line] = useState(() => said ?? pick(boss.lines.greet));
  const [cue, setCue] = useState(arriving ? -1 : 0);
  const was = useRef(arriving);
  useEffect(() => {
    if (!arriving && was.current === 'short') setCue(0);
    was.current = arriving;
  }, [arriving]);
  // Ready for Enter, but on a phone the page stays at the top, where the boss is.
  const fightRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { fightRef.current?.focus({ preventScroll: true }); }, []);
  const others = [...boss.heads, ...boss.bystanders];
  return (
    <div className={`setup setup-wide boss-meet ${boss.secret ? 'secret' : ''} ${arriving ? 'arriving' : ''}`}>
      <div className="meet-side">
        <button className="back" onClick={onBack}>{run?.back ?? 'All bosses'}</button>
        <button className="boss-card cardbtn" onClick={onSummon ?? (() => setCue((n) => n + 1))} aria-label={`${boss.name}: show again`}>
          <MeetPlace id={boss.id} card={bossCard(boss)} delay={250} cue={cue} />
        </button>
      </div>
      <div className="boss-about">
        {run?.head}
        {place && <p className="meet-place">{place}</p>}
        <h1>{boss.name} <span className="boss-title">{boss.title}</span></h1>
        <p className="boss-quote">{line}</p>
        <p><b>How {boss.heads.length && !boss.mate ? 'it plays' : `${boss.name} plays`}</b>{boss.strategy}</p>
        {boss.twists.map((t) => <p key={t.title}><b>Boss rule: {inLook(t.title)}</b>{inLook(t.text)}</p>)}
        <p><b>Life</b>{run?.life ?? <>You {boss.life.you}, {boss.name} {boss.life.boss}. Whoever runs out first loses; after {boss.rounds} rounds the healthier one wins. A draw is settled with the coin.</>}</p>
        <p className="muted small">{boss.mate ? `At the table: ${boss.mate} with you, ${others.join(', ')} with ${boss.name}.` : boss.heads.length ? `At the table: ${[boss.name, ...others].join(', ')}.` : `Also at the table: ${others.slice(0, -1).join(', ')} and ${others.at(-1)}. ${boss.ganged ? 'They help the boss.' : 'They only play cards.'}`}</p>
        {onLevel && <LevelPicker level={level} onChange={onLevel} />}
        <div className="row setup-actions">
          {waits && <button className="primary" ref={fightRef} onClick={waits.go}>{waits.label}</button>}
          <button {...(waits ? {} : { className: 'primary', ref: fightRef })} onClick={onFight}>Fight</button>
          {run?.more}
          {stars > 0 && <Stars n={stars} />}
        </div>
      </div>
    </div>
  );
}

// ---- the battle -------------------------------------------------------------------------------
function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
}

/** The table of a battle of the story. */
function StoryBattle({ table: { id, state, from }, over, error, menu, onAction, onNextRound, onAgain, next, help, onList, onExit, onRules }: {
  table: BattleTable; over: boolean; error: string | null;
  /** What the Menu says about leaving. */
  menu: Pick<MenuOptions, 'leaveMessage'> & { onOpenChange: (open: boolean) => void };
  onAction: (a: ClientAction) => void; onNextRound: () => void;
  onAgain: () => void;
  /** After a win. */
  next: { label: string; go: () => void } | null;
  /** After too many lost battles (D-198): one calm way out beside the usual buttons. */
  help: { text: string; label: string; go: () => void } | null;
  onList: () => void;
} & Props) {
  const boss = inCostume(bossOf(from));
  const { level } = from;
  const { game, drawn } = state;
  const won = battleOf(state, from).winner === 'you';
  return (
    <BattleView
      {...{ boss, level, id, game, drawn, error, onRules }}
      onAction={onAction}
      onNextRound={onNextRound}
      menu={{
        title: `Battle: ${boss.name}, ${LEVELS[level].name}`,
        again: { label: 'Restart battle', title: 'Restart this battle?', message: `You start again from round 1 against ${boss.name}, with full life and fresh cards. It doesn't count as a loss.` },
        onNewGame: onAgain,
        onMainMenu: onExit,
        ...menu,
      }}
      end={
        <div className="row center">
          {won && next && <button className="primary" autoFocus onClick={next.go}>{next.label}</button>}
          <button className={won && next ? '' : 'primary'} onClick={onAgain}>{won ? 'Fight again' : 'Try again'}</button>
          {!won && help && <button className="help" onClick={help.go}>{help.label}</button>}
          <button onClick={onList}>All bosses</button>
        </div>
      }
      {...(!won && help ? { note: <p className="battle-help">{help.text}</p> } : {})}
    />
  );
}

/** What is different at the table of a fight on the Road (D-157, roadpage.tsx). */
export type RoadParts = {
  /** With what the keepsakes did. */
  battle: Battle;
  /** The life you came with. */
  from: number;
  see: (v: PlayerView) => PlayerView;
  open?: ReadonlySet<string>;
  beside: { left: ReactNode; right: ReactNode; dealt?: string };
  /** Instead of the first page of the rules of a battle. */
  tips: readonly RuleTip[];
  /** Under the results of a round: what it did, and what comes next. */
  result: ReactNode;
  next: ReactNode;
  /** The last round, for the stage before the results; and the keepsakes in it, as they look when they fly. */
  blow?: RoundBlow;
  did?: ReactNode;
  /** Double or Nothing, while it is tossed for. */
  stage?: ReactNode;
};

/** The table of a battle as it stands, for the story and for the Road, which keep their battles in their own ways. */
export function BattleView({ boss, level, id, game, drawn, error, onAction, onNextRound, menu, note, end, run, road, onRules, coach, disabled, foot, example }: {
  boss: Boss; level: Difficulty;
  /** Of this battle, for the statistics. */
  id: string;
  game: GameState;
  /** You and the boss toss the coin for a draw. */
  drawn: boolean;
  error: string | null;
  onAction: (a: ClientAction) => void; onNextRound: () => void;
  menu: Omit<MenuOptions, 'onRules' | 'onOpenChange'> & { onOpenChange: (open: boolean) => void };
  /** When the battle is over: what stands with the results, and the buttons below them, which stay in sight. */
  note?: ReactNode;
  end: ReactNode;
  /** On the Road: what the achievements want to know of it. */
  run?: RunSeen;
  road?: RoadParts;
  onRules: OpenRules;
  /** A lesson or an example (D-158): the Jester speaks, nothing counts, and `foot` stands below the results of the round. */
  coach?: Coach;
  disabled?: boolean;
  foot?: ReactNode;
  example?: ReactNode;
}) {
  const coin = drawn ? (game.duel?.winner ?? null) : null;
  const battle = road?.battle ?? battleState(boss, game.history, coin);
  const over = battle.winner !== null;
  // The last blow is made on the table before the results come (blow.tsx, D-183). So many have landed, which the life bars wait
  // for, and so many may be read about. The coin and the hourglass only change what came of one: that is not made again.
  const [landed, setLanded] = useState(battle.blows.length);
  /** Somebody has seen enough: the results are there already, and nothing may move under a finger. */
  const quick = useRef(false);
  const [told, setTold] = useState(battle.blows.length);
  const last: (Blows & { after?: string }) | undefined = battle.blows.at(-1);
  const pending = told < battle.blows.length;
  const lastResult = game.history.find((r) => r.round === last?.round)!;
  const makes = pending && !reducedMotion() && !!last && !last.after && last.toBoss + last.toYou > 0;
  useEffect(() => { if (pending && !makes) { setLanded(battle.blows.length); setTold(battle.blows.length); } }, [pending, makes]); // eslint-disable-line react-hooks/exhaustive-deps
  useStats(coach ? null : { id, against: 'bosses', you: YOU_ID, config: game.config, history: game.history, won: over ? battle.winner === 'you' : null });

  // The names go with the look, also when it is changed during the battle.
  const cast = Object.fromEntries(battlePlayers(boss, '').filter((p) => p.id !== YOU_ID).map((p) => [p.id, p.name]));
  const plain = getPlayerView(game, YOU_ID);
  const seen = road ? road.see(plain) : plain;
  // Nobody's points decide a fight (D-197), so the sums of the two sides aren't there; who belongs to whom is on the plates.
  const full = { ...seen, teamScores: null, players: seen.players.map((p) => ({ ...p, team: null, name: cast[p.id] ?? p.name })) };
  // A battle ends when it is decided, whatever the card game would still do (more rounds, a coin toss for the points).
  const view = over && full.phase !== 'playing' ? { ...full, phase: 'gameOver' as const, duel: drawn ? full.duel : null, currentPlayer: null } : full;
  const won = battle.winner === 'you';
  const by = drawn ? ', by the coin' : '';
  // On the Road the boss's own rule comes first: on a phone there is room for little more, and a full bag is longer than any window.
  const tips = road ? [...battleTips(boss, level).slice(1), ...road.tips] : battleTips(boss, level);
  // Modifiers have chips of their own; these are the rules only this boss has.
  const house = boss.twists.filter((t) => !t.modifier)  .map((t) => ({ label: t.title, tips: [{ title: `Boss rule: ${inLook(t.title)}`, points: [t.text] }] }));
  const start = road?.from ?? battle.max.you;
  const now = fightHistory(battle, game.history, start).at(-1);
  const result = road?.result ?? <StoryRound boss={boss} battle={battle} history={game.history} />;
  const [rise, setRise] = useState(false);
  const later = useTimers();
  return (
    <>
    {rise && <Summon mode="rise" cards={[]} name={boss.name} {...sheOf(boss)} quote={PACKS[chosenLook()]?.bosses?.[boss.id]?.rise ?? 'Enough! From now on no hand stays where it was dealt, and every blow lands harder.'} onDone={() => setRise(false)} />}
    <GameTable
      view={view}
      onAction={onAction}
      error={error}
      {...(coach ? { coach, ...(example ? { example } : {}) } : {})}
      disabled={disabled ?? false}
      record={coach ? null : { id, against: 'bosses', battle: { boss: boss.id, level, stars: over ? battleStars(battle) : null, fight: battle, ...(run ? { run } : {}) } }}
      fight={{
        aside: !!boss.mate || game.players.length > 6,
        tags: Object.fromEntries(game.players.flatMap((p) => { const tag = tagOf(boss, p.id); return tag ? [[p.id, tag]] : []; })),
        sheet: battle.blows.length ? <FightSheet boss={boss} rounds={fightHistory(battle, game.history, start)} from={start} max={battle.max.boss} /> : null,
      }}
      menu={{ ...menu, onRules: () => onRules('glance'), beside: { label: 'Emotes', button: <SoloEmotes players={view.players} you={YOU_ID} /> } }}
      banner={(settled, decided) => <BattleBar boss={boss} yourName={game.players.find((p) => p.id === YOU_ID)!.name} battle={battle} waits={makes && landed < battle.blows.length} quick={quick} from={start} history={settled ? game.history : game.history.slice(0, -1)} coin={decided ? coin : null} tips={tips} onRise={() => setRise(true)} onPin={menu.onOpenChange} />}
      house={house}
      first={tips}
      drawText="A draw! The coin decides"
      drawFace={faceURL(bossCard(boss))}
      {...(road?.stage ? { stage: road.stage } : {})}
      {...(makes ? { blow: (
        <BlowStage key={battle.blows.length} blow={road?.blow ?? roundBlow(boss, battle, lastResult)} onLand={(enough) => { quick.current = enough; setLanded(battle.blows.length); }} onDone={() => { const n = battle.blows.length; if (last.rose) later(() => setTold(n), RISE_MS); else setTold(n); }}>{road ? road.did : <StoryDeeds boss={boss} battle={battle} result={lastResult} />}</BlowStage>
      ) } : {})}
      {...(over ? { verdict: { won, title: won ? 'Victory!' : 'Defeated', sub: won ? `${boss.name} is beaten${by}` : `${boss.name} wins this time${by}`, note: <div className="battle-end">{won && !road && <Stars n={battleStars(battle)} />}{!road && <StoryEnd boss={boss} battle={battle} history={game.history} />}{note}</div> } } : {})}
      aloud={[now && `${boss.name} loses ${now.toBoss}, you lose ${now.toYou}.`, ...(lastResult && now?.toYou ? whyHurt(boss, lastResult) : []), `Lives: ${boss.name} ${battle.boss} of ${battle.max.boss}, you ${battle.you} of ${battle.max.you}.`].filter(Boolean).join(' ')}
      resultNote={over ? <LastRound result={bidVerdict(lastResult, YOU_ID, true)}>{result}</LastRound> : result}
      {...(road ? { beside: road.beside, ...(road.open ? { open: road.open } : {}), endless: true } : {})}
      roundOverExtra={foot ?? road?.next ??
        <button className="primary next-round-btn" autoFocus onClick={onNextRound}>
          Next round: deal {cardsInRound(game.config, game.round + 1)} cards
        </button>
      }
      gameOverExtra={foot ?? end}
    />
    </>
  );
}

/** He rises again: the results wait until that covers the table. */
const RISE_MS = 1100;
/** What stands on somebody's plate, and whose side they are on where two play against two. */
function tagOf(boss: Boss, id: string): { text: string; side: 'you' | 'boss'; marked: boolean } | null {
  const marked = !!boss.mate;
  if (id === BOSS_ID) return { text: 'boss', side: 'boss', marked };
  if (id === MATE_ID) return { text: 'partner', side: 'you', marked };
  if (id === YOU_ID) return marked ? { text: '', side: 'you', marked } : null;
  // The heads of one beast; next to a boss with a partner sits only his helper.
  return id.startsWith('head') ? { text: marked ? `with ${boss.name}` : (PACKS[chosenLook()]?.bosses?.[boss.id]?.headTag ?? 'head').toLowerCase(), side: 'boss', marked } : null;
}

/** What the boss has to say about the last of these blows. */
function remark(battle: Battle, blows: readonly Blows[], history: readonly RoundResult[]): keyof BossLines {
  const all = blows.length === battle.blows.length;
  if (all && battle.draw) return 'miss';
  if (all && battle.winner) return battle.winner === 'you' ? 'lose' : 'win';
  const now = blows.at(-1)!;
  const before = blows.at(-2)?.boss ?? battle.max.boss;
  const low = battle.max.boss * 0.3;
  if (now.boss <= low && before > low) return 'low';
  // The coin or the hourglass (the Road): it is only about you.
  if (blows.at(-2)?.round === now.round) return now.toYou > 0 ? 'hit' : 'miss';
  const r = history.find((h) => h.round === now.round);
  if ((r?.scoreDelta[YOU_ID] ?? 0) < 0) return 'youMiss';
  return (r?.scoreDelta[BOSS_ID] ?? 0) < 0 ? 'miss' : 'hit';
}

/**
 * Both life bars above the table, the boss's face between them, right above its seat. It speaks from there: at the start
 * and after every round. `history`: the rounds whose result may be seen by now. `waits`: the last blow is still being made.
 * `quick`: it was cut short. `from`: the life you came with.
 */
function BattleBar({ boss, yourName, battle, waits, quick, from, history, coin, tips, onRise, onPin }: {
  boss: Boss; yourName: string; battle: Battle; waits: boolean; quick: { current: boolean }; from: number; history: readonly RoundResult[]; coin: string | null; tips: readonly RuleTip[]; onRise: () => void; onPin: (open: boolean) => void;
}) {
  const blows = battle.blows.filter((b) => b.round <= history.length);
  // How many blows the bars show. It only ever goes up, so no blow is shown twice.
  const [shown, setShown] = useState(blows.length);
  const [say, setSay] = useState<{ id: number; text: string } | null>(() => (blows.length ? null : { id: 0, text: pick(boss.lines.greet) }));
  /** The blow whose numbers are floating up now, on both sides. */
  const [blow, setBlow] = useState<(Blows & { n: number; mended?: number; fallen?: boolean }) | null>(null);
  const bar = useRef<HTMLElement>(null);
  const later = useTimers();
  useEffect(() => {
    if (blows.length <= shown || waits) return;
    // A moment's delay where nothing was counted: the summary comes up first.
    const t = setTimeout(() => {
      const last = blows.at(-1)!;
      const n = blows.length;
      const [his, mine] = [bar.current?.querySelector('.battle-face') ?? null, bar.current?.querySelector('.life.you') ?? null];
      const calm = reducedMotion();
      // It hits, the world stands still for a moment (D-209), and then everything goes at once.
      const stop = calm || quick.current ? 0 : last.toBoss ? stopOf(sizeOf(last.toBoss)) : 0;
      if (last.toBoss) takesIt(his, last.toBoss, last.toBoss / battle.max.boss, last.boss === 0 || !!last.rose, stop, quick.current);
      if (calm) { if (last.toBoss + last.toYou > 0) play('chip', { delay: 120 }); }
      // Both are hit in the same moment (D-183).
      else if (last.toYou) youTakeIt(last.toBoss ? null : his, mine, last.toYou / battle.max.you, stop, quick.current);
      const falls = () => {
        setShown(n);
        setBlow({ ...last, n, ...(last.rose ? { fallen: true } : {}) });
        setSay({ id: n, text: pick(boss.lines[remark(battle, blows, history)]) });
        // Second life: the bar runs empty first, then he rises and it fills again.
        if (last.rose) {
          later(onRise, 900);
          later(() => setBlow((x) => (x?.n === n ? { ...x, fallen: false } : x)), 900 + 1500);
        }
        later(() => setBlow((x) => (x?.n === n ? null : x)), last.rose ? 4500 : 1900);
      };
      if (stop) later(falls, stop); else falls();
    }, reducedMotion() ? 80 : 0);
    return () => clearTimeout(t);
  }, [blows.length, shown, waits]); // eslint-disable-line react-hooks/exhaustive-deps

  const at = blows[shown - 1];
  const b = { you: at?.you ?? from, boss: at?.boss ?? battle.max.boss, max: battle.max, risen: battle.risen && blows.slice(0, shown).some((x) => x.rose) };
  const ended = battle.winner !== null && shown === battle.blows.length;
  useLowLife(!ended && [b.you / b.max.you, b.boss / b.max.boss].some((share) => share > 0 && share <= LOW));
  // The coin has decided: the last word.
  useEffect(() => { if (coin) setSay({ id: -1, text: pick(boss.lines[coin === YOU_ID ? 'lose' : 'win']) }); }, [coin]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!say) return;
    const t = setTimeout(() => setSay(null), reducedMotion() ? 6000 : 4600);
    return () => clearTimeout(t);
  }, [say?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const fierce = !ended && (b.risen || (boss.fierceFrom !== undefined && (at?.round ?? 0) + 1 >= boss.fierceFrom));
  return (
    <section className={`battle-bar ${fierce ? 'fierce' : ''} ${boss.secret ? 'secret' : ''}`} aria-label="Life" ref={bar}>
      <Life who="you" name={yourName} now={b.you} max={b.max.you} hit={blow?.toYou ?? 0} healed={blow?.mended ?? 0} blow={blow?.n ?? 0} />
      <Tip className="battle-face" label={`${boss.name}: rules of this battle`} tips={tips} wide onPin={onPin}><img src={faceURL(bossCard(boss))} alt="" draggable={false} /></Tip>
      <Life who="boss" name={boss.name} now={blow?.fallen ? 0 : b.boss} max={b.max.boss} hit={blow?.toBoss ?? 0} healed={blow?.healed ?? 0} blow={blow?.n ?? 0} />
      {/* The box for his words is always there: what comes into it is read out, a new box would not be. */}
      <div className="battle-voice" role="status">{say && <p className={`battle-say ${say.id === 0 ? 'greet' : ''}`} key={say.id}><Spoken text={say.text} /></p>}</div>
    </section>
  );
}

/**
 * The blow lands on his face (D-209): it is pressed in for as long as the world stands still (`stop`), then he is thrown back,
 * his bar with him, and the table shakes; all of it the harder the more it was (force.ts). `share`: of his life; `last`: it was
 * the last of it; `quick`: the results are there already, and the table stays where it is.
 */
function takesIt(face: Element | null, hit: number, share: number, last: boolean, stop: number, quick: boolean): void {
  if (!face || reducedMotion()) return;
  const force = forceOf(hit, share);
  const much = towards(force, 3);
  for (const x of landing(force, last)) hitSound(x.name, x.volume, x.pitch, x.tier, x.after);
  blowEffect(face, hit, force, stop, last);
  const [z, tilt] = [8 + 26 * much, 5 + 15 * much];
  const { long, at } = thrownBack(force, stop);
  const pressed = `translate(${z * 0.4}px, ${-z * 0.7}px) rotate(${tilt * 0.6}deg) scale(${1 - 0.2 * much}, ${1 - 0.28 * much})`;
  face.animate([
    { transform: 'none' }, ...(stop ? [{ transform: pressed, offset: at[0] }, { transform: pressed, offset: at[1] }] : []), { transform: `translate(${z * 0.7}px, ${-z}px) rotate(${tilt}deg) scale(${1 + 0.1 * much})`, offset: at[2] },
    { transform: `translate(${-z * 0.45}px, ${z * 0.35}px) rotate(${-tilt * 0.55}deg)`, offset: at[3] }, { transform: `translate(${z * 0.22}px, ${-z * 0.12}px) rotate(${tilt * 0.24}deg)`, offset: at[4] }, { transform: 'none' },
  ], { duration: long, easing: 'ease-out' });
  const hot = `sepia(1) saturate(${4 + 3 * much}) hue-rotate(-38deg) brightness(0.82)`;
  face.querySelector('img')?.animate([{ filter: hot }, { filter: hot, offset: (stop + 140) / (stop + 420) }, { filter: 'sepia(0) saturate(1) hue-rotate(0deg) brightness(1)' }], { duration: stop + 420 });
  shakeBar(face.parentElement?.querySelector('.life.boss') ?? null, -(3 + 13 * much), stop);
  if (!quick) setTimeout(() => tremble(face.closest('.table'), shakeOf(force)), stop);
}
/** His blow lands on you: your bar shakes, the more the greater the part of your life. `face`: he wasn't hit himself, so he lunges at you, and it is his blow that shakes the table. */
function youTakeIt(face: Element | null, bar: Element | null, share: number, stop: number, quick: boolean): void {
  face?.animate([{ transform: 'none' }, { transform: 'translate(-20px, 2px) rotate(-9deg) scale(1.08)', offset: 0.3 }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
  const { name, volume, pitch, tier } = landingOnYou(share);
  hitSound(name, volume, pitch, tier);
  shakeBar(bar, 4 + 15 * towards(painOf(share), 2), stop);
  if (face && !quick) tremble(face.closest('.table'), shakeOf(painOf(share)));
}
const shakeBar = (bar: Element | null, far: number, delay: number) => bar?.animate([0, -1, 0.7, -0.45, 0.2, 0].map((k) => ({ transform: `translate(${k * far}px, ${Math.abs(k * far) * 0.3}px)` })), { duration: 300 + 8 * Math.abs(far), delay });

/** The bar takes this long to its new length (.life-fill in styles.css), and crumbles on the way (D-102). */
const LIFE_MS = 700;
/** Less than this share of a life is little: the bar turns red, and the music gets restless. */
const LOW = 0.3;
function Life({ who, name, now, max, hit, healed = 0, blow }: { who: 'you' | 'boss'; name: string; now: number; max: number; hit: number; healed?: number; blow: number }) {
  const share = now / max;
  const own = useTitle();
  const title = who === 'you' ? own : null;
  const bar = useRef<HTMLSpanElement>(null);
  const was = useRef(share);
  useEffect(() => {
    if (bar.current && was.current !== share) lifeEffect(bar.current, was.current, share, who, LIFE_MS);
    was.current = share;
  }, [share]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useCountUp(now, LIFE_MS);
  return (
    <div className={`life ${who} ${share <= LOW ? 'low' : ''}`}>
      <span className="life-name">{name}{title && <span className="life-title" aria-hidden="true">, {title}</span>}</span>
      <span className="life-num"><b>{big(shown)}</b> / {big(max)}</span>
      <span className="life-bar" ref={bar} role="meter" aria-label={`Life: ${name}`} aria-valuenow={now} aria-valuemin={0} aria-valuemax={max}>
        <span className="life-fill" style={{ width: `${share * 100}%` }} />
      </span>
      {(hit > 0 || healed > 0) && (
        <span className="life-hit" key={`h${blow}`} aria-hidden="true" style={{ [who === 'you' ? 'left' : 'right']: `${Math.min(88, Math.max(2, share * 100))}%` }}>
          {hit > 0 && <b>−{big(hit)}</b>}{healed > 0 && <b className="heal">+{big(healed)}</b>}
        </span>
      )}
    </div>
  );
}
