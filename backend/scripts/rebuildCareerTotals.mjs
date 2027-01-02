/**
 * rebuildCareerTotals.mjs (Equoria-yaagy.7)
 *
 * Empties the stored career totals and counts them again from every show result
 * (modules/leaderboards/services/careerTotals.mjs). Use it after results or horses were deleted by
 * hand. The boards read the results the tables do not hold yet, so no board is wrong while it runs,
 * and a run that stops halfway is finished by the careerTotalsFold job or by running this again.
 *
 * Usage (never against production without the owner's say-so):
 *   node backend/scripts/rebuildCareerTotals.mjs           # says what the tables hold, writes nothing
 *   node backend/scripts/rebuildCareerTotals.mjs --apply   # empties and counts again
 */

import { fileURLToPath } from 'node:url';
import prisma from '../../packages/database/prismaClient.mjs';
import { rebuildCareerTotals } from '../modules/leaderboards/index.mjs';

async function heldNow() {
  const [held] = await prisma.$queryRaw`
    SELECT (SELECT COUNT(*) FROM "playerCareerTotals")::int AS "players",
           (SELECT COUNT(*) FROM "horseCareerTotals")::int AS "horses",
           (SELECT COUNT(*) FROM "horseEntrantPrizes")::int AS "prizes",
           (SELECT "lastResultId" FROM "careerTotalsMark" WHERE "id" = 1) AS "lastResultId"`;
  return held;
}

async function main() {
  console.log('Held now:', await heldNow());
  if (!process.argv.includes('--apply')) {
    console.log('Nothing was written. Add --apply to count the totals again.');
    return;
  }
  const { results } = await rebuildCareerTotals();
  console.log(`Counted ${results} results. Held now:`, await heldNow());
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    await main();
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}
