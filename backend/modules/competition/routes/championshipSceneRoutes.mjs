/**
 * The scene of a horse's first Championship win (Equoria-km1aw).
 *
 * GET  /api/v1/championship-scenes
 *   `{ scenes }`: the signed-in player's scenes still to see, earliest win first.
 * POST /api/v1/championship-scenes/:horseId/seen
 *   The player has seen this horse's scene. `{ horseId, scenes }`: the scenes that remain, as GET
 *   gives them. 404 alike for a horse that has none and for another player's.
 *
 * Mounted by backend/app/routers.mjs on the authRouter (session + CSRF). The player is always
 * the session's: any player id in the request is ignored.
 */
import express from 'express';
import {
  mutationRateLimiter,
  queryRateLimiter,
} from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import { maxPostgresInt } from '../../../constants/postgresInt.mjs';
import logger from '../../../utils/logger.mjs';
import {
  getChampionshipScenes,
  markChampionshipSceneSeen,
} from '../services/championshipScene.mjs';

const router = express.Router();

const fail = (res, where, error) => {
  logger.error(`[championshipSceneRoutes ${where}] ${error.message}`);
  return res.status(500).json({ success: false, message: 'Internal server error' });
};

router.get('/', queryRateLimiter, async (req, res) => {
  try {
    const scenes = await getChampionshipScenes(req.user.id);
    res.set('Cache-Control', 'no-store');
    return res.json({ success: true, message: 'Championship wins retrieved', data: { scenes } });
  } catch (error) {
    return fail(res, 'GET /', error);
  }
});

router.post('/:horseId/seen', mutationRateLimiter, async (req, res) => {
  const horseId = /^[1-9][0-9]{0,9}$/.test(req.params.horseId) ? Number(req.params.horseId) : 0;
  if (horseId < 1 || horseId > maxPostgresInt) {
    return res.status(400).json({ success: false, message: "That horse can't be read" });
  }
  try {
    const scenes = await markChampionshipSceneSeen(req.user.id, horseId);
    if (!scenes) {
      return res.status(404).json({ success: false, message: 'There is no win to show here' });
    }
    res.set('Cache-Control', 'no-store');
    return res.json({
      success: true,
      message: 'Championship win seen',
      data: { horseId, scenes },
    });
  } catch (error) {
    return fail(res, 'POST /:horseId/seen', error);
  }
});

export default router;
