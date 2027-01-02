/**
 * The game-wide lock doctrine check, rule 8 (Equoria-yaagy.7): a table lock the live game takes
 * itself, on a schedule, is declared in the allowlist's liveTableLocks. Nearly every suite loads
 * such a module through the app, which is no reach; a shared test file that reaches the lock, also
 * through a helper, is refused.
 *
 * The planted cases write a throwaway tree in an OS temp directory (never inside the repo) and
 * remove it afterwards. Reads files only, so it opts out of the lock.
 *
 * @gameWideLock none
 */

import { afterEach, describe, expect, it } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  loadAllowlist,
  longestLiveTableLockMs,
  scanGameWideLock,
} from '../../scripts/doctrine-checks/check-game-wide-lock-exclusive.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tempRoots = [];
const exclusiveHeader = '/**\n * Folds every result.\n *\n * @gameWideLock exclusive\n */\n';
const suite = 'backend/__tests__/planted.test.mjs';
const helper = 'backend/__tests__/helpers/plantedHelper.mjs';
const service = 'backend/modules/boards/services/totals.mjs';
const barrel = 'backend/modules/boards/index.mjs';
const lockLine = 'await tx.$executeRaw`LOCK TABLE "results" IN SHARE ROW EXCLUSIVE MODE`;';

const live = {
  [service]: [
    'const lockTransaction = { timeout: 2_000 };',
    'async function highestId(prisma) {',
    '  return prisma.$transaction(async tx => {',
    `    ${lockLine}`,
    '  }, lockTransaction);',
    '}',
    'export async function foldCareerTotals(prisma) {',
    '  return highestId(prisma);',
    '}',
    '',
  ].join('\n'),
  [barrel]: "export { foldCareerTotals } from './services/totals.mjs';\n",
  'backend/app.mjs': "import * as boards from './modules/boards/index.mjs';\nexport default boards;\n",
};
const entry = {
  file: service,
  texts: [lockLine],
  function: 'highestId',
  entryPoints: ['foldCareerTotals'],
  holdsAtMostMs: 2_000,
  holdLimitText: 'const lockTransaction = { timeout: 2_000 };',
  namedAt: [
    {
      file: service,
      texts: [
        'async function highestId(prisma) {',
        'export async function foldCareerTotals(prisma) {',
        'return highestId(prisma);',
      ],
    },
    { file: barrel, texts: ["export { foldCareerTotals } from './services/totals.mjs';"] },
  ],
  reason: 'the fold, twice a day',
};

function makeTempTree(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gameWideLockLiveTableLocks-'));
  tempRoots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return root;
}

/** What the check says about the live files and these, with the entry (or another in its place). */
function scan(files, declared = entry) {
  const allowlist = { calls: [], exclusive: [], liveTableLocks: [declared] };
  return scanGameWideLock(makeTempTree({ ...live, ...files }), allowlist).violations;
}
const kinds = violations => violations.map(v => `${v.file}:${v.line} ${v.kind}`);
const usesHelper = "import { run } from './helpers/plantedHelper.mjs';\nit('runs', () => run());\n";

afterEach(() => {
  while (tempRoots.length > 0) {
    fs.rmSync(tempRoots.pop(), { recursive: true, force: true });
  }
});

