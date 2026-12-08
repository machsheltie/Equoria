/**
 * The game-wide suite lock (Equoria-g750f.1.1.1, Equoria-g750f.7).
 *
 * One Postgres session advisory lock that every backend test file holds while
 * it runs. The backend test environment (tests/config/PrismaCleanupEnvironment.mjs)
 * takes it for every file before the first hook and releases it at teardown;
 * no suite takes it by hand.
 *
 * Mode, read from the file's leading docblock pragma (`@gameWideLock <mode>`):
 *
 *   shared (the default, no pragma): the file changes nothing beyond its own
 *     fixtures. Any number of shared files run side by side.
 *   exclusive: the file changes the whole game at once. It holds the nightly
 *     jobs (the one game_control row), gives time back (every matching row of
 *     every player), or runs a job over every player's rows (foaling,
 *     retirement, career weeks, hall of fame, news, the nightly show pass,
 *     election transitions, the familiarity pass, retention purges, manual job
 *     triggers). So is a file that issues a table-level lock statement (trigger
 *     DDL, ALTER TABLE, LOCK TABLE, ...): beside another file it would queue
 *     behind that file's held row lock and hold up its next write, which that
 *     file's row-lock barrier would count as queued (Equoria-ngxha). It runs
 *     alone: it waits for every shared file to finish, and every other file
 *     waits for it. It takes ONLY the exclusive mode, never
 *     the shared one as well, so it cannot wait on itself.
 *   none: the file opts out. Only for a file that never touches the database.
 *
 * Why every file and not a hand-picked list: time-back moves every non-null
 * past-event column before a window's end, and default test horses sit on
 * their exact birthday, so a suite is exposed through game logic it never
 * asserts on directly. Three rounds of hand-listing missed exposed suites each
 * time. scripts/doctrine-checks/check-game-wide-lock-exclusive.mjs fails a test
 * file that calls a known all-row job without the exclusive pragma.
 *
 * Host-safe: the test environment imports this module in the host realm, so it
 * imports nothing but node built-ins and `pg` (no Prisma client, no logger).
 */
import { createHash } from 'node:crypto';
import path from 'node:path';
import pg from 'pg';

/**
 * The advisory key for a lock name: the first 8 bytes of its SHA-256 as a
 * signed bigint. The same derivation as utils/cronLock.mjs jobNameToLockKey
 * (which imports Prisma, so the host realm cannot load it); the helper's test
 * proves the two agree on the game-wide key.
 */
export function advisoryKeyFor(name) {
  const unsigned = createHash('sha256').update(name, 'utf8').digest().readBigUInt64BE(0);
  return BigInt.asIntN(64, unsigned);
}

export const gameWideSuiteKey = advisoryKeyFor('gameWideTestSuites');

/** The docblock pragma a test file sets its mode with: `@gameWideLock exclusive`. */
export const gameWideLockPragma = 'gameWideLock';
export const gameWideLockModes = Object.freeze(['shared', 'exclusive', 'none']);

/**
 * How long a file may wait for the lock before it fails. On CI (two workers on
 * one database) a waiter waits for at most the file running in the other
 * worker; five minutes is well past the slowest suite.
 */
export const gameWideSuiteWaitMs = 300_000;

/**
 * The application name every lock session carries, so pg_stat_activity names
 * the worker and file that hold or wait for the lock. The pid comes first: one
 * Jest process runs one file at a time, so it names the file's session.
 */
export const gameWideLockLabelPrefix = 'equoriaSuiteLock';
export const gameWideLockLabel = (pid = process.pid) => `${gameWideLockLabelPrefix} ${pid} `;

/** The session name of a test file's lock, cut to Postgres's 63-byte limit. */
export const gameWideLockSessionName = (mode, testPath, pid = process.pid) =>
  `${gameWideLockLabel(pid)}${mode} ${path.basename(testPath)}`.slice(0, 63);

