/**
 * The game-wide lock doctrine check (Equoria-g750f.7): a function held as a
 * value counts as reached by the value that holds it (Equoria-0tbga, review
 * 2). A container a function is registered in at module level (an array
 * push, a Map set, a callback's result, a comma expression), an instance
 * whose constructor is handed a function (an argument, a default parameter,
 * a member of an argument) and an exported `let` assigned a function later
 * are each named, so a test that can call the function through them is seen.
 * A route registered on the app in backend/app.mjs is read like one in a file
 * the router registry loads. A none file that evaluates code or reaches
 * require through a global fails.
 *
 * The planted cases write a throwaway tree in an OS temp directory (never
 * inside the repo) and remove it afterwards.
 *
 * Reads files only, so it opts out of the lock.
 *
 * @gameWideLock none
 */

import { describe, it, expect, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  checkCronCatalog,
  checkRouteCatalog,
  scanGameWideLock,
} from '../../scripts/doctrine-checks/check-game-wide-lock-exclusive.mjs';

const noAllowlist = { calls: [], exclusive: [] };
const tempRoots = [];

function makeTempTree(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gameWideLockHeldValues-'));
  tempRoots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return root;
}

afterEach(() => {
  while (tempRoots.length > 0) {
    fs.rmSync(tempRoots.pop(), { recursive: true, force: true });
  }
});

