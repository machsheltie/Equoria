/**
 * A week an outage time-back covers is not owed (Equoria-xylza): not by letting a groom or rider
 * go, not by hiring them back, not by the owner's re-run of a failed week-end settlement. Any
 * other missed week is still owed by the same player (Q-DESK-1049 A).
 *
 * Real DB, real let go / hire / pay-status routes and the real payroll replays. The routes run in
 * the real current week, so the week in question is the one that ended last Sunday.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): a time-back row reaches every player's staff.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';

import prisma from '../../packages/database/prismaClient.mjs';
import * as groomPay from '../modules/grooms/__tests__/helpers/groomPayFixtures.mjs';
import { letGroomGoTx } from '../modules/grooms/services/groomLetGoPay.mjs';
import { replayGroomPayrollTx } from '../modules/grooms/services/groomPayrollReplay.mjs';
import * as riderPay from '../modules/riders/__tests__/helpers/riderPayFixtures.mjs';
import { replayRiderPayrollTx } from '../modules/riders/services/riderPayrollReplay.mjs';
import { letRiderGoTx } from '../modules/riders/services/riderUnpaidService.mjs';

const { dayOf, ended, keyOf, thisWeek, weeksAgo } = groomPay;
const groomFixtures = groomPay.createGroomPayFixtures('TestFixture-timeBackLetGoG');
const riderFixtures = riderPay.createRiderPayFixtures('TestFixture-timeBackLetGoR');

const timeBackIds = [];
const removeTimeBacks = () => prisma.timeBack.deleteMany({ where: { id: { in: timeBackIds } } });
afterEach(removeTimeBacks);
afterAll(async () => {
  await groomFixtures.cleanup.run();
  await riderFixtures.cleanup.run();
}, 60000);

/** The owner gives this outage back; answers with its undo. */
async function giveBack(windowStart, windowEnd) {
  const { id } = await prisma.timeBack.create({
    data: {
      windowStart,
      windowEnd,
      pauseSeconds: Math.round((windowEnd - windowStart) / 1000),
      appliedById: 'TestFixture-timeBackLetGo',
      summary: {},
    },
  });
  timeBackIds.push(id);
  return () => prisma.timeBack.update({ where: { id }, data: { reversedAt: new Date() } });
}
const giveEndedWeekBack = () => giveBack(ended(), thisWeek());

const kinds = {
  groom: {
    price: 100,
    owedStatus: 'missedInsufficientFunds',
    makePlayer: groomFixtures.makePlayer,
    make: groomFixtures.makeGroom,
    paidWeek: groomPay.paidWeek,
    missedWeek: groomPay.missedWeeks,
    letGo: groomPay.letGo,
    letGoTx: (tx, groom, player, now) => letGroomGoTx(tx, { groomId: groom.id, userId: player.id, now }),
    hire: groomPay.hire,
    replayTx: replayGroomPayrollTx,
    rows: groomPay.payRows,
    row: groomPay.groomRow,
    mayWork: (_player, groom) => groomPay.mayWork(groom),
    payLine: groomPay.payLine,
  },
  rider: {
    price: 200,
    owedStatus: 'missed',
    makePlayer: riderFixtures.makePlayer,
    make: riderFixtures.makeRider,
    paidWeek: (player, rider, week) => riderPay.payRow(player, rider, week, 'paid'),
    missedWeek: riderPay.missedWeek,
    letGo: riderPay.letGo,
    letGoTx: (tx, rider, player, now) => letRiderGoTx(tx, { riderId: rider.id, userId: player.id, now }),
    hire: riderPay.hire,
    replayTx: replayRiderPayrollTx,
    rows: riderPay.payRows,
    row: riderPay.riderRow,
    mayWork: async (player, rider) => (await riderPay.refusal(player, rider)) === null,
    payLine: riderPay.payLine,
  },
};

