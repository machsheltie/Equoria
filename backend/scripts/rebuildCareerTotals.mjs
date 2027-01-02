/**
 * rebuildCareerTotals.mjs (Equoria-yaagy.7)
 *
 * Empties the stored career totals and counts them again from every show result
 * (modules/leaderboards/services/careerTotals.mjs). Use it after results or horses were deleted by
 * hand. The boards read the results the tables do not hold yet, so no board is wrong while it runs.
 *
 * It holds the careerTotalsFold job's own lock: it refuses while the job runs, and a run of the job
 * that falls due meanwhile is skipped. If it stops halfway, leave the rest to the next run of that
 * job, which goes on from there. Running this again also gives the right totals, but it empties the
 * tables and counts from the first result.
 *
 * Usage (never against production without the owner's say-so):
 *   node backend/scripts/rebuildCareerTotals.mjs           # says what the tables hold, writes nothing
 *   node backend/scripts/rebuildCareerTotals.mjs --apply   # empties and counts again
 */

import { fileURLToPath } from 'node:url';
import prisma from '../../packages/database/prismaClient.mjs';
import { rebuildCareerTotals } from '../modules/leaderboards/index.mjs';
import careerTotalsFoldJob from '../services/jobs/careerTotalsFoldJob.mjs';
import { withAdvisoryLock } from '../utils/cronLock.mjs';

async function heldNow() {
  const [held] = await prisma.$queryRaw`
    SELECT (SELECT COUNT(*) FROM "playerCareerTotals")::int AS "players",
           (SELECT COUNT(*) FROM "horseCareerTotals")::int AS "horses",
           (SELECT COUNT(*) FROM "horseEntrantPrizes")::int AS "prizes",
           (SELECT "lastResultId" FROM "careerTotalsMark" WHERE "id" = 1) AS "lastResultId"`;
  return held;
}

/** The rebuild under the job's lock; rejects with nothing written while the job runs. */
export async function rebuildAlone() {
  const { acquired, result } = await withAdvisoryLock(careerTotalsFoldJob.jobName, () =>
    rebuildCareerTotals(),
  );
  if (!acquired) {
    throw new Error(
      'Refused: the careerTotalsFold job, or another rebuild, is running. Nothing was written. ' +
        'Run this again when it has ended.',
    );
  }
  return result;
}

async function main() {
  console.log('Held now:', await heldNow());
  if (!process.argv.includes('--apply')) {
    console.log('Nothing was written. Add --apply to count the totals again.');
    return;
  }
  const { results } = await rebuildAlone();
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
