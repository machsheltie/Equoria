/**
 * What decides when unpaid grooms and riders leave, read from the database (Equoria-y4oni). The
 * rule itself is unpaidStaffWarning.mjs; the grooms and riders modules read their own pay rows and
 * this file adds what the two share: the time-backs and the settlement's own runs.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { gameDayIndex, startOfGameDayIndex, startOfGameWeek } from '../../../utils/gameTime.mjs';
import { unpaidMarkField, unpaidMarkStoodField } from './timeBackUnpaidMarks.mjs';
import { wholeGameWeeks } from './timeBackWindow.mjs';
import { outagesEverGivenBack } from './timeBackWindows.mjs';

/** The scheduled jobs that settle staff pay weeks. */
const settlementJobs = ['weeklySalaries', 'staffPayCatchUp'];

/** The start of the pay week holding `instant`: old rows are not dated with it. In milliseconds. */
const payWeekOf = instant => startOfGameWeek(instant, 0).getTime();

/** The same for a recorded timestamp: the column's own text, in UTC and without a zone. */
const recordedWeek = value => payWeekOf(new Date(`${value}Z`));

/**
 * Since when this player has owed this groom or rider something without a break, in milliseconds.
 * The oldest record of a week still owed says so, or of a week paid since then: the two were owed
 * together (an Owner's payday can take the running week and leave an older one). With no owed week
 * on record nothing tells, and it is always.
 */
function owedSince({ owed, settled }) {
  if (owed.length === 0) {
    return -Infinity;
  }
  const oldest = Math.min(...owed.map(week => week.createdAt));
  const together = settled.filter(week => week.settledAt > oldest);
  return Math.min(oldest, ...together.map(week => week.createdAt));
}

/** Was the last hire by `instant` this player's? With none on record they never left the player. */
function withPlayer(hires, userId, instant) {
  const before = hires.filter(hire => hire.at <= instant).sort((a, b) => b.at - a.at);
  return before.length === 0 || before[0].userId === userId;
}

/**
 * The mark an `earlier` time-back named, moved on by a later one; or null when it does not move. It
 * moves as a stored mark does: by the outage's whole weeks, when it lies after the outage began. Had
 * the earlier one been undone by then, only what was lost after it named its day counts: undoing
 * corrects a time-back, and the same lost time given again must not count twice.
 */
function movedOnBy({ windowStart, windowEnd, appliedAt }, { mark, timeBack: earlier }) {
  const undone = earlier.reversedAt !== null && earlier.reversedAt <= appliedAt;
  const from = undone && earlier.appliedAt > windowStart ? earlier.appliedAt : windowStart;
  const weeks = wholeGameWeeks(from, windowEnd);
  return weeks > 0 && mark > from.getTime()
    ? startOfGameDayIndex(gameDayIndex(new Date(mark)) + 7 * weeks).getTime()
    : null;
}

/**
 * Every mark these time-backs named, in the order they were given: where each put the stored mark,
 * or where it moved a mark named before it, if that is further. Hiring back and undoing put an older
 * stored mark back, and the next time-back leaves that one alone (Equoria-ywieu.6).
 */
function namedMarks(changes) {
  const named = [];
  for (const { field, newValue, timeBack } of changes) {
    const marks = named.map(one => movedOnBy(timeBack, one)).filter(mark => mark !== null);
    if (field === unpaidMarkField) {
      marks.push(recordedWeek(newValue));
    }
    if (marks.length > 0) {
      named.push({ mark: Math.max(...marks), timeBack });
    }
  }
  return named.map(({ mark }) => mark);
}

/**
 * How far on time-backs ever moved each unpaid mark, by id. The page named a day counted from there,
 * and while that debt is owed the day holds: also when the time-back was undone, or the groom or
 * rider was let go and hired back, which both put an older mark back. So every value a time-back
 * gave the mark counts, wherever the mark is now (Equoria-mcazm), and a later time-back moves it on
 * from there (namedMarks). Nor is it ever before the oldest week owed, though undoing a time-back
 * given for an older debt can put the mark there.
 *
 * Only for the present debt: given since the player began to owe, and not while another player had
 * the groom or rider. The days named for a debt that was paid went with it.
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
      newValue: true,
      timeBack: {
        select: { appliedAt: true, reversedAt: true, windowStart: true, windowEnd: true },
      },
    },
  });
  const hires = changes.length > 0 ? await readHires() : [];
  return new Map(
    staff.map(one => {
      const since = owedSince(one);
      const itsHires = hires.filter(hire => hire.staffId === one.id);
      const moves = changes.filter(
        ({ rowId, timeBack: { appliedAt } }) =>
          rowId === String(one.id) && appliedAt >= since && withPlayer(itsHires, userId, appliedAt),
      );
      const marks = [payWeekOf(one.unpaidSince), ...namedMarks(moves)];
      if (one.owed.length > 0) {
        marks.push(Math.min(...one.owed.map(week => payWeekOf(week.paymentDate))));
      }
      return [one.id, new Date(Math.max(...marks))];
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
 *   hire of them on record, by whichever player; asked only when a time-back moved a mark
 * @returns {Promise<Map<number, import('./unpaidStaffWarning.mjs').UnpaidState>>}
 */
export async function unpaidStates(client, { tableName, userId, staff, rows, readHires }) {
  if (staff.length === 0) {
    return new Map();
  }
  const oldest = new Date(Math.min(...staff.map(one => one.unpaidSince.getTime())));
  const outages = await outagesEverGivenBack(oldest, client);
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
