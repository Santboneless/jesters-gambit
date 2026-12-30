// The Road (D-157) on the screen: choose a keepsake, meet the boss, fight it at the table, and on. Bosses, entrances and the
// table are those of story mode (boss.tsx); how a run goes and is kept: road.ts; the keepsakes: keepsakes.tsx.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { LAP, ROAD, YOU_ID, battlePlayers, bossById, currentPlayerId, foundBehind, howMany, inShort, keepsake, lifeWith, roadOrder, roadStars, roadView, treasureAt, STARS } from '@wizard/game-engine';
import type { Boss, BossId, Deed, KeepsakeId, Points, PowerChoice, RoadBattle, RoadBlows, RoadLevel } from '@wizard/game-engine';
import { awaitsMove, botDelay, turnKey } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import { BattleView, Meet, SecretEntrance, Stars, arrive, yourName } from './boss.tsx';
import type { Arrival } from './boss.tsx';
import { BossEntrance, Versus } from './bossentrance.tsx';
import { CoinBet } from './cointoss.tsx';
import { Carried, KINDS, Many, Powers, Says, isPower, marksOf, usesOf, wordsOf } from './keepsakes.tsx';
import { InRoom, Thing } from './art/thing.tsx';
import { atStake, battleOf, begun, biteOf, bossOf, canUse, bossesText, choose, choosing, endlessOpen, fightId, giveUp, lastRound, loadRuns, nextStep, offerOf, openFight, opened, pointsOf, rescue, runSeen, saveRuns, scoreOf, scoreText, sleeping, startOver, startRun, usesLeft, wentOn, withFight, yourMove } from './road.ts';
import type { BossDid, Fight, RoadMove, Run, Saved, Score } from './road.ts';
import { keptWords } from './kept.ts';
import { big } from './numbers.ts';
import { ShareResult } from './shareresult.tsx';
import { roadText } from './roadtext.ts';
import { linkFrom } from './sharetext.ts';
import { OWN, bossParts } from './roadsum.ts';
import type { RoundBlow } from './roadsum.ts';
import { desktop, tabStorage } from './platform.ts';
import { reducedMotion } from './art/motion.ts';
import { cardURL, faceURL } from './art/cardart.ts';
import { PACKS, chosenLook, inCostume, say } from './art/theme.ts';
import { play } from './fx/audio.ts';
import type { OpenRules } from './howto.tsx';
import { ConfirmDialog } from './dialog.tsx';
import { choose as focusOn, usingKeyboard, useKeys } from './keys.ts';
import { KeyCap } from './keycaps.tsx';
import { useShortcuts } from './keymap.ts';
import { bossCard } from './story.ts';
import { Spoken } from './spoken.tsx';
import { LEVEL_NAME } from './levelname.ts';
import { Start } from './roadstart.tsx';
import './road.css';

const ELSEWHERE = 'This run went on in another window. This is how it stands now.';
const OVER = { label: 'Start over', title: 'Start the Road over?' };
/** On the first page of the rules of a fight, below how the boss plays. */
const HOW: readonly string[] = [
  'Points you score hurt the boss, points you lose hurt you, and the same the other way round. Rounds have 3, 4, 5, 6 and then always 7 cards.',
  'If you both fall in the same round, the coin decides. If you leave, the run goes on where you left it.',
];

