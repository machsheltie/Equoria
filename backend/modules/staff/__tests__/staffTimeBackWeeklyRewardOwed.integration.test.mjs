/**
 * Outage time-back and the weekly reward owed (Equoria-m1wpx slice 4, owner ruling
 * Q-DESK-581 A) - real HTTP, real DB, the Owner's real fresh codes, the real weekly claim route.
 * Nothing is mocked.
 *
 * The ruling: for each week the outage covered completely, every account that existed
 * before that week ended and had not claimed it is owed that week's reward once. A week the
 * outage covered only in part owes nothing. Undo removes the owed rows that are still
 * unclaimed; a claimed owed reward stands. An owed reward is claimed through the ordinary
 * claim path, exactly once, with no invented progress and no deadline.
 *
 * Window: Sunday 1 February 12:00 to Wednesday 18 February 12:00 2026 Eastern. The Monday
 * weeks of 2 and 9 February lie wholly inside it; the weeks of 26 January and 16 February
 * are covered only in part. Apply moves every matching row in the shared database, so the
 * suite always undoes what it applied.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import {
  makeWeeklySet,
  removeLeftoverWeeklyFixtures,
  removeWeeklyFixtures,
} from '../../../__tests__/helpers/weeklyTaskFixtures.mjs';
import { checkFreshCode, requestFreshCode } from '../services/staffFreshCodeService.mjs';
import { previewTimeBack, undoTimeBack } from '../services/timeBackService.mjs';
import {
  checkIn,
  createUserFactory,
  get,
  post,
  staffApi,
  startEmailCapture,
  stopEmailCapture,
} from './helpers/staffFixtures.mjs';
import { actionCodesFor, freshCode, restoreHold, snapshotHold } from './helpers/timeBackFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sttbowed');
const themeMonthKey = '2026-02';
const window = { start: '2026-02-01T12:00', end: '2026-02-18T12:00' };
const owedKey = 'WeeklyRewardOwed.rows';
const rewardItemId = 'dressage-saddle';
const [startedWeek, firstWeek, secondWeek, endingWeek] = ['2026-01-26', '2026-02-02', '2026-02-09', '2026-02-16'];
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;

let holdBefore;
let owner;
let device;
let applied;
const sets = {};
const setIds = [];
const players = {};

const oldAccount = { createdAt: new Date('2026-01-05T12:00:00Z') };
const owedRows = userId => prisma.weeklyRewardOwed.findMany({ where: { userId }, orderBy: { setId: 'asc' } });
const weeksOwed = async userId => (await owedRows(userId)).map(row => row.setId);
const inventoryOf = async userId =>
  (await prisma.user.findUnique({ where: { id: userId }, select: { settings: true } })).settings?.inventory ?? [];

const weeklyApi = '/api/v1/weekly-tasks';
const viewOf = (user, weekKey) => get(`${weeklyApi}?weekKey=${weekKey}`, user);
const claimOf = (user, weekKey) => post(`${weeklyApi}/claim`, user, { weekKey });

async function expectRefused(user, weekKey) {
  const res = await claimOf(user, weekKey);
  expect(res.status).toBe(409);
  expect(res.body.data.code).toBe('notUnlocked');
}

beforeAll(async () => {
  holdBefore = await snapshotHold();
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => restoreHold(holdBefore), 'job hold');
  cleanup.add(async () => {
    const ids = (await prisma.timeBack.findMany({ where: { appliedById: scope() }, select: { id: true } })).map(
      r => r.id,
    );
    await prisma.weeklyRewardClaim.deleteMany({ where: { setId: { in: setIds } } });
    await prisma.weeklyRewardOwed.deleteMany({ where: { timeBackId: { in: ids } } });
    await prisma.timeBackChange.deleteMany({ where: { timeBackId: { in: ids } } });
    await prisma.timeBack.deleteMany({ where: { id: { in: ids } } });
  }, 'time-backs');
  cleanup.add(() => removeWeeklyFixtures(prisma, { setIds, themeMonthKey }), 'weeklyFixtures');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'users');

  await prisma.gameControl.deleteMany({ where: { id: 1 } });
  await removeLeftoverWeeklyFixtures(prisma, themeMonthKey);
  const theme = await prisma.seasonalTheme.create({
    data: { monthKey: themeMonthKey, name: 'TestFixture-tb-owed', status: 'published', publishedAt: new Date() },
  });
  const entries = [['trainHorse', 1]];
  // Claim deadlines long past: an owed reward has none.
  const claimClosesAt = {
    [startedWeek]: new Date('2026-02-09T05:00:00Z'),
    [firstWeek]: new Date('2026-02-16T05:00:00Z'),
    [secondWeek]: new Date('2026-02-23T05:00:00Z'),
    [endingWeek]: new Date('2026-03-02T05:00:00Z'),
  };
  for (const weekKey of [startedWeek, firstWeek, secondWeek, endingWeek]) {
    sets[weekKey] = await makeWeeklySet(prisma, {
      weekKey,
      themeId: theme.id,
      entries,
      unlockCount: 1,
      rewardItemId,
      claimClosesAt: claimClosesAt[weekKey],
    });
    setIds.push(sets[weekKey].id);
  }

  startEmailCapture();
  owner = await makeUser('owner');
  device = await checkIn(owner);
  stopEmailCapture();

  // Long-standing accounts that never claimed either week.
  players.lost = await makeUser('user', oldAccount);
  players.lostToo = await makeUser('user', oldAccount);
  // Claimed the first week already: owed only the second.
  players.claimedFirst = await makeUser('user', oldAccount);
  await prisma.weeklyRewardClaim.create({
    data: {
      id: `claim-${players.claimedFirst.id}`,
      setId: sets[firstWeek].id,
      userId: players.claimedFirst.id,
      rewardItemId,
      inventoryRecordId: `inv-${players.claimedFirst.id}`,
    },
  });
  // Joined during the second week: existed before it ended, so owed that week only.
  players.joinedSecond = await makeUser('user', { createdAt: new Date('2026-02-12T12:00:00Z') });
  // Joined after both weeks ended: lost nothing.
  players.newcomer = await makeUser('user', { createdAt: new Date('2026-02-20T12:00:00Z') });
}, 120_000);

// Safety net: never leave a time-back applied in the shared database.
afterAll(async () => {
  const open = await prisma.timeBack.findMany({
    where: { appliedById: { in: createdUserIds }, reversedAt: null },
    select: { id: true },
  });
  if (open.length > 0) {
    startEmailCapture();
    for (const { id } of open) {
      await requestFreshCode(owner, 'timeBackUndo');
      const proof = await checkFreshCode(owner, 'timeBackUndo', actionCodesFor(owner.email).at(-1));
      await undoTimeBack({ actor: owner, timeBackId: id, proof });
    }
    stopEmailCapture();
  }
  await cleanup.run();
}, 120_000);

beforeEach(() => startEmailCapture());
afterEach(() => {
  stopEmailCapture();
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

describe('An outage and the weekly reward owed', () => {
  it('owes nothing before the time-back is applied, and the preview counts what apply will owe', async () => {
    expect(await weeksOwed(players.lost.id)).toEqual([]);
    const preview = await previewTimeBack(window);
    // At least the four fixture rows: two for each long-standing account that lost both
    // weeks, one for the account that had claimed the first, one for the one that joined.
    expect(preview.fields[owedKey]).toBeGreaterThanOrEqual(6);
  }, 120_000);

  it('owes each eligible account one reward for each fully covered week and nothing for a part-covered week', async () => {
    expect((await post(`${staffApi}/jobs/hold`, owner, {}, device)).status).toBe(200);
    const code = await freshCode(owner, device, 'timeBackApply');
    const res = await post(`${staffApi}/time-back/apply`, owner, { ...window, code }, device);
    expect(res.status).toBe(200);
    applied = res.body.data;
    expect(applied.summary.fields[owedKey]).toBeGreaterThanOrEqual(6);

    const both = [sets[firstWeek].id, sets[secondWeek].id];
    expect(await weeksOwed(players.lost.id)).toEqual(both);
    expect(await weeksOwed(players.lostToo.id)).toEqual(both);
    // Had claimed the first week: owed only the second.
    expect(await weeksOwed(players.claimedFirst.id)).toEqual([sets[secondWeek].id]);
    // Existed before the second week ended but not the first.
    expect(await weeksOwed(players.joinedSecond.id)).toEqual([sets[secondWeek].id]);
    // Joined after both weeks ended, and the Owner (created now): owed nothing.
    expect(await weeksOwed(players.newcomer.id)).toEqual([]);
    expect(await weeksOwed(owner.id)).toEqual([]);

    // The weeks the outage covered only in part owe nothing to anyone.
    const partial = [sets[startedWeek].id, sets[endingWeek].id];
    expect(await prisma.weeklyRewardOwed.count({ where: { setId: { in: partial } } })).toBe(0);

    // Every owed row names this time-back; no progress or completion is invented.
    const rows = await prisma.weeklyRewardOwed.findMany({ where: { userId: { in: createdUserIds } } });
    expect(rows).toHaveLength(6);
    expect(rows.every(row => row.timeBackId === applied.id)).toBe(true);
    expect(await prisma.weeklyTaskProgress.count({ where: { userId: { in: createdUserIds } } })).toBe(0);
    expect(await prisma.weeklyTaskCompletion.count({ where: { userId: { in: createdUserIds } } })).toBe(0);
  }, 120_000);

  it('lets the owed reward be claimed once through the claim path, past the old deadline, with the claim id as provenance', async () => {
    // Old contract (Q-DESK-581): the view said the week was owed and open (`owed: true`,
    // `claimOpen: true`). Q-DESK-661 (Equoria-k0vt8): players are never offered an owed week;
    // the nightly job grants it, so the view carries no owed flag and no open claim. The claim
    // route itself still pays an owed week once (below), which is what keeps a hand claim and
    // the job from ever paying one week twice.
    const owedView = await viewOf(players.lost, firstWeek);
    expect(owedView.status).toBe(200);
    expect(owedView.body.data.week).toMatchObject({
      claimed: false,
      claimOpen: false,
      unlocked: false,
      doneCount: 0,
    });
    expect(owedView.body.data.week).not.toHaveProperty('owed');
    const lateView = await viewOf(players.newcomer, firstWeek);
    expect(lateView.body.data.week).toMatchObject({ claimOpen: false });

    const first = await claimOf(players.lost, firstWeek);
    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject({
      alreadyClaimed: false,
      week: { reward: { name: 'Dressage Saddle' } },
    });

    const claims = await prisma.weeklyRewardClaim.findMany({ where: { userId: players.lost.id } });
    expect(claims).toHaveLength(1);
    const owed = (await owedRows(players.lost.id)).find(row => row.setId === sets[firstWeek].id);
    expect(claims[0]).toMatchObject({ setId: sets[firstWeek].id, owedRewardId: owed.id });

    const inventory = await inventoryOf(players.lost.id);
    expect(inventory).toHaveLength(1);
    expect(inventory[0]).toMatchObject({ itemId: rewardItemId, origin: 'weeklyReward', originRef: claims[0].id });

    // A retry grants nothing twice, and the owed row is claimed only once.
    const again = await claimOf(players.lost, firstWeek);
    expect(again.body.data.alreadyClaimed).toBe(true);
    expect(await inventoryOf(players.lost.id)).toHaveLength(1);
    expect(await prisma.weeklyRewardClaim.count({ where: { owedRewardId: owed.id } })).toBe(1);
  }, 120_000);

  it('grants an owed reward once when two claims race', async () => {
    const results = await Promise.all([claimOf(players.lostToo, secondWeek), claimOf(players.lostToo, secondWeek)]);
    expect(results.map(res => res.status)).toEqual([200, 200]);
    expect(results.filter(res => !res.body.data.alreadyClaimed)).toHaveLength(1);
    expect(await inventoryOf(players.lostToo.id)).toHaveLength(1);
    expect(await prisma.weeklyRewardClaim.count({ where: { userId: players.lostToo.id } })).toBe(1);
  }, 120_000);

  it('still refuses a week that is neither earned nor owed', async () => {
    // Joined too late to be owed the first week.
    await expectRefused(players.joinedSecond, firstWeek);
    // A week the outage covered only in part owes nothing.
    await expectRefused(players.lost, startedWeek);
    await expectRefused(players.newcomer, secondWeek);
    expect(await inventoryOf(players.newcomer.id)).toHaveLength(0);
  }, 120_000);

  it('refuses to delete an owed row that was claimed', async () => {
    const claimed = (await owedRows(players.lost.id)).find(row => row.setId === sets[firstWeek].id);
    let refused = false;
    try {
      await prisma.weeklyRewardOwed.delete({ where: { id: claimed.id } });
    } catch {
      refused = true;
    }
    expect(refused).toBe(true);
    expect(await prisma.weeklyRewardOwed.count({ where: { id: claimed.id } })).toBe(1);
  }, 120_000);

  it('undo removes the unclaimed owed rows and leaves the claimed ones standing', async () => {
    expect(applied?.id).toBeDefined();
    const res = await post(
      `${staffApi}/time-back/${applied.id}/undo`,
      owner,
      { code: await freshCode(owner, device, 'timeBackUndo') },
      device,
    );
    expect(res.status).toBe(200);
    const summary = res.body.data.reverseSummary;
    expect(summary.restored[owedKey]).toBeGreaterThanOrEqual(4);
    // Two claimed owed rows (lost: first week, lostToo: second week) stand.
    expect(summary.skipped[owedKey]).toBeGreaterThanOrEqual(2);

    const left = await prisma.weeklyRewardOwed.findMany({ where: { userId: { in: createdUserIds } } });
    expect(left.map(row => [row.userId, row.setId]).sort()).toEqual(
      [
        [players.lost.id, sets[firstWeek].id],
        [players.lostToo.id, sets[secondWeek].id],
      ].sort(),
    );
    expect(await weeksOwed(players.claimedFirst.id)).toEqual([]);
    expect(await weeksOwed(players.joinedSecond.id)).toEqual([]);
    // The rewards already paid stay paid.
    expect(await inventoryOf(players.lost.id)).toHaveLength(1);
    expect(await inventoryOf(players.lostToo.id)).toHaveLength(1);
  }, 120_000);
});
