/**
 * Stores the sex word that goes with each horse's age (Equoria-wa1ze): Mare or
 * Stallion from 3, Filly or Colt before.
 *
 * Pages already say Mare or Stallion from the 3rd birthday on (liveHorseSex), and the
 * breeding rules go by sex group and birth date; this brings the stored word into
 * line. It asks only "does the word disagree with the birth date?", so a night the
 * job missed is caught up by the next one and a repeat changes nothing. A horse under
 * 3 still stored Mare or Stallion was made younger by a server that did not change the
 * word. Any other stored sex is left alone.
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
  const grownIfBornBy = birthDateForAge(minActiveAgeYears, now).toISOString().slice(0, 10);
  const scope = horseIds ? Prisma.sql`AND "id" = ANY(${horseIds}::int[])` : Prisma.empty;
  return prisma.$executeRaw`
    WITH "wrong" AS (
      SELECT "id" FROM "horses"
      WHERE (("sex" IN ('Filly', 'Colt') AND "dateOfBirth" <= ${grownIfBornBy}::date)
        OR ("sex" IN ('Mare', 'Stallion') AND "dateOfBirth" > ${grownIfBornBy}::date)) ${scope}
      ORDER BY "id"
      FOR NO KEY UPDATE
    )
    UPDATE "horses" SET "sex" = CASE "sex"
      WHEN 'Filly' THEN 'Mare' WHEN 'Colt' THEN 'Stallion'
      WHEN 'Mare' THEN 'Filly' WHEN 'Stallion' THEN 'Colt'
      ELSE "sex" END
    FROM "wrong"
    WHERE "horses"."id" = "wrong"."id"`;
}
