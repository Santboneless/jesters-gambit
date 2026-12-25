// The boss run (D-134) on the screen: the page before every battle, which says how the run stands and who comes next, and
// the table. Bosses, entrances and the table are those of story mode (boss.tsx); how a run goes and is kept: bossrun.ts.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { BOSSES, YOU_ID, battleStars, bossAt, currentPlayerId } from '@wizard/game-engine';
import type { Boss, BossId } from '@wizard/game-engine';
import { awaitsMove, botDelay, turnKey } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import { BattleView, LEVELS, Meet, SecretEntrance, Stars, arrive, yourName } from './boss.tsx';
import type { Arrival } from './boss.tsx';
import { BossEntrance, Versus } from './bossentrance.tsx';
import { RUN_LEVEL, battleId, battleOf, bossOf, loadRuns, nextStep, openFight, saveRuns, scoreOf, scoreText, startRun, wentOn, withFight, yourMove } from './bossrun.ts';
import type { Fight, Run, Saved, Score } from './bossrun.ts';
import { reducedMotion } from './art/motion.ts';
import { faceURL } from './art/cardart.ts';
import { inCostume } from './art/theme.ts';
import type { OpenRules } from './rules.tsx';
import type { RuleTip } from './ruletips.tsx';
import { useKeys } from './keys.ts';
import { bossCard, loadProgress, record } from './story.ts';
import './bossrun.css';

const ELSEWHERE = 'This run went on in another window. This is how it stands now.';
const START: Score = { bosses: 0, points: 0 };
const TIP: RuleTip = { title: 'Boss run', points: [
  'The bosses of the story one after another, on Medium. You have one life: the first battle you lose ends the run.',
  'What counts is how many you beat, then your points: the life you have left after each win, and what you took from the boss who stopped you.',
  'Every battle begins with full life. If you leave, the run goes on where you left it.',
] };

/** The battle that is on, as it was left. If a part of it can't be read any more, that part is given up. */
function reopen(saved: Saved): Fight | null {
  if (!saved.run?.steps) return null;
  const f = openFight(saved.run, yourName());
  if (f.run.moves.length < saved.run.moves.length) saveRuns({ ...saved, run: f.run });
  return f;
}

