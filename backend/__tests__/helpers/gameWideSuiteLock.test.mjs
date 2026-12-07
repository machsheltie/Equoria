/**
 * gameWideSuiteLock self-test (Equoria-g750f.1.1.1).
 *
 * The game-wide suite lock has two modes. Writers (time-back, job-hold, suites
 * that run a job over every player's rows) take it exclusive; readers (suites
 * that only assert values those writers move) take it shared. If the shared
 * mode quietly became exclusive, the readers would serialize again and nothing
 * would fail; if it quietly stopped excluding writers, the time-back flakes
 * would come back only on CI. So the helper proves both on its own terms:
 *
 *   1. two shared holders hold it at the same time;
 *   2. a shared holder waits for an exclusive one;
 *   3. an exclusive holder waits for every shared one;
 *   4. gameWideSuiteLock() takes the game-wide key in the mode it is asked for.
 *
 * Cases 1-3 use a key no suite takes, so a suite in the other CI worker can
 * neither hold nor wait on it. Each holder is its own Postgres session; a
 * separate observer reads pg_locks. Real PostgreSQL, no mocks, no sleeps: every
 * wait is a pg_locks poll with a deadline. Every session this file opens is
 * ended in afterEach, even when a case fails.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import pg from 'pg';

import { jobNameToLockKey } from '../../utils/cronLock.mjs';
import { advisorySuiteLock, gameWideSuiteLock, gameWideSuiteWaitMs } from './gameWideSuiteLock.mjs';

const testKey = jobNameToLockKey('gameWideSuiteLockHelperTest');
const gameWideKey = jobNameToLockKey('gameWideTestSuites');
const pollDeadlineMs = 10_000;

let observer;
const openHolders = new Set();

/** A holder on `key`, ended in afterEach if a case leaves it open. */
function holder(key, options) {
  const lock = advisorySuiteLock(key, options);
  openHolders.add(lock);
  return lock;
}

async function release(lock) {
  openHolders.delete(lock);
  await lock.release();
}

/**
 * A take in flight, with a flag saying whether it has settled yet. A take that
 * fails (a case that failed and had its session ended in afterEach) keeps its
 * error here instead of surfacing in whichever case runs next; done() rethrows it.
 */
function tracked(promise) {
  const state = { settled: false, at: null, error: null };
  const settled = promise.then(
    () => {
      state.settled = true;
      state.at = Date.now();
    },
    error => {
      state.settled = true;
      state.error = error;
    },
  );
  state.done = async () => {
    await settled;
    if (state.error) {
      throw state.error;
    }
  };
  return state;
}

/** A single bigint advisory key sits in pg_locks as classid (high 32 bits), objid (low 32), objsubid 1. */
function lockRowsFor(key) {
  const unsigned = BigInt.asUintN(64, key);
  const high = String(unsigned >> 32n);
  const low = String(unsigned & 0xffffffffn);
  return async () => {
    const { rows } = await observer.query(
      `SELECT pid, mode, granted FROM pg_locks
        WHERE locktype = 'advisory' AND classid = $1::oid AND objid = $2::oid AND objsubid = 1
          AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
        ORDER BY pid`,
      [high, low],
    );
    return rows;
  };
}

const testKeyRows = lockRowsFor(testKey);
const gameWideKeyRows = lockRowsFor(gameWideKey);

async function pollUntil(read, accept, what) {
  const deadline = Date.now() + pollDeadlineMs;
  for (;;) {
    const rows = await read();
    if (accept(rows)) {
      return rows;
    }
    if (Date.now() > deadline) {
      throw new Error(`Timed out waiting for ${what}; pg_locks rows: ${JSON.stringify(rows)}`);
    }
    await new Promise(resolve => setImmediate(resolve));
  }
}

const count = (rows, mode, granted) => rows.filter(r => r.mode === mode && r.granted === granted).length;

beforeAll(async () => {
  observer = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await observer.connect();
});

afterEach(async () => {
  const left = [...openHolders];
  openHolders.clear();
  await Promise.all(left.map(lock => lock.release()));
  // Ending a session releases its lock; no row of this key may outlive a case.
  await pollUntil(testKeyRows, rows => rows.length === 0, 'every test-key holder to end');
});

