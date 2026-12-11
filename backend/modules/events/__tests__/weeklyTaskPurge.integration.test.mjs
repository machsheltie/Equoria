/**
 * Weekly task fixture-purge seam (Equoria-zdd61).
 *
 * Real DB (equoria_test), real transactions, no mocks. A killed fixture user with
 * progress, a completion and a claim is purged cleanly and can then be deleted; a
 * bystander's rows are untouched; an outside holder of a granted record that names a
 * claim blocks the purge before anything is deleted. Fixtures are suite-owned (far-future
 * week 2099-02-02, its own theme) and removed by id, fail loud.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import {
  makeWeeklySet,
  removeWeeklyFixtures,
  removeLeftoverWeeklyFixtures,
} from '../../../__tests__/helpers/weeklyTaskFixtures.mjs';
import { executeScopedPurge } from '../../../scripts/purge-leaked-test-fixtures.mjs';
import { purgeFixtureWeeklyTasksTx } from '../index.mjs';
import { WeeklyTaskPurgeRefusedError } from '../services/weeklyTaskPurge.mjs';

const prefix = 'TestFixture-zdd61';
const tag = () => randomBytes(5).toString('hex');
const themeMonthKey = '2099-02';
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;

const cleanup = createCleanupTracker();
const userIds = [];
const attireIds = [];
let setRow = null;
let tasks = [];

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

async function makeUser(role) {
  const suffix = tag();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${role}-${suffix}`.slice(0, 30),
      email: `${prefix}-${role}-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Purge',
      lastName: role,
      money: 0,
      settings: {},
    },
  });
  userIds.push(user.id);
  return user;
}

/** One progress row, one completion and one claim for the user. Returns the claim id. */
async function giveWeeklyHistory(userId) {
  await prisma.weeklyTaskProgress.create({
    data: { taskId: tasks[0].id, userId, subjectKey: `s-${tag()}`, occurredAt: new Date('2099-02-03T17:00:00Z') },
  });
  await prisma.weeklyTaskCompletion.create({
    data: { setId: setRow.id, userId, completedAt: new Date('2099-02-04T17:00:00Z') },
  });
  const claim = await prisma.weeklyRewardClaim.create({
    data: {
      id: `claim-${tag()}`,
      setId: setRow.id,
      userId,
      rewardItemId: 'testFixtureItem',
      inventoryRecordId: `inv-${tag()}`,
    },
  });
  return claim.id;
}

const countRows = userId =>
  Promise.all([
    prisma.weeklyTaskProgress.count({ where: { userId } }),
    prisma.weeklyTaskCompletion.count({ where: { userId } }),
    prisma.weeklyRewardClaim.count({ where: { userId } }),
  ]);

beforeAll(async () => {
  await removeLeftoverWeeklyFixtures(prisma, themeMonthKey);
  const theme = await prisma.seasonalTheme.create({ data: { monthKey: themeMonthKey, name: `${prefix}-theme` } });
  setRow = await makeWeeklySet(prisma, {
    weekKey: '2099-02-02',
    themeId: theme.id,
    entries: [
      ['groomDays', 2],
      ['trainHorse', 1],
      ['enterShows', 2],
      ['shoeHorse', 1],
      ['topThreeFinish', 1],
    ],
    unlockCount: 4,
  });
  tasks = await prisma.weeklyTask.findMany({ where: { setId: setRow.id }, orderBy: { position: 'asc' } });
  cleanup.add(async () => {
    await prisma.attireEntry.deleteMany({ where: { id: { in: attireIds } } });
    await prisma.weeklyRewardClaim.deleteMany({ where: { setId: setRow.id } });
    await removeWeeklyFixtures(prisma, { setIds: [setRow.id], themeMonthKey });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }, 'weeklyPurgeFixtures');
}, 60000);

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await prisma.$disconnect();
  }
}, 60000);

