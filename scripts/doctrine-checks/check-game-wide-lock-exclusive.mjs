#!/usr/bin/env node
/**
 * Doctrine check: a backend test file that runs a job over every player's rows,
 * or issues a table-level lock statement, holds the game-wide suite lock
 * EXCLUSIVE (Equoria-g750f.1.1.1, Equoria-g750f.7, Equoria-ngxha).
 *
 * Every backend test file holds the game-wide suite lock while it runs; the
 * test environment (backend/tests/config/PrismaCleanupEnvironment.mjs) takes it
 * shared unless the file's leading docblock says `@gameWideLock exclusive`
 * (helper: backend/__tests__/helpers/gameWideSuiteLock.mjs). A shared file runs
 * beside other shared files, so a file that changes the whole game (time-back,
 * the nightly-job hold, foaling, retirement, the nightly show pass, election
 * transitions, ...) must be exclusive, or it moves rows under a concurrent
 * suite on CI's second worker. Three hand-listed rounds each missed some; this
 * check makes the rule mechanical.
 *
 * Fails when a test file:
 *   1. calls a catalogued all-row entry point (below) without the exclusive
 *      pragma. For an entry point that can be narrowed to the suite's own rows,
 *      a call whose argument text names the scope key (`{ userId }`,
 *      `{ horseIds }`, `{ body: { showIds } }`, ...) is scoped and allowed;
 *   2. is exclusive but calls no catalogued entry point and issues no
 *      table-lock statement (rule 7) (it would block every other file for
 *      nothing; the exclusive list stays exactly the writers and lockers);
 *   3. sets `@gameWideLock` to anything but shared, exclusive or none, sets it
 *      twice, or writes it outside the leading docblock (Jest reads pragmas
 *      only from the comment block that starts the file, so a pragma anywhere
 *      else is silently ignored). The docblock is read with Jest's own parser
 *      (jest-docblock, resolved the way jest-runner resolves it) and the value
 *      is validated by the environment's rule, so the check and the run agree
 *      on every edge case (a prose line run on after the value, a `//` note);
 *   4. names the game-wide key directly (one mechanism: the environment);
 *   5. sets `@jest-environment` (a backend test keeps the custom environment:
 *      it holds the lock and refuses a non-test database);
 *   6. is `@gameWideLock none` but its import closure loads the Prisma client
 *      or another database package (a driver, a query builder; none is only
 *      for a file that never touches the database), starts a process or
 *      thread (child_process and the listed packages over it), or loads a
 *      module the scanner cannot name. A load is an import, an import(), a
 *      require, a createRequire loader (imported or destructured under any
 *      name) called in place or through the name it is bound to (any other
 *      use of createRequire cannot be named, nor can a string key spelling
 *      createRequire or require at a computed access, a quoted key or a
 *      Reflect call, nor a use of node:module held under a name other than a
 *      dotted member or a plain destructuring),
 *      jest.requireActual / requireMock, or process.getBuiltinModule; nor can
 *      eval, the Function constructor, or require reached through a global
 *      (`globalThis.require`, `process.mainModule`, `module.require`). Packages
 *      are not entered. A `none` file is held to this rule instead of
 *      rule 1: it cannot load the database or start anything that does, so
 *      it cannot run a job, and the routes and job names it spells (the
 *      check's own test plants them as strings) are not calls;
 *   7. is shared but issues a table-level lock statement (trigger or rule
 *      DDL, ALTER TABLE, LOCK TABLE, TRUNCATE, index DDL, CREATE / DROP TABLE,
 *      ...; tableLockStatementPatterns), in its own text or in any module its
 *      static import closure reaches (a helper, a service, a backfill script it
 *      runs; packages are not entered). Such a statement queues behind any
 *      transaction that has written the table, and every later write to the
 *      table queues behind it; on CI's other worker that write belongs to
 *      another file, whose row-lock barrier then counts its own session as
 *      queued behind a lock it does not hold (Equoria-kly8b, Equoria-ngxha).
 *      Exclusive, the file runs alone, so no barrier file ever runs beside a
 *      table lock and no barrier file needs a pragma of its own. A line that
 *      only sends such text as data (an SQL-injection payload) is pinned, with
 *      its exact text and reason, in the allowlist's tableLockTextNotExecuted.
 *      A none file is held to rule 6 instead (it cannot load the database);
 *   8. is shared but reaches a table lock the live game takes itself, on a
 *      schedule. Such a line is run, so it is never pinned as text: it stands
 *      in the allowlist's liveTableLocks, with the function that holds it, the
 *      entry points that run it, the reason, and how long it may hold the
 *      table (at most longestLiveTableLockMs, tied to the code line that sets
 *      the limit). Nearly every suite loads the module through the app and
 *      never runs the lock, so loading it is no reach. Naming is: every line
 *      that names the function or an entry point, in the lock's own file and in
 *      each live file that passes it on, is pinned in namedAt with its exact
 *      text. Any other line that names one (a call, an import, a re-export, a
 *      new name for it, a quoted key), in the test file or in any module its
 *      closure reaches, counts as the table lock itself under rule 7. So does a
 *      cron registry job run, a scheduler start or any use of runScheduled or
 *      initializeCronJobs in a test helper, since that can run the scheduled
 *      job. A function other files can call that holds a pinned line, or calls
 *      a private one that does, must be an entry point itself. A line in live code that is not pinned makes
 *      every suite that loads it fail until it is declared; a test file or
 *      helper can never be declared.
 *
 * And, over the cron service itself (checkCronCatalog): every job's run in the
 * registry (backend/services/jobs/index.mjs), every CronJobService method, every
 * function a job file exports and every exported function of
 * services/cronJobService.mjs must be catalogued here or listed in the
 * allowlist's cronNamesNotAllRow with its reason. So must every function those
 * reach that a test could call by name (an export, an object property, a class
 * method): the call walk (game-wide-lock-cron-walk.mjs) parses each file and
 * follows every reference, at any depth, through every repository module it
 * reaches (services/jobs, modules/, utils/, ...): plain and arrow-const
 * functions, named, default and namespace imports and re-exports, members of
 * imported objects, classes and instances, members of what a factory or an
 * IIFE returns, `this.method`, `import()` of a literal path, and the listeners
 * of an event emitter the run emits on. A function is named by its export,
 * the key of an object literal that holds it, or (exported only as default)
 * its own name. A shape it cannot resolve statically (a computed `import()`,
 * `require`, `createRequire`, a member it cannot find, an anonymous default
 * function, a listener it cannot follow, an emit on a receiver it cannot tie
 * to its listeners) fails closed as cronUnreadable, and so does any value a
 * test can reach by a name (an export, an object member, a factory's result,
 * a member a constructor assigns) that the walk cannot resolve to a function
 * or to a value that is no function. A function held as a value (stored in a
 * container, handed to a constructor, assigned to an exported `let` later, a
 * comma expression's value) is reached by the value that holds it, and the
 * value's name is checked when what it holds reaches a database operation
 * (game-wide-lock-cron-walk.mjs, held values); the registry itself
 * (cronJobRegistry) is exempt, since a test runs its jobs through `.run(...)`,
 * which rule 1 catalogues as a cron registry job run. A
 * reached function that reaches no database operation (no Prisma model or raw
 * call, no use of the database client) cannot change a row; it needs no entry
 * of its own when its module is listed in cronModulesWithoutDatabase. A
 * cronNamesNotAllRow entry lists the files it covers (each file that exposes
 * the name or defines the function), and `start` is exempt only as the cron
 * service's own; the same name anywhere else is checked on its own. A new job,
 * or a new function under one, cannot miss the catalog.
 *
 * And, over the routers (checkRouteCatalog): every catalogued route is still
 * registered in the router allRowRouteRegistrations names, its pattern
 * matches its address, and the address is where backend/app.mjs and the
 * router registry (backend/app/routers.mjs) mount that router; every route
 * registered on an Express router (express.Router(), Router() under any
 * imported name, an express() app) in backend/ whose handlers reach an
 * all-row or scopable entry point (the same call walk) is catalogued, or
 * listed in the allowlist's routesReachingAllRowJob with its reason. An entry
 * covers the first registration of its method and path only. A router the
 * catalog cannot read (`router.route()`, `.param()`, a computed method, a
 * Router() not bound to a name) fails closed, and so, in any file the
 * registry reaches and in backend/app.mjs, does a registration on anything
 * else (an imported router, a parameter, a chained registration); in the
 * other files app.mjs loads, such a registration fails when its handlers
 * reach an all-row or scopable entry point. app.mjs mounting the registry's
 * routers (names it destructures from buildRouters()) is not walked again:
 * their routes are read where they are registered.
 *
 * The allowlist (game-wide-lock-allowlist.json) names calls the scanner cannot
 * see are scoped or refused (an authorization suite that only gets 401/403, a
 * stubbed registry run, a scope passed in a variable), each pinned to the exact
 * text of every call line it covers and its reason, and the few files that are
 * exclusive for a reason that is not a call. A new call in an allowlisted file,
 * even one with the same text as a pinned one, is not covered. An entry or a
 * pinned call that no longer matches anything fails as stale. A pin covers a
 * call line, not each run of it: a row added to an `it.each` table that feeds a
 * pinned line, or a changed variable a pinned line passes, is not seen; review
 * such a change by hand.
 *
 * Text-level, like the other doctrine checks: comments are blanked first, and
 * a call is the entry point's name followed by `(`. A route held in a constant
 * (`const RUN = \`${staffApi}/payroll/grooms/run\``) counts at the constant and
 * at every reference to it. A call routed through a helper module the test
 * imports is not seen, but for the table locks of rules 7 and 8; keep all-row
 * runs in the test file itself.
 *
 * Auto-runs via scripts/doctrine-checks/run-all.sh by file-name pattern.
 */
