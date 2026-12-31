/**
 * Cross-domain reads under the /horses prefix (application query layer, Equoria-q4uem.4 / WS4 S3).
 *
 * Mounted by backend/app/routers.mjs at /horses immediately BEFORE the horses module router, so each
 * route keeps its URL, middleware chain and first-match position. The routes were moved verbatim from
 * backend/modules/horses/routes/{horseRoutes,horseHistoryRoutes,horseBreedingRoutes,horseXpRoutes}.mjs;
 * the only edits are three in-handler dynamic imports that became the static imports below, and
 * one executed-chain compensation: at base, horseRoutes.mjs mounted horseXpRoutes (which applies
 * `router.use(authenticateToken)` router-wide at :48) AHEAD of the breeding and history sub-routers,
 * so every request that reached /:id/history, /:id/overview, /:id/training-history,
 * /:id/breeding-data or /:id/trait-card first passed through that router-level authenticateToken.
 * This router is mounted before horseRoutes, so those five routes carry `authenticateToken` as their
 * FIRST route-level handler instead; the executed middleware sequence per URL is identical to base.
 * This router registers no path-less `router.use` (a path-less use here
 * would run for every /horses/* request, which base never did); the app-level mounting sentinel
 * asserts that.
 *
 *   GET /:id/overview             — Horses + Training + Competition composition
 *   GET /:id/grooming-products    — Economy + Horses + Competition composition (Equoria-crjaj.1)
 *
 * Equoria-0fzdj.3 (owner ruling 2026-12-03 Phase 3e #2): GET /:id/training-history
 * and trainingAnalyticsService.mjs were retired; internal TrainingLog writes stay intact.
 * Equoria-a7f1p: GET /:id/trait-card went with the trait reports (owner ruling
 * 2026-10-28, q152). GET /:id/history went with the duplicate lookups (owner
 * ruling 2026-10-28, q151): the Show Results tab reads
 * GET /competition/results/horse/:horseId. GET /trainable/:userId went the same way
 * (q151): the Training Grounds read GET /training/trainable/:userId, which runs the
 * same getTrainableHorses query. GET /:id/breeding-data, the hidden per-horse
 * breeding summary no screen showed, went with breedingPredictionService.mjs
 * (owner ruling Q-DESK-508 A, 2026-12-08).
 */
import express from 'express';
import { authenticateToken } from '../../middleware/auth.mjs';
import { requireOwnership } from '../../middleware/ownership.mjs';
import { queryRateLimiter } from '../../middleware/rateLimiting/rateLimiterCatalog.mjs';
// Equoria-q4uem.4 (WS4 S4, ruling 4): request validators are HTTP-layer helpers,
// not domain capabilities, so the horses barrel does not export them; the
// application layer imports the route-local validators file directly.
import { validateHorseId } from '../../modules/horses/routes/_validators.mjs';
import { getHorseOverview } from './horseOverviewQuery.mjs';
import { getHorseGroomingProducts } from './horseGroomingProductsQuery.mjs';
import logger from '../../utils/logger.mjs';

const router = express.Router();

/**
 * GET /horses/:id/overview
 * Get comprehensive overview data for a specific horse
 *
 * Security: validates horse ownership before returning overview.
 */
router.get(
  '/:id/overview',
  authenticateToken, // base pass-through of horseXpRoutes.mjs:48 (see header)
  queryRateLimiter,
  validateHorseId,
  authenticateToken,
  requireOwnership('horse'),
  async (req, res) => {
    try {
      await getHorseOverview(req, res);
    } catch (error) {
      res.status(500).json({
        success: false,
        message: 'Internal server error',
        error: process.env.NODE_ENV === 'development' ? error.message : 'Something went wrong',
      });
    }
  },
);

/**
 * GET /horses/:id/grooming-products
 * The four grooming products for this horse: how many the owner holds, what is active, why one
 * cannot be used now, and the days its open Conformation Shows are judged.
 *
 * Security: the owner's alone, by requireOwnership('horse') (404 for missing and not-owned).
 */
router.get(
  '/:id/grooming-products',
  queryRateLimiter,
  validateHorseId,
  authenticateToken,
  requireOwnership('horse'),
  async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const data = await getHorseGroomingProducts({ userId: req.user.id, horse: req.horse });
      return res.json({ success: true, data });
    } catch (error) {
      logger.error(`[horseQueryRoutes GET /:id/grooming-products] ${error.message}`);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  },
);

export default router;
