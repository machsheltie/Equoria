/**
 * The game-wide lock doctrine check (Equoria-g750f.7): a backend test file that
 * runs a job over every player's rows must hold the game-wide suite lock
 * exclusive, and only such files may.
 *
 * The clean-tree case scans the real repository. The planted cases write a
 * throwaway tree in an OS temp directory (never inside the repo) and remove it
 * afterwards. The pragma reader is checked against Jest's own docblock parser,
 * the one that hands the pragma to the test environment.
 *
 * Reads files only, so it opts out of the lock.
 *
 * @gameWideLock none
 */

import { describe, it, expect, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import {
  allRowEntryPoints,
  allRowRouteRegistrations,
  checkCronCatalog,
  checkRouteCatalog,
  findAllRowCallSites,
  findAllRowCalls,
  loadAllowlist,
  readGameWideLockPragma,
  scanGameWideLock,
  scopableEntryPoints,
} from '../../scripts/doctrine-checks/check-game-wide-lock-exclusive.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const jestDocblock = createRequire(path.join(repoRoot, 'node_modules', 'jest-runner', 'package.json'))('jest-docblock');
const noAllowlist = { calls: [], exclusive: [] };
const tempRoots = [];

const exclusiveHeader = '/**\n * Runs the foaling pass.\n *\n * @gameWideLock exclusive\n */\n';

function makeTempTree(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gameWideLockDoctrine-'));
  tempRoots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return root;
}

const kinds = result => result.violations.map(v => `${v.file}:${v.line} ${v.kind}`);

afterEach(() => {
  while (tempRoots.length > 0) {
    fs.rmSync(tempRoots.pop(), { recursive: true, force: true });
  }
});

describe('game-wide lock doctrine check (Equoria-g750f.7)', () => {
  it('passes on the clean repository tree', () => {
    expect(scanGameWideLock(repoRoot).violations).toEqual([]);
  });

  it('fails a shared file that runs an all-row job, and passes it once it is exclusive', () => {
    const body = "import { runFoalingJob } from 'x';\nit('foals', async () => {\n  await runFoalingJob();\n});\n";
    const shared = makeTempTree({ 'backend/modules/horses/__tests__/foal.test.mjs': body });
    expect(kinds(scanGameWideLock(shared, noAllowlist))).toEqual([
      'backend/modules/horses/__tests__/foal.test.mjs:3 allRowWithoutExclusive',
    ]);

    const exclusive = makeTempTree({ 'backend/modules/horses/__tests__/foal.test.mjs': exclusiveHeader + body });
    expect(kinds(scanGameWideLock(exclusive, noAllowlist))).toEqual([]);
  });

  it('allows a scoped call and fails the same entry point unscoped', () => {
    const root = makeTempTree({
      'backend/__tests__/scoped.test.mjs': [
        'await processWeeklySalaries(now, { userId: user.id });',
        'await executeClosedShows({ body: { showIds: [show.id] } }, res);',
        'await runNightlyTraitReveal({',
        '  rng,',
        '  horseIds: [horse.id],',
        '});',
        'await processWeeklyCareerProgression(owner.id);',
        '',
      ].join('\n'),
      'backend/__tests__/unscoped.test.mjs': [
        'await processWeeklySalaries(now);',
        'await executeClosedShows({ body: {} }, res);',
        'await processWeeklyCareerProgression();',
        '',
      ].join('\n'),
    });
    expect(kinds(scanGameWideLock(root, noAllowlist))).toEqual([
      'backend/__tests__/unscoped.test.mjs:1 allRowWithoutExclusive',
      'backend/__tests__/unscoped.test.mjs:2 allRowWithoutExclusive',
      'backend/__tests__/unscoped.test.mjs:3 allRowWithoutExclusive',
    ]);
  });

  it('counts the all-row routes and cron registry job runs', () => {
    const source = [
      'await post(`${staffApi}/time-back/apply`, owner, body);',
      'await post(`${staffApi}/time-back/${id}/undo`, owner, body);',
      "await post('/api/v1/admin/foaling/trigger', admin, {});",
      'const summary = await retentionJob.run(cronJobService);',
      'await cleanup.run();',
      "await post('/api/v1/admin/horses/42/set-age', owner, {});",
      '',
    ].join('\n');
    expect(findAllRowCalls(source)).toEqual([
      { entryPoint: 'route time-back apply', line: 1 },
      { entryPoint: 'route time-back undo', line: 2 },
      { entryPoint: 'route foaling trigger', line: 3 },
      { entryPoint: 'cron registry job run', line: 4 },
    ]);
  });

  it('does not count a job named in a comment or a test title', () => {
    const source = [
      '// runFoalingJob() would foal every mare',
      '/* transitionElectionStatuses() */',
      "describe('executeOvernightShows()', () => {",
      "  it('runs processRiderRetirement() elsewhere', () => {});",
      '});',
      '',
    ].join('\n');
    expect(findAllRowCalls(source)).toEqual([]);
  });

  it('fails an exclusive file that runs no all-row job, unless the allowlist names it', () => {
    const files = { 'backend/__tests__/reader.test.mjs': `${exclusiveHeader}it('reads', () => {});\n` };
    expect(kinds(scanGameWideLock(makeTempTree(files), noAllowlist))).toEqual([
      'backend/__tests__/reader.test.mjs:1 exclusiveWithoutAllRowJob',
    ]);
    const allowed = { calls: [], exclusive: [{ file: 'backend/__tests__/reader.test.mjs', reason: 'planted' }] };
    expect(kinds(scanGameWideLock(makeTempTree(files), allowed))).toEqual([]);
  });

  it('fails a misplaced, repeated or unknown pragma and a manual game-wide key', () => {
    const root = makeTempTree({
      'backend/__tests__/late.test.mjs': "import x from 'y';\n/**\n * @gameWideLock exclusive\n */\n",
      'backend/__tests__/twice.test.mjs': '/**\n * @gameWideLock exclusive\n * @gameWideLock shared\n */\n',
      'backend/__tests__/typo.test.mjs': '/**\n * @gameWideLock exclusiv\n */\n',
      'backend/__tests__/manual.test.mjs': 'const lock = advisorySuiteLock(gameWideSuiteKey);\n',
    });
    expect(kinds(scanGameWideLock(root, noAllowlist))).toEqual([
      'backend/__tests__/late.test.mjs:1 pragma',
      'backend/__tests__/manual.test.mjs:1 manualLock',
      'backend/__tests__/twice.test.mjs:1 pragma',
      'backend/__tests__/typo.test.mjs:1 pragma',
    ]);
  });

  it('skips an allowlisted call and fails an allowlist entry that matches nothing', () => {
    const root = makeTempTree({
      'backend/__tests__/authz.test.mjs': "await post('/api/v1/admin/foaling/trigger', player, {});\n",
    });
    const allowlist = {
      calls: [
        { file: 'backend/__tests__/authz.test.mjs', entryPoint: 'route foaling trigger', reason: 'refused' },
        { file: 'backend/__tests__/gone.test.mjs', entryPoint: 'runFoalingJob', reason: 'stale' },
      ],
      exclusive: [],
    };
    expect(kinds(scanGameWideLock(root, allowlist))).toEqual(['backend/__tests__/gone.test.mjs:0 staleAllowlist']);
  });

  it('reads the pragma exactly as Jest hands it to the test environment', () => {
    const sources = [
      '',
      "import x from 'y';\n",
      '/** One line. */\n',
      '/** @gameWideLock exclusive */\n',
      '/**\n * Text first.\n *\n * @gameWideLock exclusive\n */\n',
      '/**\n * @jest-environment node\n * @gameWideLock none\n */\n',
      '#!/usr/bin/env node\n/**\n * @gameWideLock exclusive\n */\n',
      '\n\n/*\n * @gameWideLock exclusive\n */\n',
    ];
    for (const source of sources) {
      const jestValue = jestDocblock.parse(jestDocblock.extract(source)).gameWideLock;
      expect({ source, mode: readGameWideLockPragma(source).mode }).toEqual({ source, mode: jestValue ?? 'shared' });
    }
  });

  it('names only entry points that exist in the backend', () => {
    const sourceFiles = [];
    const walk = dir => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (['node_modules', '__tests__', 'tests', 'coverage', '.jest-cache'].includes(entry.name)) {
          continue;
        }
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.name.endsWith('.mjs')) {
          sourceFiles.push(fs.readFileSync(full, 'utf8'));
        }
      }
    };
    walk(path.join(repoRoot, 'backend'));
    const helpers = fs.readFileSync(
      path.join(repoRoot, 'backend/modules/staff/__tests__/helpers/timeBackFixtures.mjs'),
      'utf8',
    );
    const all = sourceFiles.join('\n') + helpers;
    const missing = [...allRowEntryPoints, ...Object.keys(scopableEntryPoints)].filter(
      name => !new RegExp(`(function\\s+${name}\\b|\\b${name}\\s*[(:=])`).test(all),
    );
    expect(missing).toEqual([]);
  });
});

