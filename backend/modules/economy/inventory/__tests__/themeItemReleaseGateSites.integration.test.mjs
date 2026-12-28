/**
 * The shared theme-item release gate at every site that can publish or award a theme piece
 * (Equoria-s6ctz; Premium design T-13, Seasonal design T-12).
 *
 * Real equoria_test, real transactions, no mocks. Suite-owned far-future month 2099-09
 * (and its weeks), removed by id, fail loud. Each site gets a case that refuses a Parade
 * decoration (`snowflake-parade-tack`, a piece whose scorer is not built) and one that
 * accepts a ridden saddle. The claim-time cases are the ones that have no other guard: a
 * set written by any path other than the publishing writers (an old row, a direct write)
 * must still never grant, list or show a piece the gate refuses.
 *
 * The show-prize writer is not built (design S-23); there is no site to test there.
 *
 * @gameWideLock exclusive
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, beforeEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import {
  makeWeeklySet,
  removeWeeklyFixtures,
  removeLeftoverWeeklyFixtures,
} from '../../../../__tests__/helpers/weeklyTaskFixtures.mjs';
import {
  recordWeeklyTaskProgressTx,
  weeklyTaskWeekBounds,
  weeklyTaskWeekKeysForMonth,
} from '../../../events/index.mjs';
import { allTackItems } from '../../tackShop/services/tackInventory.mjs';
import {
  assertThemeItemReleasable,
  isThemeItemReleasable,
  ThemeItemNotReleasableError,
} from '../../tackShop/services/themeItemReleaseGate.mjs';
import {
  publishTheme,
  publishThemeWithWeeks,
  saveTheme,
  saveWeekSet,
  WeeklyTaskPublishingError,
} from '../services/weeklyTaskPublishing.mjs';
import {
  claimWeeklyReward,
  getWeeklyRewardView,
  grantOwedWeeklyRewards,
  WeeklyRewardRefusedError,
} from '../services/weeklyRewardClaim.mjs';

const monthKey = '2099-09';
const weekKeys = weeklyTaskWeekKeysForMonth(monthKey);
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const beforeTheMonth = new Date('2099-08-15T12:00:00-04:00');

const decoration = allTackItems().find(item => item.id === 'snowflake-parade-tack');
const saddle = allTackItems().find(item => item.id === 'dressage-saddle');
const bridle = allTackItems().find(item => item.id === 'dressage-bridle');

const cleanup = createCleanupTracker();
const userIds = [];
const timeBackIds = [];
let owner;

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

async function makeUser(role) {
  const tag = randomBytes(5).toString('hex');
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `testfixture-s6ctz-${role}-${tag}@example.com`,
      username: `TestFixture-s6-${tag}${role[0]}`.slice(0, 30),
      password: 'irrelevant-not-a-login-test',
      firstName: 'Gate',
      lastName: role,
      role,
      money: 0,
      settings: {},
    },
  });
  userIds.push(user.id);
  return user;
}

const setsInMonth = () => prisma.weeklyTaskSet.findMany({ where: { weekKey: { in: weekKeys } } });
const themeStatus = async () => (await prisma.seasonalTheme.findUnique({ where: { monthKey } }))?.status;
const actor = () => ({ id: owner.id, role: 'owner' });

async function removeMonth() {
  const sets = await setsInMonth();
  await prisma.staffActionLog.deleteMany({ where: { actorId: owner.id } });
  await removeWeeklyFixtures(prisma, { setIds: sets.map(set => set.id), themeMonthKey: monthKey });
}

async function refusalOf(promise, ErrorClass) {
  const error = await promise.then(
    () => null,
    caught => caught,
  );
  expect(error).toBeInstanceOf(ErrorClass);
  return error;
}

beforeAll(async () => {
  expect(decoration && saddle && bridle).toBeTruthy();
  await removeLeftoverWeeklyFixtures(prisma, monthKey);
  owner = await makeUser('owner');
  cleanup.add(async () => {
    await removeMonth();
    await prisma.timeBack.deleteMany({ where: { id: { in: timeBackIds } } });
    await deleteUsersInLockOrder(userIds);
  }, 'gate fixtures');
}, 60000);

afterEach(removeMonth);

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await prisma.$disconnect();
  }
}, 60000);

describe('the shared release gate', () => {
  it('passes a ridden saddle and bridle, refuses a decoration and an unknown piece, and names the piece', () => {
    expect(isThemeItemReleasable(saddle.id)).toBe(true);
    expect(isThemeItemReleasable(bridle.id)).toBe(true);
    expect(() => assertThemeItemReleasable(saddle.id)).not.toThrow();

    expect(isThemeItemReleasable(decoration.id)).toBe(false);
    expect(isThemeItemReleasable('noSuchPiece')).toBe(false);
    let thrown = null;
    try {
      assertThemeItemReleasable(decoration.id);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(ThemeItemNotReleasableError);
    expect(thrown.itemId).toBe(decoration.id);
    expect(thrown.message).toContain(decoration.name);
  });

  it('lets through only pieces that score today, in a category with a live scorer', () => {
    const passing = allTackItems().filter(item => isThemeItemReleasable(item.id));
    expect(passing.length).toBeGreaterThan(0);
    for (const item of passing) {
      expect(item.comingSoon).not.toBe(true);
      expect(item.isCosmetic).not.toBe(true);
      expect(['saddle', 'bridle', 'halter', 'leadRope']).toContain(item.category);
    }
    // Every Parade decoration and every piece that does not score yet is refused.
    for (const item of allTackItems()) {
      if (item.category === 'decorative' || item.comingSoon || item.isCosmetic) {
        expect(isThemeItemReleasable(item.id)).toBe(false);
      }
    }
  });
});

describe('site 1: theme publication', () => {
  it('refuses to save a theme naming a decoration, naming it', async () => {
    const error = await refusalOf(
      saveTheme({
        actor: actor(),
        monthKey,
        name: 'Harvest Fair',
        itemIds: [saddle.id, decoration.id],
        now: beforeTheMonth,
      }),
      WeeklyTaskPublishingError,
    );
    expect(error.code).toBe('themeItemRefused');
    expect(error.message).toContain(decoration.name);
    expect(await themeStatus()).toBeUndefined();
  });

  it('refuses to publish a draft whose stored items include a decoration, and leaves it a draft', async () => {
    const theme = await prisma.seasonalTheme.create({ data: { monthKey, name: 'Harvest Fair' } });
    await prisma.seasonalThemeItem.createMany({
      data: [saddle.id, decoration.id].map(itemId => ({ themeId: theme.id, itemId })),
    });
    const error = await refusalOf(
      publishTheme({ actor: actor(), monthKey, now: beforeTheMonth }),
      WeeklyTaskPublishingError,
    );
    expect(error.code).toBe('themeItemRefused');
    expect(error.message).toContain(decoration.name);
    expect(await themeStatus()).toBe('draft');
  });
});

describe('site 2: the weekly reward writer', () => {
  const draftTheme = async () => {
    const theme = await prisma.seasonalTheme.create({ data: { monthKey, name: 'Harvest Fair' } });
    await prisma.seasonalThemeItem.createMany({
      data: [saddle.id, decoration.id].map(itemId => ({ themeId: theme.id, itemId })),
    });
    return theme;
  };

  it('refuses a decoration as a week’s reward and writes no set', async () => {
    const theme = await draftTheme();
    await prisma.seasonalTheme.update({
      where: { id: theme.id },
      data: { status: 'published', publishedAt: new Date() },
    });
    const error = await refusalOf(
      saveWeekSet({ actor: actor(), weekKey: weekKeys[0], rewardItemId: decoration.id, now: beforeTheMonth }),
      WeeklyTaskPublishingError,
    );
    expect(error.code).toBe('rewardRefused');
    expect(error.message).toContain(decoration.name);
    expect(await setsInMonth()).toHaveLength(0);
  });

  it('one-step publish refuses a decoration reward in any week and publishes nothing', async () => {
    await draftTheme();
    const weeks = weekKeys.map((weekKey, index) => ({
      weekKey,
      rewardItemId: index === weekKeys.length - 1 ? decoration.id : saddle.id,
    }));
    const error = await refusalOf(
      publishThemeWithWeeks({ actor: actor(), monthKey, weeks, now: beforeTheMonth }),
      WeeklyTaskPublishingError,
    );
    expect(error.code).toBe('rewardRefused');
    expect(await themeStatus()).toBe('draft');
    expect(await setsInMonth()).toHaveLength(0);
  });

  it('a week’s tasks that are not a list are a 400, not a server error', async () => {
    await draftTheme();
    const weeks = weekKeys.map(weekKey => ({ weekKey, rewardItemId: saddle.id, tasks: 'notAList' }));
    const error = await refusalOf(
      publishThemeWithWeeks({ actor: actor(), monthKey, weeks, now: beforeTheMonth }),
      WeeklyTaskPublishingError,
    );
    expect(error.status).toBe(400);
    expect(error.code).toBe('tasks');
    expect(await themeStatus()).toBe('draft');
  });
});

describe('site 3: the weekly reward claim writer', () => {
  let themeId;
  let weekKey;
  let monday;

  beforeEach(async () => {
    weekKey = weekKeys[0];
    monday = weeklyTaskWeekBounds(weekKey).startsAt;
    const theme = await prisma.seasonalTheme.create({
      data: { monthKey, name: 'Harvest Fair', status: 'published', publishedAt: new Date() },
    });
    themeId = theme.id;
  });

  const unlockedPlayer = async rewardItemId => {
    await makeWeeklySet(prisma, {
      weekKey,
      themeId,
      unlockCount: 1,
      rewardItemId,
      entries: [['trainHorse', 1]],
    });
    const player = await makeUser('user');
    const at = new Date(monday.getTime() + 36 * 3_600_000);
    const result = await prisma.$transaction(tx =>
      recordWeeklyTaskProgressTx(tx, { userId: player.id, kind: 'trainHorse', horseId: 9901, at }),
    );
    expect(result).toMatchObject({ recorded: true, unlocked: true });
    return player;
  };

  const inventoryOf = async userId =>
    (await prisma.user.findUnique({ where: { id: userId }, select: { settings: true } })).settings?.inventory ?? [];

  it('refuses a decoration reward even for a player who finished the week, and grants nothing', async () => {
    const player = await unlockedPlayer(decoration.id);
    const error = await refusalOf(claimWeeklyReward({ userId: player.id, weekKey }), WeeklyRewardRefusedError);
    expect(error.code).toBe('notPublished');
    expect(await prisma.weeklyRewardClaim.findMany({ where: { userId: player.id } })).toHaveLength(0);
    expect(await inventoryOf(player.id)).toHaveLength(0);
    expect(await getWeeklyRewardView({ userId: player.id, weekKey })).toBeNull();
  });

  it('grants a ridden saddle reward to the same finisher', async () => {
    const player = await unlockedPlayer(saddle.id);
    const result = await claimWeeklyReward({ userId: player.id, weekKey });
    expect(result.alreadyClaimed).toBe(false);
    const inventory = await inventoryOf(player.id);
    expect(inventory).toHaveLength(1);
    expect(inventory[0]).toMatchObject({ itemId: saddle.id, origin: 'weeklyReward' });
  });

  it('never grants an owed week whose reward the claim would refuse', async () => {
    const decorationSet = await makeWeeklySet(prisma, {
      weekKey,
      themeId,
      unlockCount: 1,
      rewardItemId: decoration.id,
      entries: [['trainHorse', 1]],
    });
    const saddleSet = await makeWeeklySet(prisma, {
      weekKey: weekKeys[1],
      themeId,
      unlockCount: 1,
      rewardItemId: saddle.id,
      entries: [['trainHorse', 1]],
    });
    const player = await makeUser('user');
    const timeBack = await prisma.timeBack.create({
      data: {
        windowStart: new Date('2099-09-01T12:00:00Z'),
        windowEnd: new Date('2099-09-20T12:00:00Z'),
        pauseSeconds: 0,
        appliedById: owner.id,
        summary: {},
      },
    });
    timeBackIds.push(timeBack.id);
    for (const set of [decorationSet, saddleSet]) {
      await prisma.weeklyRewardOwed.create({ data: { setId: set.id, userId: player.id, timeBackId: timeBack.id } });
    }
    // Equoria-k0vt8 (Q-DESK-661): the nightly job, not a player list, pays owed weeks; the
    // release gate that kept a piece out of the old list now keeps it out of the grant.
    expect(await grantOwedWeeklyRewards({ userIds: [player.id] })).toEqual({ granted: 1, errors: 0 });
    const claimed = await prisma.weeklyRewardClaim.findMany({
      where: { userId: player.id },
      select: { set: { select: { weekKey: true } } },
    });
    expect(claimed.map(row => row.set.weekKey)).toEqual([weekKeys[1]]);
    expect(await grantOwedWeeklyRewards({ userIds: [player.id] })).toEqual({ granted: 0, errors: 0 });
    await refusalOf(claimWeeklyReward({ userId: player.id, weekKey }), WeeklyRewardRefusedError);
  });
});
