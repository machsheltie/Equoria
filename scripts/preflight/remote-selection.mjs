/**
 * Which tests a commit must pass on GitHub before it lands (Equoria-0frao).
 *
 * Used on both sides, so they cannot disagree: remote-run.mjs selects the tests
 * on the GitHub runner, and remote-verify.mjs selects them again on the laptop
 * and demands proof that each one ran.
 *
 * The selection is the laptop's own (selectTests in changed-checks.mjs, with
 * its caps on tests found by name) plus what the landing script adds: every changed
 * test file without a cap, the bay-breed test, and the migration parity and
 * replay tests when breed data or a migration changed.
 *
 * Everything is read from the COMMIT, never from the working tree, so an edited
 * or untracked file on one side cannot change the answer.
 */

import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isBackendTest, isFrontendTest, selectTests } from './changed-checks.mjs';
import { isScanned } from './related-tests.mjs';
import { definitionChanges, git, splitZ, versionReader } from './check-definition.mjs';

export { isCheckDefinition } from './check-definition.mjs';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// What the verifier looks for on GitHub. Mirrors .github/workflows/changed-tests.yml.
export const remoteRepo = 'machsheltie/Equoria';
export const workflowPath = '.github/workflows/changed-tests.yml';
export const branchPrefix = 'remoteCheck/';
export const planJobName = 'Plan the parts';
export const jobName = (part, partCount) => `Changed tests (${part} of ${partCount})`;
export const requiredSteps = ['Select changed tests', 'Run changed tests', 'Upload evidence'];
export const evidenceFileName = 'evidence.json';
export const evidenceSchema = 2;
export const artifactName = (runAttempt, part) => `changedTestsEvidence-${runAttempt}-part${part}`;

// A commit with more test files than this is tested in several jobs side by
// side (Equoria-nflo6). Measured: 48 mixed files took 18 to 31 minutes of the
// job's 90; the slowest single file took 211 seconds.
export const filesPerPart = 50;

export const alwaysTests = ['backend/modules/horses/__tests__/bayBreedsCarrySealBrown.test.mjs'];
export const migrationTests = [
  'backend/modules/horses/__tests__/breedMigrationSeedParity.test.mjs',
  'backend/modules/horses/__tests__/breedMigrationReplay.integration.test.mjs',
];
const migrationTriggerRe = /prisma\/migrations\/|backend\/data\/breeds\/|breedMigrationCorrections/;

const anyTestRe = /\.(?:test|spec)\.[^./]+$/;

/** Parses `git cat-file --batch` output for `names`, in order. Throws on any surprise. */
export function parseCatFileBatch(buffer, names) {
  const texts = new Map();
  let at = 0;
  for (const name of names) {
    const eol = buffer.indexOf(10, at);
    const header = eol < 0 ? '' : buffer.toString('utf8', at, eol);
    const match = /^[0-9a-f]+ blob (\d+)$/.exec(header);
    if (!match) {
      throw new Error(`git cat-file could not read ${name}: ${header || 'output ended early'}`);
    }
    const start = eol + 1;
    const end = start + Number(match[1]);
    if (end > buffer.length) {
      throw new Error(`git cat-file output for ${name} ended early`);
    }
    texts.set(name, buffer.toString('utf8', start, end));
    at = end + 1;
  }
  return texts;
}

/** Pure part: the test files `changed` requires. Without `readVersions`, any changed manifest counts as a changed check. */
export function requiredTests({
  changed,
  repoFiles,
  readText,
  backendIgnore = [],
  readVersions = () => ({ before: null, after: null }),
}) {
  const inCommit = new Set(repoFiles);
  const exists = (rel) => inCommit.has(rel);
  const related = selectTests({ changed, repoFiles, exists, readText, backendIgnore });
  const present = changed.filter(exists);
  const changedBackend = present.filter((p) => isBackendTest(p, backendIgnore));
  const changedFrontend = present.filter(isFrontendTest);
  const extras = [
    ...alwaysTests,
    ...(changed.some((p) => migrationTriggerRe.test(p)) ? migrationTests : []),
  ];
  const union = (...lists) => [...new Set(lists.flat())].sort();
  const backend = union(changedBackend, related.backend.selected, extras);
  const frontend = union(changedFrontend, related.frontend.selected);
  const selected = new Set([...backend, ...frontend]);

  return {
    backend,
    frontend,
    changedTests: union(changedBackend, changedFrontend),
    // Related tests over the caps: left to GitHub's full gate, as on the laptop.
    overCap: union(related.backend.dropped, related.frontend.dropped).filter(
      (p) => !selected.has(p)
    ),
    // Code files too many tests load to run them all; those tests are in overCap.
    hubs: [...related.backend.hubs, ...related.frontend.hubs],
    // Changed tests neither package runs (Playwright, *.perf.test.mjs): not run
    // by the laptop hook either.
    notCovered: present.filter((p) => anyTestRe.test(p) && !selected.has(p)),
    definitionChanges: definitionChanges(changed, readVersions),
    problems: extras
      .filter((p) => !exists(p))
      .map((p) => `${p} must always run but is not in the commit; update remote-selection.mjs`),
  };
}

