/**
 * The Premium Shop's barn space (Equoria-li9s4.8), mounted at /api/v1/premium-shop.
 *
 *   GET  /barn-space → the price, the player's barn spaces and how many of them have a barn
 *   POST /barn-space → { price }: buy one more. `price` is the price the button showed; the
 *                      Idempotency-Key header names the press
 *
 * It lives here, not in economy: horses imports economy, so not the other way.
 */

import express from 'express';
import { authenticateToken } from '../../../middleware/auth.mjs';
import {
  mutationRateLimiter,
  queryRateLimiter,
} from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import logger from '../../../utils/logger.mjs';
import { RetryableTransactionError } from '../../../utils/retryableTransaction.mjs';
import {
  PremiumTokenRefusedError,
  PriceChangedError,
  requestKeyRefusal,
  sendPriceChanged,
} from '../../economy/index.mjs';
import {
  BarnSpaceRefusedError,
  buyBarnSpace,
  getBarnSpaceOffer,
} from '../services/barnSpacePurchase.mjs';
import { rejectPollutedRequest } from './_validators.mjs';

const router = express.Router();

router.get(
  '/barn-space',
  queryRateLimiter,
  authenticateToken,
  rejectPollutedRequest,
  async (req, res) => {
    try {
      const data = await getBarnSpaceOffer(req.user.id);
      return res.status(200).json({ success: true, data });
    } catch (error) {
      logger.error(`[barnSpaceRoutes GET /barn-space] Error: ${error.message}`);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  },
);

/** Answers a refused or failed purchase; nothing was charged in any of them. */
function sendPurchaseError(res, error) {
  if (error instanceof PriceChangedError) {
    return sendPriceChanged(res, error);
  }
  if (error instanceof BarnSpaceRefusedError || error instanceof PremiumTokenRefusedError) {
    return res
      .status(error.statusCode)
      .json({ success: false, message: error.message, data: { code: error.code } });
  }
  if (error instanceof RetryableTransactionError) {
    return res.status(error.statusCode).json({ success: false, message: error.message });
  }
  logger.error(`[barnSpaceRoutes POST /barn-space] Error: ${error.message}`);
  return res.status(500).json({ success: false, message: 'Internal server error' });
}

router.post(
  '/barn-space',
  mutationRateLimiter,
  authenticateToken,
  rejectPollutedRequest,
  async (req, res) => {
    const requestKey = req.get('Idempotency-Key');
    const refusal = requestKeyRefusal(requestKey);
    if (refusal) {
      return res.status(refusal.status).json({ success: false, message: refusal.message });
    }
    try {
      const data = await buyBarnSpace({
        userId: req.user.id,
        price: req.body?.price,
        requestKey,
      });
      // True for a repeat as well: it says what was bought, not what the player has now.
      return res
        .status(200)
        .json({ success: true, message: 'You bought one more barn space.', data });
    } catch (error) {
      return sendPurchaseError(res, error);
    }
  },
);

export default router;
