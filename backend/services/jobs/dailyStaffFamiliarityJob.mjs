/**
 * Daily horse–staff familiarity job descriptor (Equoria-40uae, owner ruling
 * 2026-12-02).
 *
 * Registry entry consumed by CronJobService.start(). Delegates to the service's
 * `accrueStaffFamiliarity()` method, which runs the horses module's
 * accrueAssignedStaffFamiliarity: every rider and trainer actively assigned to a
 * horse on its owner's staff gains that pair's familiarity for the Eastern game
 * day. Groom pairs are not accrued here: grooms never work on their own (owner
 * ruling 2026-10-20), so a groom pair grows when the player presses
 * "groom horse".
 *
 * Schedule: 00:20 Eastern, early in the new game day, on a minute no other job in
 * either registry starts on. Advisory-locked so only one replica runs it; the
 * per-pair game-day guard keeps a re-run from accruing a pair twice. 30h
 * staleness, like the other daily jobs.
 */

export default Object.freeze({
  jobName: 'dailyStaffFamiliarity',
  schedule: '20 0 * * *',
  applyLock: true,
  staleAfterMs: 30 * 60 * 60 * 1000,
  run: service => service.accrueStaffFamiliarity(),
});
