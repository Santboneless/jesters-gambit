// What runs when (D-135), as a table. `npm test` runs it.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { choose } from './choose.mjs';

const root = new URL('../../', import.meta.url);
const NOTHING = '', QUICK = 'quick', BROWSER = 'quick browser', COMPARE = 'quick compare', BOTH = 'quick browser compare', EVERYTHING = 'quick browser compare everything';
const on = (change) => { const chosen = choose({ base: 'staging', head: 'fix-1', ...change }); return Object.keys(chosen).filter((name) => chosen[name]).join(' '); };

for (const [files, expected] of [
  ['docs/ROADMAP.md AGENTS.md .github/ISSUE_TEMPLATE/bug.md .github/pull_request_template.md docs/planning/plan.docx', NOTHING],
  ['apps/web/src/table.tsx', BROWSER],
  ['apps/web/src/table.tsx docs/ROADMAP.md', BROWSER],
  ['apps/web/public/sounds/CREDITS.md', BROWSER],
  ['apps/web/src/rules.tsx', BOTH],
  ['apps/server/src/server.ts', BOTH],
  ['apps/server/test/server.test.ts', QUICK],
  ['packages/game-engine/src/rules.ts', BOTH],
  ['packages/game-engine/test/game.test.ts', QUICK],
  ['packages/shared-types/src/index.ts', BOTH],
  ['e2e/game.spec.ts', BROWSER],
  ['package-lock.json', BOTH],
  ['native/Game/Table.cs', COMPARE],
  ['native/Engine/Rules.cs docs/NATIVE.md', COMPARE],
  ['desktop/src/main.ts tools/balance/run.ts', QUICK],
  ['Dockerfile', QUICK],
  ['.github/workflows/ci.yml', BOTH],
  ['.github/checks/choose.mjs', BOTH],
  ['.github/workflows/native.yml .github/workflows/desktop.yml', QUICK],
  ['a-new-folder/file.ts', BROWSER],
]) test(`${files}: ${expected || 'nothing'}`, () => {
  assert.equal(on({ files: files.split(' ') }), expected, 'into staging');
  assert.equal(on({ files: files.split(' '), base: 'main' }), expected, 'a quick repair, straight into main');
  assert.equal(on({ files: files.split(' '), base: 'main', head: 'staging' }), expected && EVERYTHING, 'staging into main');
  assert.equal(on({ files: files.split(' '), labels: ['bug', 'full-test'] }), EVERYTHING, 'with the label');
});

test('by hand: everything', () => assert.equal(on({ byHand: true }), EVERYTHING));
test('another label changes nothing', () => assert.equal(on({ files: ['apps/web/src/table.tsx'], labels: ['bug'] }), BROWSER));
test('a stranger\'s branch that is also called staging is a pull request like any other', () =>
  assert.equal(on({ files: ['apps/web/src/table.tsx'], base: 'main', head: 'staging', sameRepository: false }), BROWSER));

test('everything that the comparison reads starts the comparison', () => {
  const seen = new Set();
  const read = (url) => {
    const file = url.href.slice(root.href.length);
    if (seen.has(file)) return;
    seen.add(file);
    assert.ok(existsSync(url), file);
    const text = readFileSync(url, 'utf8');
    for (const [, from] of text.matchAll(/^(?:import|export)(?! type)[^;]*? from '(\.[^']+)'/gm)) read(new URL(from, url));
    // words.mjs reads pages of the web app without importing them.
    if (file === 'native/tools/words.mjs') for (const [, page] of text.matchAll(/(?:load|constant)\('([^']+\.tsx?)'/g)) seen.add(`apps/web/src/${page}`);
  };
  for (const name of ['parity', 'stats', 'online', 'share']) read(new URL(`native/tools/${name}.mjs`, root));
  assert.ok(seen.has('apps/web/src/daily.ts') && seen.has('apps/web/src/intro.tsx') && seen.has('packages/game-engine/src/index.ts'), 'the search itself works');
  for (const file of seen) assert.ok(choose({ files: [file] }).compare, `${file} is read by native/tools: add it to COMPARED in .github/checks/choose.mjs`);
});
