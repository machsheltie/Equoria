import express from 'express';
import { body, param, validationResult } from 'express-validator';
import conformationShowRoutes from './conformationShowRoutes.mjs';
import { getUserResultsSummary } from '../services/resultModelService.mjs';
import { getShowResultsView, toPlayerShowStatus } from '../services/competitionResultRecord.mjs';
import { playerShowStatus } from '../services/playerShowView.mjs';
import { requireOwnership } from '../../../middleware/ownership.mjs';
import {
  getActiveDisciplineTypes,
  getCompetitionEligibilitySummary,
} from '../services/competitionEligibilitySummary.mjs';
import { getShowEntryOptions, ShowEntryOptionsError } from '../services/showEntryOptions.mjs';
import { getDisciplineConfig } from '../rules/disciplineConfig.mjs';
import { calculateHorseLevel } from '../rules/competitionLevels.mjs';
import { competitionDisciplines, isKnownDiscipline } from '../rules/disciplineRules.mjs';
import auth from '../../../middleware/auth.mjs';
import {
  queryRateLimiter,
  mutationRateLimiter,
} from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import logger from '../../../utils/logger.mjs';
import { starterStatKeys } from '../../horses/index.mjs';
import { maxPostgresInt } from '../../../constants/postgresInt.mjs';
import { InvalidCursorError, readKeysetParams } from '../../../utils/paginationHelper.mjs';
import {
  getShowMetadata,
  getShowEntriesPage,
  getShowEntriesWithHorseStats,
} from '../services/competitionRouteQueries.mjs';
import { listMajorEvents } from '../controllers/majorEventsController.mjs';
import { getThemeShows } from '../services/themeShowList.mjs';
import { listOpenShows } from '../controllers/openShowsController.mjs';
import { enterCompetitionShow } from '../controllers/competitionEntryController.mjs';
import { showEntrySummary } from '../controllers/entrySummaryController.mjs';

const router = express.Router();

