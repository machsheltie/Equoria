/**
 * Horse Breeding / Stud / Foaling Sub-Router (Equoria-y8u2j split)
 *
 * Extracted from backend/modules/horses/routes/horseRoutes.mjs as part of the
 * god-file split. Owns the stud-listing endpoints (foaling is the nightly job
 * only: there is no route that skips gestation, Equoria-6nl3j):
 *
 *   POST   /:id/stud-listing           — list a stallion at stud (set fee)
 *   DELETE /:id/stud-listing           — unlist a stallion from stud
 *   GET    /:id/offspring              — the horse's foals, id + name only
 *   GET    /:id/pedigree               — the five-generation studbook (public)
 *
 * POST /breeding/color-prediction was removed (owner ruling q91, Equoria-m13fh):
 * players see no foal outcome, and it leaked an untested horse's genotype.
 *
 * Mounting: this router is mounted at the SAME path as the parent
 * (router.use(horseBreedingRoutes) in horseRoutes.mjs). Every route is
 * /:id/<sub-path> (2 segments), so it cannot match the parent's GET /:id
 * (1 segment); mount position is not load-bearing for Express path-matching.
 *
 * Security: every /:id/* route runs validateHorseId + requireOwnership('horse'),
 * except GET /:id/pedigree: horse pages are public to every signed-in player
 * (owner ruling BF-05-06), and it sends public facts only.
 */

import express from 'express';
import { body, query } from 'express-validator';
import { maxPostgresInt } from '../../../constants/postgresInt.mjs';
import {
  mutationRateLimiter,
  queryRateLimiter,
} from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import { authenticateToken } from '../../../middleware/auth.mjs';
import { requireOwnership } from '../../../middleware/ownership.mjs';
import { listHorseAtStud, unlistHorseAtStud } from '../controllers/horseController.mjs';
import { getHorseFoalsPage, getHorsePedigree } from '../services/horseRouteQueries.mjs';
import logger from '../../../utils/logger.mjs';
import { validateHorseId, rejectPollutedRequest, handleValidationErrors } from './_validators.mjs';

const router = express.Router();

/**
 * GET /horses/:id/offspring (Equoria-oey96.55, owner ruling 2026-10-23)
 * The horse's foals for the Progeny tab, each as `{ id, name }` only — a foal
 * sold to another player is still listed, by name, with nothing private. The
 * first 24, with the true total and `pageInfo` (Equoria-vdsgk.2); later pages
 * are GET /horses/:id/visit/offspring.
 *
 * Security: this read serves the owner's horse page, so the parent
 * horse must be the caller's (requireOwnership answers 404 otherwise).
 */
router.get(
  '/:id/offspring',
  queryRateLimiter,
  authenticateToken,
  rejectPollutedRequest,
  validateHorseId,
  requireOwnership('horse'),
  async (req, res) => {
    try {
      const { foals, total, pageInfo } = await getHorseFoalsPage(req.horse.id);
      return res.json({ success: true, data: foals, total, pageInfo });
    } catch (error) {
      logger.error(`[horseBreedingRoutes.GET /:id/offspring] Error: ${error.message}`);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  },
);

/**
 * GET /horses/:id/pedigree (Equoria-kvaii, owner ruling BF-05-06)
 * The horse page's Royal Studbook: the horse and up to five generations of
 * ancestors as a sire/dam tree, each with public facts only (name, sex, breed,
 * coat colour, birth date, portrait, title, Hall of Fame).
 *
 * Security: horse pages are public and read-only for every player, so there is
 * no ownership check; the projection in getHorsePedigree is the allow-list.
 */
router.get(
  '/:id/pedigree',
  queryRateLimiter,
  authenticateToken,
  rejectPollutedRequest,
  validateHorseId,
  async (req, res) => {
    try {
      const pedigree = await getHorsePedigree(Number.parseInt(req.params.id, 10));
      if (!pedigree) {
        return res.status(404).json({ success: false, message: 'Horse not found', status: 'fail' });
      }
      return res.json({ success: true, data: pedigree });
    } catch (error) {
      logger.error(`[horseBreedingRoutes.GET /:id/pedigree] Error: ${error.message}`);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  },
);

/**
 * POST /horses/:id/stud-listing  (Equoria-q072)
 * List a stallion at stud with a fee.
 * Body: { studFee: number (non-negative integer), mode?: 'public' | 'private' }
 * ?feeOnly=true: the fee of a stallion already at stud, without a mode; 409 notAtStud otherwise.
 * ?modeChange=true: the mode of a stallion already at stud, and his fee only when one is sent;
 * 409 notAtStud otherwise.
 * ?newListing=true: only a stallion who is not at stud; 409 alreadyAtStud otherwise.
 *
 * Security: requireOwnership('horse') validates the user owns the horse.
 * Controller enforces sex === 'Stallion' and studFee shape.
 */
router.post(
  '/:id/stud-listing',
  mutationRateLimiter,
  rejectPollutedRequest,
  validateHorseId,
  [
    body('studFee')
      .if((fee, { req }) => fee !== undefined || req.query.modeChange !== 'true')
      .exists()
      .withMessage('studFee is required')
      .bail()
      .isInt({ min: 0, max: maxPostgresInt })
      .withMessage('studFee must be a non-negative integer'),
    // Equoria-q4uem.9 (owner ruling 2026-10-15): Public Stud or Private Stud.
    body('mode')
      .optional()
      .isIn(['public', 'private'])
      .withMessage("mode must be 'public' or 'private'"),
    // Any other value is refused: a mistyped mark must not list a stallion (Equoria-aqxv4.6).
    query('feeOnly')
      .optional()
      .custom((mark, { req }) => mark === 'true' && req.body?.mode === undefined)
      .withMessage("feeOnly must be 'true', without a mode"),
    query('modeChange')
      .optional()
      .custom(
        (mark, { req }) =>
          mark === 'true' && req.body?.mode !== undefined && req.query.feeOnly === undefined,
      )
      .withMessage("modeChange must be 'true', with a mode and without feeOnly"),
    query('newListing')
      .optional()
      .custom(
        (mark, { req }) =>
          mark === 'true' && req.query.feeOnly === undefined && req.query.modeChange === undefined,
      )
      .withMessage("newListing must be 'true', without feeOnly or modeChange"),
  ],
  handleValidationErrors,
  requireOwnership('horse'),
  async (req, res) => {
    try {
      await listHorseAtStud(req, res);
    } catch (error) {
      logger.error(`[horseBreedingRoutes] Error in stud listing: ${error.message}`);
      res.status(500).json({ success: false, message: 'Internal server error' });
    }
  },
);

/**
 * DELETE /horses/:id/stud-listing  (Equoria-q072)
 * Unlist a stallion from stud (resets studStatus + studFee).
 *
 * Security: requireOwnership('horse') validates the user owns the horse.
 */
router.delete(
  '/:id/stud-listing',
  mutationRateLimiter,
  rejectPollutedRequest,
  validateHorseId,
  requireOwnership('horse'),
  async (req, res) => {
    try {
      await unlistHorseAtStud(req, res);
    } catch (error) {
      logger.error(`[horseBreedingRoutes] Error in stud unlisting: ${error.message}`);
      res.status(500).json({ success: false, message: 'Internal server error' });
    }
  },
);

export default router;
