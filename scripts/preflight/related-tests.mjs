/**
 * Which tests a change reaches without sharing its name (Equoria-qm6on).
 *
 * selectTests() in changed-checks.mjs adds these to the tests it finds by name,
 * outside its caps, on the laptop and on GitHub alike.
 *
 *   folderReaders    tests that read files from disk and name the changed file or
 *                    a folder above it: a picture, a Prisma model, a workflow.
 *                    Everything under `frontend/public` counts, script files too.
 *                    A code file elsewhere counts by its file name.
 *   directImporters  tests that load the changed file themselves.
 *   oneHopImporters  frontend tests that load a file which loads the changed one.
 *
 * It reads text, not syntax: this runs before any `npm ci`, so there is no
 * parser, and no parser could follow a computed path. When the text leaves doubt
 * the test is chosen. A path in a comment counts, and that is meant: an extra
 * test costs minutes, a missed one turns master red.
 *
 * NOT found, left to GitHub's full gate:
 *   - tests that reach the change only through a hub, a code file that more than
 *     `hubLimit` tests load. The hub and its tests are printed, not hidden;
 *   - tests that reach a changed code file through a longer chain of imports, or
 *     by scanning folders of code;
 *   - a test that reads a code file from disk and builds its file name at run time,
 *     or names it without its folder when more than 10 files share the name;
 *   - data that game code reads for a test which never names it;
 *   - a test that names other folders of this repository and builds the path to the
 *     changed one at run time, or names one folder of it alone (except `public`).
 */

import path from 'node:path';

/** A changed code file that more tests than this load is a hub. */
export const hubLimit = 40;

// `migration.sql` or `index.json` says nothing alone: above this many files with
// one name, a test must name the folder too.
const sharedNameLimit = 10;

const codeRe = /\.(?:mjs|cjs|js|jsx|ts|tsx|mts|cts)$/;
const scannedRe =
  /^(?:backend|frontend|scripts|packages|tests)\/.+\.(?:mjs|cjs|js|jsx|ts|tsx|mts|cts|sh)$/;