/** The fight that is on, as it was left. If a part of it can't be read any more, that part is given up. */
/** The table you sat down at in this tab: loaded again before the first move, the page goes back there and not to the boss's page. */
const SAT = 'jg-road-sat';
function reopen(saved: Saved): Fight | null {
  if (!saved.run || (!saved.run.steps && (choosing(saved.run) || tabStorage.get(SAT) !== fightId(saved.run)))) return null;
  const f = openFight(saved.run, yourName());
  if (f.run.moves.length < saved.run.moves.length) saveRuns({ ...saved, run: f.run });
  return f;
}
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;
/** As this look plays it, with the numbers of this place: its fire starts in another round than in the story, and its steps hurt more further down the road. */
function dressed(b: Boss): Boss {
  const c = inCostume(b);
  const here = (text: string) => {
    if (b.fierceFrom) return text.replace(/From round \d+/, `From round ${b.fierceFrom}`);
    return b.stomps ? text.replace(/costs you \d+ life/, `costs you ${Math.round(10 * b.stomps * (b.might ?? 1)) / 10} life`) : text;
  };
  return { ...c, twists: c.twists.map((t) => ({ ...t, text: here(t.text) })) };
}
/** The further down the road, the harder they hit. */
const harder = ({ name, might }: Boss): string | null => (might ? `This far down the road, what ${name} scores costs you ${might === 2 ? 'twice' : `${might} times`} as much life.` : null);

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
  /** On the first page of a run nothing has happened yet: back to the four roads. */
  const back = () => {
    if (!run || fight || begun(run)) return onBack();
    const there = upToDate();
    if (!there) return;
    const next = giveUp(there);
    saveRuns(next);
    setSaved(next);
  };
  const { aria } = useShortcuts();
  useKeys({ Escape: () => (fight ? false : back()), again: () => (canStartOver ? setAsking(true) : false) });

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
  const begin = (level: RoadLevel) => {
    const there = upToDate();
    if (!there) return;
    const next: Saved = { ...there, run: startRun(there, Date.now(), newSeed(), level) };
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
    const next = startOver(there.run || !saved.run ? there : { ...saved, run: fight?.run ?? saved.run }, Date.now(), newSeed(), (fight?.run ?? run)!.level);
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
    tabStorage.set(SAT, fightId(there.run));
    setFight(openFight(there.run, yourName()));
  };

  if (summon) return <SecretEntrance onDone={() => setSummon(false)} />;

  if (!fight) {
    if (!run) return <Start saved={saved} note={note} onStart={begin} onBack={onBack} />;
    const more = begun(run) ? <button onClick={() => setAsking(true)} {...aria('again')}>Start over<KeyCap of="again" /></button> : null;
    const ask = asking && <ConfirmDialog title={OVER.title} message={<Ending score={run} level={run.level} />} confirmLabel={OVER.label} confirmKey="again" cancelLabel="Keep going" onCancel={() => setAsking(false)} onConfirm={again} />;
    if (choosing(run)) return <><Choose key={`${run.began} ${run.picked}`} run={run} note={note} first={!saved.last} onTake={take} onBack={back} more={more} />{ask}</>;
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
          run={{ head: <Head run={run} note={note} />, back: 'Stop for today', more, life: <>You {big(run.life)} of {big(lifeWith(run.kit, run.bosses))}, {dressed(boss).name} {big(boss.life.boss)}. {run.bosses ? '' : `Points you score hurt ${dressed(boss).name}, points you lose hurt you. `}{harder(dressed(boss)) ?? 'Whoever runs out first loses.'} A draw is settled with the coin.</> }}
          onFight={() => (reducedMotion() ? toTable() : setVersus(boss))} onBack={onBack} {...(boss.secret ? { onSummon: () => setSummon(true) } : {})} />
      </>
    );
  }
  return (
    <>
      {versus && <Versus boss={dressed(versus)} card={bossCard(versus)} you={yourName()} onCover={() => {}} onDone={() => setVersus(null)} />}
      <RoadTable fight={fight} saved={saved} note={note} onAct={act} onPause={setPaused} onDeal={() => setFight(nextStep(fight) ?? fight)} onRules={onRules} onExit={onExit} onBack={onBack}
        onGoOn={() => { setNote(null); setFight(null); }} onAgain={again} />
    </>
  );
}