afterAll(async () => {
  await observer?.end();
});

describe('gameWideSuiteLock modes (Equoria-g750f.1.1.1)', () => {
  it('two shared holders hold the lock at the same time', async () => {
    const first = holder(testKey, { shared: true });
    const second = holder(testKey, { shared: true });

    await first.take();
    // The second take must finish while the first is still held.
    const secondTake = tracked(second.take());
    await pollUntil(
      async () => [secondTake.settled],
      ([settled]) => settled,
      'the second shared take',
    );
    await secondTake.done();

    const rows = await testKeyRows();
    expect(rows.map(r => [r.mode, r.granted])).toEqual([
      ['ShareLock', true],
      ['ShareLock', true],
    ]);
  });

  it('a shared holder waits for an exclusive holder', async () => {
    const writer = holder(testKey);
    const reader = holder(testKey, { shared: true });

    await writer.take();
    const readerTake = tracked(reader.take());
    const waiting = await pollUntil(
      testKeyRows,
      rows => count(rows, 'ShareLock', false) === 1,
      'the shared holder to queue behind the exclusive one',
    );
    expect(count(waiting, 'ExclusiveLock', true)).toBe(1);
    expect(readerTake.settled).toBe(false);

    const writerReleasedAt = Date.now();
    await release(writer);
    await readerTake.done();

    expect(readerTake.at).toBeGreaterThanOrEqual(writerReleasedAt);
    const after = await pollUntil(testKeyRows, rows => rows.length === 1, 'the writer session to end');
    expect(after.map(r => [r.mode, r.granted])).toEqual([['ShareLock', true]]);
  });

  it('an exclusive holder waits for every shared holder', async () => {
    const firstReader = holder(testKey, { shared: true });
    const secondReader = holder(testKey, { shared: true });
    const writer = holder(testKey);

    await firstReader.take();
    await secondReader.take();
    const writerTake = tracked(writer.take());
    await pollUntil(
      testKeyRows,
      rows => count(rows, 'ExclusiveLock', false) === 1,
      'the exclusive holder to queue behind the shared ones',
    );
    expect(writerTake.settled).toBe(false);

    // One reader gone, one still holding: the writer still waits.
    await release(firstReader);
    const oneReaderLeft = await pollUntil(
      testKeyRows,
      rows => count(rows, 'ShareLock', true) === 1,
      'the first reader session to end',
    );
    expect(count(oneReaderLeft, 'ExclusiveLock', false)).toBe(1);
    expect(writerTake.settled).toBe(false);

    const lastReaderReleasedAt = Date.now();
    await release(secondReader);
    await writerTake.done();

    expect(writerTake.at).toBeGreaterThanOrEqual(lastReaderReleasedAt);
    const after = await pollUntil(testKeyRows, rows => rows.length === 1, 'the reader sessions to end');
    expect(after.map(r => [r.mode, r.granted])).toEqual([['ExclusiveLock', true]]);
  });

  it(
    'gameWideSuiteLock takes the game-wide key exclusive by default and shared when asked',
    async () => {
      // While a holder is granted, nothing of the other mode can be granted on
      // the key, so the granted rows show this holder's mode even when a suite
      // in the other CI worker holds or waits on the same key.
      const exclusive = gameWideSuiteLock();
      openHolders.add(exclusive);
      await exclusive.take();
      const whileExclusive = await gameWideKeyRows();
      expect(count(whileExclusive, 'ExclusiveLock', true)).toBe(1);
      expect(count(whileExclusive, 'ShareLock', true)).toBe(0);
      await release(exclusive);

      const shared = gameWideSuiteLock({ shared: true });
      openHolders.add(shared);
      await shared.take();
      const whileShared = await gameWideKeyRows();
      expect(count(whileShared, 'ShareLock', true)).toBeGreaterThanOrEqual(1);
      expect(count(whileShared, 'ExclusiveLock', true)).toBe(0);
      await release(shared);
    },
    gameWideSuiteWaitMs,
  );
});
