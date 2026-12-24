// Story mode (solo): nine opponents with a character of their own, opened one after another, and a tenth who comes when
// they are all beaten. Four difficulties, each with its own stars. The rules of a
// battle live in the engine (boss.ts); here are the screens: choose a boss, meet it, fight it at the normal table.
import type { OpenRules } from './rules.tsx';
import { useEffect, useRef, useState } from 'react';
import {
  BOSSES,
  BOSS_ID,
  DIFFICULTIES,
  YOU_ID,
  applyAction,
  battleBot,
  battleDuel,
  nextBattleRound,
  battlePlayers,
  battleStars,
  battleState,
  bossAt,
  bossById,
  cardsPlayedThisRound,
  chooseBotMove,
  createBattle,
  currentPlayerId,
  getPlayerView,
} from '@wizard/game-engine';
import type { Battle, Blows, Boss, BossId, BossLines, Card, Difficulty, GameState, RoundResult } from '@wizard/game-engine';
import { MAX_NAME_LENGTH, awaitsMove, botDelay, turnKey } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import { faceURL } from './art/cardart.ts';
import { LivingCard } from './art/LivingCard.tsx';
import { PACKS, chosenLook, inCostume, say as inLook } from './art/theme.ts';
import { BossEntrance, Versus } from './bossentrance.tsx';
import { CardBack, PixelCard } from './art/PixelCard.tsx';
import { reducedMotion, useCountUp, useTimers } from './art/motion.ts';
import { loadName } from './connection.ts';
import { play } from './fx/audio.ts';
import { lifeEffect } from './fx/cardfx.ts';
import { Tip } from './ruletips.tsx';
import type { RuleTip } from './ruletips.tsx';
import { Summon } from './summon.tsx';
import { GameTable } from './table.tsx';
import { storage } from './platform.ts';
import { useKeys } from './keys.ts';
import { Spoken } from './spoken.tsx';
import { newGameId, useStats } from './stats.ts';

/** After this many lost battles against a boss the next one opens anyway: nobody gets stuck. */
const OPEN_AFTER_LOSSES = 3;

// ---- progress, kept in this browser -----------------------------------------------------------
type Record_ = { stars: Partial<Record<Difficulty, number>>; losses: number };
type Progress = Partial<Record<BossId, Record_>>;
const KEY = 'jg-bosses';
const LEVEL_KEY = 'jg-boss-level';
const SEEN_KEY = 'jg-wizard-seen';
/** The bosses that have made their entrance: next time it is a short one. */
const MET_KEY = 'jg-boss-met';
const store = storage;
/** The nine of the list. The Wizard comes when they are all beaten. */
const NINE = BOSSES.filter((b) => !b.secret);
const WIZARD = BOSSES.find((b) => b.secret)!;
const sheOf = (b: Boss) => (PACKS[chosenLook()]?.bosses?.[b.id]?.she ? { she: true } : {});

const count = (v: unknown, most: number) => Math.min(most, Math.max(0, Math.floor(Number(v)) || 0));
function loadProgress(): Progress {
  const p: Progress = {};
  try {
    const raw = JSON.parse(store.get(KEY) ?? '{}') as Record<string, { stars?: unknown; losses?: unknown }> | null;
    for (const b of BOSSES) {
      const r = raw?.[b.id];
      if (!r) continue;
      const stars: Record_['stars'] = {};
      // Before the difficulties there was one number of stars: that was today's medium.
      if (typeof r.stars === 'number') stars.medium = count(r.stars, 3);
      else for (const d of DIFFICULTIES) stars[d] = count((r.stars as Record<string, unknown> | null)?.[d], 3);
      p[b.id] = { stars, losses: count(r.losses, 1e6) };
    }
  } catch { /* unreadable: start afresh */ }
  return p;
}
function record(p: Progress, id: BossId, level: Difficulty, stars: number): Progress {
  const was = p[id] ?? { stars: {}, losses: 0 };
  const next = { ...p, [id]: { stars: { ...was.stars, [level]: Math.max(was.stars[level] ?? 0, stars) }, losses: was.losses + (stars ? 0 : 1) } };
  store.set(KEY, JSON.stringify(next));
  return next;
}
/** Beaten at any difficulty. */
const isBeaten = (p: Progress, b: Boss) => Object.values(p[b.id]?.stars ?? {}).some((n) => n > 0);
const allBeaten = (p: Progress) => NINE.every((b) => isBeaten(p, b));
function isOpen(p: Progress, b: Boss): boolean {
  if (b.secret) return allBeaten(p);
  const before = NINE[NINE.findIndex((x) => x.id === b.id) - 1];
  return !before || isBeaten(p, before) || (p[before.id]?.losses ?? 0) >= OPEN_AFTER_LOSSES;
}

