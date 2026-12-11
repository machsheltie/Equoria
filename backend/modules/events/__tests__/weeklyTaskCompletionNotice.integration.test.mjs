/**
 * Weekly task completion notice (Equoria-m1wpx, slice 6): when a player's progress first
 * reaches the week's unlock count, the recorder writes the completion row and, only if
 * that insert succeeded, one in-game notification, in the same transaction. Real recorder,
 * real equoria_test database, no mocks. Suite-owned far-future week (Monday 2099-09-07).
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
import { createBarrierClient, waitForBlockedSessions } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { recordWeeklyTaskProgressTx, weeklyTaskSubjectKey } from '../index.mjs';

const themeMonthKey = '2099-09';
const weekKey = '2099-09-07';
const themeName = 'Harbor Lights';
// A second week whose theme stays a draft: nothing to claim yet, so nothing to announce.
const draftThemeMonthKey = '2099-10';
const draftWeekKey = '2099-10-05';
const fourWeeksMs = 28 * 24 * 60 * 60 * 1000;
const noticeType = 'weeklyTasksDone';
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const at = day => new Date(`2099-09-${String(day).padStart(2, '0')}T12:00:00-04:00`);

const cleanup = createCleanupTracker();
const setIds = [];
const userIds = [];
let barrierClient;

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

async function makePlayer(label) {
  const suffix = randomBytes(6).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `testfixture-m1wpx-notice-${label}-${suffix}@test.com`,
      username: `TestFixture-m1wpx-notice-${label}-${suffix}`.slice(0, 30),
      password: '$2b$12$fixtureHashXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      firstName: 'Notice',
      lastName: label,
      emailVerified: true,
      settings: {},
    },
  });
  userIds.push(user.id);
  return user.id;
}

const doTask = (userId, event) => prisma.$transaction(tx => recordWeeklyTaskProgressTx(tx, { userId, ...event }));

const notices = userId => prisma.notification.findMany({ where: { userId, type: noticeType } });

const steps = [
  { kind: 'trainHorse', horseId: 9501, at: at(8) },
  { kind: 'shoeHorse', horseId: 9501, at: at(8) },
  { kind: 'groomDays', at: at(9) },
  { kind: 'enterShows', showId: 9501, horseId: 9501, at: at(9) },
  { kind: 'breedMare', damId: 9501, at: at(10) },
];

beforeAll(async () => {
  barrierClient = createBarrierClient();
  cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
  await removeLeftoverWeeklyFixtures(prisma, themeMonthKey);
  await removeLeftoverWeeklyFixtures(prisma, draftThemeMonthKey);
  const theme = await prisma.seasonalTheme.create({
    data: { monthKey: themeMonthKey, name: themeName, status: 'published', publishedAt: new Date() },
  });
  cleanup.add(() => removeWeeklyFixtures(prisma, { setIds, themeMonthKey }), 'weeklyFixtures');
  const set = await makeWeeklySet(prisma, {
    weekKey,
    themeId: theme.id,
    unlockCount: 4,
    rewardItemId: 'snowflake-parade-tack',
    entries: steps.map(step => [step.kind, 1]),
  });
  setIds.push(set.id);
  const draftTheme = await prisma.seasonalTheme.create({
    data: { monthKey: draftThemeMonthKey, name: 'Quiet Orchard' },
  });
  cleanup.add(() => removeWeeklyFixtures(prisma, { setIds, themeMonthKey: draftThemeMonthKey }), 'draftFixtures');
  const draftSet = await makeWeeklySet(prisma, {
    weekKey: draftWeekKey,
    themeId: draftTheme.id,
    unlockCount: 4,
    rewardItemId: 'snowflake-parade-tack',
    entries: steps.map(step => [step.kind, 1]),
  });
  setIds.push(draftSet.id);
  cleanup.add(async () => {
    await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }, 'users');
}, 60000);

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await prisma.$disconnect();
  }
}, 60000);

describe('weekly task completion notice', () => {
  it('is sent once at the fourth task, not at the third, and not again at the fifth', async () => {
    const userId = await makePlayer('once');
    for (const step of steps.slice(0, 3)) {
      await doTask(userId, step);
    }
    expect(await notices(userId)).toHaveLength(0);

    const fourth = await doTask(userId, steps[3]);
    expect(fourth.unlocked).toBe(true);
    const afterFourth = await notices(userId);
    expect(afterFourth).toHaveLength(1);
    expect(afterFourth[0].isRead).toBe(false);

    await doTask(userId, steps[4]);
    expect(await notices(userId)).toHaveLength(1);
    // Doing the same thing again changes nothing.
    await doTask(userId, steps[4]);
    expect(await notices(userId)).toHaveLength(1);
  });

  it('says it in plain words: the theme name, and no code names or ids', async () => {
    const userId = await makePlayer('words');
    for (const step of steps.slice(0, 4)) {
      await doTask(userId, step);
    }
    const [notice] = await notices(userId);
    expect(notice.payload.themeName).toBe(themeName);
    expect(notice.payload.message).toBe(`This week’s tasks are done: your ${themeName} reward is waiting.`);
    const text = JSON.stringify(notice.payload);
    expect(text).not.toMatch(/snowflake|trainHorse|shoeHorse|groomDays|enterShows|breedMare/);
    expect(text).not.toContain(weekKey);
    expect(Object.keys(notice.payload).sort()).toEqual(['message', 'themeName']);
  });

  it('is sent once when two actions that complete the week commit together', async () => {
    const userId = await makePlayer('race');
    for (const step of steps.slice(0, 2)) {
      await doTask(userId, step);
    }
    // Each of these two alone would be the moment of completion for the other's snapshot.
    const results = await Promise.all([doTask(userId, steps[2]), doTask(userId, steps[3])]);
    expect(results.every(result => result.recorded)).toBe(true);
    expect(await notices(userId)).toHaveLength(1);
    expect(await prisma.weeklyTaskCompletion.count({ where: { userId } })).toBe(1);
  });

  it('is sent once when the first completing action is still open as the second one runs', async () => {
    const userId = await makePlayer('held');
    for (const step of steps.slice(0, 2)) {
      await doTask(userId, step);
    }
    let release;
    const hold = new Promise(resolve => {
      release = resolve;
    });
    let firstRecorded;
    const recorded = new Promise(resolve => {
      firstRecorded = resolve;
    });
    // The first action has written its row and is not yet committed; the second starts now.
    const first = prisma.$transaction(
      async tx => {
        const [{ pid }] = await tx.$queryRaw`SELECT pg_backend_pid()::int AS pid`;
        const result = await recordWeeklyTaskProgressTx(tx, { userId, ...steps[2] });
        firstRecorded(Number(pid));
        await hold;
        return result;
      },
      { timeout: 20000 },
    );
    const firstPid = await recorded;
    const second = doTask(userId, steps[3]);
    // The second action is really queued behind the first (a lock-state observation, not a timer).
    await waitForBlockedSessions(barrierClient, firstPid, 1);
    release();
    await Promise.all([first, second]);
    expect(await notices(userId)).toHaveLength(1);
    expect(await prisma.weeklyTaskCompletion.count({ where: { userId } })).toBe(1);
  });

  it('is sent once when every completing action races at once', async () => {
    const userId = await makePlayer('racefive');
    await Promise.all(steps.map(step => doTask(userId, step)));
    expect(await notices(userId)).toHaveLength(1);
  });

  it('is not sent for a week whose theme is not published, though the week is completed', async () => {
    const userId = await makePlayer('draft');
    for (const step of steps.slice(0, 4)) {
      const result = await doTask(userId, { ...step, at: new Date(step.at.getTime() + fourWeeksMs) });
      expect(result.weekKey).toBe(draftWeekKey);
    }
    expect(await prisma.weeklyTaskCompletion.count({ where: { userId } })).toBe(1);
    expect(await notices(userId)).toHaveLength(0);
  });

  it('is rolled back with the action: no notice and no completion row, and the retry sends one', async () => {
    const userId = await makePlayer('rollback');
    const failed = prisma.$transaction(async tx => {
      for (const step of steps.slice(0, 4)) {
        await recordWeeklyTaskProgressTx(tx, { userId, ...step });
      }
      expect(await tx.notification.count({ where: { userId, type: noticeType } })).toBe(1);
      throw new Error('theActionFailedAfterRecording');
    });
    await expect(failed).rejects.toThrow('theActionFailedAfterRecording');
    expect(await notices(userId)).toHaveLength(0);
    expect(await prisma.weeklyTaskCompletion.count({ where: { userId } })).toBe(0);
    expect(await prisma.weeklyTaskProgress.count({ where: { userId } })).toBe(0);

    for (const step of steps.slice(0, 4)) {
      await doTask(userId, step);
    }
    expect(await notices(userId)).toHaveLength(1);
    expect(await prisma.weeklyTaskCompletion.count({ where: { userId } })).toBe(1);
  });

  it('is not sent again when a claim wrote the completion row first', async () => {
    const userId = await makePlayer('claimed');
    for (const step of steps.slice(0, 3)) {
      await doTask(userId, step);
    }
    // The fourth task lands as a progress row alone (the shape a missed race leaves behind).
    const task = await prisma.weeklyTask.findFirstOrThrow({
      where: { kind: steps[3].kind, set: { weekKey } },
    });
    await prisma.weeklyTaskProgress.create({
      data: {
        taskId: task.id,
        userId,
        subjectKey: weeklyTaskSubjectKey(steps[3].kind, steps[3]),
        occurredAt: steps[3].at,
      },
    });
    expect(await prisma.weeklyTaskCompletion.count({ where: { userId } })).toBe(0);
    // The player's claim found the week unlocked and wrote the missing completion row first
    // (weeklyRewardClaim.claimWeeklyReward does exactly this insert, skipDuplicates).
    await prisma.weeklyTaskCompletion.createMany({
      data: [{ setId: task.setId, userId, completedAt: steps[3].at }],
      skipDuplicates: true,
    });
    expect(await prisma.weeklyTaskCompletion.count({ where: { userId } })).toBe(1);

    const fifth = await doTask(userId, steps[4]);
    expect(fifth.unlocked).toBe(true);
    expect(await notices(userId)).toHaveLength(0);
    expect(await prisma.weeklyTaskCompletion.count({ where: { userId } })).toBe(1);
  });

  it('goes only to the player who finished', async () => {
    const finisher = await makePlayer('finisher');
    const bystander = await makePlayer('bystander');
    await doTask(bystander, steps[0]);
    for (const step of steps.slice(0, 4)) {
      await doTask(finisher, step);
    }
    expect(await notices(finisher)).toHaveLength(1);
    expect(await notices(bystander)).toHaveLength(0);
  });
});
