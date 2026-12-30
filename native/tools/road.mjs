// The Road (D-157, D-162) for parity.mjs: whole runs of the browser version on all five roads, with a player who takes any
// keepsake and uses it whenever it can be used. Tests/RoadTests.cs plays them again in C#, works out every bot's move, every
// offer, every blow and what is saved by itself, and has to get the same everywhere.
import { DIFFICULTIES, FIFTEEN, nothingYet, noStats, witness, KEEPSAKE_IDS, ROAD_FOLK, ROAD_LEVELS, chooseBotMove, createRng, createRoadFight, battlePlayers, currentPlayerId, cardsPlayedThisRound, deckSuits, getPlayerView, isCrown, keepsake, mostOf, roadBoss, roadBossId, roadOffer, roadView, roundSeed } from '../../packages/game-engine/src/index.ts';
import { NOTHING, atStake, battleOf, bossOf, canUse, choose, choosing, giveUp, lengthOf, nextStep, offerOf, openFight, readRuns, runSeen, scoreOf, sleeping, startRun, usesLeft, withFight, yourMove } from '../../apps/web/src/road.ts';

import { ON_THE_ROAD } from './honours.mjs';

const YOU = 'you';
const base64 = (text) => Buffer.from(text, 'utf8').toString('base64');
/** What is saved, always with its parts in the same order; Runs.Text() writes the same. */
function text(saved) {
  const pick = (o, names) => (o ? Object.fromEntries(names.filter((n) => o[n] !== undefined && o[n] !== null).map((n) => [n, o[n]])) : null);
  const move = ({ at, move: m }) => ({ at, move: { ...pick(m, ['type', 'id', 'bid']), ...(m.sideBet ? { sideBet: pick(m.sideBet, ['target', 'tricks']) } : {}), ...pick(m, ['target', 'cardId', 'delta', 'suit', 'side']) } });
  const end = (e) => pick(e, ['bosses', 'points', 'damage', 'began', 'level']);
  const r = saved.run;
  return JSON.stringify({
    run: r && { ...pick(r, ['began', 'level', 'seed', 'bosses', 'points', 'damage', 'open', 'folk', 'kit', 'picked', 'life', 'beads', 'burnt']), moves: r.moves.map(move), steps: r.steps },
    best: Object.fromEntries(ROAD_LEVELS.filter((d) => saved.best[d]).map((d) => [d, pick(saved.best[d], ['bosses', 'points', 'damage'])])), last: end(saved.last), top: saved.top.map(end),
  });
}
/** Everything about a fight that somebody could notice. */
export function whole(f, describe) {
  const b = battleOf(f);
  const v = roadView(getPlayerView(f.game, YOU), f.game, f.run.kit, f.spied);
  const deed = (d) => `${d.id}:${d.hit ?? 0}:${d.hurt ?? 0}:${d.heal ?? 0}:${d.times ?? 0}`;
  return [
    describe(f.game, null), b.you, b.boss, b.max.you, b.max.boss, b.winner === null ? '-' : b.winner === 'you' ? 1 : 0, b.draw ? 1 : 0, b.risen ? 1 : 0, b.beads, b.burnt, b.ashes, b.can.length, b.lastChance ? 1 : 0,
    b.blows.map((x) => [x.round, x.base ?? 0, x.mate ?? 0, x.slip ?? 0, x.shamed ?? 0, x.toBoss, x.toYou, x.healed, x.mended, x.you, x.boss, x.bounced ?? 0, x.stomped ?? 0, x.asleep ?? '-', x.rose ? 1 : 0, x.after ?? '-', x.deeds.map(deed).join(' ')].join(',')).join(';'),
    sleeping(f) ?? '-', f.game.players.map((p) => (v.othersHidden[p.id] ?? []).map((c) => c.id).join(' ')).join('/'), [...new Set(f.run.kit)].map((id) => `${id}${usesLeft(f, id)}${canUse(f, id) ? '+' : ''}`).join(' '), f.run.steps, scoreOf(f).damage, scoreOf(f).points,
  ].join('|');
}

