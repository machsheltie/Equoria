/**
 * The Premium Shop's shades for a horse (Equoria-li9s4.4, Equoria-li9s4.5), mounted at
 * /api/v1/premium-shop.
 *
 *   GET  /horses/:id/shades → the other shades this horse can be given, each as color name and
 *                             picture; an empty list when there are none
 *   POST /horses/:id/shade  → { colorName, price }: buy one of them. `price` is the price the
 *                             button showed; the Idempotency-Key header names the press
 *
 * The POST is refused while the shop is closed (economy's premiumShopSwitch.mjs).
 *
 * It lives here, not in economy: horses imports economy, so not the other way. Owner-only: one
 * 404 for a missing horse and for someone else's.
 */

import express from 'express';
import { authenticateToken } from '../../../middleware/auth.mjs';
import { requireOwnership } from '../../../middleware/ownership.mjs';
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
  requirePremiumShopOpen,
  sendPriceChanged,
} from '../../economy/index.mjs';
import { getShadeOffer } from '../services/shadeOffer.mjs';
import { buyShade, ShadePurchaseRefusedError } from '../services/shadePurchase.mjs';
import { StudRequestOwnersChangedError } from '../services/studRequestCleanup.mjs';
import { rejectPollutedRequest, validateHorseId } from './_validators.mjs';

const router = express.Router();

router.get(
  '/horses/:id/shades',
  queryRateLimiter,
  authenticateToken,
  rejectPollutedRequest,
  validateHorseId,
  requireOwnership('horse'),
  async (req, res) => {
    try {
      const shades = await getShadeOffer(Number.parseInt(req.params.id, 10), req.user.id);
      if (!shades) {
        return res.status(404).json({ success: false, message: 'Horse not found' });
      }
      return res.status(200).json({ success: true, data: { shades } });
    } catch (error) {
      logger.error(`[horseShadeRoutes GET /horses/:id/shades] Error: ${error.message}`);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  },
);

/** Answers a refused or failed purchase; nothing was charged in any of them. */
function sendPurchaseError(res, error) {
  if (error instanceof PriceChangedError) {
    return sendPriceChanged(res, error);
  }
  if (
    error instanceof ShadePurchaseRefusedError ||
    error instanceof PremiumTokenRefusedError ||
    error instanceof StudRequestOwnersChangedError
  ) {
    return res
      .status(error.statusCode)
      .json({ success: false, message: error.message, data: { code: error.code } });
  }
  if (error instanceof RetryableTransactionError) {
    return res.status(error.statusCode).json({ success: false, message: error.message });
  }
  logger.error(`[horseShadeRoutes POST /horses/:id/shade] Error: ${error.message}`);
  return res.status(500).json({ success: false, message: 'Internal server error' });
}

router.post(
  '/horses/:id/shade',
  mutationRateLimiter,
  authenticateToken,
  requirePremiumShopOpen,
  rejectPollutedRequest,
  validateHorseId,
  requireOwnership('horse'),
  async (req, res) => {
    const requestKey = req.get('Idempotency-Key');
    const refusal = requestKeyRefusal(requestKey);
    if (refusal) {
      return res.status(refusal.status).json({ success: false, message: refusal.message });
    }
    try {
      const data = await buyShade({
        userId: req.user.id,
        horseId: Number.parseInt(req.params.id, 10),
        colorName: req.body?.colorName,
        price: req.body?.price,
        requestKey,
      });
      return res.status(200).json({
        success: true,
        message: `${data.horse.name} is now ${data.horse.colorName}.`,
        data,
      });
    } catch (error) {
      return sendPurchaseError(res, error);
    }
  },
);

export default router;
