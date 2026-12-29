/**
 * Tack Shop Routes
 * All tack shop endpoints under /api/tack-shop.
 *
 * Path summary:
 *   GET  /inventory          → list available tack items
 *   POST /purchase           → buy an item into the inventory
 *   POST /unequip-decoration → remove a decorative item from a horse
 */

import express from 'express';
import { body, validationResult } from 'express-validator';
import { bodyPositiveInt } from '../../../../middleware/bodyIdValidator.mjs';
import logger from '../../../../utils/logger.mjs';
import {
  getTackInventory,
  purchaseTackItem,
  unequipDecoration,
} from '../controllers/tackShopController.mjs';
// Equoria-ftjm: dedicated stricter per-user economy-mutation limiter.
import { financialRateLimiter } from '../../../../middleware/rateLimiting/rateLimiterCatalog.mjs';

const router = express.Router();

const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    logger.warn(`[tackShopRoutes] Validation errors: ${JSON.stringify(errors.array())}`);
    return res
      .status(400)
      .json({ success: false, message: 'Validation failed', errors: errors.array() });
  }
  next();
};

router.get('/inventory', getTackInventory);

router.post(
  '/purchase',
  financialRateLimiter,
  [body('itemId').notEmpty().withMessage('itemId is required'), handleValidationErrors],
  purchaseTackItem,
);

router.post(
  '/unequip-decoration',
  [
    bodyPositiveInt('horseId', 'horseId must be a positive integer'),
    body('itemId').notEmpty().withMessage('itemId is required'),
    handleValidationErrors,
  ],
  unequipDecoration,
);

export default router;