describe('game-wide lock doctrine check: catalog, allowlist pins, pragma parity, none (Equoria-umw66)', () => {
  it('catalogues the purges under the cron wrappers, the manual triggers and the scheduler starters', () => {
    const source = [
      'await staff.purgeStaleStaffCheckinRecords(new Date());',
      'await purgeSettledEmails(now);',
      'await purgeExpiredDocCoverageSnapshots({ retentionDays: 1, now });',
      'await backfillRiderRetirementSchedules({});',
      'await triggerTokenCleanup();',
      'await triggerSalaryProcessing();',
      'await triggerRiderTrainerRetirement();',
      'initializeCronJobs();',
      'await settleDueConformationShows({ now });',
      'await settleDueConformationShows({ now, showIds: [show.id] });',
      'await runEmailOutbox({ clock });',
      'await runEmailOutbox({ clock, keys });',
      '',
    ].join('\n');
    expect(findAllRowCalls(source)).toEqual([
      { entryPoint: 'purgeStaleStaffCheckinRecords', line: 1 },
      { entryPoint: 'purgeSettledEmails', line: 2 },
      { entryPoint: 'purgeExpiredDocCoverageSnapshots', line: 3 },
      { entryPoint: 'backfillRiderRetirementSchedules', line: 4 },
      { entryPoint: 'triggerTokenCleanup', line: 5 },
      { entryPoint: 'triggerSalaryProcessing', line: 6 },
      { entryPoint: 'triggerRiderTrainerRetirement', line: 7 },
      { entryPoint: 'initializeCronJobs', line: 8 },
      { entryPoint: 'settleDueConformationShows (unscoped)', line: 9 },
      { entryPoint: 'runEmailOutbox (unscoped)', line: 11 },
    ]);
  });

  // POST /admin/cron/start and /stop were retired (q158, q377, Equoria-s6cd0):
  // they answer the route-not-found 404 (retiredDuplicateRoutes proves it), so a
  // request to them starts nothing. The scheduler start itself still counts.
  it('does not count a request to the retired cron start and stop routes', () => {
    const source = [
      "await post('/api/v1/admin/cron/start', admin, {});",
      "['post', '/api/v1/admin/cron/stop', {}],",
      'cronJobService.start();',
      '',
    ].join('\n');
    expect(findAllRowCalls(source)).toEqual([{ entryPoint: 'cron scheduler start', line: 3 }]);
  });

  it('counts a scheduler start under whatever name the file imports the cron service as', () => {
    const source = [
      "import legacyCron from '../services/cronJobs.mjs';",
      "import { default as aliasCron } from '@services/cronJobs.mjs';",
      'legacyCron.start();',
      'aliasCron.start();',
      'cronJobService.start();',
      'server.start();',
      'legacyCron.stop();',
      '',
    ].join('\n');
    expect(findAllRowCalls(source)).toEqual([
      { entryPoint: 'cron scheduler start', line: 3 },
      { entryPoint: 'cron scheduler start', line: 4 },
      { entryPoint: 'cron scheduler start', line: 5 },
    ]);
  });

  it('counts a route held in a constant at every reference, and only a constant whose initializer is the route', () => {
    const source = [
      "const RUN = '/api/v1/staff/payroll/grooms/run';",
      'const res = await post(RUN, owner);',
      'expect(res.status).toBe(403);',
      'const AGE =',
      "  '/api/v1/admin/horses/age';",
      'await post(AGE, owner);',
      "const reply = await post('/api/v1/admin/foaling/trigger', admin, {});",
      'expect(reply.status).toBe(200);',
      '',
    ].join('\n');
    expect(findAllRowCallSites(source)).toEqual([
      { entryPoint: 'route groom payroll run', line: 1, text: "const RUN = '/api/v1/staff/payroll/grooms/run';" },
      { entryPoint: 'route groom payroll run', line: 2, text: 'const res = await post(RUN, owner);' },
      { entryPoint: 'route age every horse', line: 5, text: "'/api/v1/admin/horses/age';" },
      { entryPoint: 'route age every horse', line: 6, text: 'await post(AGE, owner);' },
      {
        entryPoint: 'route foaling trigger',
        line: 7,
        text: "const reply = await post('/api/v1/admin/foaling/trigger', admin, {});",
      },
    ]);
  });

  it('covers only the pinned call lines of an allowlisted file, once each', () => {
    const refused = "await post('/api/v1/admin/horses/age', player, {});";
    const root = makeTempTree({
      'backend/__tests__/ageAuthz.test.mjs': [
        refused,
        refused,
        "await post('/api/v1/admin/horses/age', owner, {});",
        '',
      ].join('\n'),
    });
    const pinnedOnce = {
      calls: [
        {
          file: 'backend/__tests__/ageAuthz.test.mjs',
          entryPoint: 'route age every horse',
          calls: [refused],
          reason: 'refused',
        },
      ],
      exclusive: [],
    };
    // The second identical line and the owner's call are not covered.
    expect(kinds(scanGameWideLock(root, pinnedOnce))).toEqual([
      'backend/__tests__/ageAuthz.test.mjs:2 allRowWithoutExclusive',
      'backend/__tests__/ageAuthz.test.mjs:3 allRowWithoutExclusive',
    ]);

    const pinnedAll = {
      calls: [
        {
          file: 'backend/__tests__/ageAuthz.test.mjs',
          entryPoint: 'route age every horse',
          calls: [refused, refused, "await post('/api/v1/admin/horses/age', owner, {});"],
          reason: 'refused',
        },
      ],
      exclusive: [],
    };
    expect(kinds(scanGameWideLock(root, pinnedAll))).toEqual([]);

    const pinnedGone = {
      calls: [
        {
          file: 'backend/__tests__/ageAuthz.test.mjs',
          entryPoint: 'route age every horse',
          calls: [refused, refused, "await post('/api/v1/admin/horses/age', owner, {});", 'await post(gone);'],
          reason: 'refused',
        },
      ],
      exclusive: [],
    };
    const stale = scanGameWideLock(root, pinnedGone).violations;
    expect(stale.map(v => v.kind)).toEqual(['staleAllowlist']);
    expect(stale[0].message).toContain('"await post(gone);"');
  });

  it('refuses an allowlist call entry that does not pin its call lines, and a cron name without a reason', () => {
    const write = content => {
      const root = makeTempTree({ 'allowlist.json': JSON.stringify(content) });
      return path.join(root, 'allowlist.json');
    };
    const entry = { file: 'backend/__tests__/a.test.mjs', entryPoint: 'runFoalingJob', reason: 'r' };
    expect(() => loadAllowlist(write({ scopedOrRefusedCalls: [entry] }))).toThrow(/pins the exact trimmed text/);
    expect(() => loadAllowlist(write({ scopedOrRefusedCalls: [{ ...entry, calls: [] }] }))).toThrow(
      /pins the exact trimmed text/,
    );
    expect(() => loadAllowlist(write({ scopedOrRefusedCalls: [{ ...entry, calls: ['  runFoalingJob();'] }] }))).toThrow(
      /pins the exact trimmed text/,
    );
    expect(
      loadAllowlist(write({ scopedOrRefusedCalls: [{ ...entry, calls: ['runFoalingJob();'] }] })).calls,
    ).toHaveLength(1);
    expect(() => loadAllowlist(write({ cronNamesNotAllRow: [{ name: 'stop', reason: ' ' }] }))).toThrow(
      /a name and a reason/,
    );
  });

  it('reads the two pragma edge cases the way Jest hands them to the test environment', () => {
    const runOn = '/**\n * @gameWideLock exclusive\n * Runs the foaling pass.\n */\n';
    const noted = '/**\n * @gameWideLock exclusive // foals every mare\n */\n';
    const colon = '/**\n * @gameWideLock: exclusive\n */\n';
    expect(jestDocblock.parse(jestDocblock.extract(runOn)).gameWideLock).toBe('exclusive Runs the foaling pass.');
    expect(readGameWideLockPragma(runOn).problems).toEqual([expect.stringContaining('is not one of')]);
    expect(jestDocblock.parse(jestDocblock.extract(noted)).gameWideLock).toBe('exclusive');
    expect(readGameWideLockPragma(noted)).toEqual({ mode: 'exclusive', explicit: true, problems: [] });
    expect(jestDocblock.parse(jestDocblock.extract(colon)).gameWideLock).toBeUndefined();
    expect(readGameWideLockPragma(colon).problems).toEqual([expect.stringContaining('does not read as the pragma')]);
  });

  it('fails a test file that sets @jest-environment', () => {
    const root = makeTempTree({
      'backend/__tests__/own.test.mjs': "/**\n * @jest-environment node\n */\nit('x', () => {});\n",
      'backend/__tests__/plain.test.mjs': "it('x', () => {});\n",
    });
    expect(kinds(scanGameWideLock(root, noAllowlist))).toEqual([
      'backend/__tests__/own.test.mjs:1 environmentOverride',
    ]);
  });

  it('fails a none file whose imports reach the database, and passes one that only reads files', () => {
    const none = '/**\n * @gameWideLock none\n */\n';
    const root = makeTempTree({
      'packages/database/prismaClient.mjs': 'export default {};\n',
      'backend/__tests__/helpers/readsDb.mjs': "import pg from 'pg';\nexport const client = pg;\n",
      'backend/__tests__/helpers/pure.mjs': "import fs from 'node:fs';\nexport const read = fs.readFileSync;\n",
      'backend/__tests__/direct.test.mjs': `${none}import prisma from '../../packages/database/prismaClient.mjs';\n`,
      'backend/__tests__/alias.test.mjs': `${none}const prisma = await import('@prisma-client');\n`,
      'backend/__tests__/transitive.test.mjs': `${none}import { client } from './helpers/readsDb.mjs';\n`,
      'backend/__tests__/computed.test.mjs': `${none}const mod = await import(name);\n`,
      'backend/__tests__/missing.test.mjs': `${none}import { gone } from './helpers/gone.mjs';\n`,
      'backend/__tests__/reader.test.mjs': `${none}import { read } from './helpers/pure.mjs';\nimport path from 'node:path';\n`,
      'backend/__tests__/planted.test.mjs': `${none}const planted = "import prisma from '../../packages/database/prismaClient.mjs';";\n`,
      'backend/__tests__/sharedDb.test.mjs': "import prisma from '../../packages/database/prismaClient.mjs';\n",
      'backend/__tests__/spawns.test.mjs': `${none}import { spawnSync } from 'node:child_process';\n`,
      // A none file that runs a job: caught by the database rule (rule 6),
      // which is what holds a none file, not by the all-row call rule.
      'backend/modules/horses/foaling.mjs':
        "import prisma from '../../../packages/database/prismaClient.mjs';\nexport async function runFoalingJob() {}\n",
      'backend/__tests__/foals.test.mjs': `${none}import { runFoalingJob } from '../modules/horses/foaling.mjs';\nawait runFoalingJob();\n`,
    });
    const result = scanGameWideLock(root, noAllowlist);
    expect(kinds(result)).toEqual([
      'backend/__tests__/alias.test.mjs:1 noneTouchesDatabase',
      'backend/__tests__/computed.test.mjs:1 noneTouchesDatabase',
      'backend/__tests__/direct.test.mjs:1 noneTouchesDatabase',
      'backend/__tests__/foals.test.mjs:1 noneTouchesDatabase',
      'backend/__tests__/missing.test.mjs:1 noneTouchesDatabase',
      'backend/__tests__/spawns.test.mjs:1 noneTouchesDatabase',
      'backend/__tests__/transitive.test.mjs:1 noneTouchesDatabase',
    ]);
    const transitive = result.violations.find(v => v.file === 'backend/__tests__/transitive.test.mjs');
    expect(transitive.message).toContain(
      'backend/__tests__/transitive.test.mjs -> backend/__tests__/helpers/readsDb.mjs:1 loads pg',
    );
  });

  it('fails a none file that loads the database or a process through another loader (review 1 minor 1)', () => {
    const none = '/**\n * @gameWideLock none\n */\n';
    const nodeModule = "import { createRequire } from 'node:module';\n";
    const root = makeTempTree({
      'backend/__tests__/boundLoader.test.mjs': `${none}${nodeModule}const load = createRequire(import.meta.url);\nconst pg = load('pg');\n`,
      'backend/__tests__/passedLoader.test.mjs': `${none}${nodeModule}const make = createRequire;\n`,
      'backend/__tests__/requireActual.test.mjs': `${none}const pg = jest.requireActual('pg');\n`,
      'backend/__tests__/builtin.test.mjs': `${none}const cp = process.getBuiltinModule('child_process');\n`,
      'backend/__tests__/crossSpawn.test.mjs': `${none}import spawn from 'cross-spawn';\n`,
      'backend/__tests__/queryBuilder.test.mjs': `${none}import knex from 'knex';\n`,
      'backend/__tests__/docblock.test.mjs': `${none}${nodeModule}const load = createRequire(import.meta.url);\nconst docblock = load('jest-docblock');\n`,
    });
    const result = scanGameWideLock(root, noAllowlist);
    expect(result.violations.map(v => `${v.file} ${v.kind} ${v.message.split(', but ')[1]}`)).toEqual([
      'backend/__tests__/boundLoader.test.mjs noneTouchesDatabase backend/__tests__/boundLoader.test.mjs:6 loads pg, a database client; take the lock (remove the pragma) or drop the load',
      'backend/__tests__/builtin.test.mjs noneTouchesDatabase backend/__tests__/builtin.test.mjs:4 loads child_process, which starts code the check cannot follow; take the lock (remove the pragma) or drop the load',
      'backend/__tests__/crossSpawn.test.mjs noneTouchesDatabase backend/__tests__/crossSpawn.test.mjs:4 loads cross-spawn, which starts code the check cannot follow; take the lock (remove the pragma) or drop the load',
      'backend/__tests__/passedLoader.test.mjs noneTouchesDatabase backend/__tests__/passedLoader.test.mjs:5 loads a module by a computed name the check cannot follow; take the lock (remove the pragma) or drop the load',
      'backend/__tests__/queryBuilder.test.mjs noneTouchesDatabase backend/__tests__/queryBuilder.test.mjs:4 loads knex, a database client; take the lock (remove the pragma) or drop the load',
      'backend/__tests__/requireActual.test.mjs noneTouchesDatabase backend/__tests__/requireActual.test.mjs:4 loads pg, a database client; take the lock (remove the pragma) or drop the load',
    ]);
  });

  /** A minimal cron service: registry, one job, the CronJobService class, an impl module, the lifecycle file. */
  const cronTree = ({ method, implCallee }) => ({
    'backend/services/jobs/index.mjs':
      "import sweepJob from './sweepJob.mjs';\n\nexport const cronJobRegistry = Object.freeze([\n  sweepJob,\n]);\n",
    'backend/services/jobs/sweepJob.mjs': `export default Object.freeze({\n  jobName: 'sweep',\n  schedule: '0 1 * * *',\n  run: service => service.${method}(),\n});\n`,
    'backend/services/cronJobs.mjs': [
      "import * as sweepImpl from './jobs/impl/sweep.mjs';",
      '',
      'class CronJobService {',
      '  start() {}',
      '',
      '  stop() {}',
      '',
      `  async ${method}(options = {}) {`,
      `    return sweepImpl.${method}(options);`,
      '  }',
      '}',
      '',
      'export default new CronJobService();',
      '',
    ].join('\n'),
    'backend/services/jobs/impl/sweep.mjs': [
      `import { ${implCallee} } from '../../../modules/rows/index.mjs';`,
      '',
      `export async function ${method}() {`,
      '  return sweepAll();',
      '}',
      '',
      'async function sweepAll() {',
      `  return ${implCallee}();`,
      '}',
      '',
    ].join('\n'),
    'backend/modules/rows/index.mjs': `export async function ${implCallee}() {}\n`,
    'backend/services/cronJobService.mjs': 'export function initializeCronJobs() {}\n',
  });

  it('fails a registry job, a function its run reaches or a cron entry point that is not catalogued', () => {
    const root = makeTempTree(cronTree({ method: 'sweepEveryRow', implCallee: 'deleteEveryRow' }));
    const result = checkCronCatalog(root, noAllowlist);
    expect(result.violations.map(v => `${v.kind} ${v.message.split(' ')[0]}`)).toEqual([
      'cronEntryNotCatalogued sweepEveryRow',
      'cronEntryNotCatalogued deleteEveryRow',
      'cronEntryNotCatalogued stop',
    ]);
    expect(result.violations[1].message).toContain(
      'registry job sweep -> CronJobService.sweepEveryRow -> sweepEveryRow -> sweepAll -> deleteEveryRow',
    );

    const exempted = {
      ...noAllowlist,
      cronNames: [
        { name: 'stop', files: ['backend/services/cronJobs.mjs'], reason: 'stops the schedule' },
        { name: 'deleteEveryRow', files: ['backend/modules/rows/index.mjs'], reason: 'planted' },
        { name: 'gone', files: ['backend/modules/rows/index.mjs'], reason: 'names nothing' },
      ],
    };
    expect(checkCronCatalog(root, exempted).violations.map(v => `${v.kind} ${v.message}`)).toEqual([
      expect.stringMatching(/^cronEntryNotCatalogued sweepEveryRow /),
      'staleAllowlist cronNamesNotAllRow entry gone names nothing the cron service exposes or runs',
    ]);
  });

  it('passes a cron service whose every job and entry point is catalogued or exempt', () => {
    const root = makeTempTree(cronTree({ method: 'purgeExpiredAuditLogs', implCallee: 'cleanupExpiredTokens' }));
    const allowlist = {
      ...noAllowlist,
      cronNames: [{ name: 'stop', files: ['backend/services/cronJobs.mjs'], reason: 'stops the schedule' }],
    };
    const result = checkCronCatalog(root, allowlist);
    expect(result.violations).toEqual([]);
    expect([...result.names.keys()].sort()).toEqual(
      ['cleanupExpiredTokens', 'initializeCronJobs', 'purgeExpiredAuditLogs', 'start', 'stop'].sort(),
    );
  });

  it('fails closed when the cron registry or service cannot be read', () => {
    const result = checkCronCatalog(makeTempTree({ 'backend/README.md': 'empty\n' }), noAllowlist);
    expect(result.violations.map(v => `${v.file} ${v.kind}`)).toEqual([
      'backend/services/cronJobs.mjs cronUnreadable',
      'backend/services/jobs/index.mjs cronUnreadable',
      'backend/services/cronJobService.mjs cronUnreadable',
    ]);
  });

  it('ties every job of the real registry to the catalog', () => {
    const result = checkCronCatalog(repoRoot, loadAllowlist());
    expect(result.violations).toEqual([]);
    const registry = fs.readFileSync(path.join(repoRoot, 'backend/services/jobs/index.mjs'), 'utf8');
    const jobImports = registry.match(/^import \w+ from '\.\/\w+Job\.mjs';$/gm) ?? [];
    expect(jobImports.length).toBeGreaterThan(0);
    const reached = new Set();
    for (const wheres of result.names.values()) {
      for (const where of wheres) {
        const job = /^registry job (\S+)/.exec(where);
        if (job) {
          reached.add(job[1]);
        }
      }
    }
    expect(reached.size).toBe(jobImports.length);
    // The walk follows a run's calls at any depth across backend/ (services/jobs,
    // modules/, utils/), not just the wrappers: the functions under the wrappers,
    // and those reached only through modules/ and utils/ (review 1's four).
    for (const name of [
      'purgeStaleStaffCheckinRecords',
      'purgeSettledEmails',
      'runEmailOutbox',
      'recordShowFailure',
      'autoRetireOverdueTrainers',
      'retireRidersAtTheirAge',
      'noticeRidersRetiringNextWeek',
      'tickEveryActiveStaff',
    ]) {
      expect(result.names.has(name)).toBe(true);
    }
  });
});

