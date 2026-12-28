/**
 * Weekly task publishing, the rules a request cannot reach over HTTP (Equoria-m1wpx slice 5
 * fix round): the service is called with the clock the rule needs.
 *
 *  - theme pieces are immutable once the month starts (themeItemsFrozen), a draft theme's
 *    pieces as much as a published one's, and no theme is created for a month that has started;
 *  - a week's set is fixed once any player row exists for it: progress, a completion, a
 *    claim or an owed reward each freeze it on their own (weekInUse);
 *  - a replace that waited on the theme lock across Monday 00:00 Eastern refuses cleanly;
 *  - a theme's story survives an edit that does not mention it;
 *  - a player who already claimed is never told the reward is not published.
 *
 * Real service code and the equoria_test database; no mocks. The only fake is the system
 * clock (Date) in the boundary cases. Suite-owned far-future months 2099-08, 2099-09, 2099-11 and 2099-12,
 * removed by id.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, jest } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { createBarrierClient, holdLock } from '../../../../__tests__/helpers/rowLockBarrier.mjs';
import {
  removeLeftoverWeeklyFixtures,
  removeWeeklyFixtures,
} from '../../../../__tests__/helpers/weeklyTaskFixtures.mjs';
import { recordWeeklyTaskProgressTx } from '../../../events/index.mjs';
import { allTackItems } from '../../tackShop/services/tackInventory.mjs';
import { claimWeeklyReward, getWeeklyRewardView } from '../services/weeklyRewardClaim.mjs';
import { publishTheme, saveTheme, saveWeekSet } from '../services/weeklyTaskPublishing.mjs';

const themeMonth = '2099-11';
const storyMonth = '2099-08';
const draftMonth = '2099-09';
const lateMonth = '2099-10';
const monthStart = new Date('2099-11-01T12:00:00Z');
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const before = new Date('2099-10-01T12:00:00Z');
// Mondays of 2099-11.
const weeks = { progress: '2099-11-02', completion: '2099-11-09', claim: '2099-11-16', owed: '2099-11-23' };
const boundaryWeek = '2099-11-30';
const claimedWeek = '2099-12-07';
const claimedMonth = '2099-12';

const scoring = allTackItems().filter(item => !item.comingSoon && !item.isCosmetic);
const pieceOne = scoring.find(item => item.category === 'saddle');
const pieceTwo = scoring.find(item => item.category === 'bridle');
const goodTasks = [
  { kind: 'groomDays', target: 5 },
  { kind: 'trainHorse', target: 1 },
  { kind: 'enterShows', target: 3 },
  { kind: 'shoeHorse', target: 1 },
  { kind: 'breedMare', target: 1 },
];

const cleanup = createCleanupTracker();
const setIds = [];
const timeBackIds = [];
let owner;
let player;
let themeId;
let barrierClient;

afterEach(() => {
  jest.useRealTimers();
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

async function makeAccount(role) {
  const tag = randomBytes(6).toString('hex');
  return prisma.user.create({
    data: {
      emailVerified: true,
      email: `testfixture-m1wpx-freeze-${role}-${tag}@example.com`,
      username: `TestFixture-fz-${tag}`.slice(0, 30),
      password: '$2b$12$fixtureHashXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      firstName: 'Freeze',
      lastName: role,
      role,
      settings: {},
    },
  });
}

/** A set made through the real service, as the owner makes one. */
async function publishWeek(weekKey, rewardItemId = pieceOne.id) {
  const saved = await saveWeekSet({ actor: owner, weekKey, rewardItemId, now: before });
  const row = await prisma.weeklyTaskSet.findUnique({ where: { weekKey } });
  setIds.push(row.id);
  return { saved, row };
}

async function expectFrozen(weekKey, code) {
  const logs = await prisma.staffActionLog.count({ where: { actorId: owner.id } });
  const read = () =>
    prisma.weeklyTaskSet.findUnique({ where: { weekKey }, include: { tasks: { orderBy: { position: 'asc' } } } });
  const was = await read();
  await expect(
    saveWeekSet({ actor: owner, weekKey, rewardItemId: pieceTwo.id, tasks: goodTasks, now: before }),
  ).rejects.toMatchObject({ status: 409, code });
  expect(await read()).toEqual(was);
  expect(was.rewardItemId).toBe(pieceOne.id);
  expect(await prisma.staffActionLog.count({ where: { actorId: owner.id } })).toBe(logs);
}

