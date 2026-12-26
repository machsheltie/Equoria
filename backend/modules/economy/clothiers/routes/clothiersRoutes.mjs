/**
 * Bridleway Clothiers routes (Equoria-e31ko.4), mounted at /api/v1/bridleway-clothiers.
 *
 *   GET  /storefront → the pieces on sale, their colors and the price
 *   POST /purchase   → { item, color, price }: buy one piece in one color into the wardrobe, at
 *                      the price the button showed; any other price, or none, is a 409. The
 *                      Idempotency-Key header names the purchase; a repeat is not charged
 *
 * Authentication and CSRF come from the authRouter (routers.mjs). The player is always
 * the signed-in one; no route takes a player id.
 */

import express from 'express';
import { body, validationResult } from 'express-validator';
import { financialRateLimiter } from '../../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import { getStorefront, purchaseClothiersPiece } from '../controllers/clothiersPurchase.mjs';

const router = express.Router();

const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ success: false, message: 'Choose a piece and a color.' });
  }
  return next();
};

const opaqueId = field => body(field).isString().bail().isLength({ min: 1, max: 32 });

router.get('/storefront', getStorefront);

router.post(
  '/purchase',
  financialRateLimiter,
  [opaqueId('item'), opaqueId('color'), handleValidationErrors],
  purchaseClothiersPiece,
);

export default router;
