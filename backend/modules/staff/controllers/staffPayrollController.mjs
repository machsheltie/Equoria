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
 * (Equoria-8f5wr, groomPaydayTransaction.mjs). When one cannot start, the payday stops
 * there and the answer is 503 with what was and was not collected; a second run
 * collects the rest. It does not read the job hold: payday works while the jobs are held.
 */

import logger from '../../../utils/logger.mjs';
import { groomPayrollRun } from '../services/groomPayrollPort.mjs';

const serviceBusy = (res, message, data) =>
  res.status(503).json({ success: false, code: 'serviceBusy', message, data });

/** POST /api/v1/staff/payroll/grooms/run */
export async function runGroomPayroll(req, res, next) {
  try {
    logger.info(`[staff] manual groom payday run by ${req.staff.id}`);
    const payday = groomPayrollRun();
    let result;
    try {
      result = await payday();
    } catch (error) {
      // The payday throws only before its first payment.
      logger.error(`[staff] manual groom payday could not start: ${error.message}`);
      return serviceBusy(
        res,
        'The payday could not start, so no fees were collected. Try again in a minute.',
      );
    }
    if (result.notReached > 0) {
      return serviceBusy(
        res,
        `The payday stopped early. Players who paid: ${result.successful}. Already paid: ` +
          `${result.skipped}. Payment failed: ${result.failed}. Not reached: ${result.notReached}; ` +
          'nothing was collected from them and their grooms were not marked unpaid. ' +
          'Run it again in a minute to collect the rest.',
        result,
      );
    }
    return res.json({ success: true, message: 'Groom payday completed', data: result });
  } catch (error) {
    return next(error);
  }
}
