/**
 * A player's shortlist of horses (Equoria-aqxv4.3) under /api/v1/marketplace/shortlist.
 * A signed-in player sees and changes only their own list.
 *
 *   GET    /           one page of the list
 *   PUT    /:horseId   star a horse
 *   DELETE /:horseId   remove the star
 */

import express from 'express';
import { authenticateToken } from '../../../middleware/auth.mjs';
import {
  mutationRateLimiter,
  queryRateLimiter,
} from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import { listShortlist, starHorse, unstarHorse } from '../controllers/shortlistController.mjs';

const router = express.Router();
router.use(authenticateToken);

router.get('/', queryRateLimiter, listShortlist);
router.put('/:horseId', mutationRateLimiter, starHorse);
router.delete('/:horseId', mutationRateLimiter, unstarHorse);

export default router;
