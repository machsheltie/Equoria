/**
 * Weekly reward claim service (Equoria-m1wpx, slice 3).
 *
 * Real DB (equoria_test), real transactions, the real recorder to make progress, no
 * mocks. Suite-owned far-future weeks (Monday 2099-06-01 and 2099-06-08, theme month
 * 2099-06), removed by id, fail loud.
 *
 * Contract: a player claims a week's reward once, only with four of five tasks done and
 * only before the set's claimClosesAt; a retry or a concurrent double claim grants once;
 * the granted record carries originRef = the claim id; a failed grant leaves no claim.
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
import { recordWeeklyTaskProgressTx, purgeFixtureWeeklyTasksTx } from '../../../events/index.mjs';
import { claimWeeklyReward, getWeeklyRewardView, WeeklyRewardRefusedError } from '../services/weeklyRewardClaim.mjs';

const prefix = 'TestFixture-m1wpx-claim';
const tag = () => randomBytes(5).toString('hex');
const themeMonthKey = '2099-06';
const weekOne = '2099-06-01';
const weekTwo = '2099-06-08';
const rewardItemId = 'snowflake-parade-tack';
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;

// An Eastern wall-clock instant in June 2099 (EDT is UTC-4).
const at = (day, hour = 12) =>
  new Date(`2099-06-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00:00-04:00`);

const cleanup = createCleanupTracker();
const userIds = [];
const setIds = [];
let themeId = null;
let setOne = null;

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
      firstName: 'Claim',
      lastName: role,
      money: 0,
      settings: {},
    },
  });
  userIds.push(user.id);
  return user;
}

const record = (userId, event) => prisma.$transaction(tx => recordWeeklyTaskProgressTx(tx, { userId, ...event }));

/** The five tasks' real events, in the order groom (2 days), train, shoe, shows (2), top three. */
const taskEvents = {
  groomDays: userId =>
    [
      { kind: 'groomDays', at: at(2) },
      { kind: 'groomDays', at: at(3) },
    ].map(event => ({ userId, ...event })),
  trainHorse: userId => [{ userId, kind: 'trainHorse', horseId: 9101, at: at(2) }],
  shoeHorse: userId => [{ userId, kind: 'shoeHorse', horseId: 9101, at: at(3) }],
  enterShows: userId => [
    { userId, kind: 'enterShows', showId: 9201, horseId: 9101, at: at(2) },
    { userId, kind: 'enterShows', showId: 9202, horseId: 9101, at: at(3) },
  ],
  topThreeFinish: userId => [
    { userId, kind: 'topThreeFinish', placing: 2, resultId: 9301, showId: 9201, horseId: 9101, resultsAt: at(4) },
  ],
};

/** Do the named tasks for a player through the real recorder. */
async function doTasks(userId, names) {
  for (const name of names) {
    for (const event of taskEvents[name](userId)) {
      const { userId: eventUser, ...rest } = event;
      const result = await record(eventUser, rest);
      expect(result.recorded).toBe(true);
    }
  }
}

const inventoryOf = async userId =>
  (await prisma.user.findUnique({ where: { id: userId }, select: { settings: true } })).settings?.inventory ?? [];
const claimRows = userId => prisma.weeklyRewardClaim.findMany({ where: { userId } });

async function expectRefused(promise, code) {
  const error = await promise.then(
    () => null,
    caught => caught,
  );
  expect(error).toBeInstanceOf(WeeklyRewardRefusedError);
  expect(error.code).toBe(code);
}

beforeAll(async () => {
  await removeLeftoverWeeklyFixtures(prisma, themeMonthKey);
  const theme = await prisma.seasonalTheme.create({
    data: { monthKey: themeMonthKey, name: 'Midsummer Parade', status: 'published', publishedAt: new Date() },
  });
  themeId = theme.id;
  cleanup.add(() => removeWeeklyFixtures(prisma, { setIds, themeMonthKey }), 'weeklyFixtures');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  setOne = await makeWeeklySet(prisma, {
    weekKey: weekOne,
    themeId,
    unlockCount: 4,
    rewardItemId,
    entries: [
      ['groomDays', 2],
      ['trainHorse', 1],
      ['enterShows', 2],
      ['shoeHorse', 1],
      ['topThreeFinish', 1],
    ],
  });
  setIds.push(setOne.id);
}, 60000);

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await prisma.$disconnect();
  }
}, 60000);