describe('game-wide lock doctrine check: the cron walk follows every call at any depth (Equoria-umw66 review 1)', () => {
  /**
   * A cron service whose one job runs the catalogued purgeExpiredAuditLogs; the
   * impl module reaches an uncatalogued all-row purgeEverything in the shape
   * under test. `rows` is backend/modules/rows/index.mjs.
   */
  const plantedTree = (impl, rows) => ({
    'backend/services/jobs/index.mjs':
      "import sweepJob from './sweepJob.mjs';\n\nexport const cronJobRegistry = Object.freeze([\n  sweepJob,\n]);\n",
    'backend/services/jobs/sweepJob.mjs':
      "export default Object.freeze({\n  jobName: 'sweep',\n  schedule: '0 1 * * *',\n  run: service => service.purgeExpiredAuditLogs(),\n});\n",
    'backend/services/cronJobs.mjs': [
      "import * as sweepImpl from './jobs/impl/sweep.mjs';",
      '',
      'class CronJobService {',
      '  start() {}',
      '',
      '  stop() {}',
      '',
      '  async purgeExpiredAuditLogs() {',
      '    return sweepImpl.purgeExpiredAuditLogs();',
      '  }',
      '}',
      '',
      'export default new CronJobService();',
      '',
    ].join('\n'),
    'backend/services/cronJobService.mjs': 'export function initializeCronJobs() {}\n',
    'backend/services/jobs/impl/sweep.mjs': impl,
    'backend/modules/rows/index.mjs': rows,
    'packages/database/prismaClient.mjs':
      "const { PrismaClient } = await import('@prisma/client');\n\nexport default new PrismaClient();\n",
  });
  const purgeEverything = [
    "import prisma from '../../../packages/database/prismaClient.mjs';",
    '',
    'export async function purgeEverything() {',
    '  return prisma.row.deleteMany({});',
    '}',
    '',
  ].join('\n');
  const stopOnly = {
    ...noAllowlist,
    cronNames: [{ name: 'stop', files: ['backend/services/cronJobs.mjs'], reason: 'stops the schedule' }],
  };
  const notCatalogued = result => result.violations.map(v => `${v.kind} ${v.message.split(' ')[0]}`);

  it('follows an arrow function held in a const', () => {
    const impl = [
      "import { purgeEverything } from '../../../modules/rows/index.mjs';",
      '',
      'const sweep = async () => purgeEverything();',
      '',
      'export async function purgeExpiredAuditLogs() {',
      '  await sweep();',
      '}',
      '',
    ].join('\n');
    const result = checkCronCatalog(makeTempTree(plantedTree(impl, purgeEverything)), stopOnly);
    expect(notCatalogued(result)).toEqual(['cronEntryNotCatalogued purgeEverything']);
    expect(result.violations[0].message).toContain(
      'registry job sweep -> CronJobService.purgeExpiredAuditLogs -> purgeExpiredAuditLogs -> sweep -> purgeEverything',
    );
    expect(result.violations[0].message).toContain('reaches backend/modules/rows/index.mjs:4 deleteMany');
  });

  it('follows a method of a default-imported object', () => {
    const impl = [
      "import rows from '../../../modules/rows/index.mjs';",
      '',
      'export async function purgeExpiredAuditLogs() {',
      '  return rows.purgeEverything();',
      '}',
      '',
    ].join('\n');
    const rows = `${purgeEverything}export default { purgeEverything };\n`;
    const result = checkCronCatalog(makeTempTree(plantedTree(impl, rows)), stopOnly);
    expect(notCatalogued(result)).toEqual(['cronEntryNotCatalogued purgeEverything']);
  });

  it('follows this.method inside an object literal', () => {
    const impl = [
      "import rows from '../../../modules/rows/index.mjs';",
      '',
      'export async function purgeExpiredAuditLogs() {',
      '  return rows.purge();',
      '}',
      '',
    ].join('\n');
    const rows = `${purgeEverything}export default {\n  purge() {\n    return this.purgeAll();\n  },\n  purgeAll() {\n    return purgeEverything();\n  },\n};\n`;
    const result = checkCronCatalog(makeTempTree(plantedTree(impl, rows)), stopOnly);
    expect(notCatalogued(result)).toEqual([
      'cronEntryNotCatalogued purge',
      'cronEntryNotCatalogued purgeAll',
      'cronEntryNotCatalogued purgeEverything',
    ]);
  });

  it('follows a function loaded with import()', () => {
    const impl = [
      'export async function purgeExpiredAuditLogs() {',
      "  const { purgeEverything } = await import('../../../modules/rows/index.mjs');",
      '  return purgeEverything();',
      '}',
      '',
    ].join('\n');
    const result = checkCronCatalog(makeTempTree(plantedTree(impl, purgeEverything)), stopOnly);
    expect(notCatalogued(result)).toEqual(['cronEntryNotCatalogued purgeEverything']);
  });

  it('follows a callee through modules/ into utils/', () => {
    const impl = [
      "import { sweepRows } from '../../../modules/rows/index.mjs';",
      '',
      'export async function purgeExpiredAuditLogs() {',
      '  return sweepRows();',
      '}',
      '',
    ].join('\n');
    const rows = [
      "import { purgeEverything } from '../../utils/rowSweep.mjs';",
      '',
      'export async function sweepRows() {',
      '  return purgeEverything();',
      '}',
      '',
    ].join('\n');
    const tree = {
      ...plantedTree(impl, rows),
      'backend/utils/rowSweep.mjs': purgeEverything.replace('../../../packages', '../../packages'),
    };
    const allowlist = {
      ...stopOnly,
      cronNames: [
        ...stopOnly.cronNames,
        { name: 'sweepRows', files: ['backend/modules/rows/index.mjs'], reason: 'planted wrapper' },
      ],
    };
    const result = checkCronCatalog(makeTempTree(tree), allowlist);
    expect(notCatalogued(result)).toEqual(['cronEntryNotCatalogued purgeEverything']);
    expect(result.violations[0].message).toContain('-> sweepRows -> purgeEverything');
  });

  it('fails closed on a load or a member it cannot resolve statically', () => {
    const shapes = {
      computed: '  const mod = await import(rowsPath);\n  return mod.purgeEverything();\n',
      thenChain: "  return import('../../../modules/rows/index.mjs').then(m => m.purgeEverything());\n",
      createRequire: '  const load = createRequire(import.meta.url);\n  return load(rowsPath).purgeEverything();\n',
      missingMember: '  return rows.purgeEverythingElse();\n',
    };
    for (const [shape, body] of Object.entries(shapes)) {
      const impl = [
        "import { createRequire } from 'node:module';",
        "import rows from '../../../modules/rows/index.mjs';",
        '',
        "const rowsPath = '../../../modules/rows/index.mjs';",
        '',
        'export async function purgeExpiredAuditLogs() {',
        `${body}}`,
        '',
      ].join('\n');
      const rows = `${purgeEverything}export default { purgeEverything };\n`;
      const result = checkCronCatalog(makeTempTree(plantedTree(impl, rows)), stopOnly);
      expect([shape, result.violations.map(v => `${v.file} ${v.kind}`)]).toEqual([
        shape,
        ['backend/services/jobs/impl/sweep.mjs cronUnreadable'],
      ]);
      expect(result.violations[0].message).toContain('the cron walk fails closed');
    }
  });

  it('exempts a function that reaches no database operation only in a listed module, and keeps one that does', () => {
    const impl = [
      "import { cutoffFor } from '../../../utils/retention.mjs';",
      "import { purgeEverything } from '../../../modules/rows/index.mjs';",
      '',
      'export async function purgeExpiredAuditLogs() {',
      '  cutoffFor(30);',
      '  return purgeEverything();',
      '}',
      '',
    ].join('\n');
    const tree = {
      ...plantedTree(impl, purgeEverything),
      'backend/utils/retention.mjs': 'export function cutoffFor(days) {\n  return days * 2;\n}\n',
    };
    const root = makeTempTree(tree);
    expect(notCatalogued(checkCronCatalog(root, stopOnly))).toEqual([
      'cronEntryNotCatalogued cutoffFor',
      'cronEntryNotCatalogued purgeEverything',
    ]);
    const listed = {
      ...stopOnly,
      cronModules: ['backend/utils/retention.mjs', 'backend/modules/rows/index.mjs', 'backend/utils/gone.mjs'],
    };
    expect(checkCronCatalog(root, listed).violations.map(v => `${v.kind} ${v.message}`)).toEqual([
      expect.stringMatching(
        /^cronEntryNotCatalogued purgeEverything .*reaches backend\/modules\/rows\/index\.mjs:4 deleteMany/,
      ),
      'staleAllowlist cronModulesWithoutDatabase entry backend/modules/rows/index.mjs exempts no function the cron walk reaches',
      'staleAllowlist cronModulesWithoutDatabase entry backend/utils/gone.mjs exempts no function the cron walk reaches',
    ]);
  });
});

