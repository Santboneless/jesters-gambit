// The Road (D-157) on the screen: choose a keepsake, meet the boss, fight it at the table, and on. Bosses, entrances and the
// table are those of story mode (boss.tsx); how a run goes and is kept: road.ts; the keepsakes: keepsakes.tsx.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { KEEPSAKES, ROAD, YOU_ID, battlePlayers, bossById, currentPlayerId, keepsake, lifeWith, roadOrder, roadView, treasureAt } from '@wizard/game-engine';
import type { Boss, BossId, Deed, KeepsakeId, PowerChoice, RoadBattle, RoadBlows } from '@wizard/game-engine';
import { awaitsMove, botDelay, turnKey } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import { BattleView, Meet, SecretEntrance, arrive, yourName } from './boss.tsx';
import type { Arrival } from './boss.tsx';
import { BossEntrance, Versus } from './bossentrance.tsx';
import { CoinBet } from './cointoss.tsx';
import { Carried, KINDS, Powers, Says, isPower, marksOf, tipOf, usesOf, wordsOf } from './keepsakes.tsx';
import { InRoom, Thing } from './art/thing.tsx';
import { ROAD_LENGTH, atStake, battleOf, begun, bossOf, canUse, choose, choosing, fightId, loadRuns, nextStep, offerOf, openFight, saveRuns, scoreOf, scoreText, startOver, startRun, wentOn, withFight, yourMove } from './road.ts';
import type { Fight, RoadMove, Run, Saved, Score } from './road.ts';
import { reducedMotion } from './art/motion.ts';
import { cardURL, faceURL } from './art/cardart.ts';
import { inCostume, say } from './art/theme.ts';
import { play } from './fx/audio.ts';
import type { OpenRules } from './rules.tsx';
import { Tip } from './ruletips.tsx';
import { ConfirmDialog } from './dialog.tsx';
import { choose as focusOn, usingKeyboard, useKeys } from './keys.ts';
import { KeyCap } from './keycaps.tsx';
import { bossCard } from './story.ts';
import { Spoken } from './spoken.tsx';
import { WatchButton } from './watch.tsx';
import './road.css';

const ELSEWHERE = 'This run went on in another window. This is how it stands now.';
const LEVEL = 'medium';
const OVER = { label: 'Start over', title: 'Start the Road over?' };
/** On the first page of the rules of a fight, below how the boss plays. */
const HOW: readonly string[] = [
  'Points you score hurt the boss, points you lose hurt you, and the same the other way round. Rounds have 3, 4, 5, 6 and then always 7 cards.',
  'If you both fall in the same round, the coin decides. If you leave, the run goes on where you left it.',
];

/** The fight that is on, as it was left. If a part of it can't be read any more, that part is given up. */
function reopen(saved: Saved): Fight | null {
  if (!saved.run?.steps) return null;
  const f = openFight(saved.run, yourName());
  if (f.run.moves.length < saved.run.moves.length) saveRuns({ ...saved, run: f.run });
  return f;
}
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;
const dressed = (b: Boss): Boss => inCostume(b);

