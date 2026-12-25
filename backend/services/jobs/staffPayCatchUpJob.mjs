/**
 * Staff pay catch-up job descriptor (Equoria-82zoc, Equoria-qpqb3).
 *
 * The Sunday job (weeklySalariesJob.mjs) settles the staff pay week that has just ended. This one
 * does the same work every day, and the server does it once when it starts, so a Sunday the server
 * missed, or a pass that failed, is made up the same day or the next. On a day with nothing left to
 * settle it changes nothing. Takes no money.
 *
 * Schedule: 00:17 Eastern, a minute no other job starts on, ten minutes after the Sunday job so it
 * is also that job's first retry. It shares that job's lock: the Sunday job, this one and a server
 * that is starting never settle at the same time.
 */
import { settleStaffPayWeeks } from './impl/staffPayWeeks.mjs';

export async function runStaffPayCatchUp(service) {
  // The cron runner passes its service, whose method of this name runs the job (Equoria-04u2j).
  if (service?.runStaffPayCatchUp) {
    return service.runStaffPayCatchUp();
  }
  return settleStaffPayWeeks();
}

export default Object.freeze({
  jobName: 'staffPayCatchUp',
  schedule: '17 0 * * *',
  applyLock: true,
  lockKey: 'cronJobService:weeklySalaries',
  staleAfterMs: 30 * 60 * 60 * 1000,
  run: runStaffPayCatchUp,
});