describe('game-wide lock doctrine check: shapes the cron walk passed silently (Equoria-0tbga)', () => {
  /**
   * The same planted cron service as above: its one job runs the catalogued
   * purgeExpiredAuditLogs, whose impl module (sweep.mjs) reaches
   * backend/modules/rows/index.mjs in the shape under test.
   */
  const tree = (impl, rows, extra = {}) => ({
    'backend/services/jobs/index.mjs':
      "import sweepJob from './sweepJob.mjs';\n\nexport const cronJobRegistry = Object.freeze([\n  sweepJob,\n]);\n",
    'backend/services/jobs/sweepJob.mjs':
      "export default Object.freeze({\n  jobName: 'sweep',\n  schedule: '0 1 * * *',\n  run: service => service.purgeExpiredAuditLogs(),\n});\n",
    'backend/services/cronJobs.mjs': [
      "import * as sweepImpl from './jobs/impl/sweep.mjs';",
      '',
      'class CronJobService {',
      '  start() {}',
      '',
      '  stop() {}',
      '',
      '  async purgeExpiredAuditLogs() {',
      '    return sweepImpl.purgeExpiredAuditLogs();',
      '  }',
      '}',
      '',
      'export default new CronJobService();',
      '',
    ].join('\n'),
    'backend/services/cronJobService.mjs': 'export function initializeCronJobs() {}\n',
    'backend/services/jobs/impl/sweep.mjs': impl,
    'backend/modules/rows/index.mjs': rows,
    'packages/database/prismaClient.mjs':
      "const { PrismaClient } = await import('@prisma/client');\n\nexport default new PrismaClient();\n",
    ...extra,
  });
  const stopOnly = {
    ...noAllowlist,
    cronNames: [{ name: 'stop', files: ['backend/services/cronJobs.mjs'], reason: 'stops the schedule' }],
  };
  const rowsPure = { ...stopOnly, cronModules: ['backend/modules/rows/index.mjs'] };
  const prismaImport = "import prisma from '../../../packages/database/prismaClient.mjs';\n";
  const wipeAllRows = 'async function wipeAllRows() {\n  return prisma.row.deleteMany({});\n}\n';
  /** The impl module: purgeExpiredAuditLogs runs `body` with `imports` above it. */
  const impl = (body, imports = "import rows from '../../../modules/rows/index.mjs';") =>
    [imports, '', 'export async function purgeExpiredAuditLogs() {', `  ${body}`, '}', ''].join('\n');
  const outcome = result => result.violations.map(v => `${v.file} ${v.kind} ${v.message.split(' ')[0]}`);
  const notCatalogued = name => `backend/services/jobs/index.mjs cronEntryNotCatalogued ${name}`;
  const run = (implText, rows, allowlist = stopOnly, extra = {}) =>
    checkCronCatalog(makeTempTree(tree(implText, rows, extra)), allowlist);

  it('reports a function exported only as default by its own name, and fails closed on an anonymous one', () => {
    const shapes = {
      declared: `${prismaImport}export default async function wipeAllRows() {\n  return prisma.row.deleteMany({});\n}\n`,
      byName: `${prismaImport}${wipeAllRows}\nexport default wipeAllRows;\n`,
    };
    for (const [shape, rows] of Object.entries(shapes)) {
      const result = run(impl('return rows();'), rows);
      expect([shape, outcome(result)]).toEqual([shape, [notCatalogued('wipeAllRows')]]);
      expect(result.violations[0].message).toContain('reaches backend/modules/rows/index.mjs');
    }
    const anonymous = run(
      impl('return rows();'),
      `${prismaImport}export default async () => prisma.row.deleteMany({});\n`,
    );
    expect(outcome(anonymous)).toEqual(['backend/modules/rows/index.mjs cronUnreadable exports']);
    expect(anonymous.violations[0].message).toContain('only as an anonymous default');
  });

  it('reports an exported object member that names a non-exported function, by its key', () => {
    const rows = [
      prismaImport,
      wipeAllRows,
      'async function purgeExpiredCronRunLogs() {',
      '  return wipeAllRows();',
      '}',
      '',
      'export default { purgeExpiredCronRunLogs, wipe: wipeAllRows };',
      '',
    ].join('\n');
    // Reached through the catalogued member that calls it, and with the object reached whole.
    for (const body of ['return rows.purgeExpiredCronRunLogs();', 'return Object.values(rows).map(f => f());']) {
      const result = run(impl(body), rows);
      expect([body, outcome(result)]).toEqual([body, [notCatalogued('wipe')]]);
      expect(result.violations[0].message).toContain('reaches backend/modules/rows/index.mjs:4 deleteMany');
    }
  });

  it('names the members of what a module-level factory or IIFE returns, and fails closed on one it cannot find', () => {
    const shapes = {
      arrowFactory:
        'const make = () => ({ wipeAll: async () => prisma.row.deleteMany({}) });\n\nexport const sweeper = make();\n',
      iife: 'export const sweeper = (() => ({\n  wipeAll: async () => prisma.row.deleteMany({}),\n}))();\n',
      returnsLocal:
        'function make() {\n  const wipeAll = async () => prisma.row.deleteMany({});\n  return { wipeAll };\n}\n\nexport const sweeper = make();\n',
      closure: `${wipeAllRows}\nfunction make(purge) {\n  return { wipeAll: () => purge() };\n}\n\nexport const sweeper = make(wipeAllRows);\n`,
    };
    const imports = "import { sweeper } from '../../../modules/rows/index.mjs';";
    for (const [shape, rows] of Object.entries(shapes)) {
      const result = run(impl('return sweeper.wipeAll();', imports), `${prismaImport}${rows}`);
      expect([shape, outcome(result)]).toEqual([shape, [notCatalogued('wipeAll')]]);
      expect(result.violations[0].message).toContain('reaches backend/modules/rows/index.mjs');
    }
    // The value reached whole.
    const whole = run(
      impl('return [sweeper].map(s => s.wipeAll());', imports),
      `${prismaImport}${shapes.arrowFactory}`,
    );
    expect(outcome(whole)).toEqual([notCatalogued('wipeAll')]);
    // A member none of its returned values has.
    const missing = run(impl('return sweeper.wipeEverything();', imports), `${prismaImport}${shapes.iife}`);
    expect(outcome(missing)).toEqual([
      'backend/services/jobs/impl/sweep.mjs cronUnreadable backend/modules/rows/index.mjs',
    ]);
    expect(missing.violations[0].message).toContain('the cron walk fails closed');
    // A wrapper a factory returns is called by its own name.
    const wrapped = run(
      impl('return wipeAll();', "import { wipeAll } from '../../../modules/rows/index.mjs';"),
      `${prismaImport}${wipeAllRows}\nconst withLog = fn => async () => fn();\n\nexport const wipeAll = withLog(wipeAllRows);\n`,
    );
    expect(outcome(wrapped)).toEqual([notCatalogued('wipeAll')]);
  });

  it('follows an event emitter to every listener registered on it, and fails closed on one it cannot follow', () => {
    const emitter = "import { EventEmitter } from 'node:events';\n";
    const announce = "\nexport function announce() {\n  bus.emit('wipe');\n}\n";
    const announceImpl = impl('return announce();', "import { announce } from '../../../modules/rows/index.mjs';");
    // announce now reaches the listener's delete, so it is not exempt by its
    // module, and the module's listing exempts nothing.
    const reachesWipe = (result, where) => {
      expect(outcome(result)).toEqual([
        notCatalogued('announce'),
        'backend/services/jobs/index.mjs staleAllowlist cronModulesWithoutDatabase',
      ]);
      expect(result.violations[0].message).toContain(`reaches ${where}`);
    };
    // A listener registered at module level, named or inline. With the rows
    // module listed as reaching no database operation, announce used to pass.
    const named = `${emitter}${prismaImport}${wipeAllRows}\nconst bus = new EventEmitter();\nbus.on('wipe', wipeAllRows);\n${announce}`;
    reachesWipe(run(announceImpl, named, rowsPure), 'backend/modules/rows/index.mjs:4 deleteMany');
    const inline = `${emitter}${prismaImport}\nconst bus = new EventEmitter();\nbus.once('wipe', async () => prisma.row.deleteMany({}));\n${announce}`;
    reachesWipe(run(announceImpl, inline, rowsPure), 'backend/modules/rows/index.mjs:5 deleteMany');
    // A listener passed through a subscribe wrapper by another module, held
    // in a local there (the SSE stream's shape).
    const wrapper = `${emitter}\nconst bus = new EventEmitter();\n\nexport function onWipe(listener) {\n  bus.on('wipe', listener);\n}\n${announce}`;
    const listeners = [
      "import { onWipe } from './index.mjs';",
      prismaImport.trim(),
      '',
      'export function listen() {',
      '  const wipeAll = async () => prisma.row.deleteMany({});',
      '  onWipe(wipeAll);',
      '}',
      '',
    ].join('\n');
    reachesWipe(
      run(announceImpl, wrapper, rowsPure, { 'backend/modules/rows/listeners.mjs': listeners }),
      'backend/modules/rows/listeners.mjs:5 deleteMany',
    );
    // An exported emitter, and a listener the walk cannot resolve.
    const exported = `${emitter}\nexport const bus = new EventEmitter();\n${announce}`;
    expect(outcome(run(announceImpl, exported, rowsPure))).toEqual([
      'backend/modules/rows/index.mjs cronUnreadable exports',
    ]);
    const opaque = listeners
      .replace('onWipe(wipeAll);', 'onWipe(handlers.wipeAll);')
      .replace('export function listen() {', 'const handlers = {};\n\nexport function listen() {');
    const unresolved = run(announceImpl, wrapper, rowsPure, { 'backend/modules/rows/listeners.mjs': opaque });
    expect(outcome(unresolved)).toEqual(['backend/modules/rows/listeners.mjs cronUnreadable registers']);
  });

  it('exempts a name only in the files its cronNamesNotAllRow entry lists', () => {
    // An exempt name (stop) and the scheduler start, reused by an all-row
    // function in another module.
    const stop = run(
      impl('return stop();', "import { stop } from '../../../modules/rows/index.mjs';"),
      `${prismaImport}export async function stop() {\n  return prisma.row.deleteMany({});\n}\n`,
    );
    expect(outcome(stop)).toEqual([notCatalogued('stop')]);
    expect(stop.violations[0].message).toContain(
      'cronNamesNotAllRow lists stop only for backend/services/cronJobs.mjs, not for backend/modules/rows/index.mjs',
    );
    const start = run(
      impl('return sweeper.start();', "import { sweeper } from '../../../modules/rows/index.mjs';"),
      `${prismaImport}export const sweeper = { start: async () => prisma.row.deleteMany({}) };\n`,
    );
    expect(outcome(start)).toEqual([notCatalogued('start')]);
    // A listed file the name is not reached in is stale.
    const extraFile = {
      ...noAllowlist,
      cronNames: [
        {
          name: 'stop',
          files: ['backend/services/cronJobs.mjs', 'backend/modules/gone.mjs'],
          reason: 'stops the schedule',
        },
      ],
    };
    expect(run(impl('return 1;'), 'export {};\n', extraFile).violations.map(v => `${v.kind} ${v.message}`)).toEqual([
      'staleAllowlist cronNamesNotAllRow entry stop lists backend/modules/gone.mjs, where the cron walk reaches no stop',
    ]);
    // The allowlist file must list the files of each entry.
    const root = makeTempTree({
      'allowlist.json': JSON.stringify({ cronNamesNotAllRow: [{ name: 'stop', reason: 'stops the schedule' }] }),
    });
    expect(() => loadAllowlist(path.join(root, 'allowlist.json'))).toThrow(/lists the files it covers/);
  });

  it('resolves an EventEmitter subclass, a factory that returns its argument and a member assigned later', () => {
    // this.emit in a class that extends EventEmitter runs what this.on registered.
    const bus = [
      "import { EventEmitter } from 'node:events';",
      prismaImport.trim(),
      '',
      'class Bus extends EventEmitter {',
      '  constructor() {',
      '    super();',
      "    this.on('wipe', async () => prisma.row.deleteMany({}));",
      '  }',
      '',
      '  announce() {',
      "    this.emit('wipe');",
      '  }',
      '}',
      '',
      'export default new Bus();',
      '',
    ].join('\n');
    const emitted = run(impl('return rows.announce();'), bus, rowsPure);
    expect(outcome(emitted)).toEqual([
      notCatalogued('announce'),
      'backend/services/jobs/index.mjs staleAllowlist cronModulesWithoutDatabase',
    ]);
    expect(emitted.violations[0].message).toContain('reaches backend/modules/rows/index.mjs:7 deleteMany');
    // A listener for one of its events registered on anything else cannot be tied to it.
    const elsewhere = run(impl('return rows.announce();'), bus, rowsPure, {
      'backend/modules/rows/audit.mjs': "import bus from './index.mjs';\n\nbus.on('wipe', () => {});\n",
    });
    expect(outcome(elsewhere)).toEqual([
      'backend/modules/rows/audit.mjs cronUnreadable registers',
      notCatalogued('announce'),
      'backend/services/jobs/index.mjs staleAllowlist cronModulesWithoutDatabase',
    ]);

    // A member of what a factory returns that is its argument.
    const imports = "import { sweeper } from '../../../modules/rows/index.mjs';";
    const guarded = `${prismaImport}const guard = options => options;\n\nexport const sweeper = guard({ wipeAll: async () => prisma.row.deleteMany({}) });\n`;
    expect(outcome(run(impl('return sweeper.wipeAll();', imports), guarded))).toEqual([notCatalogued('wipeAll')]);

    // A member assigned after the object is declared.
    const assigned = `${prismaImport}export const sweeper = {};\nsweeper.wipeAll = async () => prisma.row.deleteMany({});\n`;
    expect(outcome(run(impl('return sweeper.wipeAll();', imports), assigned))).toEqual([notCatalogued('wipeAll')]);
  });

  it('fails a none file that loads the database through createRequire under another name', () => {
    const none = '/**\n * @gameWideLock none\n */\n';
    const root = makeTempTree({
      'backend/__tests__/renamed.test.mjs': `${none}import { createRequire as cr } from 'node:module';\nconst r = cr(import.meta.url);\nr('pg');\n`,
      'backend/__tests__/destructured.test.mjs': `${none}import nodeModule from 'node:module';\nconst { createRequire: make } = nodeModule;\nmake(import.meta.url)('pg');\n`,
      'backend/__tests__/docblock.test.mjs': `${none}import { createRequire as cr } from 'node:module';\nconst docblock = cr(import.meta.url)('jest-docblock');\n`,
    });
    const result = scanGameWideLock(root, noAllowlist);
    expect(result.violations.map(v => `${v.file} ${v.kind} ${v.message.split(', but ')[1]}`)).toEqual([
      'backend/__tests__/destructured.test.mjs noneTouchesDatabase backend/__tests__/destructured.test.mjs:6 loads pg, a database client; take the lock (remove the pragma) or drop the load',
      'backend/__tests__/renamed.test.mjs noneTouchesDatabase backend/__tests__/renamed.test.mjs:6 loads pg, a database client; take the lock (remove the pragma) or drop the load',
    ]);
  });
});

