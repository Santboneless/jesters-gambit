// Story mode (solo): nine opponents with a character of their own, opened one after another. The rules of a
// battle live in the engine (boss.ts); here are the screens: choose a boss, meet it, fight it at the normal table.
import { useEffect, useRef, useState } from 'react';
import {
  BOSSES,
  BOSS_ID,
  YOU_ID,
  applyAction,
  battleBot,
  battlePlayers,
  battleStars,
  battleState,
  bossById,
  cardsPlayedThisRound,
  chooseBotMove,
  createBattle,
  currentPlayerId,
  getPlayerView,
} from '@wizard/game-engine';
import type { Battle, Boss, BossId, BossLines, Card, GameState, RoundResult } from '@wizard/game-engine';
import { MAX_NAME_LENGTH, awaitsMove, botDelay, turnKey } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import { cardURL } from './art/cardart.ts';
import { LivingCard } from './art/LivingCard.tsx';
import { CardBack, PixelCard } from './art/PixelCard.tsx';
import { reducedMotion } from './art/motion.ts';
import { loadName } from './connection.ts';
import { play } from './fx/audio.ts';
import { GameTable } from './table.tsx';

/** After this many lost battles against a boss the next one opens anyway: nobody gets stuck. */
const OPEN_AFTER_LOSSES = 3;

// ---- progress, kept in this browser -----------------------------------------------------------
type Progress = Partial<Record<BossId, { stars: number; losses: number }>>;
const KEY = 'jg-bosses';

function loadProgress(): Progress {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, { stars?: unknown; losses?: unknown }> | null;
    const p: Progress = {};
    for (const b of BOSSES) {
      const r = raw?.[b.id];
      if (r) p[b.id] = { stars: Math.min(3, Math.max(0, Number(r.stars) || 0)), losses: Math.max(0, Number(r.losses) || 0) };
    }
    return p;
  } catch {
    return {};
  }
}
function record(id: BossId, stars: number): Progress {
  const p = loadProgress();
  const was = p[id] ?? { stars: 0, losses: 0 };
  p[id] = { stars: Math.max(was.stars, stars), losses: was.losses + (stars ? 0 : 1) };
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch { /* private window: the progress lasts until you leave the page */ }
  return p;
}
function isOpen(p: Progress, i: number): boolean {
  if (i <= 0) return true;
  const before = p[BOSSES[i - 1]!.id];
  return !!before && (before.stars > 0 || before.losses >= OPEN_AFTER_LOSSES);
}

