#!/usr/bin/env node
/**
 * Doctrine check: a backend test file that runs a job over every player's rows
 * holds the game-wide suite lock EXCLUSIVE (Equoria-g750f.1.1.1, Equoria-g750f.7).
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
 *   2. is exclusive but calls no catalogued entry point (it would block every
 *      other file for nothing; the exclusive list stays exactly the writers);
 *   3. sets `@gameWideLock` to anything but shared, exclusive or none, sets it
 *      twice, or writes it outside the leading docblock (Jest reads pragmas
 *      only from the comment block that starts the file, so a pragma anywhere
 *      else is silently ignored);
 *   4. names the game-wide key directly (one mechanism: the environment).
 *
 * The allowlist (game-wide-lock-allowlist.json) names calls the scanner cannot
 * see are scoped or refused (an authorization suite that only gets 401/403, a
 * stubbed registry run, a scope passed in a variable), each with its reason,
 * and the few files that are exclusive for a reason that is not a call. An
 * entry that no longer matches anything fails as stale.
 *
 * Text-level, like the other doctrine checks: comments are blanked first, and
 * a call is the entry point's name followed by `(`. A call routed through a
 * helper module the test imports is not seen; keep all-row runs in the test
 * file itself.
 *
 * Auto-runs via scripts/doctrine-checks/run-all.sh by file-name pattern.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { walkFiles, readScannedFileSyncTolerant } from '../lib/doctrine-scan-patterns.mjs';

const label = 'game-wide-lock-exclusive';
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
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
  // Foaling: every overdue mare.
  'runFoalingJob',
  'runFoalingJobScheduled',
  'triggerFoalingJob',
  // Rider and trainer retirement: every due rider and trainer.
  'processRiderTrainerRetirement',
  'processRiderRetirement',
  'runRiderTrainerRetirement',
  // Career weeks: every active rider and trainer.
  'incrementWeeklyCareerWeeks',
  'tickRiderTrainerCareerWeeks',
  // Groom career progression and payroll, unscoped job wrappers.
  'runGroomCareerProgression',
  'runSalaryProcessing',
  // Hall of fame rounds, daily news.
  'runHallOfFameRounds',
  'postDailyNewsEntries',
  'postDailyNews',
  // The nightly show pass: every due show.
  'executeOvernightShows',
  // Club elections: every due election.
  'transitionElectionStatuses',
  // Staff familiarity: every assigned pair.
  'accrueAssignedStaffFamiliarity',
  'accrueStaffFamiliarity',
  // Trait reveal, as the nightly job runs it.
  'revealTraitsFromCare',
  // The nightly-job hold (the one game_control row) and time-back.
  'setJobHold',
  'restoreHold',
  'applyTimeBack',
  'undoTimeBack',
  // Retention purges and other registry jobs over whole tables.
  'cleanupExpiredTokens',
  'runTokenCleanup',
  'purgeExpiredAuditLogs',
  'purgeExpiredCronRunLogs',
  'purgeStaleStaffCheckins',
  'recordDocCoverageSnapshot',
  'pruneNotificationsForAllUsers',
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
  processHorseAging: /\bhorseIds\b/,
  manualHorseAging: /\bhorseIds\b/,
  runNightlyTraitReveal: /\bhorseIds\b/,
  executeClosedShows: /\bshowIds\b/,
  reapStaleExecutingShows: /\bshowIds\b/,
  deliverEmailOutbox: /\bkeys\b/,
};

/** Call shapes that are not a plain `name(`: the payroll port returns the run. */
export const allRowCallPatterns = [['groomPayrollRun()()', /\bgroomPayrollRun\s*\(\s*\)\s*\(/g]];

/** Routes whose handler runs an all-row job or switches the hold / time-back. */
export const allRowRoutes = [
  ['route time-back apply', /\/time-back\/apply\b/],
  ['route time-back undo', /\/time-back\/[^'"`\s]*\/undo\b/],
  ['route jobs hold', /\/jobs\/hold\b/],
  ['route jobs release', /\/jobs\/release\b/],
  ['route foaling trigger', /\/foaling\/trigger\b/],
  ['route age every horse', /\/admin\/horses\/age(?![\w/-])/],
  ['route trait evaluation', /\/admin\/traits\/evaluate\b/],
  ['route notification backfill prune', /\/notifications\/backfill-prune\b/],
  ['route groom payroll run', /\/payroll\/grooms\/run\b/],
];

/**
 * A cron registry job run: `job.run(...)`, `retentionJob.run(cronJobService)`.
 * Four registry jobs ignore the service they are handed and run for real, so a
 * stub service does not make the run safe.
 */
const registryRun = /\b(?:job|[A-Za-z]\w*Job)\.run\s*\(/g;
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
 * The leading docblock, the way Jest finds it: a `/*` comment that starts the
 * file (after whitespace). Pragmas are its lines of the form `@name value`.
 */
export function readGameWideLockPragma(source) {
  // As jest-docblock reads it: no shebang stripping, the comment must come first.
  const body = source;
  const leading = /^\s*(\/\*\*?[\s\S]*?\*\/)/.exec(body);
  const docblock = leading ? leading[1] : '';
  const pragmaLine = new RegExp(
    `^[ \\t]*(?:\\/\\*\\*?)?[ \\t]*\\*?[ \\t]*@${gameWideLockPragma}\\b[ \\t]*([^\\r\\n]*?)[ \\t]*$`,
    'gm'
  );
  const values = [...docblock.matchAll(pragmaLine)].map((m) => m[1].replace(/\*\/$/, '').trim());
  // Only comments count as a pragma written elsewhere; a string that spells it
  // (a planted fixture in a test) is not one.
  const everywhere = (commentsOnly(body).match(new RegExp(`@${gameWideLockPragma}\\b`, 'g')) ?? [])
    .length;
  const problems = [];
  if (values.length > 1) {
    problems.push(`@${gameWideLockPragma} is set ${values.length} times`);
  }
  if (values.length === 1 && !gameWideLockModes.includes(values[0])) {
    problems.push(
      `@${gameWideLockPragma} ${JSON.stringify(values[0])} is not one of ${gameWideLockModes.join(', ')}`
    );
  }
  if (everywhere > values.length) {
    problems.push(
      `@${gameWideLockPragma} appears outside the leading docblock (Jest ignores it there; put it in the comment block that starts the file)`
    );
  }
  return {
    mode: values.length === 1 ? values[0] : 'shared',
    explicit: values.length > 0,
    problems,
  };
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

/** Every catalogued all-row call in one test file's source: [{ entryPoint, line }]. */
export function findAllRowCalls(source) {
  const code = blankComments(source, { strings: true });
  const withStrings = blankComments(source);
  const found = [];
  const callRe = (name) => new RegExp(`(?<![\\w$])(?<!function\\s+)${name}\\s*\\(`, 'g');
  for (const name of allRowEntryPoints) {
    for (const m of code.matchAll(callRe(name))) {
      found.push({ entryPoint: name, line: lineOf(code, m.index) });
    }
  }
  for (const [name, scope] of Object.entries(scopableEntryPoints)) {
    for (const m of code.matchAll(callRe(name))) {
      const args = argumentText(code, m.index + m[0].length - 1);
      if (!scope.test(args)) {
        found.push({ entryPoint: `${name} (unscoped)`, line: lineOf(code, m.index) });
      }
    }
  }
  for (const [name, pattern] of allRowCallPatterns) {
    for (const m of code.matchAll(pattern)) {
      found.push({ entryPoint: name, line: lineOf(code, m.index) });
    }
  }
  for (const [name, route] of allRowRoutes) {
    for (const m of withStrings.matchAll(new RegExp(route.source, 'g'))) {
      found.push({ entryPoint: name, line: lineOf(withStrings, m.index) });
    }
  }
  for (const m of code.matchAll(registryRun)) {
    found.push({ entryPoint: registryRunEntryPoint, line: lineOf(code, m.index) });
  }
  return found.sort((a, b) => a.line - b.line);
}

/** Files allowed to name the game-wide key: the helper and its own tests. */
const keyOwnerFiles = new Set([
  'backend/__tests__/helpers/gameWideSuiteLock.mjs',
  'backend/__tests__/helpers/gameWideSuiteLock.test.mjs',
  'backend/__tests__/helpers/gameWideSuiteLockExclusive.test.mjs',
]);

export function loadAllowlist(file = allowlistPath) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const calls = raw.scopedOrRefusedCalls ?? [];
  const exclusive = raw.exclusiveWithoutAllRowJob ?? [];
  for (const entry of [...calls, ...exclusive]) {
    if (
      typeof entry.file !== 'string' ||
      typeof entry.reason !== 'string' ||
      entry.reason.trim() === ''
    ) {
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
  }
  return { calls, exclusive };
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

  for (const abs of testFiles.sort()) {
    const file = path.relative(root, abs).split(path.sep).join('/');
    const source = readScannedFileSyncTolerant(abs, label);
    if (source === null) continue;
    const pragma = readGameWideLockPragma(source);
    for (const problem of pragma.problems) {
      violations.push({ file, line: 1, kind: 'pragma', message: problem });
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

    const calls = findAllRowCalls(source).filter((call) => {
      const entry = allowlist.calls.find(
        (e) => e.file === file && e.entryPoint === call.entryPoint
      );
      if (entry) usedCallEntries.add(entry);
      return !entry;
    });
    files.push({ file, mode: pragma.mode, calls });

    if (pragma.mode !== 'exclusive') {
      for (const call of calls) {
        violations.push({
          file,
          line: call.line,
          kind: 'allRowWithoutExclusive',
          message: `runs ${call.entryPoint} (all rows) but holds the game-wide lock ${pragma.mode}; add \`@gameWideLock exclusive\` to the file's leading docblock, or scope the call to the suite's own rows`,
        });
      }
    } else if (calls.length === 0) {
      const entry = allowlist.exclusive.find((e) => e.file === file);
      if (entry) {
        usedExclusiveEntries.add(entry);
      } else {
        violations.push({
          file,
          line: 1,
          kind: 'exclusiveWithoutAllRowJob',
          message:
            'is @gameWideLock exclusive but runs no catalogued all-row job: it would block every other test file for nothing',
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
  return { violations, files };
}

function main() {
  const { violations, files } = scanGameWideLock();
  if (process.argv.includes('--list')) {
    for (const f of files.filter((x) => x.mode !== 'shared')) {
      console.log(
        `${f.mode.padEnd(9)} ${f.file}  [${[...new Set(f.calls.map((c) => c.entryPoint))].join(', ')}]`
      );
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
    "\nEvery backend test file holds the game-wide suite lock shared; a file that runs a job over every player's rows must say `@gameWideLock exclusive` in its leading docblock (backend/__tests__/helpers/gameWideSuiteLock.mjs)."
  );
  return 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exit(main());
}
