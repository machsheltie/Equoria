/**
 * A part payment after an outage time-back keeps the time the time-back gave (Equoria-83sgo).
 *
 * A time-back moves a groom's unpaid mark on by the weeks it gives back; the pay rows stay where
 * they are. Paying this week alone leaves the older week owed, and the mark must stay where the
 * time-back put it: the groom leaves on the Sunday the time-back allows, not a week early.
 *
 * Real DB, the real Pay Groom route, the real time-back with the Owner's real fresh codes, the
 * real week-end settlement. No mocks.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs restoreHold, undoTimeBack, setJobHold
 * and applyTimeBack over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';

import prisma from '../../../packages/database/prismaClient.mjs';
import { sameGameClockDaysLater } from '../../utils/gameTime.mjs';
import {
  createUserFactory,
  startEmailCapture,
  stopEmailCapture,
} from '../../modules/staff/__tests__/helpers/staffFixtures.mjs';
import {
  actionCodesFor,
  easternWall,
  restoreHold,
  snapshotHold,
  toMinute,
} from '../../modules/staff/__tests__/helpers/timeBackFixtures.mjs';
import { setJobHold } from '../../modules/staff/services/jobHoldService.mjs';
import { checkFreshCode, requestFreshCode } from '../../modules/staff/services/staffFreshCodeService.mjs';
import { applyTimeBack, undoTimeBack } from '../../modules/staff/services/timeBackService.mjs';
import {
  createGroomPayFixtures,
  dayOf,
  ended,
  groomRow,
  job,
  keyOf,
  markOf,
  mayWork,
  missedWeeks,
  moneyOf,
  pay,
  payRows,
  setMoney,
  thisWeek,
  weekPrice,
  weeksAgo,
} from '../../modules/grooms/__tests__/helpers/groomPayFixtures.mjs';

const { makeUser, createdUserIds } = createUserFactory('sttbpart');
const { cleanup, makePlayer, makeGroom } = createGroomPayFixtures('TestFixture-gPartPay');
let holdBefore;
let owner;

beforeAll(async () => {
  holdBefore = await snapshotHold();
  const scope = { in: createdUserIds };
  cleanup.add(() => restoreHold(holdBefore), 'job hold');
  cleanup.add(async () => {
    const applied = await prisma.timeBack.findMany({
      where: { appliedById: scope },
      select: { id: true },
    });
    const ids = { in: applied.map(row => row.id) };
    await prisma.timeBackChange.deleteMany({ where: { timeBackId: ids } });
    await prisma.timeBack.deleteMany({ where: { id: ids } });
  }, 'time-backs');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope } }), 'codes');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope } }), 'owners');
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

beforeEach(async () => {
  startEmailCapture();
  owner = await makeUser('owner');
  await prisma.gameControl.deleteMany({ where: { id: 1 } });
  await setJobHold({ actor: owner, held: true, reason: 'Outage test' });
});

// No case leaves its time-back applied, passed or failed.
afterEach(async () => {
  const open = await prisma.timeBack.findMany({
    where: { appliedById: { in: createdUserIds }, reversedAt: null },
    select: { id: true },
  });
  for (const { id } of open) {
    await undo(id);
  }
  stopEmailCapture();
}, 60_000);

async function ownerProof(purpose) {
  await requestFreshCode(owner, purpose);
  return checkFreshCode(owner, purpose, actionCodesFor(owner.email).at(-1));
}
const undo = async timeBackId => undoTimeBack({ actor: owner, timeBackId, proof: await ownerProof('timeBackUndo') });

/** Two whole game weeks of outage, ending this minute, given back. */
async function giveTwoWeeksBack() {
  const end = toMinute(Date.now());
  const input = { start: easternWall(sameGameClockDaysLater(end, -14)), end: easternWall(end) };
  return applyTimeBack({ actor: owner, input, proof: await ownerProof('timeBackApply') });
}

const nextWeekStart = () => weeksAgo(-1);
/** The Sunday job that settles the pay week starting `weekStart`: it runs on the day after it. */
const settle = (player, weeksAhead) => job(player, dayOf(weeksAgo(-(weeksAhead + 1)), 0));

/** A groom unpaid for the week that just ended, given two weeks back, then paid for this week only. */
async function partPaidAfterTimeBack() {
  const player = await makePlayer();
  const groom = await makeGroom(player);
  await missedWeeks(player, groom, ended());
  const timeBack = await giveTwoWeeksBack();
  expect(await markOf(groom)).toBe(keyOf(nextWeekStart()));
  await setMoney(player, weekPrice);
  expect((await pay(player, groom)).status).toBe(200);
  expect(await moneyOf(player)).toBe(0);
  return { player, groom, timeBack };
}

describe('a part payment after a time-back', () => {
  it('keeps the mark the time-back moved, and the older week stays owed', async () => {
    const { player, groom, timeBack } = await partPaidAfterTimeBack();

    expect(await markOf(groom)).toBe(keyOf(nextWeekStart()));
    expect(await mayWork(groom)).toBe(false);
    expect(await payRows(player)).toEqual([
      ['missedInsufficientFunds', keyOf(ended())],
      ['paid', keyOf(thisWeek())],
    ]);

    // Undo puts the mark back where it was, because the payment left it alone.
    await undo(timeBack.id);
    expect(await markOf(groom)).toBe(keyOf(ended()));
  }, 60_000);

  it('the groom stays through next week unpaid and leaves after the week after it', async () => {
    const { player, groom } = await partPaidAfterTimeBack();

    await settle(player, 1);
    expect((await groomRow(groom)).userId).toBe(player.id);
    expect(await markOf(groom)).toBe(keyOf(nextWeekStart()));

    await settle(player, 2);
    expect((await groomRow(groom)).userId).toBeNull();
    expect(await moneyOf(player)).toBe(0);
  }, 60_000);

  it('paying everything still clears the mark', async () => {
    const { player, groom } = await partPaidAfterTimeBack();

    await setMoney(player, 2 * weekPrice);
    expect((await pay(player, groom)).status).toBe(200);

    expect(await moneyOf(player)).toBe(weekPrice);
    expect(await markOf(groom)).toBeNull();
    expect(await mayWork(groom)).toBe(true);
  }, 60_000);
});

describe('a part payment with no time-back', () => {
  it('keeps the mark on the oldest week still owed', async () => {
    const player = await makePlayer(weekPrice);
    const groom = await makeGroom(player);
    await missedWeeks(player, groom, weeksAgo(2), ended());

    expect((await pay(player, groom)).status).toBe(200);

    expect(await moneyOf(player)).toBe(0);
    expect(await markOf(groom)).toBe(keyOf(weeksAgo(2)));
    expect(await mayWork(groom)).toBe(false);
  }, 60_000);
});
