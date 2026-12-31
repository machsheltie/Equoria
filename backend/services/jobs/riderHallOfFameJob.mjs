/**
 * Rider Hall of Fame job descriptor (Equoria-75ypl.1, owner rulings Q-DESK-1275 A, Q-DESK-1287 A).
 *
 * On the 1st of each month the rider of the month that ended joins the Hall. The job runs every
 * night so a missed 1st (a deploy, an outage) is made up the next, and so a month that waits for
 * a show still to be settled, or that failed, is taken up again. chooseRidersOfTheMonth decides
 * each month once, so the other nights write nothing.
 *
 * Schedule: 00:45 Eastern, a free minute early in the new game day. Advisory-locked so one replica
 * runs it. 30h staleness, like the other daily jobs.
 */
import logger from '../../utils/logger.mjs';
import { chooseRidersOfTheMonth } from '../../modules/riders/index.mjs';

/** A failure propagates, so the cron monitor records the run as an error, not a success. */
export async function runRiderHallOfFame(input) {
  // The cron runner passes its service, whose method of this name runs the job (Equoria-04u2j).
  if (input?.runRiderHallOfFame) {
    return input.runRiderHallOfFame();
  }
  // Only a real Date is honoured as the clock.
  const now = input?.now instanceof Date ? input.now : undefined;
  const result = await chooseRidersOfTheMonth({ now });
  logger.info(
    `[riderHallOfFame] ${result.chosen} months closed with a rider, ${result.empty} with nobody`,
  );
  return result;
}

export default Object.freeze({
  jobName: 'riderHallOfFame',
  schedule: '45 0 * * *',
  applyLock: true,
  lockKey: 'cronJobService:riderHallOfFame',
  staleAfterMs: 30 * 60 * 60 * 1000,
  run: runRiderHallOfFame,
});
