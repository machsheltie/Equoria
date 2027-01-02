/**
 * The typed counter columns of a CronRunLog row, read from a job's free-form
 * summary (Equoria-pai1r). The `summary` column keeps the whole summary; these
 * take only what fits them.
 */

/** What a job's record keeps of the result its handler returned (cronJobMonitor.summarizeResult). */
export const summaryFields = Object.freeze([
  'totalProcessed',
  'birthdaysFound',
  'milestonesTriggered',
  'milestonesEvaluated',
  'milestonesSkipped',
  'errors',
  'duration',
  'opened',
  'closed',
  'ridersTicked',
  'trainersTicked',
  'horsesProcessed',
  'horsesScanned',
  'horsesUpdated',
  'flagsRemoved',
  // How many grooms and riders were marked unpaid or left (Equoria-82zoc).
  'staffPay',
  // How many show results the career totals took in (Equoria-yaagy.7).
  'resultsAdded',
]);

/** The counter columns are 4-byte integers. */
const largestColumnValue = 2 ** 31 - 1;

/**
 * Anything but a whole number that fits (a list, text, a fraction) leaves the
 * column empty, because Prisma would refuse the whole row.
 */
function countOrNull(value) {
  return Number.isInteger(value) && Math.abs(value) <= largestColumnValue ? value : null;
}

/**
 * @param {Object|null} summary
 * @param {{ elections: boolean }} options - whether this job's `opened` and
 *   `closed` count elections
 * @returns {Object} the counter fields of `prisma.cronRunLog.create`'s data
 */
export function cronRunLogColumns(summary, { elections }) {
  const electionCounts = elections ? summary : null;
  return {
    horsesProcessed: countOrNull(summary?.horsesProcessed) ?? countOrNull(summary?.totalProcessed),
    birthdaysFound: countOrNull(summary?.birthdaysFound),
    milestonesEvaluated:
      countOrNull(summary?.milestonesEvaluated) ?? countOrNull(summary?.milestonesTriggered),
    electionsOpened: countOrNull(electionCounts?.opened),
    electionsClosed: countOrNull(electionCounts?.closed),
    errorsCount: countOrNull(summary?.errors),
  };
}
