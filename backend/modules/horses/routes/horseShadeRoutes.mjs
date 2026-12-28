/**
 * The Premium Shop's shades for a horse (Equoria-li9s4.4), mounted at /api/v1/premium-shop.
 *
 *   GET /horses/:id/shades → the other shades this horse can be given, each as color name and
 *                            picture; an empty list when there are none
 *
 * It lives here, not in economy: horses imports economy, so not the other way. Owner-only: one
 * 404 for a missing horse and for someone else's.
 */

import express from 'express';
import { authenticateToken } from '../../../middleware/auth.mjs';
import { requireOwnership } from '../../../middleware/ownership.mjs';
import { queryRateLimiter } from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import logger from '../../../utils/logger.mjs';
import { getShadeOffer } from '../services/shadeOffer.mjs';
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

export default router;
