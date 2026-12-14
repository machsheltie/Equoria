/**
 * GET /horses/:id/staff-familiarity — the owner's view of how well the horse
 * knows each groom, rider and trainer it has been assigned (Equoria-40uae,
 * owner ruling 2026-12-02): the person, the pair's score, its active assignment
 * days, and for riders and trainers today's gain and its modifier breakdown. A
 * groom row sends no gain and only lines that cannot depend on personality fit,
 * which stays hidden until the groom star level reveals it (Q-DESK-546 A). Hidden
 * traits are inert and never named; trait lines carry their authored names only.
 *
 * Mounted by backend/app/routers.mjs at /horses on the authRouter, beside the
 * Discipline Scores router and before the horses module router. Its one
 * two-segment path has no competing pattern in either. Owner-only:
 * requireOwnership answers 404 for another player's horse, as the horse's other
 * owner reads do.
 */
import express from 'express';
import { authenticateToken } from '../../middleware/auth.mjs';
import { requireOwnership } from '../../middleware/ownership.mjs';
import { queryRateLimiter } from '../../middleware/rateLimiting/rateLimiterCatalog.mjs';
// Request validators are HTTP-layer helpers the horses barrel does not export
// (Equoria-q4uem.4 ruling 4); the application layer imports them directly.
import {
  validateHorseId,
  rejectPollutedRequest,
} from '../../modules/horses/routes/_validators.mjs';
import { getHorseStaffFamiliarity } from '../../modules/horses/index.mjs';
import { canGroomToday } from '../../modules/grooms/index.mjs';
import logger from '../../utils/logger.mjs';

const router = express.Router();

router.get(
  '/:id/staff-familiarity',
  queryRateLimiter,
  authenticateToken,
  rejectPollutedRequest,
  validateHorseId,
  requireOwnership('horse'),
  async (req, res) => {
    try {
      const horseId = Number.parseInt(req.params.id, 10);
      // A groom row says "counts with today's grooming" (no amount: Q-DESK-546 A)
      // only when "groom horse" would be accepted: the care service's own verdict,
      // not a copy of its rules.
      const familiarity = await getHorseStaffFamiliarity(horseId, new Date(), undefined, {
        groomMayBeGroomedToday: await canGroomToday(horseId),
      });
      if (!familiarity) {
        return res.status(404).json({ success: false, message: 'Horse not found' });
      }
      return res.json({ success: true, data: familiarity });
    } catch (error) {
      logger.error(`[horseStaffFamiliarityRoutes GET /:id/staff-familiarity] ${error.message}`);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  },
);

export default router;