// Files that are part of a test: its helpers, and the scripts it starts.
const supportRe = /(?:^|\/)(?:__tests__|tests?|scripts)\//;
// The ways a test here opens a file, or starts a program that does.
const readsDiskRe =
  /['"`](?:node:)?(?:fs|fs\/promises|child_process)['"`]|import\.meta\.glob|\?(?:raw|url)\b/;
const listsFoldersRe = /readdir|opendir|glob|ls-files/i;
const startsProgramsRe = /child_process|cross-spawn/;
// An import or a mock loads a file; directImporters and its hub limit cover that.
const loadRe =
  /(?:\bfrom|\bimport|\b(?:import|require|mock|doMock|unstable_mockModule|importActual|requireActual)\s*(?:<[^<>()]*>)?\()\s*['"`][^'"`\n]*['"`]/g;
const scriptPathRe = /(?:backend\/)?\bscripts\/[\w./-]+\.(?:mjs|cjs|js|ts|sh)\b/g;
const migrationFolderRe = /^\d{14}_/;
const frontendCodeRe = /^frontend\/src\/.+\.tsx?$/;
const endings = ['', '.ts', '.tsx', '.mjs', '.js', '.jsx', '/index.ts', '/index.tsx', '/index.mjs'];

const posix = path.posix;
const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Files, besides the tests, whose text the selection reads. */
export const isScanned = (file) =>
  scannedRe.test(file) && !/(?:^|\/)(?:node_modules|dist|coverage)\//.test(file);

/**
 * Every file in `files` that `text` names by a path relative to itself, or by
 * `@/`: imports, mocks, `new URL('./x', import.meta.url)`.
 */
export function importsOf(file, text, files) {
  const found = new Set();
  for (const [, spec] of text.matchAll(/['"`]((?:\.{1,2}|@)\/[^'"`\n?$]+)/g)) {
    const target = spec.startsWith('@/')
      ? `frontend/src/${spec.slice(2)}`
      : posix.join(posix.dirname(file), spec);
    const bare = target.replace(/\.jsx?$/, '');
    const names = [...endings.map((end) => target + end), `${bare}.ts`, `${bare}.tsx`];
    const hit = names.find((name) => files.has(name));
    if (hit) {
      found.add(hit);
    }
  }
  return found;
}

/**
 * The text as written, then with `'a', 'b'` and `'a/' + 'b'` read as one path.
 * Both are kept, because a list of folders looks like the parts of one path.
 */
export function readerText(text) {
  const plain = text.replace(/[\\/]+/g, '/');
  const gap = '(?:\\s|/\\*[^*]*\\*/)*';
  const between = (sign) => new RegExp(`['"\`]${gap}${sign}${gap}['"\`]`, 'g');
  const joined = plain.replace(between('\\+'), '').replace(between(','), '/');
  return `${plain}\n${joined.replace(/\/{2,}/g, '/')}`;
}

/** Matches text naming one of `names`, as a whole path or up to a computed part. */
function namesOneOf(names) {
  if (names.size === 0) {
    return null;
  }
  const any = [...names].map(escapeRe).join('|');
  const wholeName = '/?(?:[\'"`]|\\$\\{)';
  const thenComputed = '/[^\'"`\\s/]*(?:\\$\\{|\\*|[\'"`]\\s*\\+)';
  return new RegExp(`(?:^|['"\`/\\s])(?:${any})(?:${wholeName}|${thenComputed})`);
}

/** Every end, two or more folders long, of every folder path above `files`. */
function foldersOf(files) {
  const folders = new Set();
  for (const parent of new Set([...files].map((file) => posix.dirname(file)))) {
    const parts = parent.split('/');
    for (let end = 2; end <= parts.length; end += 1) {
      for (let start = 0; start <= end - 2; start += 1) {
        folders.add(parts.slice(start, end).join('/'));
      }
    }
  }
  return folders;
}

function namesKnownPath(text, knownFolders) {
  for (const [, spelled] of text.matchAll(/['"`]([^'"`\s$]*\/[^'"`\s$]*)/g)) {
    const named = spelled.replace(/^(?:\.{0,2}\/)+/, '').replace(/\/$/, '');
    if (knownFolders.has(named) || knownFolders.has(posix.dirname(named))) {
      return true;
    }
  }
  return false;
}

/**
 * What a test may call a changed file that is not code: its own name, or any end
 * of a folder path above it that is two or more folders long. `public` counts
 * alone, because frontend tests start inside `frontend/`.
 */
function diskNames(changedData, allFiles) {
  const uses = new Map();
  for (const file of allFiles) {
    const name = posix.basename(file);
    uses.set(name, (uses.get(name) ?? 0) + 1);
  }
  const own = new Set();
  for (const file of changedData) {
    const parts = file.split('/');
    const name = parts.at(-1);
    const parent = parts.at(-2);
    own.add(uses.get(name) > sharedNameLimit && parent ? `${parent}/${name}` : name);
    if (parent && migrationFolderRe.test(parent)) {
      own.add(parent);
    }
    if (file.startsWith('frontend/public/')) {
      own.add('public');
    }
  }
  return { folders: foldersOf(changedData), own };
}

/**
 * @param {object} input
 * @param {string[]} input.changed    repository-relative changed paths
 * @param {string[]} input.repoFiles  every repository file
 * @param {string[]} input.tests      the test files to choose from
 * @param {(rel: string) => string} input.readText  '' if unreadable
 * @returns {{ folderReaders: string[], directImporters: string[],
 *   oneHopImporters: string[], hubs: { file: string, tests: string[] }[] }}
 */
export function relatedTests({ changed, repoFiles, tests, readText }) {
  const isTest = new Set(tests);
  const targets = changed.filter((file) => !isTest.has(file));
  // The changed list too, so a test that loads a deleted file is chosen.
  const files = new Set([...repoFiles, ...changed]);
  const memo = (make) => {
    const known = new Map();
    return (key) => {
      if (!known.has(key)) {
        known.set(key, make(key));
      }
      return known.get(key);
    };
  };
  const textOf = memo((file) => (isTest.has(file) || isScanned(file) ? readText(file) : ''));
  const imports = memo((file) => importsOf(file, textOf(file), files));
  const pathText = memo((file) => readerText(textOf(file)));
  const textWithoutLoads = memo((file) => readerText(textOf(file).replace(loadRe, ' ')));
  const readsDisk = (file) => readsDiskRe.test(textOf(file));
  const startedScripts = memo((file) => {
    if (!file.endsWith('.sh') && !startsProgramsRe.test(textOf(file))) {
      return [];
    }
    const named = pathText(file).match(scriptPathRe) ?? [];
    return named.flatMap((name) => [name, `backend/${name}`]).filter((name) => files.has(name));
  });
  // A test's own text plus that of its helpers and the scripts it starts.
  const partsOf = memo((test) => {
    const parts = new Set([test]);
    for (const file of parts) {
      for (const next of [...imports(file), ...startedScripts(file)]) {
        if (supportRe.test(next)) {
          parts.add(next);
        }
      }
    }
    return [...parts];
  });

  const hubs = [];
  const unlessHub = (file, found) => {
    if (found.length > hubLimit) {
      hubs.push({ file, tests: found });
      return [];
    }
    return found;
  };
  const chosenBy = (file, loads) => unlessHub(file, tests.filter(loads));

  const isData = (file) => !codeRe.test(file) || file.startsWith('frontend/public/');
  const data = targets.filter(isData);
  const folderReaders = [];
  if (data.length > 0) {
    const changedData = new Set(data);
    const { folders, own } = diskNames(data, files);
    const namesOwn = namesOneOf(own);
    const namesFolder = namesOneOf(folders);
    const gameCode = repoFiles.filter(
      (file) => isScanned(file) && !isTest.has(file) && !supportRe.test(file)
    );
    // Game code that names the folder: its exported constants, then its own reads.
    const naming = namesFolder ? gameCode.filter((file) => namesFolder.test(pathText(file))) : [];
    const constants = naming.flatMap((file) =>
      [...pathText(file).matchAll(/\bexport const (\w+)\s*=([^;]*);/g)]
        .filter(([, , value]) => namesFolder.test(value))
        .map(([, name]) => name)
    );
    const usesConstant = constants.length > 0 && new RegExp(`\\b(?:${constants.join('|')})\\b`);
    const knownFolders = foldersOf(files);
    // Lists some folder without naming any in this repository: it could be ours.
    const listsUnnamed = (parts) =>
      parts.some((file) => listsFoldersRe.test(textOf(file))) &&
      !parts.some((file) => namesKnownPath(pathText(file), knownFolders));

    folderReaders.push(
      ...tests.filter((test) => {
        const parts = partsOf(test);
        return (
          parts.some((file) => [...imports(file)].some((loaded) => changedData.has(loaded))) ||
          (usesConstant && parts.some((file) => usesConstant.test(textOf(file)))) ||
          parts.some((file) => namesFolder?.test(pathText(file))) ||
          // One name alone (`arabian.webp`, `public`) also stands for other things.
          (parts.some(readsDisk) &&
            (parts.some((file) => namesOwn.test(pathText(file))) || listsUnnamed(parts)))
        );
      }),
      ...naming
        .filter(readsDisk)
        .flatMap((file) =>
          chosenBy(file, (test) => partsOf(test).some((part) => imports(part).has(file)))
        )
    );
  }

  const code = targets.filter((file) => codeRe.test(file));
  const namesCode = namesOneOf(diskNames(code, files).own);
  const codeReaders = namesCode
    ? tests.filter((test) => {
        const parts = partsOf(test);
        return parts.some(readsDisk) && parts.some((f) => namesCode.test(textWithoutLoads(f)));
      })
    : [];
  const directImporters = code.flatMap((file) =>
    chosenBy(file, (test) =>
      supportRe.test(file) ? partsOf(test).includes(file) : imports(test).has(file)
    )
  );

  const frontendCode = code.filter((file) => frontendCodeRe.test(file));
  const middles = repoFiles.filter((file) => frontendCodeRe.test(file) && !isTest.has(file));
  const oneHopImporters = frontendCode.flatMap((file) => {
    const users = middles.filter((middle) => imports(middle).has(file));
    return tests.filter((test) => users.some((user) => imports(test).has(user)));
  });

  const unique = (list) => [...new Set(list)].sort();
  return {
    folderReaders: unique([...folderReaders, ...codeReaders]),
    directImporters: unique(directImporters),
    oneHopImporters: unique(oneHopImporters),
    hubs,
  };
}
