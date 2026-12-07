import pg from 'pg';
import { jobNameToLockKey } from '../../utils/cronLock.mjs';

// Shared by every module's tests (moved here from modules/staff/__tests__/helpers/
// timeBackFixtures.mjs so suites outside staff can take it without a cross-module
// deep import; timeBackFixtures re-exports it).
const gameWideSuiteKey = jobNameToLockKey('gameWideTestSuites');

/**
 * A Postgres session advisory lock on `key`, on its own connection. Exclusive
 * by default; `shared: true` takes the shared mode of the same key, which any
 * number of shared holders hold at once and which an exclusive holder excludes
 * (and waits for). Ending the session releases it, even a lock still being
 * waited for, so a suite that dies never leaves it taken.
 *
 * Suites use gameWideSuiteLock below; this is exported so the helper's own
 * test can prove the two modes on a key no suite uses. `key` and `mode` name
 * what take() locks; `mode` comes from the same flag that picks the SQL, so
 * the self-test can check a game-wide lock's key and mode without queueing on
 * the game-wide key.
 */
export function advisorySuiteLock(key, { shared = false } = {}) {
  const lockSql = shared
    ? 'SELECT pg_advisory_lock_shared($1::bigint)'
    : 'SELECT pg_advisory_lock($1::bigint)';
  let client = null;
  return {
    key,
    mode: shared ? 'shared' : 'exclusive',
    async take() {
      client = new pg.Client({ connectionString: process.env.DATABASE_URL });
      await client.connect();
      await client.query(lockSql, [String(key)]);
    },
    release: () => client?.end(),
  };
}

/**
 * The game-wide suite lock.
 *
 * Exclusive (the default) for the suites that change the whole game at once:
 * they hold the nightly jobs (the one game_control row), give time back (every
 * matching row of every player), or run a job over every player's rows. Two
 * side by side on one database (CI runs a second Jest worker against it)
 * release each other's hold, give back each other's weeks, or move each
 * other's rows.
 *
 * Shared (`{ shared: true }`) for the suites that only assert values those
 * writers move (dates time-back shifts, for example) and change nothing beyond
 * their own fixtures. They run alongside each other, but never alongside an
 * exclusive holder.
 *
 * Each suite takes it first, in its first beforeAll, and releases it last, in
 * its own afterAll.
 */
export function gameWideSuiteLock({ shared = false } = {}) {
  return advisorySuiteLock(gameWideSuiteKey, { shared });
}

/** How long a suite may wait for another to finish before it fails. */
export const gameWideSuiteWaitMs = 300_000;
