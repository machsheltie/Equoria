/**
 * Ends the stud listing of every horse under 3 (Equoria-wa1ze).
 *
 * No horse stands at stud before 3. Set-age and time-back end the listing when they make a
 * stallion younger; one made younger by a server that did not still holds his listing and his
 * pending requests, hidden until he turns 3, when both would come back without his owner
 * acting. The nightly aging pass runs this. It asks only "is he listed and under 3?", so a
 * repeat changes nothing and a missed night is caught up by the next.
 *
 * One transaction per horse: the mares' owners who will be told, in ascending id order, then
 * the horse. If a new owner asked between the two, he is left for the next night.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { minActiveAgeYears } from '../../../constants/horseAgePolicy.mjs';
import { listedStudStatuses, studStatuses } from '../../../constants/schema.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import logger from '../../../utils/logger.mjs';
import { finalizeNotificationAfterCommit } from '../../../utils/notificationService.mjs';
import { declinePendingRequestsForSire } from './studRequestCleanup.mjs';

/** @returns {Promise<object[]|null>} the notifications written, or null if he needed nothing */
async function endListingTx(tx, sireId, listedTooYoung) {
  const asking = await tx.breedingRecord.findMany({
    where: { sireId, status: 'PENDING', mareOwnerId: { not: null } },
    select: { mareOwnerId: true },
  });
  const lockedOwnerIds = new Set(asking.map(request => request.mareOwnerId).sort());
  for (const ownerId of lockedOwnerIds) {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${ownerId} FOR NO KEY UPDATE`;
  }
  const claim = await tx.horse.updateMany({
    where: { id: sireId, ...listedTooYoung },
    data: { studStatus: studStatuses.none, studFee: 0 },
  });
  if (claim.count !== 1) {
    return null;
  }
  return declinePendingRequestsForSire(tx, { sireId, reason: 'listingChanged', lockedOwnerIds });
}

/**
 * @param {{ horseIds?: number[]|null, now?: Date }} [params] - `horseIds` null or omitted: every horse
 * @returns {Promise<{ ended: number, failed: number }>}
 */
export async function endYoungStudListings({ horseIds = null, now = new Date() } = {}) {
  const listedTooYoung = {
    dateOfBirth: { gt: birthDateForAge(minActiveAgeYears, now) },
    studStatus: { in: [...listedStudStatuses] },
  };
  const listed = await prisma.horse.findMany({
    where: { ...listedTooYoung, ...(horseIds ? { id: { in: horseIds } } : {}) },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  let ended = 0;
  let failed = 0;
  for (const { id } of listed) {
    try {
      const notifications = await prisma.$transaction(tx => endListingTx(tx, id, listedTooYoung), {
        timeout: 30_000,
      });
      if (notifications) {
        ended += 1;
        for (const note of notifications) {
          finalizeNotificationAfterCommit(note.userId, note.type, note.payload);
        }
      }
    } catch (error) {
      failed += 1;
      logger.error(
        `[youngStudListings] Horse ${id} is under 3 and still listed at stud: ${error.message}`,
      );
    }
  }
  return { ended, failed };
}
