/**
 * Rider pool fill job descriptor (Equoria-cs5sh.5, owner rulings Q-DESK-873 B and
 * Q-DESK-979 A: 20 new riders waiting, 5 of each personality).
 *
 * Tops up the shared pool of riders nobody has hired yet: the server fills the pool when it
 * starts (server.mjs) and a hire replaces the new rider it takes.
 *
 * Every Monday (Eastern) the new riders who have waited 7 days or more first move on
 * (Equoria-cs5sh.11). The job runs every night so a missed Monday (a deploy, an outage) is
 * made up the next night; the other nights of the week remove nobody.
 *
 * The job must not be named `riderPool:newcomers`: the change takes the lock of that name
 * while the runner holds the job's own, so it would wait for itself.
 *
 * Schedule: 00:55 Eastern, a minute no other job starts on. 30h staleness, like the other
 * daily jobs.
 */
import { rotateRiderPool } from '../../modules/riders/index.mjs';

/** A failure propagates, so the cron monitor records the run as an error. */
export async function runRiderPoolFill(input) {
  // The cron runner passes its service, whose method of this name runs the job (Equoria-04u2j).
  if (input?.runRiderPoolFill) {
    return input.runRiderPoolFill();
  }
  // Only a real Date is honoured as the clock.
  const now = input?.now instanceof Date ? input.now : undefined;
  const { added } = await rotateRiderPool({ now });
  return { added };
}

export default Object.freeze({
  jobName: 'riderPoolFill',
  schedule: '55 0 * * *',
  applyLock: true,
  staleAfterMs: 30 * 60 * 60 * 1000,
  run: runRiderPoolFill,
});
