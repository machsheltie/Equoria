/**
 * Crafting Routes
 * All crafting endpoints under /api/v1/crafting.
 *
 * Path summary:
 *   GET  /materials      → player's material stockpile + workshop tier + what is for sale
 *   POST /materials/buy  → buy ordinary materials (deduct coins, add materials)
 *   GET  /recipes        → all recipes with locked/unlocked status
 *   POST /craft          → craft an item (deduct materials + coins, add to inventory)
 */

import express from 'express';
import { body, validationResult } from 'express-validator';
import logger from '../../../utils/logger.mjs';
import { getMaterialsEndpoint, getRecipes, craftItem } from '../controllers/craftingController.mjs';
import { buyMaterialEndpoint } from '../controllers/materialPurchaseController.mjs';
// Equoria-ftjm: dedicated stricter per-user economy-mutation limiter.
import { financialRateLimiter } from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
// Equoria-jk9oj.2: declare auth at the router that OWNS these mutations rather
// than inferring it from the authRouter mount comment. Idempotent with the
// mount-level authenticateToken; the guard travels with the file if re-mounted.
import { authenticateToken } from '../../../middleware/auth.mjs';
import { requestKeyRefusal } from '../../economy/index.mjs';

const router = express.Router();
router.use(authenticateToken);

const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    logger.warn(`[craftingRoutes] Validation errors: ${JSON.stringify(errors.array())}`);
    return res
      .status(400)
      .json({ success: false, message: 'Validation failed', errors: errors.array() });
  }
  next();
};

/**
 * The Idempotency-Key names one press of Craft, so that a repeat of it makes nothing again.
 * A page from before the key sends none.
 */
const readRequestKey = (req, res, next) => {
  const requestKey = req.get('Idempotency-Key');
  const refusal = requestKey === undefined ? null : requestKeyRefusal(requestKey);
  if (refusal) {
    return res.status(refusal.status).json({ success: false, message: refusal.message });
  }
  req.requestKey = requestKey;
  next();
};

router.get('/materials', getMaterialsEndpoint);

// The service checks the body itself: each refusal has its own words for the player.
router.post('/materials/buy', financialRateLimiter, buyMaterialEndpoint);

router.get('/recipes', getRecipes);

router.post(
  '/craft',
  financialRateLimiter,
  [body('recipeId').notEmpty().withMessage('recipeId is required'), handleValidationErrors],
  readRequestKey,
  craftItem,
);

export default router;
