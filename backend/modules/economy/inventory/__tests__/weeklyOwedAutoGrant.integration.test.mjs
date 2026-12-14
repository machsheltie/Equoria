/**
 * Owed weekly rewards are granted automatically (Equoria-m1wpx, owner ruling Q-DESK-661,
 * 2026-12-14): a player never claims an owed week and there is no deadline. Real database
 * (equoria_test), real transactions, no mocks. Suite-owned far-future weeks (Mondays
 * 2099-12-07 and 2099-12-14 under theme month 2099-12; 2099-01-04 under an unpublished
 * month 2099-01).
 *
 * @gameWideLock exclusive
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import {
  makeWeeklySet,
  removeWeeklyFixtures,
  removeLeftoverWeeklyFixtures,
} from '../../../../__tests__/helpers/weeklyTaskFixtures.mjs';
import { grantOwedWeeklyRewards, claimWeeklyReward } from '../services/weeklyRewardClaim.mjs';

const publishedMonth = '2099-12';
const draftMonth = '2099-01';
const weekA = '2099-12-07';
const weekB = '2099-12-14';
const draftWeek = '2099-01-04';
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;

const cleanup = createCleanupTracker();
const setIds = [];
const timeBackIds = [];
const players = {};
let draftTheme;
let timeBackId;

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

async function makePlayer(label) {
  const suffix = randomBytes(6).toString('hex');
  return prisma.user.create({
    data: {
      email: `testfixture-m1wpx-auto-${label}-${suffix}@test.com`,
      username: `TFm1wpxAuto-${label}-${suffix}`.slice(0, 30),
      password: '$2b$12$fixtureHashXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      firstName: 'Auto',
      lastName: label,
      emailVerified: true,
      settings: {},
    },
  });
}

const inventoryOf = async userId =>
  (await prisma.user.findUnique({ where: { id: userId }, select: { settings: true } })).settings?.inventory ?? [];
const claimsOf = userId => prisma.weeklyRewardClaim.findMany({ where: { userId } });
const run = (...labels) => grantOwedWeeklyRewards({ userIds: labels.map(label => players[label].id) });

beforeAll(async () => {
  await removeLeftoverWeeklyFixtures(prisma, publishedMonth);
  await removeLeftoverWeeklyFixtures(prisma, draftMonth);
  for (const label of ['owed', 'twice', 'hand', 'none', 'race']) {
    players[label] = await makePlayer(label);
  }
  const published = await prisma.seasonalTheme.create({
    data: { monthKey: publishedMonth, name: 'Lantern Walk', status: 'published', publishedAt: new Date() },
  });
  draftTheme = await prisma.seasonalTheme.create({
    data: { monthKey: draftMonth, name: 'Frost Fair', status: 'draft' },
  });
  cleanup.add(async () => {
    await removeWeeklyFixtures(prisma, { setIds, themeMonthKey: publishedMonth });
    await prisma.seasonalTheme.deleteMany({ where: { monthKey: draftMonth } });
    await prisma.timeBack.deleteMany({ where: { id: { in: timeBackIds } } });
  }, 'weeklyFixtures');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: Object.values(players).map(p => p.id) } } }), 'users');
  const entries = [
    ['trainHorse', 1],
    ['shoeHorse', 1],
  ];
  for (const [key, themeId] of [
    [weekA, published.id],
    [weekB, published.id],
    [draftWeek, draftTheme.id],
  ]) {
    const set = await makeWeeklySet(prisma, {
      weekKey: key,
      themeId,
      unlockCount: 2,
      rewardItemId: 'dressage-saddle',
      // A deadline long past: an owed reward has none.
      claimClosesAt: new Date('2000-01-01T00:00:00Z'),
      entries,
    });
    setIds.push(set.id);
  }
  const timeBack = await prisma.timeBack.create({
    data: {
      windowStart: new Date('2099-11-20T12:00:00Z'),
      windowEnd: new Date('2099-12-03T12:00:00Z'),
      pauseSeconds: 0,
      appliedById: players.owed.id,
      summary: {},
    },
  });
  timeBackId = timeBack.id;
  timeBackIds.push(timeBack.id);
  for (const label of ['owed', 'twice', 'hand', 'race']) {
    for (const setId of setIds) {
      await prisma.weeklyRewardOwed.create({
        data: { setId, userId: players[label].id, timeBackId },
      });
    }
  }
}, 60000);

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await prisma.$disconnect();
  }
}, 60000);

describe('owed weekly rewards are granted without a claim', () => {
  it('grants each released owed week once, past its deadline, linked to the owed row', async () => {
    const result = await run('owed');
    expect(result).toEqual({ granted: 2, errors: 0 });
    const claims = await claimsOf(players.owed.id);
    expect(claims).toHaveLength(2);
    for (const claim of claims) {
      expect(claim.owedRewardId).not.toBeNull();
    }
    const inventory = await inventoryOf(players.owed.id);
    expect(inventory).toHaveLength(2);
    expect(inventory.map(record => record.originRef).sort()).toEqual(claims.map(c => c.id).sort());
  });

  it('a re-run pays nothing twice', async () => {
    expect(await run('owed')).toEqual({ granted: 0, errors: 0 });
    expect(await claimsOf(players.owed.id)).toHaveLength(2);
    expect(await inventoryOf(players.owed.id)).toHaveLength(2);
  });

  it('two runs at once pay once', async () => {
    const results = await Promise.all([run('twice'), run('twice')]);
    expect(results.reduce((sum, r) => sum + r.granted, 0)).toBe(2);
    expect(await claimsOf(players.twice.id)).toHaveLength(2);
    expect(await inventoryOf(players.twice.id)).toHaveLength(2);
  });

  it('a week the player already claimed by hand is not paid again', async () => {
    const first = await claimWeeklyReward({ userId: players.hand.id, weekKey: weekA });
    expect(first.alreadyClaimed).toBe(false);
    const result = await run('hand');
    expect(result.granted).toBe(1);
    expect(await claimsOf(players.hand.id)).toHaveLength(2);
    expect(await inventoryOf(players.hand.id)).toHaveLength(2);
  });

  it('leaves a week whose theme is not published until it is, then grants it', async () => {
    for (const label of ['none']) {
      await prisma.weeklyRewardOwed.create({
        data: { setId: setIds[2], userId: players[label].id, timeBackId },
      });
    }
    expect(await run('none')).toEqual({ granted: 0, errors: 0 });
    expect(await claimsOf(players.none.id)).toHaveLength(0);
    await prisma.seasonalTheme.update({
      where: { id: draftTheme.id },
      data: { status: 'published', publishedAt: new Date() },
    });
    expect(await run('none')).toEqual({ granted: 1, errors: 0 });
    expect(await inventoryOf(players.none.id)).toHaveLength(1);
  });

  it('a hand claim racing the job for the same week pays that week once', async () => {
    const [claimed] = await Promise.all([claimWeeklyReward({ userId: players.race.id, weekKey: weekA }), run('race')]);
    expect(typeof claimed.alreadyClaimed).toBe('boolean');
    // Whichever won, the loser found the claim and paid nothing: each week at most once, and
    // week A exactly once (the draft week may already be published by an earlier test).
    const claims = await claimsOf(players.race.id);
    const weekClaims = await prisma.weeklyRewardClaim.findMany({
      where: { userId: players.race.id },
      select: { set: { select: { weekKey: true } } },
    });
    const weekKeysClaimed = weekClaims.map(c => c.set.weekKey);
    expect(new Set(weekKeysClaimed).size).toBe(weekKeysClaimed.length);
    expect(weekKeysClaimed.filter(key => key === weekA)).toHaveLength(1);
    expect(weekKeysClaimed).toEqual(expect.arrayContaining([weekA, weekB]));
    expect(claims.every(claim => claim.owedRewardId !== null)).toBe(true);
    expect(await inventoryOf(players.race.id)).toHaveLength(claims.length);
    expect(await run('race')).toEqual({ granted: 0, errors: 0 });
  });
});
