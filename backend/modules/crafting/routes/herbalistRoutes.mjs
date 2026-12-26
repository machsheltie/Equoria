/**
 * The Herbalist (Equoria-t4ekc.1), mounted at /api/v1/herbalist.
 *
 *   GET  /        → whether the player is a Herbalist, their plants, and what can be made
 *   POST /gather  → today's plants
 *   POST /make    → { itemId, have, price }: make one herb
 *
 * CSRF comes from the authRouter (routers.mjs). The player is always the signed-in one; no route
 * takes a player id. The service checks the body itself: each refusal has its own words.
 */

import express from 'express';
import { authenticateToken } from '../../../middleware/auth.mjs';
import { financialRateLimiter } from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import { gatherEndpoint, getHerbalist, makeEndpoint } from '../controllers/herbalistController.mjs';

const router = express.Router();
router.use(authenticateToken);

router.get('/', getHerbalist);
router.post('/gather', financialRateLimiter, gatherEndpoint);
router.post('/make', financialRateLimiter, makeEndpoint);

export default router;
