/**
 * Weekly task recorder (Equoria-m1wpx, slice 2).
 *
 * Real DB (equoria_test), the real recorder inside real Prisma transactions, no mocks.
 * The recorder runs in a far-future week (2099) so nothing real can fall in it: one row
 * per event, dedupe by subject, Eastern grooming days, top-three only for placings 1 to
 * 3 and counted in the week the results come in, nothing written for a malformed event,
 * a week with no set, or a set without that task, the completion at 4 of 5 stamped with
 * the 4th instant, other players untouched, and a rolled-back transaction leaving no row.
 * The real actions' hook points are proved in
 * backend/__tests__/integration/weeklyTaskActionHooks.integration.test.mjs.
 *
 * Fixtures are suite-owned and removed by id (fail loud).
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
import { gameDateKey } from '../../../utils/gameTime.mjs';
import { recordWeeklyTaskProgressTx, readWeeklyTaskProgress, isWeeklyTaskWeekKey } from '../index.mjs';

const prefix = 'TestFixture-m1wpx-rec';
const tag = () => randomBytes(5).toString('hex');
const themeMonthKey = '2099-01';
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;

const cleanup = createCleanupTracker();
const userIds = [];
const setIds = [];
let themeId = null;

afterEach(() => {
  // A leak should fail loudly near 1.5 GB, not take the laptop down (CLAUDE.md memory guard).
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

async function makeSet(spec) {
  const set = await makeWeeklySet(prisma, { themeId, ...spec });
  setIds.push(set.id);
  return set;
}

async function makeUser(role) {
  const suffix = tag();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${role}-${suffix}`.slice(0, 30),
      email: `${prefix}-${role}-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Weekly',
      lastName: role,
      money: 0,
      settings: {},
    },
  });
  userIds.push(user.id);
  return user;
}

beforeAll(async () => {
  await removeLeftoverWeeklyFixtures(prisma, themeMonthKey);
  const theme = await prisma.seasonalTheme.create({
    data: { monthKey: themeMonthKey, name: `${prefix}-theme` },
  });
  themeId = theme.id;
  cleanup.add(() => removeWeeklyFixtures(prisma, { setIds, themeMonthKey }), 'weeklyFixtures');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
}, 60000);

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await prisma.$disconnect();
  }
}, 60000);

// =============================================================================
// 1. The recorder on its own (week of Monday 2099-01-05, Eastern; EST is UTC-5)
// =============================================================================

describe('weekly task recorder (Equoria-m1wpx)', () => {
  const weekOne = '2099-01-05';
  const weekTwo = '2099-01-12';
  const weekWithoutSet = '2099-01-19';
  // An Eastern wall-clock instant inside January 2099.
  const at = (day, hour = 12, minute = 0) =>
    new Date(
      `2099-01-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00-05:00`,
    );
  let setOne;
  let setTwo;
  let playerA;
  let playerB;

  const record = (userId, event) => prisma.$transaction(tx => recordWeeklyTaskProgressTx(tx, { userId, ...event }));
  const rows = userId =>
    prisma.weeklyTaskProgress.findMany({
      where: { userId, task: { setId: { in: [setOne.id, setTwo.id] } } },
      orderBy: { id: 'asc' },
    });

  beforeAll(async () => {
    expect([weekOne, weekTwo, weekWithoutSet].every(isWeeklyTaskWeekKey)).toBe(true);
    setOne = await makeSet({
      weekKey: weekOne,
      entries: [
        ['groomDays', 2],
        ['trainHorse', 1],
        ['enterShows', 2],
        ['shoeHorse', 1],
        ['topThreeFinish', 1],
      ],
      unlockCount: 4,
    });
    setTwo = await makeSet({
      weekKey: weekTwo,
      entries: [
        ['trainHorse', 1],
        ['topThreeFinish', 1],
      ],
      unlockCount: 2,
    });
    playerA = await makeUser('recA');
    playerB = await makeUser('recB');
  }, 60000);

  it('records one row for one event, with the subject and the instant', async () => {
    const result = await record(playerA.id, { kind: 'shoeHorse', horseId: 901, at: at(6) });
    expect(result).toMatchObject({ recorded: true, weekKey: weekOne, unlocked: false });
    const stored = await rows(playerA.id);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ subjectKey: 'horse:901' });
    expect(stored[0].occurredAt).toEqual(at(6));
    expect(await prisma.weeklyTaskCompletion.count({ where: { userId: playerA.id } })).toBe(0);
  });

  it('counts the same subject once and a different subject again', async () => {
    const first = await record(playerA.id, { kind: 'enterShows', showId: 70, horseId: 1, at: at(6) });
    const again = await record(playerA.id, { kind: 'enterShows', showId: 70, horseId: 1, at: at(7) });
    const otherHorse = await record(playerA.id, { kind: 'enterShows', showId: 70, horseId: 2, at: at(7) });
    const otherShow = await record(playerA.id, { kind: 'enterShows', showId: 71, horseId: 1, at: at(7) });
    expect(first.recorded).toBe(true);
    expect(again).toMatchObject({ recorded: false, reason: 'alreadyCounted' });
    // A second horse in the same show is the same show (Equoria-m1wpx: "enter 3 shows" = 3 shows).
    expect(otherHorse).toMatchObject({ recorded: false, reason: 'alreadyCounted' });
    expect(otherShow.recorded).toBe(true);
    const entryRows = (await rows(playerA.id)).filter(r => /^show:7[01]/.test(r.subjectKey));
    expect(entryRows.map(r => r.subjectKey).sort()).toEqual(['show:70', 'show:71']);
  });

  it('counts grooming once per Eastern day, not per press and not per UTC day', async () => {
    // 00:30 Eastern and 23:30 Eastern on Jan 6 (the second is already Jan 7 in UTC): one day.
    await record(playerB.id, { kind: 'groomDays', at: at(6, 0, 30) });
    const sameDay = await record(playerB.id, { kind: 'groomDays', at: at(6, 23, 30) });
    expect(sameDay).toMatchObject({ recorded: false, reason: 'alreadyCounted' });
    await record(playerB.id, { kind: 'groomDays', at: at(7, 9) });
    const stored = (await rows(playerB.id)).filter(r => r.subjectKey.startsWith('2099-'));
    expect(stored.map(r => r.subjectKey)).toEqual(['2099-01-06', '2099-01-07']);
    expect(gameDateKey(at(6, 23, 30))).toBe('2099-01-06');
  });

  it('counts a top-three finish only for placings 1 to 3', async () => {
    const before = (await rows(playerB.id)).length;
    for (const placing of [4, 5, 0, undefined, '1', 2.5]) {
      const result = await record(playerB.id, {
        kind: 'topThreeFinish',
        resultId: 500 + Number(placing || 0),
        placing,
        resultsAt: at(8),
      });
      expect(result).toMatchObject({ recorded: false, reason: 'notTopThree' });
    }
    expect((await rows(playerB.id)).length).toBe(before);
    for (const placing of [1, 2, 3]) {
      const result = await record(playerB.id, {
        kind: 'topThreeFinish',
        resultId: 600 + placing,
        placing,
        resultsAt: at(8),
      });
      expect(result.recorded).toBe(true);
    }
    const stored = (await rows(playerB.id)).filter(r => r.subjectKey.startsWith('result:6'));
    expect(stored).toHaveLength(3);
  });

  it('counts a top-three finish in the week its results come in, not the week of the entry', async () => {
    // The entry was in week one (`at`); the results come in week two.
    const result = await record(playerA.id, {
      kind: 'topThreeFinish',
      resultId: 700,
      placing: 1,
      at: at(9),
      resultsAt: at(14),
    });
    expect(result).toMatchObject({ recorded: true, weekKey: weekTwo });
    const stored = await prisma.weeklyTaskProgress.findMany({
      where: { userId: playerA.id, subjectKey: 'result:700' },
      include: { task: true },
    });
    expect(stored).toHaveLength(1);
    expect(stored[0].task.setId).toBe(setTwo.id);
    expect(stored[0].occurredAt).toEqual(at(14));
  });

  it('writes nothing for a week with no set, and nothing for a set without that task', async () => {
    const noWeek = await record(playerA.id, { kind: 'trainHorse', horseId: 5, at: at(21) });
    expect(noWeek).toMatchObject({ recorded: false, reason: 'noWeek' });
    // Week two has no shoeing task.
    const noTask = await record(playerA.id, { kind: 'shoeHorse', horseId: 5, at: at(15) });
    expect(noTask).toMatchObject({ recorded: false, reason: 'noTask' });
    const stored = await prisma.weeklyTaskProgress.findMany({
      where: { userId: playerA.id, subjectKey: 'horse:5' },
    });
    expect(stored).toHaveLength(0);
  });

  it('writes nothing for a malformed event', async () => {
    const countBefore = await prisma.weeklyTaskProgress.count({ where: { task: { setId: { in: setIds } } } });
    const bad = [
      { kind: 'shoeHorse', horseId: 9 }, // no instant
      { kind: 'shoeHorse', horseId: 9, at: 'not a date' },
      { kind: 'shoeHorse', at: at(6) }, // no subject
      { kind: 'enterShows', horseId: 9, at: at(6) }, // no show
      { kind: 'topThreeFinish', placing: 1, resultsAt: at(6) }, // no result id
      { kind: 'topThreeFinish', placing: 1, resultId: 4, at: at(6) }, // no resultsAt
      { kind: 'breedMare', at: at(6) }, // no dam
      { kind: 'flyToTheMoon', horseId: 9, at: at(6) },
      { kind: undefined, horseId: 9, at: at(6) },
    ];
    for (const event of bad) {
      const result = await record(playerA.id, event);
      expect(result.recorded).toBe(false);
    }
    expect(await record('', { kind: 'shoeHorse', horseId: 9, at: at(6) })).toMatchObject({ recorded: false });
    const empty = await prisma.$transaction(tx => recordWeeklyTaskProgressTx(tx, null));
    expect(empty.recorded).toBe(false);
    const countAfter = await prisma.weeklyTaskProgress.count({ where: { task: { setId: { in: setIds } } } });
    expect(countAfter).toBe(countBefore);
  });

  it('unlocks at 4 of 5 tasks, stamped with the instant the 4th was done', async () => {
    const player = await makeUser('recC');
    // groomDays needs 2 days, enterShows needs 2 shows, the rest one each.
    await record(player.id, { kind: 'shoeHorse', horseId: 31, at: at(5, 8) });
    await record(player.id, { kind: 'trainHorse', horseId: 31, at: at(5, 9) });
    await record(player.id, { kind: 'groomDays', at: at(5, 10) });
    // Two of five: the second groom day finishes grooming, the third task.
    const third = await record(player.id, { kind: 'groomDays', at: at(6, 10) });
    expect(third.unlocked).toBe(false);
    expect(await prisma.weeklyTaskCompletion.count({ where: { userId: player.id } })).toBe(0);
    await record(player.id, { kind: 'enterShows', showId: 8, horseId: 31, at: at(7, 11) });
    const fourthDone = await record(player.id, { kind: 'enterShows', showId: 9, horseId: 31, at: at(8, 13) });
    expect(fourthDone.unlocked).toBe(true);
    const completion = await prisma.weeklyTaskCompletion.findMany({ where: { userId: player.id } });
    expect(completion).toHaveLength(1);
    expect(completion[0].setId).toBe(setOne.id);
    expect(completion[0].completedAt).toEqual(at(8, 13));

    // The fifth task changes nothing: still one completion, still the 4th instant.
    await record(player.id, { kind: 'topThreeFinish', resultId: 800, placing: 1, resultsAt: at(9, 9) });
    const afterFifth = await prisma.weeklyTaskCompletion.findMany({ where: { userId: player.id } });
    expect(afterFifth).toHaveLength(1);
    expect(afterFifth[0].completedAt).toEqual(at(8, 13));

    const read = await readWeeklyTaskProgress(prisma, { userId: player.id, weekKey: weekOne });
    expect(read).toMatchObject({ setId: setOne.id, weekKey: weekOne, rewardItemId: 'testFixtureItem' });
    expect(read.completedAt).toEqual(at(8, 13));
    expect(read.progress).toMatchObject({ doneCount: 5, unlocked: true });
    expect(read.progress.tasks.map(t => [t.kind, t.count, t.done])).toEqual([
      ['groomDays', 2, true],
      ['trainHorse', 1, true],
      ['enterShows', 2, true],
      ['shoeHorse', 1, true],
      ['topThreeFinish', 1, true],
    ]);
  });

  it("another player's actions do not count for a player, and their completion stays their own", async () => {
    const quiet = await makeUser('recD');
    const busy = await makeUser('recE');
    for (const [index, kind] of ['shoeHorse', 'trainHorse'].entries()) {
      await record(busy.id, { kind, horseId: 41, at: at(5, 8 + index) });
    }
    const read = await readWeeklyTaskProgress(prisma, { userId: quiet.id, weekKey: weekOne });
    expect(read.progress.doneCount).toBe(0);
    expect(read.progress.tasks.every(t => t.count === 0)).toBe(true);
    expect(read.completedAt).toBeNull();
    expect(await rows(quiet.id)).toHaveLength(0);
    const readBusy = await readWeeklyTaskProgress(prisma, { userId: busy.id, weekKey: weekOne });
    expect(readBusy.progress.doneCount).toBe(2);
  });

  it('reads null for a week with no set', async () => {
    expect(await readWeeklyTaskProgress(prisma, { userId: playerA.id, weekKey: weekWithoutSet })).toBeNull();
  });

  it('a rolled-back transaction leaves no progress row and no completion', async () => {
    const player = await makeUser('recF');
    const events = [
      { kind: 'shoeHorse', horseId: 51, at: at(5, 8) },
      { kind: 'trainHorse', horseId: 51, at: at(5, 9) },
      { kind: 'groomDays', at: at(5, 10) },
      { kind: 'groomDays', at: at(6, 10) },
    ];
    await expect(
      prisma.$transaction(async tx => {
        for (const event of events) {
          await recordWeeklyTaskProgressTx(tx, { userId: player.id, ...event });
        }
        const inside = await tx.weeklyTaskProgress.count({ where: { userId: player.id } });
        expect(inside).toBe(4);
        throw new Error('the action failed after the recorder ran');
      }),
    ).rejects.toThrow('the action failed');
    expect(await prisma.weeklyTaskProgress.count({ where: { userId: player.id } })).toBe(0);
    expect(await prisma.weeklyTaskCompletion.count({ where: { userId: player.id } })).toBe(0);
  });
});