import fs from 'node:fs';
import { builtinModules as nodeBuiltins, createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { walkFiles, readScannedFileSyncTolerant } from '../lib/doctrine-scan-patterns.mjs';
import { createCallWalker } from './game-wide-lock-cron-walk.mjs';
import { isMainScript } from '../preflight/isMainScript.mjs';

const label = 'game-wide-lock-exclusive';
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Jest's own docblock parser, resolved from jest-runner the way jest-runner
// loads it to hand `docblockPragmas` to the test environment: the backend's
// jest-runner (backend/node_modules, its own lockfile), the one that runs the
// backend tests and takes the lock (`npm run test:backend:targeted`, CI).
const jestDocblock = createRequire(
  path.join(repoRoot, 'backend', 'node_modules', 'jest-runner', 'package.json')
)('jest-docblock');
export const allowlistPath = path.join(
  repoRoot,
  'scripts',
  'doctrine-checks',
  'game-wide-lock-allowlist.json'
);

export const gameWideLockPragma = 'gameWideLock';
export const gameWideLockModes = ['shared', 'exclusive', 'none'];

/**
 * Entry points that always run over every player's rows. Each is the name a
 * test calls (directly or as a cronJobService method).
 */
export const allRowEntryPoints = [
  // Equoria-yaagy.7: the career totals of every player and horse; takes the results table.
  'foldCareerTotals',
  'rebuildCareerTotals',
  'rebuildAlone',
  'runCareerTotalsFold',
  // Foaling: every overdue mare.
  'runFoalingJob',
  'runFoalingJobScheduled',
  'triggerFoalingJob',
  // Rider and trainer retirement: every due rider and trainer, and the passes
  // under the wrappers (Equoria-umw66 review 1).
  'processRiderTrainerRetirement',
  'processRiderRetirement',
  'runRiderTrainerRetirement',
  'autoRetireOverdueTrainers',
  'retireRidersAtTheirAge',
  'noticeRidersRetiringNextWeek',
  // Career weeks: every active rider and trainer.
  'incrementWeeklyCareerWeeks',
  'tickRiderTrainerCareerWeeks',
  'tickEveryActiveStaff',
  // Groom career progression and payroll, unscoped job wrappers.
  'runGroomCareerProgression',
  'runSalaryProcessing',
  // Missed staff pay weeks: the daily job and the start of the server (Equoria-82zoc).
  // The function under both corrects every rider's hire date, also when handed one player.
  'runStaffPayCatchUp',
  'catchUpStaffPayAtStart',
  // One scheduled run of whatever registered job it is handed (Equoria-k8gaf).
  'runScheduled',
  'settleStaffPayWeeks',
  // Rider hire dates left behind by an older server: every rider (Equoria-cs5sh.3).
  'repairRiderHireDates',
  // New riders: counts and fills the one pool every player shares (Equoria-cs5sh.4), and
  // the nightly job's run (Equoria-cs5sh.5).
  'fillRiderPool',
  // New riders: the nightly job's Monday change removes the ones who have waited a week,
  // then fills (Equoria-cs5sh.11).
  'rotateRiderPool',
  'runRiderPoolFill',
  // The rider Hall of Fame (Equoria-75ypl.1): reads every retired rider and closes whole months,
  // and the nightly job's run.
  'chooseRidersOfTheMonth',
  'runRiderHallOfFame',
  // Hall of fame rounds, daily news.
  'runHallOfFameRounds',
  'postDailyNewsEntries',
  'postDailyNews',
  // Club News alone, as the election job posts it (Equoria-eg6wa.2).
  'postClubNews',
  // The nightly show pass: every due show.
  'executeOvernightShows',
  // Club elections: every due election.
  'transitionElectionStatuses',
  // Staff familiarity: every assigned pair.
  'accrueAssignedStaffFamiliarity',
  'accrueStaffFamiliarity',
  // Owed weekly rewards (Equoria-m1wpx, Q-DESK-661): every unclaimed owed row.
  'grantOwedWeeklyRewards',
  'runOwedWeeklyRewards',
  // The winner's piece of every settled theme show (Equoria-4m2ca.7), and the hourly job's run,
  // which gives them besides opening the month's Parades and posting their News.
  'giveThemeShowPrizes',
  'runSeasonalThemeParades',
  // The same job's reminder to every Head Admin of an unpublished month (Equoria-4m2ca.2).
  'remindOfUnpublishedTheme',
  // Club treasury weekly pay (Equoria-yu25a, Q-DESK-800): every club, as the job runs it.
  'runClubTreasuryWeeklyPay',
  // Premium members' monthly tokens (Equoria-hoawb.2): every member, as the job runs it.
  'runMembershipTokens',
  // The monthly President votes (Equoria-eg6wa.2): every club, as the job runs it.
  'runMonthlyPresidentVotes',
  // Trait reveal, as the nightly job runs it.
  'revealTraitsFromCare',
  // The nightly-job hold (the one game_control row) and time-back.
  'setJobHold',
  'restoreHold',
  'applyTimeBack',
  'undoTimeBack',
  // Retention purges and other registry jobs over whole tables, and the
  // functions under the cron wrappers (Equoria-umw66).
  'cleanupExpiredTokens',
  'runTokenCleanup',
  'purgeExpiredAuditLogs',
  'purgeExpiredCronRunLogs',
  'purgeStaleStaffCheckins',
  'purgeStaleStaffCheckinRecords',
  'purgeSettledEmails',
  'recordDocCoverageSnapshot',
  'purgeExpiredDocCoverageSnapshots',
  // Rider retirement schedules for every rider that lacks one (a hand-run script).
  'backfillRiderRetirementSchedules',
  // Manual triggers of registry jobs (services/cronJobService.mjs).
  'triggerTokenCleanup',
  'triggerSalaryProcessing',
  'triggerRiderTrainerRetirement',
  // The scheduler: once started, every registry job runs on its real-clock
  // schedule (the email outbox every five minutes) until it is stopped.
  'initializeCronJobs',
];

/**
 * Entry points that run over every player's rows unless the call narrows them.
 * `scope` matches the call's argument text when it is narrowed.
 */
export const scopableEntryPoints = {
  processWeeklySalaries: /\buserId\b/,
  settleEndedGroomPayWeek: /\buserId\b/,
  settleEndedRiderPayWeek: /\buserId\b/,
  // processWeeklyCareerProgression(userId): any argument but null/undefined.
  processWeeklyCareerProgression: /^\s*(?!null\b|undefined\b)\S/,
  processHorseBirthdays: /\b(horseIds|specificHorseId)\b/,
  // Equoria-wa1ze: stores the word for every horse's age: Mare or Stallion from 3, Filly or Colt under 3.
  writeGrownHorseSexes: /\bhorseIds\b/,
  // Equoria-wa1ze: ends the stud listing of every horse under 3.
  endYoungStudListings: /\bhorseIds\b/,
  processHorseAging: /\bhorseIds\b/,
  manualHorseAging: /\bhorseIds\b/,
  runNightlyTraitReveal: /\bhorseIds\b/,
  executeClosedShows: /\bshowIds\b/,
  settleDueConformationShows: /\bshowIds\b/,
  reapStaleExecutingShows: /\bshowIds\b/,
  deliverEmailOutbox: /\bkeys\b/,
  runEmailOutbox: /\bkeys\b/,
  // Claims the next due email of any player unless handed its keys.
  claimDueEmails: /\bkeys\b/,
  // Equoria-yu25a: every club's weekly pay unless handed the clubs.
  payClubTreasuryWeeks: /\bclubIds\b/,
  // Equoria-hoawb.2: every Premium member's monthly tokens unless handed the players.
  payMembershipTokens: /\buserIds\b/,
  // Equoria-eg6wa.2: every club's monthly President vote unless handed the clubs.
  openMonthlyPresidentVotes: /\bclubIds\b/,
  // Equoria-jyf8c.5: every horse's missing Prestige ranks, unless handed the horses; the nightly
  // job's run passes none.
  catchUpHorsePrestigeRanks: /\bhorseIds\b/,
  runPrestigeRankCatchUp: /\bhorseIds\b/,
  // Equoria-2xni0.4: every breeder's standing in every breed, unless handed the players; the
  // nightly job's run passes none.
  nameBreederStandings: /\buserIds\b/,
  runBreederStandings: /\buserIds\b/,
  // Equoria-hmm14.6: the Laurel Gold of every horse's ranks, unless handed the horses.
  grantLaurelGold: /\bhorseIds\b/,
};

/** Call shapes that are not a plain `name(`: the payroll port returns the run. */
export const allRowCallPatterns = [['groomPayrollRun()()', /\bgroomPayrollRun\s*\(\s*\)\s*\(/g]];

/**
 * Starting the scheduler: `<service>.start()` on the CronJobService singleton,
 * under `cronJobService` or whatever name the file imports services/cronJobs.mjs
 * as. (`start` alone is too common a name to catalogue.)
 */
export const schedulerStartEntryPoint = 'cron scheduler start';
export const schedulerStartMethod = 'start';
const cronServiceModule = /(?:^|\/)services\/cronJobs\.mjs$/;

/**
 * Routes whose handler runs an all-row job or switches the hold / time-back.
 * Only routes the backend still serves: POST /admin/cron/start and /stop were
 * retired (q158, q377, Equoria-s6cd0), and POST /admin/notifications/backfill-prune
 * with its every-user prune (Q-DESK-511 A, Equoria-xfzxz); they answer the app's
 * route-not-found 404, so a request to them starts nothing and is not a call. The scheduler start
 * itself stays catalogued (`cron scheduler start`, initializeCronJobs).
 */
export const allRowRoutes = [
  ['route time-back apply', /\/time-back\/apply\b/],
  ['route time-back undo', /\/time-back\/[^'"`\s]*\/undo\b/],
  ['route jobs hold', /\/jobs\/hold\b/],
  ['route jobs release', /\/jobs\/release\b/],
  ['route foaling trigger', /\/foaling\/trigger\b/],
  ['route age every horse', /\/admin\/horses\/age(?![\w/-])/],
  ['route trait evaluation', /\/admin\/traits\/evaluate\b/],
  ['route groom payroll run', /\/payroll\/grooms\/run\b/],
];

/**
 * Where each catalogued route is registered: the router file, the method and
 * the path it registers, and the address the app serves it at (the router's
 * mount plus that path). checkRouteCatalog holds the catalog to the routers:
 * each entry is still registered, its pattern matches the address, and every
 * registration whose handlers reach an all-row entry point is catalogued.
 */
export const allRowRouteRegistrations = {
  'route time-back apply': {
    router: 'backend/modules/staff/routes/staffRoutes.mjs',
    method: 'post',
    path: '/time-back/apply',
    address: '/api/v1/staff/time-back/apply',
  },
  'route time-back undo': {
    router: 'backend/modules/staff/routes/staffRoutes.mjs',
    method: 'post',
    path: '/time-back/:timeBackId/undo',
    address: '/api/v1/staff/time-back/:timeBackId/undo',
  },
  'route jobs hold': {
    router: 'backend/modules/staff/routes/staffRoutes.mjs',
    method: 'post',
    path: '/jobs/hold',
    address: '/api/v1/staff/jobs/hold',
  },
  'route jobs release': {
    router: 'backend/modules/staff/routes/staffRoutes.mjs',
    method: 'post',
    path: '/jobs/release',
    address: '/api/v1/staff/jobs/release',
  },
  'route foaling trigger': {
    router: 'backend/modules/admin/routes/adminRoutes.mjs',
    method: 'post',
    path: '/foaling/trigger',
    address: '/api/v1/admin/foaling/trigger',
  },
  'route age every horse': {
    router: 'backend/modules/admin/routes/adminRoutes.mjs',
    method: 'post',
    path: '/horses/age',
    address: '/api/v1/admin/horses/age',
  },
  'route trait evaluation': {
    router: 'backend/modules/admin/routes/adminRoutes.mjs',
    method: 'post',
    path: '/traits/evaluate',
    address: '/api/v1/admin/traits/evaluate',
  },
  'route groom payroll run': {
    router: 'backend/modules/staff/routes/staffRoutes.mjs',
    method: 'post',
    path: '/payroll/grooms/run',
    address: '/api/v1/staff/payroll/grooms/run',
  },
};

/**
 * A cron registry job run: `job.run(...)`, `retentionJob.run(cronJobService)`,
 * and a run on an element or a lookup of the registry
 * (`cronJobRegistry[0].run(...)`, `cronJobRegistry.find(...).run(...)`). Any use of `.run`
 * on a name bound to a job counts too (jobBindings).
 * Four registry jobs ignore the service they are handed and run for real, so a
 * stub service does not make the run safe.
 */
const registryRun =
  /\b(?:job|[A-Za-z]\w*Job)\.run\s*\(|\bcronJobRegistry\b[^;\n]*[\])]\s*\.\s*run\s*\(/g;
export const registryRunEntryPoint = 'cron registry job run';

const scannedRoots = ['backend', 'tests'];
const skipDirNames = new Set(['node_modules', '.jest-cache', 'coverage', 'dist', 'build']);
const isTestFile = (name) => /\.test\.(mjs|js)$/.test(name);

/**
 * Blank out comments (keeping newlines and every other character's position),
 * so names and pragmas inside comments never count. Strings and template
 * literals are kept (route paths live in them) unless `strings` is set, which
 * blanks their contents too (a test title that names a job is not a call).
 */
export function blankComments(source, { strings = false } = {}) {
  let out = '';
  let state = 'code';
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    const next = source[i + 1];
    if (state === 'line') {
      if (ch === '\n') {
        state = 'code';
        out += ch;
      } else {
        out += ch === '\r' ? ch : ' ';
      }
      continue;
    }
    if (state === 'block') {
      if (ch === '*' && next === '/') {
        out += '  ';
        i += 1;
        state = 'code';
      } else {
        out += ch === '\n' || ch === '\r' ? ch : ' ';
      }
      continue;
    }
    if (state === 'code') {
      if (ch === '/' && next === '/') {
        state = 'line';
        out += ' ';
        continue;
      }
      if (ch === '/' && next === '*') {
        state = 'block';
        out += '  ';
        i += 1;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === '`') {
        state = ch;
      }
      out += ch;
      continue;
    }
    // Inside a string or template literal.
    const keep = (c) => (!strings || c === '\n' || c === '\r' ? c : ' ');
    if (ch === '\\') {
      out += keep(ch) + keep(source[i + 1] ?? '');
      i += 1;
    } else if (ch === state) {
      out += ch;
      state = 'code';
    } else if (ch === '\n' && state !== '`') {
      out += ch;
      state = 'code';
    } else {
      out += keep(ch);
    }
  }
  return out;
}

/** The comment text of `source`, everything else blanked (newlines kept). */
export function commentsOnly(source) {
  const code = blankComments(source);
  let out = '';
  for (let i = 0; i < source.length; i += 1) {
    out += code[i] === source[i] && source[i] !== '\n' ? ' ' : source[i];
  }
  return out;
}

/**
 * The file's docblock pragmas exactly as jest-runner hands them to the test
 * environment: `parse(extract(source))` on the raw source (no shebang
 * stripping; the comment must come first).
 */
export function readDocblockPragmas(source) {
  const docblock = jestDocblock.extract(source);
  return { docblock, pragmas: jestDocblock.parse(docblock) };
}

/**
 * The `@gameWideLock` mode the test environment will take, and every problem
 * with how the file sets it. Validation is the environment's own rule
 * (gameWideLockModeFromPragmas in backend/__tests__/helpers/gameWideSuiteLock.mjs,
 * not imported: it loads `pg`, and this check is loaded by a `none` file):
 * one string value whose trimmed text is a mode.
 */
export function readGameWideLockPragma(source) {
  const { docblock, pragmas } = readDocblockPragmas(source);
  const value = pragmas[gameWideLockPragma];
  const mention = new RegExp(`@${gameWideLockPragma}\\b`, 'g');
  const inDocblock = (docblock.match(mention) ?? []).length;
  // Only comments count as a pragma written elsewhere; a string that spells it
  // (a planted fixture in a test) is not one.
  const everywhere = (commentsOnly(source).match(mention) ?? []).length;
  const parsed = value === undefined ? 0 : Array.isArray(value) ? value.length : 1;
  const problems = [];
  let mode = 'shared';
  if (Array.isArray(value)) {
    problems.push(`@${gameWideLockPragma} is set ${value.length} times`);
  } else if (typeof value === 'string') {
    if (gameWideLockModes.includes(value.trim())) {
      mode = value.trim();
    } else {
      problems.push(
        `@${gameWideLockPragma} ${JSON.stringify(value)} is not one of ${gameWideLockModes.join(', ')} (as Jest reads it: a line run on after the value joins it)`
      );
    }
  }
  if (inDocblock > parsed) {
    problems.push(
      `@${gameWideLockPragma} is written in a form Jest does not read as the pragma (write \`@${gameWideLockPragma} <mode>\` on its own line)`
    );
  }
  if (everywhere > inDocblock) {
    problems.push(
      `@${gameWideLockPragma} appears outside the leading docblock (Jest ignores it there; put it in the comment block that starts the file)`
    );
  }
  return { mode, explicit: value !== undefined, problems };
}

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

/** The argument text of the call whose `(` is at `open`, up to its matching `)`. */
function argumentText(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '(') depth += 1;
    else if (text[i] === ')') {
      depth -= 1;
      if (depth === 0) return text.slice(open + 1, i);
    }
  }
  return text.slice(open + 1);
}

/** The text of a 1-based line of `source`, trimmed. */
function lineText(source, line) {
  return (source.split('\n')[line - 1] ?? '').trim();
}

const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The names a file binds the CronJobService singleton to: `cronJobService`
 * always, plus the default (or `default as`) import of services/cronJobs.mjs.
 */
function cronServiceBindings(source) {
  const names = new Set(['cronJobService']);
  for (const imp of staticImports(source)) {
    if (cronServiceModule.test(imp.specifier.replace(/^@services\//, 'services/'))) {
      if (imp.defaultName) names.add(imp.defaultName);
      for (const [local, imported] of imp.named) {
        if (imported === 'default') names.add(local);
      }
    }
  }
  return [...names];
}

/**
 * The names a file binds a registry job to, whatever they are: the default import of a module of
 * services/jobs, a variable set from cronJobRegistry, and the variable of a loop over it.
 */
function jobBindings(source, code) {
  const names = new Set();
  for (const { specifier, defaultName, named } of staticImports(source)) {
    if (!/(?:^|\/)services\/jobs\/[\w$]+Job\.mjs$/.test(specifier)) continue;
    if (defaultName) names.add(defaultName);
    for (const [local, imported] of named) {
      if (imported === 'default') names.add(local);
    }
  }
  const fromRegistry =
    /(?<![\w$.])(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?:=|of)\s*cronJobRegistry(?![\w$])/g;
  for (const m of code.matchAll(fromRegistry)) names.add(m[1]);
  return [...names];
}

/**
 * Every catalogued all-row call site in one test file's source:
 * [{ entryPoint, line, text }], text being the trimmed source line.
 */
export function findAllRowCallSites(source) {
  const code = blankComments(source, { strings: true });
  const withStrings = blankComments(source);
  const found = [];
  const at = (entryPoint, text, index) => {
    const line = lineOf(text, index);
    found.push({ entryPoint, line, text: lineText(source, line) });
  };
  const callRe = (name) => new RegExp(`(?<![\\w$])(?<!function\\s+)${name}\\s*\\(`, 'g');
  for (const name of allRowEntryPoints) {
    for (const m of code.matchAll(callRe(name))) {
      at(name, code, m.index);
    }
  }
  for (const [name, scope] of Object.entries(scopableEntryPoints)) {
    for (const m of code.matchAll(callRe(name))) {
      const args = argumentText(code, m.index + m[0].length - 1);
      if (!scope.test(args)) {
        at(`${name} (unscoped)`, code, m.index);
      }
    }
  }
  for (const [name, pattern] of allRowCallPatterns) {
    for (const m of code.matchAll(pattern)) {
      at(name, code, m.index);
    }
  }
  for (const binding of cronServiceBindings(source)) {
    const start = new RegExp(
      `(?<![\\w$.])${escapeRe(binding)}\\s*\\.\\s*${schedulerStartMethod}\\s*\\(`,
      'g'
    );
    for (const m of code.matchAll(start)) {
      at(schedulerStartEntryPoint, code, m.index);
    }
  }
  const lines = withStrings.split('\n');
  for (const [name, route] of allRowRoutes) {
    for (const m of withStrings.matchAll(new RegExp(route.source, 'g'))) {
      at(name, withStrings, m.index);
      // A route held in a constant is requested through the constant: every
      // reference to it is a call site too.
      const line = lineOf(withStrings, m.index);
      // Only a constant whose whole initializer is the route string.
      const literal = /^\s*(['"`]).*\1\s*;?\s*$/;
      const decl = /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*([\s\S]*)$/;
      let declLine = line;
      let held = decl.exec(lines[line - 1]);
      if (held && !literal.test(held[2])) held = null;
      if (!held && literal.test(lines[line - 1])) {
        const previous = decl.exec(lines[line - 2] ?? '');
        if (previous && previous[2].trim() === '') {
          declLine = line - 1;
          held = previous;
        }
      }
      if (held) {
        const ref = new RegExp(`(?<![\\w$.])${escapeRe(held[1])}(?![\\w$])`, 'g');
        for (const r of code.matchAll(ref)) {
          if (lineOf(code, r.index) !== declLine) {
            at(name, code, r.index);
          }
        }
      }
    }
  }
  const registryRuns = new Set([...code.matchAll(registryRun)].map((m) => m.index));
  for (const binding of jobBindings(source, code)) {
    const run = new RegExp(`(?<![\\w$.])${escapeRe(binding)}\\s*\\.\\s*run(?![\\w$])`, 'g');
    for (const m of code.matchAll(run)) registryRuns.add(m.index);
  }
  for (const index of registryRuns) {
    at(registryRunEntryPoint, code, index);
  }
  return found.sort((a, b) => a.line - b.line);
}

/** Every catalogued all-row call in one test file's source: [{ entryPoint, line }]. */
export function findAllRowCalls(source) {
  return findAllRowCallSites(source).map(({ entryPoint, line }) => ({ entryPoint, line }));
}

/** The index of the bracket closing the one at `open` (`(`/`)` or `{`/`}`). */
function matchClose(text, open) {
  const pair = { '(': ')', '{': '}', '[': ']' };
  const openCh = text[open];
  const closeCh = pair[openCh];
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === openCh) depth += 1;
    else if (text[i] === closeCh) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return text.length - 1;
}

/** The literal module name passed at the `(` at `open`, or null when it is not a plain string. */
function literalArgument(code, real, open) {
  const close = matchClose(code, open);
  const arg = /^\s*(['"`])([^'"`\n]*?)\1\s*(?:,[\s\S]*)?$/.exec(real.slice(open + 1, close));
  return arg && !arg[2].includes('${') ? arg[2] : null;
}

/**
 * The static `import`s of a source file: [{ specifier, defaultName, namespace,
 * named: [[local, imported]] }]. Read from code with comments and string
 * contents blanked (an import spelled inside a string is not one); the
 * specifier is then read from the same span of the text with strings kept.
 */
function staticImports(source) {
  const code = blankComments(source, { strings: true });
  const real = blankComments(source);
  const out = [];
  for (const m of code.matchAll(/(?<![\w$.])import\s+([\w$*{},\s]+?)\s+from\s*(['"])[^'"\n]*\2/g)) {
    const specifier = /(['"])([^'"\n]*)\1\s*$/.exec(real.slice(m.index, m.index + m[0].length))[2];
    const clause = m[1];
    const defaultName = /^\s*([A-Za-z_$][\w$]*)\s*(?:,|$)/.exec(clause)?.[1] ?? null;
    const namespace = /\*\s*as\s+([A-Za-z_$][\w$]*)/.exec(clause)?.[1] ?? null;
    const named = [];
    for (const part of (/\{([^}]*)\}/.exec(clause)?.[1] ?? '').split(',')) {
      const pair = /^\s*([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?\s*$/.exec(part);
      if (pair) named.push([pair[2] ?? pair[1], pair[1]]);
    }
    out.push({ specifier, defaultName, namespace, named });
  }
  return out;
}

/**
 * Every module a source file loads: [{ specifier, line }], specifier null when
 * the file loads something the scanner cannot name (an import() or require()
 * of a computed name).
 */
export function moduleLoads(source) {
  const code = blankComments(source, { strings: true });
  const real = blankComments(source);
  const loads = [];
  const add = (specifier, index) => loads.push({ specifier, line: lineOf(code, index) });
  const literal = [
    /(?<![\w$.])import\s+[\w$*{},\s]+?\s+from\s*(['"])[^'"\n]*\1/g,
    /(?<![\w$.])import\s*(['"])[^'"\n]*\1/g,
    /(?<![\w$.])export\s+(?:\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s*from\s*(['"])[^'"\n]*\1/g,
  ];
  for (const form of literal) {
    for (const m of code.matchAll(form)) {
      add(/(['"])([^'"\n]*)\1\s*$/.exec(real.slice(m.index, m.index + m[0].length))[2], m.index);
    }
  }
  // import(), require(), jest.requireActual / requireMock, process.getBuiltinModule.
  const loaders =
    /(?<![\w$.])(?:import|require|jest\s*\.\s*(?:requireActual|requireMock)|process\s*\.\s*getBuiltinModule)\s*\(/g;
  for (const m of code.matchAll(loaders)) {
    add(literalArgument(code, real, m.index + m[0].length - 1), m.index);
  }
  // Code run from a string (eval, called or passed on as indirect eval; the
  // Function constructor, with or without new) and require reached through a
  // global (`globalThis.require`, `global.require`, `process.mainModule`,
  // `module.require`) load what the scanner cannot name (Equoria-0tbga).
  // (A string, which the scan blanks, so this file never spells a use.)
  const evaluated = new RegExp(
    String.raw`(?<![\w$.])eval(?![\w$])|(?<![\w$.])Function\s*\(|(?<![\w$.])(?:globalThis|global|self|window)\s*\.\s*require(?![\w$])|(?<![\w$.])process\s*\.\s*mainModule(?![\w$])|(?<![\w$.])module\s*\.\s*require(?![\w$])`,
    'g'
  );
  for (const m of code.matchAll(evaluated)) add(null, m.index);
  // createRequire: called in place (`createRequire(url)('x')`), or bound to a
  // name whose every call is a load (`const load = createRequire(url); load('x')`).
  // Any other use of it (passed on, aliased, a member call) is a load the
  // scanner cannot name.
  // (Built from two strings, which the scan blanks and which neither spells
  // the name, so this file never spells a use.)
  // The loader under any local name: `import { createRequire as cr }`, or
  // `const { createRequire: cr } = nodeModule` (an object value spelled that
  // way counts too; an over-read fails closed).
  const loader = ['create', 'Require'].join('');
  const loaderNames = new Set([loader]);
  for (const a of code.matchAll(
    new RegExp(`(?<![\\w$])${loader}\\s*(?:as\\s+|:\\s*)([A-Za-z_$][\\w$]*)`, 'g')
  )) {
    loaderNames.add(a[1]);
  }
  const loaderUses = [...loaderNames]
    .flatMap((name) => [...code.matchAll(new RegExp(`(?<![\\w$])${escapeRe(name)}\\b`, 'g'))])
    .sort((x, y) => x.index - y.index);
  for (const m of loaderUses) {
    const before = code.slice(0, m.index);
    if (/(?<![\w$.])import\s*\{[^}]*$/.test(before)) continue;
    // An object key spelled createRequire is not the loader; the name a
    // destructuring binds it to is its declaration.
    if (/[{,]\s*$/.test(before) && /^\s*:/.test(code.slice(m.index + m[0].length))) continue;
    if (m[0] !== loader && new RegExp(`(?<![\\w$])${loader}\\s*:\\s*$`).test(before)) continue;
    // A member named like an alias (`x.cr`) is not the alias.
    if (m[0] !== loader && /\.\s*$/.test(before)) continue;
    const open = /^\s*\(/.exec(code.slice(m.index + m[0].length));
    if (!open) {
      add(null, m.index);
      continue;
    }
    const after = matchClose(code, m.index + m[0].length + open[0].length - 1) + 1;
    const call = /^\s*\(/.exec(code.slice(after));
    const bound =
      /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:[A-Za-z_$][\w$]*\s*\.\s*)?$/.exec(before);
    if (call) {
      add(literalArgument(code, real, after + call[0].length - 1), m.index);
    } else if (bound) {
      for (const c of code.matchAll(new RegExp(`(?<![\\w$.])${escapeRe(bound[1])}\\b`, 'g'))) {
        if (c.index <= m.index) continue;
        const use = /^\s*\(/.exec(code.slice(c.index + c[0].length));
        add(
          use ? literalArgument(code, real, c.index + c[0].length + use[0].length - 1) : null,
          c.index
        );
      }
    } else {
      add(null, m.index);
    }
  }
  // The loader's name or require's as a string key: a computed access or key
  // (`m['createRequire']`, `{ ['createRequire']: cr } = m`, `globalThis['require']`),
  // a quoted key (`{ 'createRequire': cr } = m`), or an argument of Reflect
  // (`Reflect.get(m, 'createRequire')`). Read from the text with strings kept,
  // since the scan above blanks them; the quotes must be code (not inside
  // another string). Whatever it reaches is a load the scanner cannot name.
  for (const s of real.matchAll(/(['"`])(?:createRequire|require)\1/g)) {
    const end = s.index + s[0].length - 1;
    const literal =
      code[s.index] === s[1] && code[end] === s[1] && /^\s*$/.test(code.slice(s.index + 1, end));
    const before = code.slice(Math.max(0, s.index - 400), s.index);
    const keyed =
      /\[\s*$/.test(before) ||
      /^\s*:/.test(code.slice(end + 1)) ||
      /(?<![\w$.])Reflect\s*\.\s*[A-Za-z]+\s*\([^()]*$/.test(before);
    if (literal && keyed) add(null, s.index);
  }
  // node:module itself held under a name (`import m from 'node:module'`,
  // `import * as m from 'module'`): a use of it other than a dotted member
  // (`m.createRequire`, read above) or a plain destructuring is a computed
  // access (`m['create' + 'Require']`, `Object.values(m)`, `Reflect.get(m, k)`)
  // the scanner cannot name.
  for (const imp of staticImports(source)) {
    if (!/^(node:)?module$/.test(imp.specifier)) continue;
    for (const name of [imp.defaultName, imp.namespace].filter(Boolean)) {
      for (const u of code.matchAll(new RegExp(`(?<![\\w$.])${escapeRe(name)}(?![\\w$])`, 'g'))) {
        const before = code.slice(0, u.index);
        const after = code.slice(u.index + u[0].length);
        if (/(?<![\w$.])import\s+[^;]*$/.test(before) && /^[\w$*{},\s]*from\b/.test(after))
          continue;
        if (/^\s*\.\s*[A-Za-z_$]/.test(after)) continue;
        if (/\{[^{}[\]]*\}\s*=\s*$/.test(before)) continue;
        add(null, u.index);
      }
    }
  }
  return loads;
}

/**
 * Module names that are a database client: Prisma, the Postgres drivers, and
 * the common query builders, ORMs, job queues and other SQL drivers.
 */
const databasePackages = new Set([
  'pg',
  'pg-pool',
  'pg-native',
  'postgres',
  'prisma',
  '.prisma',
  'pg-boss',
  'pg-promise',
  'knex',
  'kysely',
  'sequelize',
  'typeorm',
  'drizzle-orm',
  'slonik',
  'mysql',
  'mysql2',
  'sqlite3',
  'better-sqlite3',
  '@electric-sql/pglite',
]);
const databaseDir = 'packages/database/';
/** The backend Jest moduleNameMapper aliases (backend/jest.config.mjs). */
const moduleAliases = [
  [/^@prisma-client$/, 'packages/database/prismaClient.mjs'],
  [/^@logger$/, 'backend/utils/logger.mjs'],
  [/^@(middleware|utils|models|services|errors)\/(.*)$/, 'backend/$1/$2'],
];

/** Built-ins, and packages over them, that start code the scanner cannot follow. */
const processModules = new Set(['child_process', 'worker_threads', 'cluster']);
const processPackages = new Set(['cross-spawn', 'execa', 'tinyexec', 'shelljs', 'zx', 'node-pty']);

function resolveLoad(fromAbs, specifier, root) {
  if (specifier === null) return { kind: 'unknown' };
  if (specifier.startsWith('node:') || isBuiltin(specifier)) {
    const name = specifier.replace(/^node:/, '').split('/')[0];
    return { kind: processModules.has(name) ? 'process' : 'builtin', name };
  }
  let base;
  if (specifier.startsWith('.') || path.isAbsolute(specifier)) {
    base = path.resolve(path.dirname(fromAbs), specifier);
  } else {
    const alias = moduleAliases.find(([re]) => re.test(specifier));
    if (alias) {
      base = path.join(root, specifier.replace(alias[0], alias[1]));
    } else {
      const parts = specifier.split('/');
      const name = specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
      const isDatabase = databasePackages.has(name) || name.startsWith('@prisma/');
      if (processPackages.has(name)) return { kind: 'process', name };
      return { kind: isDatabase ? 'database' : 'package', name };
    }
  }
  const candidates = [
    base,
    base.replace(/\.js$/, '.mjs'),
    `${base}.mjs`,
    `${base}.js`,
    path.join(base, 'index.mjs'),
    path.join(base, 'index.js'),
  ];
  const abs = candidates.find((c) => fs.existsSync(c) && fs.statSync(c).isFile());
  if (!abs) return { kind: 'unresolved' };
  const rel = path.relative(root, abs).split(path.sep).join('/');
  if (rel.startsWith(databaseDir)) return { kind: 'database', name: rel };
  if (rel.startsWith('..') || rel.split('/').includes('node_modules'))
    return { kind: 'package', name: rel };
  return { kind: 'file', abs, rel };
}

function isBuiltin(specifier) {
  return builtinModules.has(specifier.split('/')[0]);
}
const builtinModules = new Set(nodeBuiltins);

/**
 * Walk the static import closure of `fileAbs` (relative files inside the repo;
 * packages are not entered). Returns null, or the first load that reaches a
 * database client or that the scanner cannot name, with the import chain.
 */
export function findDatabaseLoad(fileAbs, root = repoRoot) {
  const seen = new Set([fileAbs]);
  const queue = [[fileAbs, [path.relative(root, fileAbs).split(path.sep).join('/')]]];
  while (queue.length > 0) {
    const [abs, chain] = queue.shift();
    if (!/\.(mjs|js|cjs)$/.test(abs)) continue;
    const source = fs.readFileSync(abs, 'utf8');
    for (const load of moduleLoads(source)) {
      const where = `${chain.join(' -> ')}:${load.line}`;
      const target = resolveLoad(abs, load.specifier, root);
      if (target.kind === 'database') {
        return { chain: where, reason: `loads ${load.specifier}, a database client` };
      }
      if (target.kind === 'process') {
        return {
          chain: where,
          reason: `loads ${load.specifier}, which starts code the check cannot follow`,
        };
      }
      if (target.kind === 'unknown') {
        return {
          chain: where,
          reason: 'loads a module by a computed name the check cannot follow',
        };
      }
      if (target.kind === 'unresolved') {
        return { chain: where, reason: `loads ${load.specifier}, which the check cannot resolve` };
      }
      if (target.kind === 'file' && !seen.has(target.abs)) {
        seen.add(target.abs);
        queue.push([target.abs, [...chain, target.rel]]);
      }
    }
  }
  return null;
}

/**
 * SQL that takes a table-level lock which conflicts with an ordinary write's
 * (RowExclusive): trigger and rule DDL, ALTER TABLE / INDEX / MATERIALIZED
 * VIEW, LOCK [TABLE], TRUNCATE, CREATE / DROP INDEX, REINDEX, CLUSTER, VACUUM
 * FULL, REFRESH MATERIALIZED VIEW, and CREATE / DROP TABLE (a new table's
 * foreign key locks the table it references; CREATE TEMP TABLE cannot
 * reference a shared table and is not counted). Such a statement queues behind
 * any transaction that has written the table, and every later write to the
 * table queues behind it, so another file's row-lock barrier sees its own
 * session queued behind a lock it does not hold (Equoria-kly8b, Equoria-ngxha).
 * Matched in code and in string and template text (where SQL lives), never in
 * comments; a statement spelled in pieces (`'ALTER ' + 'TABLE'`) is not seen.
 * CLUSTER, and TRUNCATE without the word TABLE, count in upper case only, so
 * the words in prose (a test title that says "does not truncate") never do.
 *
 * LOCK counts in every PostgreSQL form, `LOCK [ TABLE ] [ ONLY ] name [ * ]
 * [, ...] [ IN lockmode MODE ] [ NOWAIT ]`, in any case: with neither TABLE
 * nor a mode it takes ACCESS EXCLUSIVE. Without the word TABLE it counts only
 * where a statement starts (a line start, a quote or backtick, an escaped
 * newline, `;`, `$$`, or PL/pgSQL BEGIN / THEN / ELSE / LOOP) and only when the
 * table list is followed by the statement's end (`;`, a quote, a line end, `)`,
 * `$$`) or by IN ... MODE / NOWAIT, so `lockHorse`, `pg_advisory_xact_lock`,
 * `SKIP LOCKED` and prose such as 'lock shows the row' never do.
 */
const lockName = String.raw`(?:\\?"[^"\n]+?\\?"|[A-Za-z_][\w$]*|\$\{[^}\n]*\})`;
const lockTable = String.raw`(?:ONLY\s+)?${lockName}(?:\s*\.\s*${lockName})*(?:\s*\*)?`;
const lockStatementPattern = new RegExp(
  String.raw`(?<=(?:^|[;'"\x60]|\\[nrt]|\$\$)[ \t\r\n]*|\b(?:BEGIN|THEN|ELSE|LOOP)[ \t\r\n]+)` +
    String.raw`LOCK\s+(?:TABLE\s+)?${lockTable}(?:\s*,\s*${lockTable})*` +
    String.raw`(?:\s+IN\s+[A-Za-z]+(?:\s+[A-Za-z]+)*?\s+MODE)?(?:\s+NOWAIT)?` +
    String.raw`(?=[ \t]*(?:[;'"\x60)\r\n]|\\[nrt]|\$\$|$))`,
  'gim'
);

export const tableLockStatementPatterns = [
  /\b(?:CREATE\s+(?:OR\s+REPLACE\s+)?(?:CONSTRAINT\s+)?|DROP\s+)(?:TRIGGER|RULE)\b/gi,
  /\bALTER\s+(?:TABLE|INDEX|MATERIALIZED\s+VIEW)\b/gi,
  /\bLOCK\s+TABLE\b/gi,
  lockStatementPattern,
  /\bTRUNCATE\s+TABLE\b/gi,
  /\bTRUNCATE\s+(?=(?:ONLY\s+)?["A-Za-z_])/g,
  /\b(?:CREATE\s+(?:UNIQUE\s+)?|DROP\s+)INDEX\b/gi,
  /\bREINDEX\b/gi,
  /\bCLUSTER(?:\s+VERBOSE)?(?:\s+["A-Za-z_][\w".]*(?:\s+USING\s+["A-Za-z_][\w".]*)?)?(?=\s*(?:;|$|['"`]))/gm,
  /\bVACUUM\s*(?:\(\s*)?FULL\b/gi,
  /\bREFRESH\s+MATERIALIZED\s+VIEW\b/gi,
  /\b(?:CREATE\s+(?:UNLOGGED\s+)?|DROP\s+)TABLE\b/gi,
];

/**
 * Every table-lock statement in one source file: [{ line, statement, text }],
 * one item per line (`statement` the first match on it, `text` the trimmed
 * line). Comments are blanked first; string and template text is kept.
 */
export function findTableLockStatements(source) {
  const code = blankComments(source);
  const byLine = new Map();
  for (const pattern of tableLockStatementPatterns) {
    for (const m of code.matchAll(pattern)) {
      const line = lineOf(code, m.index);
      const statement = m[0].replace(/\s+/g, ' ').replace(/[;\s]+$/, '');
      const prior = byLine.get(line);
      if (!prior || m.index < prior.index) byLine.set(line, { index: m.index, statement });
    }
  }
  return [...byLine.entries()]
    .sort(([a], [b]) => a - b)
    .map(([line, { statement }]) => ({ line, statement, text: lineText(source, line) }));
}

/** The longest a live table lock (rule 8) may say it holds a table. */
export const longestLiveTableLockMs = 5_000;

/** Names that run whatever registered job they are handed, or every one of them (rule 8). */
const anyJobRunners = ['runScheduled', 'initializeCronJobs'];

/** A test file, or a module only tests load. */
const isTestSide = (rel) => isTestFile(rel) || /(?:^|\/)(?:__tests__|tests)\//.test(rel);

/**
 * Every line of one source file that names one of `names` in code: as an
 * identifier, or as a quoted key at a computed access. Comments, strings and
 * test titles do not count. [{ line, name, text }], one item per line.
 */
export function findNamedLines(source, names) {
  const code = blankComments(source, { strings: true });
  const real = blankComments(source);
  const byLine = new Map();
  for (const name of names) {
    const id = escapeRe(name);
    const hits = [
      ...code.matchAll(new RegExp(`(?<![\\w$])${id}(?![\\w$])`, 'g')),
      ...real.matchAll(new RegExp(`\\[\\s*(['"\`])${id}\\1\\s*\\]`, 'g')),
    ];
    for (const m of hits) {
      const line = lineOf(code, m.index);
      if (!byLine.has(line)) byLine.set(line, { line, name, text: lineText(source, line) });
    }
  }
  return [...byLine.values()].sort((a, b) => a.line - b.line);
}

/**
 * The functions of one live file that another file can call, that run a live table lock and are not
 * in the entry's entryPoints: one that holds a line of `lines` (the declared lines), or that names a function
 * private to the file that does. An anonymous default function is called `default`.
 */
function undeclaredRunners(source, lines, { entryPoints, function: holder }) {
  const code = blankComments(source, { strings: true });
  const exported = new Set();
  for (const m of code.matchAll(/^export\s*\{([^}]*)\}(?!\s*from\b)/gm)) {
    for (const part of m[1].split(',')) exported.add(part.trim().split(/\s+/)[0]);
  }
  for (const m of code.matchAll(/^export\s+default\s+([\w$]+)\s*;?\s*$/gm)) exported.add(m[1]);

  // The functions and constants of the file, and the methods of its classes, each with its lines.
  const parts = [];
  let inClass = false;
  code.split('\n').forEach((text, index) => {
    if (/^[A-Za-z_$(]/.test(text)) {
      const named =
        /^(export\s+(?:default\s+)?)?(?:async\s+)?(?:function\b\s*\*?|const\b|let\b|var\b|(class)\b)\s*([\w$]+)/.exec(
          text
        );
      const anonymous = /^export\s+default\s+(?:async\b\s*)?(?:\(|function\b|[\w$]+\s*=>)/.test(
        text
      );
      inClass = Boolean(named?.[2]);
      const name = inClass ? null : (named?.[3] ?? (anonymous ? 'default' : null));
      const open = Boolean(named?.[1]) || (!named && anonymous) || exported.has(name);
      parts.push({ name, open, text: '', lines: [] });
    } else if (inClass) {
      const method = /^ {2}(?:static\s+)?(?:async\s+)?(?:\*\s*)?([\w$]+)\s*\(/.exec(text);
      if (method) parts.push({ name: method[1], open: true, text: '', lines: [] });
    }
    const part = parts.at(-1);
    if (part) {
      part.text += `${text}\n`;
      part.lines.push(index + 1);
    }
  });

  const runners = new Set(
    parts.filter((part) => part.name && part.lines.some((line) => lines.includes(line)))
  );
  // A Set hands out what is added while it is walked.
  for (const { name, open } of runners) {
    // Every line that names the lock's own function is watched already.
    if (open || name === holder) continue;
    for (const part of parts) {
      if (part.name && findNamedLines(part.text, [name]).length > 0) runners.add(part);
    }
  }
  return [...runners]
    .filter(({ name, open }) => open && !entryPoints.includes(name))
    .map(({ name }) => name);
}

/**
 * What is wrong with the liveTableLocks entries against the code under `root`:
 * [{ file, message }]. The lock line stands in the function the entry names,
 * the limit line is there and says what the entry says, and every entry point
 * is a catalogued all-row entry point (so rule 1 sees a direct call). A function that holds a
 * declared line and that other files can call is an entry point too.
 */
function liveTableLockProblems(root, entries) {
  const problems = [];
  for (const entry of entries) {
    const fail = (message) =>
      problems.push({ file: entry.file, message: `liveTableLocks entry: ${message}` });
    for (const name of entry.entryPoints) {
      if (!allRowEntryPoints.includes(name)) {
        fail(`${name} is not in allRowEntryPoints`);
      }
    }
    for (const { file, texts } of entry.namedAt) {
      const named = path.join(root, file);
      if (!fs.existsSync(named)) continue;
      const source = fs.readFileSync(named, 'utf8');
      const declared = findNamedLines(source, [entry.function, ...entry.entryPoints])
        .filter(({ text }) => texts.includes(text))
        .map(({ line }) => line);
      for (const name of undeclaredRunners(source, declared, entry)) {
        problems.push({
          file,
          message: `liveTableLocks entry: ${name} runs the lock and is not in its entryPoints`,
        });
      }
    }
    const abs = path.join(root, entry.file);
    if (!fs.existsSync(abs)) {
      fail('the file does not exist');
      continue;
    }
    const source = fs.readFileSync(abs, 'utf8');
    const code = blankComments(source, { strings: true });
    for (const { line, text } of findTableLockStatements(source)) {
      if (!entry.texts.includes(text)) continue;
      const before = code.split('\n').slice(0, line).join('\n');
      const holder = [
        ...before.matchAll(/^(?:export\s+)?(?:async\s+)?function\s*\*?\s*([\w$]+)/gm),
      ].pop();
      if (holder?.[1] !== entry.function) {
        fail(`the lock line stands in ${holder?.[1] ?? 'no function'}, not in ${entry.function}`);
      }
    }
    const limit = blankComments(source)
      .split('\n')
      .find((text) => text.trim() === entry.holdLimitText);
    if (limit === undefined) {
      fail(`no line of the file is its holdLimitText ${JSON.stringify(entry.holdLimitText)}`);
    } else if (
      !(limit.replace(/(?<=\d)_(?=\d)/g, '').match(/\d+/g) ?? []).includes(
        String(entry.holdsAtMostMs)
      )
    ) {
      fail(`its holdLimitText does not say ${entry.holdsAtMostMs}`);
    }
  }
  return problems;
}

/**
 * The table-lock reach of the test files under `root`: which files issue a
 * table-lock statement themselves or through any module their static import
 * closure reaches (helpers, services, scripts; packages are not entered).
 * Lines pinned in the allowlist's tableLockTextNotExecuted (text a test sends
 * as data, never runs) do not count. The lines of `live` (liveTableLocks) do
 * not count where they stand; an undeclared line that names one of their
 * functions does (rule 8). Returns { reachOf(abs) -> null |
 * { chain, line, statement }, unusedPins: [{ entry, texts, list }] }; call
 * reachOf for every file before reading unusedPins.
 */
export function tableLockReach(root = repoRoot, textPins = [], live = []) {
  const pins = [
    ...textPins.map((entry) => ({ ...entry, list: 'tableLockTextNotExecuted' })),
    ...live.map(({ file, texts }) => ({ file, texts, list: 'liveTableLocks' })),
  ];
  const unmatched = new Map(pins.map((entry) => [entry, [...entry.texts]]));
  const watched = live.map((entry) => ({
    names: [entry.function, ...entry.entryPoints],
    unnamed: new Map(entry.namedAt.map(({ file, texts }) => [file, [...texts]])),
  }));
  /** The lines of a file that reach a live table lock and are not declared. */
  const liveReachesOf = (rel, source) => {
    const found = [];
    for (const { names, unnamed } of watched) {
      for (const { line, name, text } of findNamedLines(source, names)) {
        const texts = unnamed.get(rel) ?? [];
        const at = texts.indexOf(text);
        if (at >= 0) {
          texts.splice(at, 1);
        } else {
          found.push({ line, statement: `the live table lock behind ${name}`, text });
        }
      }
    }
    // A test file's own registry run or scheduler start is rule 1's.
    if (watched.length > 0 && isTestSide(rel) && !isTestFile(rel)) {
      for (const { entryPoint, line, text } of findAllRowCallSites(source)) {
        if (entryPoint === registryRunEntryPoint || entryPoint === schedulerStartEntryPoint) {
          found.push({ line, statement: `a live table lock through a ${entryPoint}`, text });
        }
      }
      for (const { line, name, text } of findNamedLines(source, anyJobRunners)) {
        found.push({ line, statement: `a live table lock through ${name}`, text });
      }
    }
    return found;
  };
  const relOf = (abs) => path.relative(root, abs).split(path.sep).join('/');
  const statementsCache = new Map();
  const statementsOf = (abs) => {
    if (!statementsCache.has(abs)) {
      const rel = relOf(abs);
      const source = fs.readFileSync(abs, 'utf8');
      const found = findTableLockStatements(source).filter((s) => {
        for (const entry of pins) {
          if (entry.file !== rel) continue;
          const texts = unmatched.get(entry);
          const at = texts.indexOf(s.text);
          if (at >= 0) {
            texts.splice(at, 1);
            return false;
          }
        }
        return true;
      });
      found.push(...liveReachesOf(rel, source));
      statementsCache.set(
        abs,
        found.sort((a, b) => a.line - b.line)
      );
    }
    return statementsCache.get(abs);
  };
  const edgesCache = new Map();
  const edgesOf = (abs) => {
    if (!edgesCache.has(abs)) {
      const out = [];
      if (/\.(mjs|js|cjs)$/.test(abs)) {
        for (const load of moduleLoads(fs.readFileSync(abs, 'utf8'))) {
          const target = resolveLoad(abs, load.specifier, root);
          const next =
            target.kind === 'file'
              ? target.abs
              : target.kind === 'database' && target.name.startsWith(databaseDir)
                ? path.join(root, target.name)
                : null;
          if (next && !out.includes(next)) out.push(next);
        }
      }
      edgesCache.set(abs, out);
    }
    return edgesCache.get(abs);
  };
  // Every module of a closure walked to the end without a statement reaches
  // none, so later walks stop there (most test files share the app's closure).
  const clean = new Set();
  const reachCache = new Map();
  const reachOf = (start) => {
    if (reachCache.has(start)) return reachCache.get(start);
    const seen = new Set([start]);
    const queue = [[start, [relOf(start)]]];
    let found = null;
    while (queue.length > 0) {
      const [abs, chain] = queue.shift();
      if (clean.has(abs)) continue;
      const [first] = /\.(mjs|js|cjs)$/.test(abs) ? statementsOf(abs) : [];
      if (first) {
        found = { chain: chain.join(' -> '), line: first.line, statement: first.statement };
        break;
      }
      for (const next of edgesOf(abs)) {
        if (!seen.has(next)) {
          seen.add(next);
          queue.push([next, [...chain, relOf(next)]]);
        }
      }
    }
    if (!found) for (const abs of seen) clean.add(abs);
    reachCache.set(start, found);
    return found;
  };
  return {
    reachOf,
    get unusedPins() {
      for (const entry of pins) {
        const abs = path.join(root, entry.file);
        if (fs.existsSync(abs)) statementsOf(abs);
      }
      const unnamed = [];
      for (const entry of live) {
        for (const { file } of entry.namedAt) {
          const abs = path.join(root, file);
          if (fs.existsSync(abs)) statementsOf(abs);
        }
      }
      for (const entry of watched) {
        for (const [file, texts] of entry.unnamed) {
          unnamed.push([{ file, list: 'liveTableLocks namedAt' }, texts]);
        }
      }
      return [...unmatched.entries(), ...unnamed]
        .filter(([, texts]) => texts.length > 0)
        .map(([entry, texts]) => ({ entry, texts, list: entry.list }));
    },
  };
}

/** The names the registry module exports its job list under. */
const registryHolderNames = ['cronJobRegistry', 'default'];

/** Where the cron service lives (checkCronCatalog). */
export const cronPaths = Object.freeze({
  registry: 'backend/services/jobs/index.mjs',
  service: 'backend/services/cronJobs.mjs',
  serviceClass: 'CronJobService',
  lifecycle: 'backend/services/cronJobService.mjs',
  impl: 'backend/services/jobs/impl/',
});

/** Text of `code` with everything nested inside the class body's own braces blanked. */
function classTopLevel(code, className) {
  const head = new RegExp(`\\bclass\\s+${className}\\b[^{]*\\{`).exec(code);
  if (!head) return null;
  const open = head.index + head[0].length - 1;
  const close = matchClose(code, open);
  let out = '';
  let depth = 0;
  for (let i = open + 1; i < close; i += 1) {
    const ch = code[i];
    if (ch === '{') depth += 1;
    out += depth > 0 && ch !== '\n' ? ' ' : ch;
    if (ch === '}') depth -= 1;
  }
  return { text: out, offset: open + 1 };
}

/** The methods of `className`: [{ name, paren }], paren the index of its `(` in `code`. */
function classMethods(code, className) {
  const top = classTopLevel(code, className);
  if (!top) return [];
  const methods = [];
  const header = /(?:^|[\s;])(?:static\s+)?(?:async\s+)?(?:get\s+|set\s+)?([A-Za-z_$][\w$]*)\s*\(/g;
  let m;
  while ((m = header.exec(top.text)) !== null) {
    const paren = top.offset + m.index + m[0].length - 1;
    methods.push({ name: m[1], paren });
    header.lastIndex = matchClose(code, paren) - top.offset + 1;
  }
  return methods;
}

const exportedFunctions = (code) =>
  [
    ...code.matchAll(/\bexport\s+(?:default\s+)?(?:async\s+)?function\s*\*?\s+([A-Za-z_$][\w$]*)/g),
  ].map((m) => m[1]);

/**
 * The cron service's catalog tie (Equoria-umw66). Every registry job's run and
 * the functions it reaches, and every entry point the cron service exposes,
 * must be a catalogued all-row entry point, a scopable one, the scheduler
 * start, or listed in allowlist.cronNamesNotAllRow with its reason.
 * Returns { violations, names: Map(name -> [where]) }.
 */
export function checkCronCatalog(root = repoRoot, allowlist = loadAllowlist()) {
  const violations = [];
  const names = new Map();
  // name -> the walked functions it names (keys of the call walk).
  const functionsOf = new Map();
  // Names the registry, the service or a job file exposes (never exempt by module).
  const exposedNames = new Set();
  // name -> the files that expose it (the registry's service, a job file, the
  // lifecycle file).
  const exposedFiles = new Map();
  const need = (name, where, fnKey, file) => {
    if (!names.has(name)) names.set(name, []);
    names.get(name).push(where);
    if (!fnKey) {
      exposedNames.add(name);
      if (!exposedFiles.has(name)) exposedFiles.set(name, new Set());
      exposedFiles.get(name).add(file);
    }
    if (fnKey) {
      if (!functionsOf.has(name)) functionsOf.set(name, new Set());
      functionsOf.get(name).add(fnKey);
    }
  };
  const read = (rel) => {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) {
      violations.push({
        file: rel,
        line: 0,
        kind: 'cronUnreadable',
        message: 'is missing: the cron catalog cannot be checked',
      });
      return null;
    }
    const source = fs.readFileSync(abs, 'utf8');
    return { abs, rel, source, code: blankComments(source, { strings: true }) };
  };
  const unreadable = (rel, message) =>
    violations.push({ file: rel, line: 0, kind: 'cronUnreadable', message });

  const service = read(cronPaths.service);
  const serviceMethods = service ? classMethods(service.code, cronPaths.serviceClass) : [];
  if (service && serviceMethods.length === 0) {
    unreadable(cronPaths.service, `has no class ${cronPaths.serviceClass} with methods`);
  }

  // Follow everything a run reaches, at any depth, across the repository
  // (game-wide-lock-cron-walk.mjs).
  const walker = createCallWalker({ root, resolveLoad, need, unreadable, strict: true });
  const followMethod = (name, chain) => {
    if (!service) return;
    if (!walker.visitClassMethod(service.abs, cronPaths.serviceClass, name, chain)) {
      unreadable(
        cronPaths.service,
        `has no ${cronPaths.serviceClass}.${name} (reached by ${chain})`
      );
    }
  };

  // 1. The registry: every job's run, and what it reaches.
  const registry = read(cronPaths.registry);
  const jobs = [];
  if (registry) {
    const list = /\bcronJobRegistry\s*=\s*(?:Object\.freeze\(\s*)?\[([^\]]*)\]/.exec(registry.code);
    const idents = (list?.[1] ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (idents.length === 0) unreadable(cronPaths.registry, 'lists no jobs in cronJobRegistry');
    const imports = staticImports(registry.source);
    for (const ident of idents) {
      const imp = imports.find((i) => i.defaultName === ident);
      const target = imp ? resolveLoad(registry.abs, imp.specifier, root) : null;
      if (target?.kind !== 'file') {
        unreadable(cronPaths.registry, `cannot find the job file of ${ident}`);
        continue;
      }
      jobs.push(read(target.rel));
    }
  }
  for (const job of jobs.filter(Boolean)) {
    const jobName =
      /\bjobName\s*:\s*(['"])([^'"]+)\1/.exec(blankComments(job.source))?.[2] ?? job.rel;
    const viaService =
      /\brun\s*:\s*(?:async\s*)?\(?\s*([A-Za-z_$][\w$]*)\s*\)?\s*=>\s*\1\s*\.\s*([A-Za-z_$][\w$]*)\s*\(/.exec(
        job.code
      );
    const direct = /\brun\s*:\s*([A-Za-z_$][\w$]*)\s*[,}\n]/.exec(job.code);
    if (viaService) {
      const chain = `registry job ${jobName} -> ${cronPaths.serviceClass}.${viaService[2]}`;
      need(viaService[2], chain, null, cronPaths.service);
      followMethod(viaService[2], chain);
    } else if (direct) {
      const chain = `registry job ${jobName} -> ${direct[1]}`;
      need(direct[1], chain, null, job.rel);
      if (!walker.visitBinding(job.abs, direct[1], chain)) {
        unreadable(job.rel, `run ${direct[1]} is not a function the job file defines or imports`);
      }
    } else {
      unreadable(
        job.rel,
        'has a run the check cannot read (write `run: service => service.method()` or `run: namedFunction`)'
      );
    }
    for (const name of exportedFunctions(job.code)) {
      need(name, `${job.rel} export`, null, job.rel);
    }
  }

  // 2. Every entry point the cron service exposes, and what each reaches.
  for (const { name } of serviceMethods) {
    if (name !== 'constructor') {
      need(name, `${cronPaths.serviceClass}.${name}`, null, cronPaths.service);
      followMethod(name, `${cronPaths.serviceClass}.${name}`);
    }
  }
  const lifecycle = read(cronPaths.lifecycle);
  if (lifecycle) {
    const exported = exportedFunctions(lifecycle.code);
    if (exported.length === 0) unreadable(cronPaths.lifecycle, 'exports no functions');
    for (const name of exported) {
      need(name, `${cronPaths.lifecycle} export`, null, cronPaths.lifecycle);
      walker.visitBinding(lifecycle.abs, name, `${cronPaths.lifecycle} export ${name}`);
    }
  }

  // 3. Each name: catalogued or scopable; or, file by file, exempt: the
  // scheduler start in the cron service, a cronNamesNotAllRow entry that lists
  // the file (a file that exposes the name, or defines a function the walk
  // reached by it; an entry never covers the same name in another file), or,
  // for a function the walk reached that reaches no database operation (so it
  // cannot change a row), a module listed in cronModulesWithoutDatabase. A name
  // the registry, the service or a job file exposes there is never exempt by
  // its module.
  const exempt = new Map((allowlist.cronNames ?? []).map((e) => [e.name, e]));
  const usedExemptFiles = new Map();
  const pureModules = new Set(allowlist.cronModules ?? []);
  const usedModules = new Set();
  for (const [name, wheres] of names) {
    if (allRowEntryPoints.includes(name) || Object.hasOwn(scopableEntryPoints, name)) continue;
    const exposedIn = exposedFiles.get(name) ?? new Set();
    const keysIn = new Map([...exposedIn].map((f) => [f, []]));
    for (const key of functionsOf.get(name) ?? []) {
      // A value's name counts only when what it holds reaches a function that
      // reaches a database operation (Equoria-0tbga).
      if (walker.isHolderKey(key) && !walker.holderReach(key)) continue;
      const m = walker.moduleOf(key);
      if (!keysIn.has(m)) keysIn.set(m, []);
      keysIn.get(m).push(key);
    }
    const entry = exempt.get(name);
    const listed = new Set(entry?.files ?? []);
    const uncovered = [];
    for (const file of keysIn.keys()) {
      if (name === schedulerStartMethod && file === cronPaths.service) continue;
      // The registry itself (cronJobRegistry, its default export) holds every
      // job: a test runs one through `.run(...)`, which the text rule
      // catalogues as a cron registry job run (Equoria-0tbga).
      if (registryHolderNames.includes(name) && file === cronPaths.registry) continue;
      if (listed.has(file)) {
        if (!usedExemptFiles.has(name)) usedExemptFiles.set(name, new Set());
        usedExemptFiles.get(name).add(file);
        continue;
      }
      uncovered.push(file);
    }
    if (uncovered.length === 0) continue;
    const fns = uncovered.flatMap((file) => keysIn.get(file));
    const reaches =
      fns
        .map((key) =>
          walker.isHolderKey(key) ? walker.holderReach(key) : walker.databaseReach(key)
        )
        .find(Boolean) ?? null;
    const walkedOnly = fns.length > 0 && !uncovered.some((file) => exposedIn.has(file));
    if (walkedOnly && !reaches && uncovered.every((m) => pureModules.has(m))) {
      for (const m of uncovered) usedModules.add(m);
      continue;
    }
    const where = wheres.join('; ');
    const listedElsewhere = entry
      ? `; cronNamesNotAllRow lists ${name} only for ${entry.files.join(', ')}, not for ${uncovered.join(', ')}`
      : '';
    violations.push({
      file: cronPaths.registry,
      line: 0,
      kind: 'cronEntryNotCatalogued',
      message:
        walkedOnly && !reaches
          ? `${name} (${where}${listedElsewhere}) reaches no database operation, but ${uncovered.filter((m) => !pureModules.has(m)).join(', ')} is not listed in cronModulesWithoutDatabase; list the module there (the check verifies that every function of it the walk reaches either reaches no database operation or is catalogued or listed by name), or catalogue the name`
          : `${name} (${where}${reaches ? `; reaches ${reaches}` : ''}${listedElsewhere}) is neither a catalogued all-row entry point nor listed in cronNamesNotAllRow for ${uncovered.join(', ')}; catalogue it in check-game-wide-lock-exclusive.mjs, or list it with that file and the reason it changes no rows but its own`,
    });
  }
  for (const [name, entry] of exempt) {
    if (!names.has(name)) {
      violations.push({
        file: cronPaths.registry,
        line: 0,
        kind: 'staleAllowlist',
        message: `cronNamesNotAllRow entry ${name} names nothing the cron service exposes or runs`,
      });
      continue;
    }
    for (const file of entry.files ?? []) {
      if (!usedExemptFiles.get(name)?.has(file)) {
        violations.push({
          file: cronPaths.registry,
          line: 0,
          kind: 'staleAllowlist',
          message: `cronNamesNotAllRow entry ${name} lists ${file}, where the cron walk reaches no ${name}`,
        });
      }
    }
  }
  for (const m of pureModules) {
    if (!usedModules.has(m)) {
      violations.push({
        file: cronPaths.registry,
        line: 0,
        kind: 'staleAllowlist',
        message: `cronModulesWithoutDatabase entry ${m} exempts no function the cron walk reaches`,
      });
    }
  }
  return { violations, names, functionsOf, walker };
}

const routeMethods = new Set(['get', 'post', 'put', 'patch', 'delete', 'all', 'use']);

/** The backend source files (not tests, not packages) that may build an Express router. */
function routerSourceFiles(root) {
  const out = [];
  const skip = new Set([...skipDirNames, '__tests__', 'tests']);
  const scan = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!skip.has(e.name)) scan(abs);
      } else if (/\.(mjs|js)$/.test(e.name) && !isTestFile(e.name)) {
        if (/\bRouter\s*\(/.test(fs.readFileSync(abs, 'utf8'))) out.push(abs);
      }
    }
  };
  const backend = path.join(root, 'backend');
  if (fs.existsSync(backend)) scan(backend);
  return out;
}

/** The router registry: the one file that mounts every route module (backend/app/routers.mjs). */
export const routerRegistry = 'backend/app/routers.mjs';
/** The composition root that mounts the registry's routers on the app. */
export const appRoot = 'backend/app.mjs';

/**
 * The backend source files `starts` (repository paths) reach through static
 * imports and re-exports, the existing starts included.
 */
function importClosure(root, starts) {
  const queue = starts.map((f) => path.join(root, f)).filter((f) => fs.existsSync(f));
  const out = new Set(queue);
  while (queue.length > 0) {
    const abs = queue.shift();
    for (const load of moduleLoads(fs.readFileSync(abs, 'utf8'))) {
      const target = resolveLoad(abs, load.specifier, root);
      if (
        target.kind === 'file' &&
        target.rel.startsWith('backend/') &&
        !out.has(target.abs) &&
        !target.rel.split('/').some((part) => part === '__tests__' || part === 'tests')
      ) {
        out.add(target.abs);
        queue.push(target.abs);
      }
    }
  }
  return out;
}

/**
 * The files whose routes the app serves, read strictly: the router registry,
 * the files it reaches through static imports and re-exports, and
 * backend/app.mjs itself (Equoria-0tbga: the app registers routes too). Empty
 * when there is no registry.
 */
function registryClosure(root) {
  if (!fs.existsSync(path.join(root, routerRegistry))) return new Set();
  const out = importClosure(root, [routerRegistry]);
  const app = path.join(root, appRoot);
  if (fs.existsSync(app)) out.add(app);
  return out;
}

/**
 * The names `mod` binds an Express router to (`const router =
 * express.Router()`, `Router()` under whatever name it is imported as, an app
 * `express()`), at module level or inside a function, and the Router() calls
 * it does not bind to a name (which the catalog cannot follow).
 */
function routerBindings(mod) {
  const names = new Set();
  const unbound = [];
  const expressImport = (name) => {
    const imp = mod.imports.get(name);
    return /^express$/.test(imp?.specifier ?? '') ? imp : null;
  };
  const isRouterCall = (node) => {
    const callee = node?.type === 'CallExpression' ? node.callee : null;
    const imp = callee?.type === 'Identifier' ? expressImport(callee.name) : null;
    return Boolean(
      (imp && (imp.kind === 'named' ? ['Router', 'default'].includes(imp.imported) : false)) ||
      (callee?.type === 'MemberExpression' &&
        !callee.computed &&
        callee.property.name === 'Router' &&
        callee.object.type === 'Identifier' &&
        expressImport(callee.object.name))
    );
  };
  const bound = new Set();
  const scan = (n) => {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && isRouterCall(n.init)) {
      names.add(n.id.name);
      bound.add(n.init);
    }
    if (isRouterCall(n) && !bound.has(n)) unbound.push(n);
    for (const [key, value] of Object.entries(n)) {
      if (key === 'parent' || key === 'loc' || key === 'range') continue;
      if (Array.isArray(value)) value.forEach(scan);
      else if (value && typeof value.type === 'string') scan(value);
    }
  };
  scan(mod.ast);
  return { names, unbound };
}

/** The name a member expression's property spells (`a.b`, `a['b']`), or null when it is computed. */
const memberName = (property, computed) =>
  !computed && property.type === 'Identifier'
    ? property.name
    : property.type === 'Literal' && typeof property.value === 'string'
      ? property.value
      : null;

/**
 * Does `arg` read as a route path: a string or template that starts with `/`,
 * a regular expression, or an array holding one?
 */
function routePathLike(arg) {
  if (arg?.type === 'Literal') {
    return Boolean(arg.regex) || (typeof arg.value === 'string' && arg.value.startsWith('/'));
  }
  if (arg?.type === 'TemplateLiteral') return arg.quasis[0].value.cooked.startsWith('/');
  if (arg?.type === 'ArrayExpression') return arg.elements.some(routePathLike);
  return false;
}

/** `prefix` and a route path joined as Express serves them (`/api/v1/admin` + `/` + `/x`). */
export function joinRoute(prefix, routePathText) {
  const joined = `${prefix}/${routePathText}`.replace(/\/+/g, '/');
  return joined.length > 1 ? joined.replace(/\/$/, '') : joined;
}

/** Every node of an espree tree, depth first. */
function* astNodes(node) {
  if (!node || typeof node.type !== 'string') return;
  yield node;
  for (const [key, value] of Object.entries(node)) {
    if (key === 'loc' || key === 'range') continue;
    if (Array.isArray(value)) for (const v of value) yield* astNodes(v);
    else if (value && typeof value.type === 'string') yield* astNodes(value);
  }
}

/**
 * Is module-level `name` of `mod` (a walker module) a router the registry's
 * buildRouters() returns (`const { adminRouter } = buildRouters()`)?
 */
function registryRouterName(mod, name, root) {
  const def = mod.defs.get(name);
  const callee = def?.type === 'Destructured' ? def.init?.callee : null;
  const from = callee?.type === 'Identifier' ? mod.imports.get(callee.name) : null;
  if (!from || def.path?.length !== 1) return false;
  const target = resolveLoad(mod.abs, from.specifier, root);
  return target.kind === 'file' && target.rel === routerRegistry;
}

/**
 * Where the app mounts each router file: repository path -> the prefixes the
 * app serves it under. Read from every `<x>.use('<path>', ..., <router>)` in
 * backend/app.mjs (on the app its express() builds) and in
 * backend/app/routers.mjs (on the routers it builds), following a name a file
 * imports to the router file it loads (through the registry's re-exports),
 * and a name app.mjs destructures from the registry's buildRouters() to the
 * router the registry builds under that key.
 */
function routerMounts(root, walker) {
  const out = new Map();
  const files = [appRoot, routerRegistry].filter((f) => fs.existsSync(path.join(root, f)));
  const registryAbs = path.join(root, routerRegistry);
  const mods = new Map();
  for (const rel of files) {
    const mod = walker.visitNodes(path.join(root, rel), () => false, `${rel} mounts`)?.mod;
    if (mod) mods.set(rel, mod);
  }
  const registry = mods.get(routerRegistry);
  const fileNode = (mod, imp) => {
    const target = resolveLoad(mod.abs, imp.specifier, root);
    if (target.kind !== 'file') return null;
    if (target.abs === registryAbs && registry && imp.kind === 'named') {
      const local = registry.exports.get(imp.imported)?.local;
      const inner = local ? registry.imports.get(local) : null;
      return inner ? fileNode(registry, inner) : null;
    }
    return `file:${target.rel}`;
  };
  const edges = [];
  for (const [rel, mod] of mods) {
    const routers = routerBindings(mod).names;
    const appNames = new Set();
    for (const n of astNodes(mod.ast)) {
      if (
        n.type === 'VariableDeclarator' &&
        n.id.type === 'Identifier' &&
        routers.has(n.id.name) &&
        n.init?.callee?.type === 'Identifier' &&
        mod.imports.get(n.init.callee.name)?.imported === 'default'
      ) {
        appNames.add(n.id.name);
      }
    }
    const nodeOf = (name) => {
      if (appNames.has(name) && rel === appRoot) return 'app';
      if (routers.has(name)) return `${rel}#${name}`;
      const imp = mod.imports.get(name);
      if (imp) return fileNode(mod, imp);
      const def = mod.defs.get(name);
      const callee = def?.type === 'Destructured' ? def.init?.callee : null;
      const from = callee?.type === 'Identifier' ? mod.imports.get(callee.name) : null;
      if (from && def.path?.length === 1) {
        const target = resolveLoad(mod.abs, from.specifier, root);
        if (target.kind === 'file' && target.abs === registryAbs)
          return `${routerRegistry}#${def.path[0]}`;
      }
      return null;
    };
    for (const n of astNodes(mod.ast)) {
      if (
        n.type !== 'CallExpression' ||
        n.callee.type !== 'MemberExpression' ||
        n.callee.computed ||
        n.callee.property.name !== 'use' ||
        n.callee.object.type !== 'Identifier'
      ) {
        continue;
      }
      const prefix = routePath(n.arguments[0]);
      const from = nodeOf(n.callee.object.name);
      if (prefix === null || !from) continue;
      for (const a of n.arguments.slice(1)) {
        const to = a.type === 'Identifier' ? nodeOf(a.name) : null;
        if (to) edges.push([from, prefix, to]);
      }
    }
  }
  const seen = new Set();
  const walkMounts = (node, prefix) => {
    if (seen.has(`${node} ${prefix}`)) return;
    seen.add(`${node} ${prefix}`);
    for (const [from, p, to] of edges) {
      if (from !== node) continue;
      const at = joinRoute(prefix, p);
      if (to.startsWith('file:')) {
        const rel = to.slice(5);
        if (!out.has(rel)) out.set(rel, []);
        if (!out.get(rel).includes(at)) out.get(rel).push(at);
      } else {
        walkMounts(to, at);
      }
    }
  };
  walkMounts('app', '');
  return out;
}

/** The literal path a route registration names, or null. */
function routePath(arg) {
  if (arg?.type === 'Literal' && typeof arg.value === 'string') return arg.value;
  if (arg?.type === 'TemplateLiteral' && arg.expressions.length === 0) {
    return arg.quasis[0].value.cooked;
  }
  return null;
}

/**
 * The route catalog's tie to the routers (Equoria-0tbga). Every
 * allRowRouteRegistrations entry is still registered in its router (a route
 * the backend no longer serves is not a call), its pattern matches the address
 * the app serves it at, and every route registered on an Express router in
 * backend/ whose handlers reach an all-row entry point (the call walk of the
 * cron catalog, from the registration's handlers) is catalogued, or listed in
 * the allowlist's routesReachingAllRowJob with the reason it does not run the
 * job over every player's rows. Returns { violations, routes }.
 */
export function checkRouteCatalog(root = repoRoot, allowlist = loadAllowlist()) {
  const violations = [];
  const fail = (file, line, kind, message) => violations.push({ file, line, kind, message });
  const keyNames = new Map();
  const walker = createCallWalker({
    root,
    resolveLoad,
    need: (name, where, fnKey) => {
      if (!fnKey) return;
      if (!keyNames.has(fnKey)) keyNames.set(fnKey, new Set());
      keyNames.get(fnKey).add(name);
    },
    unreadable: (file, message) =>
      fail(file, 0, 'routeUnreadable', message.replace('the cron walk', 'the route walk')),
  });
  // An all-row entry point a walked function is named by (a scopable one
  // runs over every player's rows unless the call narrows it, which the walk
  // cannot see).
  const allRowName = (key) => {
    for (const name of keyNames.get(key) ?? []) {
      if (allRowEntryPoints.includes(name) || name === 'groomPayrollRun') return name;
      if (Object.hasOwn(scopableEntryPoints, name)) return `${name} (scopable)`;
      if (name === schedulerStartMethod && walker.moduleOf(key) === cronPaths.service) {
        return schedulerStartEntryPoint;
      }
    }
    return null;
  };

  const routes = [];
  // Files the registry reaches (served), and any other backend file that
  // builds a Router (a stale catalogued route there is still seen).
  const served = registryClosure(root);
  // The other files backend/app.mjs loads (setup modules handed the app): a
  // registration there on a receiver the catalog does not recognise fails
  // when its handlers reach an all-row or scopable entry point.
  const appLoaded = served.size > 0 ? importClosure(root, [appRoot]) : new Set();
  for (const f of served) appLoaded.delete(f);
  const scanned = [...new Set([...served, ...appLoaded, ...routerSourceFiles(root)])].sort();
  const unrecognised = new Set();
  const unreadableRoute = (rel, n, message) =>
    fail(rel, n.loc.start.line, 'routeUnreadable', message);
  for (const abs of scanned) {
    const rel = path.relative(root, abs).split(path.sep).join('/');
    const strictFile = served.has(abs);
    const text = fs.readFileSync(abs, 'utf8');
    const snippet = (node) => {
      const t = text.slice(node.range[0], node.range[1]).replace(/s+/g, ' ');
      return t.length > 60 ? `${t.slice(0, 57)}...` : t;
    };
    let routers = null;
    const walked = walker.visitNodes(
      abs,
      (n, mod) => {
        if (!routers) {
          const found = routerBindings(mod);
          routers = found.names;
          for (const call of found.unbound) {
            unreadableRoute(
              rel,
              call,
              'builds an Express router it does not bind to a name, so the route catalog cannot read its routes'
            );
          }
        }
        if (n.type !== 'CallExpression' || n.callee.type !== 'MemberExpression') return false;
        const callee = n.callee;
        const method = memberName(callee.property, callee.computed);
        const onRouter = callee.object.type === 'Identifier' && routers.has(callee.object.name);
        const receiver = snippet(callee.object);
        if (onRouter && callee.computed) {
          unreadableRoute(
            rel,
            n,
            `registers through a computed method ${receiver}[...](), which the route catalog cannot read; call the method by name`
          );
          return false;
        }
        if (onRouter && (method === 'route' || method === 'param')) {
          unreadableRoute(
            rel,
            n,
            `registers through ${receiver}.${method}(), which the route catalog cannot read; register each method with its path`
          );
          return false;
        }
        if (onRouter) {
          // backend/app.mjs mounting the registry's routers (`app.use('/api/v1/admin',
          // adminRouter)` with adminRouter from buildRouters()): their routes
          // are read where the registry and its files register them, so the
          // mount does not walk buildRouters() again.
          const mountsRegistry =
            rel === appRoot &&
            method === 'use' &&
            n.arguments.length > 1 &&
            n.arguments.every(
              (a, i) =>
                (i === 0 && routePathLike(a)) ||
                (a.type === 'Identifier' && registryRouterName(mod, a.name, root))
            );
          return routeMethods.has(method) && !mountsRegistry;
        }
        // In a file the registry reaches, a registration on anything the
        // catalog does not recognise as a router (an imported router, a
        // parameter, a chain of registrations, a computed method) fails closed.
        const registers =
          (callee.computed ||
            routeMethods.has(method) ||
            method === 'route' ||
            method === 'param') &&
          n.arguments.length >= 2 &&
          routePathLike(n.arguments[0]);
        if (strictFile && registers) {
          const chained = callee.object.type === 'CallExpression';
          unreadableRoute(
            rel,
            n,
            chained
              ? `chains a route registration onto another (${receiver}.${method ?? '[...]'}()), which the route catalog cannot read; register each on the router by name`
              : `registers a route on ${receiver}, which the route catalog cannot tie to an Express router this file builds (an imported router, a parameter, a computed method); build the router in this file with express.Router() and register on it by name`
          );
        } else if (registers && appLoaded.has(abs)) {
          // Walked: it fails below when its handlers reach an all-row job.
          unrecognised.add(n);
          return true;
        }
        return false;
      },
      rel
    );
    for (const { node, key } of walked?.picked ?? []) {
      const method = node.callee.property.name;
      const routePathText = routePath(node.arguments[0]);
      let reaches = null;
      const reached = walker.reachable(key);
      for (const k of reached.keys()) {
        const name = allRowName(k);
        if (name) {
          // The walked functions between the handler and the entry point.
          const via = [];
          for (let p = reached.get(k); p && p !== key; p = reached.get(p)) {
            via.unshift([...(keyNames.get(p) ?? [])][0] ?? walker.moduleOf(p));
          }
          reaches = via.length > 0 ? `${name} (through ${via.join(' -> ')})` : name;
          break;
        }
      }
      if (unrecognised.has(node)) {
        if (reaches) {
          unreadableRoute(
            rel,
            node,
            `registers a route on ${snippet(node.callee.object)} whose handlers reach ${reaches}, and the route catalog cannot tie it to an Express router this file builds (a router or app it is handed); build the router with express.Router() and register on it by name`
          );
        }
        continue;
      }
      routes.push({
        file: rel,
        line: node.loc.start.line,
        method,
        path: routePathText,
        reaches,
        key,
      });
    }
  }

  const listed = Object.entries(allRowRouteRegistrations);
  const exempt = allowlist.routes ?? [];
  const usedExempt = new Set();
  // A catalog or allowlist entry covers the first registration of its method
  // and path in its router; a later registration of the same path (Express
  // runs both) is checked on its own.
  const registrations = new Map();
  for (const r of routes) {
    if (r.path === null) continue;
    const k = `${r.file} ${r.method} ${r.path}`;
    if (!registrations.has(k)) registrations.set(k, []);
    registrations.get(k).push(r);
  }
  for (const route of routes.filter((r) => r.reaches)) {
    const same = registrations.get(`${route.file} ${route.method} ${route.path}`) ?? [];
    const first = same[0] === route;
    if (
      first &&
      listed.some(
        ([, e]) => e.router === route.file && e.method === route.method && e.path === route.path
      )
    ) {
      continue;
    }
    const allowed = first
      ? exempt.find(
          (e) => e.file === route.file && e.method === route.method && e.path === route.path
        )
      : null;
    if (allowed) {
      usedExempt.add(allowed);
      continue;
    }
    const again =
      route.path !== null && !first
        ? ` (registered ${same.length} times in this router; an entry covers the first registration, at line ${same[0].line}, only)`
        : '';
    fail(
      route.file,
      route.line,
      'routeNotCatalogued',
      `${route.method.toUpperCase()} ${route.path ?? '(a computed path)'}${again} reaches ${route.reaches}; catalogue the route in allRowRoutes and allRowRouteRegistrations, or list it in routesReachingAllRowJob with the reason it does not run the job over every player's rows`
    );
  }
  const mounts = routerMounts(root, walker);
  for (const [label, e] of listed) {
    const pattern = allRowRoutes.find(([l]) => l === label)?.[1];
    const route = routes.find(
      (r) => r.file === e.router && r.method === e.method && r.path === e.path
    );
    if (!pattern) {
      fail(e.router, 0, 'routeCatalogStale', `${label} is registered but not in allRowRoutes`);
    } else if (!route) {
      fail(
        e.router,
        0,
        'routeCatalogStale',
        `${label}: ${e.router} no longer registers ${e.method.toUpperCase()} ${e.path}, so a request to it starts nothing; drop it from the catalog`
      );
    } else if (!new RegExp(pattern.source, pattern.flags.replace('g', '')).test(e.address)) {
      fail(
        e.router,
        route.line,
        'routeCatalogStale',
        `${label}'s pattern does not match ${e.address}`
      );
    } else {
      // The address is where the app's mounts serve the router's path.
      const served = (mounts.get(e.router) ?? []).map((prefix) => joinRoute(prefix, e.path));
      if (served.length === 0) {
        fail(
          e.router,
          route.line,
          'routeCatalogStale',
          `${label}: the check cannot find where ${appRoot} and ${routerRegistry} mount ${e.router} (a mount is \`<router>.use('<path>', <router>)\`), so it cannot tie ${e.address} to the route`
        );
      } else if (!served.includes(e.address)) {
        fail(
          e.router,
          route.line,
          'routeCatalogStale',
          `${label}: the app serves ${e.method.toUpperCase()} ${e.path} of ${e.router} at ${served.join(', ')}, not ${e.address}`
        );
      }
    }
  }
  for (const [label] of allRowRoutes) {
    if (!Object.hasOwn(allRowRouteRegistrations, label)) {
      fail(
        cronPaths.registry,
        0,
        'routeCatalogStale',
        `${label} has no allRowRouteRegistrations entry`
      );
    }
  }
  for (const e of exempt) {
    if (!usedExempt.has(e)) {
      fail(
        e.file,
        0,
        'staleAllowlist',
        `routesReachingAllRowJob entry ${e.method.toUpperCase()} ${e.path} matches no route that reaches an all-row entry point`
      );
    }
  }
  return { violations, routes, walker, keyNames };
}

/** Files allowed to name the game-wide key: the helper and its own tests. */
const keyOwnerFiles = new Set([
  'backend/__tests__/helpers/gameWideSuiteLock.mjs',
  'backend/__tests__/helpers/gameWideSuiteLock.test.mjs',
  'backend/__tests__/helpers/gameWideSuiteLockExclusive.test.mjs',
]);

const hasReason = (entry) => typeof entry.reason === 'string' && entry.reason.trim() !== '';

/**
 * Read and validate the allowlist. Every scopedOrRefusedCalls entry pins the
 * exact trimmed text of each call line it covers (`calls`, one item per call,
 * repeated for repeated identical lines), so a new call in the same file is
 * never covered by an entry written for another.
 */
export function loadAllowlist(file = allowlistPath) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const calls = raw.scopedOrRefusedCalls ?? [];
  const exclusive = raw.exclusiveWithoutAllRowJob ?? [];
  const cronNames = raw.cronNamesNotAllRow ?? [];
  for (const entry of [...calls, ...exclusive]) {
    if (typeof entry.file !== 'string' || !hasReason(entry)) {
      throw new Error(
        `${label}: every allowlist entry needs a file and a reason: ${JSON.stringify(entry)}`
      );
    }
  }
  for (const entry of calls) {
    if (typeof entry.entryPoint !== 'string') {
      throw new Error(
        `${label}: a scopedOrRefusedCalls entry needs its entryPoint: ${JSON.stringify(entry)}`
      );
    }
    if (
      !Array.isArray(entry.calls) ||
      entry.calls.length === 0 ||
      entry.calls.some((text) => typeof text !== 'string' || text.trim() !== text || text === '')
    ) {
      throw new Error(
        `${label}: a scopedOrRefusedCalls entry pins the exact trimmed text of each call line it covers in calls: ${JSON.stringify(entry)}`
      );
    }
  }
  for (const entry of cronNames) {
    if (typeof entry.name !== 'string' || !hasReason(entry)) {
      throw new Error(
        `${label}: every cronNamesNotAllRow entry needs a name and a reason: ${JSON.stringify(entry)}`
      );
    }
    if (
      !Array.isArray(entry.files) ||
      entry.files.length === 0 ||
      entry.files.some((f) => typeof f !== 'string' || f.trim() !== f || f === '')
    ) {
      throw new Error(
        `${label}: a cronNamesNotAllRow entry lists the files it covers (each file that exposes the name or defines the function): ${JSON.stringify(entry)}`
      );
    }
  }
  const routes = raw.routesReachingAllRowJob ?? [];
  for (const entry of routes) {
    if (
      typeof entry.file !== 'string' ||
      !routeMethods.has(entry.method) ||
      typeof entry.path !== 'string' ||
      !hasReason(entry)
    ) {
      throw new Error(
        `${label}: a routesReachingAllRowJob entry needs its router file, method, path and reason: ${JSON.stringify(entry)}`
      );
    }
  }
  const tableLockText = raw.tableLockTextNotExecuted ?? [];
  for (const entry of tableLockText) {
    if (
      typeof entry.file !== 'string' ||
      !hasReason(entry) ||
      !Array.isArray(entry.texts) ||
      entry.texts.length === 0 ||
      entry.texts.some((text) => typeof text !== 'string' || text.trim() !== text || text === '')
    ) {
      throw new Error(
        `${label}: a tableLockTextNotExecuted entry needs its file, a reason and the exact trimmed text of each line it covers in texts: ${JSON.stringify(entry)}`
      );
    }
  }
  const isText = (text) => typeof text === 'string' && text !== '' && text.trim() === text;
  const areTexts = (texts) => Array.isArray(texts) && texts.length > 0 && texts.every(isText);
  const isLiveFile = (file) => isText(file) && !isTestSide(file);
  const liveTableLocks = raw.liveTableLocks ?? [];
  for (const entry of liveTableLocks) {
    if (
      !isLiveFile(entry.file) ||
      !hasReason(entry) ||
      !areTexts(entry.texts) ||
      !isText(entry.function) ||
      !areTexts(entry.entryPoints) ||
      !Array.isArray(entry.namedAt) ||
      entry.namedAt.length === 0 ||
      entry.namedAt.some(({ file, texts }) => !isLiveFile(file) || !areTexts(texts)) ||
      !Number.isInteger(entry.holdsAtMostMs) ||
      entry.holdsAtMostMs < 1 ||
      entry.holdsAtMostMs > longestLiveTableLockMs ||
      !isText(entry.holdLimitText)
    ) {
      throw new Error(
        `${label}: a liveTableLocks entry needs its live file (never a test file or helper), a reason, the exact trimmed text of the lock line in texts, the function that holds it, its entryPoints, every line that names one of them in namedAt, holdsAtMostMs (1 to ${longestLiveTableLockMs}) and the line that sets it in holdLimitText: ${JSON.stringify(entry)}`
      );
    }
  }
  const pure = raw.cronModulesWithoutDatabase ?? { reason: 'none listed', modules: [] };
  if (
    !hasReason(pure) ||
    !Array.isArray(pure.modules) ||
    pure.modules.some((m) => typeof m !== 'string' || m.trim() !== m || m === '')
  ) {
    throw new Error(
      `${label}: cronModulesWithoutDatabase needs a reason and a list of module paths: ${JSON.stringify(pure)}`
    );
  }
  return {
    calls,
    exclusive,
    cronNames,
    cronModules: pure.modules,
    routes,
    tableLockText,
    liveTableLocks,
  };
}

/**
 * Scan every backend test file under `root`. Returns
 * { violations: [{ file, line, kind, message }], files: [{ file, mode, calls }] }.
 */
export function scanGameWideLock(root = repoRoot, allowlist = loadAllowlist()) {
  const testFiles = walkFiles(
    scannedRoots.map((dir) => path.join(root, dir)),
    {
      skipDir: (name) => skipDirNames.has(name),
      includeFile: (name) => isTestFile(name),
    }
  );
  const violations = [];
  const files = [];
  const usedCallEntries = new Set();
  const usedExclusiveEntries = new Set();
  // Pinned call texts not yet matched, per entry (a multiset: one item per call).
  const unmatchedTexts = new Map(
    allowlist.calls.filter((e) => Array.isArray(e.calls)).map((e) => [e, [...e.calls]])
  );
  const liveTableLocks = allowlist.liveTableLocks ?? [];
  const tableLocks = tableLockReach(root, allowlist.tableLockText ?? [], liveTableLocks);
  for (const { file, message } of liveTableLockProblems(root, liveTableLocks)) {
    violations.push({ file, line: 0, kind: 'liveTableLock', message });
  }

  for (const abs of testFiles.sort()) {
    const file = path.relative(root, abs).split(path.sep).join('/');
    const source = readScannedFileSyncTolerant(abs, label);
    if (source === null) continue;
    const pragma = readGameWideLockPragma(source);
    for (const problem of pragma.problems) {
      violations.push({ file, line: 1, kind: 'pragma', message: problem });
    }
    if (readDocblockPragmas(source).pragmas['jest-environment'] !== undefined) {
      violations.push({
        file,
        line: 1,
        kind: 'environmentOverride',
        message:
          'sets @jest-environment: a backend test runs in the backend test environment (backend/tests/config/PrismaCleanupEnvironment.mjs), which holds the game-wide lock and refuses a non-test database',
      });
    }
    if (pragma.mode === 'none') {
      const reach = findDatabaseLoad(abs, root);
      if (reach) {
        violations.push({
          file,
          line: 1,
          kind: 'noneTouchesDatabase',
          message: `is @gameWideLock none, which is only for a file that never touches the database, but ${reach.chain} ${reach.reason}; take the lock (remove the pragma) or drop the load`,
        });
      }
    }
    if (
      !keyOwnerFiles.has(file) &&
      /\bgameWideSuiteKey\b/.test(blankComments(source, { strings: true }))
    ) {
      violations.push({
        file,
        line: 1,
        kind: 'manualLock',
        message:
          'names gameWideSuiteKey: the test environment takes the game-wide lock; set the mode with @gameWideLock instead',
      });
    }

    // A none file is held to rule 6 instead (see the header).
    const sites = pragma.mode === 'none' ? [] : findAllRowCallSites(source);
    const calls = sites.filter((call) => {
      for (const entry of allowlist.calls) {
        if (entry.file !== file || entry.entryPoint !== call.entryPoint) continue;
        const texts = unmatchedTexts.get(entry);
        if (!texts) {
          // An entry built in code without pinned calls (the JSON allowlist
          // always pins them; loadAllowlist refuses an entry without).
          usedCallEntries.add(entry);
          return false;
        }
        const at = texts.indexOf(call.text);
        if (at >= 0) {
          texts.splice(at, 1);
          usedCallEntries.add(entry);
          return false;
        }
      }
      return true;
    });
    // Rule 7. A none file is held to rule 6 instead: it cannot load the
    // database, so it cannot run the statement it spells.
    const tableLock = pragma.mode === 'none' ? null : tableLocks.reachOf(abs);
    files.push({ file, mode: pragma.mode, calls, tableLock });

    if (pragma.mode === 'shared') {
      for (const call of calls) {
        violations.push({
          file,
          line: call.line,
          kind: 'allRowWithoutExclusive',
          message: `runs ${call.entryPoint} (all rows) but holds the game-wide lock ${pragma.mode}; add \`@gameWideLock exclusive\` to the file's leading docblock, or scope the call to the suite's own rows`,
        });
      }
      if (tableLock) {
        violations.push({
          file,
          line: tableLock.chain.includes(' -> ') ? 1 : tableLock.line,
          kind: 'tableLockWithoutExclusive',
          message: `issues ${tableLock.statement} (a table-level lock) at ${tableLock.chain}:${tableLock.line} but holds the game-wide lock shared; the statement queues behind any held row lock on that table and every later write to the table queues behind it, so another file's row-lock barrier counts a session that waits on nothing it holds (Equoria-kly8b, Equoria-ngxha); add \`@gameWideLock exclusive\` to the file's leading docblock`,
        });
      }
    } else if (pragma.mode === 'exclusive' && calls.length === 0 && !tableLock) {
      const entry = allowlist.exclusive.find((e) => e.file === file);
      if (entry) {
        usedExclusiveEntries.add(entry);
      } else {
        violations.push({
          file,
          line: 1,
          kind: 'exclusiveWithoutAllRowJob',
          message:
            'is @gameWideLock exclusive but runs no catalogued all-row job and issues no table-lock statement: it would block every other test file for nothing',
        });
      }
    }
  }

  for (const entry of allowlist.calls) {
    if (!usedCallEntries.has(entry)) {
      violations.push({
        file: entry.file,
        line: 0,
        kind: 'staleAllowlist',
        message: `allowlist entry for ${entry.entryPoint} matches no call`,
      });
    } else if (unmatchedTexts.get(entry)?.length > 0) {
      violations.push({
        file: entry.file,
        line: 0,
        kind: 'staleAllowlist',
        message: `allowlist entry for ${entry.entryPoint} pins call text that matches no ${entry.entryPoint} call: ${unmatchedTexts
          .get(entry)
          .map((t) => JSON.stringify(t))
          .join(', ')}`,
      });
    }
  }
  for (const entry of allowlist.exclusive) {
    if (!usedExclusiveEntries.has(entry)) {
      violations.push({
        file: entry.file,
        line: 0,
        kind: 'staleAllowlist',
        message: 'exclusiveWithoutAllRowJob entry no longer applies',
      });
    }
  }
  for (const { entry, texts, list } of tableLocks.unusedPins) {
    violations.push({
      file: entry.file,
      line: 0,
      kind: 'staleAllowlist',
      message: `${list} entry pins text that matches no ${
        list === 'liveTableLocks namedAt' ? 'line that names the lock' : 'table-lock statement line'
      }: ${texts.map((t) => JSON.stringify(t)).join(', ')}`,
    });
  }
  return { violations, files };
}

function main() {
  const allowlist = loadAllowlist();
  const { violations: fileViolations, files } = scanGameWideLock(repoRoot, allowlist);
  const violations = [
    ...fileViolations,
    ...checkCronCatalog(repoRoot, allowlist).violations,
    ...checkRouteCatalog(repoRoot, allowlist).violations,
  ];
  if (process.argv.includes('--list')) {
    for (const f of files.filter((x) => x.mode !== 'shared')) {
      const reasons = [...new Set(f.calls.map((c) => c.entryPoint))];
      if (f.tableLock) reasons.push(`table lock: ${f.tableLock.statement}`);
      console.log(`${f.mode.padEnd(9)} ${f.file}  [${reasons.join(', ')}]`);
    }
    console.log(
      `${files.filter((x) => x.mode === 'exclusive').length} exclusive of ${files.length} test files`
    );
  }
  if (violations.length === 0) {
    return 0;
  }
  console.error(`\n[${label}] ${violations.length} violation(s):`);
  for (const v of violations) {
    console.error(`  ${v.file}:${v.line} [${v.kind}] ${v.message}`);
  }
  console.error(
    "\nEvery backend test file holds the game-wide suite lock shared; a file that runs a job over every player's rows or issues a table-level lock statement must say `@gameWideLock exclusive` in its leading docblock (backend/__tests__/helpers/gameWideSuiteLock.mjs)."
  );
  return 1;
}

if (isMainScript(import.meta.url)) {
  process.exit(main());
}