describe('purgeFixtureWeeklyTasksTx (removal seam)', () => {
  it('purges a killed fixture user cleanly, returns the claim ids, and leaves a bystander alone', async () => {
    const fixture = await makeUser('kill');
    const bystander = await makeUser('keep');
    const claimId = await giveWeeklyHistory(fixture.id);
    await giveWeeklyHistory(bystander.id);

    // The Restrict FKs block the user delete until the seam has run.
    let blocked = false;
    try {
      await prisma.user.delete({ where: { id: fixture.id } });
    } catch {
      blocked = true;
    }
    expect(blocked).toBe(true);

    const result = await prisma.$transaction(tx => purgeFixtureWeeklyTasksTx(tx, { userIds: [fixture.id] }));
    expect(result).toEqual({ claimIds: [claimId], progressDeleted: 1, completionsDeleted: 1 });
    expect(await countRows(fixture.id)).toEqual([0, 0, 0]);
    expect(await countRows(bystander.id)).toEqual([1, 1, 1]);

    await prisma.user.delete({ where: { id: fixture.id } });
    expect(await prisma.user.count({ where: { id: fixture.id } })).toBe(0);
  });

  it('works on a plain client for the test cleanup paths and is a no-op for a user with no history', async () => {
    const withHistory = await makeUser('plain');
    const without = await makeUser('empty');
    await giveWeeklyHistory(withHistory.id);

    const result = await purgeFixtureWeeklyTasksTx(prisma, { userIds: [withHistory.id, without.id] });
    expect(result.claimIds).toHaveLength(1);
    expect(await countRows(withHistory.id)).toEqual([0, 0, 0]);
    await prisma.user.deleteMany({ where: { id: { in: [withHistory.id, without.id] } } });

    expect(await purgeFixtureWeeklyTasksTx(prisma, { userIds: [] })).toEqual({
      claimIds: [],
      progressDeleted: 0,
      completionsDeleted: 0,
    });
  });

  it('refuses when someone outside the purge holds a record that names one of the claims, deleting nothing', async () => {
    const fixture = await makeUser('anchored');
    const holder = await makeUser('holder');
    const claimId = await giveWeeklyHistory(fixture.id);
    const attire = await prisma.attireEntry.create({
      data: {
        id: `att-${tag()}`,
        userId: holder.id,
        itemId: 'tshrt1',
        color: 'tcol01',
        origin: 'weeklyReward',
        originRef: claimId,
      },
    });
    attireIds.push(attire.id);

    await expect(prisma.$transaction(tx => purgeFixtureWeeklyTasksTx(tx, { userIds: [fixture.id] }))).rejects.toThrow(
      WeeklyTaskPurgeRefusedError,
    );
    expect(await countRows(fixture.id)).toEqual([1, 1, 1]);

    // Once the outside holder is gone, the purge goes through.
    await prisma.attireEntry.delete({ where: { id: attire.id } });
    await prisma.$transaction(tx => purgeFixtureWeeklyTasksTx(tx, { userIds: [fixture.id] }));
    expect(await countRows(fixture.id)).toEqual([0, 0, 0]);
  });

  it('does not refuse when the holder of the claimed record is inside the purge', async () => {
    const fixture = await makeUser('selfheld');
    const claimId = await giveWeeklyHistory(fixture.id);
    const attire = await prisma.attireEntry.create({
      data: {
        id: `att-${tag()}`,
        userId: fixture.id,
        itemId: 'tshrt1',
        color: 'tcol01',
        origin: 'weeklyReward',
        originRef: claimId,
      },
    });
    attireIds.push(attire.id);
    await prisma.$transaction(tx => purgeFixtureWeeklyTasksTx(tx, { userIds: [fixture.id] }));
    expect(await countRows(fixture.id)).toEqual([0, 0, 0]);
  });

  it('refuses bad input before touching anything', async () => {
    const user = await makeUser('badinput');
    await giveWeeklyHistory(user.id);
    for (const args of [
      undefined,
      {},
      { userIds: 'x' },
      { userIds: [user.id, user.id] },
      { userIds: [''] },
      { userIds: [5] },
    ]) {
      await expect(purgeFixtureWeeklyTasksTx(prisma, args)).rejects.toThrow('The weekly task purge was refused');
    }
    expect(await countRows(user.id)).toEqual([1, 1, 1]);
  });
});

describe('leaked-fixture purge script and weekly task rows', () => {
  it('purges a fixture user with weekly progress, a completion and a claim, and leaves a bystander untouched', async () => {
    const target = await makeUser('script');
    const bystander = await makeUser('scriptkeep');
    await giveWeeklyHistory(target.id);
    await giveWeeklyHistory(bystander.id);

    const result = await executeScopedPurge([target.id], []);

    expect(result.deletedUsers).toBe(1);
    expect(await prisma.user.findUnique({ where: { id: target.id } })).toBeNull();
    expect(await countRows(target.id)).toEqual([0, 0, 0]);
    expect(await prisma.user.findUnique({ where: { id: bystander.id } })).not.toBeNull();
    expect(await countRows(bystander.id)).toEqual([1, 1, 1]);
  });

  it('refuses and deletes nothing when an outside holder keeps a record that names a claim', async () => {
    const target = await makeUser('scriptblock');
    const holder = await makeUser('scriptholder');
    const claimId = await giveWeeklyHistory(target.id);
    const attire = await prisma.attireEntry.create({
      data: {
        id: `att-${tag()}`,
        userId: holder.id,
        itemId: 'tshrt1',
        color: 'tcol01',
        origin: 'weeklyReward',
        originRef: claimId,
      },
    });
    attireIds.push(attire.id);

    await expect(executeScopedPurge([target.id], [])).rejects.toThrow('The weekly task purge was refused');
    expect(await prisma.user.findUnique({ where: { id: target.id } })).not.toBeNull();
    expect(await countRows(target.id)).toEqual([1, 1, 1]);
  });
});
