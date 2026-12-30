/**
 * The rider's "not paid" message (Equoria-gafyt, Equoria-y4oni): what it says, the last day to pay
 * it names, and what that day is read from. Written in the caller's transaction by the week-end
 * settlement, and by hiring back a rider the player still owes (Equoria-w3w36).
 */

import { createNotificationTx } from '../../../utils/notificationService.mjs';
import { hiredStaffFee } from '../../../constants/staffLevels.mjs';
import { lastDayToPay, unpaidStates } from '../../staff/index.mjs';

/** The player is told this rider cannot ride until the week's pay is taken. */
export const riderFeeUnpaidNotificationType = 'riderFeeUnpaid';

/** A missed week still owed: collected with the next payday (owner q131). */
export const riderArrearsOwedStatus = 'missed';

export const riderName = rider => `${rider.firstName} ${rider.lastName}`.trim();

/**
 * The hires of these riders, by whichever player: each writes one line in the ledger naming the
 * rider (riderHireDateRepair.mjs). A rider has no other record of who had them.
 *
 * Only of players with a pay row for one of them, so the ledger is read by player and not through
 * every rider hire in the game (Equoria-ywieu.6). Whoever has none never owed a week, so no time-back
 * met an unpaid mark while they had the rider, and their hire decides nothing.
 */
async function readRiderHires(client, riderIds) {
  const holders = await client.riderSalaryPayment.findMany({
    where: { riderId: { in: riderIds } },
    distinct: ['userId'],
    select: { userId: true },
  });
  const lines = await client.userTransaction.findMany({
    where: {
      userId: { in: holders.map(row => row.userId) },
      category: 'riderHire',
      OR: riderIds.map(id => ({ metadata: { path: ['riderId'], equals: id } })),
    },
    select: { userId: true, createdAt: true, metadata: true },
  });
  return lines.map(line => ({
    staffId: line.metadata.riderId,
    userId: line.userId,
    at: line.createdAt,
  }));
}

/**
 * What decides when each of these unpaid riders of one player leaves, by rider id (unpaidStates in
 * the staff module). One reading for the settlement, the message and the Staff page.
 */
export async function readUnpaidRiderStates(client, { userId, riders }) {
  const unpaid = riders.filter(rider => rider.feeUnpaidSince !== null);
  if (unpaid.length === 0) {
    return new Map();
  }
  const riderIds = unpaid.map(rider => rider.id);
  const rows = await client.riderSalaryPayment.findMany({
    where: {
      riderId: { in: riderIds },
      // Whoever paid a week; the owed ones are this player's own.
      OR: [{ status: 'paid' }, { status: riderArrearsOwedStatus, userId }],
    },
    select: { riderId: true, status: true, paymentDate: true, createdAt: true },
  });
  return unpaidStates(client, {
    tableName: 'riders',
    userId,
    staff: unpaid.map(rider => ({
      id: rider.id,
      unpaidSince: rider.feeUnpaidSince,
      hiredAt: rider.hiredAt ?? rider.createdAt,
    })),
    // Pay Rider takes every owed week or none, so no settled week was ever owed with these.
    rows: rows.map(({ status, ...row }) => ({
      ...row,
      staffId: row.riderId,
      paid: status === 'paid',
    })),
    readHires: () => readRiderHires(client, riderIds),
  });
}

export const unpaidRiderStateTx = async (tx, rider, userId) =>
  (await readUnpaidRiderStates(tx, { userId, riders: [rider] })).get(rider.id);

/** Write the "not paid" notice for the week starting `payWeekStart`; nameLastDayTx follows it. */
export async function writeRiderUnpaidNoticeTx(tx, { rider, userId, payWeekStart }) {
  const payload = {
    riderId: rider.id,
    riderName: riderName(rider),
    weeklyRate: hiredStaffFee(rider),
    payWeekStart: payWeekStart.toISOString(),
    canRide: false,
    graceWeeks: 1,
  };
  const notice = await createNotificationTx(tx, userId, riderFeeUnpaidNotificationType, payload);
  return { payload, noticeId: notice.id };
}

/**
 * Name the last day to pay in a "not paid" notice just written. It depends on the weeks settled
 * with it, so it is worked out after the last of them.
 */
export async function nameLastDayTx(tx, { rider, userId, marked }) {
  const now = new Date();
  const state = await unpaidRiderStateTx(tx, rider, userId);
  const payload = { ...marked.payload, lastDayToPay: lastDayToPay(state, { now, settledAt: now }) };
  await tx.notification.update({ where: { id: marked.noticeId }, data: { payload } });
  return { ...marked, payload };
}

/**
 * Tell a player who has just hired back a rider they still owe (Equoria-w3w36). Letting the rider
 * go wrote the owed week with no message, and the hire itself marks the rider, so no settlement
 * would send one. The caller holds the rider row's lock and has saved the mark.
 *
 * @param {Object} tx
 * @param {{riderId: number, userId: string, unpaidSince: Date}} params
 * @returns {Promise<Object>} the notice's payload, for the live nudge after commit
 */
export async function tellRiderHiredBackTx(tx, { riderId, userId, unpaidSince }) {
  const rider = await tx.rider.findUnique({
    where: { id: riderId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      starLevel: true,
      feeUnpaidSince: true,
      hiredAt: true,
      createdAt: true,
    },
  });
  const marked = await writeRiderUnpaidNoticeTx(tx, { rider, userId, payWeekStart: unpaidSince });
  return (await nameLastDayTx(tx, { rider, userId, marked })).payload;
}
