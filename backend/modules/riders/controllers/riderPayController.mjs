/**
 * Pay Rider routes' handlers (Equoria-hc96y). Owner rulings 2026-10-28 and 2026-10-29
 * (q268): payday is a player action, any time during the week; the week ends Sunday
 * midnight Eastern.
 */

import { PriceChangedError, sendPriceChanged } from '../../economy/index.mjs';
import {
  RiderPayRefusal,
  getRiderPayStatus,
  payRider,
} from '../services/riderPlayerPayService.mjs';

/** GET /api/v1/riders/pay-status */
export async function getRiderPayStatusHandler(req, res, next) {
  try {
    const data = await getRiderPayStatus(req.user.id);
    return res.json({ success: true, message: 'Rider pay retrieved', data });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/v1/riders/:id/pay — answers with the refreshed pay state.
 * Body: { price }, the amount the button showed; any other, or none, is refused with 409
 * `priceChanged` and nothing is paid (Equoria-6ylxn.2).
 */
export async function payRiderHandler(req, res, next) {
  try {
    const shownAmount = req.body?.price ?? null;
    const paid = await payRider(req.user.id, Number(req.params.id), new Date(), shownAmount);
    const data = await getRiderPayStatus(req.user.id);
    return res.json({ success: true, message: 'Rider paid', data: { ...data, paid } });
  } catch (error) {
    if (error instanceof PriceChangedError) {
      return sendPriceChanged(res, error);
    }
    if (error instanceof RiderPayRefusal) {
      return res
        .status(error.status)
        .json({ success: false, code: error.code, message: error.message });
    }
    return next(error);
  }
}
