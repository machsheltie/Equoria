/**
 * How many horses a competition result was placed against (Equoria-ywt9y.2).
 *
 * A Conformation Show is placed class by class (owner ruling Q-DESK-880), so a horse alone
 * in its class is 1 of 1 however big the show is. Every other result, and one from before
 * there were classes, was placed against the whole show. A withdrawn horse (null placement)
 * is in no field (Q-DESK-482).
 */

import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { statGainsObject } from '../rules/storedStatGains.mjs';

/**
 * @param {number[]} showIds
 * @returns {Promise<{ ofShow: (showId: number) => number,
 *   ofResult: (result: { showId: number, statGains: unknown }) => number }>}
 */
export async function getResultFieldSizes(showIds) {
  const rows = showIds.length
    ? await prisma.$queryRaw`
        SELECT "showId", "statGains"->>'ageClass' AS "ageClass", COUNT(*)::int AS "horses"
        FROM "competition_results"
        WHERE "showId" IN (${Prisma.join(showIds)}) AND "placement" IS NOT NULL
        GROUP BY 1, 2`
    : [];
  const ofShow = showId =>
    rows.filter(r => r.showId === showId).reduce((sum, r) => sum + r.horses, 0);
  return {
    ofShow,
    ofResult: ({ showId, statGains }) => {
      const ageClass = statGainsObject(statGains)?.ageClass;
      return ageClass
        ? (rows.find(r => r.showId === showId && r.ageClass === ageClass)?.horses ?? 0)
        : ofShow(showId);
    },
  };
}
