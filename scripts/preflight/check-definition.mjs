#!/usr/bin/env node
/**
 * Which files decide what "the changed tests ran and passed on GitHub" means
 * (Equoria-0frao). A commit that edits one would be judged by its own edited
 * copy, so its GitHub result is refused and it lands with local tests.
 *
 *   node check-definition.mjs <repository> <base> <sha>
 *     Prints the definition files that differ between the two commits, or
 *     "none". A caller must see "none": exit 0 alone could be a script that
 *     never ran. Exit: 0 none · 3 some · 1 could not tell.
 *
 * This is the only list. remote-selection.mjs imports it, and the landing
 * script runs MASTER's copy of this file from outside the bead's worktree, so
 * it must import nothing but Node's own modules.
 *
 * The line it draws: files that choose, load, run or judge tests are in; the
 * game code and the test files themselves are out. One gap is deliberate: the
 * frontend setup also loads frontend/src/lib/api/leaderboards.ts (it names the
 * boards the fake server answers for) and what that imports. That is game code
 * and is left out. backend/__tests__/remoteChangedTests.test.mjs follows the
 * imports of the Jest and Vitest setup and fails when any other one is missing
 * here.
 */

import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const definitionPaths = new Set([
  '.github/workflows/changed-tests.yml',
  'backend/scripts/test-memory-preflight.mjs',
  // Loaded by Jest before every backend test file.
  'backend/tests/setup.mjs',
  'backend/tests/globalSetup.mjs',
  'backend/tests/teardown.mjs',
  'backend/__tests__/helpers/ciMemoryRecorder.mjs',
  'backend/__tests__/helpers/gameWideSuiteLock.mjs',
  // Game modules that same setup loads: they pick the test database and its settings.
  'backend/config/config.mjs',
  'backend/modules/horses/data/breedProfileCache.mjs',
  'backend/seed/breedProfileValidator.mjs',
  'backend/utils/envValidator.mjs',
  'backend/utils/logger.mjs',
  'backend/utils/runtimeSecretPolicy.mjs',
  'backend/utils/testProfileDatabasePolicy.mjs',
  'packages/database/dbPoolConfig.mjs',
  'packages/database/horseSexCanonical.mjs',
  'packages/database/prismaClient.mjs',
  'packages/database/prismaTestLifecycle.mjs',
  // The Vitest setup clears a waiting log-out with it after every frontend test.
  'frontend/src/lib/pendingSignOut.ts',
]);
const definitionRoots = [
  '.husky/',
  'backend/tests/config/',
  'frontend/.storybook/', // vitest.config.ts loads it
  'frontend/src/test/',
  'scripts/preflight/',
];
// Files Git, Jest, Vitest, Vite, npm or Node pick up by name, wherever they are added.
const definitionPatterns = [
  /(?:^|\/)(?:jest|vitest|vite|babel|postcss|tailwind)\.(?:config|setup|workspace|projects|shims)\.[^/]+$/,
  /(?:^|\/)(?:\.babelrc|\.postcssrc|tsconfig)[^/]*$/,
  /(?:^|\/)(?:\.gitattributes|\.npmrc|npm-shrinkwrap\.json)$/,
  /(?:^|\/)\.env(?!\.(?:[^/]+\.)?example$)[^/]*$/,
  /(?:^|\/)(?:__mocks__|node_modules)(?:\/|$)/, // or a symlink of that name
];
const manifestRe = /(?:^|\/)package(?:-lock)?\.json$/;

// package.json fields that only name packages. What is really installed is in
// the lock file, which `npm ci` follows and which is checked separately. Every
// other field counts: scripts (with their pre/post and install hooks), type,
// imports, or settings such as "jest" and "postcss".
const dependencyFields = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
  'overrides',
];
// Installed packages that load, run or judge the tests.
const testToolRe =
  /^(?:jest|jest-.+|babel-jest|@jest\/.+|expect|chai|vitest|@vitest\/.+|vite|@vitejs\/.+|rolldown|@rolldown\/.+|storybook|@storybook\/.+|@chromatic-com\/.+|jsdom|msw|@testing-library\/.+)$/;
const registry = 'https://registry.npmjs.org/';