/** For the solo page: how far the story is, who comes next, and three faces for the picture. */
export function storySoFar(): { beaten: number; total: number; next: Boss | null; faces: Boss[] } {
  const p = loadProgress();
  const won = (b: Boss) => (p[b.id]?.stars ?? 0) > 0;
  // The first boss still to beat that is open; the picture shows it between its neighbours.
  const i = BOSSES.findIndex((b, k) => !won(b) && isOpen(p, k));
  const mid = Math.min(BOSSES.length - 2, Math.max(1, i < 0 ? BOSSES.length - 2 : i));
  return { beaten: BOSSES.filter(won).length, total: BOSSES.length, next: BOSSES[i] ?? null, faces: BOSSES.slice(mid - 1, mid + 2) };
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
type Props = { onExit: () => void; onRules: (page?: 'experimental') => void };

export function BossMode({ onExit, onBack, onRules }: Props & { onBack: () => void }) {
  const [progress, setProgress] = useState(loadProgress);
  const [chosen, setChosen] = useState<BossId | null>(null);
  /** Counts the battles, so that a rematch is a new table. */
  const [battle, setBattle] = useState(0);
  const boss = chosen && bossById(chosen);
  useEffect(() => { window.scrollTo(0, 0); }, [chosen, battle]);

  if (boss && battle) {
    const i = BOSSES.indexOf(boss);
    return (
      <BattleTable
        key={battle}
        boss={boss}
        onEnd={(stars) => setProgress(record(boss.id, stars))}
        onAgain={() => setBattle((n) => n + 1)}
        onNext={BOSSES[i + 1] && isOpen(progress, i + 1) ? () => { setChosen(BOSSES[i + 1]!.id); setBattle(0); } : null}
        onList={() => { setChosen(null); setBattle(0); }}
        onExit={onExit}
        onRules={onRules}
      />
    );
  }
  if (boss) return <Meet boss={boss} stars={progress[boss.id]?.stars ?? 0} onFight={() => setBattle(1)} onBack={() => setChosen(null)} />;

  const beaten = BOSSES.filter((b) => (progress[b.id]?.stars ?? 0) > 0).length;
  const next = BOSSES.findIndex((b, i) => isOpen(progress, i) && !progress[b.id]?.stars);
  return (
    <div className="setup setup-wide bosses">
      <header className="setup-head">
        <h1>Story mode <span className="tag">{beaten} of {BOSSES.length} beaten</span></h1>
        <p className="muted">The Jester has challenged the whole kingdom, and eight players guard the way to his table. Points you score hurt your opponent, points you lose hurt you.</p>
      </header>
      <ol className="boss-grid">
        {BOSSES.map((b, i) => {
          const open = isOpen(progress, i);
          return (
            <li key={b.id}>
              <button className={`boss-tile ${i === next ? 'next' : ''}`} disabled={!open} onClick={() => setChosen(b.id)}
                aria-label={open ? `${b.name} ${b.title}, ${progress[b.id]?.stars ?? 0} of 3 stars` : `Boss ${i + 1}, locked`}>
                <span className="cardwrap" aria-hidden="true">{open ? <PixelCard card={bossCard(b)} /> : <CardBack />}</span>
                <span className="boss-tile-name">{open ? b.name : `Boss ${i + 1}`}</span>
                {open ? <Stars n={progress[b.id]?.stars ?? 0} label={false} /> : <span className="muted small">Locked</span>}
              </button>
            </li>
          );
        })}
      </ol>
      <p className="muted small">Beat a boss to open the next one. After {OPEN_AFTER_LOSSES} lost battles it opens anyway.</p>
      <div className="row setup-actions"><button onClick={onBack}>Back</button></div>
    </div>
  );
}

/** Before the battle: who it is, how it plays, what its house rule does. */
function Meet({ boss, stars, onFight, onBack }: { boss: Boss; stars: number; onFight: () => void; onBack: () => void }) {
  const [line] = useState(() => pick(boss.lines.greet));
  const [cue, setCue] = useState(0);
  const others = [...boss.heads, ...boss.bystanders];
  return (
    <div className="setup setup-wide boss-meet">
      <button className="boss-card cardbtn" onClick={() => setCue((n) => n + 1)} aria-label={`${boss.name}: show again`}>
        <span className="cardwrap"><LivingCard card={bossCard(boss)} delay={250} cue={cue} fx /></span>
      </button>
      <div className="boss-about">
        <h1>{boss.name} <span className="boss-title">{boss.title}</span></h1>
        {stars > 0 && <Stars n={stars} />}
        <p className="boss-quote">{line}</p>
        <p><b>How {boss.heads.length ? 'it plays' : `${boss.name} plays`}</b>{boss.strategy}</p>
        {boss.twist && <p><b>House rule: {boss.twist.title}</b>{boss.twist.text}</p>}
        <p><b>Life</b>You {boss.life.you}, {boss.name} {boss.life.boss}. Whoever runs out first loses; after {boss.rounds} rounds the healthier one wins.</p>
        <p className="muted small">{boss.heads.length ? `At the table: ${[boss.name, ...others].join(', ')}.` : `Also at the table: ${others.join(' and ')}. They only play cards.`}</p>
        <div className="row setup-actions">
          <button className="primary" autoFocus onClick={onFight}>Fight</button>
          <button onClick={onBack}>All bosses</button>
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

function BattleTable({ boss, onEnd, onAgain, onNext, onList, onExit, onRules }: {
  boss: Boss;
  onEnd: (stars: number) => void;
  onAgain: () => void;
  onNext: (() => void) | null;
  onList: () => void;
} & Props) {
  const [game, setGame] = useState(() => newBattle(boss));
  const [error, setError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const battle = battleState(boss, game.history);
  const over = battle.winner !== null;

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
    const r = applyAction(game, { type: 'startNextRound' });
    if (r.ok) setGame(r.state);
  };

  const full = getPlayerView(game, YOU_ID);
  // A battle ends when it is decided, whatever the card game would still do (more rounds, a dice duel).
  const view = over && full.phase !== 'playing' ? { ...full, phase: 'gameOver' as const, duel: null, currentPlayer: null } : full;
  const won = battle.winner === 'you';
  return (
    <GameTable
      view={view}
      onAction={act}
      error={error}
      seatTags={Object.fromEntries(game.players.filter((p) => p.id === BOSS_ID || p.id.startsWith('head')).map((p) => [p.id, p.id === BOSS_ID ? 'BOSS' : 'HEAD']))}
      menu={{
        title: `Battle: ${boss.name}`,
        onNewGame: onAgain,
        onRules: () => onRules(),
        onMainMenu: onExit,
        ...(over ? {} : { leaveMessage: "This battle ends and can't be continued." }),
        onOpenChange: setPaused,
      }}
      banner={(settled) => <BattleBar boss={boss} yourName={game.players.find((p) => p.id === YOU_ID)!.name} history={settled ? game.history : game.history.slice(0, -1)} />}
      {...(over ? { verdict: won ? { won, title: 'Victory!', sub: `${boss.name} is beaten` } : { won, title: 'Defeated', sub: `${boss.name} wins this time` } } : {})}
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
            {won && onNext && <button className="primary" autoFocus onClick={onNext}>Next boss</button>}
            <button className={won && onNext ? '' : 'primary'} onClick={onAgain}>{won ? 'Fight again' : 'Try again'}</button>
            {!won && onNext && <button onClick={onNext}>Next boss</button>}
            <button onClick={onList}>All bosses</button>
          </div>
        </div>
      }
    />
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
    </p>
  );
}

/** What the boss has to say about a round. */
function remark(boss: Boss, history: readonly RoundResult[]): keyof BossLines {
  const now = battleState(boss, history);
  if (now.winner) return now.winner === 'you' ? 'lose' : 'win';
  const before = battleState(boss, history.slice(0, -1));
  const low = boss.life.boss * 0.3;
  if (now.boss <= low && before.boss > low) return 'low';
  const r = history.at(-1)!;
  if ((r.scoreDelta[YOU_ID] ?? 0) < 0) return 'youMiss';
  return (r.scoreDelta[BOSS_ID] ?? 0) < 0 ? 'miss' : 'hit';
}

/** Both life bars above the table, the boss's face between them, right above its seat. It speaks from there: at the start and after every round. */
function BattleBar({ boss, yourName, history }: { boss: Boss; yourName: string; history: readonly RoundResult[] }) {
  const b = battleState(boss, history);
  const [say, setSay] = useState<{ id: number; text: string } | null>(null);
  const [blow, setBlow] = useState(0);
  const seen = useRef(-1);
  useEffect(() => {
    // A moment's delay: while the last trick is still on the table the bars must not move yet.
    const t = setTimeout(() => {
      const n = history.length;
      if (n === seen.current) return;
      seen.current = n;
      setSay({ id: n, text: pick(boss.lines[n === 0 ? 'greet' : remark(boss, history)]) });
      if (n === 0) return;
      setBlow(n);
      const last = battleState(boss, history).blows.at(-1);
      if (last && last.toBoss + last.toYou > 0) play('chip', { delay: 120 });
    }, 80);
    return () => clearTimeout(t);
  }, [history.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const ended = b.winner !== null;
  useEffect(() => {
    if (!say || ended) return;
    const t = setTimeout(() => setSay(null), reducedMotion() ? 6000 : 4600);
    return () => clearTimeout(t);
  }, [say?.id, ended]); // eslint-disable-line react-hooks/exhaustive-deps

  const hit = blow > 0 && blow === history.length ? b.blows.at(-1) : undefined;
  const fierce = boss.fierceFrom !== undefined && history.length + 1 >= boss.fierceFrom && !ended;
  return (
    <section className={`battle-bar ${fierce ? 'fierce' : ''}`} aria-label="Life">
      <Life who="you" name={yourName} now={b.you} max={b.max.you} hit={hit?.toYou ?? 0} blow={blow} />
      <span className="battle-face"><img src={cardURL(bossCard(boss))} alt="" draggable={false} /></span>
      <Life who="boss" name={boss.name} now={b.boss} max={b.max.boss} hit={hit?.toBoss ?? 0} healed={hit?.healed ?? 0} blow={blow} />
      {say && <p className={`battle-say ${say.id === 0 ? 'greet' : ''}`} key={say.id} role="status">{say.text}</p>}
    </section>
  );
}

function Life({ who, name, now, max, hit, healed = 0, blow }: { who: 'you' | 'boss'; name: string; now: number; max: number; hit: number; healed?: number; blow: number }) {
  const share = now / max;
  return (
    <div className={`life ${who} ${share <= 0.3 ? 'low' : ''}`}>
      <span className="life-name">{name}</span>
      <span className="life-num"><b>{now}</b> / {max}</span>
      <span className="life-bar" role="meter" aria-label={`Life: ${name}`} aria-valuenow={now} aria-valuemin={0} aria-valuemax={max}>
        <span className="life-lost" style={{ width: `${share * 100}%` }} />
        <span className="life-fill" style={{ width: `${share * 100}%` }} />
        {hit > 0 && <span className="life-flash" key={blow} />}
      </span>
      {(hit > 0 || healed > 0) && (
        <span className="life-hit" key={`h${blow}`} aria-hidden="true">
          {hit > 0 && <b>−{hit}</b>}{healed > 0 && <b className="heal">+{healed}</b>}
        </span>
      )}
    </div>
  );
}