export function Road({ onExit, onBack, onRules }: { onExit: () => void; onBack: () => void; onRules: OpenRules }) {
  const [saved, setSaved] = useState(loadRuns);
  /** The table. Without one: the page before the next fight. */
  const [fight, setFight] = useState(() => reopen(saved));
  const [note, setNote] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [entering, setEntering] = useState<Arrival | null>(null);
  const [versus, setVersus] = useState<Boss | null>(null);
  const [summon, setSummon] = useState(false);
  /** The fight that was decided at this table: the run has moved on because of it, not because of another window. */
  const settled = useRef('');

  const { run } = saved;
  /** "Start over?" on the pages between the fights; during one the Menu asks. */
  const [asking, setAsking] = useState(false);
  const canStartOver = !fight && !entering && !versus && !summon && !!run && begun(run);
  useEffect(() => { window.scrollTo(0, 0); }, [!fight, run?.bosses, run?.picked]);
  useKeys({ Escape: () => (fight ? false : onBack()), r: () => (canStartOver ? setAsking(true) : false) });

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
  // Written down after every move. A fight that is decided counts at once, whatever happens to this page.
  useEffect(() => {
    if (!fight || settled.current === fightId(fight.run)) return;
    if (catchUp(fight)) return setNote(ELSEWHERE);
    const after = withFight(loadRuns(), fight);
    saveRuns(after);
    if (!battleOf(fight).winner) return;
    settled.current = fightId(fight.run);
    setSaved(after);
  }, [fight]); // eslint-disable-line react-hooks/exhaustive-deps

  // A draw goes straight to the coin; the others move after a short, readable pause (as in the story).
  if (fight && battleOf(fight).draw && !fight.drawn) setFight(nextStep(fight));
  const key = fight && `${fightId(fight.run)} ${turnKey(fight.game, currentPlayerId(fight.game))} ${fight.drawn} ${fight.used.length}`;
  useEffect(() => {
    if (!fight || paused || battleOf(fight).winner || !awaitsMove(fight.game) || currentPlayerId(fight.game) === YOU_ID) return;
    const t = setTimeout(() => setFight((f) => f && (nextStep(f) ?? f)), botDelay(fight.game));
    return () => clearTimeout(t);
  }, [key, paused]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = (a: RoadMove) => {
    if (!fight) return;
    if (!battleOf(fight).winner && catchUp(fight)) return setNote(ELSEWHERE);
    const r = yourMove(fight, a);
    setNote(r.ok ? null : r.error.message);
    if (r.ok) setFight(r.fight);
  };

  /** Something was pressed on a page: does it still show how the run stands? If not, it does now. */
  const upToDate = (): Saved | null => {
    const there = loadRuns();
    const at = (s: Saved) => [s.run?.began, s.run?.bosses, s.run?.picked, s.run?.steps ? 1 : 0].join();
    setNote(null);
    if (at(there) === at(saved)) return there;
    setSaved(there);
    setFight(reopen(there));
    setNote(ELSEWHERE);
    return null;
  };
  const begin = () => {
    const there = upToDate();
    if (!there) return;
    const next: Saved = { ...there, run: startRun(there, Date.now(), newSeed()) };
    saveRuns(next);
    setSaved(next);
  };
  /** This run ends as it stands, and the next one begins at once. */
  const again = () => {
    setAsking(false);
    if (fight && !battleOf(fight).winner ? catchUp(fight) : !fight && !upToDate()) return setNote(ELSEWHERE);
    play('page');
    const there = loadRuns();
    // (Where nothing can be saved, the run is only in this page.)
    const next = startOver(there.run || !saved.run ? there : { ...saved, run: fight?.run ?? saved.run }, Date.now(), newSeed());
    saveRuns(next);
    setNote(null);
    setSaved(next);
    setFight(null);
  };
  const take = (what: KeepsakeId | 'rest') => {
    const there = upToDate();
    if (!there?.run) return;
    play(what === 'rest' ? 'page' : 'coins');
    const next: Saved = { ...there, run: choose(there.run, what) };
    saveRuns(next);
    setSaved(next);
    const boss = bossOf(next.run!)!;
    if (boss.secret) setSummon(true);
    else if (!reducedMotion()) setEntering(arrive(boss));
  };
  const toTable = () => {
    const there = upToDate();
    if (!there?.run) return;
    setPaused(false);
    setFight(openFight(there.run, yourName()));
  };

  if (summon) return <SecretEntrance onDone={() => setSummon(false)} />;

  if (!fight) {
    if (!run) return <Start saved={saved} note={note} onStart={begin} onBack={onBack} />;
    const more = begun(run) ? <button onClick={() => setAsking(true)} aria-keyshortcuts="R">Start over<KeyCap>R</KeyCap></button> : null;
    const ask = asking && <ConfirmDialog title={OVER.title} message={<Ending score={run} />} confirmLabel={OVER.label} confirmKey="r" cancelLabel="Keep going" onCancel={() => setAsking(false)} onConfirm={again} />;
    if (choosing(run)) return <><Choose key={`${run.began} ${run.picked}`} run={run} note={note} first={!saved.last} onTake={take} onBack={onBack} more={more} />{ask}</>;
    const boss = bossOf(run)!;
    const over = entering ? (
      <BossEntrance key={`enter-${entering.boss.id}`} boss={dressed(entering.boss)} card={bossCard(entering.boss)} from={null} line={entering.line} short={entering.short} onCover={() => {}} onDone={() => setEntering(null)} />
    ) : versus ? (
      <Versus boss={dressed(versus)} card={bossCard(versus)} you={yourName()} onCover={toTable} onDone={() => setVersus(null)} />
    ) : null;
    return (
      <>
        {over}{ask}
        <Meet key={boss.id} boss={dressed(boss)} arriving={entering ? (entering.short ? 'short' : 'long') : null} {...(entering ? { said: entering.line } : {})}
          run={{ head: <Head run={run} note={note} />, back: 'Stop for today', more, life: <>You {run.life} of {lifeWith(run.kit)}, {dressed(boss).name} {boss.life.boss}. Whoever runs out first loses. A draw is settled with the coin.</> }}
          onFight={() => (reducedMotion() ? toTable() : setVersus(boss))} onBack={onBack} {...(boss.secret ? { onSummon: () => setSummon(true) } : {})} />
      </>
    );
  }
  return (
    <>
      {versus && <Versus boss={dressed(versus)} card={bossCard(versus)} you={yourName()} onCover={() => {}} onDone={() => setVersus(null)} />}
      <RoadTable fight={fight} saved={saved} note={note} onAct={act} onPause={setPaused} onDeal={() => setFight(nextStep(fight) ?? fight)} onRules={onRules} onExit={onExit} onBack={onBack}
        onGoOn={() => { setNote(null); if (saved.run) setFight(null); else again(); }} onAgain={again} />
    </>
  );
}

/** What starting over means. */
function Ending({ score }: { score: Score }) {
  return <><p>This run ends here, with <b>{scoreText(score)}</b>. It still counts for your best.</p><p>A new one begins: full life, no keepsakes, and the bosses in another order.</p></>;
}

// ---- the table --------------------------------------------------------------------------------
export function RoadTable({ fight: current, saved, note, onAct, onPause, onDeal, onRules, onExit, onBack, onGoOn, onAgain, ...show }: {
  fight: Fight; saved: Saved; note: string | null; onAct: (m: RoadMove) => void; onPause: (on: boolean) => void; onDeal: () => void;
  onRules: OpenRules; onExit: () => void; onBack: () => void; onGoOn: () => void; onAgain: () => void;
} & Pick<Parameters<typeof BattleView>[0], 'coach' | 'foot' | 'example'>) {
  /** The coin is on its stage: with the fight as it was, until it lies. Its result is written down as soon as it is tossed. */
  const [bet, setBet] = useState<Fight | null>(null);
  const fight = bet ?? current;
  const fall = bet && current !== bet ? (current.rounds.at(-1)?.coin ?? null) : null;
  const { game, run } = fight;
  const plain = bossOf(run)!;
  const boss = dressed(plain);
  const battle = battleOf(fight);
  const score = scoreOf(fight);
  const won = battle.winner === 'you';
  const names = new Map(battlePlayers(boss, '').map((p) => [p.id, p.name]));
  // What is used and asked about here, and the Menu, each hold the bots.
  const holds = useRef(new Set<string>());
  const hold = (who: string) => (on: boolean) => { if (on) holds.current.add(who); else holds.current.delete(who); onPause(holds.current.size > 0); };
  const kit = [...new Set(run.kit)].map(keepsake);
  const last = battle.blows.at(-1);
  const act = (a: ClientAction) => onAct(a);
  /** Whose cards you see, and that they don't know it. */
  const sees = run.kit.includes('hat') || run.kit.includes('spyglass');
  const open = new Set(game.players.map((p) => p.id).filter((id) => id !== YOU_ID && !game.hidden?.[id]?.length));
  return (
    <>
    {bet && <Bet fight={bet} boss={boss} fall={fall} onToss={() => onAct({ type: 'coin' })} onClose={() => setBet(null)} />}
    <BattleView
      key={fightId(run)}
      {...show}
      boss={boss} level={LEVEL} id={fightId(run)} game={game} drawn={fight.drawn} error={note} run={score.bosses}
      onAction={act} onNextRound={onDeal} onRules={onRules}
      road={{
        battle, from: Math.min(run.life, battle.max.you), ...(sees ? { open } : {}),
        see: (v) => roadView(v, game, run.kit, fight.spied),
        beside: {
          left: <Carried kit={run.kit} marks={marksOf(run.kit, battle)} leave={run.kit.filter(isPower)} onPin={hold('tip')} />,
          right: <Powers kit={run.kit} game={game} names={names} canUse={(id) => canUse(fight, id)} spent={(id) => fight.used.some((u) => u.id === id && (keepsake(id).per === 'fight' || u.round === game.round))}
            onUse={(id: KeepsakeId, choice: PowerChoice) => onAct({ type: 'power', id, ...choice })} onOpen={hold('ask')} />,
        },
        tips: [
          { title: `The Road: ${boss.name}`, points: [boss.strategy, ...HOW] },
          ...(kit.length ? [{ title: 'What you carry', points: [], more: <ul className="carry-list">{kit.map((k) => <li key={k.id} className={`${k.kind} ${k.treasure ? 'treasure' : ''}`}><span className="tile"><Thing id={k.id} /></span><span><b>{say(k.name)}</b> <Says what={k} /></span></li>)}</ul> }] : []),
        ],
        result: last ? <Result battle={battle} boss={boss} /> : null,
        next: (
          <div className="row center road-next">
            {battle.can.includes('coin') && <button className="after-round" title={wordsOf(keepsake('coin'))} onClick={() => { play('select'); setBet(current); }}><Thing id="coin" /><span>Double or nothing: −{2 * last!.toYou} or 0</span></button>}
            {battle.can.includes('hourglass') && <button className="after-round" title={wordsOf(keepsake('hourglass'))} onClick={() => { play('page'); onAct({ type: 'hourglass' }); }}><Thing id="hourglass" /><span>It never happened</span></button>}
            {battle.lastChance
              ? <button className="danger" onClick={() => onAct({ type: 'take' })}>Give up</button>
              : <button className="primary next-round-btn" autoFocus onClick={onDeal}>Next round</button>}
          </div>
        ),
      }}
      menu={{
        title: `The Road: ${boss.name}`,
        powers: run.kit.some(isPower),
        onNewGame: onAgain,
        again: saved.run || !battle.winner ? { ...OVER, message: <Ending score={battle.winner && saved.run ? saved.run : score} />, always: true } : { ...OVER, label: 'New run', message: null },
        onMainMenu: onExit,
        ...(battle.winner ? {} : { leaveMessage: 'Your run is kept. Next time it goes on right here.' }),
        onOpenChange: hold('menu'),
      }}
      note={battle.winner && (
        <p className="run-result">{won && saved.run ? <>So far: <b>{scoreText(score)}</b>. You go on with <b>{saved.run.life}</b> life.</> : <>{won ? 'You have walked the whole Road' : 'Your road ends here'}: <b>{scoreText(score)}</b></>}
          {!saved.run && saved.best && <span className="muted">{saved.best.bosses === score.bosses && saved.best.damage === score.damage ? 'Your best so far.' : `Your best: ${scoreText(saved.best)}`}</span>}</p>
      )}
      end={battle.winner && (
        <div className="row center">
          <button className="primary" autoFocus onClick={onGoOn}>{saved.run ? (treasureAt(saved.run.bosses) ? 'To the treasure' : 'Choose a keepsake') : 'New run'}</button>
          <button onClick={onBack}>{saved.run ? 'Stop for today' : 'Back to Solo'}</button>
        </div>
      )}
    />
    </>
  );
}

/** Double or Nothing, on its stage. */
function Bet({ fight, boss, fall, onToss, onClose }: { fight: Fight; boss: Boss; fall: 'double' | 'nothing' | null; onToss: () => void; onClose: () => void }) {
  const { hurt, ...after } = atStake(fight);
  return <CoinBet hurt={hurt} after={after} boss={boss.name} face={faceURL(bossCard(boss))} giveUp={battleOf(fight).lastChance} fall={fall} onToss={onToss} onKeep={onClose} onDone={onClose} />;
}

/** What the last round did to both sides, and what your keepsakes had to do with it. */
function Result({ battle, boss }: { battle: RoadBattle; boss: Boss }) {
  const now = battle.blows.at(-1)!;
  const all = battle.blows.filter((b) => b.round === now.round);
  const first = all[0]!;
  const undone = now.after === 'undone';
  const coin = all.find((b) => b.after === 'double' || b.after === 'nothing');
  const toYou = undone || coin?.after === 'nothing' ? 0 : all.reduce((n, b) => n + b.toYou, 0);
  const toBoss = undone ? 0 : first.toBoss;
  const mended = undone ? 0 : first.mended;
  return (
    <div className="road-result">
      <p className="battle-damage">
        <span><b className={toBoss ? 'pos' : ''}>{toBoss ? `−${toBoss}` : 0}</b> {boss.name}</span>
        <span><b className={toYou ? 'neg' : ''}>{toYou ? `−${toYou}` : 0}</b> you</span>
        {mended > 0 && <span><b className="pos">+{mended}</b> life</span>}
        {!undone && first.healed > 0 && <span><b className="neg">+{first.healed}</b> drained by {boss.name}</span>}
        {!undone && first.rose && <span><b className="neg">{boss.name} rises again!</b></span>}
      </p>
      {(undone || coin) && <p className="coin-says" role="status">{undone ? 'This round never happened.' : coin!.after === 'nothing' ? 'Nothing! The coin is on your side.' : 'Double. The coin has no heart.'}</p>}
      {battle.lastChance && <p className="last-chance" role="status">That would be the end of your road. One thing is left to try.</p>}
      {!undone && <Deeds blows={first} />}
    </div>
  );
}
const did = ({ hit, hurt, heal, text }: Deed): ReactNode => (
  <>{hit ? <b className="pos">+{hit}</b> : null}{hurt ? <b className={hurt > 0 ? 'neg' : 'pos'}>{hurt > 0 ? `−${hurt}` : `blocks ${-hurt}`}</b> : null}{heal ? <b className="pos">+{heal} life</b> : null}{text ? <b>{text}</b> : null}</>
);
function Deeds({ blows }: { blows: RoadBlows }) {
  const deeds = blows.deeds.filter((d) => d.id !== 'coin' && d.id !== 'hourglass');
  if (!deeds.length) return null;
  return (
    <ul className="deeds" aria-label="Your keepsakes">
      {deeds.map((d) => <li key={d.id} className={keepsake(d.id).kind} title={say(keepsake(d.id).name)}><span className="tile"><Thing id={d.id} label={say(keepsake(d.id).name)} /></span>{did(d)}</li>)}
    </ul>
  );
}

// ---- the pages between ------------------------------------------------------------------------
/** The way so far: the faces of those you have beaten, and how many are still to come. */
function Way({ run }: { run: Run }) {
  const order = roadOrder(run.seed);
  return (
    <ol className="way" aria-label={`${run.bosses} of ${ROAD_LENGTH} bosses beaten`}>
      {order.map((id: BossId, i) => {
        const beaten = i < run.bosses;
        const b = dressed(bossById(id));
        return (
          <li key={id} className={`${beaten ? 'beaten' : i === run.bosses ? 'here' : ''} ${treasureAt(i + 1) ? 'guards' : ''}`}>
            {beaten || (i === run.bosses && !choosing(run)) ? <img src={faceURL(bossCard(bossById(id)))} alt={b.name} title={b.name} draggable={false} /> : <span aria-hidden="true">?</span>}
          </li>
        );
      })}
    </ol>
  );
}
function LifeLine({ run }: { run: Run }) {
  const max = lifeWith(run.kit);
  return (
    <p className="life-line"><b>{run.life}</b> of {max} life<span className="life-line-bar" aria-hidden="true"><span style={{ width: `${(100 * run.life) / max}%` }} /></span></p>
  );
}
function Head({ run, note }: { run: Run; note: string | null }) {
  return (
    <div className="run-head">
      <Way run={run} />
      <Carried kit={run.kit} marks={marksOf(run.kit, run)} />
      {note && <p role="status">{note}</p>}
    </div>
  );
}

function Start({ saved, note, onStart, onBack }: { saved: Saved; note: string | null; onStart: () => void; onBack: () => void }) {
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => { go.current?.focus({ preventScroll: true }); }, []);
  return (
    <div className="setup setup-wide road-start">
      <header className="setup-head">
        <h1>The Road</h1>
        <p className="muted">One life, ten bosses, and whatever you pick up on the way.</p>
      </header>
      <section className="panel road-start-panel">
        <ul className="road-how">
          <li>Your life has to last for all of them: a win gives only a little back.</li>
          <li>Before every fight you choose <b>a keepsake</b>, a small rule that only you have.</li>
          <li>Every third boss guards <b>a treasure</b>.</li>
        </ul>
        <ul className="finds" aria-label="What there is to find">
          {KEEPSAKES.map((k) => <li key={k.id}><Tip className={`keep ${k.kind} ${k.treasure ? 'treasure' : ''}`} label={say(k.name)} tips={[tipOf(k)]}><Thing id={k.id} /></Tip></li>)}
        </ul>
        {(saved.best || saved.last) && <p className="muted road-scores">{saved.best && <span>Best: <b>{scoreText(saved.best)}</b></span>}{saved.last && <span>Last: {scoreText(saved.last)}</span>}</p>}
        {note && <p role="status">{note}</p>}
      </section>
      <div className="row setup-actions"><button className="primary" ref={go} onClick={onStart}>Set out</button><WatchButton id="road">Watch an example</WatchButton><button onClick={onBack}>Back</button></div>
    </div>
  );
}

