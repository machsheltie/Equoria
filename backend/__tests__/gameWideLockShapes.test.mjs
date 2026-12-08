/**
 * The game-wide lock doctrine check (Equoria-g750f.7), shapes the cron walk
 * and the route catalog used to pass silently (Equoria-0tbga): a function
 * exported only as default, an exported object member that names a local, the
 * members of what a factory or IIFE returns, event-emitter listeners, an
 * exemption reused under the same name in another file, an aliased
 * createRequire in a none file, and the route catalog's tie to the routers.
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
import { fileURLToPath } from 'node:url';

import {
  allRowRouteRegistrations,
  checkCronCatalog,
  checkRouteCatalog,
  loadAllowlist,
  scanGameWideLock,
} from '../../scripts/doctrine-checks/check-game-wide-lock-exclusive.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const noAllowlist = { calls: [], exclusive: [] };
const tempRoots = [];

function makeTempTree(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gameWideLockShapes-'));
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
