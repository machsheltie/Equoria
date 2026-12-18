/**
 * Horses history/overview/analytics sub-router (Equoria-y8u2j god-file split).
 *
 * Mounted under the parent `horseRoutes.mjs` at `/horses` (and `/api/horses`
 * via `app.use`), so the routes below resolve to:
 *   GET  /horses/:id/history
 *   GET  /horses/:id/overview
 *   GET  /horses/:id/training-history
 *   GET  /horses/:horseId/competition-history
 *   GET  /horses/:horseId/prestige
 *
 * All five routes use a 2-segment path (`/:id/<sub-path>`) so they do NOT
 * conflict with the parent's `GET /:id` catch-all — mount order is therefore
 * not load-bearing (per CONTRIBUTING.md "Route ordering" pattern).
 *
 * Auth + ownership: every route here requires authenticated horse-ownership
 * via `requireOwnership('horse')` — same security posture as the parent's
 * inline definitions before extraction — except /prestige, which any signed-in
 * player may read (Q-DESK-918 B).
 */

import express from 'express';
import { param, validationResult } from 'express-validator';
import { maxPostgresInt } from '../../../constants/postgresInt.mjs';
import { getHorseCompetitionHistory } from '../controllers/horseController.mjs';
import { getHorsePrestige } from '../controllers/horseOverviewController.mjs';
import { authenticateToken } from '../../../middleware/auth.mjs';
import { requireOwnership } from '../../../middleware/ownership.mjs';
import { queryRateLimiter } from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';

const router = express.Router();

// GET /:id/prize-summary was retired (owner ruling 2026-10-28 q151, Equoria-s6cd0):
// GET /:horseId/competition-history below already returns the wins and the prize total.

/**
 * GET /api/horses/:horseId/competition-history
 *
 * Per-horse competition history + statistics for the /my-stable Hall of
 * Fame career display (Story 21S-4). Response shape matches the
 * `CompetitionHistoryData` TypeScript interface used by
 * `useHorseCompetitionHistory` on the frontend.
 *
 * Security: horse ownership required.
 */
router.get(
  '/:horseId/competition-history',
  queryRateLimiter,
  authenticateToken,
  [
    param('horseId')
      .isInt({ min: 1, max: maxPostgresInt })
      .withMessage('Horse ID must be a positive integer'),
    (req, res, next) => {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res
          .status(400)
          .json({ success: false, message: 'Validation failed', errors: errors.array() });
      }
      return next();
    },
  ],
  requireOwnership('horse', { idParam: 'horseId' }),
  getHorseCompetitionHistory,
);

/**
 * GET /api/v1/horses/:horseId/prestige (Equoria-2eylq, Q-DESK-850 A)
 *
 * The horse's Prestige record read from the Prestige Event Ledger: overall
 * total, total per competition type, and the shows that earned it.
 * Open to any signed-in player (Q-DESK-918 B, Equoria-2pptw), like Show Results
 * (GET /horses/:id/visit/show-results). The body carries no owner or breeder fields.
 */
router.get(
  '/:horseId/prestige',
  queryRateLimiter,
  authenticateToken,
  [
    param('horseId')
      .isInt({ min: 1, max: maxPostgresInt })
      .withMessage('Horse ID must be a positive integer'),
    (req, res, next) => {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res
          .status(400)
          .json({ success: false, message: 'Validation failed', errors: errors.array() });
      }
      return next();
    },
  ],
  getHorsePrestige,
);

export default router;
