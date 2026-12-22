/**
 * Repair of Rider.hiredAt after a deploy overlap (Equoria-cs5sh.3, Codex r81 finding 2).
 *
 * A server from before hiredAt can still take hires for a moment while its replacement
 * starts, or for longer after a rollback. It leaves the column alone, so a rider hired from
 * the pool keeps the previous holder's date, or none. Every pool or offer hire, by either
 * server, also writes a 'riderHire' ledger row naming the rider in the same transaction:
 * that row says when the rider was really hired.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';

/**
 * Give every rider whose latest recorded hire is later than its hire date (or that has no
 * date) the time of that hire. One statement; a date only ever moves forward, so running it
 * again changes nothing, and a hire committing meanwhile keeps its own newer date.
 *
 * The minute's margin: this server's ledger row is written a moment AFTER hiredAt, in the
 * same transaction. Taking that time could carry a hire just before midnight into the next
 * pay week.
 *
 * @returns {Promise<number>} how many riders were corrected
 */
export function repairRiderHireDates() {
  return prisma.$executeRaw`
    UPDATE "riders" r SET "hiredAt" = h."hiredAt"
    FROM (
      SELECT "metadata"->>'riderId' AS "riderId", MAX("createdAt") AS "hiredAt"
      FROM "user_transactions"
      WHERE "category" = 'riderHire'
      GROUP BY 1
    ) h
    WHERE h."riderId" = r."id"::text
      AND (r."hiredAt" IS NULL OR r."hiredAt" < h."hiredAt" - INTERVAL '1 minute')`;
}
