/**
 * The owner's manual groom payday (Equoria-opdt7, owner ruling 2026-10-28, q262).
 *
 * POST /api/v1/staff/payroll/grooms/run runs behind
 * requireStaffCapability('payroll.run'), which the Owner alone holds, so it needs
 * the emailed staff check-in on this browser. It runs the whole groom collection pass
 * (the same collection the player's Pay Groom button uses); a re-run in the same pay
 * week pays nobody twice. The game no longer runs it on a schedule (Equoria-hc96y).
 *
 * Each player's payment waits for an apply or undo of time given back to end
 * (Equoria-8f5wr, groomPaydayTransaction.mjs). When one cannot start, or a groom whose
 * fee was not paid may still be able to work, the answer is 503 with what is known to be
 * done. A second run in the same pay week puts it right and charges nobody twice; in the next
 * one it collects that week instead. It does not read the job hold: payday works while the jobs
 * are held.
 */

import logger from '../../../utils/logger.mjs';
import { groomPayrollRun } from '../services/groomPayrollPort.mjs';

const serviceBusy = (res, message, data) =>
  res.status(503).json({ success: false, code: 'serviceBusy', message, data });

/**
 * The counts of a payday that could not read the staff list, in the shape processWeeklySalaries
 * returns. `notReached` is null: without the list, nobody knows how many players there are.
 */
const nothingCollected = () => ({
  processed: 0,
  successful: 0,
  failed: 0,
  skipped: 0,
  graced: 0,
  arrearsCollected: 0,
  uncollected: 0,
  notReached: null,
  notMarked: 0,
  released: 0,
  terminated: 0,
  totalAmount: 0,
  errors: [],
});

/**
 * A run pays the week it starts in. What is left of an ended week is settled by the week-end job
 * (weeklySalariesJob.mjs), which takes no coins: it marks the groom or sends it away, or does
 * nothing when that week is not owed.
 */
const runAgain =
  'Try again in a minute. That can finish this payday only until its pay week ends, at midnight Eastern between Saturday and Sunday. ' +
  'After that, a run collects for the new week, also from players who paid for the old one. ' +
  "What was left unpaid is then up to the game's week-end check: it takes no coins, but those grooms may stop working or leave. " +
  'Nobody is charged twice for the same week.';

/**
 * What a payday that did not deal with everyone tells the Owner. It claims only what is known: a
 * payment or a marking that lost its connection may have been saved all the same, and a player is
 * skipped for more than one reason (paid, hired this week, let the groom go), so none is named.
 */
function unfinishedMessage(result) {
  const parts = [
    result.notReached > 0 ? 'The payday stopped early.' : 'The payday is not complete.',
    `Players who paid: ${result.successful}. Skipped: ${result.skipped}. Payment failed or not confirmed: ${result.failed}.`,
  ];
  if (result.notReached > 0) {
    parts.push(
      `Not reached: ${result.notReached}; the payday did not finish with them. Their fees may not have been collected, and their grooms may still be able to work unpaid.`,
    );
  }
  if (result.notMarked > 0) {
    parts.push(`Grooms that may still be able to work unpaid: ${result.notMarked}.`);
  }
  parts.push(runAgain);
  return parts.join(' ');
}

/** POST /api/v1/staff/payroll/grooms/run */
export async function runGroomPayroll(req, res, next) {
  try {
    logger.info(`[staff] manual groom payday run by ${req.staff.id}`);
    const payday = groomPayrollRun();
    let result;
    try {
      result = await payday();
    } catch (error) {
      // The payday throws only before its first payment. A busy database or an undo is expected;
      // anything else may be a fault in the code. inPaydayTransaction has logged the stack of one
      // that came before its step began.
      const message = `[staff] manual groom payday could not start: ${error.message}`;
      if (error.code === 'paydayStepNotStarted') {
        logger.error(message);
      } else {
        logger.error(message, { stack: error.stack });
      }
      return serviceBusy(
        res,
        `The payday could not start, so it collected no fees. ${runAgain}`,
        nothingCollected(),
      );
    }
    if (result.notReached > 0 || result.notMarked > 0) {
      return serviceBusy(res, unfinishedMessage(result), result);
    }
    return res.json({ success: true, message: 'The groom payday ran to its end', data: result });
  } catch (error) {
    return next(error);
  }
}
