/**
 * Horse birth card sub-router (Equoria-c72yq, owner ruling Q-DESK-858 A).
 *
 *   POST /:id/birth-card
 *
 * Opening a new foal asks for its birth card. The first ask returns the card and
 * records that this player has seen it; every later ask answers `card: null`.
 * `/:id/birth-card` is 2 segments, so it cannot collide with the parent's
 * `GET /:id`. Ownership is the standard `requireOwnership('horse')` (one 404 for
 * a missing horse and for someone else's horse).
 */

import express from 'express';
import { authenticateToken } from '../../../middleware/auth.mjs';
import { requireOwnership } from '../../../middleware/ownership.mjs';
import { mutationRateLimiter } from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import logger from '../../../utils/logger.mjs';
import { rejectPollutedRequest, validateHorseId } from './_validators.mjs';
import { openBirthCard } from '../services/horseBirthCardService.mjs';

const router = express.Router();

router.post(
  '/:id/birth-card',
  mutationRateLimiter,
  authenticateToken,
  rejectPollutedRequest,
  validateHorseId,
  requireOwnership('horse'),
  async (req, res) => {
    try {
      const card = await openBirthCard(parseInt(req.params.id, 10), req.user.id);
      return res.status(200).json({ success: true, data: { card } });
    } catch (error) {
      logger.error(`[horseBirthCardRoutes POST /:id/birth-card] Error: ${error.message}`);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  },
);

export default router;
