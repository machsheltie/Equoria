/**
 * When a player's unpaid grooms leave: the one reading behind the settlement, the "not paid"
 * message and the Staff page (Equoria-y4oni). Reads only; groomFeeArrearsService.mjs acts on it.
 */

import { unpaidStates } from '../../staff/index.mjs';
import { arrearsOwedStatuses, arrearsSettledStatus } from './groomFeeBasisService.mjs';

/**
 * What decides when each of these unpaid grooms of one player leaves, by groom id (unpaidStates in
 * the staff module). One reading for the settlement, the message and the Staff page.
 *
 * @param {Object} client - Prisma, or a transaction client to read under its locks
 * @param {{userId: string, grooms: Array<{id: number, feeUnpaidSince: Date|null}>}} params
 */
export async function readUnpaidGroomStates(client, { userId, grooms }) {
  const unpaid = grooms.filter(groom => groom.feeUnpaidSince !== null);
  if (unpaid.length === 0) {
    return new Map();
  }
  const groomId = { in: unpaid.map(groom => groom.id) };
  const rows = await client.groomSalaryPayment.findMany({
    where: {
      userId,
      groomId,
      paymentType: 'weeklySalary',
      status: { in: ['paid', arrearsSettledStatus, ...arrearsOwedStatuses] },
    },
    select: { groomId: true, status: true, paymentDate: true, createdAt: true, updatedAt: true },
  });
  const engagements = await client.groomEngagement.findMany({
    where: { groomId },
    select: { groomId: true, userId: true, startedAt: true, endedAt: true },
  });
  const present = engagements.filter(row => row.userId === userId && row.endedAt === null);
  const hiredAt = new Map(present.map(row => [row.groomId, row.startedAt]));
  return unpaidStates(client, {
    tableName: 'grooms',
    userId,
    staff: unpaid.map(({ id, feeUnpaidSince }) => ({
      id,
      unpaidSince: feeUnpaidSince,
      hiredAt: hiredAt.get(id),
    })),
    rows: rows.map(({ status, updatedAt, ...row }) => ({
      ...row,
      staffId: row.groomId,
      paid: status === 'paid',
      settledAt: status === arrearsSettledStatus ? updatedAt : null,
    })),
    readHires: async () =>
      engagements.map(row => ({ staffId: row.groomId, userId: row.userId, at: row.startedAt })),
  });
}