export function BossRun({ onExit, onBack, onRules }: { onExit: () => void; onBack: () => void; onRules: OpenRules }) {
  const [saved, setSaved] = useState(loadRuns);
  /** The table. Without one: the page before the next battle. */
  const [fight, setFight] = useState(() => reopen(saved));
  const [note, setNote] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [entering, setEntering] = useState<Arrival | null>(null);
  const [versus, setVersus] = useState<Boss | null>(null);
  const [summon, setSummon] = useState(false);
  const [fought] = useState(() => new Set<BossId>());
  /** The battle that was decided at this table: the run has moved on because of it, not because of another window. */
  const settled = useRef('');

  const now = saved.run ?? START;
  const next = bossOf(now)!;
  useEffect(() => { window.scrollTo(0, 0); }, [!fight, now.bosses]);

  /** Played further in another window: that is how the run stands. True if this table is not up to date. */
  const catchUp = (f: Fight): boolean => {
    const there = loadRuns();
    if (!wentOn(there, f.run)) return false;
    const same = there.run?.began === f.run.began && there.run.bosses === f.run.bosses;
    const ahead = same ? reopen(there) : null;
    // Only if it really gets further: a move that can't be read any more would bring us back here for ever.
    if (same && (!ahead || ahead.run.moves.length <= f.run.moves.length)) return false;
    setSaved(there);
    setFight(ahead);
    return true;
  };
  // Written down after every move. A battle that is decided counts at once, whatever happens to this page.
  useEffect(() => {
    if (!fight || settled.current === battleId(fight.run)) return;
    if (catchUp(fight)) return setNote(ELSEWHERE);
    const after = withFight(loadRuns(), fight);
    saveRuns(after);
    const battle = battleOf(fight);
    if (!battle.winner) return;
    settled.current = battleId(fight.run);
    setSaved(after);
    // The same boss, as strong as in the story: beaten here, it is beaten there too. A loss costs only the run.
    if (battle.winner === 'you') record(loadProgress(), bossOf(fight.run)!.id, RUN_LEVEL, battleStars(battle));
  }, [fight]); // eslint-disable-line react-hooks/exhaustive-deps

  // A draw goes straight to the dice; the others move after a short, readable pause (as in the story).
  if (fight && battleOf(fight).draw && !fight.dice) setFight(nextStep(fight));
  const key = fight && `${battleId(fight.run)} ${turnKey(fight.game, currentPlayerId(fight.game))} ${fight.dice}`;
  useEffect(() => {
    if (!fight || paused || battleOf(fight).winner || !awaitsMove(fight.game) || currentPlayerId(fight.game) === YOU_ID) return;
    const t = setTimeout(() => setFight((f) => f && (nextStep(f) ?? f)), botDelay(fight.game));
    return () => clearTimeout(t);
  }, [key, paused]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = (a: ClientAction) => {
    if (!fight) return;
    if (!battleOf(fight).winner && catchUp(fight)) return setNote(ELSEWHERE);
    const r = yourMove(fight, a);
    setNote(r.ok ? null : r.error.message);
    if (r.ok) setFight(r.fight);
  };

  /** To the table: a new run, or the battle as it stands. */
  const begin = () => {
    const there = loadRuns();
    setNote(null);
    setSaved(there);
    if ((there.run?.bosses ?? 0) !== now.bosses || (there.run?.began ?? 0) !== (saved.run?.began ?? there.run?.began ?? 0)) return setNote(ELSEWHERE);
    const run: Run = there.run ?? startRun(there, Date.now(), crypto.getRandomValues(new Uint32Array(1))[0]!);
    setPaused(false);
    setFight(openFight(run, yourName()));
  };
  const start = () => {
    if (reducedMotion() || fought.has(next.id)) return begin();
    fought.add(next.id);
    setVersus(next);
  };
  /** After a win: the next boss makes its entrance, and its page comes under it. */
  const goOn = () => {
    setNote(null);
    if (next.secret) { setFight(null); setSummon(true); }
    else if (reducedMotion()) setFight(null);
    else setEntering(arrive(next));
  };
  useKeys({ Escape: () => (fight ? false : onBack()) });

  if (summon) return <SecretEntrance onDone={() => setSummon(false)} />;
  const over = entering ? (
    <BossEntrance key={`enter-${entering.boss.id}`} boss={inCostume(entering.boss)} card={bossCard(entering.boss)} from={null} line={entering.line} short={entering.short}
      onCover={() => setFight(null)} onDone={() => setEntering(null)} />
  ) : versus ? (
    <Versus boss={bossAt(inCostume(versus), RUN_LEVEL)} card={bossCard(versus)} you={yourName()} onCover={begin} onDone={() => setVersus(null)} />
  ) : null;

  if (!fight) {
    return (
      <>
        {over}
        <Meet key={next.id} boss={bossAt(inCostume(next), RUN_LEVEL)} arriving={entering ? (entering.short ? 'short' : 'long') : null} {...(entering ? { said: entering.line } : {})}
          run={{ head: <Head saved={saved} note={note} />, back: saved.run ? 'Stop for today' : 'Back' }}
          onFight={start} onBack={onBack} {...(next.secret ? { onSummon: () => setSummon(true) } : {})} />
      </>
    );
  }

  const boss = inCostume(bossOf(fight.run)!);
  const battle = battleOf(fight);
  const score = scoreOf(fight);
  const won = battle.winner === 'you';
  return (
    <>
      {over}
      <BattleView
        key={battleId(fight.run)}
        boss={bossAt(boss, RUN_LEVEL)}
        level={RUN_LEVEL}
        id={battleId(fight.run)}
        game={fight.game}
        dice={fight.dice}
        error={note}
        tip={TIP}
        run={score.bosses}
        onAction={act}
        onNextRound={() => setFight(nextStep(fight) ?? fight)}
        onRules={onRules}
        menu={{
          title: `Boss run: ${boss.name}, ${LEVELS[RUN_LEVEL].name}`,
          onMainMenu: onExit,
          ...(battle.winner ? {} : { leaveMessage: 'Your run is kept. Next time it goes on right here.' }),
          onOpenChange: setPaused,
        }}
        end={battle.winner && (
          <>
            {won && <Stars n={battleStars(battle)} />}
            <p className="run-result">{won && saved.run ? <>Your run: <b>{scoreText(score)}</b></> : <>{won ? 'You have beaten them all' : 'Your run is over'}: <b>{scoreText(score)}</b></>}
              {!saved.run && saved.best && <span className="muted">{saved.best.bosses === score.bosses && saved.best.points === score.points ? 'Your best run so far.' : `Your best: ${scoreText(saved.best)}`}</span>}</p>
            <div className="row center">
              <button className="primary" autoFocus onClick={saved.run ? goOn : () => { setNote(null); setFight(null); }}>{saved.run ? (next.secret ? 'Who is there?' : 'Next boss') : 'New run'}</button>
              <button onClick={onBack}>{saved.run ? 'Stop for today' : 'Back to Solo'}</button>
            </div>
          </>
        )}
      />
    </>
  );
}

/** Above the next boss: how the run stands and who is beaten, or what a run is. */
function Head({ saved, note }: { saved: Saved; note: string | null }): ReactNode {
  const { run, best } = saved;
  const beaten = BOSSES.slice(0, run?.bosses ?? 0);
  return (
    <div className="run-head">
      <p><b>Boss run</b> {run ? scoreText(run) : 'The bosses one after another, on Medium. One lost battle ends it.'}{best && <span className="muted small">Best: {scoreText(best)}</span>}</p>
      {beaten.length > 0 && (
        <ul aria-label="Beaten">
          {beaten.map((b) => <li key={b.id}><img src={faceURL(bossCard(b))} alt={inCostume(b).name} title={inCostume(b).name} draggable={false} /></li>)}
        </ul>
      )}
      {note && <p role="status">{note}</p>}
    </div>
  );
}
