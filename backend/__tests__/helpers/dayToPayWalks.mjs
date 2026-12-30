/**
 * Many lives nobody thought of: seven weeks of time given back, undone, weeks missed or paid, whole
 * or in part, letting go and hiring back, in an order drawn from a fixed seed. The test files of
 * these walks give the season, the seeds and the mix.
 *
 * The model knows nothing of the rule in unpaidStaffMark.mjs. It keeps the furthest day the page has
 * shown since the player last owed nothing, and what one more step may do to it:
 *   - undoing, settling, a payday that takes nothing: the day stays exactly as it was
 *   - time given back: not earlier, and later by at most the weeks given
 *   - a hire, or this week paid with an older one still owed: a full week more, if that is later
 *   - a new debt: the week that has begun when told on time, else the next one
 *   - gone for not paying: only after the furthest day has ended
 * And the unpaid mark as it would be had nobody put it back: the day is never before the one that
 * names (Equoria-ywieu.6). A walk that fails prints its steps.
 */

import { describe, it, expect } from '@jest/globals';

import { gameDateKey, gameDayIndex, startOfGameDayIndex } from '../../utils/gameTime.mjs';
import * as groomPay from '../../modules/grooms/__tests__/helpers/groomPayFixtures.mjs';
import { processWeeklySalaries } from '../../modules/grooms/services/groomSalaryService.mjs';
import { atInstant } from './atInstant.mjs';
import { seededRng } from './seededRng.mjs';

/**
 * What a drawn number below each of these does, in this order; above them a payday or a settlement.
 * `hireBack`: how often somebody let go is hired back within the hour.
 */
export const evenMix = { give: 0.32, undo: 0.62, payAll: 0.72, letGo: 0.84, hireBack: 0.7 };
/** More second outages and hires back, and fewer debts paid, so that a debt lives longer. */
export const correctionsMix = { give: 0.36, undo: 0.58, payAll: 0.63, letGo: 0.86, hireBack: 0.85 };

/**
 * And on many Sundays the payday of the new week falls short before the press of the old week's last
 * second is through: a groom then owes something without a break, though every old week was paid.
 */
export const latePressMix = { ...correctionsMix, latePress: 0.6 };

/** `count` seeds from `first` on. */
export const seedsFrom = (first, count) => Array.from({ length: count }, (_, n) => first + n);

/**
 * @param {Object} lives - what createUnpaidStaffLives gave the test file
 * @param {{seeds: number[], mix: typeof evenMix, settleWeeks: (userId: string) => Promise<Object>}} walks -
 *   `settleWeeks`: the settlement for one player. The test file calls it itself, because the check on
 *   the game-wide suite lock reads that file alone (check-game-wide-lock-exclusive.mjs)
 */
