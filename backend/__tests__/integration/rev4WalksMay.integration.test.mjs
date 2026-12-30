/**
 * Many lives nobody thought of: seven weeks of time given back, undone, weeks missed or paid, whole
 * or in part, letting go and hiring back, in an order drawn from a fixed seed.
 *
 * The model knows nothing of marks or moves. It keeps the furthest day the page has shown since the
 * player last owed nothing, and what one more step may do to it:
 *   - undoing, settling, a payday that takes nothing: the day stays exactly as it was
 *   - time given back: not earlier, and later by at most the weeks given
 *   - a hire, or this week paid with an older one still owed: a full week more, if that is later
 *   - a new debt: the week that has begun when told on time, else the next one
 *   - gone for not paying: only after the furthest day has ended
 * A walk that fails prints its steps.
 *
 * Real DB and real code throughout (unpaidStaffLives.mjs). Game-wide suite lock exclusive: holds the
 * jobs and runs applyTimeBack and undoTimeBack over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect } from '@jest/globals';

import { settleStaffPayWeeks } from '../../services/jobs/impl/staffPayWeeks.mjs';
import { gameDateKey, gameDayIndex, startOfGameDayIndex } from '../../utils/gameTime.mjs';
import * as groomPay from '../../modules/grooms/__tests__/helpers/groomPayFixtures.mjs';
import { processWeeklySalaries } from '../../modules/grooms/services/groomSalaryService.mjs';
import { atInstant } from '../helpers/atInstant.mjs';
import { seededRng } from '../helpers/seededRng.mjs';
import { createUnpaidStaffLives, dayStart, saturday, sunday, time } from '../helpers/unpaidStaffLives.mjs';

const { kinds, lifeOf, giveBack, undo, logRun, settledJob } = createUnpaidStaffLives('TestFixture-rev4May', 'sttbr4my');

describe.each(Object.keys(kinds))('walks through the weeks of an unpaid %s', name => {
  // 268: a groom's day fell under the rule before this one, which followed the mark's moves from the
  // oldest owed week, when a week older than where the mark began had been written down since. Of 300
  // walks of each kind it was the only one that failed there.
  const seeds = [...Array.from({ length: 40 }, (_, n) => n + 3001)];

  it.each(seeds)(
    'seed %i: never gone before the furthest day shown for the debt, and no day later than the rules name',
    async seed => {
      const random = seededRng(seed);
      const below = n => Math.floor(random() * n);
      const { kind, player, staff } = await lifeOf(name, 0);
      const steps = [];
      const standing = [];
      let furthest = '';

      const check = (right, wrong) => {
        if (!right) {
          throw new Error(`${wrong}\n${name}, seed ${seed}:\n  ${steps.join('\n  ')}`);
        }
      };
      const weekOf = instant => Math.floor((gameDayIndex(instant) - gameDayIndex(dayStart(0))) / 7);
      const later = (...days) => days.sort().at(-1);
      const same = day => [day, day];
      const oneMoreWeek = instant => day => same(later(day, saturday(weekOf(instant) + 1)));
      const isHere = async () => (await kind.row(staff)).userId === player.id;
      const dayShown = async instant => (await kind.lineAt(player, staff, instant))?.lastDayToPay;
      /** The day a debt gets that has only now been made. */
      const firstDay = (instant, owed) => {
        const week = weekOf(instant);
        const onTime = instant.getTime() === sunday(week).getTime() && owed.includes(dayStart(week - 1).getTime());
        return saturday(onTime ? week : week + 1);
      };

      /** `mayBecome(day)`: the earliest and the latest day after `work`, for a debt that stood. */
      const step = async (label, instant, work, mayBecome) => {
        const before = await dayShown(instant);
        steps.push(`${instant.toISOString()} ${label}: ${before ?? 'no day'}`);
        check(!before || before >= furthest, `${before} shown, after ${furthest}`);
        furthest = before ?? furthest;
        const couldLeave = (await isHere()) && (await kind.owedWeeks(player, staff)).length > 0;
        await atInstant(instant, async () => {
          await work();
          await kind.writtenNow(player);
        });
        const after = await dayShown(instant);
        const owed = await kind.owedWeeks(player, staff);
        const here = await isHere();
        steps[steps.length - 1] += ` -> ${after ?? 'no day'}${here ? '' : ', not here'}`;
        if (owed.length === 0) {
          const leftUnpaid = couldLeave && !here;
          check(!leftUnpaid || gameDateKey(instant) > furthest, `gone before ${furthest} had ended`);
          check(after === undefined, `${after} shown with nothing owed`);
          furthest = '';
          return;
        }
        if (!here) {
          return;
        }
        check(after !== undefined, 'no day shown for a debt');
        const [earliest, latest] = furthest ? mayBecome(furthest) : same(firstDay(instant, owed));
        check(after >= earliest && after <= latest, `${after} shown, not ${earliest} to ${latest}`);
        furthest = after;
      };

      const withCoins = async (money, work) => {
        await groomPay.setMoney(player, money);
        await work();
        await groomPay.setMoney(player, 0);
      };
      const settle = instant =>
        step(
          'settled',
          instant,
          async () => {
            expect((await settleStaffPayWeeks(new Date(), { userId: player.id })).failed).toEqual([]);
            await logRun(settledJob, instant);
          },
          same,
        );
      const give = async instant => {
        const today = gameDayIndex(instant);
        const noon = day => new Date(startOfGameDayIndex(day).getTime() + 12 * 60 * 60_000);
        for (let draw = 0; draw < 6; draw++) {
          const weeks = 1 + below(3);
          const to = today - below(15);
          const from = to - 7 * weeks - below(3);
          if (standing.every(one => one.to <= from || one.from >= to)) {
            const weeksOn = day => gameDateKey(noon(gameDayIndex(new Date(`${day}T12:00:00Z`)) + 7 * weeks));
            await step(
              `${gameDateKey(noon(from))} to ${gameDateKey(noon(to))} given back`,
              instant,
              async () => standing.push({ from, to, id: await giveBack(noon(from), noon(to)) }),
              day => [day, later(weeksOn(day), saturday(weekOf(instant) + 1))],
            );
            return;
          }
        }
      };
      const undoOne = async instant => {
        if (standing.length > 0) {
          const [{ id, from }] = standing.splice(below(standing.length), 1);
          const began = gameDateKey(startOfGameDayIndex(from));
          await step(`undone, the one from ${began}`, instant, () => undo(id), same);
        }
      };
      const payAll = async instant => {
        const nothingDue = error => {
          if (error.status !== 409) {
            throw error;
          }
        };
        await step(
          'paid in full',
          instant,
          () => withCoins(5000, () => kind.pay(player.id, staff.id).catch(nothingDue)),
          same,
        );
        check((await kind.owedWeeks(player, staff)).length === 0, 'still owed after paying in full');
      };
      const payday = (instant, coins) =>
        step(
          `payday with ${coins} coins`,
          instant,
          () => withCoins(coins, () => processWeeklySalaries(new Date(), { userId: player.id })),
          coins > 0 ? oneMoreWeek(instant) : same,
        );
      const letGo = instant =>
        step('let go', instant, async () => expect((await kind.letGo(player, staff)).status).toBe(200), same);
      const hireBack = instant =>
        step(
          'hired back',
          instant,
          () =>
            withCoins(kind.weekPrice, async () => {
              expect((await kind.hire(player, staff)).status).toBe(201);
              await kind.hiredNow(staff, player);
            }),
          oneMoreWeek(instant),
        );

      for (let week = 1; week <= 7; week++) {
        if (random() < 0.85) {
          await settle(sunday(week));
        }
        for (const day of [1, 2, 3, 4, 6]) {
          const instant = time(week, day, 13);
          const drawn = random();
          if (random() < 0.3) {
            continue;
          }
          if (!(await isHere())) {
            await (drawn < 0.7 ? hireBack : give)(instant);
          } else if (drawn < 0.32) {
            await give(instant);
          } else if (drawn < 0.62) {
            await undoOne(instant);
          } else if (drawn < 0.72) {
            await payAll(instant);
          } else if (drawn < 0.84) {
            await letGo(instant);
            if (random() < 0.7) {
              await hireBack(time(week, day, 14));
            }
          } else if (drawn < 0.93 && name === 'groom') {
            await payday(instant, random() < 0.5 ? kind.weekPrice : 0);
          } else {
            await settle(time(week, day, 0, 17));
          }
        }
      }
    },
    90_000,
  );
});

