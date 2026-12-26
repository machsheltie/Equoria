/**
 * The last day to pay an unpaid groom or rider still holds after an outage time-back (owner ruling
 * Q-DESK-1156 A, Equoria-y4oni).
 *
 * A time-back moves the unpaid mark on by the whole weeks it gives back, so the mark can lie in a
 * pay week that has not begun. They leave only when a week after the marked one ends unpaid, and
 * the day the Staff page names must be the last day before that, not an earlier one.
 *
 * Real DB, the real pay routes, the real time-back with the Owner's real fresh codes, the real
 * week-end settlement. No mocks. The weeks to come are settled by giving the job their Sunday.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs restoreHold, undoTimeBack, setJobHold
 * and applyTimeBack over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';

import prisma from '../../../packages/database/prismaClient.mjs';
import { gameDateKey, gameDayIndex, sameGameClockDaysLater, startOfGameDayIndex } from '../../utils/gameTime.mjs';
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
import * as groomPay from '../../modules/grooms/__tests__/helpers/groomPayFixtures.mjs';
import { getGroomPayStatus } from '../../modules/grooms/services/groomPlayerPayService.mjs';
import * as riderPay from '../../modules/riders/__tests__/helpers/riderPayFixtures.mjs';
import { getRiderPayStatus, settleEndedRiderPayWeek } from '../../modules/riders/services/riderPlayerPayService.mjs';

const { dayOf, ended, setMoney, weeksAgo } = groomPay;
const { makeUser, createdUserIds } = createUserFactory('sttblast');
const groomSide = groomPay.createGroomPayFixtures('TestFixture-lastDayBackG');
const riderSide = riderPay.createRiderPayFixtures('TestFixture-lastDayBackR');
let holdBefore;
let owner;

beforeAll(async () => {
  holdBefore = await snapshotHold();
  const { cleanup } = groomSide;
  const scope = { in: createdUserIds };
  cleanup.add(() => restoreHold(holdBefore), 'job hold');
  cleanup.add(async () => {
    const applied = await prisma.timeBack.findMany({ where: { appliedById: scope }, select: { id: true } });
    const ids = { in: applied.map(row => row.id) };
    await prisma.timeBackChange.deleteMany({ where: { timeBackId: ids } });
    await prisma.timeBack.deleteMany({ where: { id: ids } });
  }, 'time-backs');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope } }), 'codes');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope } }), 'owners');
}, 60_000);

afterAll(async () => {
  await riderSide.cleanup.run();
  await groomSide.cleanup.run();
}, 60_000);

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

/**
 * `weeks` whole game weeks of outage given back. It began at least two weeks ago, so before the
 * week that ended last Sunday: only a mark set after the outage began moves.
 */
async function giveBack(weeks) {
  const now = toMinute(Date.now());
  const start = sameGameClockDaysLater(now, -7 * Math.max(weeks, 2));
  const input = { start: easternWall(start), end: easternWall(sameGameClockDaysLater(start, 7 * weeks)) };
  return applyTimeBack({ actor: owner, input, proof: await ownerProof('timeBackApply') });
}

const kinds = {
  groom: {
    make: groomSide.makeGroom,
    missedWeek: groomPay.missedWeeks,
    row: groomPay.groomRow,
    payLine: groomPay.payLine,
    pay: groomPay.pay,
    weekPrice: groomPay.weekPrice,
    settle: groomPay.job,
    lineAt: async (player, groom, now) =>
      (await getGroomPayStatus(player.id, now)).grooms.find(line => line.groomId === groom.id),
  },
  rider: {
    make: riderSide.makeRider,
    missedWeek: riderPay.missedWeek,
    row: riderPay.riderRow,
    payLine: riderPay.payLine,
    pay: riderPay.pay,
    weekPrice: riderPay.weekPrice,
    settle: (player, now) => settleEndedRiderPayWeek(now, { userId: player.id }),
    lineAt: async (player, rider, now) =>
      (await getRiderPayStatus(player.id, now)).riders.find(line => line.riderId === rider.id),
  },
};

/** The Saturday ending the pay week `ahead` weeks after this one. */
const saturday = ahead => gameDateKey(startOfGameDayIndex(gameDayIndex(weeksAgo(-ahead)) + 6));

describe.each(Object.keys(kinds))('an unpaid %s given time back', name => {
  const kind = kinds[name];

  /** Told on Sunday that last week went unpaid. */
  async function unpaid() {
    const player = await groomSide.makePlayer();
    const staff = await kind.make(player);
    await kind.missedWeek(player, staff, ended());
    expect((await kind.payLine(player, staff)).lastDayToPay).toBe(saturday(0));
    return [player, staff];
  }

  /** Nobody pays from here on: the named day stays the same each week, and is the last one. */
  async function expectLeavesRightAfter(player, staff, weeks) {
    for (let ahead = 1; ahead <= weeks; ahead++) {
      await kind.settle(player, dayOf(weeksAgo(-ahead), 0));
      expect((await kind.row(staff)).userId).toBe(player.id);
      expect((await kind.lineAt(player, staff, dayOf(weeksAgo(-ahead), 3))).lastDayToPay).toBe(saturday(weeks));
    }
    await kind.settle(player, dayOf(weeksAgo(-(weeks + 1)), 0));
    expect((await kind.row(staff)).userId).toBeNull();
  }

  it.each([1, 2, 3])(
    '%i week(s): the page names the last day before they leave',
    async weeks => {
      const [player, staff] = await unpaid();
      const timeBack = await giveBack(weeks);
      expect((await kind.row(staff)).feeUnpaidSince).toEqual(weeksAgo(1 - weeks));

      expect((await kind.payLine(player, staff)).lastDayToPay).toBe(saturday(weeks));

      // Undone: the page had named that day, so it holds.
      await undo(timeBack.id);
      expect((await kind.payLine(player, staff)).lastDayToPay).toBe(saturday(weeks));
      await giveBack(weeks);
      await expectLeavesRightAfter(player, staff, weeks);
    },
    60_000,
  );

  it('two weeks, then coins for one week only: the same last day', async () => {
    const [player, staff] = await unpaid();
    await giveBack(2);
    await setMoney(player, kind.weekPrice);
    const paid = await kind.pay(player, staff);
    // Pay Rider takes the owed week too or nothing; Pay Groom takes this week alone.
    expect(paid.status).toBe(name === 'groom' ? 200 : 400);

    expect((await kind.payLine(player, staff)).lastDayToPay).toBe(saturday(2));
    await expectLeavesRightAfter(player, staff, 2);
  }, 60_000);
});
