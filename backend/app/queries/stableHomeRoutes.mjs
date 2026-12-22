/**
 * GET /api/v1/stable-home — last night's standouts and tonight's breedable mares for the
 * signed-in player's own stable (Equoria-7ho8q.3; owner ruling Q-DESK-848 A). Read only.
 *
 * Mounted by backend/app/routers.mjs on the authRouter (session + CSRF) under its own
 * prefix. The player is always the session's: any id in the request is ignored.
 */
import express from 'express';
import { queryRateLimiter } from '../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import logger from '../../utils/logger.mjs';
import { getStableHome } from './stableHomeQuery.mjs';

const router = express.Router();

router.get('/', queryRateLimiter, async (req, res) => {
  try {
    const data = await getStableHome(req.user.id);
    res.set('Cache-Control', 'no-store');
    return res.json({ success: true, message: 'Stable Home retrieved', data });
  } catch (error) {
    logger.error(`[stableHomeRoutes GET /] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
});

export default router;