/** On somebody's first road the Jester walks along (D-158): a word when something is new, on the pages between the fights. */
function firstTime(run: Run): string | null {
  if (!run.bosses) return 'Your first road! Take one of these with you. It is yours until the road ends, and the three are different every time.';
  if (treasureAt(run.bosses)) return run.bosses === 3 ? 'The third boss guards a treasure. These three are rare, and stronger than anything you have found so far.' : null;
  if (run.bosses === 1) return 'One down! You get only a little life back after a win. So look for something that hurts them, but look after yourself, too.';
  if (run.bosses === 2 && offerOf(run).some(isPower)) return 'Some keepsakes do nothing by themselves: you use them. They become buttons beside your hand, for the right moment.';
  return run.bosses === 2 ? 'Look at what you carry already. Two keepsakes that fit together are worth more than two good ones.' : null;
}
function JesterSays({ text }: { text: string }) {
  return (
    <aside className="jester-says" aria-label="The Jester">
      <span className="coach-face" aria-hidden="true"><img src={cardURL({ id: 'road-jester', kind: 'jester' }, 'medieval')} alt="" draggable={false} /></span>
      <p className="coach-say"><Spoken text={text} wait={350} /></p>
    </aside>
  );
}

export function Choose({ run, note, first: isFirst = false, onTake, onBack, more }: { /** Somebody's first road. */ first?: boolean; /** One more button at the end. */ more?: ReactNode; run: Run; note: string | null; onTake: (what: KeepsakeId | 'rest') => void; onBack: () => void }) {
  const treasure = treasureAt(run.bosses);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (usingKeyboard()) focusOn(first.current); }, []);
  const tip = isFirst ? firstTime(run) : null;
  const max = lifeWith(run.kit);
  const rest = Math.min(ROAD.rest, max - run.life);
  return (
    <div className="setup setup-wide road-choose">
      <header className="setup-head">
        <h1>{treasure ? 'A treasure' : run.bosses ? 'Choose a keepsake' : 'What do you take along?'}</h1>
        <Way run={run} />
        <LifeLine run={run} />
        {note && <p role="status">{note}</p>}
      </header>
      {tip && <JesterSays text={tip} />}
      <div className="three">
        {offerOf(run).map((id, i) => {
          const k = keepsake(id);
          return (
            <button key={id} data-id={id} className={`offer ${k.kind} ${k.treasure ? 'treasure' : ''}`} style={{ '--i': i } as CSSProperties} {...(i === 0 ? { ref: first } : {})} onClick={() => onTake(id)}>
              <InRoom what={k}>
                <span className="offer-kind">{KINDS[k.kind]}</span>
                {usesOf(k) && <span className="uses">{usesOf(k)}</span>}
              </InRoom>
              <span className="offer-name">{say(k.name)}</span>
              <span className="offer-text"><Says what={k} tale /></span>
            </button>
          );
        })}
      </div>
      <Carried kit={run.kit} marks={marksOf(run.kit, run)} />
      <div className="row setup-actions">
        {rest > 0 && run.bosses > 0 && <button onClick={() => onTake('rest')}>Rest instead: {rest} life back</button>}
        <button onClick={onBack}>{run.bosses || run.picked ? 'Stop for today' : 'Back'}</button>
        {more}
      </div>
    </div>
  );
}
