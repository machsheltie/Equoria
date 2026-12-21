/**
 * Which tests a commit must pass on GitHub before it lands (Equoria-0frao).
 *
 * Used on both sides, so they cannot disagree: remote-run.mjs selects the tests
 * on the GitHub runner, and remote-verify.mjs selects them again on the laptop
 * and demands proof that each one ran.
 *
 * The selection is the laptop's own (selectTests in changed-checks.mjs, with
 * its caps on related tests) plus what the landing script adds: every changed
 * test file without a cap, the bay-breed test, and the migration parity and
 * replay tests when breed data or a migration changed.
 *
 * Everything is read from the COMMIT, never from the working tree, so an edited
 * or untracked file on one side cannot change the answer.
 */

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isBackendTest, isFrontendTest, selectTests, withoutGitEnv } from './changed-checks.mjs';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// What the verifier looks for on GitHub. Mirrors .github/workflows/changed-tests.yml.
export const remoteRepo = 'machsheltie/Equoria';
export const workflowPath = '.github/workflows/changed-tests.yml';
export const branchPrefix = 'remoteCheck/';
export const jobName = 'Changed tests';
export const requiredSteps = ['Select changed tests', 'Run changed tests', 'Upload evidence'];
export const evidenceFileName = 'evidence.json';
export const evidenceSchema = 1;
export const artifactName = (runAttempt) => `changedTestsEvidence-${runAttempt}`;

export const alwaysTests = ['backend/modules/horses/__tests__/bayBreedsCarrySealBrown.test.mjs'];
export const migrationTests = [
  'backend/modules/horses/__tests__/breedMigrationSeedParity.test.mjs',
  'backend/modules/horses/__tests__/breedMigrationReplay.integration.test.mjs',
];
const migrationTriggerRe = /prisma\/migrations\/|backend\/data\/breeds\/|breedMigrationCorrections/;

// Files that decide what "the tests ran and passed" means. A commit that edits
// one would be judged by its own edited copy, so its remote result is refused
// and it lands with local tests.
const definitionPaths = [
  '.github/workflows/changed-tests.yml',
  '.husky/pre-push',
  'backend/jest.config.mjs',
];
const definitionRoots = ['scripts/preflight/'];
const anyTestRe = /\.(?:test|spec)\.[^./]+$/;

export function isCheckDefinition(rel) {
  return definitionPaths.includes(rel) || definitionRoots.some((root) => rel.startsWith(root));
}

function git(args, cwd, input) {
  const result = spawnSync('git', args, {
    cwd,
    input,
    env: withoutGitEnv(),
    maxBuffer: 1024 * 1024 * 1024,
  });
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? Buffer.alloc(0),
    stderr: result.error ? result.error.message : String(result.stderr ?? '').trim(),
  };
}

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

/** Pure part: the test files `changed` requires. */
export function requiredTests({ changed, repoFiles, readText, backendIgnore = [] }) {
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
    // Changed tests neither package runs (Playwright, *.perf.test.mjs): not run
    // by the laptop hook either.
    notCovered: present.filter((p) => anyTestRe.test(p) && !selected.has(p)),
    definitionChanges: changed.filter(isCheckDefinition),
    problems: extras
      .filter((p) => !exists(p))
      .map((p) => `${p} must always run but is not in the commit; update remote-selection.mjs`),
  };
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
  const splitZ = (buffer) => buffer.toString('utf8').split('\0').filter(Boolean);
  const changed = splitZ(diff.stdout);
  const repoFiles = splitZ(tree.stdout);

  const { default: backendJest } = await import(
    pathToFileURL(path.join(cwd, 'backend/jest.config.mjs')).href
  );
  const backendIgnore = (backendJest.testPathIgnorePatterns ?? []).map((p) => new RegExp(p));

  const testFiles = repoFiles.filter((p) => isBackendTest(p, backendIgnore) || isFrontendTest(p));
  const blobs = git(['cat-file', '--batch'], cwd, testFiles.map((p) => `${sha}:${p}\n`).join(''));
  if (blobs.status !== 0) {
    return failed(`cannot read the commit's test files: ${blobs.stderr}`);
  }
  let texts;
  try {
    texts = parseCatFileBatch(blobs.stdout, testFiles);
  } catch (error) {
    return failed(error.message);
  }
  return requiredTests({
    changed,
    repoFiles,
    readText: (rel) => texts.get(rel) ?? '',
    backendIgnore,
  });
}
