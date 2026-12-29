/**
 * Laurel Gold for the overall Prestige ranks horses reach (Equoria-hmm14.6, Q-DESK-981 A,
 * Q-DESK-1056 A). It is given from the permanent rank rows by the nightly job, never inside a
 * show's payout, so ranks reached before this existed are paid too.
 *
 * Once for each horse and rank, for good: the row's key names both, and it outlives the horse.
 */

import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { laurelGoldByRank } from '../../../constants/themedMaterials.mjs';
import logger from '../../../utils/logger.mjs';

/**
 * The overall ranks whose Laurel Gold is still to be given, `r`, on the result that completed
 * each, `e`, with the player who receives it, `u`: the owner at the run. A result older than that
 * record has neither owner nor run time, and there it is the player who entered the horse. A run
 * time without an owner means nobody owned the horse. A rank with no player to pay is not here.
 */
const owedRanks = Prisma.sql`
  "horse_prestige_ranks" r
  JOIN "horse_prestige_events" e ON e."id" = r."prestigeEventId"
  LEFT JOIN "competition_results" c ON c."showId" = e."showId" AND c."horseId" = e."horseId"
  JOIN "User" u ON u."id" = CASE
    WHEN e."runOwnerId" IS NULL AND e."ranAt" IS NULL THEN c."entrantUserId"
    ELSE e."runOwnerId" END
  WHERE r."scopeKey" = 'overall'
    AND NOT EXISTS (
      SELECT 1 FROM "crafting_material_entries" m
      WHERE m."sourceKey" = 'prestige:' || r."horseId" || ':' || r."rank")`;

/**
 * Pay one horse's ranks in one transaction. It locks the players and never the horse: a trainer
 * hire holds its player and then wants the horse. A player deleted in the meantime is left out.
 *
 * The lock is the one every craft takes, so a craft that has counted the pieces is finished before
 * more arrive, and what it tells the player is left is true. A horse sold between two ranks owes
 * two players: they are taken in the order of lockUserRowsTx (COLLATE "C"), as every payment
 * between two players takes them, so the two never cross.
 *
 * @returns {Promise<Array<{ quantity: number }>>} the rows written now
 */
function payOneHorse(horseId) {
  return prisma.$transaction(
    tx => tx.$queryRaw`
      INSERT INTO "crafting_material_entries"
        ("userId", "material", "quantity", "source", "sourceKey", "showId", "horseId")
      SELECT u."id", 'laurelGold',
             (${JSON.stringify(laurelGoldByRank)}::jsonb ->> r."rank")::int, 'prestigeRank',
             'prestige:' || r."horseId" || ':' || r."rank", e."showId", r."horseId"
      FROM ${owedRanks} AND r."horseId" = ${horseId}
      ORDER BY u."id" COLLATE "C", r."id"
      FOR NO KEY UPDATE OF u
      ON CONFLICT ("sourceKey") DO NOTHING
      RETURNING "quantity"`,
    { timeout: 30_000, maxWait: 10_000 },
  );
}

/**
 * Give the Laurel Gold of every overall rank that has not had it. Repeat-safe: a run that stopped
 * halfway loses nothing, and the next one finds the rest.
 *
 * One horse at a time, like the rank catch-up before it. A horse that cannot be paid is logged
 * and reported in `failed`, and the others go on.
 *
 * @param {{ horseIds?: number[] }} [options] only these horses. An empty list is nobody; only
 *   leaving `horseIds` out means every horse in the game.
 * @returns {Promise<{ ranksPaid: number, piecesGiven: number,
 *   failed: Array<{ horseId: number, message: string }> }>}
 */
export async function grantLaurelGold(options = {}) {
  const { horseIds } = options;
  if (Object.hasOwn(options, 'horseIds') && !Array.isArray(horseIds)) {
    throw new TypeError('horseIds must be a list of horse ids; leave it out for every horse');
  }
  const owed = await prisma.$queryRaw`
    SELECT DISTINCT r."horseId" FROM ${owedRanks}
      ${horseIds ? Prisma.sql`AND r."horseId" = ANY(${horseIds}::int[])` : Prisma.empty}
    ORDER BY r."horseId"`;
  const report = { ranksPaid: 0, piecesGiven: 0, failed: [] };
  for (const { horseId } of owed) {
    try {
      for (const { quantity } of await payOneHorse(horseId)) {
        report.ranksPaid += 1;
        report.piecesGiven += quantity;
      }
    } catch (error) {
      logger.error(`[laurelGold] Horse ${horseId} could not be paid: ${error.message}`);
      report.failed.push({ horseId, message: error.message });
    }
  }
  if (report.ranksPaid > 0) {
    logger.info(`[laurelGold] ${report.piecesGiven} pieces for ${report.ranksPaid} Prestige ranks`);
  }
  return report;
}
