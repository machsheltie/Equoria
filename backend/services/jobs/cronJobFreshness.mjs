/**
 * Equoria-kjzys: last-success freshness rules shared by the job-health snapshot
 * (cronJobMonitor getHealth / getHealthWithHistory) and the stale-job alert, so
 * both read a job's last finish from the same source.
 */

/**
 * Equoria-ykxd6: newest SUCCESSFUL finish (ms): this process's heartbeat if it
 * succeeded, or block.lastSuccessAt. Errors and skips are not finishes. null if none.
 *
 * @param {Object} block - one job's entry from getHealth()/getHealthWithHistory()
 * @returns {number|null}
 */
export function latestFinishedMs(block) {
  let latest = null;
  if (block.status === 'success' && block.lastFinishedAt) {
    latest = new Date(block.lastFinishedAt).getTime();
  }
  if (block.lastSuccessAt) {
    const ms = new Date(block.lastSuccessAt).getTime();
    if (latest === null || ms > latest) {
      latest = ms;
    }
  }
  return latest;
}

/**
 * Equoria-kjzys: a job is stale when no successful finish is known (in this
 * process or in CronRunLog) or the newest one is older than its staleness budget.
 *
 * @param {Object} block - one job's entry (status, lastFinishedAt, lastSuccessAt)
 * @param {number} nowMs
 * @param {number} stalenessMs
 * @returns {boolean}
 */
export function isStaleBlock(block, nowMs, stalenessMs) {
  const finishedMs = latestFinishedMs(block);
  return finishedMs === null || nowMs - finishedMs > stalenessMs;
}
