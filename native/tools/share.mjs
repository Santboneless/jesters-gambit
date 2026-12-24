// What the C# version takes from the web version as data, so that it is written only once:
//   node native/tools/share.mjs            the bosses → Engine/data/bosses.json
import { mkdirSync, writeFileSync } from 'node:fs';
import { BOSSES } from '../../packages/game-engine/src/boss.ts';

const at = (p) => new URL(p, import.meta.url);
mkdirSync(at('../Engine/data/'), { recursive: true });
writeFileSync(at('../Engine/data/bosses.json'), JSON.stringify(BOSSES, null, 1) + '\n');
console.log(`${BOSSES.length} bosses`);