/** For the solo page: how far the story is, who comes next, and three faces for the picture. */
export function storySoFar(): { beaten: number; total: number; next: Boss | null; faces: Boss[]; secret: boolean } {
  const p = loadProgress();
  const list = allBeaten(p) ? BOSSES : NINE;
  // The first boss still to beat that is open; the picture shows it between its neighbours.
  const i = list.findIndex((b) => !isBeaten(p, b) && isOpen(p, b));
  const mid = Math.min(NINE.length - 2, Math.max(1, i < 0 ? NINE.length - 2 : i));
  return { beaten: list.filter((b) => isBeaten(p, b)).length, total: list.length, next: list[i]?.secret ? null : (list[i] ?? null), faces: NINE.slice(mid - 1, mid + 2), secret: !!list[i]?.secret };
}

const LEVELS: Record<Difficulty, { name: string; text: string }> = {
  easy: { name: 'Easy', text: 'The bosses think less, and you have more life.' },
  medium: { name: 'Medium', text: 'The story as it is meant to be.' },
  hard: { name: 'Hard', text: 'The bosses remember every card and go for you.' },
  challenge: { name: 'Challenge', text: 'For masters. The bosses play their very best, and the whole table plays against you.' },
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
const SUIT_OF: Partial<Record<BossId, 'hearts' | 'diamonds' | 'clubs' | 'spades'>> = {
  goblin: 'clubs', witch: 'clubs', crusader: 'diamonds', basilisk: 'clubs', hydra: 'spades', sphinx: 'diamonds', dragon: 'hearts', lich: 'spades',
};
export function bossCard(boss: Boss): Card {
  if (typeof boss.card !== 'number') return { id: `boss-${boss.id}`, kind: boss.card };
  return { id: `boss-${boss.id}`, kind: 'number', suit: SUIT_OF[boss.id] ?? 'hearts', rank: boss.card };
}
const pick = (lines: readonly string[]) => lines[Math.floor(Math.random() * lines.length)] ?? '';

function Stars({ n, label = true }: { n: number; label?: boolean }) {
  return (
    <span className="stars" {...(label ? { role: 'img', 'aria-label': `${n} of 3 stars` } : { 'aria-hidden': true })}>
      {[1, 2, 3].map((i) => (
        <svg key={i} viewBox="0 0 11 11" className={i <= n ? 'on' : ''} shapeRendering="crispEdges">
          <path d="M5 0h1v2h1v2h4v1h-1v1h-1v1h-1v2h1v2h-2v-1h-1v-1h-1v1h-1v1h-2v-2h1v-2h-1v-1h-1v-1h-1v-1h4v-2h1z" />
        </svg>
      ))}
    </span>
  );
}

// ---- the mode ---------------------------------------------------------------------------------
/** `onExit`: to the home page. `onBack`: to the solo page. */
type Props = { onExit: () => void; onRules: OpenRules };

export function BossMode({ onExit, onBack, onRules }: Props & { onBack: () => void }) {
  const [progress, setProgress] = useState(loadProgress);
  const [level, setLevel] = useState(loadLevel);
  const [chosen, setChosen] = useState<BossId | null>(null);
  /** Counts the battles, so that a rematch is a new table. */
  const [battle, setBattle] = useState(0);
  const [summon, setSummon] = useState(false);
  /** A boss was chosen: its entrance lies over the page, which becomes the boss's own as soon as it is covered. */
  const [entering, setEntering] = useState<{ boss: Boss; from: Element | null; short: boolean; line: string } | null>(null);
  /** Fight was pressed: you against the boss, once per boss and visit; the table is laid out below. */
  const [versus, setVersus] = useState<BossId | null>(null);
  const [fought] = useState(() => new Set<BossId>());
  const boss = chosen && inCostume(bossById(chosen));
  useEffect(() => { window.scrollTo(0, 0); }, [chosen, battle]);

  const meet = (b: Boss | null, from: Element | null = null) => {
    if (!b || b.secret || reducedMotion()) { setEntering(null); setChosen(b?.id ?? null); setBattle(0); return; }
    const met = (store.get(MET_KEY) ?? '').split(' ');
    setEntering({ boss: b, from, short: met.includes(b.id), line: pick(inCostume(b).lines.greet) });
    if (!met.includes(b.id)) store.set(MET_KEY, [...met, b.id].join(' ').trim());
  };
  // Back, one page at a time (a battle has its Menu).
  useKeys({ Escape: () => (boss && battle ? false : boss ? meet(null) : onBack()) });
  const fight = () => {
    if (!chosen || reducedMotion() || fought.has(chosen)) return setBattle(1);
    fought.add(chosen);
    setVersus(chosen);
  };
  const over = entering ? (
    <BossEntrance key={`enter-${entering.boss.id}`} boss={inCostume(entering.boss)} card={bossCard(entering.boss)} from={entering.from} line={entering.line} short={entering.short}
      onCover={() => { setChosen(entering.boss.id); setBattle(0); }} onDone={() => setEntering(null)} />
  ) : versus ? (
    <Versus boss={bossAt(inCostume(bossById(versus)), level)} card={bossCard(bossById(versus))} you={loadName().trim().slice(0, MAX_NAME_LENGTH) || 'You'}
      onCover={() => setBattle(1)} onDone={() => setVersus(null)} />
  ) : null;
  /** The nine are beaten: he comes by himself, once. After that he waits on the list. */
  const secretWaits = allBeaten(progress) && !store.get(SEEN_KEY);
  const callWizard = () => { meet(null); setSummon(true); };
  useEffect(() => { if (!chosen && secretWaits) callWizard(); }, [chosen]); // eslint-disable-line react-hooks/exhaustive-deps

  if (summon) return <Summon mode="appear" cards={NINE.map(bossCard)} name={inCostume(WIZARD).name} {...sheOf(WIZARD)} quote={inCostume(WIZARD).lines.greet[0]!} onDone={() => { store.set(SEEN_KEY, '1'); setSummon(false); meet(WIZARD); }} />;
  if (boss && battle) {
    const after = boss.secret ? undefined : NINE[NINE.findIndex((b) => b.id === boss.id) + 1];
    const next = after && isOpen(progress, after) ? { label: 'Next boss', go: () => meet(after) } : secretWaits ? { label: 'Who is there?', go: callWizard } : null;
    return (
      <>
      {over}
      <BattleTable
        key={battle}
        boss={bossAt(boss, level)}
        level={level}
        onEnd={(stars) => setProgress((p) => record(p, boss.id, level, stars))}
        onAgain={() => setBattle((n) => n + 1)}
        next={next}
        onList={() => meet(null)}
        onExit={onExit}
        onRules={onRules}
      />
      </>
    );
  }
  if (boss) {
    return (
      <>
      {over}
      <Meet key={boss.id} arriving={entering ? (entering.short ? 'short' : 'long') : null} {...(entering ? { said: entering.line } : {})} boss={bossAt(boss, level)} level={level} onLevel={setLevel} stars={progress[boss.id]?.stars[level] ?? 0}
        onFight={fight} onBack={() => meet(null)} {...(boss.secret ? { onSummon: () => setSummon(true) } : {})} />
      </>
    );
  }

  const here = (b: Boss) => progress[b.id]?.stars[level] ?? 0;
  const all = allBeaten(progress);
  const list = (all ? BOSSES : NINE).map((b) => inCostume(b));
  const story = PACKS[chosenLook()]?.story;
  const next = list.find((b) => isOpen(progress, b) && !isBeaten(progress, b));
  return (
    <>
    {over}
    <div className="setup setup-wide bosses">
      <header className="setup-head">
        <h1>Story mode <span className="tag">{list.filter((b) => here(b) > 0).length} of {list.length} beaten on {LEVELS[level].name}</span></h1>
        <p className="muted">
          {story ? (all ? story.after : story.before) : all ? 'The Jester was only the messenger. The one who dealt the first card has taken his seat.'
            : 'The Jester has challenged the whole kingdom, and eight players guard the way to his table. Points you score hurt your opponent, points you lose hurt you.'}
        </p>
      </header>
      <LevelPicker level={level} onChange={setLevel} />
      <ol className="boss-grid">
        {list.map((b, i) => {
          const open = isOpen(progress, b);
          return (
            <li key={b.id}>
              <button className={`boss-tile ${b === next ? 'next' : ''} ${b.secret ? 'secret' : ''}`} disabled={!open} onClick={(e) => meet(b, e.currentTarget.querySelector('.cardwrap'))}
                aria-label={open ? `${b.name} ${b.title}, ${here(b)} of 3 stars` : `Boss ${i + 1}, locked`}>
                <span className="cardwrap" aria-hidden="true">{open ? <PixelCard card={bossCard(b)} /> : <CardBack />}</span>
                <span className="boss-tile-name">{open ? b.name : `Boss ${i + 1}`}</span>
                {open ? <Stars n={here(b)} label={false} /> : <span className="muted small">Locked</span>}
              </button>
            </li>
          );
        })}
      </ol>
      <p className="muted small">Beat a boss at any difficulty to open the next one. After {OPEN_AFTER_LOSSES} lost battles it opens anyway.{!all && ' They say something happens when all nine are beaten.'}</p>
      <div className="row setup-actions"><button onClick={onBack}>Back</button></div>
    </div>
    </>
  );
}

/** The rules of a battle, for the pop-ups at the table: how it works, then the boss's own rules. */
function battleTips(boss: Boss, level: Difficulty): RuleTip[] {
  return [
    { title: `Battle: ${boss.name} (${LEVELS[level].name})`, points: [
      boss.strategy,
      `Points you score hurt ${boss.name}; points you lose hurt you. It works the same the other way round.`,
      `Whoever runs out of life first loses. After ${boss.rounds} rounds the one with the greater share of life left wins.`,
      'If you both fall in the same round, or are exactly even at the end, it is a draw: a dice duel between the two of you decides.',
      ...(boss.ganged && !boss.heads.length ? ['Challenge: the other two players help the boss and play against you.'] : []),
    ] },
    ...boss.twists.filter((t) => !t.modifier).map((t) => ({ title: `Boss rule: ${inLook(t.title)}`, points: [t.text] })),
  ];
}

/** Before the battle: who it is, how it plays, what its own rules do. */
function Meet({ boss, arriving, said, level, onLevel, stars, onFight, onBack, onSummon }: {
  /** Its entrance is still on: the card isn't on the page yet. After the long one it has already shown what it can do. */
  arriving: 'long' | 'short' | null;
  /** The greeting it came with. */
  said?: string;
  boss: Boss; level: Difficulty; onLevel: (d: Difficulty) => void; stars: number; onFight: () => void; onBack: () => void;
  /** The Wizard: his entrance again. */
  onSummon?: () => void;
}) {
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
      <button className="boss-card cardbtn" onClick={onSummon ?? (() => setCue((n) => n + 1))} aria-label={`${boss.name}: show again`}>
        <span className="cardwrap"><LivingCard card={bossCard(boss)} delay={250} cue={cue} fx /></span>
      </button>
      <div className="boss-about">
        <h1>{boss.name} <span className="boss-title">{boss.title}</span></h1>
        <p className="boss-quote">{line}</p>
        <p><b>How {boss.heads.length ? 'it plays' : `${boss.name} plays`}</b>{boss.strategy}</p>
        {boss.twists.map((t) => <p key={t.title}><b>Boss rule: {inLook(t.title)}</b>{inLook(t.text)}</p>)}
        <p><b>Life</b>You {boss.life.you}, {boss.name} {boss.life.boss}. Whoever runs out first loses; after {boss.rounds} rounds the healthier one wins. A draw is settled with the dice.</p>
        <p className="muted small">{boss.heads.length ? `At the table: ${[boss.name, ...others].join(', ')}.` : `Also at the table: ${others.join(' and ')}. ${boss.ganged ? 'They help the boss.' : 'They only play cards.'}`}</p>
        <LevelPicker level={level} onChange={onLevel} />
        <div className="row setup-actions">
          <button className="primary" ref={fightRef} onClick={onFight}>Fight</button>
          <button onClick={onBack}>All bosses</button>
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
function newBattle(boss: Boss): GameState {
  const name = loadName().trim().slice(0, MAX_NAME_LENGTH) || 'You';
  return createBattle(boss, name, randomSeed(), Math.floor(Math.random() * battlePlayers(boss, name).length));
}

function BattleTable({ boss, level, onEnd, onAgain, next, onList, onExit, onRules }: {
  /** As it plays at this difficulty. */
  boss: Boss;
  level: Difficulty;
  onEnd: (stars: number) => void;
  onAgain: () => void;
  next: { label: string; go: () => void } | null;
  onList: () => void;
} & Props) {
  const [game, setGame] = useState(() => newBattle(boss));
  const [error, setError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  /** The dice duel after a draw, once it has begun (the card game may have a tie of its own: that one doesn't count). */
  const [dice, setDice] = useState(false);
  const diceWinner = dice ? (game.duel?.winner ?? null) : null;
  const battle = battleState(boss, game.history, diceWinner);
  const over = battle.winner !== null;
  // A draw: you and the boss roll for it.
  if (battle.draw && !dice) {
    setDice(true);
    setGame(battleDuel(game));
  }

  // The others move after a short, readable pause (as in solo mode).
  const key = turnKey(game, currentPlayerId(game));
  useEffect(() => {
    const id = currentPlayerId(game);
    if (paused || over || !id || id === YOU_ID || !awaitsMove(game)) return;
    const t = setTimeout(() => {
      setGame((g) => {
        if (currentPlayerId(g) !== id) return g;
        const { level, persona } = battleBot(boss, id);
        const move = chooseBotMove(getPlayerView(g, id), level, { seen: cardsPlayedThisRound(g), persona });
        const r = move && applyAction(g, { ...move, playerId: id });
        return r && r.ok ? r.state : g;
      });
    }, botDelay(game));
    return () => clearTimeout(t);
  }, [key, paused, over]); // eslint-disable-line react-hooks/exhaustive-deps

  const [id] = useState(newGameId);
  useStats({ id, against: 'bosses', you: YOU_ID, config: game.config, history: game.history, won: over ? battle.winner === 'you' : null });
  // Written down once, as soon as it is decided.
  useEffect(() => {
    if (over) onEnd(battleStars(battle));
  }, [over]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = (a: ClientAction) => {
    const r = applyAction(game, { ...a, playerId: YOU_ID });
    if (r.ok) {
      setError(null);
      setGame(r.state);
    } else setError(r.error.message);
  };
  const nextRound = () => {
    const r = nextBattleRound(boss, game);
    if (r.ok) setGame(r.state);
  };

  // The names go with the look, also when it is changed during the battle.
  const cast = Object.fromEntries(battlePlayers(boss, '').filter((p) => p.id !== YOU_ID).map((p) => [p.id, p.name]));
  const seen = getPlayerView(game, YOU_ID);
  const full = { ...seen, players: seen.players.map((p) => ({ ...p, name: cast[p.id] ?? p.name })) };
  // A battle ends when it is decided, whatever the card game would still do (more rounds, a dice duel for the points).
  const view = over && full.phase !== 'playing' ? { ...full, phase: 'gameOver' as const, duel: dice ? full.duel : null, currentPlayer: null } : full;
  const won = battle.winner === 'you';
  const by = dice ? ', by the dice' : '';
  const tips = battleTips(boss, level);
  // Modifiers have chips of their own; these are the rules only this boss has.
  const house = boss.twists.filter((t) => !t.modifier)  .map((t) => ({ label: t.title, tips: [{ title: `Boss rule: ${inLook(t.title)}`, points: [t.text] }] }));
  const [rise, setRise] = useState(false);
  return (
    <>
    {rise && <Summon mode="rise" cards={[]} name={boss.name} {...sheOf(boss)} quote={PACKS[chosenLook()]?.bosses?.[boss.id]?.rise ?? 'Enough! From now on no hand stays where it was dealt, and every blow lands harder.'} onDone={() => setRise(false)} />}
    <GameTable
      view={view}
      onAction={act}
      error={error}
      seatTags={Object.fromEntries(game.players.filter((p) => p.id === BOSS_ID || p.id.startsWith('head')).map((p) => [p.id, p.id === BOSS_ID ? 'BOSS' : (PACKS[chosenLook()]?.bosses?.[boss.id]?.headTag ?? 'HEAD')]))}
      menu={{
        title: `Battle: ${boss.name}, ${LEVELS[level].name}`,
        again: { label: 'Restart battle', title: 'Restart this battle?', message: `You start again from round 1 against ${boss.name}, with full life and fresh cards. It doesn't count as a loss.` },
        onNewGame: onAgain,
        onRules: () => onRules('base'),
        onMainMenu: onExit,
        ...(over ? {} : { leaveMessage: "This battle ends and can't be continued." }),
        onOpenChange: setPaused,
      }}
      banner={(settled) => <BattleBar boss={boss} yourName={game.players.find((p) => p.id === YOU_ID)!.name} history={settled ? game.history : game.history.slice(0, -1)} dice={diceWinner} tips={tips} onRise={() => setRise(true)} onPin={setPaused} />}
      house={house}
      first={tips}
      drawText={`A draw! You and ${boss.name} each pick a number, and the d20 decides. Whoever's number comes up wins the battle.`}
      {...(over ? { verdict: won ? { won, title: 'Victory!', sub: `${boss.name} is beaten${by}` } : { won, title: 'Defeated', sub: `${boss.name} wins this time${by}` } } : {})}
      roundOverExtra={
        <>
          <Damage battle={battle} boss={boss} />
          <button className="primary next-round-btn" autoFocus onClick={nextRound}>
            Next round: deal {game.round + 1} cards
          </button>
        </>
      }
      gameOverExtra={
        <div className="battle-end">
          <Damage battle={battle} boss={boss} />
          {won && <Stars n={battleStars(battle)} />}
          <div className="row center">
            {won && next && <button className="primary" autoFocus onClick={next.go}>{next.label}</button>}
            <button className={won && next ? '' : 'primary'} onClick={onAgain}>{won ? 'Fight again' : 'Try again'}</button>
            {!won && next && <button onClick={next.go}>{next.label}</button>}
            <button onClick={onList}>All bosses</button>
          </div>
        </div>
      }
    />
    </>
  );
}

/** What the last round did, in a sentence. */
function Damage({ battle, boss }: { battle: Battle; boss: Boss }) {
  const b = battle.blows.at(-1);
  if (!b) return null;
  return (
    <p className="battle-damage">
      <span><b className={b.toBoss ? 'pos' : ''}>{b.toBoss ? `−${b.toBoss}` : 0}</b> {boss.name}</span>
      <span><b className={b.toYou ? 'neg' : ''}>{b.toYou ? `−${b.toYou}` : 0}</b> you</span>
      {b.healed > 0 && <span><b className="neg">+{b.healed}</b> drained by {boss.name}</span>}
      {b.rose && <span><b className="neg">{boss.name} rises again!</b></span>}
    </p>
  );
}

/** What the boss has to say about a round. */
function remark(boss: Boss, history: readonly RoundResult[]): keyof BossLines {
  const now = battleState(boss, history);
  if (now.draw) return 'miss';
  if (now.winner) return now.winner === 'you' ? 'lose' : 'win';
  const before = battleState(boss, history.slice(0, -1));
  const low = boss.life.boss * 0.3;
  if (now.boss <= low && before.boss > low) return 'low';
  const r = history.at(-1)!;
  if ((r.scoreDelta[YOU_ID] ?? 0) < 0) return 'youMiss';
  return (r.scoreDelta[BOSS_ID] ?? 0) < 0 ? 'miss' : 'hit';
}

/**
 * Both life bars above the table, the boss's face between them, right above its seat. It speaks from there: at the start
 * and after every round. `history`: the rounds whose result may be seen by now.
 */
function BattleBar({ boss, yourName, history, dice, tips, onRise, onPin }: {
  boss: Boss; yourName: string; history: readonly RoundResult[]; dice: string | null; tips: readonly RuleTip[]; onRise: () => void; onPin: (open: boolean) => void;
}) {
  // How many rounds the bars show. It only ever goes up, one blow at a time, so no blow is shown twice.
  const [shown, setShown] = useState(history.length);
  const [say, setSay] = useState<{ id: number; text: string } | null>(() => (history.length ? null : { id: 0, text: pick(boss.lines.greet) }));
  /** The blow whose numbers are floating up now. */
  const [blow, setBlow] = useState<(Blows & { fallen?: boolean }) | null>(null);
  const later = useTimers();
  useEffect(() => {
    if (history.length <= shown) return;
    // A moment's delay: the summary comes up first.
    const t = setTimeout(() => {
      const b = battleState(boss, history);
      const last = b.blows.at(-1)!;
      setShown(history.length);
      setSay({ id: history.length, text: pick(boss.lines[remark(boss, history)]) });
      setBlow({ ...last, ...(last.rose ? { fallen: true } : {}) });
      if (last.toBoss + last.toYou > 0) play('chip', { delay: 120 });
      // Second life: the bar runs empty first, then he rises and it fills again.
      if (last.rose) {
        later(onRise, 900);
        later(() => setBlow((x) => (x?.round === last.round ? { ...x, fallen: false } : x)), 900 + 1500);
      }
      later(() => setBlow((x) => (x?.round === last.round ? null : x)), last.rose ? 4500 : 1900);
    }, 80);
    return () => clearTimeout(t);
  }, [history.length, shown]); // eslint-disable-line react-hooks/exhaustive-deps

  const b = battleState(boss, history.slice(0, shown), dice);
  const ended = b.winner !== null;
  // The dice have decided: the last word.
  useEffect(() => { if (dice) setSay({ id: -1, text: pick(boss.lines[dice === YOU_ID ? 'lose' : 'win']) }); }, [dice]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!say || ended) return;
    const t = setTimeout(() => setSay(null), reducedMotion() ? 6000 : 4600);
    return () => clearTimeout(t);
  }, [say?.id, ended]); // eslint-disable-line react-hooks/exhaustive-deps

  const fierce = !ended && (b.risen || (boss.fierceFrom !== undefined && shown + 1 >= boss.fierceFrom));
  return (
    <section className={`battle-bar ${fierce ? 'fierce' : ''} ${boss.secret ? 'secret' : ''}`} aria-label="Life">
      <Life who="you" name={yourName} now={b.you} max={b.max.you} hit={blow?.toYou ?? 0} blow={blow?.round ?? 0} />
      <Tip className="battle-face" label={`${boss.name}: rules of this battle`} tips={tips} wide onPin={onPin}><img src={faceURL(bossCard(boss))} alt="" draggable={false} /></Tip>
      <Life who="boss" name={boss.name} now={blow?.fallen ? 0 : b.boss} max={b.max.boss} hit={blow?.toBoss ?? 0} healed={blow?.healed ?? 0} blow={blow?.round ?? 0} />
      {say && <p className={`battle-say ${say.id === 0 ? 'greet' : ''}`} key={say.id} role="status"><Spoken text={say.text} /></p>}
    </section>
  );
}

/** The bar takes this long to its new length (.life-fill in styles.css), and crumbles on the way (D-102). */
const LIFE_MS = 700;
function Life({ who, name, now, max, hit, healed = 0, blow }: { who: 'you' | 'boss'; name: string; now: number; max: number; hit: number; healed?: number; blow: number }) {
  const share = now / max;
  const bar = useRef<HTMLSpanElement>(null);
  const was = useRef(share);
  useEffect(() => {
    if (bar.current && was.current !== share) lifeEffect(bar.current, was.current, share, who, LIFE_MS);
    was.current = share;
  }, [share]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useCountUp(now, LIFE_MS);
  return (
    <div className={`life ${who} ${share <= 0.3 ? 'low' : ''}`}>
      <span className="life-name">{name}</span>
      <span className="life-num"><b>{shown}</b> / {max}</span>
      <span className="life-bar" ref={bar} role="meter" aria-label={`Life: ${name}`} aria-valuenow={now} aria-valuemin={0} aria-valuemax={max}>
        <span className="life-fill" style={{ width: `${share * 100}%` }} />
      </span>
      {(hit > 0 || healed > 0) && (
        <span className="life-hit" key={`h${blow}`} aria-hidden="true" style={{ [who === 'you' ? 'left' : 'right']: `${Math.min(88, Math.max(2, share * 100))}%` }}>
          {hit > 0 && <b>−{hit}</b>}{healed > 0 && <b className="heal">+{healed}</b>}
        </span>
      )}
    </div>
  );
}