describe.each(Object.keys(kinds))('%s', name => {
  const kind = kinds[name];

  /** Exactly these weeks are owed to `staff`, who is on `player`'s staff; with none, can work. */
  async function expectOwed(player, staff, weeks) {
    const owedRows = (await kind.rows(player)).filter(([status]) => status === kind.owedStatus);
    expect(owedRows).toEqual(weeks.map(week => [kind.owedStatus, keyOf(week)]));
    const { userId, feeUnpaidSince } = await kind.row(staff);
    expect([userId, feeUnpaidSince]).toEqual([player.id, weeks[0] ?? null]);
    expect(await kind.mayWork(player, staff)).toBe(weeks.length === 0);
    expect((await kind.payLine(player, staff)).owed).toBe(kind.price * weeks.length);
  }
  const letGoNow = async (player, staff) => expect((await kind.letGo(player, staff)).status).toBe(200);
  const hireNow = async (player, staff) => expect((await kind.hire(player, staff)).status).toBe(201);

  /** Paid up to the ended week and let go on its Tuesday, that week unpaid. */
  async function letGoInsideEndedWeek(player) {
    const staff = await kind.make(player);
    await kind.paidWeek(player, staff, weeksAgo(2));
    await prisma.$transaction(tx => kind.letGoTx(tx, staff, player, dayOf(ended(), 2)));
    expect((await kind.row(staff)).userId).toBeNull();
    return staff;
  }

  it('let go right after a week given back, then hired back: nothing owed', async () => {
    const player = await kind.makePlayer();
    const staff = await kind.make(player);
    await giveEndedWeekBack();

    await letGoNow(player, staff);
    expect((await kind.rows(player)).filter(([, week]) => week === keyOf(ended()))).toEqual([]);
    await hireNow(player, staff);

    await expectOwed(player, staff, []);
  }, 60000);

  it.each([
    ['the outage covers the week', () => [ended(), thisWeek()]],
    [
      'the outage began that Wednesday and ended the Thursday 8 days later',
      () => [dayOf(ended(), 3), dayOf(thisWeek(), 4)],
    ],
  ])(
    'let go inside a week given back and hired back in the next: nothing owed (%s)',
    async (_label, outage) => {
      const player = await kind.makePlayer();
      const staff = await letGoInsideEndedWeek(player);
      await giveBack(...outage());

      await hireNow(player, staff);

      await expectOwed(player, staff, []);
    },
    60000,
  );

  it('an older week was missed too: only that one comes back', async () => {
    const player = await kind.makePlayer();
    const staff = await kind.make(player);
    await kind.missedWeek(player, staff, weeksAgo(2));
    await giveEndedWeekBack();

    await letGoNow(player, staff);
    await hireNow(player, staff);

    await expectOwed(player, staff, [weeksAgo(2)]);
  }, 60000);

  describe('the ended week is still owed, once', () => {
    const pauses = {
      'no time-back': async () => {},
      'a time-back shorter than a week': () => giveBack(dayOf(ended(), 1), dayOf(ended(), 6)),
      'a time-back for the week before': () => giveBack(weeksAgo(2), ended()),
    };
    it.each(Object.keys(pauses))(
      'let go after it: %s',
      async pause => {
        const player = await kind.makePlayer();
        const staff = await kind.make(player);
        await pauses[pause]();

        await letGoNow(player, staff);
        await hireNow(player, staff);

        await expectOwed(player, staff, [ended()]);
      },
      60000,
    );

    it.each(Object.keys(pauses))(
      'let go inside it: %s',
      async pause => {
        const player = await kind.makePlayer();
        const staff = await letGoInsideEndedWeek(player);
        await pauses[pause]();

        await hireNow(player, staff);

        await expectOwed(player, staff, [ended()]);
      },
      60000,
    );

    it('let go inside it, and the time-back undone before the hire', async () => {
      const player = await kind.makePlayer();
      const staff = await letGoInsideEndedWeek(player);
      const undo = await giveEndedWeekBack();
      await undo();

      await hireNow(player, staff);

      await expectOwed(player, staff, [ended()]);
    }, 60000);
  });

  it('another player who hires them owes nothing', async () => {
    const [player, other] = [await kind.makePlayer(), await kind.makePlayer()];
    const staff = await letGoInsideEndedWeek(player);
    await giveEndedWeekBack();

    await hireNow(other, staff);

    await expectOwed(other, staff, []);
  }, 60000);

  describe("the owner's re-run of a settlement that failed", () => {
    const replay = (tx, player, staff) =>
      kind.replayTx(tx, {
        staffId: staff.id,
        userId: player.id,
        source: 'weeklySettlement',
        weekStart: ended(),
      });
    /** The Test run (always rolled back) and then the Re-run; their outcomes. */
    async function testRunAndRerun(player, staff) {
      let tested;
      const rolledBack = new Error('test run: rolled back');
      await expect(
        prisma.$transaction(async tx => {
          tested = await replay(tx, player, staff);
          throw rolledBack;
        }),
      ).rejects.toBe(rolledBack);
      const rerun = await prisma.$transaction(tx => replay(tx, player, staff));
      return [tested, rerun];
    }
    const nothingToDo = { outcome: 'alreadySettled', amount: 0, afterCommit: null };

    it('the week was given back since: no debt, no mark, no notice', async () => {
      const player = await kind.makePlayer();
      const staff = await kind.make(player);
      await giveEndedWeekBack();

      expect(await testRunAndRerun(player, staff)).toEqual([nothingToDo, nothingToDo]);

      expect(await kind.rows(player)).toEqual([]);
      await expectOwed(player, staff, []);
      expect(await groomPay.notices(player)).toBe(0);
    }, 60000);

    it('the week was given back and an older one is owed: they stay, and only the older is owed', async () => {
      const player = await kind.makePlayer();
      const staff = await kind.make(player);
      await kind.missedWeek(player, staff, weeksAgo(2));
      await giveEndedWeekBack();

      expect(await testRunAndRerun(player, staff)).toEqual([nothingToDo, nothingToDo]);

      await expectOwed(player, staff, [weeksAgo(2)]);
      expect(await groomPay.notices(player)).toBe(0);
    }, 60000);

    it('no time-back: the week is owed', async () => {
      const player = await kind.makePlayer();
      const staff = await kind.make(player);

      await testRunAndRerun(player, staff);

      await expectOwed(player, staff, [ended()]);
      expect(await groomPay.notices(player)).toBe(1);
    }, 60000);
  });
});