describe('weekly reward claim (Equoria-m1wpx slice 3)', () => {
  it('grants the week’s tack once at four of five tasks, with originRef = the claim id', async () => {
    const player = await makeUser('four');
    await doTasks(player.id, ['groomDays', 'trainHorse', 'shoeHorse', 'enterShows']);

    const result = await claimWeeklyReward({ userId: player.id, weekKey: weekOne });
    expect(result.alreadyClaimed).toBe(false);

    const claims = await claimRows(player.id);
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({
      id: result.claimId,
      setId: setOne.id,
      rewardItemId,
    });

    const inventory = await inventoryOf(player.id);
    expect(inventory).toHaveLength(1);
    expect(inventory[0]).toMatchObject({
      id: claims[0].inventoryRecordId,
      itemId: rewardItemId,
      name: 'Snowflake Parade Tack',
      quantity: 1,
      origin: 'weeklyReward',
      originRef: claims[0].id,
      equippedToHorseId: null,
    });

    // The recorder's cache row is written by the claim when two actions committed apart.
    const completions = await prisma.weeklyTaskCompletion.findMany({
      where: { userId: player.id, setId: setOne.id },
    });
    expect(completions).toHaveLength(1);

    // The player-facing answer carries authored labels and the piece's name, no code names.
    expect(result.week.claimed).toBe(true);
    expect(result.week.reward.name).toBe('Snowflake Parade Tack');
    expect(result.week.tasks.map(task => task.label)).toEqual(
      expect.arrayContaining(['Groom your horses on 2 different days']),
    );
    expect(JSON.stringify(result.week)).not.toMatch(/groomDays|trainHorse|snowflake-parade-tack/);
  });

  it('refuses at three of five and grants nothing', async () => {
    const player = await makeUser('three');
    await doTasks(player.id, ['groomDays', 'trainHorse', 'shoeHorse']);
    await expectRefused(claimWeeklyReward({ userId: player.id, weekKey: weekOne }), 'notUnlocked');
    expect(await claimRows(player.id)).toHaveLength(0);
    expect(await inventoryOf(player.id)).toHaveLength(0);
  });

  it('does not count another player’s tasks', async () => {
    const busy = await makeUser('busy');
    const idle = await makeUser('idle');
    await doTasks(busy.id, ['groomDays', 'trainHorse', 'shoeHorse', 'enterShows']);
    await expectRefused(claimWeeklyReward({ userId: idle.id, weekKey: weekOne }), 'notUnlocked');
  });

  it('accepts a fifth-task route: any four of the five earn it', async () => {
    const player = await makeUser('anyFour');
    await doTasks(player.id, ['trainHorse', 'shoeHorse', 'enterShows', 'topThreeFinish']);
    const result = await claimWeeklyReward({ userId: player.id, weekKey: weekOne });
    expect(result.alreadyClaimed).toBe(false);
    expect(await inventoryOf(player.id)).toHaveLength(1);
  });

  it('refuses after the claim deadline and grants nothing', async () => {
    const lateSet = await makeWeeklySet(prisma, {
      weekKey: weekTwo,
      themeId,
      unlockCount: 1,
      rewardItemId,
      claimClosesAt: new Date(Date.now() - 60_000),
      entries: [['trainHorse', 1]],
    });
    setIds.push(lateSet.id);
    const player = await makeUser('late');
    const result = await record(player.id, { kind: 'trainHorse', horseId: 9102, at: at(9) });
    expect(result).toMatchObject({ recorded: true, unlocked: true });

    await expectRefused(claimWeeklyReward({ userId: player.id, weekKey: weekTwo }), 'closed');
    expect(await claimRows(player.id)).toHaveLength(0);
    expect(await inventoryOf(player.id)).toHaveLength(0);

    // The same week, one minute before its deadline, is claimable.
    const early = await claimWeeklyReward({
      userId: player.id,
      weekKey: weekTwo,
      now: new Date(lateSet.claimClosesAt.getTime() - 60_000),
    });
    expect(early.alreadyClaimed).toBe(false);
  });

  it('refuses a week that has no published tasks', async () => {
    const player = await makeUser('noWeek');
    await expectRefused(claimWeeklyReward({ userId: player.id, weekKey: '2099-06-22' }), 'noWeek');
    await expectRefused(claimWeeklyReward({ userId: player.id, weekKey: 'not-a-week' }), 'noWeek');
  });

  it('a second claim returns the first and grants nothing more', async () => {
    const player = await makeUser('retry');
    await doTasks(player.id, ['groomDays', 'trainHorse', 'shoeHorse', 'enterShows']);
    const first = await claimWeeklyReward({ userId: player.id, weekKey: weekOne });
    const second = await claimWeeklyReward({ userId: player.id, weekKey: weekOne });
    expect(second).toMatchObject({ alreadyClaimed: true, claimId: first.claimId });
    expect(await claimRows(player.id)).toHaveLength(1);
    expect(await inventoryOf(player.id)).toHaveLength(1);
  });

  it('a retry after the deadline still answers with the original claim', async () => {
    const player = await makeUser('retryLate');
    await doTasks(player.id, ['groomDays', 'trainHorse', 'shoeHorse', 'enterShows']);
    const first = await claimWeeklyReward({ userId: player.id, weekKey: weekOne });
    const later = await claimWeeklyReward({
      userId: player.id,
      weekKey: weekOne,
      now: new Date(setOne.claimClosesAt.getTime() + 60_000),
    });
    expect(later).toMatchObject({ alreadyClaimed: true, claimId: first.claimId });
  });

  it('a concurrent double claim grants once', async () => {
    const player = await makeUser('race');
    await doTasks(player.id, ['groomDays', 'trainHorse', 'shoeHorse', 'enterShows']);
    const results = await Promise.all(
      Array.from({ length: 4 }, () => claimWeeklyReward({ userId: player.id, weekKey: weekOne })),
    );
    expect(results.filter(result => !result.alreadyClaimed)).toHaveLength(1);
    expect(new Set(results.map(result => result.claimId)).size).toBe(1);
    expect(await claimRows(player.id)).toHaveLength(1);
    const inventory = await inventoryOf(player.id);
    expect(inventory).toHaveLength(1);
    expect(inventory[0].originRef).toBe(results[0].claimId);
  });

  it('claims queue behind the player\u2019s User row lock, so the second one finds the first', async () => {
    const player = await makeUser('lockBarrier');
    await doTasks(player.id, ['groomDays', 'trainHorse', 'shoeHorse', 'enterShows']);

    // The pool is small, so the holder polls for its own waiters (fresh pg_stat snapshot
    // each time) instead of a fourth connection doing it.
    let holderPid = null;
    let blockedAtRelease = 0;
    let settledAtRelease = true;
    let settled = false;
    let claims = [];
    const holder = prisma.$transaction(
      async tx => {
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${player.id} FOR NO KEY UPDATE`;
        [{ pid: holderPid }] = await tx.$queryRaw`SELECT pg_backend_pid() AS pid`;
        // Two claims for the same player queue behind the holder; the second must find
        // the first's committed claim when its turn comes, never collide with it half-way.
        claims = [0, 1].map(() =>
          claimWeeklyReward({ userId: player.id, weekKey: weekOne }).finally(() => {
            settled = true;
          }),
        );
        for (let attempt = 0; attempt < 200 && blockedAtRelease === 0; attempt += 1) {
          await tx.$queryRaw`SELECT pg_stat_clear_snapshot()::text AS cleared`;
          [{ blocked: blockedAtRelease }] = await tx.$queryRaw`
            SELECT count(*)::int AS blocked FROM pg_stat_activity
            WHERE ${holderPid}::int = ANY(pg_blocking_pids(pid))`;
          if (blockedAtRelease === 0) {
            await new Promise(resolve => setTimeout(resolve, 25));
          }
        }
        // Give the second claim time to reach its own wait before the holder lets go.
        await new Promise(resolve => setTimeout(resolve, 300));
        settledAtRelease = settled;
      },
      { timeout: 20000, maxWait: 20000 },
    );
    await holder;
    expect(blockedAtRelease).toBeGreaterThan(0);
    expect(settledAtRelease).toBe(false);

    const results = await Promise.all(claims);
    expect(results.filter(result => !result.alreadyClaimed)).toHaveLength(1);
    expect(new Set(results.map(result => result.claimId)).size).toBe(1);
    expect(await claimRows(player.id)).toHaveLength(1);
    expect(await inventoryOf(player.id)).toHaveLength(1);
  });

  it('a claim keeps the player’s other inventory and settings', async () => {
    const player = await makeUser('keeps');
    const existing = {
      id: 'shop-existing-all-purpose-saddle',
      itemId: 'all-purpose-saddle',
      category: 'saddle',
      name: 'All Purpose Saddle',
      quantity: 1,
      origin: 'shop',
      equippedToHorseId: null,
      equippedToHorseName: null,
    };
    await prisma.user.update({
      where: { id: player.id },
      data: { settings: { inventory: [existing], lastWeeklyClaimDate: '2099-05-31' } },
    });
    await doTasks(player.id, ['groomDays', 'trainHorse', 'shoeHorse', 'enterShows']);
    await claimWeeklyReward({ userId: player.id, weekKey: weekOne });
    const stored = (await prisma.user.findUnique({ where: { id: player.id }, select: { settings: true } })).settings;
    expect(stored.lastWeeklyClaimDate).toBe('2099-05-31');
    expect(stored.inventory).toHaveLength(2);
    expect(stored.inventory[0]).toEqual(existing);
  });

  it('a reward that is not a tack piece rolls the whole claim back', async () => {
    const brokenSet = await makeWeeklySet(prisma, {
      weekKey: '2099-06-15',
      themeId,
      unlockCount: 1,
      rewardItemId: 'notARealTackPiece',
      entries: [['trainHorse', 1]],
    });
    setIds.push(brokenSet.id);
    const player = await makeUser('broken');
    await record(player.id, { kind: 'trainHorse', horseId: 9103, at: at(16) });
    await expect(claimWeeklyReward({ userId: player.id, weekKey: '2099-06-15' })).rejects.toThrow();
    expect(await claimRows(player.id)).toHaveLength(0);
    expect(await inventoryOf(player.id)).toHaveLength(0);
  });

  it('the view shows authored labels, progress, the reward and whether it is claimed', async () => {
    const player = await makeUser('view');
    await doTasks(player.id, ['groomDays', 'trainHorse']);
    const before = await getWeeklyRewardView({ userId: player.id, weekKey: weekOne });
    expect(before).toMatchObject({
      weekKey: weekOne,
      themeName: 'Midsummer Parade',
      doneCount: 2,
      unlockCount: 4,
      unlocked: false,
      claimed: false,
      claimOpen: true,
      reward: { name: 'Snowflake Parade Tack' },
    });
    expect(before.tasks).toHaveLength(5);
    expect(before.tasks.every(task => typeof task.label === 'string' && task.label.length > 0)).toBe(true);
    expect(JSON.stringify(before)).not.toMatch(/groomDays|trainHorse|enterShows|snowflake-parade-tack/);
    expect(await getWeeklyRewardView({ userId: player.id, weekKey: '2099-06-22' })).toBeNull();
  });

  it('a killed fixture player with a real claim is purged by the seam and can then be deleted', async () => {
    const killed = await makeUser('killed');
    const bystander = await makeUser('bystander');
    for (const player of [killed, bystander]) {
      await doTasks(player.id, ['groomDays', 'trainHorse', 'shoeHorse', 'enterShows']);
      await claimWeeklyReward({ userId: player.id, weekKey: weekOne });
    }
    const killedClaims = await claimRows(killed.id);
    expect(killedClaims).toHaveLength(1);
    // The seam's guard assumes a claim's grant names the raw claim id; the real claim does.
    expect((await inventoryOf(killed.id))[0].originRef).toBe(killedClaims[0].id);

    // A real user delete is blocked while the weekly rows exist (the Restrict FKs).
    let blocked = false;
    try {
      await prisma.user.delete({ where: { id: killed.id } });
    } catch {
      blocked = true;
    }
    expect(blocked).toBe(true);

    const purged = await prisma.$transaction(tx => purgeFixtureWeeklyTasksTx(tx, { userIds: [killed.id] }));
    expect(purged.claimIds).toEqual([killedClaims[0].id]);
    await prisma.user.delete({ where: { id: killed.id } });

    expect(await claimRows(killed.id)).toHaveLength(0);
    expect(await claimRows(bystander.id)).toHaveLength(1);
    expect(await inventoryOf(bystander.id)).toHaveLength(1);
  });
});
