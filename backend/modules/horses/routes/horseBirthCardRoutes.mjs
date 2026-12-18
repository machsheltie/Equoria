/**
 * Horse birth card sub-router (Equoria-c72yq, owner ruling Q-DESK-858 A; split by
 * Equoria-tszxl).
 *
 *   GET  /:id/birth-card           read: the card while it is undismissed (no write)
 *   POST /:id/birth-card/dismiss   write: records that the player dismissed it
 *
 * The read uses the query limiter, because opening a horse page asks for it on
 * every mount; only the dismiss spends the mutation budget. Both sit under the
 * parent's `/:id` routes without colliding with `GET /:id`. Ownership is the
 * standard `requireOwnership('horse')` (one 404 for a missing horse and for
 * someone else's horse).
 */

import express from 'express';
import { authenticateToken } from '../../../middleware/auth.mjs';
import { requireOwnership } from '../../../middleware/ownership.mjs';
import {
  mutationRateLimiter,
  queryRateLimiter,
} from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import logger from '../../../utils/logger.mjs';
import { rejectPollutedRequest, validateHorseId } from './_validators.mjs';
import { getBirthCard, dismissBirthCard } from '../services/horseBirthCardService.mjs';

const router = express.Router();

router.get(
  '/:id/birth-card',
  queryRateLimiter,
  authenticateToken,
  rejectPollutedRequest,
  validateHorseId,
  requireOwnership('horse'),
  async (req, res) => {
    try {
      const card = await getBirthCard(parseInt(req.params.id, 10), req.user.id);
      return res.status(200).json({ success: true, data: { card } });
    } catch (error) {
      logger.error(`[horseBirthCardRoutes GET /:id/birth-card] Error: ${error.message}`);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  },
);

router.post(
  '/:id/birth-card/dismiss',
  mutationRateLimiter,
  authenticateToken,
  rejectPollutedRequest,
  validateHorseId,
  requireOwnership('horse'),
  async (req, res) => {
    try {
      // false when the horse is not an owned foal: nothing was recorded, and the reply says so.
      const dismissed = await dismissBirthCard(parseInt(req.params.id, 10), req.user.id);
      return res.status(200).json({ success: true, data: { dismissed } });
    } catch (error) {
      logger.error(`[horseBirthCardRoutes POST /:id/birth-card/dismiss] Error: ${error.message}`);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  },
);

export default router;
