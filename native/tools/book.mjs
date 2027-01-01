// The story book (D-205) as the browser version has it, for the C# version to compare (Tests/BookTests.cs): where its parts lie in
// windows of every size, what is in the air of its pictures at some moments, and what is left of an old story (D-206).
import { BOSSES, createRng } from '../../packages/game-engine/src/index.ts';
import { MANY, bookLayout, breath, glow, mote } from '../../apps/web/src/bookplan.ts';

export async function bookLines() {
  const lines = [];
  const rng = createRng(205);
  const sizes = [[1920, 1080], [2560, 1440], [3840, 2160], [1366, 768], [1366, 625], [1024, 768], [800, 500], [844, 390], [667, 331], [390, 844], [320, 568], [768, 1024], ...Array.from({ length: 60 }, () => [320 + Math.floor(rng() * 3000), 320 + Math.floor(rng() * 1500)])];
  const cells = ({ x, y, w, h }) => `${x},${y},${w},${h}`;
  for (const [w, h] of sizes) {
    const L = bookLayout(w, h, 1);
    lines.push(`Q layout ${w} ${h} ${L.z} ${L.tall ? 1 : 0} ${L.W} ${L.H} ${[L.cover, L.left, L.right, L.pic, L.words].map(cells).join(' ')}`);
  }
  for (const kind of Object.keys(MANY)) for (let i = 0; i < MANY[kind]; i++) for (const t of [0, 2, 7.3, 61.9]) {
    const m = mote(kind, i, t);
    lines.push(`Q mote ${kind} ${i} ${t} ${m.x} ${m.y} ${m.w} ${m.h} ${Math.round(m.a * 1000)} ${m.c} ${m.near ? 1 : 0}`);
  }
  for (let i = 0; i < 5; i++) for (const t of [0, 0.7, 3.1, 44]) lines.push(`Q light ${i} ${t} ${Math.round(glow(i, t) * 1000)} ${breath(i, t)}`);

  // The story begins anew: what of the old saves is still there afterwards, and what the player still has.
  const { beginAnew, everBeaten, hadOldStory, loadProgress } = await import('../../apps/web/src/story.ts');
  const store = globalThis.localStorage;
  const keys = ['jg-bosses', 'jg-tale', 'jg-battle', 'jg-wizard-seen', 'jg-boss-met', 'jg-story', 'jg-story-anew', 'jg-story-old', 'jg-road', 'jg-stats', 'jg-boss-level'];
  const was = keys.map((k) => store.getItem(k));
  const put = (all) => { for (const k of keys) if (all[k] === undefined || all[k] === null) store.removeItem(k); else store.setItem(k, all[k]); };
  const ids = BOSSES.map((b) => b.id);
  const some = (n) => Object.fromEntries(ids.filter(() => rng() < n).map((id) => [id, { stars: rng() < 0.3 ? Math.floor(rng() * 4) : { easy: Math.floor(rng() * 2), hard: Math.floor(rng() * 2) }, losses: 1 }]));
  const saves = [
    {}, { 'jg-bosses': '{}' }, { 'jg-bosses': '{' }, { 'jg-bosses': '[]' }, { 'jg-bosses': '{"goblin":null}' }, { 'jg-bosses': '{"goblin":{}}' }, { 'jg-bosses': '{"nobody":{"stars":3}}' }, { 'jg-battle': '{}' },
    { 'jg-bosses': '{"witch":{"stars":2}}', 'jg-story-anew': '1' }, { 'jg-story-anew': '1', 'jg-story-old': '{"beaten":["witch",4,"nobody"]}' }, { 'jg-story-anew': '1', 'jg-story-old': '{"beaten":7}' }, { 'jg-story-anew': '1', 'jg-story-old': '[' },
    ...Array.from({ length: 40 }, () => ({ 'jg-bosses': JSON.stringify(some(0.5)), 'jg-tale': '{"told":["begin"]}', 'jg-wizard-seen': '1', 'jg-boss-met': 'goblin witch', 'jg-road': '{"run":null}', 'jg-stats': '{"row":4}', 'jg-boss-level': 'hard', ...(rng() < 0.4 ? { 'jg-story': JSON.stringify(some(0.2)) } : {}) })),
  ];
  for (const save of saves) {
    put(save);
    const seen = () => `${hadOldStory()} ${[...everBeaten()].join()} ${Object.keys(loadProgress()).length}`;
    const before = seen();
    beginAnew();
    lines.push(`Q anew ${JSON.stringify({ save, before, after: seen(), left: Object.fromEntries(keys.map((k) => [k, store.getItem(k)]).filter(([, v]) => v !== null)) })}`);
  }
  put(Object.fromEntries(keys.map((k, i) => [k, was[i]])));
  return lines;
}
