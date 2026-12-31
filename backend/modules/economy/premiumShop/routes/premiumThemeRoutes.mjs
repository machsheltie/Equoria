/**
 * The Premium Shop's theme tack (Equoria-li9s4.7), mounted at /api/v1/premium-shop.
 *
 *   GET  /theme-tack → this month's theme, its pieces on sale and the player's tokens
 *   POST /theme-tack → { itemId, price }: buy one piece. `price` is the price the button showed;
 *                      the Idempotency-Key header names the press
 *
 * The POST is refused while the shop is closed (premiumShopSwitch.mjs).
 */

import express from 'express';
import { authenticateToken } from '../../../../middleware/auth.mjs';
import {
  mutationRateLimiter,
  queryRateLimiter,
} from '../../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import logger from '../../../../utils/logger.mjs';
import { RetryableTransactionError } from '../../../../utils/retryableTransaction.mjs';
import { PremiumTokenRefusedError } from '../../services/premiumTokenLedgerService.mjs';
import { requestKeyRefusal } from '../../services/purchaseRepeat.mjs';
import { PriceChangedError, sendPriceChanged } from '../../services/shownPrice.mjs';
import { requirePremiumShopOpen } from '../services/premiumShopSwitch.mjs';
import {
  buyThemeTack,
  getThemeTackOffer,
  ThemeItemSaleRefusedError,
} from '../services/themeItemSale.mjs';

const router = express.Router();

router.get('/theme-tack', queryRateLimiter, authenticateToken, async (req, res) => {
  try {
    const data = await getThemeTackOffer(req.user.id);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    logger.error(`[premiumThemeRoutes GET /theme-tack] Error: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
});

/** Answers a refused or failed purchase; nothing was charged in any of them. */
function sendPurchaseError(res, error) {
  if (error instanceof PriceChangedError) {
    return sendPriceChanged(res, error);
  }
  if (error instanceof ThemeItemSaleRefusedError || error instanceof PremiumTokenRefusedError) {
    return res
      .status(error.statusCode)
      .json({ success: false, message: error.message, data: { code: error.code } });
  }
  if (error instanceof RetryableTransactionError) {
    return res.status(error.statusCode).json({ success: false, message: error.message });
  }
  logger.error(`[premiumThemeRoutes POST /theme-tack] Error: ${error.message}`);
  return res.status(500).json({ success: false, message: 'Internal server error' });
}

router.post(
  '/theme-tack',
  mutationRateLimiter,
  authenticateToken,
  requirePremiumShopOpen,
  async (req, res) => {
    const requestKey = req.get('Idempotency-Key');
    const refusal = requestKeyRefusal(requestKey);
    if (refusal) {
      return res.status(refusal.status).json({ success: false, message: refusal.message });
    }
    try {
      const data = await buyThemeTack({
        userId: req.user.id,
        itemId: req.body?.itemId,
        price: req.body?.price,
        requestKey,
      });
      // True for a repeat as well: the piece may have been used, sold or taken out of the game.
      const { name } = data.item;
      return res.status(200).json({
        success: true,
        message: name ? `You bought ${name}.` : 'You bought that piece.',
        data,
      });
    } catch (error) {
      return sendPurchaseError(res, error);
    }
  },
);

export default router;
