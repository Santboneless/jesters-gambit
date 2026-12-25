// The card with the Z is called Sorcerer (D-154), because Wizard is the name of a published game. Code and saved games still say
// `wizard`; this looks for the word where a player would read it, for instance in a branch that was begun before the name changed.
// The same for the boss Vesper, who had the name of a character from novels.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const OLD = /\b(Wizards?\b|WIZARDS?!|Szeth\b)/;
/** C# has names like Kind.Wizard and Deck.Wizards: there only what stands in quotes counts, without the code inside of it. */
const read = (file: string, text: string): string[] => text.split('\n').flatMap((line, i) => {
  const words = file.endsWith('.cs') ? [...line.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]!.replace(/\{[^{}]*\}/g, '')).join(' ') : line;
  return OLD.test(words) ? [`${file}:${i + 1}: ${line.trim().slice(0, 120)}`] : [];
});

test('no player reads "Wizard" or "Szeth" any more', () => {
  const found: string[] = [];
  let files = 0;
  for (const folder of ['apps/web/src', 'apps/server/src', 'packages/game-engine/src', 'packages/shared-types/src', 'native/Engine', 'native/Game', 'desktop/src']) {
    for (const name of readdirSync(root + folder, { recursive: true, encoding: 'utf8' })) {
      const file = `${folder}/${name.replaceAll('\\', '/')}`;
      if (!/\.(tsx?|css|cs|json)$/.test(file) || /\/(bin|obj|node_modules)\//.test(file)) continue;
      files++;
      found.push(...read(file, readFileSync(root + file, 'utf8')));
    }
  }
  assert.ok(files > 150, `the search itself works (${files} files)`);
  assert.deepEqual(found, []);
});

test('the search finds it in a sentence, in a shout and in C#, and leaves code alone', () => {
  assert.equal(read('a.ts', "say('A Wizard always wins')").length, 1);
  assert.equal(read('a.ts', "f.shout('WIZARD!', 16)").length, 1);
  assert.equal(read('a.cs', 'return "The first Wizard wins";').length, 1);
  assert.equal(read('a.cs', '$"{c.Deck.Wizards} Sorcerers" + Kind.Wizard').length, 0);
  assert.equal(read('a.ts', "if (card.kind === 'wizard' && !colourAfterWizardLead)").length, 0);
});
