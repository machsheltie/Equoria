/**
 * Monthly Premium Tokens job descriptor (Equoria-hoawb.2, owner ruling Q-DESK-980 A).
 *
 * Gives each Premium member the tokens of every token day that has come and is not paid yet. A
 * missed night is made up the next; payMembershipTokens pays each day once, so a run with nothing
 * due pays nothing.
 *
 * Schedule: 00:50 Eastern, a free minute early in the new game day. Advisory-locked so one replica
 * runs it. 30h staleness, like the other daily jobs.
 */
import { payMembershipTokens } from '../../modules/economy/index.mjs';

/**
 * A job-wide failure propagates, so the cron monitor records the run as an error. One member who
 * could not be paid is counted in `errors` and does not fail the run.
 */
export function runMembershipTokens(input) {
  // The cron runner passes its service, whose method of this name runs the job (Equoria-04u2j).
  if (input?.runMembershipTokens) {
    return input.runMembershipTokens();
  }
  // Only a real player-id array and a real Date are honoured (tests own their fixtures that way).
  const { now, userIds } = input ?? {};
  return payMembershipTokens({
    now: now instanceof Date ? now : undefined,
    userIds: Array.isArray(userIds) ? userIds : undefined,
  });
}

export default Object.freeze({
  jobName: 'membershipTokens',
  schedule: '50 0 * * *',
  applyLock: true,
  lockKey: 'cronJobService:membershipTokens',
  staleAfterMs: 30 * 60 * 60 * 1000,
  run: runMembershipTokens,
});
