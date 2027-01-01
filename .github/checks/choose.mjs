// What has to run for a change (D-155, after Torvikat's D-135): a pull request gets short tests of what it can break, and
// everything runs after the merge into `main`, or by hand. Called by ../workflows/ci.yml.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Only read by people. (Not every .md: the credits beside the sounds are shipped, and a test reads them.) */
const DOCUMENT = /^(docs\/|[^/]+\.md$|\.github\/(ISSUE_TEMPLATE\/|[^/]+\.md$))/;

/** What chooses and runs the tests: after a change here all of them have to show that they still run. */
const CHECKS = /^\.github\/(workflows|checks)\//;

/** Can't break the browser version. A list of what is harmless, so that a new folder is tested until somebody adds it here. */
const NOT_THE_BROWSER = /^(native|desktop|tools|\.github|(apps|packages)\/[^/]+\/test)\/|^(Dockerfile|\.dockerignore|fly\.toml|render\.yaml|\.editorconfig|\.gitignore|\.gitattributes)$/;

/** What C# and TypeScript share: the rules, the server's messages, and the pages of the web app that native/tools read (choose.test.mjs finds a missing one). */
const COMPARED = /^(native|packages\/[^/]+\/src|apps\/server\/src)\/|^(package|package-lock)\.json$|^packages\/[^/]+\/package\.json$|^e2e\/server\.ts$|^apps\/web\/src\/(bookplan|botnames|coverlist|covers|daily|decided|eggs|fightsum|force|modes|newer|numbers|platform|road|roadsum|sharetext|story|streak|tales|weekly)\.ts$|^apps\/web\/src\/(art\/(cards|data|homesigns|modesigns|theme)|fx\/(audio|score))\.ts$|^apps\/web\/src\/(howto|intro)\.tsx$|^apps\/web\/src\/art\/Pixel(Card)?\.tsx$|^apps\/web\/src\/themes\/clockwork\/((road)?bosses|tale)\.ts$/;

/**
 * `quick`: types, unit tests, build. `browser`: the short browser tests (@quick) in Chromium. `compare`: C# against TypeScript.
 * `everything`: all browser tests in three engines, the finished programs for Windows and Linux, and the server's image.
 */
export function choose({ pullRequest = true, files = [] }) {
  const all = { quick: true, browser: true, compare: true, everything: true };
  if (!pullRequest || files.some((file) => CHECKS.test(file))) return all;
  const code = files.filter((file) => !DOCUMENT.test(file));
  return {
    quick: code.length > 0,
    browser: code.some((file) => !NOT_THE_BROWSER.test(file)),
    compare: code.some((file) => COMPARED.test(file)),
    everything: false,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_EVENT_NAME, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY } = process.env;
  const pullRequest = GITHUB_EVENT_NAME === 'pull_request';
  // GitHub checks out the pull request already merged; the first parent of that commit is the branch it goes into.
  const files = pullRequest ? execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', 'HEAD^1', 'HEAD'], { encoding: 'utf8' }).split('\0').filter(Boolean) : [];
  const chosen = choose({ pullRequest, files });
  const lines = Object.entries(chosen).map(([name, on]) => `${name}=${on}\n`).join('');
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, lines);
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `Runs: ${Object.keys(chosen).filter((name) => chosen[name]).join(', ') || 'nothing, only documents changed'}\n`);
  console.log(`${files.length} files changed\n${lines}`);
}
