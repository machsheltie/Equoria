/**
 * Weekly staff pay-week end (Equoria-hc96y; scheduled by CronJobService.start()).
 *
 * Owner rulings 2026-10-28 (q262/q265 notes) and 2026-10-29 (q268): payday is a player
 * action — the player presses Pay Groom / Pay Rider any time during the week — and the
 * week ends Sunday midnight Eastern, then the unpaid rules apply. So this job TAKES NO
 * MONEY. Just after Sunday 00:00 Eastern it settles the pay week that has just ended:
 * every groom or rider left unpaid for it gets the existing consequence (the week is
 * owed and they cannot work or ride until paid; one already unpaid for an earlier week
 * leaves for the hiring pool).
 *
 * Old contract: every Monday 09:00 Eastern this job took every groom's and rider's
 * weekly pay from the player automatically. The owner's manual groom payday (q262,
 * POST /api/v1/staff/payroll/grooms/run behind the emailed staff check-in) is unchanged.
 *
 * It also settles the weeks before that one which the server missed or a failed pass left behind
 * (Equoria-82zoc, Equoria-qpqb3); staffPayCatchUpJob.mjs and the start of the server do the same.
 *
 * The job name and lock key are kept so the heartbeat history and health checks carry on.
 */

import { settleStaffPayWeeks } from './impl/staffPayWeeks.mjs';

/**
 * Settle the ended pay weeks. The passes that failed are in `failed`; through the cron service the
 * run then fails, so it is recorded as an error.
 */
export async function runSalaryProcessing(service) {
  // The cron runner passes its service, whose method of this name runs the job (Equoria-04u2j).
  if (service?.runSalaryProcessing) {
    return service.runSalaryProcessing();
  }
  return settleStaffPayWeeks();
}

export default Object.freeze({
  jobName: 'weeklySalaries',
  // Sunday 00:07 Eastern: just after the pay week ends at Sunday midnight. Not 00:05 —
  // that minute is dailyHorseAging's, and the cron collision sentinel keeps every
  // locked job on its own start minute (Equoria-bvddn.15). 00:07 is free every day.
  schedule: '7 0 * * 0',
  applyLock: true,
  lockKey: 'cronJobService:weeklySalaries',
  // Heartbeat staleness budget (Equoria-cmw85.9): 168h period + 24h tolerance, as the primary registry.
  staleAfterMs: 192 * 60 * 60 * 1000,
  run: runSalaryProcessing,
});