describe('game-wide lock doctrine check: the route catalog is tied to the routers (Equoria-0tbga)', () => {
  const routerTree = {
    'backend/modules/admin/routes/jobRoutes.mjs': [
      "import express from 'express';",
      "import { runNow, readStatus } from '../controllers/jobs.mjs';",
      '',
      'const router = express.Router();',
      "router.post('/jobs/run-now', runNow);",
      "router.get('/jobs/status', readStatus);",
      '',
      'export default router;',
      '',
    ].join('\n'),
    'backend/modules/admin/controllers/jobs.mjs': [
      "import { runFoalingJob } from '../../horses/foaling.mjs';",
      '',
      'export async function runNow(req, res) {',
      '  await runFoalingJob();',
      '  res.json({});',
      '}',
      '',
      'export function readStatus(req, res) {',
      '  res.json({});',
      '}',
      '',
    ].join('\n'),
    'backend/modules/horses/foaling.mjs': 'export async function runFoalingJob() {}\n',
    'backend/modules/rows/routes/rowRoutes.mjs': [
      "import { Router } from 'express';",
      '',
      'const router = Router();',
      "router.route('/rows').post(() => {});",
      '',
      "export default Router().get('/rows', () => {});",
      '',
    ].join('\n'),
  };
  const byKind = (result, kind) => result.violations.filter(v => v.kind === kind);

  it('fails a route whose handler reaches an all-row job unless it is catalogued or listed, and a catalogued route no router registers', () => {
    const root = makeTempTree(routerTree);
    const result = checkRouteCatalog(root, { routes: [] });
    expect(byKind(result, 'routeNotCatalogued').map(v => `${v.file}:${v.line} ${v.message.split(';')[0]}`)).toEqual([
      'backend/modules/admin/routes/jobRoutes.mjs:5 POST /jobs/run-now reaches runFoalingJob (through runNow)',
    ]);
    // Neither router shape the catalog cannot read passes.
    expect(byKind(result, 'routeUnreadable').map(v => `${v.file}:${v.line}`)).toEqual([
      'backend/modules/rows/routes/rowRoutes.mjs:6',
      'backend/modules/rows/routes/rowRoutes.mjs:4',
    ]);
    // None of the catalogued routes is registered in this tree: each is stale.
    expect(byKind(result, 'routeCatalogStale').map(v => v.message.split(':')[0])).toEqual(
      Object.keys(allRowRouteRegistrations),
    );

    const listed = {
      routes: [
        {
          file: 'backend/modules/admin/routes/jobRoutes.mjs',
          method: 'post',
          path: '/jobs/run-now',
          reason: 'planted',
        },
        {
          file: 'backend/modules/admin/routes/jobRoutes.mjs',
          method: 'get',
          path: '/jobs/status',
          reason: 'reaches nothing',
        },
      ],
    };
    const allowed = checkRouteCatalog(root, listed);
    expect(byKind(allowed, 'routeNotCatalogued')).toEqual([]);
    expect(byKind(allowed, 'staleAllowlist').map(v => v.message)).toEqual([
      'routesReachingAllRowJob entry GET /jobs/status matches no route that reaches an all-row entry point',
    ]);
  });

  it('ties every catalogued route of the real tree to its router, and finds no uncatalogued route that reaches an all-row job', () => {
    const result = checkRouteCatalog(repoRoot, loadAllowlist());
    expect(result.violations).toEqual([]);
    for (const [label, e] of Object.entries(allRowRouteRegistrations)) {
      const route = result.routes.find(r => r.file === e.router && r.method === e.method && r.path === e.path);
      expect([label, Boolean(route?.reaches)]).toEqual([label, true]);
    }
  });
});
