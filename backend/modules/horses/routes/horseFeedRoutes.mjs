/**
 * Horse Feed Sub-Router (Equoria-y8u2j split)
 *
 * Extracted from backend/modules/horses/routes/horseRoutes.mjs as part of the
 * god-file split. Owns the feed/equippable endpoints under /horses/:id/..., and the
 * grooming products, which like feed go from the inventory to a horse
 *
 *   POST   /:id/equip-feed       — equip a feed type from user's inventory
 *   POST   /:id/unequip-feed     — clear the horse's equipped feed type
 *   POST   /:id/feed             — daily feed action (inventory decrement)
 *   GET    /:id/equippable       — list tack + feed items equippable on horse
 *   POST   /:id/use-grooming-product — use one grooming product (Equoria-ool9i)
 *   GET    /:id/herbs            — the herbs the owner holds, for this horse (Equoria-t4ekc.3)
 *   POST   /:id/give-treat       — give the Rosehip Treat (Equoria-t4ekc.4)
 *
 * No route here may move `lastFedDate` (Equoria-mwjst): it is the daily feed
 * authority and only the feed claim writes it. Tests that need feeding history
 * write the fixture row directly in the test database.
 *
 * Mounting: this router is mounted at the SAME path as the parent
 * (`router.use(horseFeedRoutes)` in horseRoutes.mjs). All routes start with
 * `/:id/...` (2 segments) so they do NOT conflict with the parent's `GET /:id`
 * (1 segment) under Express's path-matching — order between sub-router mount
 * point and parent `/:id` is therefore safe.
 *
 * Security: every route requires authentication + horse ownership via
 * requireOwnership('horse'). Behaviour preserved verbatim from the original
 * inline definitions.
 */

import express from 'express';
import { body } from 'express-validator';
import {
  mutationRateLimiter,
  queryRateLimiter,
} from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import { authenticateToken } from '../../../middleware/auth.mjs';
import { requireOwnership } from '../../../middleware/ownership.mjs';
import {
  equipFeedHandler,
  unequipFeedHandler,
  feedHorseHandler,
  getEquippableHandler,
} from '../controllers/horseFeedController.mjs';
import { applyGroomingProduct } from '../controllers/groomingProductController.mjs';
import { getHorseHerbs, giveTreat } from '../controllers/horseHerbController.mjs';
import { handleValidationErrors, validateHorseId } from './_validators.mjs';

const router = express.Router();

/**
 * POST /horses/:id/equip-feed
 * Set Horse.equippedFeedType from the authenticated user's pooled inventory
 * (feed-system redesign 2026-04-29, Equoria-wr30).
 *
 * Security: ownership enforced via requireOwnership('horse') middleware
 * (CWE-639 disclosure resistance — returns 404 for both missing and
 * not-owned). Inventory ownership enforced inside the controller.
 */
router.post(
  '/:id/equip-feed',
  mutationRateLimiter,
  validateHorseId,
  authenticateToken,
  requireOwnership('horse'),
  equipFeedHandler,
);

/**
 * POST /horses/:id/unequip-feed
 * Clear Horse.equippedFeedType for an owned horse.
 *
 * Security: ownership enforced via requireOwnership('horse') middleware
 * (CWE-639 disclosure resistance — returns 404 for both missing and
 * not-owned).
 */
router.post(
  '/:id/unequip-feed',
  mutationRateLimiter,
  validateHorseId,
  authenticateToken,
  requireOwnership('horse'),
  unequipFeedHandler,
);

/**
 * POST /horses/:id/feed
 * Daily feed action — transactional inventory decrement, lastFedDate set,
 * stat-boost RNG roll (feed-system redesign 2026-04-29, Equoria-l5kf).
 * Body: { herbItemId? }, one of the four herbs that go with a feeding (Equoria-t4ekc.3).
 *
 * Security: ownership enforced via requireOwnership('horse') middleware
 * (CWE-639 disclosure resistance — returns 404 for both missing and
 * not-owned). Service performs a defense-in-depth owner check inside its
 * transaction (also returns 404 on mismatch).
 */
router.post(
  '/:id/feed',
  mutationRateLimiter,
  validateHorseId,
  authenticateToken,
  requireOwnership('horse'),
  feedHorseHandler,
);

/**
 * GET /horses/:id/equippable
 * Returns the tack + feed items the user can equip on this horse
 * (feed-system redesign 2026-04-29, Equoria-o0af).
 *
 * Security: ownership enforced via requireOwnership('horse') middleware
 * (CWE-639 disclosure resistance).
 */
router.get(
  '/:id/equippable',
  queryRateLimiter,
  validateHorseId,
  authenticateToken,
  requireOwnership('horse'),
  getEquippableHandler,
);

/**
 * POST /horses/:id/use-grooming-product
 * Use one grooming product from the player's inventory on this horse (Q-DESK-975 A).
 *
 * Security: ownership enforced via requireOwnership('horse') (404 for missing and
 * not-owned) and checked again inside the transaction.
 */
router.post(
  '/:id/use-grooming-product',
  mutationRateLimiter,
  validateHorseId,
  authenticateToken,
  requireOwnership('horse'),
  body('inventoryItemId')
    .custom(value => typeof value === 'string' && value.trim() !== '')
    .withMessage('Choose a grooming product to use.'),
  handleValidationErrors,
  applyGroomingProduct,
);

/**
 * GET /horses/:id/herbs
 * The herbs and supplements the owner holds, and why each cannot be given to this horse now.
 * Security: the owner's alone, by requireOwnership('horse').
 */
router.get(
  '/:id/herbs',
  queryRateLimiter,
  validateHorseId,
  authenticateToken,
  requireOwnership('horse'),
  getHorseHerbs,
);

/**
 * POST /horses/:id/give-treat
 * Give one Rosehip Treat from the player's inventory (Q-DESK-959 A). No body.
 *
 * Security: ownership enforced via requireOwnership('horse') and checked again inside the
 * transaction.
 */
router.post(
  '/:id/give-treat',
  mutationRateLimiter,
  validateHorseId,
  authenticateToken,
  requireOwnership('horse'),
  giveTreat,
);

export default router;
