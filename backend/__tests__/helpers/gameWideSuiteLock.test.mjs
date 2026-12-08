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
 *   4. a test file's lock names the game-wide key, shared with no pragma,
 *      exclusive with `exclusive`, and none with `none`;
 *   5. a pragma that is not one of the three modes is an error, not shared,
 *      and the doctrine check (scripts/doctrine-checks/check-game-wide-lock-
 *      exclusive.mjs) accepts exactly the docblocks this rule accepts, with the
 *      same mode, on the pragma edge cases (Equoria-umw66);
 *   6. a bounded wait fails with Postgres's lock timeout, names the holder,
 *      and leaves no session behind; a session that drops mid-file fails the
 *      release instead of killing the Jest worker;
 *   7. the test environment holds THIS file's lock, shared, on the game-wide
 *      key, for the whole file (gameWideSuiteLockExclusive.test.mjs proves the
 *      exclusive pragma the same way).
 *
 * Cases 1-3 and 6 use a key no suite takes, so a suite in the other CI worker
 * can neither hold nor wait on it, and they check that a holder's `mode` is the
 * lock mode pg_locks shows it holding. Cases 4 and 5 take nothing. Case 7 reads
 * the session the environment opened for this file. Each holder is its own
 * Postgres session; a separate observer reads pg_locks. Real PostgreSQL, no
 * mocks, no sleeps: every wait is a pg_locks poll with a deadline. Every
 * session this file opens is ended in afterEach, even when a case fails.
 *
 * Until Equoria-g750f.7 the suites took the lock by hand and case 4 checked
 * gameWideSuiteLock(); that per-file call is gone (the environment takes the
 * lock from the file's pragma), so case 4 checks gameWideSuiteLockForFile.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

import { readGameWideLockPragma } from '../../../scripts/doctrine-checks/check-game-wide-lock-exclusive.mjs';
import { jobNameToLockKey } from '../../utils/cronLock.mjs';
import {
  advisorySuiteLock,
  gameWideLockLabel,
  gameWideLockModeFromPragmas,
  gameWideLockSessionName,
  gameWideSuiteKey,
  gameWideSuiteLockForFile,
  gameWideSuiteWaitMs,
} from './gameWideSuiteLock.mjs';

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
    expect([first.mode, second.mode]).toEqual(['shared', 'shared']);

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
    expect([writer.mode, reader.mode]).toEqual(['exclusive', 'shared']);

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

  it("a test file's lock names the game-wide key, shared by default, exclusive or none by pragma", () => {
    // Cases 1-3 prove a holder's mode is the lock it takes; this proves a file's
    // lock asks for the right key and mode, without queueing on it.
    expect(gameWideSuiteKey).toBe(gameWideKey);

    const byDefault = gameWideSuiteLockForFile({ docblockPragmas: {}, testPath: '/x/aSuite.test.mjs' });
    expect([byDefault.key, byDefault.mode]).toEqual([gameWideKey, 'shared']);

    const exclusive = gameWideSuiteLockForFile({
      docblockPragmas: { gameWideLock: 'exclusive' },
      testPath: '/x/aWriter.test.mjs',
    });
    expect([exclusive.key, exclusive.mode]).toEqual([gameWideKey, 'exclusive']);

    expect(gameWideSuiteLockForFile({ docblockPragmas: { gameWideLock: 'none' } })).toBeNull();
    // Jest hands the environment no pragmas object for a file without a docblock.
    expect(gameWideSuiteLockForFile({}).mode).toBe('shared');
  });

  it('a pragma that is not shared, exclusive or none is an error', () => {
    expect(gameWideLockModeFromPragmas({ gameWideLock: 'exclusive' })).toBe('exclusive');
    expect(gameWideLockModeFromPragmas({ gameWideLock: ' shared ' })).toBe('shared');
    for (const bad of ['exclusiv', '', 'exclusive shared', ['exclusive', 'exclusive']]) {
      expect(() => gameWideLockModeFromPragmas({ gameWideLock: bad })).toThrow(
        /@gameWideLock must be one of shared, exclusive, none/,
      );
    }
  });

  it('the doctrine check accepts exactly the pragmas the environment accepts, with the same mode', () => {
    // As jest-runner builds docblockPragmas for the environment: the backend's
    // jest-runner, which runs the backend tests (the check resolves the same copy).
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
    const jestDocblock = createRequire(path.join(repoRoot, 'backend', 'node_modules', 'jest-runner', 'package.json'))(
      'jest-docblock',
    );
    const sources = [
      "import x from 'y';\n",
      '/** @gameWideLock exclusive */\n',
      '/**\n * @gameWideLock exclusive\n * Runs the foaling pass.\n */\n',
      '/**\n * @gameWideLock exclusive // foals every mare\n */\n',
      '/**\n * @gameWideLock  shared  \n */\n',
      '/**\n * @gameWideLock\n */\n',
      '/**\n * @gameWideLock none\n * @gameWideLock none\n */\n',
      '/**\n * @gameWideLock exclusiv\n */\n',
      '/*\n * @gameWideLock none\n */\n',
    ];
    for (const source of sources) {
      let environment;
      try {
        environment = gameWideLockModeFromPragmas(jestDocblock.parse(jestDocblock.extract(source)));
      } catch {
        environment = 'refused';
      }
      const check = readGameWideLockPragma(source);
      expect({ source, mode: check.problems.length > 0 ? 'refused' : check.mode }).toEqual({
        source,
        mode: environment,
      });
    }
  });

  it('a bounded wait fails with the lock timeout, names the holder and ends its session', async () => {
    const writer = holder(testKey, { label: 'gameWideSuiteLockHelperTest writer' });
    const late = holder(testKey, { shared: true, label: 'gameWideSuiteLockHelperTest late', waitMs: 200 });
    await writer.take();

    await expect(late.take()).rejects.toThrow(
      /lock timeout.*held by: gameWideSuiteLockHelperTest writer ExclusiveLock/s,
    );
    // The failed take ended its own session: only the writer is left.
    const rows = await testKeyRows();
    expect(rows.map(r => [r.mode, r.granted])).toEqual([['ExclusiveLock', true]]);
    // The real wait is long enough for the slowest suite in the other worker.
    expect(gameWideSuiteWaitMs).toBe(300_000);
  });

  it('a lock session that drops mid-file fails the release instead of crashing the worker', async () => {
    const label = 'gameWideSuiteLockHelperTest dropped';
    const lock = holder(testKey, { label });
    await lock.take();

    const { rows } = await observer.query(
      'SELECT pg_terminate_backend(pid) AS terminated FROM pg_stat_activity WHERE application_name = $1',
      [label],
    );
    expect(rows).toEqual([{ terminated: true }]);
    await pollUntil(
      async () => [lock.sessionLost],
      ([lostNow]) => lostNow,
      'the dropped session to report its error',
    );

    await expect(release(lock)).rejects.toThrow(/session was lost while the file ran, so it ran unlocked/);
  });

  it("the test environment holds this file's lock shared on the game-wide key", async () => {
    const unsigned = BigInt.asUintN(64, gameWideKey);
    const { rows } = await observer.query(
      `SELECT l.mode, l.granted, a.application_name AS name
         FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
        WHERE l.locktype = 'advisory' AND l.classid = $1::oid AND l.objid = $2::oid AND l.objsubid = 1
          AND l.database = (SELECT oid FROM pg_database WHERE datname = current_database())
          AND a.application_name LIKE $3`,
      [String(unsigned >> 32n), String(unsigned & 0xffffffffn), `${gameWideLockLabel()}%`],
    );
    expect(rows).toEqual([
      { mode: 'ShareLock', granted: true, name: gameWideLockSessionName('shared', fileURLToPath(import.meta.url)) },
    ]);
  });
});