beforeAll(async () => {
  expect(pieceOne && pieceTwo).toBeTruthy();
  await removeLeftoverWeeklyFixtures(prisma, themeMonth);
  await removeLeftoverWeeklyFixtures(prisma, storyMonth);
  await removeLeftoverWeeklyFixtures(prisma, draftMonth);
  await removeLeftoverWeeklyFixtures(prisma, lateMonth);
  await removeLeftoverWeeklyFixtures(prisma, claimedMonth);
  owner = await makeAccount('owner');
  player = await makeAccount('user');
  barrierClient = createBarrierClient();
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  cleanup.add(async () => {
    await removeWeeklyFixtures(prisma, { setIds, themeMonthKey: themeMonth });
    await removeWeeklyFixtures(prisma, { setIds, themeMonthKey: storyMonth });
    await removeWeeklyFixtures(prisma, { setIds, themeMonthKey: draftMonth });
    await removeWeeklyFixtures(prisma, { setIds, themeMonthKey: lateMonth });
    await removeWeeklyFixtures(prisma, { setIds, themeMonthKey: claimedMonth });
    await prisma.timeBack.deleteMany({ where: { id: { in: timeBackIds } } });
    await prisma.staffActionLog.deleteMany({ where: { actorId: owner.id } });
    await deleteUsersInLockOrder([owner.id, player.id]);
  }, 'freeze fixtures');
  const theme = await prisma.seasonalTheme.create({
    data: { monthKey: themeMonth, name: 'Frozen Fair', status: 'published', publishedAt: new Date() },
  });
  themeId = theme.id;
  const claimedTheme = await prisma.seasonalTheme.create({
    data: { monthKey: claimedMonth, name: 'Claimed Fair', status: 'published', publishedAt: new Date() },
  });
  await prisma.seasonalThemeItem.create({ data: { themeId: claimedTheme.id, itemId: pieceOne.id } });
  await prisma.seasonalThemeItem.createMany({
    data: [pieceOne.id, pieceTwo.id].map(itemId => ({ themeId, itemId })),
  });
}, 60000);

afterAll(async () => {
  jest.useRealTimers();
  try {
    await cleanup.run();
  } finally {
    await prisma.$disconnect();
  }
}, 60000);

describe('theme pieces are immutable once the month starts', () => {
  it('changes the pieces before the month starts, refuses once it has started', async () => {
    const dropOne = { actor: owner, monthKey: themeMonth, name: 'Frozen Fair', itemIds: [pieceOne.id] };
    const early = await saveTheme({ ...dropOne, now: before });
    expect(early.items.map(item => item.itemId)).toEqual([pieceOne.id]);

    const logs = await prisma.staffActionLog.count({ where: { actorId: owner.id } });
    await expect(saveTheme({ ...dropOne, itemIds: [pieceOne.id, pieceTwo.id], now: monthStart })).rejects.toMatchObject(
      { status: 409, code: 'themeItemsFrozen' },
    );
    const items = await prisma.seasonalThemeItem.findMany({ where: { themeId } });
    expect(items.map(item => item.itemId)).toEqual([pieceOne.id]);
    expect(await prisma.staffActionLog.count({ where: { actorId: owner.id } })).toBe(logs);

    // The name and story still change once the month has started.
    const renamed = await saveTheme({ ...dropOne, name: 'Frozen Fair Again', now: monthStart });
    expect(renamed.name).toBe('Frozen Fair Again');
    await prisma.seasonalThemeItem.create({ data: { themeId, itemId: pieceTwo.id } });
  });
});

describe('a week is fixed once any player row exists for it', () => {
  it('progress freezes it', async () => {
    await publishWeek(weeks.progress);
    await prisma.$transaction(tx =>
      recordWeeklyTaskProgressTx(tx, {
        userId: player.id,
        kind: 'trainHorse',
        horseId: 9701,
        at: new Date('2099-11-03T12:00:00-05:00'),
      }),
    );
    await expectFrozen(weeks.progress, 'weekInUse');
  });

  it('a completion freezes it on its own', async () => {
    const { row } = await publishWeek(weeks.completion);
    await prisma.weeklyTaskCompletion.create({
      data: { setId: row.id, userId: player.id, completedAt: new Date('2099-11-10T12:00:00Z') },
    });
    await expectFrozen(weeks.completion, 'weekInUse');
  });

  it('a claim freezes it on its own', async () => {
    const { row } = await publishWeek(weeks.claim);
    await prisma.weeklyRewardClaim.create({
      data: {
        id: `claim-freeze-${row.id}`,
        setId: row.id,
        userId: player.id,
        rewardItemId: pieceOne.id,
        inventoryRecordId: `inv-freeze-${row.id}`,
      },
    });
    await expectFrozen(weeks.claim, 'weekInUse');
  });

  it('an owed reward freezes it on its own', async () => {
    const { row } = await publishWeek(weeks.owed);
    const timeBack = await prisma.timeBack.create({
      data: {
        windowStart: new Date('2099-11-20T12:00:00Z'),
        windowEnd: new Date('2099-12-01T12:00:00Z'),
        pauseSeconds: 0,
        appliedById: owner.id,
        summary: {},
      },
    });
    timeBackIds.push(timeBack.id);
    await prisma.weeklyRewardOwed.create({
      data: { setId: row.id, userId: player.id, timeBackId: timeBack.id },
    });
    await expectFrozen(weeks.owed, 'weekInUse');
  });
});