describe.each(Object.keys(kinds))('two outages in a row, an unpaid %s', name => {
  const markOf = async life => (await life.kind.row(life.staff)).feeUnpaidSince;

  /** Told in week 1; two weeks given back; `between`; down a week from Friday; given back. */
  async function dayAfterSecond(between) {
    const life = await lifeOf(name, 1000);
    await life.settle(sunday(1));
    const first = await life.act(time(1, 3, 13), () => giveBack(time(-2, 3, 12), time(0, 3, 12)));
    expect(await life.dayAt(time(1, 3, 14))).toBe(saturday(3));
    await between(life, first);
    expect(await life.dayAt(time(1, 5, 11))).toBe(saturday(3));
    const mark = await markOf(life);
    await life.act(time(2, 5, 13), () => giveBack(time(1, 5, 12), time(2, 5, 12)));
    const day = await life.dayAt(time(2, 5, 14));
    await life.settle(time(2, 5, 15));
    return { mark, day, settled: await life.dayAt(time(2, 5, 16)) };
  }

  it('REV4-CONTROL nothing between: the day moves on by the week', async () => {
    expect(await dayAfterSecond(async () => {})).toEqual({
      mark: dayStart(2),
      day: saturday(4),
      settled: saturday(4),
    });
  }, 90_000);

  it('REV4-HIRED let go and hired back between: the day moves on by the week', async () => {
    const seen = await dayAfterSecond(({ kind, player, staff }) =>
      atInstant(time(1, 4, 9), async () => {
        expect((await kind.letGo(player, staff)).status).toBe(200);
        expect((await kind.hire(player, staff)).status).toBe(201);
        await kind.hiredNow(staff, player);
      }),
    );
    expect(seen).toMatchObject({ day: saturday(4), settled: saturday(4) });
  }, 90_000);

  it('REV4-UNDONE the first undone between: the day moves on by the week', async () => {
    const seen = await dayAfterSecond((life, first) => life.act(time(1, 4, 9), () => undo(first)));
    expect(seen).toMatchObject({ day: saturday(4), settled: saturday(4) });
  }, 90_000);
});