/** Lines for games.txt: `R` a whole run, `K` a saved text and what is read of it, `O` who stands where and what there is to choose. */
export function* roadLines({ describe, hash, moveCode }, runs = 100) {
  const seen = { demon: 0, king: 0, siren: 0, power: 0, coin: 0, hourglass: 0, take: 0, walked: 0, crown: 0 };
  const texts = [];
  const earned = new Set();
  for (let n = 0; n < runs; n++) {
    const dice = createRng(roundSeed(157, n));
    const any = (list) => list[Math.floor(dice() * list.length)];
    const level = ROAD_LEVELS[n % 5];
    let saved = { ...NOTHING };
    const seed = Math.floor(dice() * 4294967296);
    saved = { ...saved, run: { ...startRun(saved, 1000 + n, seed, level), open: n % 2 ? DIFFICULTIES : [] } };
    // Half of them began before Dax and King Ralf came to the long roads (D-201).
    if (n % 10 < 5) delete saved.run.folk;
    // What the achievements see of it (D-199): each run on its own, with nothing saved before it.
    let proof = nothingYet();
    const past = { stats: noStats(), story: {}, streak: { now: 0, best: 0 }, days: [] };
    const words = ['R', n, seed];
    // Now and then somebody, on the easy road and with a full bag, wants nothing that protects them.
    const bare = (id) => n % 15 !== 5 || keepsake(id).kind !== 'shield';
    // Every third player begins with a full bag, or most of the road would never be seen.
    if (n % 3 !== 0) {
      const kit = [];
      const many = n % 3 === 1 ? 8 : 20;
      while (kit.length < many) { const id = any(KEEPSAKE_IDS); if (bare(id) && kit.filter((k) => k === id).length < mostOf(id, level)) kit.push(id); }
      saved.run = { ...saved.run, kit, life: 150 + 40 * kit.filter((k) => k === 'heart').length };
      words.push(`+${kit.join(',')}`);
    } else words.push('+');
    // Without an end: from somewhere on the way, and after four bosses it is enough.
    const from = level === 'endless' ? 6 + n : 0;
    if (from) saved.run = { ...saved.run, bosses: from, picked: from };
    while (saved.run) {
      if (from && saved.run.bosses >= from + 4) { saved = giveUp(saved); words.push('.', hash(text(saved))); break; }
      while (choosing(saved.run)) {
        const offer = offerOf(saved.run);
        const liked = offer.filter(bare);
        const what = dice() < 0.1 || !liked.length ? 'rest' : any(liked);
        words.push(hash(offer.join()), what);
        saved = { ...saved, run: choose(saved.run, what) };
      }
      const boss = bossOf(saved.run);
      words.push(hash([boss.id, boss.life.you, boss.life.boss, boss.might ?? 1, boss.fierceFrom ?? '-', boss.twists.map((t) => t.text).join()].join('|')));
      if (boss.id !== 'siren' ? boss.id in seen : !boss.lulls) seen[boss.id]++;
      let f = openFight(saved.run, 'Ana');
      for (;;) {
        words.push(hash(whole(f, describe)));
        const b = battleOf(f);
        saved = withFight(saved, f);
        if (b.winner) {
          proof = witness(proof, { id: `r${n}`, against: 'bosses', view: getPlayerView(f.game, YOU), battle: { boss: boss.id, level: level === 'endless' ? 'challenge' : level, stars: b.winner === 'you' ? 1 : 0, fight: b, run: runSeen(f, b) } }, past);
          for (const id of Object.keys(proof.have)) earned.add(id);
          words.push(hash(JSON.stringify(proof)));
          break;
        }
        if (f.run.steps && dice() < 0.02) texts.push(text(saved));
        // After a round: the coin and the hourglass, sometimes.
        const mine = [];
        if (b.lastChance && dice() < 0.25) mine.push({ type: 'take' });
        else if (b.can.includes('coin') && (b.lastChance || dice() < 0.6)) { const s = atStake(f); words.push(`!${s.hurt},${s.nothing},${s.keep},${s.double}`); mine.push({ type: 'coin' }); } else if (b.can.includes('hourglass') && (b.lastChance || dice() < 0.3)) mine.push({ type: 'hourglass' });
        const id = currentPlayerId(f.game);
        if (!mine.length && id === YOU && (!b.draw || f.drawn)) {
          const powers = [...new Set(f.run.kit)].filter((k) => keepsake(k).use && canUse(f, k));
          if (powers.length && dice() < 0.5) {
            const k = any(powers);
            const { needs } = keepsake(k);
            const others = f.game.players.map((p) => p.id).filter((p) => p !== YOU);
            const cards = f.game.hands[YOU].filter((c) => !isCrown(c));
            const choice = needs === 'player' ? { target: any(others) } : needs === 'card' ? { cardId: any(cards)?.id ?? 'none' } : needs === 'suit' ? { suit: any(deckSuits(f.game.config.deck)) } : needs ? { delta: any([1, -1]) } : {};
            mine.push({ type: 'power', id: k, ...choice });
          }
          mine.push(chooseBotMove(getPlayerView(f.game, YOU), 'hard', { seen: cardsPlayedThisRound(f.game), rng: dice }));
        }
        if (!mine.length) {
          const next = nextStep(f);
          if (!next) throw new Error(`the run ${n} stands still`);
          words.push('-');
          f = next;
          continue;
        }
        for (const m of mine) {
          const r = yourMove(f, m);
          if (!r.ok) { if (m.type !== 'power') throw new Error(`${r.error.message} in run ${n}`); words.push(`x${base64(JSON.stringify(m))}`); continue; }
          if (m.type in seen) seen[m.type]++;
          if (m.cardId === 'crown') seen.crown++;
          words.push(['power', 'coin', 'hourglass', 'take'].includes(m.type) ? `u${base64(JSON.stringify(m))}` : moveCode(f.game, m));
          f = r.fight;
          break;
        }
      }
      words.push(hash(text(saved)));
    }
    if (saved.last.bosses === lengthOf(level)) seen.walked++;
    yield words.join(' ');
  }
  const never = ON_THE_ROAD.filter((id) => !earned.has(id));
  if (never.length) throw new Error(`achievements of the Road that no run has brought: ${never.join(', ')}`);
  if (Object.values(seen).some((n) => !n)) throw new Error(`not everything was seen: ${JSON.stringify(seen)}`);

  for (let seed = 0; seed < 200; seed++) for (const [i, level] of ROAD_LEVELS.entries()) {
    const dice = createRng(roundSeed(162, seed));
    const kit = Array.from({ length: seed % 12 }, () => KEEPSAKE_IDS[Math.floor(dice() * KEEPSAKE_IDS.length)]);
    const open = [[], ['easy'], DIFFICULTIES][seed % 3];
    // Without an end: as far as the numbers go.
    const places = level === 'endless' ? Array.from({ length: 60 }, (_, k) => k * (1 + (seed % 8))) : Array.from({ length: lengthOf(level) }, (_, k) => k);
    const all = (folk) => hash(places.map((k) => { const id = roadBossId(seed, level, k, folk); const b = roadBoss(id, k, kit, level, folk); return `${id}/${b.life.you}/${b.life.boss}/${b.might ?? 1}/${roadOffer(seed, k, kit, level, open).join()}`; }).join());
    yield ['O', seed, i, kit.join() || '-', all(ROAD_FOLK.length), all(FIFTEEN)].join(' ');
  }
  // Every boss with its first cards, whether or not it was met in a run.
  for (const id of ROAD_FOLK) for (const level of ['medium', 'challenge']) for (const kit of [[], ['chair', 'crown']]) {
    const boss = roadBoss(id, 2, kit, level);
    yield ['P', id, level, kit.join() || '-', hash(describe(createRoadFight(boss, battlePlayers(boss, 'Ana'), 77, kit), null))].join(' ');
  }

  // Saved texts, whole and damaged, and those of the time before there were four roads.
  const one = texts.find((t) => JSON.parse(t).run.moves.length > 6);
  const { run, best, last } = JSON.parse(one);
  const say = (more) => JSON.stringify({ run: { ...run, ...more }, best, last });
  const { level: _, ...older } = run;
  const bad = [
    say({ bosses: 99 }), say({ bosses: -1 }), say({ damage: 'x' }), say({ began: null }), say({ seed: 1.5 }), say({ level: 'nightmare' }), say({ kit: ['stone', 'nothing', 3, 'lid', 'lid', ...Array(9).fill('stone')] }), say({ kit: 'stone' }), say({ life: 99999 }), say({ life: 0 }), say({ life: '?' }),
    say({ beads: -2 }), say({ open: ['hard', 'easy', 7, 'endless'] }), say({ open: 'easy' }), say({ folk: undefined }), say({ folk: 15 }), say({ folk: 16 }), say({ folk: 99 }), say({ folk: -1 }), say({ folk: 'x' }), say({ points: 'x' }), say({ level: 'endless', bosses: 47, kit: Array(30).fill('stone').concat(Array(9).fill('star')), picked: 48 }),
    JSON.stringify({ top: [7, null, { bosses: 1 }, ...[3, 9, 1, 12, 5, 5, 8, 2, 30, 4, 11, 6].map((n) => ({ bosses: n % 5, points: n * 10, damage: n, began: 50 - n, level: n % 2 ? 'hard' : 'endless' })), { bosses: 1, points: 999, damage: 1, began: 3, level: 'backwards' }] }), say({ burnt: true }), say({ burnt: 5 }), say({ picked: 50 }), say({ picked: null }), say({ steps: -1 }), say({ moves: null }), say({ moves: [{ at: 0 }] }), say({ moves: [...run.moves.slice(0, 3), { at: 'x', move: { type: 'bid' } }, ...run.moves.slice(3)] }), say({ moves: [...run.moves, ...run.moves] }),
    ...['nonsense', 'power', 'coin', 'take', 'play', 'bid', 'callCoin', 'adjustBid', 'skipAdjust'].map((type) => say({ moves: run.moves.map((m, i) => (i === 2 ? { at: m.at, move: { type } } : m)) })),
    JSON.stringify({ run: older, best: { bosses: 4, damage: 99 }, last: { bosses: 4, damage: 99, began: 5 } }), JSON.stringify({ run: { ...older, bosses: 9 } }), JSON.stringify({ run: { ...older, bosses: 10 } }),
    JSON.stringify({ best: { easy: { bosses: 9, damage: 1 }, hard: { bosses: 'x' }, medium: null } }), JSON.stringify({ last: { bosses: 1, damage: 2 } }), '', '{', 'null', '7', '[]', '"x"', '{"run":[]}', '{"run":{"began":1,"seed":2,"bosses":0,"damage":0}}',
  ];
  for (const raw of [...texts.slice(0, 40), ...bad]) {
    const saved = readRuns(raw);
    const f = saved.run && bossOf(saved.run) ? openFight(saved.run, 'Ana') : null;
    yield ['K', base64(raw), hash(text(saved)), f ? hash(whole(f, describe)) : '-'].join(' ');
  }
}