/** What starting over means. */
function Ending({ score, level }: { score: Score; level: RoadLevel }) {
  return <><p>This run ends here, with <b>{scoreText(score, level)}</b>. It still counts for your best.</p><p>A new one begins: full life, no keepsakes, and the bosses in another order.</p></>;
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
  const best = saved.best[run.level];
  const names = new Map(battlePlayers(boss, '').map((p) => [p.id, p.name]));
  // What is used and asked about here, and the Menu, each hold the bots.
  const holds = useRef(new Set<string>());
  const hold = (who: string) => (on: boolean) => { if (on) holds.current.add(who); else holds.current.delete(who); onPause(holds.current.size > 0); };
  const kit = [...new Set(run.kit)].map((id) => ({ ...keepsake(id, howMany(run.kit, id)), many: howMany(run.kit, id) }));
  const sleeps = sleeping(fight);
  /** The run is over, one way or the other: what comes next is the page with the four roads. */
  const ended = !!battle.winner && !saved.run;
  const last = battle.blows.at(-1);
  const act = (a: ClientAction) => onAct(a);
  /** Whose cards you see, and that they don't know it. */
  const sees = (['hat', 'spyglass', 'keyhole'] as const).some((id) => run.kit.includes(id));
  const open = new Set(game.players.map((p) => p.id).filter((id) => id !== YOU_ID && !game.hidden?.[id]?.length));
  return (
    <>
    <BattleView
      key={fightId(run)}
      {...show}
      boss={boss} level={run.level === 'endless' ? 'challenge' : run.level} id={fightId(run)} game={game} drawn={fight.drawn} error={note} run={runSeen(fight, battle)}
      onAction={act} onNextRound={onDeal} onRules={onRules}
      road={{
        battle, from: Math.min(run.life, battle.max.you), ...(sees ? { open } : {}),
        see: (v) => roadView(v, game, run.kit, fight.spied),
        beside: {
          left: <Carried kit={run.kit} marks={marksOf(run.kit, battle, battle.winner ? null : sleeps, !battle.winner && run.kit.includes('jar') && sleeps !== 'jar' && fight.rounds.filter((x) => !x.undone).length % 2 === (game.phase === 'roundOver' ? 0 : 1))} leave={run.kit.filter(isPower)} onPin={hold('tip')} />,
          right: <Powers kit={run.kit} game={game} names={names} canUse={(id) => canUse(fight, id)} left={(id) => usesLeft(fight, id)}
            onUse={(id: KeepsakeId, choice: PowerChoice) => onAct({ type: 'power', id, ...choice })} onOpen={hold('ask')} />,
          ...(sleeps && !battle.winner ? { dealt: `${say(keepsake(sleeps).name)}: does nothing in this round.` } : {}),
        },
        tips: [
          { title: `The Road: ${boss.name}`, points: [boss.strategy, ...[harder(boss) ?? []].flat(), ...HOW] },
          ...(kit.length ? [{ title: 'What you carry', points: [], more: <ul className="carry-list">{kit.map((k) => <li key={k.id} className={`${k.kind} ${k.treasure ? 'treasure' : ''}`}><span className="tile"><Thing id={k.id} /></span><span><b>{say(k.name)}{k.many > 1 && ` ×${k.many}`}</b> <Says what={k} /></span></li>)}</ul> }] : []),
        ],
        ...(bet ? { stage: <Bet fight={bet} boss={boss} fall={fall} onToss={() => onAct({ type: 'coin' })} onClose={() => setBet(null)} /> } : {}),
        result: last ? <Result battle={battle} bite={biteOf(fight)} boss={boss} from={Math.min(run.life, battle.max.you)} saves={rescue(fight)} /> : null,
        ...(last ? { blow: blowOf(battle, boss, Math.min(run.life, battle.max.you)), did: <Did battle={battle} boss={boss} from={Math.min(run.life, battle.max.you)} /> } : {}),
        next: (
          <div className="row center road-next">
            {battle.can.includes('coin') && <button className="after-round" title={wordsOf(keepsake('coin'))} onClick={() => { play('select'); setBet(current); }}><Thing id="coin" /><span>Double or nothing: −{big(2 * last!.toYou)} or 0</span></button>}
            {battle.can.includes('hourglass') && <button className="after-round" title={wordsOf(keepsake('hourglass'))} onClick={() => { play('page'); onAct({ type: 'hourglass' }); }}><Thing id="hourglass" /><span>It never happened</span></button>}
            {battle.lastChance
              ? <button className={rescue(fight) ? '' : 'danger'} onClick={() => onAct({ type: 'take' })}>{{ feather: 'Let the feather burn', candle: 'Let a candle burn', none: 'Give up' }[rescue(fight) ?? 'none']}</button>
              : <button className="primary next-round-btn" autoFocus onClick={onDeal}>Next round</button>}
          </div>
        ),
      }}
      menu={{
        title: `The Road: ${boss.name}`,
        onNewGame: ended ? onGoOn : onAgain,
        again: ended ? { ...OVER, label: 'New run', message: null } : { ...OVER, message: <Ending score={battle.winner && saved.run ? saved.run : score} level={run.level} />, always: true },
        onMainMenu: onExit,
        ...(battle.winner ? {} : { leaveMessage: keptWords('run') }),
        onOpenChange: hold('menu'),
      }}
      note={battle.winner && <RunNote fight={fight} saved={saved} score={score} won={won} ended={ended} />}
      end={battle.winner && (
        <div className="row center">
          <button className="primary" autoFocus onClick={onGoOn}>{saved.run ? (treasureAt(saved.run.bosses) ? 'To the treasure' : 'Choose a keepsake') : 'New run'}</button>
          {ended && <ShareResult className="" text={roadText(score, run.level, run.kit, desktop ? null : linkFrom(location))} />}
          <button onClick={onBack}>{saved.run ? 'Stop for today' : 'Back to Solo'}</button>
        </div>
      )}
    />
    </>
  );
}

