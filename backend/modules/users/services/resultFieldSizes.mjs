/**
 * How many horses a competition result was placed against (Equoria-ywt9y.2).
 *
 * A Conformation Show is placed class by class (owner ruling Q-DESK-880), so a horse alone
 * in its class is 1 of 1 however big the show is. Every other result, and one from before
 * there were classes, was placed against the whole show. A withdrawn horse (null placement)
 * is in no field (Q-DESK-482).
 *
 * A placed horse can have no result row: one deleted while the show was held, or one deleted
 * since, which takes its row with it. Counting rows alone then reads "101st of 100"
 * (Equoria-hzq6b). So each field is the largest of the rows left, the lowest place among them
 * (places run 1 to the size of the field) and the field size the Prestige Event Ledger kept
 * for those horses, which still knows of a last-placed one that has gone. Not known, because
 * nothing records it: a gone last place in a show settled before the ledger, and a class
 * with no result row left at all.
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
        SELECT r."showId", r."statGains"->>'ageClass' AS "ageClass",
          GREATEST(COUNT(*), MAX(r."placement"), MAX(p."fieldSize"))::int AS "horses"
        FROM "competition_results" r
        LEFT JOIN "horse_prestige_events" p
          ON p."showId" = r."showId" AND p."horseId" = r."horseId"
        WHERE r."showId" IN (${Prisma.join(showIds)}) AND r."placement" IS NOT NULL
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
