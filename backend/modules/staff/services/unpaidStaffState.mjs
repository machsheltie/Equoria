/**
 * What decides when unpaid grooms and riders leave, read from the database (Equoria-y4oni). The
 * rule itself is unpaidStaffWarning.mjs; the grooms and riders modules read their own pay rows and
 * this file adds what the two share: the time-backs and the settlement's own runs.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { startOfGameWeek } from '../../../utils/gameTime.mjs';
import { outagesEverGivenBack } from './timeBackWindows.mjs';

/** The scheduled jobs that settle staff pay weeks. */
const settlementJobs = ['weeklySalaries', 'staffPayCatchUp'];

/** The start of the pay week holding `instant`: old rows are not dated with it. In milliseconds. */
const payWeekOf = instant => startOfGameWeek(instant, 0).getTime();

/** The same for a recorded timestamp: the column's own text, in UTC and without a zone. */
const recordedWeek = value => payWeekOf(new Date(`${value}Z`));

/**
 * How far on time-backs ever moved each unpaid mark, by id. The page named a day counted from there,
 * and that day holds: also when the time-back was undone, or the groom or rider was let go and
 * hired back, which both put the older mark back. Every move is followed, not only those from where
 * the mark is now: undone and then moved less far, it is no longer where the further one began
 * (Equoria-mcazm). The mark began at the oldest owed week, whose row no time-back moves.
 *
 * Only the present debt's moves: a time-back given before the player was told of any week still owed
 * moved the mark of a debt paid since, and the days named for that one went with it.
 */
async function furthestMarks(client, tableName, staff) {
  const changes = await client.timeBackChange.findMany({
    where: { tableName, field: 'feeUnpaidSince', rowId: { in: staff.map(one => String(one.id)) } },
    select: {
      rowId: true,
      oldValue: true,
      newValue: true,
      timeBack: { select: { appliedAt: true } },
    },
  });
  return new Map(
    staff.map(({ id, unpaidSince, owed }) => {
      const ofPaidDebt = ({ timeBack }) =>
        owed.length > 0 && owed.every(week => timeBack.appliedAt < week.createdAt);
      const moves = changes
        .filter(change => change.rowId === String(id) && !ofPaidDebt(change))
        .map(change => [recordedWeek(change.oldValue), recordedWeek(change.newValue)]);
      const marks = new Set([payWeekOf(unpaidSince)]);
      if (owed.length > 0) {
        marks.add(Math.min(...owed.map(week => payWeekOf(week.paymentDate))));
      }
      // A Set also visits what is added on the way.
      for (const mark of marks) {
        moves.filter(([old]) => old === mark).forEach(([, moved]) => marks.add(moved));
      }
      return [id, new Date(Math.max(...marks))];
    }),
  );
}

/**
 * The state of each unpaid groom or rider, by id (UnpaidState in unpaidStaffWarning.mjs).
 *
 * @param {Object} client - Prisma, or a transaction client to read under its locks
 * @param {Object} params
 * @param {'grooms'|'riders'} params.tableName
 * @param {Array<{id: number, unpaidSince: Date, hiredAt?: Date|null}>} params.staff
 * @param {Array<{staffId: number, paid: boolean, paymentDate: Date, createdAt: Date}>} params.rows -
 *   their paid and their owed weeks
 * @returns {Promise<Map<number, import('./unpaidStaffWarning.mjs').UnpaidState>>}
 */
export async function unpaidStates(client, { tableName, staff, rows }) {
  if (staff.length === 0) {
    return new Map();
  }
  const oldest = new Date(Math.min(...staff.map(one => one.unpaidSince.getTime())));
  const outages = await outagesEverGivenBack(oldest, client);
  const rowsOf = (id, paid) => rows.filter(row => row.staffId === id && row.paid === paid);
  const unpaid = staff.map(one => ({ ...one, owed: rowsOf(one.id, false) }));
  const marks = await furthestMarks(client, tableName, unpaid);
  return new Map(
    unpaid.map(({ id, owed, hiredAt = null }) => {
      const paidOn = [hiredAt, ...rowsOf(id, true).map(row => row.paymentDate)]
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