/** True for a file that defines the check. A package.json or lock file is one until its change is read. */
export function isCheckDefinition(rel) {
  return (
    definitionPaths.has(rel) ||
    definitionRoots.some((root) => rel.startsWith(root)) ||
    definitionPatterns.some((re) => re.test(rel)) ||
    manifestRe.test(rel)
  );
}

function without(object, fields) {
  return Object.fromEntries(Object.entries(object).filter(([key]) => !fields.includes(key)));
}

function harmlessLockChange(before, after) {
  if (!before.packages || !after.packages) {
    return false;
  }
  if (!isDeepStrictEqual(without(before, ['packages']), without(after, ['packages']))) {
    return false;
  }
  const names = new Set([...Object.keys(before.packages), ...Object.keys(after.packages)]);
  names.delete(''); // a copy of package.json's own fields
  return [...names].every((name) => {
    const entry = after.packages[name];
    if (isDeepStrictEqual(before.packages[name], entry)) {
      return true;
    }
    const at = name.lastIndexOf('node_modules/');
    if (at < 0 || testToolRe.test(name.slice(at + 'node_modules/'.length))) {
      return false;
    }
    return !entry || (!entry.link && String(entry.resolved).startsWith(registry));
  });
}

/**
 * True only when a package.json or package-lock.json changed nothing but
 * ordinary dependencies. A new, deleted or unreadable file is not harmless.
 *
 * @param {string} rel
 * @param {{ before: string|null, after: string|null }} versions file texts
 */
export function isHarmlessManifestChange(rel, versions) {
  try {
    const before = JSON.parse(versions.before);
    const after = JSON.parse(versions.after);
    return rel.endsWith('package-lock.json')
      ? harmlessLockChange(before, after)
      : isDeepStrictEqual(without(before, dependencyFields), without(after, dependencyFields));
  } catch {
    return false;
  }
}

/** The files in `changed` that define the check; `readVersions(rel)` gives both texts of a manifest. */
export function definitionChanges(changed, readVersions) {
  return changed.filter(
    (rel) =>
      isCheckDefinition(rel) &&
      !(manifestRe.test(rel) && isHarmlessManifestChange(rel, readVersions(rel)))
  );
}

/**
 * Runs git without the hook's GIT_* variables, which would point it at another
 * repository, and on the history the remote has: `git replace` and a grafts file
 * are not pushed (Equoria-eq9sv). This file runs alone, so it imports no helper.
 */
export function git(args, cwd, input) {
  const result = spawnSync('git', args, {
    cwd,
    input,
    env: {
      ...Object.fromEntries(
        Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('GIT_'))
      ),
      GIT_NO_REPLACE_OBJECTS: '1',
      GIT_GRAFT_FILE: '/dev/null',
    },
    maxBuffer: 1024 * 1024 * 1024,
  });
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? Buffer.alloc(0),
    stderr: result.error ? result.error.message : String(result.stderr ?? '').trim(),
  };
}

export const splitZ = (buffer) => buffer.toString('utf8').split('\0').filter(Boolean);

/** Reads both versions of a file from two commits; null where a commit does not have it. */
export function versionReader({ base, sha, cwd }) {
  const read = (commit, rel) => {
    const blob = git(['cat-file', 'blob', `${commit}:${rel}`], cwd);
    return blob.status === 0 ? blob.stdout.toString('utf8') : null;
  };
  return (rel) => ({ before: read(base, rel), after: read(sha, rel) });
}

function main() {
  const [cwd, base, sha] = process.argv.slice(2);
  if (!cwd || !base || !sha) {
    console.error('usage: check-definition.mjs <repository> <base> <sha>');
    return 1;
  }
  const diff = git(['diff', '--name-only', '--no-renames', '-z', base, sha, '--'], cwd);
  if (diff.status !== 0) {
    console.error(`cannot compare ${base} with ${sha}: ${diff.stderr}`);
    return 1;
  }
  const found = definitionChanges(splitZ(diff.stdout), versionReader({ base, sha, cwd }));
  console.log(found.length > 0 ? found.join('\n') : 'none');
  return found.length > 0 ? 3 : 0;
}

function isMainScript() {
  if (!process.argv[1]) return false;
  const here = fileURLToPath(import.meta.url);
  try {
    return realpathSync.native(process.argv[1]) === realpathSync.native(here);
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(here);
  }
}

if (isMainScript()) {
  process.exitCode = main();
}
