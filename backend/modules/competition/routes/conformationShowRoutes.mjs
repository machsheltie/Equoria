/**
 * Conformation Show Routes
 *
 * Mounts under /competition/conformation (via competitionRoutes.mjs sub-router).
 *
 * POST /enter                  — enter a horse in a conformation show
 * GET  /eligibility/:horseId   — check if a horse is eligible to enter
 * GET  /titles/:horseId        — a horse's conformation title data
 *
 * No route settles a show (Equoria-mwjst, owner ruling 2026-10-05): the nightly
 * show job settles a conformation show once its closeDate has passed, exactly
 * like a regular show. The former host-triggered POST /execute paid out titles
 * and breeding-value boosts the moment a host asked.
 *
 * Auth is enforced both at the authRouter mount AND locally on this router
 * (Equoria-jk9oj.2 — defence-in-depth, no longer relying on the mount comment).
 */

import express from 'express';
import { param, query, validationResult } from 'express-validator';
import { bodyPositiveInt } from '../../../middleware/bodyIdValidator.mjs';
import {
  queryRateLimiter,
  mutationRateLimiter,
} from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import { requireOwnership } from '../../../middleware/ownership.mjs';
// Equoria-jk9oj.2: declare auth at the router that OWNS these mutations rather
// than inferring it from the authRouter mount comment. Idempotent with the
// mount-level authenticateToken; the guard travels with the file if re-mounted.
import { authenticateToken } from '../../../middleware/auth.mjs';
import {
  enterConformationShow,
  checkConformationEligibility,
  getConformationTitles,
} from '../controllers/conformationShowController.mjs';

const router = express.Router();
router.use(authenticateToken);

// Equoria-s433: validationResult check must run BEFORE requireOwnership
// so a non-numeric horseId surfaces as "Validation failed" rather than
// "Invalid horse ID" (requireOwnership's malformed-ID error). See
// Equoria-8ug7 for the same pattern on competitionRoutes /enter.
const enforceValidation = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: errors.array(),
    });
  }
  next();
};

// ---------------------------------------------------------------------------
// Validation middleware
// ---------------------------------------------------------------------------

const validateEnterBody = [
  bodyPositiveInt('horseId', 'horseId must be a positive integer'),
  bodyPositiveInt('groomId', 'groomId must be a positive integer'),
  bodyPositiveInt('showId', 'showId must be a positive integer'),
];

const validateHorseIdParam = [
  param('horseId').isInt({ min: 1 }).withMessage('horseId must be a positive integer'),
];

const validateOptionalShowId = [
  query('showId')
    .optional()
    .isInt({ min: 1, max: 2147483647 })
    .withMessage('showId must be a positive integer'),
];

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/competition/conformation/enter
 * Enter a horse in a conformation show.
 *
 * Ownership validated via requireOwnership({from:'body'}) middleware
 * (Equoria-s433); controller reads req.horse instead of inline lookup.
 */
router.post(
  '/enter',
  mutationRateLimiter,
  validateEnterBody,
  enforceValidation,
  requireOwnership('horse', { idParam: 'horseId', from: 'body' }),
  enterConformationShow,
);

/**
 * GET /api/v1/competition/conformation/eligibility/:horseId
 * Check if a horse is eligible for conformation shows. `?showId=` (optional) names the show
 * it would enter, so the answer has the age class it shows in there.
 *
 * Ownership validated via requireOwnership middleware (params-based,
 * Equoria-s433); controller reads req.horse instead of inline lookup.
 */
router.get(
  '/eligibility/:horseId',
  queryRateLimiter,
  validateHorseIdParam,
  validateOptionalShowId,
  enforceValidation,
  requireOwnership('horse', { idParam: 'horseId' }),
  checkConformationEligibility,
);

/**
 * GET /api/v1/competition/conformation/titles/:horseId
 * Query a horse's accumulated title points, current title, and breeding boost.
 *
 * Ownership validated via requireOwnership middleware (params-based,
 * Equoria-s433); controller reads req.horse instead of inline lookup.
 */
router.get(
  '/titles/:horseId',
  queryRateLimiter,
  validateHorseIdParam,
  enforceValidation,
  requireOwnership('horse', { idParam: 'horseId' }),
  getConformationTitles,
);

export default router;
