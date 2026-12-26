/**
 * What decides when unpaid grooms and riders leave, read from the database (Equoria-y4oni). The
 * rule itself is unpaidStaffWarning.mjs; the grooms and riders modules read their own pay rows and
 * this file adds what the two share: the time-backs and the settlement's own runs.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { outagesEverGivenBack } from './timeBackWindows.mjs';

/** The scheduled jobs that settle staff pay weeks. */
const settlementJobs = ['weeklySalaries', 'staffPayCatchUp'];

/** A recorded timestamp: the column's own text, in UTC and without a zone. */
const recordedAt = value => new Date(`${value}Z`).getTime();

/**
 * How far on time-backs ever moved each unpaid mark, by id. The page named a day counted from there,
 * and that day holds: also when the time-back was undone, or the groom or rider was let go and
 * hired back, which both put the older mark back.
 */
async function furthestMarks(client, tableName, staff) {
  const changes = await client.timeBackChange.findMany({
    where: { tableName, field: 'feeUnpaidSince', rowId: { in: staff.map(one => String(one.id)) } },
    select: { rowId: true, oldValue: true, newValue: true },
  });
  return new Map(
    staff.map(({ id, unpaidSince }) => {
      const moves = changes
        .filter(change => change.rowId === String(id))
        .map(change => [recordedAt(change.oldValue), recordedAt(change.newValue)]);
      const movedTo = from =>
        Math.max(from, ...moves.filter(([old]) => old === from).map(([, moved]) => moved));
      let mark = unpaidSince.getTime();
      while (movedTo(mark) > mark) {
        mark = movedTo(mark);
      }
      return [id, new Date(mark)];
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
 * @param {boolean} [params.hasPayday]
 * @returns {Promise<Map<number, import('./unpaidStaffWarning.mjs').UnpaidState>>}
 */
export async function unpaidStates(client, { tableName, staff, rows, hasPayday = false }) {
  if (staff.length === 0) {
    return new Map();
  }
  const oldest = new Date(Math.min(...staff.map(one => one.unpaidSince.getTime())));
  const outages = await outagesEverGivenBack(oldest, client);
  const marks = await furthestMarks(client, tableName, staff);
  return new Map(
    staff.map(({ id, hiredAt = null }) => {
      const own = rows.filter(row => row.staffId === id);
      const paidOn = [hiredAt, ...own.filter(row => row.paid).map(row => row.paymentDate)]
        .filter(at => at !== null)
        .map(at => at.getTime());
      const state = {
        unpaidSince: marks.get(id),
        owed: own.filter(row => !row.paid),
        paidAt: paidOn.length > 0 ? new Date(Math.max(...paidOn)) : null,
        outages,
        hasPayday,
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
