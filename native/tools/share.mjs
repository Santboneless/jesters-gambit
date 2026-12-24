// What the C# version takes from the web version as data, so that it is written only once:
//   node native/tools/share.mjs            the bosses → Engine/data/bosses.json, who plays them in the other themes → costumes.json
import { mkdirSync, writeFileSync } from 'node:fs';
import { BOSSES } from '../../packages/game-engine/src/boss.ts';
import * as clockwork from '../../apps/web/src/themes/clockwork/bosses.ts';

const at = (p) => new URL(p, import.meta.url);
mkdirSync(at('../Engine/data/'), { recursive: true });
writeFileSync(at('../Engine/data/bosses.json'), JSON.stringify(BOSSES, null, 1) + '\n');
const costumes = { clockwork: { story: clockwork.STORY, bosses: clockwork.BOSSES } };
writeFileSync(at('../Engine/data/costumes.json'), JSON.stringify(costumes, null, 1) + '\n');
console.log(`${BOSSES.length} bosses, also in ${Object.keys(costumes).join(', ')}`);
