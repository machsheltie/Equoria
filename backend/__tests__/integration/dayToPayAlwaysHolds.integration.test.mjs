/**
 * Once the game has named a day to pay by, an unpaid groom or rider never leaves before that day
 * has ended, whatever takes them away: the Sunday settlement, the daily one, the Owner's own payday
 * or her re-run, and also after a time-back, its undo, or letting go and hiring back (owner ruling
 * Q-DESK-1156 A, Equoria-y4oni). Nor do they stay longer than it says. A day named for a debt goes
 * with it: once all of it is paid, a later unpaid week has a message and a day of its own.
 *
 * Every case is a short life of one groom or rider. After each step the page is read again and the
 * latest day it ever named is kept; the check in `act` fails when they are gone before it ended.
 *
 * Real DB, the real pay routes, settlement, payday, re-run, let go and hire, and the real time-back
 * with the Owner's fresh codes. Only the date is set: the weeks run in May and June 2026.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs setJobHold, applyTimeBack and undoTimeBack
 * over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, jest } from '@jest/globals';

import prisma from '../../../packages/database/prismaClient.mjs';
import { settleStaffPayWeeks } from '../../services/jobs/impl/staffPayWeeks.mjs';
import { gameDateKey } from '../../utils/gameTime.mjs';
import * as groomPay from '../../modules/grooms/__tests__/helpers/groomPayFixtures.mjs';
import { easternWall } from '../../modules/staff/__tests__/helpers/timeBackFixtures.mjs';
import { applyTimeBack } from '../../modules/staff/services/timeBackService.mjs';
import { atInstant } from '../helpers/atInstant.mjs';
import { createTestHorse } from '../helpers/createTestHorse.mjs';
import { createBarrierClient, holdLock } from '../helpers/rowLockBarrier.mjs';
import {
  byDatabaseClock,
  createUnpaidStaffLives,
  dayStart,
  saturday,
  sunday,
  time,
} from '../helpers/unpaidStaffLives.mjs';

const prefix = 'TestFixture-dayHolds';
const { groomSide, kinds, lifeOf, giveBack, undo, ownerWithProof, logRun } = createUnpaidStaffLives(prefix, 'sttbhold');

describe.each(Object.keys(kinds))('an unpaid %s keeps the day the page named', name => {
  it.each([1, 2, 3])(
    '%i week(s) given back, undone after the next Sunday was settled',
    async weeks => {
      const life = await lifeOf(name);
      await life.settle(sunday(1));
      expect(await life.dayAt(time(1, 2))).toBe(saturday(1));

      // Begun before the unpaid week, or the mark would not move.
      const began = -Math.max(weeks - 1, 1);
      const timeBack = await life.act(time(1, 3, 13), () => giveBack(time(began, 3, 12), time(began + weeks, 3, 12)));
      expect(await life.dayAt(time(1, 4))).toBe(saturday(1 + weeks));
      await life.settle(sunday(2));
      await life.act(time(2, 1, 9), () => undo(timeBack));

      // The daily run looks at the settled weeks again.
      await life.settle(time(2, 2, 0, 17));
      expect(await life.dayAt(time(2, 2, 12))).toBe(saturday(1 + weeks));
      await life.expectLeavesOnSunday(2 + weeks, 3);
    },
    90_000,
  );

  it('time given back and undone the same day', async () => {
    const life = await lifeOf(name);
    await life.settle(sunday(1));
    const timeBack = await life.act(time(1, 3, 13), () => giveBack(time(-1, 3, 12), time(1, 3, 12)));
    await life.act(time(1, 3, 14), () => undo(timeBack));

    expect(await life.dayAt(time(1, 3, 15))).toBe(saturday(3));
    await life.expectLeavesOnSunday(4, 2);
  }, 90_000);

  // Codex 10snx-r1, Equoria-mcazm: the mark went on two weeks, back, and then on by one only.
  it('two weeks given back and undone, then one week: still the day named first', async () => {
    const life = await lifeOf(name);
    await life.settle(sunday(1));
    const longer = await life.act(time(1, 3, 13), () => giveBack(time(-2, 3, 12), time(0, 3, 12)));
    expect(await life.dayAt(time(1, 3, 14))).toBe(saturday(3));
    await life.act(time(1, 3, 15), () => undo(longer));
    await life.act(time(1, 3, 16), () => giveBack(time(-1, 3, 12), time(0, 3, 12)));

    expect((await life.kind.row(life.staff)).feeUnpaidSince).toEqual(dayStart(1));
    expect(await life.dayAt(time(1, 3, 17))).toBe(saturday(3));
    await life.expectLeavesOnSunday(4, 2);
  }, 90_000);

  it('the furthest day was reached by a shorter step first, and all of them are undone: it holds', async () => {
    const life = await lifeOf(name);
    await life.settle(sunday(1));
    const at = minute => time(1, 3, 13, minute);
    const longer = await life.act(at(0), () => giveBack(time(-2, 3, 12), time(0, 3, 12)));
    await life.act(at(1), () => undo(longer));
    const shorter = await life.act(at(2), () => giveBack(time(-1, 3, 12), time(0, 3, 12)));
    const further = await life.act(at(3), () => giveBack(time(-4, 3, 12), time(-2, 3, 12)));
    expect(await life.dayAt(at(4))).toBe(saturday(4));
    await life.act(at(5), () => undo(further));
    await life.act(at(6), () => undo(shorter));

    expect((await life.kind.row(life.staff)).feeUnpaidSince).toEqual(dayStart(0));
    expect(await life.dayAt(at(7))).toBe(saturday(4));
    await life.expectLeavesOnSunday(5, 2);
  }, 90_000);

  // Blind review r2: rows written before a missed week was dated with its own start.
  it('the same, with the owed week dated on its Wednesday', async () => {
    const life = await lifeOf(name);
    await life.settle(sunday(1));
    await life.kind.dateRows(life.staff, time(0, 3, 9));
    const longer = await life.act(time(1, 3, 13), () => giveBack(time(-2, 3, 12), time(0, 3, 12)));
    expect(await life.dayAt(time(1, 3, 14))).toBe(saturday(3));
    await life.act(time(1, 3, 15), () => undo(longer));
    await life.act(time(1, 3, 16), () => giveBack(time(-1, 3, 12), time(0, 3, 12)));

    expect(await life.dayAt(time(1, 3, 17))).toBe(saturday(3));
    await life.expectLeavesOnSunday(4, 2);
  }, 90_000);

  const markOf = async life => (await life.kind.row(life.staff)).feeUnpaidSince;

  // Blind review r3, probe A: the day was named from where a paid debt's time-back had left the mark.
  it('time given back for a paid debt is undone round one for the present debt: its day holds', async () => {
    const life = await lifeOf(name, 1000);
    await life.settle(sunday(1));
    const first = await life.act(time(1, 3, 13), () => giveBack(time(-1, 3, 12), time(0, 3, 12)));
    const second = await life.act(time(1, 3, 14), () => giveBack(time(-2, 3, 12), time(-1, 3, 12)));
    expect(await markOf(life)).toEqual(dayStart(2));
    await life.payAll(time(1, 4, 9));

    await life.settle(sunday(2));
    await life.settle(sunday(3));
    await life.act(time(3, 1, 9), () => undo(second));
    expect(await markOf(life)).toEqual(dayStart(1));
    const present = await life.act(time(3, 1, 10), () => giveBack(time(-4, 3, 12), time(-2, 3, 12)));
    expect(await life.dayAt(time(3, 1, 11))).toBe(saturday(4));
    await life.act(time(3, 1, 12), () => undo(present));
    expect(await life.dayAt(time(3, 1, 13))).toBe(saturday(4));
    await life.act(time(3, 1, 14), () => undo(first));

    expect(await markOf(life)).toEqual(dayStart(0));
    expect(await life.dayAt(time(3, 1, 15))).toBe(saturday(4));
    await life.expectLeavesOnSunday(5, 4);
  }, 90_000);

  // Probe B.
  it('the same, then let go and hired back: the day holds', async () => {
    const life = await lifeOf(name, 1000);
    const { kind, player, staff } = life;
    await life.settle(sunday(1));
    const first = await life.act(time(1, 3, 13), () => giveBack(time(-2, 3, 12), time(0, 3, 12)));
    await life.payAll(time(1, 4, 9));
    await life.settle(sunday(2));
    await life.settle(sunday(3));
    await life.act(time(3, 1, 9), () => undo(first));
    await life.act(time(3, 1, 10), () => giveBack(time(-5, 3, 12), time(-1, 3, 12)));
    expect(await markOf(life)).toEqual(dayStart(4));
    expect(await life.dayAt(time(3, 1, 11))).toBe(saturday(5));
    await atInstant(time(3, 1, 12), async () => {
      expect((await kind.letGo(player, staff)).status).toBe(200);
      expect((await kind.hire(player, staff)).status).toBe(201);
      await kind.hiredNow(staff, player);
    });

    expect(await markOf(life)).toEqual(dayStart(2));
    expect(await life.dayAt(time(3, 1, 13))).toBe(saturday(5));
    await life.expectLeavesOnSunday(6, 4);
  }, 90_000);

  // Probe C: the hire marks them after the time-back has begun and before it moves the marks. Let go
  // before it, the owed week is on record from then; let go while it runs, only from after it began.
  it.each(['before', 'while'])(
    'let go %s time is given back, hired back with a debt while it is, then undone: the day holds',
    async letGoWhen => {
      const life = await lifeOf(name, 1000);
      const { kind, player, staff } = life;
      const horseIds = [];
      const horse = await createTestHorse(
        prisma,
        { name: `${prefix}-held`, sex: 'Mare', dateOfBirth: new Date('2020-01-01'), userId: player.id },
        horseIds,
      );
      const client = createBarrierClient();
      try {
        const letGo = async () => expect((await kind.letGo(player, staff)).status).toBe(200);
        if (letGoWhen === 'before') {
          await atInstant(time(0, 5, 9), letGo);
        }
        let id;
        await atInstant(time(1, 3, 13), async () => {
          const owner = await ownerWithProof('timeBackApply');
          const barrier = await holdLock(
            client,
            tx => tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${horse.id} FOR UPDATE`,
          );
          let applying;
          let hireBegan;
          try {
            applying = applyTimeBack({
              ...owner,
              input: { start: easternWall(time(-2, 3, 12)), end: easternWall(time(0, 3, 12)) },
            });
            await barrier.waitForQueued(1);
            [{ at: hireBegan }] = await client.$queryRaw`SELECT (clock_timestamp() AT TIME ZONE 'UTC') AS at`;
            jest.setSystemTime(time(1, 3, 13, 1));
            if (letGoWhen === 'while') {
              await letGo();
            }
            expect((await kind.hire(player, staff)).status).toBe(201);
            await kind.hiredNow(staff, player);
            await barrier.waitForQueued(1);
            jest.setSystemTime(time(1, 3, 13, 2));
          } finally {
            await barrier.release();
          }
          ({ id } = await applying);
          const { appliedAt } = await prisma.timeBack.findUnique({ where: { id } });
          if (appliedAt > byDatabaseClock.gt) {
            // Put on this test's clock, on the same side of the hire.
            const data = { appliedAt: time(1, 3, 13, appliedAt < hireBegan ? 0 : 2) };
            await prisma.timeBack.update({ where: { id }, data });
          }
        });
        expect(await markOf(life)).toEqual(dayStart(2));
        expect(await life.dayAt(time(1, 3, 14))).toBe(saturday(3));
        await life.act(time(1, 3, 15), () => undo(id));

        expect(await markOf(life)).toEqual(dayStart(0));
        expect(await life.dayAt(time(1, 3, 16))).toBe(saturday(3));
        await life.expectLeavesOnSunday(4, 2);
      } finally {
        await client.$disconnect();
        await prisma.horse.deleteMany({ where: { id: { in: horseIds } } });
      }
    },
    90_000,
  );

  it("another player's time-back, while they had them, does not move the day of the first one's debt", async () => {
    const life = await lifeOf(name, 1000);
    const { kind, player, staff } = life;
    await life.settle(sunday(1));
    await life.act(time(1, 3, 13), () => giveBack(time(-2, 3, 12), time(0, 3, 12)));
    expect(await life.dayAt(time(1, 3, 14))).toBe(saturday(3));
    const other = await groomSide.makePlayer(1000);
    await atInstant(time(1, 4, 9), async () => {
      expect((await kind.letGo(player, staff)).status).toBe(200);
      expect((await kind.hire(other, staff)).status).toBe(201);
      await kind.hiredNow(staff, other);
    });
    // The other one's debt is marked just where the time-back had put the first one's.
    await atInstant(sunday(3), () => settleStaffPayWeeks(new Date(), { userId: other.id }));
    expect(await markOf(life)).toEqual(dayStart(2));
    await atInstant(time(3, 1, 13), () => giveBack(time(-5, 3, 12), time(-3, 3, 12)));
    expect(await markOf(life)).toEqual(dayStart(4));
    await atInstant(time(3, 2, 9), async () => {
      expect((await kind.letGo(other, staff)).status).toBe(200);
      expect((await kind.hire(player, staff)).status).toBe(201);
      await kind.hiredNow(staff, player);
    });

    // The hire paid that week, so the next one is the week to pay.
    expect(await markOf(life)).toEqual(dayStart(0));
    expect(await life.dayAt(time(3, 2, 10))).toBe(saturday(4));
    await life.expectLeavesOnSunday(5, 4);
  }, 90_000);

  // Blind review r2: the new mark stood where the second time-back had begun to move the old one.
  it.each([
    ['', false],
    [', also when those are undone later', true],
  ])(
    'time given back for a debt that was then paid does not move the day of the next one%s',
    async (_, undoneLater) => {
      const life = await lifeOf(name, 1000);
      await life.settle(sunday(1));
      const first = await life.act(time(1, 3, 13), () => giveBack(time(-2, 3, 12), time(0, 3, 12)));
      const second = await life.act(time(1, 3, 14), () => giveBack(time(-3, 3, 12), time(-2, 3, 12)));
      expect(await life.dayAt(time(1, 3, 15))).toBe(saturday(4));
      await life.payAll(time(1, 4, 9));

      await life.settle(sunday(2));
      expect(await life.dayAt(time(2, 1))).toBeUndefined();
      await life.settle(sunday(3));
      expect((await life.kind.row(life.staff)).feeUnpaidSince).toEqual(dayStart(2));
      expect(await life.dayAt(time(3, 1))).toBe(saturday(3));
      if (undoneLater) {
        // The undo finds the mark where it had put it, and moves it back.
        await life.act(time(3, 1, 9), () => undo(second));
        await life.act(time(3, 1, 10), () => undo(first));
        expect((await life.kind.row(life.staff)).feeUnpaidSince).toEqual(dayStart(0));
        expect(await life.dayAt(time(3, 1, 11))).toBe(saturday(3));
      }
      await life.settle(time(3, 3, 0, 17));
      await life.expectLeavesOnSunday(4, 4);
    },
    90_000,
  );

  it('the week to pay was given back, then the time-back was undone', async () => {
    const life = await lifeOf(name);
    await life.settle(sunday(1));
    // Down all of that week, and nothing settled it before the time was given back.
    const timeBack = await life.act(time(2, 1, 9), () => giveBack(dayStart(1), dayStart(2)));
    await life.settle(time(2, 1, 10));
    expect(await life.dayAt(time(2, 1, 11))).toBe(saturday(2));
    await life.act(time(2, 2, 9), () => undo(timeBack));

    await life.settle(time(2, 3, 0, 17));
    expect([await life.isHere(), await life.dayAt(time(2, 3, 12))]).toEqual([true, saturday(2)]);
    await life.expectLeavesOnSunday(3, 3);
  }, 90_000);

  it("the owner's re-run of a week that is over", async () => {
    const life = await lifeOf(name);
    await life.settle(sunday(1));
    const timeBack = await life.act(time(1, 3, 13), () => giveBack(time(-1, 3, 12), time(1, 3, 12)));
    await life.settle(sunday(2));
    await life.act(time(2, 1, 9), () => undo(timeBack));
    for (const week of [0, 1]) {
      await life.act(time(2, 2, 9), () =>
        prisma.$transaction(tx =>
          life.kind.replayTx(tx, {
            staffId: life.staff.id,
            userId: life.player.id,
            source: 'weeklySettlement',
            weekStart: dayStart(week),
          }),
        ),
      );
      expect(await life.isHere()).toBe(true);
    }
    await life.expectLeavesOnSunday(4, 3);
  }, 90_000);

  it('let go and hired back after a time-back', async () => {
    const life = await lifeOf(name, 1000);
    const { kind, player, staff } = life;
    await life.settle(sunday(1));
    await life.act(time(1, 3, 13), () => giveBack(time(-1, 3, 12), time(1, 3, 12)));
    expect(await life.dayAt(time(1, 3, 14))).toBe(saturday(3));

    await atInstant(time(1, 4, 9), async () => {
      expect((await kind.letGo(player, staff)).status).toBe(200);
      expect((await kind.hire(player, staff)).status).toBe(201);
      await kind.hiredNow(staff, player);
    });
    expect(await life.dayAt(time(1, 4, 10))).toBe(saturday(3));
    await life.expectLeavesOnSunday(4, 2);
  }, 90_000);

  it('just after midnight on Sunday the page names the day that ended, not one a week later', async () => {
    const life = await lifeOf(name);
    await life.settle(sunday(1));
    expect(await life.dayAt(time(1, 6, 23, 59))).toBe(saturday(1));

    expect(await life.dayAt(time(2, 0, 0, 3))).toBe(saturday(1));
    await life.settle(sunday(2));
    expect(await life.isHere()).toBe(false);
  }, 60_000);

  it('the Sunday settlement and its retry never ran: still the day that ended, until the next run', async () => {
    const life = await lifeOf(name);
    await life.settle(sunday(1));
    expect(await life.dayAt(time(2, 0, 15))).toBe(saturday(1));
    await life.settle(time(2, 1, 0, 17));
    expect(await life.isHere()).toBe(false);
  }, 60_000);

  it('paid just after midnight on Sunday: stays, and has the week after', async () => {
    const life = await lifeOf(name, 1000);
    await life.settle(sunday(1));
    const { kind, player, staff } = life;
    await life.act(time(2, 0, 0, 3), () => kind.pay(player.id, staff.id));
    await life.settle(sunday(2));
    expect(await life.isHere()).toBe(true);
  }, 60_000);

  it('the game was down for the whole week to pay: once a run has passed over it, this Saturday', async () => {
    const life = await lifeOf(name);
    await life.settle(time(1, 4, 15));
    expect(await life.dayAt(time(1, 5))).toBe(saturday(2));
    const week2 = { jobName: prefix, startedAt: time(2, 1, 12) };
    await prisma.cronRunLog.deleteMany({ where: week2 });
    try {
      await life.settle(time(3, 1, 9));
      expect([await life.isHere(), await life.dayAt(time(3, 1, 10))]).toEqual([true, saturday(3)]);
      await life.expectLeavesOnSunday(4, 4);
    } finally {
      await logRun(prefix, week2.startedAt);
    }
  }, 60_000);

  // Equoria-mcazm. Joined, outages that meet can give back other weeks than each did alone, and the
  // page counted with every one of them while it stood.
  describe('time given back in parts that meet', () => {
    /** Given back at hour 13 of the noon each outage ended. */
    const givenBackAt = (n, day) => time(n, day, 13);
    const part = (life, from, to, at = givenBackAt(...to)) =>
      life.act(at, () => giveBack(time(...from, 12), time(...to, 12)));

    /** Told on May 10; down May 13 to 21; a run on May 22; down May 21 to 26, over a Sunday. */
    async function twoThatMeet() {
      const life = await lifeOf(name);
      await life.settle(sunday(1));
      const first = await part(life, [1, 3], [2, 4]);
      await life.settle(time(2, 5, 0, 17));
      expect(await life.dayAt(time(2, 5, 12))).toBe(saturday(2));
      const second = await part(life, [2, 4], [3, 2]);
      expect(await life.dayAt(time(3, 2, 14))).toBe('2026-05-30');
      return { life, first, second };
    }

    it('two: nobody leaves before the day named after the second', async () => {
      const { life } = await twoThatMeet();
      await life.settle(time(3, 3, 0, 17));
      expect([await life.isHere(), await life.dayAt(time(3, 3, 12))]).toEqual([true, '2026-05-30']);
      await life.expectLeavesOnSunday(4, 4);
    }, 90_000);

    it.each(['first', 'second'])(
      'two, and the %s is undone: the same',
      async undone => {
        const parts = await twoThatMeet();
        const { life } = parts;
        await life.act(time(3, 2, 15), () => undo(parts[undone]));
        await life.settle(time(3, 3, 0, 17));
        expect([await life.isHere(), await life.dayAt(time(3, 3, 12))]).toEqual([true, '2026-05-30']);
        await life.expectLeavesOnSunday(4, 4);
      },
      90_000,
    );

    it('three: the day named while only two stood holds after the third', async () => {
      const life = await lifeOf(name);
      await life.settle(sunday(1));
      await part(life, [1, 3], [1, 6]);
      await part(life, [1, 6], [3, 5]);
      await life.settle(time(3, 5, 14));
      expect(await life.dayAt(time(3, 5, 15))).toBe(saturday(3));
      await part(life, [3, 5], [4, 1]);
      expect(await life.dayAt(time(4, 1, 14))).toBe(saturday(4));

      await life.settle(time(4, 2, 0, 17));
      expect([await life.isHere(), await life.dayAt(time(4, 2, 12))]).toEqual([true, saturday(4)]);
      await life.expectLeavesOnSunday(5, 5);
    }, 90_000);

    it('an undone one that began where two others meet changes nothing for those two', async () => {
      const life = await lifeOf(name);
      await life.settle(sunday(1));
      const at = minute => time(4, 1, 13, minute);
      const first = await part(life, [1, 3], [1, 6], at(0));
      const undone = await part(life, [1, 6], [4, 1], at(1));
      await life.act(at(2), () => undo(undone));
      await part(life, [1, 6], [3, 5], at(3));
      await life.settle(at(4));
      expect([await life.isHere(), await life.dayAt(at(5))]).toEqual([true, saturday(4)]);
      await life.act(at(6), () => undo(first));

      await life.settle(time(4, 2, 0, 17));
      expect([await life.isHere(), await life.dayAt(time(4, 2, 12))]).toEqual([true, saturday(4)]);
      await life.expectLeavesOnSunday(5, 5);
    }, 90_000);

    it('two with a day between them give back only what each does alone', async () => {
      const life = await lifeOf(name);
      await life.settle(sunday(1));
      await part(life, [1, 3], [2, 4]);
      await part(life, [2, 5], [3, 2]);
      expect(await life.dayAt(time(3, 2, 14))).toBe(saturday(2));
      await life.settle(time(3, 3, 0, 17));
      expect(await life.isHere()).toBe(false);
    }, 90_000);
  });
});

