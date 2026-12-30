/**
 * What decides when unpaid grooms and riders leave, read from the database (Equoria-y4oni). The
 * rule itself is unpaidStaffWarning.mjs; the grooms and riders modules read their own pay rows and
 * this file adds what the two share: the time-backs and the settlement's own runs.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { startOfGameWeek } from '../../../utils/gameTime.mjs';
import { unpaidMarkField, unpaidMarkStoodField } from './timeBackUnpaidMarks.mjs';
import { outagesEverGivenBack } from './timeBackWindows.mjs';
import { furthestMark } from './unpaidStaffMark.mjs';

/** The scheduled jobs that settle staff pay weeks. */
const settlementJobs = ['weeklySalaries', 'staffPayCatchUp'];

/** The start of the pay week holding `instant`: old rows are not dated with it. In milliseconds. */
const payWeekOf = instant => startOfGameWeek(instant, 0).getTime();

/** The same for a recorded timestamp: the column's own text, in UTC and without a zone. */
const recordedWeek = value => (value === null ? null : payWeekOf(new Date(`${value}Z`)));

/**
 * The debt this player has now: `since` when they have owed this groom or rider something without a
 * break, the week they were told of `first`, and the `oldest` one owed. The earliest record of a week
 * still owed says so, or of a week paid since then: the two were owed together (an Owner's payday can
 * take the running week and leave an older one). With no owed week on record nothing tells, and it
 * is always.
 */
function presentDebt({ owed, settled }) {
  if (owed.length === 0) {
    return { since: -Infinity, first: null, oldest: null };
  }
  const began = Math.min(...owed.map(week => week.createdAt));
  const rows = [...owed, ...settled.filter(week => week.settledAt > began)];
  const since = Math.min(...rows.map(week => week.createdAt));
  const weeksOf = some => Math.min(...some.map(week => payWeekOf(week.paymentDate)));
  return {
    since,
    first: weeksOf(rows.filter(week => week.createdAt.getTime() === since)),
    oldest: weeksOf(owed),
  };
}

/** Was the last hire by `instant` this player's? With none on record they never left the player. */
function withPlayer(hires, userId, instant) {
  const before = hires.filter(hire => hire.at <= instant).sort((a, b) => b.at - a.at);
  return before.length === 0 || before[0].userId === userId;
}

/**
 * How far on each unpaid mark ever was, by id: the page named a day counted from there, and while
 * that debt is owed the day holds (unpaidStaffMark.mjs has the rule). Undoing a time-back, or
 * letting go and hiring back, puts an older mark on the row, so the row alone does not tell.
 *
 * Only for the present debt: the time-backs given since the player began to owe, and not while
 * another player had the groom or rider. The days named for a debt that was paid went with it.
 */
async function furthestMarks(client, { tableName, userId, staff, readHires }) {
  const changes = await client.timeBackChange.findMany({
    where: {
      tableName,
      field: { in: [unpaidMarkField, unpaidMarkStoodField] },
      rowId: { in: staff.map(one => String(one.id)) },
    },
    // Time-backs are given one at a time, so their numbers are in the order they were given.
    orderBy: { timeBackId: 'asc' },
    select: {
      rowId: true,
      field: true,
      oldValue: true,
      newValue: true,
      timeBack: {
        select: { appliedAt: true, reversedAt: true, windowStart: true, windowEnd: true },
      },
    },
  });
  const hires = changes.length > 0 ? await readHires() : [];
  return new Map(
    staff.map(one => {
      const debt = presentDebt(one);
      const itsHires = hires.filter(hire => hire.staffId === one.id);
      const its = changes
        .filter(({ rowId }) => rowId === String(one.id))
        .map(({ field, oldValue, newValue, timeBack }) => {
          const moved = field === unpaidMarkField;
          return {
            timeBack,
            oldMark: moved ? recordedWeek(oldValue) : null,
            newMark: moved ? recordedWeek(newValue) : null,
          };
        });
      const metThisDebt = ({ timeBack: { appliedAt } }) =>
        appliedAt >= debt.since && withPlayer(itsHires, userId, appliedAt);
      const mark = furthestMark({
        ...debt,
        stored: payWeekOf(one.unpaidSince),
        met: its.filter(metThisDebt),
        older: its.filter(change => !metThisDebt(change)),
      });
      return [one.id, new Date(mark)];
    }),
  );
}

/**
 * The state of each unpaid groom or rider of one player, by id (UnpaidState in
 * unpaidStaffWarning.mjs).
 *
 * @param {Object} client - Prisma, or a transaction client to read under its locks
 * @param {Object} params
 * @param {'grooms'|'riders'} params.tableName
 * @param {string} params.userId - the player
 * @param {Array<{id: number, unpaidSince: Date, hiredAt?: Date|null}>} params.staff
 * @param {Array<{staffId: number, paid: boolean, paymentDate: Date, createdAt: Date,
 *   settledAt?: Date|null}>} params.rows - their paid and their owed weeks, and those once owed that
 *   could be paid with another still owed (`settledAt`: when)
 * @param {() => Promise<Array<{staffId: number, userId: string, at: Date}>>} params.readHires - every
 *   hire of them on record, by whichever player; asked only when a time-back met a mark
 * @returns {Promise<Map<number, import('./unpaidStaffWarning.mjs').UnpaidState>>}
 */
export async function unpaidStates(client, { tableName, userId, staff, rows, readHires }) {
  if (staff.length === 0) {
    return new Map();
  }
  const unpaid = staff.map(one => {
    const its = rows.filter(row => row.staffId === one.id);
    return {
      ...one,
      paid: its.filter(row => row.paid),
      settled: its.filter(row => row.settledAt),
      owed: its.filter(row => !row.paid && !row.settledAt),
    };
  });
  const marks = await furthestMarks(client, { tableName, userId, staff: unpaid, readHires });
  // Either may be the older: undoing puts the stored mark back, and it may lie ahead of the rule's
  // when lost time was given back twice.
  const oldest = Math.min(...marks.values(), ...staff.map(one => one.unpaidSince.getTime()));
  const outages = await outagesEverGivenBack(new Date(oldest), client);
  return new Map(
    unpaid.map(({ id, owed, paid, hiredAt = null }) => {
      const paidOn = [hiredAt, ...paid.map(row => row.paymentDate)]
        .filter(at => at !== null)
        .map(at => at.getTime());
      const state = {
        unpaidSince: marks.get(id),
        owed,
        paidAt: paidOn.length > 0 ? new Date(Math.max(...paidOn)) : null,
        outages,
      };
      return [id, state];
    }),
  );
}

/**
 * When the scheduled settlement last ran to its end, by `now`. A run that could not settle somebody
 * is recorded as failed, so a week that ended before a good one is decided for everybody.
 *
 * @returns {Promise<Date|null>}
 */
export async function lastStaffPaySettlement(now = new Date(), client = prisma) {
  const run = await client.cronRunLog.findFirst({
    where: { jobName: { in: settlementJobs }, status: 'success', startedAt: { lte: now } },
    orderBy: { startedAt: 'desc' },
    select: { startedAt: true },
  });
  return run?.startedAt ?? null;
}
