/**
 * The Breeding Specialist's own desk (Equoria-omqzc.6): a price, open or closed, and how many
 * reports they have written. Of the orders they learn that number and nothing else (Q-DESK-633 B).
 *
 * Who holds the job, and changing it, is the job board's work: here only `holdsJob` is asked. When
 * Premium ends or the job changes nothing is written; the lists and orders ask `holdsJob` too.
 *
 * Lock order: the player's User row, then the specialist's row, as an order takes them.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { maxPostgresInt } from '../../../constants/postgresInt.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { holdsJob } from '../../economy/index.mjs';
import { BookingRefusal } from './studBookingShared.mjs';

/** Before the first save: free, and closed. */
const unsavedDesk = Object.freeze({ price: 0, isOpen: false });

/** Any whole price, free included (Q-DESK-631 A). A number, never the text "80". */
export const isReportPrice = price =>
  Number.isInteger(price) && price >= 0 && price <= maxPostgresInt;

async function requireSpecialist(client, userId) {
  if (!(await holdsJob(client, userId, 'breeder', new Date()))) {
    throw new BookingRefusal(403, {
      success: false,
      message: 'Only a Breeding Specialist can do this.',
      data: { code: 'notSpecialist' },
    });
  }
}

async function shownDesk(client, desk) {
  const { price, isOpen } = desk ?? unsavedDesk;
  const reportsWritten = desk
    ? await client.specialistReport.count({ where: { specialistId: desk.id } })
    : 0;
  return { price, isOpen, reportsWritten };
}

/**
 * The player's own desk. A plain read.
 * @param {string} userId - the signed-in player
 * @returns {Promise<{ price: number, isOpen: boolean, reportsWritten: number }>}
 * @throws {BookingRefusal} when they do not hold the job now
 */
export async function readDesk(userId) {
  await requireSpecialist(prisma, userId);
  return shownDesk(prisma, await prisma.breedingSpecialist.findUnique({ where: { userId } }));
}

/**
 * Save the price and open or close. It counts for orders made afterwards.
 * @param {string} userId - the signed-in player
 * @param {{ price: number, isOpen: boolean }} desk - checked by the route
 * @returns {ReturnType<typeof readDesk>}
 * @throws {BookingRefusal} when they do not hold the job now; nothing has changed
 */
export async function saveDesk(userId, { price, isOpen }) {
  return withRetryableTxMapping(
    prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
      await requireSpecialist(tx, userId);
      const desk = await tx.breedingSpecialist.upsert({
        where: { userId },
        create: { userId, price, isOpen },
        update: { price, isOpen },
      });
      return shownDesk(tx, desk);
    }),
  );
}