describe("the Owner's own payday, short of coins, keeps the day the page named", () => {
  const groomLife = () => lifeOf('groom');

  it('marked on Sunday: a payday in the week to pay sends nobody away', async () => {
    const life = await groomLife();
    await life.settle(sunday(1));
    await life.payday(time(1, 3, 9));
    expect([await life.isHere(), await life.dayAt(time(1, 3, 10))]).toEqual([true, saturday(1)]);
    await life.expectLeavesOnSunday(2, 2);
  }, 60_000);

  it.each([1, 2])(
    '%i week(s) given back: a payday every Wednesday, and still the Sunday after the day named',
    async weeks => {
      const life = await groomLife();
      await life.settle(sunday(1));
      await life.act(time(1, 3, 13), () => giveBack(time(-1, 3, 12), time(weeks - 1, 3, 12)));
      for (let week = 2; week <= 1 + weeks; week++) {
        await life.settle(sunday(week));
        await life.payday(time(week, 3, 9));
        expect([week, await life.isHere(), await life.dayAt(time(week, 3, 10))]).toEqual([
          week,
          true,
          saturday(1 + weeks),
        ]);
      }
      await life.expectLeavesOnSunday(2 + weeks, 2 + weeks);
    },
    90_000,
  );

  it('two weeks given back and undone: the same', async () => {
    const life = await groomLife();
    await life.settle(sunday(1));
    const timeBack = await life.act(time(1, 3, 13), () => giveBack(time(-1, 3, 12), time(1, 3, 12)));
    await life.settle(sunday(2));
    await life.act(time(2, 1, 9), () => undo(timeBack));
    await life.payday(time(2, 3, 9));
    expect(await life.isHere()).toBe(true);
    await life.expectLeavesOnSunday(4, 3);
  }, 90_000);

  it('the Sunday settlement never ran: the payday leaves the ended week to it', async () => {
    const life = await groomLife();
    await life.settle(sunday(1));
    await life.payday(time(2, 0, 9));
    expect(await life.isHere()).toBe(true);
    await life.settle(time(2, 1, 0, 17));
    expect(await life.isHere()).toBe(false);
  }, 60_000);

  // Owner ruling Q-DESK-1202 A: a groom only ever leaves when a pay week ends, like a rider.
  it('marked by a payday on Monday: the page and the message name the next Saturday, and no payday takes the groom sooner', async () => {
    const life = await groomLife();
    await life.payday(time(0, 1, 9));
    expect(await life.dayAt(time(0, 1, 10))).toBe(saturday(1));
    const [notice] = await prisma.notification.findMany({ where: { userId: life.player.id } });
    expect(notice.payload).toMatchObject({ lastDayToPay: saturday(1) });

    await life.settle(sunday(1));
    // Seven days after the first one, midweek, and in the week's last minutes.
    for (const instant of [time(1, 1, 9), time(1, 3, 9), time(1, 6, 23, 50)]) {
      await life.payday(instant);
      expect([await life.isHere(), await life.dayAt(instant)]).toEqual([true, saturday(1)]);
    }
    await life.expectLeavesOnSunday(2, 2);
  }, 60_000);

  it('unpaid since last week, a payday midweek: leaves once when the week ends, told once, and owes nothing', async () => {
    const life = await groomLife();
    await life.settle(sunday(1));
    await life.payday(time(1, 3, 9));
    expect(await life.isHere()).toBe(true);
    await life.settle(sunday(2));

    const after = async () => ({
      here: await life.isHere(),
      told: (await prisma.notification.findMany({ where: { userId: life.player.id }, orderBy: { id: 'asc' } })).map(
        row => row.type,
      ),
      rows: await groomPay.payRows(life.player),
    });
    const [firstWeek, secondWeek] = [0, 1].map(week => gameDateKey(dayStart(week)));
    const gone = {
      here: false,
      told: ['groomFeeUnpaid', 'groomReleased'],
      rows: [
        ['arrearsWrittenOff', firstWeek],
        ['arrearsWrittenOff', secondWeek],
        ['terminatedNonPayment', secondWeek],
      ],
    };
    expect(await after()).toEqual(gone);
    await life.settle(time(2, 1, 0, 17));
    expect(await after()).toEqual(gone);
  }, 60_000);

  it('marked by a payday, and no other one is run: leaves when the next week ends', async () => {
    const life = await groomLife();
    await life.payday(time(0, 1, 9));
    await life.settle(sunday(1));
    await life.settle(time(1, 6, 0, 17));
    expect(await life.isHere()).toBe(true);
    await life.settle(sunday(2));
    expect(await life.isHere()).toBe(false);
  }, 60_000);

  it('marked by a payday, then a week given back: the Saturday after it, and no payday takes the groom sooner', async () => {
    const life = await groomLife();
    await life.payday(time(0, 1, 9));
    await life.act(time(0, 3, 13), () => giveBack(time(-1, 3, 12), time(0, 3, 12)));
    expect(await life.dayAt(time(0, 3, 14))).toBe(saturday(2));
    await life.settle(sunday(1));
    await life.payday(time(1, 3, 9));
    await life.settle(sunday(2));
    await life.payday(time(2, 3, 9));
    expect(await life.isHere()).toBe(true);
    await life.expectLeavesOnSunday(3, 3);
  }, 90_000);
});

