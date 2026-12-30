// The achievements and what they bring, for the C# version, so that words and drawings are written only once:
//   node native/tools/badges.mjs    their list (achievements.ts), the additional modes, the card backs and tablecloths (coverlist.ts), the easter eggs (eggs.ts) → Engine/data/honours.json
//                                   the signs (art/signs.ts) and the backs (art/covers.ts), as letters with their colours, the metals of the coin and the
//                                   frames of your plate (covers.ts) → Game/data/honours.bin
// Both come out the same every time. After a change of any of these: this script, and commit what it writes.
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { ACHIEVEMENTS, EXTRA_MODES, FOUND, HONOUR_GROUPS, MAGIC_WORD } from '../../packages/game-engine/src/index.ts';
import { PALETTE } from '../../apps/web/src/art/data.ts';
import { SIGNS } from '../../apps/web/src/art/signs.ts';
import { BACK_ART } from '../../apps/web/src/art/covers.ts';
import { COVERS } from '../../apps/web/src/coverlist.ts';
import { COINS, FRAMES } from '../../apps/web/src/covers.ts';
import { EGGS } from '../../apps/web/src/eggs.ts';

const at = (p) => new URL(p, import.meta.url);
const lines = (list) => `[\n${list.map((x) => `  ${JSON.stringify(x)}`).join(',\n')}\n ]`;
writeFileSync(at('../Engine/data/honours.json'), `{\n "groups": ${JSON.stringify(HONOUR_GROUPS)},\n "achievements": ${lines(ACHIEVEMENTS)},\n "modes": ${JSON.stringify(EXTRA_MODES)},\n "covers": ${lines(COVERS)},\n "word": ${JSON.stringify(MAGIC_WORD)},\n "eggs": ${lines(FOUND.map((id) => ({ id, ...EGGS[id] })))}\n}\n`);

for (const a of ACHIEVEMENTS) if (!SIGNS[a.id]) throw new Error(`no sign for ${a.id}`);
for (const c of COVERS) if (c.kind === 'back' && !BACK_ART[c.id]) throw new Error(`no drawing for the card back ${c.id}`);
/** The little green tick beside those that are yours stands in the page itself. */
const tick = /const TICK: Grid = (\[[^\]]*\]);/.exec(readFileSync(at('../../apps/web/src/achievementspage.tsx'), 'utf8'))?.[1];
if (!tick) throw new Error('the tick is no longer in achievementspage.tsx');
const grid = (rows) => { if (rows.some((r) => r.length !== rows[0].length)) throw new Error('rows of different lengths'); return rows.join('\n'); };
const art = {
  palette: PALETTE, tick: grid(JSON.parse(tick.replaceAll("'", '"'))),
  signs: Object.fromEntries(Object.entries(SIGNS).map(([id, rows]) => [id, grid(rows)])),
  backs: Object.fromEntries(Object.entries(BACK_ART).map(([id, b]) => [id, { colours: b.colours, rows: grid(b.rows) }])),
  coins: Object.fromEntries(COINS.map((c) => [c.id, c.art])), frames: Object.fromEntries(FRAMES.map((c) => [c.id, [c.art.light, c.art.main, c.art.dark]])),
};
writeFileSync(at('../Game/data/honours.bin'), deflateSync(JSON.stringify(art), { level: 9 }));
console.log(`${ACHIEVEMENTS.length} achievements, ${Object.keys(SIGNS).length} signs, ${Object.keys(BACK_ART).length} card backs`);
