// The results of a fight (D-197): what the round did to both sides and why, in the story and on the Road; how a battle of the
// story ended; and the page of its rounds (key S). Nobody's points but yours: they decide nothing here. The numbers: fightsum.ts.
import type { ReactNode } from 'react';
import './fight.css';
import { inShort } from '@wizard/game-engine';
import type { Battle, Boss, RoundResult } from '@wizard/game-engine';
import { faceURL } from './art/cardart.ts';
import { big } from './numbers.ts';
import { bestRound, fightHistory, isFierce, keptBids, rulesDid, whyHurt } from './fightsum.ts';
import type { BossDid, FightNote, FightRound } from './fightsum.ts';
import { ownWords, roundBlow } from './roadsum.ts';
import { bossCard } from './story.ts';

const minus = (n: number) => (n ? `−${big(n)}` : '0');
const signed = (n: number) => (n > 0 ? `+${big(n)}` : n < 0 ? `−${big(-n)}` : '0');

/** What both sides lost, big: the boss's face with your blow, and yours. */
export function DamageRow({ boss, toBoss, toYou, mended = 0, healed = 0, rose = false }: { boss: Boss; toBoss: number; toYou: number; mended?: number; healed?: number; rose?: boolean }) {
  return (
    <p className="battle-damage">
      <span><b className={`sum ${toBoss ? 'pos' : ''}`}>{minus(toBoss)}</b> {boss.name}</span>
      <span><b className={`sum ${toYou ? 'neg' : ''}`}>{minus(toYou)}</b> you</span>
      {mended > 0 && <span><b className="pos">+{big(mended)}</b> life</span>}
      {healed > 0 && <span><b className="neg">+{big(healed)}</b> drained by {boss.name}</span>}
      {rose && <span><b className="neg">{boss.name} rises again!</b></span>}
    </p>
  );
}
/** Why it hurt you, and what the boss's own rules did. */
export function Why({ why, rules }: { why: readonly string[]; rules: ReturnType<typeof rulesDid> }) {
  return why.length || rules ? <p className="road-why">{why.join(' ')}{rules && <>{why.length > 0 && ' '}<b>{rules.title}:</b> {rules.text}</>}</p> : null;
}
/** What the boss itself did to your blow, one line for each. */
export function OwnDeeds({ own, boss }: { own: readonly BossDid[]; boss: Boss }) {
  return (
    <>
      {own.map(({ what, hit, times }) => (
        <li key={what} className="own"><span className="tile"><img src={faceURL(bossCard(boss))} alt={boss.name} draggable={false} /></span>{times ? <b className="times">×{inShort(times)}</b> : <b className={hit! > 0 ? 'pos' : 'neg'}>{signed(hit!)}</b>} {ownWords(what, boss)}</li>
      ))}
    </>
  );
}
/** What came to your own points: half of your partner's, and what the boss did itself. In the order of `roundBlow`. */
export function StoryDeeds({ boss, battle, result }: { boss: Boss; battle: Battle; result: RoundResult }) {
  const { mate, own } = roundBlow(boss, battle, result);
  return <><MateDeed boss={boss} hit={mate} /><OwnDeeds own={own} boss={boss} /></>;
}
/** Two against two: what your partner's points hit for. */
export const MateDeed = ({ boss, hit }: { boss: Boss; hit: number | undefined }) => (hit ? <li className="own"><b className="pos">+{big(hit)}</b> half of {boss.mate}'s</li> : null);

/** After a round of the story. */
export function StoryRound({ boss, battle, history }: { boss: Boss; battle: Battle; history: readonly RoundResult[] }) {
  const now = battle.blows.at(-1);
  const result = now && history.find((r) => r.round === now.round);
  if (!now || !result) return null;
  const { base, mate, own } = roundBlow(boss, battle, result);
  return (
    <div className="road-result">
      <DamageRow boss={boss} toBoss={now.toBoss} toYou={now.toYou} healed={now.healed} rose={now.rose ?? false} />
      <Why why={whyHurt(boss, result)} rules={rulesDid(boss, now, isFierce(boss, battle.blows.slice(0, -1), now.round))} />
      {(!!boss.mate && base + mate > 0 || own.length > 0) && <ul className="deeds" aria-label={boss.mate ? 'What counted' : 'What else counted'}>{boss.mate && base > 0 && <li><b className="pos">+{big(base)}</b> half of your points</li>}<StoryDeeds boss={boss} battle={battle} result={result} /></ul>}
    </div>
  );
}

/** "Your best: 60 damage in round 4. You kept 5 of 8 bids." */
export function BestRound({ rounds }: { rounds: readonly FightRound[] }) {
  const best = bestRound(rounds);
  return <>{best && <>Your best blow: <b>{big(best.toBoss)}</b> in round {best.round}. </>}You kept <b>{keptBids(rounds)}</b> of {rounds.length} {rounds.length === 1 ? 'bid' : 'bids'}.</>;
}
/** The end of a battle of the story: what is left, and what you did best. The last round stands below it. */
export function StoryEnd({ boss, battle, history }: { boss: Boss; battle: Battle; history: readonly RoundResult[] }) {
  const won = battle.winner === 'you';
  const rounds = fightHistory(battle, history);
  const n = `${rounds.length} ${rounds.length === 1 ? 'round' : 'rounds'}`;
  return (
    <p className="fight-end">{won ? <>After {n} you have <b>{battle.you}</b> of {battle.max.you} life left.</> : <>After {n} {boss.name} had <b>{battle.boss}</b> of {battle.max.boss} life left.</>} <BestRound rounds={rounds} /></p>
  );
}
/** Above what the last round did, at the end of a fight, where the sign says who won. */
export const LastRound = ({ result, children }: { result: { sub: string } | null; children: ReactNode }) => <div className="last-round"><p className="last-round-head"><b>The last round:</b> {result?.sub}</p>{children}</div>;

const NOTE: Record<FightNote, (boss: string) => string> = {
  rose: (boss) => `${boss} rose again.`, undone: () => 'This round never happened.', double: () => 'The coin said double.', nothing: () => 'The coin said nothing.',
  feather: () => 'The feather burnt, and you went on.', candle: () => 'A candle burnt, and you went on.',
};
/** The fight so far, round by round, from the lives it began with to those that are left. */
export function FightSheet({ boss, rounds, from, max }: { boss: Boss; rounds: readonly FightRound[]; from: number; max: number }) {
  return (
    <section className="sheet-wrap" id="score-sheet" aria-label="The fight so far">
      <div className="sheet-box" tabIndex={-1} ref={(e) => { if (e) e.scrollTop = e.scrollHeight; }}>
        <table className="sheet fight-sheet">
          <thead>
            <tr><th scope="col" rowSpan={2}>Round</th><th scope="colgroup" colSpan={5}>You</th><th scope="colgroup" colSpan={2} className="his">{boss.name}</th></tr>
            <tr><th scope="col">Bid</th><th scope="col">Won</th><th scope="col">Points</th><th scope="col">Damage</th><th scope="col">Life</th><th scope="col" className="his">Damage</th><th scope="col">Life</th></tr>
          </thead>
          <tbody>
            <tr className="start"><th scope="row">Start</th><td /><td /><td /><td /><td><b>{big(from)}</b></td><td className="his" /><td><b>{big(max)}</b></td></tr>
            {rounds.map((r, i) => (
              <tr key={r.round} data-round={r.round} className={`${i === rounds.length - 1 ? 'latest' : ''} ${r.notes.includes('undone') ? 'undone' : ''}`}>
                <th scope="row">{r.round}{r.notes.map((note) => <small key={note}>{NOTE[note](boss.name)}</small>)}</th>
                <td>{r.bid}</td><td>{r.won}</td><td className={r.points < 0 ? 'neg' : 'pos'}>{signed(r.points)}</td>
                <td><span className={r.toYou ? 'neg' : 'none'}>{minus(r.toYou)}</span>{r.mended > 0 && <> <span className="pos">+{big(r.mended)}</span></>}</td><td><b>{big(r.you)}</b></td>
                <td className="his"><span className={r.toBoss ? 'pos' : 'none'}>{minus(r.toBoss)}</span>{r.healed > 0 && <> <span className="neg">+{big(r.healed)}</span></>}</td><td><b>{big(r.boss)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
