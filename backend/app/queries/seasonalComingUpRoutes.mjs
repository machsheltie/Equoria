/**
 * GET /api/v1/seasonal-coming-up — the Seasonal Events page's "Coming up" strip
 * (Equoria-y82j8; owner ruling Q-DESK-906 A). Read only.
 *
 * Mounted by backend/app/routers.mjs on the authRouter (session + CSRF) under its own
 * prefix. The player is always the session's: any id in the request is ignored.
 */
import express from 'express';
import { queryRateLimiter } from '../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import logger from '../../utils/logger.mjs';
import { getSeasonalComingUp } from './seasonalComingUpQuery.mjs';

const router = express.Router();

router.get('/', queryRateLimiter, async (req, res) => {
  try {
    const data = await getSeasonalComingUp(req.user.id);
    res.set('Cache-Control', 'no-store');
    return res.json({ success: true, message: 'Coming up retrieved', data });
  } catch (error) {
    logger.error(`[seasonalComingUpRoutes GET /] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
});

export default router;