const compareText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const backwards = (text) => [...text].reverse().join('');

/**
 * Deals the selected tests out to as many parts as they need; a small commit
 * has one. Each file is in exactly one part. The runner and the verifier both
 * call this, so they expect the same files in the same part.
 *
 * Files are dealt in the order of their endings, because the ending names the
 * kind of test: every part gets its share of the slow kinds.
 */
export function splitIntoParts({ backend, frontend }) {
  const deal = [...backend, ...frontend]
    .map((file) => ({ file, key: backwards(file) }))
    .sort((a, b) => compareText(a.key, b.key))
    .map(({ file }) => file);
  const partCount = Math.max(1, Math.ceil(deal.length / filesPerPart));
  const inFrontend = new Set(frontend);
  return Array.from({ length: partCount }, (_, part) => {
    const files = deal.filter((_file, i) => i % partCount === part).sort();
    return {
      backend: files.filter((file) => !inFrontend.has(file)),
      frontend: files.filter((file) => inFrontend.has(file)),
    };
  });
}

/**
 * The tests `sha` must pass, compared with `base` (the master tip).
 * Any git failure, or a commit that does not contain `base`, is a problem.
 */
export async function selectForCommit({ sha, base, cwd = repoRoot }) {
  const failed = (problem) => ({
    backend: [],
    frontend: [],
    changedTests: [],
    overCap: [],
    hubs: [],
    notCovered: [],
    definitionChanges: [],
    problems: [problem],
  });
  const ancestor = git(['merge-base', '--is-ancestor', base, sha], cwd);
  if (ancestor.status !== 0) {
    return failed(
      ancestor.status === 1
        ? `${sha.slice(0, 9)} does not contain the current master ${base.slice(0, 9)}: rebase onto origin/master`
        : `cannot compare ${sha.slice(0, 9)} with master ${base.slice(0, 9)} (run git fetch origin): ${ancestor.stderr}`
    );
  }
  const diff = git(['diff', '--name-only', '--no-renames', '-z', base, sha], cwd);
  const tree = git(['ls-tree', '-r', '--name-only', '-z', sha], cwd);
  if (diff.status !== 0 || tree.status !== 0) {
    return failed(`cannot list the commit's files: ${diff.stderr || tree.stderr}`);
  }
  const changed = splitZ(diff.stdout);
  const repoFiles = splitZ(tree.stdout);

  const { default: backendJest } = await import(
    pathToFileURL(path.join(cwd, 'backend/jest.config.mjs')).href
  );
  const backendIgnore = (backendJest.testPathIgnorePatterns ?? []).map((p) => new RegExp(p));

  // Tests, plus the helpers, scripts and components they reach files through.
  const textFiles = repoFiles.filter(
    (p) => isBackendTest(p, backendIgnore) || isFrontendTest(p) || isScanned(p)
  );
  const blobs = git(['cat-file', '--batch'], cwd, textFiles.map((p) => `${sha}:${p}\n`).join(''));
  if (blobs.status !== 0) {
    return failed(`cannot read the commit's files: ${blobs.stderr}`);
  }
  let texts;
  try {
    texts = parseCatFileBatch(blobs.stdout, textFiles);
  } catch (error) {
    return failed(error.message);
  }
  return requiredTests({
    changed,
    repoFiles,
    readText: (rel) => texts.get(rel) ?? '',
    backendIgnore,
    readVersions: versionReader({ base, sha, cwd }),
  });
}
