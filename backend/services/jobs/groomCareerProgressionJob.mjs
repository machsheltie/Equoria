/**
 * Weekly groom career-progression + auto-retirement job descriptor
 * (Equoria-m9lz1).
 *
 * Registry entry consumed by CronJobService.start(). Delegates to the service's
 * `runGroomCareerProgression()` method, which forwards to the impl in
 * jobs/impl/groomCareerProgression.mjs.
 *
 * Observability matters because a silent failure changes no immediate player
 * action: grooms simply never age out. The shared registry tracks its heartbeat
 * and CronRunLog history. The Monday 09:45 Eastern career pass follows the
 * Sunday pay-week settlement and Monday rider/trainer retirement pass.
 *
 * The advisory lock (`applyLock: true`, Equoria-dx65z) keeps two passes from
 * running at once; a second pass later in the same game week adds no year to a
 * groom already aged (Equoria-bvddn.18). Retirement itself is
 * additionally guarded inside `processRetirement` by a conditional update whose
 * affected-row count must be 1, so even a lock failure cannot produce two
 * retirements or two notifications for one groom.
 */

export default Object.freeze({
  jobName: 'groomCareerProgression',
  // Every Monday at 09:45 Eastern, after payroll. See the header for why the order
  // is load-bearing.
  schedule: '45 9 * * 1',
  applyLock: true,
  run: service => service.runGroomCareerProgression(),
});