/** What the fight was worth (D-178), and at the end of a run how it stands beside your others, and what you have found behind it. */
function RunNote({ fight, saved, score, won, ended }: { fight: Fight; saved: Saved; score: Score; won: boolean; ended: boolean }) {
  const { run } = fight;
  const name = LEVEL_NAME[run.level];
  const best = saved.best[run.level];
  const same = best && best.bosses === score.bosses && best.points === score.points && best.damage === score.damage;
  const found = ended && won ? opened(run.open, saved) : null;
  return (
    <div className="run-note">
      {ended && <RunStars level={run.level} points={score.points} />}
      <p className="run-result">{saved.run ? <>So far: <b>{scoreText(score, run.level)}</b>. You go on with <b>{big(saved.run.life)}</b> life{saved.run.life > battleOf(fight).you && <> (+{big(saved.run.life - battleOf(fight).you)} for the win)</>}.</> : <>{won ? `You have walked the whole Road on ${name}` : 'Your road ends here'}: <b>{scoreText(score, run.level)}</b></>}
        {ended && best && <span className="muted">{same ? `Your best on ${name} so far.` : `Your best on ${name}: ${scoreText(best, run.level)}`}</span>}</p>
      <Worth points={pointsOf(fight)} />
      {found && (
        <div className="found" role="status">
          <p><b>Behind the end of this road you find three new keepsakes.</b> From now on they can turn up on every road.</p>
          <ul>{foundBehind(found).map((id) => <li key={id} className={keepsake(id).treasure ? 'treasure' : keepsake(id).kind}><span className="tile"><Thing id={id} /></span>{say(keepsake(id).name)}</li>)}</ul>
          {endlessOpen(saved) && <p className="found-endless"><b>And there is a fifth road, one without an end.</b></p>}
        </div>
      )}
    </div>
  );
}
/** The run is over: its stars, by its points alone (D-180), and what the next one takes. */
function RunStars({ level, points }: { level: RoadLevel; points: number }) {
  const n = roadStars(level, points);
  return <p className="run-stars"><Stars n={n} />{n < 3 && <span className="muted">{n ? 'The next star' : 'The first star'}: {big(STARS[level][n as 0 | 1 | 2]!)} points</span>}</p>;
}
/** "This fight: 183 points (boss 130, kept bids 30 …)" */
function Worth({ points: p }: { points: Points }) {
  const parts = [p.boss && `${p.boss} for the boss`, p.bids && `${p.bids} for kept bids`, p.life && `${p.life} for life left`, p.fast && `${p.fast} for a quick fight`, p.end && `${p.end} for the whole road`].filter(Boolean);
  return <p className="worth muted">This fight: <b>+{big(p.all)} points</b>. {parts.length > 1 || p.times > 1 ? `${parts.join(', ')}${p.times > 1 ? `, all ×${p.times}` : ''}.` : ''}</p>;
}

/** Double or Nothing, on its stage. */
function Bet({ fight, boss, fall, onToss, onClose }: { fight: Fight; boss: Boss; fall: 'double' | 'nothing' | null; onToss: () => void; onClose: () => void }) {
  const { hurt, ...after } = atStake(fight);
  return <CoinBet hurt={hurt} after={after} boss={boss.name} face={faceURL(bossCard(boss))} giveUp={battleOf(fight).lastChance} candle={!!rescue(fight)} fall={fall} onToss={onToss} onKeep={onClose} onDone={onClose} />;
}

