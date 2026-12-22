/**
 * Stores the grown sex of horses that have turned 3 (Equoria-wa1ze).
 *
 * Pages already say Mare or Stallion from the birthday on (liveHorseSex), and the
 * breeding rules go by sex group and birth date; this brings the stored word into
 * line. It asks only "still stored Filly or Colt, and 3 or older?", so a night the
 * job missed is caught up by the next one and a repeat changes nothing.
 *
 * One statement writes the `sex` column and nothing else. Rows are locked in
 * ascending id order, the repository's lock order for several horses.
 */

import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { minActiveAgeYears } from '../../../constants/horseAgePolicy.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';

/**
 * @param {{ horseIds?: number[]|null, now?: Date }} [params] - `horseIds` null or omitted: every horse
 * @returns {Promise<number>} how many horses were changed
 */
export async function writeGrownHorseSexes({ horseIds = null, now = new Date() } = {}) {
  // A plain date string: a Date parameter would be cast in the database session's zone.
  const bornOnOrBefore = birthDateForAge(minActiveAgeYears, now).toISOString().slice(0, 10);
  const scope = horseIds ? Prisma.sql`AND "id" = ANY(${horseIds}::int[])` : Prisma.empty;
  return prisma.$executeRaw`
    WITH "grown" AS (
      SELECT "id" FROM "horses"
      WHERE "sex" IN ('Filly', 'Colt') AND "dateOfBirth" <= ${bornOnOrBefore}::date ${scope}
      ORDER BY "id"
      FOR NO KEY UPDATE
    )
    UPDATE "horses" SET "sex" = CASE "sex" WHEN 'Filly' THEN 'Mare' ELSE 'Stallion' END
    FROM "grown"
    WHERE "horses"."id" = "grown"."id"`;
}