describe('a replace queued across the Monday start refuses cleanly', () => {
  it('judges the week start again once it holds the theme lock', async () => {
    const { row } = await publishWeek(boundaryWeek);
    const startsAt = new Date('2099-11-30T05:00:00Z');
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "SeasonalTheme" WHERE "monthKey" = ${themeMonth} FOR UPDATE`,
    );
    // Only Date is faked: the real timers and the database keep running.
    jest.useFakeTimers({
      now: new Date(startsAt.getTime() - 1000),
      doNotFake: [
        'hrtime',
        'nextTick',
        'performance',
        'queueMicrotask',
        'requestAnimationFrame',
        'cancelAnimationFrame',
        'requestIdleCallback',
        'cancelIdleCallback',
        'setImmediate',
        'clearImmediate',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout',
      ],
    });
    let replacing;
    try {
      replacing = saveWeekSet({
        actor: owner,
        weekKey: boundaryWeek,
        rewardItemId: pieceTwo.id,
        tasks: goodTasks,
      }).then(
        result => ({ result }),
        error => ({ error }),
      );
      await barrier.waitForQueued(1);
      // Monday 00:00 Eastern passes while it waits.
      jest.setSystemTime(new Date(startsAt.getTime() + 1000));
    } finally {
      await barrier.release();
    }
    const outcome = await replacing;
    jest.useRealTimers();

    expect(outcome.error).toMatchObject({ status: 409, code: 'weekStarted' });
    const set = await prisma.weeklyTaskSet.findUnique({ where: { id: row.id }, include: { tasks: true } });
    expect(set.rewardItemId).toBe(pieceOne.id);
    expect(set.tasks.map(task => task.kind)).not.toEqual(goodTasks.map(task => task.kind));
  });
});

describe('a theme edit that leaves the story out keeps the story', () => {
  it('keeps it on a name-only edit, and an explicit null clears it', async () => {
    const base = { actor: owner, monthKey: storyMonth, itemIds: [pieceOne.id], now: new Date('2099-07-01T12:00:00Z') };
    const first = await saveTheme({ ...base, name: 'Lantern Fair', story: 'Lanterns along the lane.' });
    expect(first.story).toBe('Lanterns along the lane.');
    const renamed = await saveTheme({ ...base, name: 'Lantern Market' });
    expect(renamed.name).toBe('Lantern Market');
    expect(renamed.story).toBe('Lanterns along the lane.');
    const cleared = await saveTheme({ ...base, name: 'Lantern Market', story: null });
    expect(cleared.story).toBeNull();
  });
});

describe('a player who already claimed is never told the reward is not published', () => {
  it('claim answers alreadyClaimed and the view still shows the week', async () => {
    const { row } = await publishWeek(claimedWeek);
    await prisma.weeklyRewardClaim.create({
      data: {
        id: `claim-freeze-${row.id}`,
        setId: row.id,
        userId: player.id,
        rewardItemId: pieceOne.id,
        inventoryRecordId: `inv-freeze-${row.id}`,
      },
    });
    const anyWeek = new Date('2099-12-20T12:00:00Z');
    const other = await makeAccount('user');
    // The theme is no longer published (not reachable through the admin routes).
    await prisma.seasonalTheme.update({
      where: { monthKey: claimedMonth },
      data: { status: 'draft', publishedAt: null },
    });
    try {
      const again = await claimWeeklyReward({ userId: player.id, weekKey: claimedWeek, now: anyWeek });
      expect(again.alreadyClaimed).toBe(true);
      const view = await getWeeklyRewardView({ userId: player.id, weekKey: claimedWeek, now: anyWeek });
      expect(view).toMatchObject({ weekKey: claimedWeek, claimed: true });

      // Someone who has not claimed still gets the refusal.
      await expect(claimWeeklyReward({ userId: other.id, weekKey: claimedWeek, now: anyWeek })).rejects.toMatchObject({
        code: 'notPublished',
      });
      expect(await getWeeklyRewardView({ userId: other.id, weekKey: claimedWeek, now: anyWeek })).toBeNull();
    } finally {
      await prisma.user.delete({ where: { id: other.id } });
    }
  });
});

describe('a draft theme is fixed once its month starts, as a published one is (round-1211c)', () => {
  const draftStart = new Date('2099-09-01T12:00:00Z');
  const draftBefore = new Date('2099-08-15T12:00:00Z');

  it('refuses to replace a draft theme’s pieces after the month starts, and keeps its name and story editable', async () => {
    const draft = { actor: owner, monthKey: draftMonth, name: 'Draft Fair', itemIds: [pieceOne.id] };
    const early = await saveTheme({ ...draft, now: draftBefore });
    expect(early.status).toBe('draft');
    // Before the month starts the pieces still change, draft or not.
    const swapped = await saveTheme({ ...draft, itemIds: [pieceTwo.id], now: draftBefore });
    expect(swapped.items.map(item => item.itemId)).toEqual([pieceTwo.id]);

    const logs = await prisma.staffActionLog.count({ where: { actorId: owner.id } });
    await expect(saveTheme({ ...draft, itemIds: [pieceOne.id], now: draftStart })).rejects.toMatchObject({
      status: 409,
      code: 'themeItemsFrozen',
    });
    const row = await prisma.seasonalTheme.findUnique({ where: { monthKey: draftMonth }, include: { items: true } });
    expect(row.items.map(item => item.itemId)).toEqual([pieceTwo.id]);
    expect(await prisma.staffActionLog.count({ where: { actorId: owner.id } })).toBe(logs);

    const renamed = await saveTheme({ ...draft, itemIds: [pieceTwo.id], name: 'Draft Fair Again', now: draftStart });
    expect(renamed.name).toBe('Draft Fair Again');
    // Publishing later publishes the pieces the draft had when the month started.
    const published = await publishTheme({ actor: owner, monthKey: draftMonth, now: draftStart });
    expect(published.items.map(item => item.itemId)).toEqual([pieceTwo.id]);
  });

  it('refuses to create a theme for a month that has started, and creates nothing', async () => {
    const logs = await prisma.staffActionLog.count({ where: { actorId: owner.id } });
    await expect(
      saveTheme({
        actor: owner,
        monthKey: lateMonth,
        name: 'Late Fair',
        itemIds: [pieceOne.id],
        now: new Date('2099-10-01T12:00:00Z'),
      }),
    ).rejects.toMatchObject({ status: 409, code: 'themeItemsFrozen' });
    expect(await prisma.seasonalTheme.count({ where: { monthKey: lateMonth } })).toBe(0);
    expect(await prisma.staffActionLog.count({ where: { actorId: owner.id } })).toBe(logs);
  });

  it('judges the month start again once a save holds the theme lock', async () => {
    await prisma.seasonalTheme.create({
      data: { monthKey: lateMonth, name: 'Queued Fair', items: { create: [{ itemId: pieceOne.id }] } },
    });
    const startsAt = new Date('2099-10-01T04:00:00Z');
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "SeasonalTheme" WHERE "monthKey" = ${lateMonth} FOR UPDATE`,
    );
    // Only Date is faked: the real timers and the database keep running.
    jest.useFakeTimers({
      now: new Date(startsAt.getTime() - 1000),
      doNotFake: [
        'hrtime',
        'nextTick',
        'performance',
        'queueMicrotask',
        'requestAnimationFrame',
        'cancelAnimationFrame',
        'requestIdleCallback',
        'cancelIdleCallback',
        'setImmediate',
        'clearImmediate',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout',
      ],
    });
    let saving;
    try {
      saving = saveTheme({ actor: owner, monthKey: lateMonth, name: 'Queued Fair', itemIds: [pieceTwo.id] }).then(
        result => ({ result }),
        error => ({ error }),
      );
      await barrier.waitForQueued(1);
      // The first of the month, 00:00 Eastern, passes while it waits.
      jest.setSystemTime(new Date(startsAt.getTime() + 1000));
    } finally {
      await barrier.release();
    }
    const outcome = await saving;
    jest.useRealTimers();

    expect(outcome.error).toMatchObject({ status: 409, code: 'themeItemsFrozen' });
    const row = await prisma.seasonalTheme.findUnique({ where: { monthKey: lateMonth }, include: { items: true } });
    expect(row.items.map(item => item.itemId)).toEqual([pieceOne.id]);
  });
});
