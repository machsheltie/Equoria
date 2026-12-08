/**
 * The game-wide lock doctrine check (Equoria-g750f.7): what the cron walk, the
 * route catalog and the none rule cannot resolve fails closed (Equoria-0tbga,
 * review 1). A value a test can call by a name (an export, an object member,
 * a factory's result, a member a constructor assigns) that the walk cannot
 * resolve to a function or to a value that is no function fails; so does an
 * emit on a receiver the walk cannot tie to its listeners, a route
 * registration the catalog does not recognise, a string-keyed createRequire in
 * a none file, a catalogued route registered twice, and a catalogued address
 * the app's mounts do not serve.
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
  allRowRouteRegistrations,
  checkCronCatalog,
  checkRouteCatalog,
  scanGameWideLock,
} from '../../scripts/doctrine-checks/check-game-wide-lock-exclusive.mjs';

const noAllowlist = { calls: [], exclusive: [] };
const tempRoots = [];

function makeTempTree(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gameWideLockFailClosed-'));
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

describe('game-wide lock doctrine check: the cron walk fails closed on what it cannot resolve (Equoria-0tbga)', () => {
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
  const rowsPure = { ...stopOnly, cronModules: ['backend/modules/rows/index.mjs'] };
  const prismaImport = "import prisma from '../../../packages/database/prismaClient.mjs';\n";
  const wipeAllRows = 'async function wipeAllRows() {\n  return prisma.row.deleteMany({});\n}\n';
  const impl = (body, imports = "import rows from '../../../modules/rows/index.mjs';") =>
    [imports, '', 'export async function purgeExpiredAuditLogs() {', `  ${body}`, '}', ''].join('\n');
  const outcome = result => result.violations.map(v => `${v.file} ${v.kind} ${v.message.split(' ')[0]}`);
  const notCatalogued = name => `backend/services/jobs/index.mjs cronEntryNotCatalogued ${name}`;
  const unreadableRows = 'backend/modules/rows/index.mjs cronUnreadable';
  const run = (implText, rows, allowlist = stopOnly) => checkCronCatalog(makeTempTree(tree(implText, rows)), allowlist);
  const importing = names => `import { ${names} } from '../../../modules/rows/index.mjs';`;

  it('names an object member that a wrapper call produces, at module level and in a factory', () => {
    const wrapper = 'const w = fn => async () => fn();\n';
    const shapes = {
      moduleLevel: `${wrapper}\nexport const api = { wipe: w(wipeAllRows) };\n`,
      inFactory: `${wrapper}\nfunction make() {\n  return { wipe: w(wipeAllRows) };\n}\n\nexport const api = make();\n`,
    };
    const results = {};
    for (const [shape, rows] of Object.entries(shapes)) {
      const result = run(impl('return api.wipe();', importing('api')), `${prismaImport}${wipeAllRows}\n${rows}`);
      results[shape] = [
        ...outcome(result),
        ...result.violations.map(v => v.message.includes('reaches backend/modules/rows/index.mjs:3 deleteMany')),
      ];
    }
    expect(results).toEqual({ moduleLevel: [notCatalogued('wipe'), true], inFactory: [notCatalogued('wipe'), true] });
  });

  it('fails closed on a value a test can call by name that the walk cannot resolve', () => {
    const make = body => `function make() {\n  ${body}\n}\n\nexport const api = make();\n`;
    // Each shape holds wipeAllRows under a name a test can call.
    const shapes = {
      logicalReturn: [make('const o = null;\n  return o || { wipe: wipeAllRows };'), 'return api.wipe();', 'api'],
      conditionalReturn: [
        `const flag = Date.now() > 0;\n\n${make('return flag ? { wipe: wipeAllRows } : { wipe: async () => null };')}`,
        'return api.wipe();',
        'api',
      ],
      proxy: ['export const api = new Proxy({ wipe: wipeAllRows }, {});\n', 'return api.wipe();', 'api'],
      assign: ['export const api = Object.assign({}, { wipe: wipeAllRows });\n', 'return api.wipe();', 'api'],
      assignInFactory: [make('return Object.assign({}, { wipe: wipeAllRows });'), 'return api.wipe();', 'api'],
      memberOfLocal: [make('const o = { api: { wipe: wipeAllRows } };\n  return o.api;'), 'return api.wipe();', 'api'],
      destructured: [
        'function make() {\n  return { wipe: wipeAllRows };\n}\n\nexport const { wipe } = make();\n',
        'return wipe();',
        'wipe',
      ],
      memberOfCall: [
        'function make() {\n  return { wipe: wipeAllRows };\n}\n\nexport const wipe = make().wipe;\n',
        'return wipe();',
        'wipe',
      ],
      arrayElement: ['export const jobs = [wipeAllRows];\n', 'return jobs[0]();', 'jobs'],
      mapValue: ["export const jobs = new Map([['wipe', wipeAllRows]]);\n", "return jobs.get('wipe')();", 'jobs'],
    };
    // Named as uncatalogued, or a shape the walk cannot read (reported where it is held or reached).
    const flagged = (result, name) =>
      outcome(result).some(o => o === notCatalogued(name) || / cronUnreadable /.test(o));
    const results = {};
    for (const [shape, [rows, body, names]] of Object.entries(shapes)) {
      results[shape] = flagged(run(impl(body, importing(names)), `${prismaImport}${wipeAllRows}\n${rows}`), 'wipe');
    }
    // A default export that may be the function.
    const defaults = {
      conditionalDefault:
        'const other = async () => null;\nconst flag = Date.now() > 0;\n\nexport default flag ? wipeAllRows : other;\n',
      logicalDefault: 'const a = null;\n\nexport default a || wipeAllRows;\n',
    };
    for (const [shape, rows] of Object.entries(defaults)) {
      results[shape] = flagged(run(impl('return rows();'), `${prismaImport}${wipeAllRows}\n${rows}`), 'wipeAllRows');
    }
    expect(results).toEqual(Object.fromEntries([...Object.keys(shapes), ...Object.keys(defaults)].map(s => [s, true])));
    // A value that is no function stays quiet.
    const plain = run(
      impl('return api.limit;', importing('api')),
      "export const api = { limit: Number(process.env.LIMIT) || 10, label: `rows-${1}`, list: [1, 'a'] };\n",
    );
    expect(outcome(plain)).toEqual([]);
  });

  it('names a member a constructor assigns', () => {
    const cls = 'class Sweeper {\n  constructor() {\n    this.wipe = wipeAllRows;\n  }\n}\n\n';
    const shapes = {
      defaultInstance: [`${cls}export default new Sweeper();\n`, impl('return rows.wipe();')],
      namedInstance: [
        `${cls}export const sweeper = new Sweeper();\n`,
        impl('return sweeper.wipe();', importing('sweeper')),
      ],
      wholeInstance: [
        `${cls}export const sweeper = new Sweeper();\n`,
        impl('return Object.values(sweeper).map(f => f());', importing('sweeper')),
      ],
    };
    const results = {};
    for (const [shape, [rows, implText]] of Object.entries(shapes)) {
      results[shape] = outcome(run(implText, `${prismaImport}${wipeAllRows}\n${rows}`));
    }
    expect(results).toEqual(Object.fromEntries(Object.keys(shapes).map(s => [s, [notCatalogued('wipe')]])));
  });

  it('follows an emitter held in a class field and process events, and fails closed on an emit it cannot follow', () => {
    const reachesWipe = [
      notCatalogued('announce'),
      'backend/services/jobs/index.mjs staleAllowlist cronModulesWithoutDatabase',
    ];
    const field = [
      "import { EventEmitter } from 'node:events';",
      prismaImport.trim(),
      wipeAllRows,
      'class Station {',
      '  bus = new EventEmitter();',
      '',
      '  constructor() {',
      "    this.bus.on('wipe', wipeAllRows);",
      '  }',
      '',
      '  announce() {',
      "    this.bus.emit('wipe');",
      '  }',
      '}',
      '',
      'export default new Station();',
      '',
    ].join('\n');
    const announceImpl = impl('return announce();', importing('announce'));
    const processEvents = `${prismaImport}${wipeAllRows}\nprocess.on('wipe', wipeAllRows);\n\nexport function announce() {\n  process.emit('wipe');\n}\n`;
    // A computed process event, and an emit on a receiver the walk cannot resolve.
    const computed = processEvents.replace("process.emit('wipe')", "process.emit(['wi', 'pe'].join(''))");
    const opaque = "export function announce(target = globalThis.bus) {\n  target.emit('wipe');\n}\n";
    const emitsUnreadable = result => outcome(result).includes(`${unreadableRows} emits`);
    expect({
      classField: outcome(run(impl('return rows.announce();'), field, rowsPure)),
      processEvent: outcome(run(announceImpl, processEvents, rowsPure)),
      computedProcessEvent: emitsUnreadable(run(announceImpl, computed, rowsPure)),
      opaqueReceiver: emitsUnreadable(run(announceImpl, opaque, rowsPure)),
    }).toEqual({
      classField: reachesWipe,
      processEvent: reachesWipe,
      computedProcessEvent: true,
      opaqueReceiver: true,
    });
  });
});

describe('game-wide lock doctrine check: route registrations the catalog does not recognise fail closed (Equoria-0tbga)', () => {
  const controller = [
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
  ].join('\n');
  const routeFile = lines => [...lines, ''].join('\n');
  const handlers = "import { runNow, readStatus } from '../controllers/jobs.mjs';";
  const shapes = {
    computedMethod: routeFile([
      "import express from 'express';",
      handlers,
      '',
      'const router = express.Router();',
      "const method = ['po', 'st'].join('');",
      "router[method]('/jobs/run-now', runNow);",
      '',
      'export default router;',
    ]),
    chained: routeFile([
      "import express from 'express';",
      handlers,
      '',
      'const router = express.Router();',
      "router.get('/jobs/status', readStatus).post('/jobs/run-now', runNow);",
      '',
      'export default router;',
    ]),
    aliasedRouter: routeFile([
      "import { Router as makeRouter } from 'express';",
      handlers,
      '',
      'const router = makeRouter();',
      "router.post('/jobs/run-now', runNow);",
      '',
      'export default router;',
    ]),
    expressApp: routeFile([
      "import express from 'express';",
      handlers,
      '',
      'const app = express();',
      "app.post('/jobs/run-now', runNow);",
      '',
      'export default app;',
    ]),
    importedRouter: routeFile([
      "import router from './baseRouter.mjs';",
      handlers,
      '',
      "router.post('/jobs/run-now', runNow);",
      '',
      'export default router;',
    ]),
    renamedParameter: routeFile([
      handlers,
      '',
      'export function registerJobRoutes(r) {',
      "  r.post('/jobs/run-now', runNow);",
      '}',
    ]),
  };
  const plant = (shape, extra = {}) =>
    makeTempTree({
      'backend/app/routers.mjs':
        "import jobRoutes from '../modules/admin/routes/jobRoutes.mjs';\n\nexport { jobRoutes };\n",
      'backend/modules/admin/routes/jobRoutes.mjs': shapes[shape],
      'backend/modules/admin/routes/baseRouter.mjs':
        "import express from 'express';\n\nconst router = express.Router();\n\nexport default router;\n",
      'backend/modules/admin/controllers/jobs.mjs': controller,
      'backend/modules/horses/foaling.mjs': 'export async function runFoalingJob() {}\n',
      ...extra,
    });
  const routeOutcome = result =>
    result.violations.filter(v => v.kind !== 'routeCatalogStale').map(v => `${v.file}:${v.line} ${v.kind}`);
  const jobRoutes = 'backend/modules/admin/routes/jobRoutes.mjs';

  it('reads a router made by an aliased Router import or by express(), and fails closed on every other form', () => {
    const expected = {
      computedMethod: [`${jobRoutes}:6 routeUnreadable`],
      chained: [`${jobRoutes}:5 routeUnreadable`],
      aliasedRouter: [`${jobRoutes}:5 routeNotCatalogued`],
      expressApp: [`${jobRoutes}:5 routeNotCatalogued`],
      importedRouter: [`${jobRoutes}:4 routeUnreadable`],
      renamedParameter: [`${jobRoutes}:4 routeUnreadable`],
    };
    const results = {};
    for (const shape of Object.keys(shapes)) {
      results[shape] = routeOutcome(checkRouteCatalog(plant(shape), { routes: [] }));
    }
    expect(results).toEqual(expected);
  });

  it('does not let one catalog entry cover the same route registered twice', () => {
    const twice = routeFile([
      "import express from 'express';",
      handlers,
      '',
      'const router = express.Router();',
      "router.post('/jobs/run-now', runNow);",
      "router.post('/jobs/run-now', readStatus, runNow);",
      '',
      'export default router;',
    ]);
    const root = plant('aliasedRouter', { 'backend/modules/admin/routes/jobRoutes.mjs': twice });
    const listed = {
      routes: [{ file: jobRoutes, method: 'post', path: '/jobs/run-now', reason: 'planted' }],
    };
    const result = checkRouteCatalog(root, listed);
    expect(routeOutcome(result)).toEqual([`${jobRoutes}:6 routeNotCatalogued`]);
    expect(result.violations.find(v => v.kind === 'routeNotCatalogued').message).toContain('registered 2 times');
  });

  it("holds each catalogued route's address to where the app mounts its router", () => {
    const label = 'route foaling trigger';
    const entry = allRowRouteRegistrations[label];
    const adminRoutes = routeFile([
      "import express from 'express';",
      "import { runFoalingJob } from '../../horses/foaling.mjs';",
      '',
      'const router = express.Router();',
      `router.post('${entry.path}', async (req, res) => res.json(await runFoalingJob()));`,
      '',
      'export default router;',
    ]);
    const mounted = prefix =>
      makeTempTree({
        'backend/app.mjs': [
          "import express from 'express';",
          "import { buildRouters } from './app/routers.mjs';",
          '',
          'const app = express();',
          'const { adminRouter } = buildRouters();',
          `app.use('${prefix}', adminRouter);`,
          '',
          'export default app;',
          '',
        ].join('\n'),
        'backend/app/routers.mjs': [
          "import express from 'express';",
          "import adminRoutes from '../modules/admin/routes/adminRoutes.mjs';",
          '',
          'export function buildRouters() {',
          '  const adminRouter = express.Router();',
          "  adminRouter.use('/', adminRoutes);",
          '  return { adminRouter };',
          '}',
          '',
        ].join('\n'),
        [entry.router]: adminRoutes,
        'backend/modules/horses/foaling.mjs': 'export async function runFoalingJob() {}\n',
      });
    const staleFor = result =>
      result.violations.filter(v => v.kind === 'routeCatalogStale' && v.message.startsWith(label)).map(v => v.message);
    expect(staleFor(checkRouteCatalog(mounted('/api/v1/admin'), { routes: [] }))).toEqual([]);
    const moved = staleFor(checkRouteCatalog(mounted('/api/v1/overseer'), { routes: [] }));
    expect(moved).toHaveLength(1);
    expect(moved[0]).toContain('/api/v1/overseer/foaling/trigger');
  });
});

describe('game-wide lock doctrine check: a none file names createRequire only in ways the scanner reads (Equoria-0tbga)', () => {
  it('fails a none file that reaches createRequire through a string key, Reflect.get or another computed access', () => {
    const none = '/**\n * @gameWideLock none\n */\n';
    const nodeModule = "import nodeModule from 'node:module';\n";
    const files = {
      'backend/__tests__/bracket.test.mjs': `${none}${nodeModule}nodeModule['createRequire'](import.meta.url)('pg');\n`,
      'backend/__tests__/reflect.test.mjs': `${none}${nodeModule}Reflect.get(nodeModule, 'createRequire')(import.meta.url)('pg');\n`,
      'backend/__tests__/computedKey.test.mjs': `${none}${nodeModule}const { ['createRequire']: cr } = nodeModule;\ncr(import.meta.url)('pg');\n`,
      'backend/__tests__/joined.test.mjs': `${none}${nodeModule}nodeModule['create' + 'Require'](import.meta.url)('pg');\n`,
      'backend/__tests__/values.test.mjs': `${none}import * as m from 'node:module';\nObject.values(m).find(f => f.length === 1)(import.meta.url)('pg');\n`,
      'backend/__tests__/plainRequire.test.mjs': `${none}globalThis['require']('pg');\n`,
    };
    const result = scanGameWideLock(makeTempTree(files), noAllowlist);
    expect(result.violations.map(v => `${v.file} ${v.kind}`).sort()).toEqual(
      Object.keys(files)
        .map(f => `${f} noneTouchesDatabase`)
        .sort(),
    );
    // A string that only contains the word is not a load.
    const quiet = scanGameWideLock(
      makeTempTree({
        'backend/__tests__/words.test.mjs': `${none}const note = 'createRequire is not used here';\nexport default note;\n`,
      }),
      noAllowlist,
    );
    expect(quiet.violations).toEqual([]);
  });
});
