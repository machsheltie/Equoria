/**
 * Rider pool fill job descriptor (Equoria-cs5sh.5, owner rulings Q-DESK-873 B and
 * Q-DESK-979 A: 20 new riders waiting, 5 of each personality).
 *
 * Tops up the shared pool of riders nobody has hired yet. A safety net: the server fills
 * the pool when it starts (server.mjs) and a hire replaces the new rider it takes, so most
 * nights this adds nobody. It never removes a rider.
 *
 * The job must not be named `riderPool:newcomers`: the fill takes the lock of that name
 * while the runner holds the job's own, so the fill would wait for itself.
 *
 * Schedule: 00:55 Eastern, a minute no other job starts on. 30h staleness, like the other
 * daily jobs.
 */
import { fillRiderPool } from '../../modules/riders/index.mjs';

/** A failure propagates, so the cron monitor records the run as an error. */
export async function runRiderPoolFill(service) {
  // The cron runner passes its service, whose method of this name runs the job (Equoria-04u2j).
  if (service?.runRiderPoolFill) {
    return service.runRiderPoolFill();
  }
  return { added: await fillRiderPool() };
}

export default Object.freeze({
  jobName: 'riderPoolFill',
  schedule: '55 0 * * *',
  applyLock: true,
  staleAfterMs: 30 * 60 * 60 * 1000,
  run: runRiderPoolFill,
});
