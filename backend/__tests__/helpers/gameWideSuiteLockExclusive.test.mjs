/**
 * The test environment takes the game-wide suite lock EXCLUSIVE for a file
 * whose leading docblock asks for it, and takes nothing else (Equoria-g750f.7).
 *
 * gameWideSuiteLock.test.mjs proves the default (shared). This file carries the
 * exclusive pragma, so the session the environment opened for it must hold the
 * exclusive mode of the game-wide key and no shared lock as well: a file that
 * held both would wait on itself. While it holds it, no other session may hold
 * the key at all (a file in the other CI worker may only be waiting). It reads
 * pg_locks from its own observer session and takes no lock itself.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

import { gameWideLockLabel, gameWideLockSessionName, gameWideSuiteKey } from './gameWideSuiteLock.mjs';

let observer;

beforeAll(async () => {
  observer = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await observer.connect();
});

afterAll(async () => {
  await observer?.end();
});

describe('the exclusive game-wide lock pragma (Equoria-g750f.7)', () => {
  it('holds only the exclusive game-wide lock, and no other session holds the key', async () => {
    const unsigned = BigInt.asUintN(64, gameWideSuiteKey);
    const { rows } = await observer.query(
      `SELECT l.mode, l.granted, a.application_name AS name
         FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
        WHERE l.locktype = 'advisory' AND l.classid = $1::oid AND l.objid = $2::oid AND l.objsubid = 1
          AND l.database = (SELECT oid FROM pg_database WHERE datname = current_database())
        ORDER BY a.application_name`,
      [String(unsigned >> 32n), String(unsigned & 0xffffffffn)],
    );
    const mine = rows.filter(r => r.name.startsWith(gameWideLockLabel()));
    expect(mine).toEqual([
      {
        mode: 'ExclusiveLock',
        granted: true,
        name: gameWideLockSessionName('exclusive', fileURLToPath(import.meta.url)),
      },
    ]);
    expect(rows.filter(r => r.granted)).toEqual(mine);
  });
});
