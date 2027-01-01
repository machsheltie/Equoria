/**
 * GET /horses/:id/visit — any horse, seen as a visitor (Equoria-q4uem.9;
 * owner rulings q90 2026-10-26 and q107 2026-10-27).
 *
 * Mounted by backend/app/routers.mjs at /horses on the authRouter (session +
 * CSRF), after the query router and before the horses module router. Its one
 * two-segment path has no competing pattern in either. Not owner-gated: the
 * view is the public projection in horseVisitQuery.mjs, the same facts any
 * player may see of a horse (revealed traits are public forever, S-Q9).
 */
import express from 'express';
import { maxPostgresInt } from '../../constants/postgresInt.mjs';
import { authenticateToken } from '../../middleware/auth.mjs';
import { queryRateLimiter } from '../../middleware/rateLimiting/rateLimiterCatalog.mjs';
// Request validators are HTTP-layer helpers the horses barrel does not export
// (Equoria-q4uem.4 ruling 4); the application layer imports them directly.
import {
  validateHorseId,
  rejectPollutedRequest,
} from '../../modules/horses/routes/_validators.mjs';
import logger from '../../utils/logger.mjs';
import {
  InvalidCursorError,
  parsePaginationParams,
  buildPaginatedResponse,
} from '../../utils/paginationHelper.mjs';
import { getHorseVisit, getHorseVisitFoals, getHorseVisitShowResults } from './horseVisitQuery.mjs';
import { getHorseProgenyHonors } from './horseProgenyHonorsQuery.mjs';
import { can } from '../../modules/staff/index.mjs';
import { foalsPerPage } from '../../modules/horses/index.mjs';

const router = express.Router();

router.get(
  '/:id/visit',
  queryRateLimiter,
  authenticateToken,
  rejectPollutedRequest,
  validateHorseId,
  async (req, res) => {
    try {
      // Equoria-w4bvy: only the game owner is sent hidden trait names (the
      // response guard then marks her response private, no-store).
      const visit = await getHorseVisit(Number.parseInt(req.params.id, 10), req.user.id, {
        includeHiddenTraits: can(req.user, 'traits.hidden.view'),
      });
      if (!visit) {
        return res.status(404).json({ success: false, message: 'Horse not found', status: 'fail' });
      }
      return res.json({ success: true, data: visit });
    } catch (error) {
      logger.error(`[horseVisitRoutes GET /:id/visit] ${error.message}`);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  },
);

/**
 * GET /horses/:id/visit/show-results?page&limit — the horse's show ledger for
 * the visitor page's Show Results tab (q205: visitors see everything on a
 * horse's page, read-only). The same rows and paging as the owner's
 * GET /competition/results/horse/:horseId; 404 when there is no such horse.
 */
router.get(
  '/:id/visit/show-results',
  queryRateLimiter,
  authenticateToken,
  rejectPollutedRequest,
  validateHorseId,
  async (req, res) => {
    try {
      const horseId = Number.parseInt(req.params.id, 10);
      const { page, limit, skip } = parsePaginationParams(req, { defaultLimit: 50, maxLimit: 100 });
      const ledger = await getHorseVisitShowResults(horseId, { skip, take: limit });
      if (!ledger) {
        return res.status(404).json({ success: false, message: 'Horse not found', status: 'fail' });
      }
      return buildPaginatedResponse(res, ledger.rows, { page, limit, total: ledger.total });
    } catch (error) {
      logger.error(`[horseVisitRoutes GET /:id/visit/show-results] ${error.message}`);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  },
);

/**
 * GET /horses/:id/visit/offspring?cursor= — the foals after the first 24, for owner and visitor
 * alike (Equoria-vdsgk.2). Id and name only, with the total and `pageInfo`.
 */
router.get(
  '/:id/visit/offspring',
  queryRateLimiter,
  authenticateToken,
  rejectPollutedRequest,
  validateHorseId,
  async (req, res) => {
    try {
      const { cursor } = req.query;
      const page = await getHorseVisitFoals(
        Number.parseInt(req.params.id, 10),
        cursor === undefined || cursor === '' ? null : cursor,
      );
      if (!page) {
        return res.status(404).json({ success: false, message: 'Horse not found', status: 'fail' });
      }
      const { foals, total, pageInfo } = page;
      return res.json({ success: true, data: foals, total, pageInfo });
    } catch (error) {
      if (error instanceof InvalidCursorError) {
        return res.status(400).json({ success: false, message: error.message });
      }
      logger.error(`[horseVisitRoutes GET /:id/visit/offspring] ${error.message}`);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  },
);

/** Honors are asked for one page of names at a time. */
const maxFoalsPerRequest = foalsPerPage;

/** `foals=90,91` as numbers, or null when it is not one list of 1 to 24 horse ids. */
function foalIdsOf(raw) {
  if (typeof raw !== 'string') {
    return null; // missing, or sent twice
  }
  const parts = raw.split(',');
  if (parts.length > maxFoalsPerRequest || !parts.every(part => /^[1-9]\d{0,9}$/.test(part))) {
    return null;
  }
  const ids = parts.map(Number);
  return ids.every(id => id <= maxPostgresInt) ? ids : null;
}

/**
 * GET /horses/:id/progeny-honors?foals=90,91 — what these foals of the horse are known for
 * (Equoria-vdsgk.1): Hall of Fame, highest Prestige rank, Conformation title and best show
 * result, the same for owner and visitor. Only foals with something to show are returned.
 */
router.get(
  '/:id/progeny-honors',
  queryRateLimiter,
  authenticateToken,
  rejectPollutedRequest,
  validateHorseId,
  async (req, res) => {
    try {
      const foalIds = foalIdsOf(req.query.foals);
      if (!foalIds) {
        return res
          .status(400)
          .json({ success: false, message: `Ask for 1 to ${maxFoalsPerRequest} foals` });
      }
      const foals = await getHorseProgenyHonors(Number.parseInt(req.params.id, 10), foalIds);
      if (!foals) {
        return res.status(404).json({ success: false, message: 'Horse not found', status: 'fail' });
      }
      return res.json({ success: true, data: { foals } });
    } catch (error) {
      logger.error(`[horseVisitRoutes GET /:id/progeny-honors] ${error.message}`);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  },
);

export default router;
