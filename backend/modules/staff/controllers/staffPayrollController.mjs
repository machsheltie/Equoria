/**
 * The owner's manual groom payday (Equoria-opdt7, owner ruling 2026-10-28, q262).
 *
 * POST /api/v1/staff/payroll/grooms/run runs behind
 * requireStaffCapability('payroll.run'), which the Owner alone holds, so it needs
 * the emailed staff check-in on this browser. It runs the whole groom collection pass
 * (the same collection the player's Pay Groom button uses); a re-run in the same pay
 * week pays nobody twice. The game no longer runs it on a schedule (Equoria-hc96y).
 *
 * It runs behind the nightly-job barrier in shared mode (Equoria-8f5wr), as a job run and
 * Run Show do: an undo of time given back takes a player's grooms in more than one pass, so
 * beside it the two could deadlock. It does not read the job hold: payday works while the
 * jobs are held. An apply or undo asked for during a payday is refused (409 jobsRunning).
 */

import logger from '../../../utils/logger.mjs';
import { withAdmission } from '../../../utils/cronLock.mjs';
import { groomPayrollRun } from '../services/groomPayrollPort.mjs';
import { takeJobBarrierSharedTx } from '../services/jobHoldService.mjs';

/** POST /api/v1/staff/payroll/grooms/run */
export async function runGroomPayroll(req, res, next) {
  let admitted = false;
  try {
    logger.info(`[staff] manual groom payday run by ${req.staff.id}`);
    // One barrier transaction for the whole run, not one per player: an undo may run for
    // longer than a player's pay transaction lasts, and the payday would then mark their
    // grooms unpaid.
    const { result } = await withAdmission(() => groomPayrollRun()(), {
      admit: async tx => {
        await takeJobBarrierSharedTx(tx);
        admitted = true;
        return true;
      },
    });
    return res.json({ success: true, message: 'Groom payday completed', data: result });
  } catch (error) {
    if (admitted) {
      return next(error);
    }
    logger.error(`[staff] manual groom payday could not start: ${error.message}`);
    return res.status(503).json({
      success: false,
      code: 'serviceBusy',
      message: 'The server is busy, so the payday did not start. Try again in a minute.',
    });
  }
}
