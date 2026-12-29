/**
 * @gameWideLock exclusive
 *
 * A sale and the leaderboards (Equoria-yaagy.2): the Friends answers show it at once, and one
 * reply of "My horses in the running" is from one moment even when a sale commits while it
 * is being read. That last case holds the ranking on a lock of the results table, so this
 * file runs alone.
 *
 * Real Express app, real auth, real Prisma, real database.
 */

import { randomBytes } from 'node:crypto';
import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestHorse } from '../../../tests/helpers/testAuth.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { friendFixtures, placeRow } from '../../../__tests__/helpers/friendFixtures.mjs';
import { invalidateCachePattern } from '../../../utils/cacheHelper.mjs';

const ORIGIN = 'http://localhost:3000';
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const RUN = randomBytes(6).toString('hex');

const cleanup = createCleanupTracker();
const horseIds = [];
let f;

/** The reply to `viewer`, which must be a 200. */
const reply = async (viewer, path) => {
  const res = await request(app)
    .get(`/api/v1/leaderboards/boards/${path}`)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${viewer.token}`);
  expect({ status: res.status, message: res.body.message }).toEqual({ status: 200 });
  return res.body.data;
};
const mine = (viewer, query = '') => reply(viewer, `horseEarnings/myHorses?${query}`);
const friendsMine = viewer => mine(viewer, 'scope=friends');

const horse = async (label, owner, figures = {}) => {
  const made = await createTestHorse({ name: `TestFixture-Sale-${label}-${RUN}`, userId: owner.id, ...figures });
  horseIds.push(made.id);
  return made;
};
const change = (subject, data) => prisma.horse.update({ where: { id: subject.id }, data });

beforeAll(async () => {
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  // Registers the players' own removal after the horses above.
  f = friendFixtures('sales', cleanup);
}, 60_000);

beforeEach(() => invalidateCachePattern('leaderboard:*'));

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(async () => {
  await invalidateCachePattern('leaderboard:*');
  await cleanup.run();
}, 120_000);

describe('a sale', () => {
  it('a horse a friend sells to a stranger is gone from my places at once, a bought one is there', async () => {
    const [kim, lee, stranger] = [await f.player(), await f.player(), await f.player()];
    await placeRow(kim, lee, 'friends');
    const lees = await horse('lees', lee, { totalEarnings: 300 });
    await horse('kims', kim, { totalEarnings: 200 });
    const outsiders = await horse('outsiders', stranger, { totalEarnings: 500 });
    const standing = async () => (await friendsMine(kim)).horses.map(h => [h.rank, h.ahead && h.ahead.horseId]);
    expect(await standing()).toEqual([[2, lees.id]]);
    await change(lees, { userId: stranger.id });
    expect(await standing()).toEqual([[1, null]]);
    await change(outsiders, { userId: lee.id });
    expect(await standing()).toEqual([[2, outsiders.id]]);
  });

  it('the Friends board, page and turn, shows a sale at once and a horse’s new owner', async () => {
    const [kim, lee, max, stranger] = [await f.player(), await f.player(), await f.player(), await f.player()];
    await placeRow(kim, lee, 'friends');
    await placeRow(kim, max, 'friends');
    const lees = await horse('boardLees', lee, { totalEarnings: 300 });
    const kims = await horse('boardKims', kim, { totalEarnings: 200 });
    const rows = async query =>
      (await reply(kim, `horseEarnings?scope=friends${query}`)).entries.map(e => [e.horseId, e.ownerName]);
    const expectBoard = async expected =>
      expect([await rows(''), await rows('&from=1&take=5')]).toEqual([expected, expected]);

    await expectBoard([
      [lees.id, lee.username],
      [kims.id, kim.username],
    ]);
    await change(lees, { userId: max.id });
    await expectBoard([
      [lees.id, max.username],
      [kims.id, kim.username],
    ]);
    await change(lees, { userId: stranger.id });
    await expectBoard([[kims.id, kim.username]]);
    await change(lees, { userId: lee.id });
    await expectBoard([
      [lees.id, lee.username],
      [kims.id, kim.username],
    ]);
  });

  /** Waits until a statement holding `marker` is queued behind this transaction's lock. */
  const untilQueued = async (tx, marker) => {
    for (let tries = 0; tries < 400; tries++) {
      await tx.$executeRaw`SELECT pg_stat_clear_snapshot()`;
      const [{ queued }] = await tx.$queryRaw`
        SELECT COUNT(*)::int AS "queued" FROM pg_stat_activity
        WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid)) AND query LIKE ${marker}`;
      if (queued > 0) {
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    throw new Error('the request never reached the ranking');
  };

  it.each([
    ['the whole game', ''],
    ['friends', 'scope=friends'],
  ])('%s: a sale committing while the list is read leaves it all from one moment', async (_name, query) => {
    const [kim, lee, stranger] = [await f.player(), await f.player(), await f.player()];
    await placeRow(kim, lee, 'friends');
    const going = await horse('going', kim, { totalEarnings: 300 });
    await horse('staying', kim, { totalEarnings: 100 });
    await horse('between', lee, { totalEarnings: 200 });
    const before = await mine(kim, query);
    expect(before.horses).toHaveLength(2);
    await invalidateCachePattern('leaderboard:*');

    // The ranking is held on a lock of the results table, after the request has read who
    // owns what and before it reads the places; the sale commits there.
    const { answer } = await prisma.$transaction(
      async tx => {
        await tx.$executeRawUnsafe('LOCK TABLE "competition_results" IN ACCESS EXCLUSIVE MODE');
        // Settled into a value, so a failed reply waits to be read below.
        const pending = mine(kim, query).then(
          data => ({ data }),
          error => ({ error }),
        );
        await untilQueued(tx, '%"aheadId"%');
        await tx.horse.update({ where: { id: going.id }, data: { userId: stranger.id, totalEarnings: 9_000_000 } });
        return { answer: pending };
      },
      { timeout: 30_000 },
    );

    expect(await answer).toEqual({ data: before });
    const after = await mine(kim, query);
    expect(after.horses.map(h => h.horseId)).not.toContain(going.id);
    expect([after.total, after.notRanked]).toEqual([1, 0]);
  });
});
