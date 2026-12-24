/**
 * World shop shelves (Equoria-8o83w.1, .2), mounted at /api/v1/shop-shelves.
 *
 *   GET  /tack-shop  → crafted goods on the Tack Shop's shelves, and what the player can sell
 *   POST /list       → { inventoryItemId, price }: put one piece on its shelf
 *   POST /buy        → { pieceId }: buy one piece at the price it is listed for
 *   POST /take-back  → { pieceId }: take the player's own unsold piece back
 *
 * Authentication and CSRF come from the authRouter (routers.mjs). The player is always the
 * signed-in one; no route takes a player id. The services check the body themselves: each
 * refusal has its own words for the player.
 */

import express from 'express';
import { financialRateLimiter } from '../../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import {
  buyPieceEndpoint,
  getTackShopShelves,
  listPieceEndpoint,
  takeBackEndpoint,
} from '../controllers/shopShelfController.mjs';

const router = express.Router();

router.get('/tack-shop', getTackShopShelves);
router.post('/list', financialRateLimiter, listPieceEndpoint);
router.post('/buy', financialRateLimiter, buyPieceEndpoint);
router.post('/take-back', financialRateLimiter, takeBackEndpoint);

export default router;