/** What the last round did to both sides, and what your keepsakes had to do with it. */
function Result({ battle, bite, boss, from, saves }: { battle: RoadBattle; bite: ReturnType<typeof biteOf>; boss: Boss; from: number; /** What is left to burn. */ saves: 'feather' | 'candle' | null }) {
  const now = battle.blows.at(-1)!;
  const all = battle.blows.filter((b) => b.round === now.round);
  const first = all[0]!;
  const undone = now.after === 'undone';
  const coin = all.find((b) => b.after === 'double' || b.after === 'nothing');
  const { toBoss, toYou, mended, healed, deeds, fierce, own } = lastRound(battle, boss, from);
  return (
    <div className="road-result">
      <p className="battle-damage">
        <span><b className={`sum ${toBoss ? 'pos' : ''}`}>{toBoss ? `−${big(toBoss)}` : 0}</b> {boss.name}</span>
        <span><b className={toYou ? 'neg' : ''}>{toYou ? `−${big(toYou)}` : 0}</b> you</span>
        {mended > 0 && <span><b className="pos">+{mended}</b> life</span>}
        {healed > 0 && <span><b className="neg">+{healed}</b> drained by {boss.name}</span>}
        {!undone && first.rose && <span><b className="neg">{boss.name} rises again!</b></span>}
      </p>
      {!undone && <Why blows={first} boss={boss} fierce={fierce} bite={coin?.after === 'nothing' ? null : bite} />}
      {(undone || coin) && <p className="coin-says" role="status">{undone ? 'This round never happened.' : coin!.after === 'nothing' ? 'Nothing! The coin is on your side.' : 'Double. The coin has no heart.'}</p>}
      {battle.lastChance && <p className="last-chance" role="status">{saves ? `Your life has run out, but ${saves === 'feather' ? 'the feather' : 'a candle'} is left to burn.` : `That would be the end of your road. ${battle.can.length > 1 ? 'Two things are' : 'One thing is'} left to try.`}</p>}
      {deeds.length + own.length > 0 && <ul className="deeds" aria-label={deeds.length ? 'Your keepsakes' : 'What else counted'}><Deeds deeds={deeds} own={own} boss={boss} /></ul>}
    </div>
  );
}
/** Why its points cost you something else than the table below says. */
const bitten = (name: string, { points, counts, heads, further }: NonNullable<ReturnType<typeof biteOf>>): string =>
  `${heads > 1 ? 'A third of ' : ''}${name}${name.endsWith('s') ? "'" : "'s"} ${points} points ${heads > 1 ? 'counts' : 'count'} as ${counts}${further ? ' this far down the road' : ''}.`;
/** What the boss's own rules had to do with it. */
function Why({ blows: { bounced, stomped, asleep }, boss, fierce, bite }: { blows: RoadBlows; boss: Boss; fierce: boolean; bite: ReturnType<typeof biteOf> }) {
  const said = [
    bounced && `${bounced} of your damage bounced off.`, stomped && `${stomped} of its damage came from its steps.`, asleep && `${say(keepsake(asleep).name)} ${PACKS[chosenLook()]?.bosses?.[boss.id]?.slept ?? 'slept through this round'}.`,
    fierce && 'Every blow counted one and a half times, those of your keepsakes too.',
  ].filter(Boolean).join(' ');
  return said || bite ? <p className="road-why">{bite && bitten(boss.name, bite)}{said && <>{bite && ' '}<b>{(boss.rises ? boss.twists.at(-1) : boss.twists[0])!.title}:</b> {said}</>}</p> : null;
}
const did = ({ hit, times, hurt, heal, text }: Deed): ReactNode => (
  <>{hit ? <b className="pos">+{big(hit)}</b> : null}{times ? <b className="times">×{inShort(times)}</b> : null}{hurt ? <b className={hurt > 0 ? 'neg' : 'pos'}>{hurt > 0 ? `−${big(hurt)}` : `blocks ${big(-hurt)}`}</b> : null}{heal ? <b className="pos">+{heal} life</b> : null}{text ? <b>{text}</b> : null}</>
);
/** One line for each of them; what the boss itself did to your blow comes last. */
function Deeds({ deeds, own, boss }: { deeds: readonly Deed[]; own: readonly BossDid[]; boss: Boss }) {
  return (
    <>
      {deeds.map((d, i) => <li key={`${d.id} ${i}`} className={keepsake(d.id).kind} title={say(keepsake(d.id).name)}><span className="tile"><Thing id={d.id} label={say(keepsake(d.id).name)} /></span>{did(d)}</li>)}
      {own.map(({ what, hit, times }) => (
        <li key={what} className="own"><span className="tile"><img src={faceURL(bossCard(boss))} alt={boss.name} draggable={false} /></span>{times ? <b className="times">×{inShort(times)}</b> : <b className={hit! > 0 ? 'pos' : 'neg'}>{hit! > 0 ? `+${big(hit!)}` : `−${big(-hit!)}`}</b>} {OWN[what]}</li>
      ))}
    </>
  );
}
/** The last round for the stage before the results (blow.tsx): the numbers, and how the keepsakes look that fly there. */
export function blowOf(battle: RoadBattle, boss: Boss, from: number): RoundBlow {
  const { toBoss, toYou, deeds, own } = lastRound(battle, boss, from);
  return { base: battle.blows.at(-1)!.base ?? 0, parts: [...deeds.map((d) => ({ ...d, name: say(keepsake(d.id).name) })), ...bossParts(own)], total: toBoss, hurt: toYou };
}
const Did = ({ battle, boss, from }: { battle: RoadBattle; boss: Boss; from: number }) => { const { deeds, own } = lastRound(battle, boss, from); return <Deeds deeds={deeds} own={own} boss={boss} />; };