router.get('/', queryRateLimiter, auth, listOpenShows);
router.get('/major-events', queryRateLimiter, auth, listMajorEvents);
router.get('/entry-summary', queryRateLimiter, auth, showEntrySummary);
// Equoria-4m2ca.9.1: the open shows of the months' themes, for the Seasonal Events page.
router.get('/theme-shows', queryRateLimiter, auth, async (req, res) => {
  try {
    const data = await getThemeShows();
    res.set('Cache-Control', 'no-store');
    return res.json({ success: true, data });
  } catch (error) {
    logger.error(`[competitionRoutes.GET /theme-shows] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to load the theme shows' });
  }
});

/**
 * POST /enter-show — REMOVED (Equoria-kacla, 410 Gone)
 *
 * This was the legacy instant enter-and-run path: it synchronously called
 * `enterAndRunShow` and returned competition results immediately. That
 * directly contradicts the canonical 7-day deferred-window show model
 * (Equoria-nx8t1, commit 68a86c66b): a beta player hitting it got instant,
 * exploitable results outside the cron-scored window.
 *
 * Resolution chosen (OPTIMAL_FIX §1/§5): hard-deprecate with 410 Gone.
 * Nothing beta-facing called this — the frontend `competitionsApi` never
 * referenced `/enter-show`; only test mocks/backend tests did. There is no
 * UI to keep working, so the instant path is removed outright rather than
 * delegated. Players use `POST /api/v1/shows/create` then
 * `POST /api/v1/competition/enter`; the nightly cron scores shows at day 7.
 *
 * `mutationRateLimiter` is kept so the deprecation response still carries
 * standard rate-limit headers (locked by competition-rate-limiting.test).
 */
router.post('/enter-show', mutationRateLimiter, auth, (req, res) => {
  logger.info(
    `[competitionRoutes.POST /enter-show] 410 Gone — legacy instant path removed (Equoria-kacla); user ${req.user?.id}`,
  );
  return res.status(410).json({
    success: false,
    message:
      'The instant enter-and-run competition path has been removed. Shows now use a 7-day deferred window: create a show with POST /api/v1/shows/create, enter horses with POST /api/v1/competition/enter, and the nightly cron scores it 7 days after creation.',
  });
});

/**
 * GET /show/:showId/results
 * One show's results as a scoped DTO (Equoria-q4uem.10, owner ruling R4):
 * show header + one row per result; never raw horse/show rows. Shape owned by
 * competitionResultRecord.getShowResultsView.
 */
router.get('/show/:showId/results', queryRateLimiter, async (req, res) => {
  try {
    const showId = parseInt(req.params.showId, 10);

    // Bounded at the Postgres Int range: a larger id reached Prisma and
    // answered 500 (Equoria-mp5su).
    if (isNaN(showId) || showId <= 0 || showId > maxPostgresInt) {
      return res.status(400).json({
        success: false,
        message: 'Invalid show ID',
      });
    }

    const view = await getShowResultsView(showId, req.user?.id);
    logger.info(`[competitionRoutes.GET /show/${showId}/results] Retrieved ${view.count} results`);
    res.json(view);
  } catch (error) {
    logger.error(`[competitionRoutes.GET /show/:showId/results] Error: ${error.message}`);
    res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Something went wrong',
    });
  }
});

/**
 * GET /show/:showId/entries
 * Scouting endpoint (Equoria-lfkw1, UX-spec 11.3.5 / Journey 4).
 *
 * Returns the REAL list of horses currently entered in an open show so
 * players can scout the field during the 7-day entry window. Per entered
 * horse: breed, level, top-3 stats, and the player who entered it (the
 * entrant keeps the result if the horse is sold mid-window, owner ruling
 * q256; Equoria-bm9ag). Plus header data (entry count, days remaining, show
 * status) and `yourEntered`, how many of the entries the reader made.
 *
 * ?limit (20, at most 100) or ?cursor reads one page, first entered first by
 * entry id, and adds `pageInfo: { nextCursor, hasMore }`; `entryCount` and
 * `yourEntered` stay those of the whole field. Without them the whole field is
 * sent, by time of entry. A cursor that is not one of this show's is a 400
 * (Equoria-71g96).
 *
 * Authenticated (the whole /api/competition router is mounted under the
 * app's authRouter, which applies authenticateToken). Scouting is a
 * logged-in player action during the 7-day entry window. No player data
 * beyond the entrant's user id (`ownerId`) and display name (`ownerName`)
 * is exposed.
 */
router.get(
  '/show/:showId/entries',
  queryRateLimiter,
  [
    // Bounded at the Postgres Int range: a larger id reached Prisma and
    // answered 500 (Equoria-mp5su).
    param('showId')
      .isInt({ min: 1, max: maxPostgresInt })
      .withMessage('Show ID must be a positive integer'),
  ],
  async (req, res) => {
    try {
      const validationErrors = validationResult(req);
      if (!validationErrors.isEmpty()) {
        return res.status(400).json({
          success: false,
          message: 'Invalid show ID',
          errors: validationErrors.array(),
        });
      }

      const showId = parseInt(req.params.showId, 10);

      const show = await getShowMetadata(showId);

      if (!show || show.status === 'cancelled') {
        return res.status(404).json({ success: false, message: 'Show not found' });
      }

      // A horse's top stats come from its ten stats (CHAT-1208-TEN-STAT, Equoria-10u77.2).
      const statKeys = starterStatKeys;

      // Only these two: this list has no numbered pages.
      const { limit, cursor } = req.query;
      const page =
        limit !== undefined || cursor !== undefined
          ? await getShowEntriesPage(showId, req.user.id, readKeysetParams({ limit, cursor }))
          : null;
      const entries = page?.entries ?? (await getShowEntriesWithHorseStats(showId, req.user.id));

      const field = entries.map(e => {
        const h = e.horse;
        const allStats = statKeys.map(k => ({ name: k, value: h?.[k] ?? 0 }));
        const topStats = [...allStats].sort((a, b) => b.value - a.value).slice(0, 3);
        // The horse's level in this show's discipline: the same
        // calculateHorseLevel() the eligibility summary and the horse page's
        // Discipline Scores use (the scorer's flat score; Equoria-n56bt).
        let level;
        try {
          level = h ? calculateHorseLevel(h, show.discipline) : null;
        } catch {
          level = null;
        }
        return {
          entryId: e.id,
          enteredAt: e.createdAt,
          horseId: h?.id,
          name: h?.name ?? 'Unknown',
          breed: h?.breed?.name ?? null,
          level,
          // The entrant, not the horse's current owner: a horse sold
          // mid-window still settles to the player who entered it (q256).
          ownerId: e.user?.id ?? null,
          ownerName: e.user?.username ?? null,
          topStats,
        };
      });

      let daysRemaining = null;
      if (show.closeDate) {
        const ms = new Date(show.closeDate).getTime() - Date.now();
        daysRemaining = ms > 0 ? Math.ceil(ms / (24 * 60 * 60 * 1000)) : 0;
      }

      logger.info(
        `[competitionRoutes.GET /show/${showId}/entries] ${field.length} entries (status=${show.status})`,
      );

      res.json({
        success: true,
        show: {
          id: show.id,
          name: show.name,
          discipline: show.discipline,
          entryFee: show.entryFee,
          // The shows list's word; a quarantined show keeps its own wording (q30).
          ...(show.status === 'quarantined'
            ? toPlayerShowStatus(show.status)
            : { status: await playerShowStatus(show) }),
          closeDate: show.closeDate,
        },
        entryCount: page?.entryCount ?? field.length,
        yourEntered:
          page?.yourEntered ?? entries.filter(({ user }) => user.id === req.user.id).length,
        daysRemaining,
        entries: field,
        ...(page ? { pageInfo: page.pageInfo } : {}),
      });
    } catch (error) {
      if (error instanceof InvalidCursorError) {
        return res.status(400).json({ success: false, message: error.message });
      }
      logger.error(`[competitionRoutes.GET /show/:showId/entries] Error: ${error.message}`);
      res.status(500).json({
        success: false,
        message: 'Internal server error',
        error: process.env.NODE_ENV === 'development' ? error.message : 'Something went wrong',
      });
    }
  },
);

/**
 * GET /api/v1/competition/show/:showId/entry-options (Equoria-6y89o)
 * The signed-in player's horses judged against this show by the entry
 * transaction's own rules: eligible or the reason not, already entered, and
 * the rider and groom; for a Parade also the decorations worn and whether
 * Glitter Spray covers the run night. Owner from req.user.id only. Read-only.
 */
router.get(
  '/show/:showId/entry-options',
  queryRateLimiter,
  auth,
  [
    param('showId')
      .isInt({ min: 1, max: maxPostgresInt })
      .withMessage('Show ID must be a positive integer')
      .toInt(),
  ],
  async (req, res) => {
    const validationErrors = validationResult(req);
    if (!validationErrors.isEmpty()) {
      return res.status(400).json({
        success: false,
        code: 'validationFailed',
        message: 'Validation failed',
        errors: validationErrors.array(),
      });
    }
    try {
      const data = await getShowEntryOptions({ showId: req.params.showId, userId: req.user.id });
      return res.json({ success: true, data });
    } catch (error) {
      if (error instanceof ShowEntryOptionsError) {
        return res
          .status(error.status)
          .json({ success: false, code: error.code, message: error.message });
      }
      logger.error(`[competitionRoutes.GET /show/:showId/entry-options] Error: ${error.message}`);
      return res
        .status(500)
        .json({ success: false, code: 'internalError', message: 'Internal server error' });
    }
  },
);

// GET /horse/:horseId/results was removed with the duplicate lookups (owner ruling
// 2026-10-28, q151, Equoria-a7f1p): the Show Results tab reads
// GET /competition/results/horse/:horseId.

/**
 * GET /api/v1/competition/user-results
 * Return the authenticated users competition results across ALL of their
 * horses, grouped by show, ordered by runDate DESC (newest first).
 *
 * Response shape matches the frontend CompetitionResultsList consumers
 * expectation (CompetitionResultSummary[]) so useUserCompetitionResults
 * can render directly:
 *   {
 *     success: true,
 *     results: [{
 *       competitionId, competitionName, discipline, date,
 *       totalParticipants, prizePool,
 *       userResults: [{ horseId, horseName, rank, ageClass, fieldSize, score, prizeWon, horsePointsAwarded, isFirstWin, viewed }]
 *     }, ...],
 *     count
 *   }
 *
 * Security:
 *   - Auth-gated (mounted on authRouter -> authenticateToken).
 *   - Owner derived from req.user.id ONLY. Any userId query param is
 *     intentionally IGNORED - accepting it would be IDOR (Equoria-oey96.5).
 *   - Rate limited by queryRateLimiter.
 */
router.get('/user-results', queryRateLimiter, auth, async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      // Defensive - authenticateToken should reject upstream; fail closed
      // in case of upstream refactor.
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    // All data access + shaping lives in the service so we stay
    // Equoria-becrm-compliant (no prisma in routes) and the aggregation
    // is unit-testable at the service level.
    const summaries = await getUserResultsSummary(userId);

    logger.info(`[competitionRoutes.GET /user-results] user=${userId} shows=${summaries.length}`);

    return res.json({ success: true, results: summaries, count: summaries.length });
  } catch (error) {
    logger.error(`[competitionRoutes.GET /user-results] Error: ${error.message}`);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Something went wrong',
    });
  }
});

/**
 * POST /api/competition/enter
 * Enter a horse in a competition with enhanced validation
 *
 * Request body:
 * {
 *   "horseId": 1,
 *   "showId": 1
 * }
 *
 * Security: Validates horse ownership via requireOwnership middleware
 * (atomic single-query check from req.body; Equoria-8ug7 / spec-5oll).
 *
 * The handler is controllers/competitionEntryController.enterCompetitionShow.
 * This is the game's only ridden show-entry door: the duplicate
 * POST /shows/:id/enter was removed (owner ruling Q-DESK-511 A, Equoria-xfzxz).
 */
router.post(
  '/enter',
  mutationRateLimiter,
  auth,
  [
    // toInt(): a JSON body may carry an id as a numeric string ("5"); isInt
    // accepts it but does not convert it, and the string reached Prisma and
    // answered 500 (Equoria-mp5su). The handler and the entry transaction get
    // numbers. requireOwnership still range-checks horseId.
    body('horseId').isInt({ min: 1 }).withMessage('Horse ID must be a positive integer').toInt(),
    // Bounded at the Postgres Int range: a larger id reached Prisma and
    // answered 500 (Equoria-mp5su). Not an array: isInt checks each element
    // and toInt maps over it, so [5] or ["5"] passed and reached Prisma as a
    // list (500). horseId needs no such guard here: requireOwnership refuses
    // any non-scalar id with 400 "Invalid horse ID" before a query.
    body('showId')
      .not()
      .isArray()
      .withMessage('Show ID must be a positive integer')
      .bail()
      .isInt({ min: 1, max: maxPostgresInt })
      .withMessage('Show ID must be a positive integer')
      .toInt(),
  ],
  // Express-validator only attaches results to the request; it doesn't
  // short-circuit. We need this in a dedicated middleware BEFORE
  // requireOwnership so a non-numeric horseId returns 400 "Validation
  // failed" (express-validator's contract) instead of 400 "Invalid horse
  // ID" (requireOwnership's contract for malformed IDs).
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      logger.warn(
        `[competitionRoutes.POST /enter] Validation errors: ${JSON.stringify(errors.array())}`,
      );
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array(),
      });
    }
    next();
  },
  requireOwnership('horse', { idParam: 'horseId', from: 'body' }),
  enterCompetitionShow,
);

/**
 * POST /api/competition/execute — REMOVED (Equoria-kacla, 410 Gone)
 *
 * This was a host-triggered instant executor: it called
 * `executeEnhancedCompetition` synchronously, scoring and paying out a show
 * on demand. That bypasses the canonical 7-day window entirely — a show
 * creator could score their own show the moment entries existed, defeating
 * the deferred model (Equoria-nx8t1).
 *
 * Resolution (OPTIMAL_FIX §1/§5): hard-deprecate with 410 Gone. The ONLY
 * sanctioned executor is the nightly cron `executeClosedShows` in
 * showController.mjs, which runs every show exactly once at `closeDate`
 * (createdAt + 7d) and is idempotent. Nothing beta-facing called this
 * endpoint (no frontend reference); removing it closes the on-demand-execute
 * exploit. `mutationRateLimiter` is kept so the response carries rate-limit
 * headers (locked by competition-rate-limiting.test).
 */
router.post('/execute', mutationRateLimiter, auth, (req, res) => {
  logger.info(
    `[competitionRoutes.POST /execute] 410 Gone — on-demand execution removed (Equoria-kacla); user ${req.user?.id}`,
  );
  return res.status(410).json({
    success: false,
    message:
      'On-demand competition execution has been removed. Shows are scored automatically by the nightly cron 7 days after creation (the 7-day deferred-window model). Use POST /api/v1/shows/create and POST /api/v1/competition/enter.',
  });
});

/**
 * GET /api/competition/eligibility/:horseId/:discipline
 * Check horse eligibility for a specific discipline
 *
 * Security: Validates horse ownership before checking eligibility
 */
router.get(
  '/eligibility/:horseId/:discipline',
  queryRateLimiter,
  auth,
  [
    param('horseId').isInt({ min: 1 }).withMessage('Horse ID must be a positive integer'),
    param('discipline')
      .isString()
      .isLength({ min: 1 })
      .withMessage('Discipline must be a non-empty string'),
  ],
  // The breed is the Gaited rule's input (Equoria-uszhf).
  requireOwnership('horse', { idParam: 'horseId', include: ['breed'] }),
  async (req, res) => {
    try {
      // Check for validation errors
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        logger.warn(
          `[competitionRoutes.GET /eligibility] Validation errors: ${JSON.stringify(errors.array())}`,
        );
        return res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array(),
        });
      }

      const { horseId, discipline } = req.params;
      const horse = req.horse; // Cached by requireOwnership middleware

      logger.info(
        `[competitionRoutes.GET /eligibility] Checking eligibility for horse ${horseId} in ${discipline}`,
      );

      if (!isKnownDiscipline(discipline)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid discipline',
          availableDisciplines: competitionDisciplines,
        });
      }

      const eligibility = await getCompetitionEligibilitySummary(horse, discipline, {
        userId: req.user.id,
      });

      logger.info(
        `[competitionRoutes.GET /eligibility] Horse ${horseId} eligibility checked for ${discipline}`,
      );

      res.status(200).json({
        success: true,
        data: {
          horseId: parseInt(horseId),
          horseName: horse.name,
          discipline,
          eligibility,
        },
      });
    } catch (error) {
      logger.error(`[competitionRoutes.GET /eligibility] Error: ${error.message}`);
      res.status(500).json({
        success: false,
        message: 'Internal server error',
        error: process.env.NODE_ENV === 'development' ? error.message : 'Something went wrong',
      });
    }
  },
);

/**
 * GET /api/competition/active-types/:horseId
 * The discipline types the horse is active in (0-3), so the horse page and the
 * show entry screen can name them. Equoria-glwx5 (Vol 13 row 9). Read by the
 * SAME rule the entry check uses (loadActiveDisciplineTypes); never a count.
 */
router.get(
  '/active-types/:horseId',
  queryRateLimiter,
  auth,
  [param('horseId').isInt({ min: 1 }).withMessage('Horse ID must be a positive integer')],
  requireOwnership('horse', { idParam: 'horseId' }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, message: 'Validation failed' });
    }
    try {
      const horseId = req.horse.id;
      const activeDisciplineTypes = await getActiveDisciplineTypes(horseId);
      return res.status(200).json({ success: true, data: { horseId, activeDisciplineTypes } });
    } catch (error) {
      logger.error(`[competitionRoutes.GET /active-types] Error: ${error.message}`);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  },
);

// ---------------------------------------------------------------------------
// /conformation/* — conformation-show sub-router (Equoria-pety, 31F-2 Task 3)
// ---------------------------------------------------------------------------
// Keep this mounted BEFORE any future parameterised `/:competitionId/*` route
// so the literal `/conformation` prefix is matched before express could bind it
// as a `competitionId`. (The former `POST /:competitionId/claim-prizes` route
// that this comment used to guard was removed under Equoria-m1jmb — the
// frontend claim concept was deleted under Equoria-o3try and prizes now
// auto-credit at show settlement — but the ordering discipline stays so a new
// parameterised route can't shadow this sub-router.) Auth + csrfProtection are
// inherited from the parent authRouter in app.mjs.
router.use('/conformation', conformationShowRoutes);

/**
 * GET /api/competition/disciplines
 * Get all available competition disciplines
 */
router.get('/disciplines', queryRateLimiter, async (req, res) => {
  try {
    const disciplines = [...competitionDisciplines];
    const disciplineDetails = disciplines.map(discipline => ({
      name: discipline,
      config: getDisciplineConfig(discipline),
    }));

    res.status(200).json({
      success: true,
      data: {
        disciplines,
        disciplineDetails,
        total: disciplines.length,
      },
    });
  } catch (error) {
    logger.error(`[competitionRoutes.GET /disciplines] Error: ${error.message}`);
    res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Something went wrong',
    });
  }
});

export default router;