export function describeDayToPayWalks(lives, { seeds, mix, settleWeeks }) {
  const { kinds, lifeOf, giveBack, undo, logRun, settledJob } = lives;
  const { dayStart, saturday, sunday, time } = lives.weeks;

  describe.each(Object.keys(kinds))('walks through the weeks of an unpaid %s', name => {
    it.each(seeds)(
      'seed %i: never gone before the furthest day shown for the debt, and no day later than the rules name',
      async seed => {
        const random = seededRng(seed);
        const below = n => Math.floor(random() * n);
        const { kind, player, staff } = await lifeOf(name, 0);
        const steps = [];
        const standing = [];
        let furthest = '';
        // The unpaid mark as it would be had nobody ever put it back: a day number, for this debt.
        let kept = null;
        // The day each one undone while the debt stood was given. Of an outage that began before that
        // day, how much is newly lost is not for this model to say (unpaidStaffMark.test.mjs).
        let undoneGiven = [];

        const check = (right, wrong) => {
          if (!right) {
            throw new Error(`${wrong}\n${name}, seed ${seed}:\n  ${steps.join('\n  ')}`);
          }
        };
        const weekOf = instant =>
          Math.floor((gameDayIndex(instant) - gameDayIndex(dayStart(0))) / 7);
        const later = (...days) => days.sort().at(-1);
        const same = day => [day, day];
        const oneMoreWeek = instant => day => same(later(day, saturday(weekOf(instant) + 1)));
        const isHere = async () => (await kind.row(staff)).userId === player.id;
        const dayShown = async instant => (await kind.lineAt(player, staff, instant))?.lastDayToPay;
        /** The day a debt gets that has only now been made. */
        const firstDay = (instant, owed) => {
          const week = weekOf(instant);
          const onTime =
            instant.getTime() === sunday(week).getTime() &&
            owed.includes(dayStart(week - 1).getTime());
          return saturday(onTime ? week : week + 1);
        };

        /** `mayBecome(day)`: the earliest and the latest day after `work`, for a debt that stood. */
        const step = async (label, instant, work, mayBecome, given = null) => {
          const standsBefore = kept;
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
            check(
              !leftUnpaid || gameDateKey(instant) > furthest,
              `gone before ${furthest} had ended`,
            );
            check(after === undefined, `${after} shown with nothing owed`);
            furthest = '';
            kept = null;
            undoneGiven = [];
            return;
          }
          if (!here) {
            return;
          }
          check(after !== undefined, 'no day shown for a debt');
          const [earliest, latest] = furthest ? mayBecome(furthest) : same(firstDay(instant, owed));
          check(
            after >= earliest && after <= latest,
            `${after} shown, not ${earliest} to ${latest}`,
          );
          furthest = after;
          // A payment may have left only later weeks owed: the day counts from the oldest of them.
          kept = Math.max(kept ?? -Infinity, gameDayIndex(new Date(Math.min(...owed))));
          if (
            given &&
            standsBefore !== null &&
            standsBefore > given.from &&
            undoneGiven.every(day => day <= given.from)
          ) {
            kept = standsBefore + 7 * given.weeks;
          }
          const atLeast = gameDateKey(startOfGameDayIndex(kept + 13));
          steps[steps.length - 1] += ` (at least ${atLeast})`;
          check(after >= atLeast, `${after} shown, a mark never put back names ${atLeast}`);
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
              expect((await settleWeeks(player.id)).failed).toEqual([]);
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
              const weeksOn = day =>
                gameDateKey(noon(gameDayIndex(new Date(`${day}T12:00:00Z`)) + 7 * weeks));
              await step(
                `${gameDateKey(noon(from))} to ${gameDateKey(noon(to))} given back`,
                instant,
                async () =>
                  standing.push({
                    from,
                    to,
                    givenOn: today,
                    id: await giveBack(noon(from), noon(to)),
                  }),
                day => [day, later(weeksOn(day), saturday(weekOf(instant) + 1))],
                { from, weeks },
              );
              return;
            }
          }
        };
        const undoOne = async instant => {
          if (standing.length > 0) {
            const [{ id, from, givenOn }] = standing.splice(below(standing.length), 1);
            const began = gameDateKey(startOfGameDayIndex(from));
            await step(`undone, the one from ${began}`, instant, () => undo(id), same);
            undoneGiven.push(givenOn);
          }
        };
        // A press with nothing to pay for is refused, and changes nothing.
        const nothingDue = error => {
          if (error.status !== 409) {
            throw error;
          }
        };
        const payAll = async instant => {
          await step(
            'paid in full',
            instant,
            () => withCoins(5000, () => kind.pay(player.id, staff.id).catch(nothingDue)),
            same,
          );
          check(
            (await kind.owedWeeks(player, staff)).length === 0,
            'still owed after paying in full',
          );
        };
        const payday = (instant, coins) =>
          step(
            `payday with ${coins} coins`,
            instant,
            () => withCoins(coins, () => processWeeklySalaries(new Date(), { userId: player.id })),
            coins > 0 ? oneMoreWeek(instant) : same,
          );
        const pressedLate = async week => {
          await payday(time(week, 0, 0, 5), 0);
          const lastSecond = new Date(dayStart(week).getTime() - 1000);
          await step(
            'the press of last week is through',
            time(week, 0, 0, 6),
            () =>
              withCoins(5000, () => kind.pay(player.id, staff.id, lastSecond).catch(nothingDue)),
            day => same(later(day, saturday(week + 1))),
          );
          // Also when it was refused: then there was nothing left to pay.
          const owed = await kind.owedWeeks(player, staff);
          check(
            owed.every(start => start >= dayStart(week).getTime()),
            'an older week still owed after the press of last week',
          );
        };
        const letGo = instant =>
          step(
            'let go',
            instant,
            async () => expect((await kind.letGo(player, staff)).status).toBe(200),
            same,
          );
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
          if (mix.latePress && name === 'groom' && (await isHere()) && random() < mix.latePress) {
            await pressedLate(week);
          }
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
            } else if (drawn < mix.give) {
              await give(instant);
            } else if (drawn < mix.undo) {
              await undoOne(instant);
            } else if (drawn < mix.payAll) {
              await payAll(instant);
            } else if (drawn < mix.letGo) {
              await letGo(instant);
              if (random() < mix.hireBack) {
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
}