describe('game-wide lock doctrine check, rule 8: live table locks (Equoria-yaagy.7)', () => {
  it('a shared suite that only loads the module through the app is no reach, nor is a title or comment', () => {
    const loads = [
      "import app from '../app.mjs';",
      '// foldCareerTotals is not called here',
      "it('leaves foldCareerTotals alone', () => app);",
      '',
    ].join('\n');
    expect(scan({ [suite]: loads })).toEqual([]);
  });

  it.each([
    ['calls it', "import { foldCareerTotals } from '../../app.mjs';\nexport const run = () => foldCareerTotals();\n"],
    ['passes it on', "export { foldCareerTotals as run } from '../../modules/boards/index.mjs';\n"],
    ['names it anew', "import * as b from '../../app.mjs';\nconst { foldCareerTotals: run } = b;\nexport { run };\n"],
    ['reads it by a quoted key', "import b from '../../app.mjs';\nexport const run = () => b['foldCareerTotals']();\n"],
    ['runs a registry job', "import '../../app.mjs';\nexport const run = job => job.run();\n"],
    [
      'starts the scheduler',
      "import cron from '../../services/cronJobs.mjs';\nexport const run = () => cron.start();\n",
    ],
  ])('a shared suite whose helper %s is refused, and passes once it is exclusive', (_how, text) => {
    const violations = scan({ [suite]: usesHelper, [helper]: text });
    expect(kinds(violations)).toEqual([`${suite}:1 tableLockWithoutExclusive`]);
    expect(violations[0].message).toContain(`${suite} -> ${helper}:`);
    expect(violations[0].message).toContain('live table lock');

    expect(scan({ [suite]: `${exclusiveHeader}${usesHelper}`, [helper]: text })).toEqual([]);
  });

  it('a helper behind a helper is followed', () => {
    const violations = scan({
      [suite]: usesHelper,
      [helper]: "export { run } from './deeper.mjs';\n",
      'backend/__tests__/helpers/deeper.mjs':
        "import { foldCareerTotals } from '../../modules/boards/index.mjs';\nexport const run = () => foldCareerTotals();\n",
    });
    expect(kinds(violations)).toEqual([`${suite}:1 tableLockWithoutExclusive`]);
  });

  it('a shared suite that calls it itself is refused', () => {
    const direct = "import { foldCareerTotals } from '../app.mjs';\nit('folds', () => foldCareerTotals());\n";
    expect(kinds(scan({ [suite]: direct }))).toEqual([
      `${suite}:2 allRowWithoutExclusive`,
      `${suite}:1 tableLockWithoutExclusive`,
    ]);
  });

  it('a new live function around it must be declared: until then every suite that loads it is refused', () => {
    const loads = "import app from '../app.mjs';\nit('reads', () => app);\n";
    const wrapped = `${live[service]}export const foldNow = prisma => highestId(prisma);\n`;
    const violations = scan({ [suite]: loads, [service]: wrapped });
    expect(kinds(violations)).toEqual([`${suite}:1 tableLockWithoutExclusive`]);
    expect(violations[0].message).toContain(`${service}:10`);
  });

  it.each([
    [
      'hands the job to runScheduled',
      "import cron from '../../services/cronJobs.mjs';\nexport const run = job => cron.runScheduled(job);\n",
    ],
    [
      'passes runScheduled on',
      "import cron from '../../services/cronJobs.mjs';\nexport const run = cron.runScheduled.bind(cron);\n",
    ],
    [
      'starts the scheduler as the server does',
      "import { initializeCronJobs } from '../../services/cronJobService.mjs';\nexport const run = () => initializeCronJobs();\n",
    ],
    [
      'runs the job under a name of its own',
      "import fold from '../../services/jobs/foldJob.mjs';\nexport const run = () => fold.run();\n",
    ],
    [
      'takes the job from the registry first',
      "import { cronJobRegistry } from '../../services/jobs/index.mjs';\nconst fold = cronJobRegistry.find(({ jobName }) => jobName === 'fold');\nexport const run = () => fold.run();\n",
    ],
    [
      'runs the whole registry',
      "import { cronJobRegistry } from '../../services/jobs/index.mjs';\nexport const run = async () => {\n  for (const each of cronJobRegistry) await each.run();\n};\n",
    ],
  ])('a shared suite whose helper %s is refused, and passes once it is exclusive', (_how, text) => {
    expect(kinds(scan({ [suite]: usesHelper, [helper]: text }))).toEqual([`${suite}:1 tableLockWithoutExclusive`]);
    expect(scan({ [suite]: `${exclusiveHeader}${usesHelper}`, [helper]: text })).toEqual([]);
  });

  it('a shared suite that runs a registered job under a name of its own is refused', () => {
    const direct = "import fold from '../services/jobs/foldJob.mjs';\nit('folds', () => fold.run());\n";
    expect(kinds(scan({ [suite]: direct }))).toEqual([`${suite}:2 allRowWithoutExclusive`]);
  });

  describe('a live script that runs the lock for its caller', () => {
    const script = 'backend/scripts/rebuild.mjs';
    const pinned = ["import { foldCareerTotals } from '../modules/boards/index.mjs';", 'foldCareerTotals();'];
    const declared = { ...entry, namedAt: [...entry.namedAt, { file: script, texts: pinned }] };
    const wrapped = rest => `${pinned[0]}\n${rest}\n`;
    const problems = text => scan({ [script]: text }, declared);

    it.each([
      ['a function', 'foldAlone', 'export async function foldAlone() {\n  foldCareerTotals();\n}'],
      ['an arrow', 'foldAlone', 'export const foldAlone = () =>\n  foldCareerTotals();'],
      [
        'a function exported further down',
        'foldAlone',
        'function foldAlone() {\n  foldCareerTotals();\n}\nexport { foldAlone };',
      ],
      [
        'a function around a private one',
        'foldAlone',
        'function inner() {\n  foldCareerTotals();\n}\nexport const foldAlone = () => inner();',
      ],
      ['a method', 'foldAlone', 'export class Totals {\n  async foldAlone() {\n    foldCareerTotals();\n  }\n}'],
      ['a default with no name', 'default', 'export default () =>\n  foldCareerTotals();'],
    ])('%s is refused until it is an entry point, though its lines are declared', (_what, name, rest) => {
      const violations = problems(wrapped(rest));
      expect(kinds(violations)).toEqual([`${script}:0 liveTableLock`]);
      expect(violations[0].message).toContain(`${name} runs the lock and is not in its entryPoints`);
    });

    it('a function nothing else can call, and a job descriptor, are no entry points', () => {
      expect(problems(wrapped('async function main() {\n  foldCareerTotals();\n}\nawait main();'))).toEqual([]);
      expect(problems(wrapped('export default Object.freeze({\n  run: () =>\n    foldCareerTotals();\n});'))).toEqual(
        [],
      );
    });
  });

  it('in the repository the rebuild under the job lock counts, called by a suite or by its helper', () => {
    const rebuild = 'backend/scripts/rebuildCareerTotals.mjs';
    const { liveTableLocks } = loadAllowlist();
    const files = {};
    for (const { file, namedAt } of liveTableLocks) {
      for (const live of [file, ...namedAt.map(named => named.file)]) {
        files[live] = fs.readFileSync(path.join(repoRoot, live), 'utf8');
      }
    }
    const found = planted => {
      const root = makeTempTree({ ...files, ...planted });
      return kinds(scanGameWideLock(root, { calls: [], exclusive: [], liveTableLocks }).violations);
    };
    expect(Object.keys(files)).toContain(rebuild);
    expect(found({})).toEqual([]);
    const direct =
      "import { rebuildAlone } from '../scripts/rebuildCareerTotals.mjs';\nit('x', () => rebuildAlone());\n";
    expect(found({ [suite]: direct })).toEqual([
      `${suite}:2 allRowWithoutExclusive`,
      `${suite}:1 tableLockWithoutExclusive`,
    ]);
    const through =
      "import { rebuildAlone } from '../../scripts/rebuildCareerTotals.mjs';\nexport const run = () => rebuildAlone();\n";
    expect(found({ [suite]: usesHelper, [helper]: through })).toEqual([`${suite}:1 tableLockWithoutExclusive`]);
  });

  it('an entry that no longer fits the code fails', () => {
    const messages = (files, declared) => scan(files, declared).map(({ message }) => message);
    expect(messages({}, { ...entry, function: 'foldCareerTotals' })).toContainEqual(
      expect.stringContaining('the lock line stands in highestId, not in foldCareerTotals'),
    );
    expect(messages({}, { ...entry, holdsAtMostMs: 1_000 })).toEqual([
      expect.stringContaining('its holdLimitText does not say 1000'),
    ]);
    const longer = live[service].replace('2_000', '9_000');
    expect(messages({ [service]: longer })).toEqual([expect.stringContaining('no line of the file')]);
    expect(messages({}, { ...entry, entryPoints: ['foldCareerTotals', 'foldNow'] })).toEqual([
      expect.stringContaining('foldNow is not in allRowEntryPoints'),
    ]);
    const extra = { file: barrel, texts: [...entry.namedAt[1].texts, 'foldCareerTotals,'] };
    expect(messages({}, { ...entry, namedAt: [entry.namedAt[0], extra] })).toEqual([
      expect.stringContaining('liveTableLocks namedAt entry pins text that matches no line'),
    ]);
  });

  it('an entry needs every part, a short hold, and live files only', () => {
    const load = declared => () => {
      const root = makeTempTree({ 'allowlist.json': JSON.stringify({ liveTableLocks: [declared] }) });
      return loadAllowlist(path.join(root, 'allowlist.json'));
    };
    expect(load(entry)().liveTableLocks).toEqual([entry]);
    for (const part of Object.keys(entry)) {
      expect(load({ ...entry, [part]: undefined })).toThrow(/liveTableLocks/);
    }
    expect(load({ ...entry, holdsAtMostMs: longestLiveTableLockMs + 1 })).toThrow(/liveTableLocks/);
    expect(load({ ...entry, file: suite })).toThrow(/never a test file or helper/);
    const inHelper = { file: helper, texts: ['foldCareerTotals();'] };
    expect(load({ ...entry, namedAt: [...entry.namedAt, inHelper] })).toThrow(/never a test file or helper/);
  });

  it('in the repository the career totals lock is declared here, not as text that is never run', () => {
    const { liveTableLocks, tableLockText } = loadAllowlist();
    const file = 'backend/modules/leaderboards/services/careerTotals.mjs';
    expect(liveTableLocks.map(declared => declared.file)).toContain(file);
    expect(tableLockText.map(declared => declared.file)).not.toContain(file);
    const { violations, files } = scanGameWideLock(repoRoot);
    expect(violations).toEqual([]);
    const fold = files.find(f => f.file === 'backend/__tests__/careerTotalsFold.integration.test.mjs');
    expect(fold).toMatchObject({ mode: 'exclusive', tableLock: expect.anything() });
  });
});
