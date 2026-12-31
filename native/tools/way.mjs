// How far the story is, as the browser version (story.ts, tales.ts) finds it, for the C# version to compare (Tests/JourneyTests.cs):
// saves from every time, whole and damaged, and then some battles won and lost, and bosses passed by.
import { BOSSES, DIFFICULTIES, bossById, createRng } from '../../packages/game-engine/src/index.ts';

const box = new Map();
globalThis.localStorage ??= { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => void box.set(k, String(v)), removeItem: (k) => void box.delete(k) };

export async function wayLines({ hash }) {
  // Only now: it looks for the place where things are kept when it is loaded.
  const { helpFor, isOpen, isPassed, listed, loadProgress, nextStop, passBy, record } = await import('../../apps/web/src/story.ts');
  const { due, soFar, toTell, told } = await import('../../apps/web/src/tales.ts');
  const get = (k) => globalThis.localStorage.getItem(k);
  const put = (k, v) => (v === null ? globalThis.localStorage.removeItem(k) : globalThis.localStorage.setItem(k, v));
  const kept = [get('jg-story'), get('jg-story-tale')];
  const ids = BOSSES.map((b) => b.id);
  const old = ['goblin', 'witch', 'crusader', 'basilisk', 'hydra', 'sphinx', 'dragon', 'lich', 'jester'];
  /** Everything a page shows of it. */
  const seen = () => {
    const p = loadProgress();
    const help = (b, d) => { const h = helpFor(p, b, d); return !h ? '-' : 'easier' in h ? h.easier : h.on.id; };
    return [
      BOSSES.map((b) => { const r = p[b.id]; return `${isOpen(p, b) ? 'o' : '.'}${isPassed(p, b) ? 'p' : '.'}${DIFFICULTIES.map((d) => r?.stars[d] ?? 0).join('')} ${r?.losses ?? 0} ${r?.row ?? 0} ${(r?.tried ?? []).join('+')}`; }).join(),
      listed(p).length, nextStop(p)?.id ?? '-', BOSSES.map((b) => nextStop(p, b)?.id ?? '-').join(), BOSSES.map((b) => DIFFICULTIES.map((d) => help(b, d)).join('/')).join(),
      toTell()?.what ?? '-', (toTell()?.pages ?? []).map((x) => x.id + x.title + x.text + x.place).join(), soFar(p, listed(p)).map((x) => x.id + x.title + x.place + x.pages.map((y) => y.id + y.text).join()).join(),
    ].join('|');
  };
  const lines = [];
  const rng = createRng(195);
  const any = (n) => Math.floor(rng() * n);
  const one = (list) => list[any(list.length)];
  const junk = [null, 'x', '', -3, 1.5, 1e9, [], ['easy', 4, 'easy'], {}, true, false];
  for (let i = 0; i < 400; i++) {
    const kind = i % 4;
    const saved = {};
    if (kind === 1) for (const id of old.slice(0, any(10))) saved[id] = rng() < 0.25 ? { stars: any(3), losses: any(5) } : { stars: Object.fromEntries(DIFFICULTIES.filter(() => rng() < 0.6).map((d) => [d, any(4)])), losses: any(5) };
    if (kind > 1) for (const id of ids.slice(0, any(18))) saved[id] = { stars: Object.fromEntries(DIFFICULTIES.map((d) => [d, any(3)])), losses: any(9), row: any(8), tried: DIFFICULTIES.filter(() => rng() < 0.3), ...(rng() < 0.15 ? { passed: true } : {}), ...(rng() < 0.05 ? { before: one(['beaten', 'lost']) } : {}) };
    if (kind === 3) {
      saved.vampire = { stars: { hard: 1 }, mood: 'dark' };
      for (let k = 0; k < 4; k++) { const b = saved[one(ids)]; if (b) b[one(['stars', 'losses', 'row', 'tried', 'passed', 'before', 'mood'])] = one(junk); }
      if (rng() < 0.1) saved[one(ids)] = one(junk);
    }
    const [raw, tale] = [i === 3 ? '{' : i === 7 ? '[]' : i === 11 ? 'null' : i ? JSON.stringify(saved) : null, one([null, null, '{"told":["begin"],"due":[]}', '{"told":["begin","by",7],"due":["dragon"],"voice":1}', '{"told":5}', '['])];
    put('jg-story', raw);
    put('jg-story-tale', tale);
    const steps = [];
    const looks = [hash(seen())];
    const b = one(ids);
    for (let n = any(12); n > 0; n--) {
      const id = rng() < 0.7 ? b : one(ids);
      const step = rng() < 0.12 ? ['by', id] : rng() < 0.15 ? ['told', rng() < 0.4 ? 'begin' : id] : rng() < 0.1 ? ['due', rng() < 0.4 ? 'by' : id] : [id, one(rng() < 0.6 ? ['easy'] : DIFFICULTIES), rng() < 0.8 ? 0 : 1 + any(3)];
      if (step[0] === 'by') passBy(step[1]);
      else if (step[0] === 'told') told(step[1]);
      else if (step[0] === 'due') due(step[1]);
      else record(...step);
      steps.push(step.join(' '));
      looks.push(hash(seen()));
    }
    lines.push(`T ${JSON.stringify({ raw, tale, steps, looks, ...(i % 40 ? {} : { shown: seen() }) })}`);
  }
  put('jg-story', kept[0]);
  put('jg-story-tale', kept[1]);
  if (!bossById(ids[0])) throw new Error('nobody on the way');
  return lines;
}
