// What has to run for a change (D-135). Every minute on GitHub counts, so a pull request into `staging` tests only what
// it can break, and everything runs once, when `staging` goes into `main`. Called by ../workflows/ci.yml.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Only read by people. (Not every .md: the credits beside the sounds are shipped, and a test reads them.) */
const DOCUMENT = /^(docs\/|[^/]+\.md$|\.github\/(ISSUE_TEMPLATE\/|[^/]+\.md$))/;

/** What chooses and runs the tests: after a change here they all have to show that they still run. */
const CHECKS = /^\.github\/(workflows\/ci\.yml|checks\/choose\.mjs)$/;

/** Can't break the browser version. A list of what is harmless, so that a new folder is tested until somebody adds it here. */
const NOT_THE_BROWSER = /^(native|desktop|tools|\.github|(apps|packages)\/[^/]+\/test)\/|^(Dockerfile|\.dockerignore|fly\.toml|render\.yaml|\.editorconfig|\.gitignore|\.gitattributes)$/;

/** What C# and TypeScript share: the rules, the server's messages, and the pages of the web app that native/tools read (choose.test.mjs finds a missing one). */
const COMPARED = /^(native|packages\/[^/]+\/src|apps\/server\/src)\/|^(package|package-lock)\.json$|^packages\/[^/]+\/package\.json$|^e2e\/server\.ts$|^apps\/web\/src\/(daily|botnames)\.ts$|^apps\/web\/src\/(rules|intro)\.tsx$|^apps\/web\/src\/art\/Pixel(Card)?\.tsx$|^apps\/web\/src\/themes\/clockwork\/bosses\.ts$/;

/**
 * `quick`: types, unit tests, build. `browser`: the browser tests in Chromium. `compare`: C# against TypeScript.
 * `everything`: also Firefox, WebKit, the finished C# programs and the server's image.
 */
export function choose({ byHand = false, base = '', head = '', sameRepository = true, labels = [], files = [] }) {
  if (byHand || labels.includes('full-test')) return { quick: true, browser: true, compare: true, everything: true };
  const code = files.filter((file) => !DOCUMENT.test(file));
  if (!code.length) return { quick: false, browser: false, compare: false, everything: false };
  if (base === 'main' && head === 'staging' && sameRepository) return { quick: true, browser: true, compare: true, everything: true };
  return {
    quick: true,
    browser: code.some((file) => CHECKS.test(file) || !NOT_THE_BROWSER.test(file)),
    compare: code.some((file) => CHECKS.test(file) || COMPARED.test(file)),
    everything: false,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_EVENT_NAME, GITHUB_BASE_REF, GITHUB_HEAD_REF, SAME_REPOSITORY, LABELS, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY } = process.env;
  const byHand = GITHUB_EVENT_NAME === 'workflow_dispatch';
  // GitHub checks out the pull request already merged; the first parent of that commit is the branch it goes into.
  const files = byHand ? [] : execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', 'HEAD^1', 'HEAD'], { encoding: 'utf8' }).split('\0').filter(Boolean);
  const chosen = choose({ byHand, base: GITHUB_BASE_REF, head: GITHUB_HEAD_REF, sameRepository: SAME_REPOSITORY === 'true', labels: JSON.parse(LABELS || '[]') ?? [], files });
  const lines = Object.entries(chosen).map(([name, on]) => `${name}=${on}\n`).join('');
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, lines);
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `Runs: ${Object.keys(chosen).filter((name) => chosen[name]).join(', ') || 'nothing, only documents changed'}\n`);
  console.log(`${files.length} files changed\n${lines}`);
}