describe('game-wide lock doctrine check: a value that holds a function reaches it (Equoria-0tbga)', () => {
  /**
   * A planted cron service: its one job runs the catalogued
   * purgeExpiredAuditLogs, whose impl module (sweep.mjs) reaches
   * backend/modules/rows/index.mjs in the shape under test.
   */
  const tree = (impl, rows) => ({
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
  const stopOnly = {
    ...noAllowlist,
    cronNames: [{ name: 'stop', files: ['backend/services/cronJobs.mjs'], reason: 'stops the schedule' }],
  };
  const prismaImport = "import prisma from '../../../packages/database/prismaClient.mjs';\n";
  const wipeAllRows = 'async function wipeAllRows() {\n  return prisma.row.deleteMany({});\n}\n';
  const impl = (body, names) =>
    [
      `import { ${names} } from '../../../modules/rows/index.mjs';`,
      '',
      'export async function purgeExpiredAuditLogs() {',
      `  ${body}`,
      '}',
      '',
    ].join('\n');
  const reachesWipe = 'reaches backend/modules/rows/index.mjs:3 deleteMany';
  /** For each shape [rows, body, holder]: is the holder named as uncatalogued, reaching the deleteMany? */
  const namedHolders = shapes => {
    const results = {};
    for (const [shape, [rows, body, holder]] of Object.entries(shapes)) {
      const result = checkCronCatalog(
        makeTempTree(tree(impl(body, holder), `${prismaImport}${wipeAllRows}\n${rows}`)),
        stopOnly,
      );
      results[shape] = result.violations.some(
        v =>
          v.kind === 'cronEntryNotCatalogued' && v.message.startsWith(`${holder} (`) && v.message.includes(reachesWipe),
      );
    }
    return results;
  };
  const allTrue = shapes => Object.fromEntries(Object.keys(shapes).map(s => [s, true]));

  it('names a module-level container a function is registered in by a call, a callback result or a comma expression', () => {
    const shapes = {
      arrayPush: ['export const jobs = [];\njobs.push(wipeAllRows);\n', 'return jobs[0]();', 'jobs'],
      mapSet: ["export const reg = new Map();\nreg.set('w', wipeAllRows);\n", "return reg.get('w')();", 'reg'],
      callbackResult: ['export const jobs = [1].map(() => wipeAllRows);\n', 'return jobs[0]();', 'jobs'],
      commaExpression: ['export const wipe = (0, wipeAllRows);\n', 'return wipe();', 'wipe'],
    };
    expect(namedHolders(shapes)).toEqual(allTrue(shapes));
  });

  it('names an instance whose constructor is handed a function', () => {
    const shapes = {
      argument: [
        'class A {\n  constructor(f) {\n    this.wipe = f;\n  }\n}\n\nexport const a = new A(wipeAllRows);\n',
        'return a.wipe();',
        'a',
      ],
      defaultParameter: [
        'class A {\n  constructor(f = wipeAllRows) {\n    this.wipe = f;\n  }\n}\n\nexport const a = new A();\n',
        'return a.wipe();',
        'a',
      ],
      memberOfArgument: [
        'class A {\n  constructor(o) {\n    this.wipe = o.f;\n  }\n}\n\nexport const a = new A({ f: wipeAllRows });\n',
        'return a.wipe();',
        'a',
      ],
    };
    expect(namedHolders(shapes)).toEqual(allTrue(shapes));
  });

  it('follows a later module-level assignment to an exported let', () => {
    const shapes = {
      lateAssignment: ['export let wipe = null;\nwipe = wipeAllRows;\n', 'return wipe();', 'wipe'],
    };
    expect(namedHolders(shapes)).toEqual(allTrue(shapes));
  });

  it('follows a function stored from inside a function or from another module, and fails closed on one a function is handed', () => {
    const shapes = {
      storedInFunction: [
        "export const reg = new Map();\nfunction init() {\n  reg.set('w', wipeAllRows);\n}\ninit();\n",
        "return reg.get('w')();",
        'reg',
      ],
      letAssignedInFunction: [
        'export let wipe = null;\nexport function setup() {\n  wipe = wipeAllRows;\n}\n',
        'return wipe();',
        'wipe',
      ],
    };
    expect(namedHolders(shapes)).toEqual(allTrue(shapes));
    // Another module fills the exported container at its top level.
    const registrar = [
      "import { jobs } from './index.mjs';",
      "import prisma from '../../../packages/database/prismaClient.mjs';",
      '',
      'jobs.push(async () => prisma.row.deleteMany({}));',
      '',
    ].join('\n');
    const crossModule = checkCronCatalog(
      makeTempTree({
        ...tree(impl('return jobs[0]();', 'jobs'), 'export const jobs = [];\n'),
        'backend/modules/rows/registrar.mjs': registrar,
      }),
      stopOnly,
    );
    expect(crossModule.violations.map(v => `${v.kind} ${v.message.split(' ')[0]}`)).toEqual([
      'cronEntryNotCatalogued jobs',
    ]);
    expect(crossModule.violations[0].message).toContain('reaches backend/modules/rows/registrar.mjs:4 deleteMany');
    // A function that stores what its caller hands it.
    const handed = checkCronCatalog(
      makeTempTree(
        tree(
          impl('return jobs[0]();', 'jobs'),
          `${prismaImport}${wipeAllRows}\nexport const jobs = [];\nexport function register(f) {\n  jobs.push(f);\n}\nregister(wipeAllRows);\n`,
        ),
      ),
      stopOnly,
    );
    expect(handed.violations.map(v => `${v.file} ${v.kind} ${v.message.split(' (')[0]}`)).toEqual([
      'backend/modules/rows/index.mjs cronUnreadable jobs is changed inside a function with f, a value it was handed',
    ]);
  });

  it('stays quiet on a container whose functions reach no database operation', () => {
    const rows = "export const jobs = [];\njobs.push(1);\n\nexport const reg = new Map();\nreg.set('a', () => 1);\n";
    const result = checkCronCatalog(
      makeTempTree(tree(impl("return [jobs[0], reg.get('a')()];", 'jobs, reg'), rows)),
      stopOnly,
    );
    expect(result.violations).toEqual([]);
  });
});

describe('game-wide lock doctrine check: a route registered in backend/app.mjs is read (Equoria-0tbga)', () => {
  it('reads a route the app registers itself', () => {
    const root = makeTempTree({
      'backend/app.mjs': [
        "import express from 'express';",
        "import { runNow } from './modules/admin/controllers/jobs.mjs';",
        '',
        'const app = express();',
        "app.post('/api/jobs/run-now', runNow);",
        '',
        'export default app;',
        '',
      ].join('\n'),
      'backend/app/routers.mjs': 'export function buildRouters() {\n  return {};\n}\n',
      'backend/modules/admin/controllers/jobs.mjs': [
        "import { runFoalingJob } from '../../horses/foaling.mjs';",
        '',
        'export async function runNow(req, res) {',
        '  await runFoalingJob();',
        '  res.json({});',
        '}',
        '',
      ].join('\n'),
      'backend/modules/horses/foaling.mjs': 'export async function runFoalingJob() {}\n',
    });
    const result = checkRouteCatalog(root, { routes: [] });
    expect(
      result.violations.filter(v => v.kind !== 'routeCatalogStale').map(v => `${v.file}:${v.line} ${v.kind}`),
    ).toEqual(['backend/app.mjs:5 routeNotCatalogued']);
  });
});

describe('game-wide lock doctrine check: a none file that evaluates code or reaches require through a global fails (Equoria-0tbga)', () => {
  it('fails eval, the Function constructor, globalThis.require and process.mainModule.require', () => {
    const none = '/**\n * @gameWideLock none\n */\n';
    const files = {
      'backend/__tests__/evalCall.test.mjs': `${none}eval("import('pg')");\n`,
      'backend/__tests__/indirectEval.test.mjs': `${none}(0, eval)("import('pg')");\n`,
      'backend/__tests__/newFunction.test.mjs': `${none}new Function("return import('pg')")();\n`,
      'backend/__tests__/functionCall.test.mjs': `${none}Function("return import('pg')")();\n`,
      'backend/__tests__/globalRequire.test.mjs': `${none}globalThis.require('pg');\n`,
      'backend/__tests__/mainModule.test.mjs': `${none}process.mainModule.require('pg');\n`,
    };
    const result = scanGameWideLock(makeTempTree(files), noAllowlist);
    expect(result.violations.map(v => `${v.file} ${v.kind}`).sort()).toEqual(
      Object.keys(files)
        .map(f => `${f} noneTouchesDatabase`)
        .sort(),
    );
    // Names that only contain the words are not loads.
    const quiet = scanGameWideLock(
      makeTempTree({
        'backend/__tests__/words.test.mjs': `${none}const evaluate = x => x;\nconst toFunction = () => 1;\nconst note = 'eval and Function are not used';\nexport default [evaluate(1), toFunction(), note, globalThis.requireAuth];\n`,
      }),
      noAllowlist,
    );
    expect(quiet.violations).toEqual([]);
  });
});