// ---- the pages between ------------------------------------------------------------------------
/** The way so far: the faces of those you have beaten, and how many are still to come. */
function Way({ run }: { run: Run }) {
  // Without an end: the fifteen you are walking through now.
  const lap = run.level === 'endless' ? Math.floor(run.bosses / LAP) : 0;
  const order = roadOrder(run.seed, run.level, lap);
  const first = lap * LAP;
  return (
    <ol className={`way n${order.length}`} start={first + 1} aria-label={`${LEVEL_NAME[run.level]}: ${bossesText(run.bosses, run.level)} beaten`}>
      {order.map((id: BossId, n) => {
        const i = first + n;
        const beaten = i < run.bosses;
        const b = dressed(bossById(id));
        return (
          <li key={id} className={`${beaten ? 'beaten' : i === run.bosses ? 'here' : ''} ${treasureAt(i + 1) && i + 1 < order.length ? 'guards' : ''}`}>
            {beaten || (i === run.bosses && !choosing(run)) ? <img src={faceURL(bossCard(bossById(id)))} alt={b.name} title={b.name} draggable={false} /> : <span aria-hidden="true">?</span>}
          </li>
        );
      })}
    </ol>
  );
}
function LifeLine({ run }: { run: Run }) {
  const max = lifeWith(run.kit, run.bosses);
  return (
    <p className="life-line">{run.level === 'endless' && <><span className="nth">Boss {run.bosses + 1}</span>{' '}</>}<b>{big(run.life)}</b> of {big(max)} life<span className="life-line-bar" aria-hidden="true"><span style={{ width: `${(100 * run.life) / max}%` }} /></span></p>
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

/** On somebody's first road the Jester walks along (D-158): a word when something is new, on the pages between the fights. */
function firstTime(run: Run): string | null {
  if (!run.bosses) return 'Your first road! Take one of these with you. It is yours until the road ends, and the three are different every time.';
  if (treasureAt(run.bosses)) return run.bosses === 3 ? 'The third boss guards a treasure. These three are rare, and stronger than anything you have found so far.' : null;
  if (offerOf(run).some((id) => run.kit.includes(id))) return 'One of these you have already! Take it again, and both of them count.';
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
  const max = lifeWith(run.kit, run.bosses);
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
          // With this one: what all of them do together.
          const have = howMany(run.kit, id);
          const k = keepsake(id, have + 1);
          return (
            <button key={id} data-id={id} className={`offer ${k.kind} ${k.treasure ? 'treasure' : ''}`} style={{ '--i': i } as CSSProperties} {...(i === 0 ? { ref: first } : {})} onClick={() => onTake(id)}>
              <InRoom what={k}>
                <span className="offer-kind">{KINDS[k.kind]}</span>
                {usesOf(k, have + 1) && <span className="uses">{usesOf(k, have + 1)}</span>}
                <Many n={have + 1} />
              </InRoom>
              <span className="offer-name">{say(k.name)}</span>
              <span className="offer-text">{have > 0 && <span className="again">With the {['', 'one', 'two', 'three', 'four', 'five'][have] ?? have} you have:</span>}<Says what={k} tale /></span>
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