/**
 * A Postgres session advisory lock on `key`, on its own connection. Exclusive
 * by default; `shared: true` takes the shared mode of the same key, which any
 * number of shared holders hold at once and which an exclusive holder excludes
 * (and waits for). Ending the session releases it, even a lock still being
 * waited for, so a file that dies never leaves it taken.
 *
 * `label` sets the session's application name; `waitMs` bounds the wait (the
 * take then fails with Postgres's lock-timeout error, naming the holders).
 * `key` and `mode` name what take() locks.
 */
export function advisorySuiteLock(key, { shared = false, label = '', waitMs = 0 } = {}) {
  const lockSql = shared
    ? 'SELECT pg_advisory_lock_shared($1::bigint)'
    : 'SELECT pg_advisory_lock($1::bigint)';
  let client = null;
  let lost = null;
  const end = async () => {
    const ending = client;
    client = null;
    await ending?.end();
  };
  return {
    key,
    mode: shared ? 'shared' : 'exclusive',
    get sessionLost() {
      return lost !== null;
    },
    async take() {
      client = new pg.Client({ connectionString: process.env.DATABASE_URL });
      // An idle session that drops would otherwise throw an unhandled 'error'
      // and kill the Jest worker; the lock went with it, so release() fails the
      // file instead.
      client.on('error', error => {
        lost = error;
      });
      try {
        await client.connect();
        await client.query(
          "SELECT set_config('application_name', $1, false), set_config('lock_timeout', $2, false)",
          [label.slice(0, 63), `${waitMs}ms`],
        );
        await client.query(lockSql, [String(key)]);
      } catch (error) {
        const holders = await describeHolders(client, key).catch(() => 'unknown');
        await end().catch(() => {});
        error.message = `${error.message} (advisory lock ${key}, ${shared ? 'shared' : 'exclusive'}; held by: ${holders})`;
        throw error;
      }
    },
    async release() {
      await end();
      if (lost) {
        const error = lost;
        lost = null;
        throw new Error(
          `the advisory lock ${key} session was lost while the file ran, so it ran unlocked: ${error.message}`,
        );
      }
    },
  };
}

async function describeHolders(client, key) {
  const unsigned = BigInt.asUintN(64, key);
  const { rows } = await client.query(
    `SELECT a.application_name AS name, l.mode, l.granted
       FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
      WHERE l.locktype = 'advisory' AND l.classid = $1::oid AND l.objid = $2::oid AND l.objsubid = 1
        AND l.database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
    [String(unsigned >> 32n), String(unsigned & 0xffffffffn)],
  );
  return (
    rows.map(r => `${r.name || 'unnamed'} ${r.mode}${r.granted ? '' : ' waiting'}`).join('; ') ||
    'nobody'
  );
}

/**
 * The mode a test file's docblock pragmas ask for: `shared` when the file sets
 * none. Anything but one of the three modes is an error (a typo must not
 * quietly fall back to shared).
 */
export function gameWideLockModeFromPragmas(docblockPragmas = {}) {
  const value = docblockPragmas?.[gameWideLockPragma];
  if (value === undefined) {
    return 'shared';
  }
  if (typeof value !== 'string' || !gameWideLockModes.includes(value.trim())) {
    throw new Error(
      `@${gameWideLockPragma} must be one of ${gameWideLockModes.join(', ')} (once); got ${JSON.stringify(value)}`,
    );
  }
  return value.trim();
}

/**
 * The game-wide lock for one test file, or null when the file opts out. The
 * test environment takes it in setup() and releases it in teardown().
 */
export function gameWideSuiteLockForFile({ docblockPragmas, testPath = '' } = {}) {
  const mode = gameWideLockModeFromPragmas(docblockPragmas);
  if (mode === 'none') {
    return null;
  }
  return advisorySuiteLock(gameWideSuiteKey, {
    shared: mode === 'shared',
    label: gameWideLockSessionName(mode, testPath),
    waitMs: gameWideSuiteWaitMs,
  });
}