// Only an Owner's payday can take the running week and leave an older one owed.
it('a debt paid in part keeps the day named before its other week was written down', async () => {
  const life = await lifeOf('groom', 0);
  // The Sunday run was missed: the payday marks the running week, the daily run finds the one before.
  await life.payday(time(1, 1, 9));
  const timeBack = await life.act(time(1, 2, 13), () => giveBack(time(-2, 3, 12), time(0, 3, 12)));
  await life.settle(time(1, 3, 0, 17));
  expect(await life.dayAt(time(1, 3, 9))).toBe(saturday(4));
  await groomPay.setMoney(life.player, groomPay.weekPrice);
  await life.payday(time(1, 4, 9));
  expect(await life.kind.owedWeeks(life.player, life.staff)).toEqual([dayStart(0).getTime()]);
  await life.act(time(1, 5, 9), () => undo(timeBack));

  expect((await life.kind.row(life.staff)).feeUnpaidSince).toEqual(dayStart(1));
  expect(await life.dayAt(time(1, 5, 10))).toBe(saturday(4));
  await life.expectLeavesOnSunday(5, 2);
}, 90_000);

// Equoria-ws6so. The time-back moves the mark of the first unpaid week onto the running one, which
// has no pay row of its own: a payday that falls short in it used to write one that is no debt.
describe("a week the Owner's payday could not collect is owed, once", () => {
  const owedStatus = 'missedInsufficientFunds';
  const rowsOf = async (life, week) =>
    (await groomPay.payRows(life.player))
      .filter(([, key]) => key === gameDateKey(dayStart(week)))
      .map(([status]) => status);
  const told = life => prisma.notification.count({ where: { userId: life.player.id } });

  it.each([
    [1, 1],
    [1, 2],
    [2, 1],
  ])(
    '%i week(s) given back, then %i payday(s) short of coins',
    async (weeks, paydays) => {
      const life = await lifeOf('groom');
      await life.settle(sunday(1));
      await life.act(time(1, 3, 13), () => giveBack(time(-1, 3, 12), time(weeks - 1, 3, 12)));
      expect((await life.kind.row(life.staff)).feeUnpaidSince).toEqual(dayStart(weeks));
      for (let day = 4; day < 4 + paydays; day++) {
        await life.payday(time(1, day, 9));
      }

      expect(await rowsOf(life, 1)).toEqual([owedStatus, 'missedGracePeriod'].slice(0, paydays));
      await life.settle(sunday(2));
      expect((await rowsOf(life, 1)).filter(status => status === owedStatus)).toHaveLength(1);
      // Told once, for the first week, and here until a later week than the marked one ends unpaid.
      expect(await told(life)).toBe(1);
      await life.expectLeavesOnSunday(2 + weeks, 2);
    },
    90_000,
  );

  it('Pay Groom takes that week once, with the first one', async () => {
    const life = await lifeOf('groom');
    const { player, staff, kind } = life;
    await life.settle(sunday(1));
    // The week before the first unpaid one is given back, so both weeks since are owed.
    await life.act(time(1, 3, 13), () => giveBack(time(-1, 3, 12), time(0, 3, 12)));
    await life.payday(time(1, 4, 9));
    await life.payday(time(1, 5, 9));
    await life.settle(sunday(2));
    await groomPay.setMoney(player, 1000);

    await life.act(time(2, 1, 9), () => kind.pay(player.id, staff.id));
    expect(await groomPay.moneyOf(player)).toBe(1000 - 3 * kind.weekPrice);
    expect(await rowsOf(life, 1)).toEqual(['arrearsSettled', 'missedGracePeriod']);
    expect((await kind.row(staff)).feeUnpaidSince).toBeNull();

    await life.settle(sunday(3));
    await life.act(time(3, 1, 9), () => kind.pay(player.id, staff.id));
    expect(await groomPay.moneyOf(player)).toBe(1000 - 4 * kind.weekPrice);
  }, 90_000);

  it.each([
    ['nothing owed before', false],
    ['the week before is owed', true],
  ])(
    'no time given back, %s: two paydays in the week are one debt',
    async (_, owedBefore) => {
      const life = await lifeOf('groom');
      if (owedBefore) {
        await life.settle(sunday(1));
      }
      await life.payday(time(1, 1, 9));
      expect(await rowsOf(life, 1)).toEqual([owedStatus]);
      await life.payday(time(1, 2, 9));
      expect(await rowsOf(life, 1)).toEqual([owedStatus, 'missedGracePeriod']);
      expect(await told(life)).toBe(1);
    },
    60_000,
  );
});
