/**
 * User Routes
 * API endpoints for user-related operations
 */

import express from 'express';
import { param, query, validationResult } from 'express-validator';
import {
  getUserProgressAPI,
  getUserActivity,
  getCommunityActivity,
  searchUsers,
  getUserCompetitionStats,
  getGameNotifications,
  markGameNotificationsRead,
} from '../controllers/userController.mjs';
import {
  getUserPrizeHistory,
  prizeHistoryDateRanges,
  prizeHistorySortFields,
} from '../services/userPrizeHistoryService.mjs';
import { getPublicPlayerProfileByUsername } from '../services/publicPlayerProfileService.mjs';
import { refuseAccountDeletion } from '../controllers/gdprAccountController.mjs';
import { authenticateToken } from '../../../middleware/auth.mjs';
import { requireSelfAccess } from '../../../middleware/ownership.mjs';
import {
  queryRateLimiter,
  mutationRateLimiter,
} from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import { parsePaginationParams } from '../../../utils/paginationHelper.mjs';
import { isSavableText } from '../../../constants/savableText.mjs';
import logger from '../../../utils/logger.mjs';

const router = express.Router();

/** GET /api/users/community/activity — get global community activity feed (max 20) */
router.get('/community/activity', queryRateLimiter, authenticateToken, getCommunityActivity);

/**
 * Validation middleware for user ID parameter
 */
const validateUserId = [
  param('id') // For /:id/progress route
    .isUUID()
    .withMessage('User ID must be a valid UUID')
    .notEmpty()
    .withMessage('User ID is required'),

  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      logger.warn(`[userRoutes] Validation errors for /:id: ${JSON.stringify(errors.array())}`);
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array(),
      });
    }
    next();
  },
];

/** GET /api/users/search?username=&limit=&page= — find users by username PREFIX (case-insensitive, paginated).
 *  Returns only { id, username } — no PII (Equoria-o7c0x L3). */
router.get('/search', queryRateLimiter, authenticateToken, async (req, res) => {
  const sent = req.query.username;
  const q = isSavableText(sent) ? sent.trim() : '';
  if (!q || q.length < 2) {
    return res
      .status(400)
      .json({ success: false, message: 'username query must be at least 2 chars' });
  }
  try {
    const { limit, skip } = parsePaginationParams(req, { defaultLimit: 10, maxLimit: 50 });
    const { users, total } = await searchUsers(q, { limit, skip });
    return res.json({
      success: true,
      data: {
        users,
        pagination: { total, limit, offset: skip, hasMore: skip + limit < total },
      },
    });
  } catch (err) {
    logger.error(`[userRoutes.search] Error: ${err.message}`);
    return res.status(500).json({ success: false, message: 'Search failed' });
  }
});

/** GET /api/users/public/:username — safe public player profile (no PII; Equoria-h3b6u). */
router.get('/public/:username', queryRateLimiter, authenticateToken, async (req, res) => {
  const sent = req.params.username;
  const username = isSavableText(sent) ? sent.trim() : '';
  if (!username || username.length > 100) {
    return res.status(400).json({ success: false, message: 'Invalid username' });
  }
  try {
    const profile = await getPublicPlayerProfileByUsername(username);
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Player not found' });
    }
    return res.json({ success: true, data: { player: profile } });
  } catch (err) {
    logger.error(`[userRoutes.publicProfile] Error: ${err.message}`);
    return res.status(500).json({ success: false, message: 'Failed to load player profile' });
  }
});

// GET /transactions (the player's bank transaction history) is bank's route:
// modules/bank/routes/bankUserTransactionsRoutes.mjs, mounted at /users ahead of
// this router by backend/app/routers.mjs (Equoria-q4uem.4, WS4 S4).

/** GET /api/users/me/game-notifications — unread game notification list + unreadCount */
router.get('/me/game-notifications', queryRateLimiter, authenticateToken, getGameNotifications);

/** PATCH /api/users/me/game-notifications/read-all — mark all game notifications as read */
router.patch(
  '/me/game-notifications/read-all',
  mutationRateLimiter,
  authenticateToken,
  markGameNotificationsRead,
);

/**
 * @swagger
 * /api/user/{id}/progress:
 *   get:
 *     summary: Get user progress information
 *     tags: [User]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: User ID
 *     responses:
 *       200:
 *         description: User progress retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 message:
 *                   type: string
 *                   example: "User progress retrieved successfully"
 *                 data:
 *                   type: object
 *                   properties:
 *                     userId:
 *                       type: integer
 *                       example: 1
 *                     name:
 *                       type: string
 *                       example: "Alex"
 *                     level:
 *                       type: integer
 *                       example: 4
 *                     xp:
 *                       type: integer
 *                       example: 230
 *                     xpToNextLevel:
 *                       type: integer
 *                       example: 70
 *       400:
 *         description: Validation error or Invalid User ID format
 *       404:
 *         description: User not found
 *       500:
 *         description: Internal server error
 */
router.get(
  '/:id/progress',
  queryRateLimiter,
  authenticateToken,
  validateUserId,
  requireSelfAccess(),
  getUserProgressAPI,
);
router.get(
  '/:id/activity',
  queryRateLimiter,
  authenticateToken,
  validateUserId,
  requireSelfAccess(),
  getUserActivity,
);

// GET /:id was retired (owner ruling 2026-10-28 q151, Equoria-s6cd0): it duplicated
// GET /api/v1/auth/profile and /auth/me, and sent an invented stable limit.
// SECURITY (Equoria-sfexv, P2): POST /api/v1/users was REMOVED. It exposed a
// duplicate, weaker user-creation path: a 6-char password floor and no COPPA
// age gate / starter-account policy, unlike the canonical
// POST /api/v1/auth/register (12-char + 4-class password, mandatory DOB +
// server-side under-13 rejection). Because this router mounts on the
// authRouter (/api/v1/users), the old route also let any *authenticated*
// ordinary user mint arbitrary accounts. Account creation has exactly one
// front door: /api/v1/auth/register. There are no in-repo callers (no
// frontend POST to /api/v1/users; tests/scripts use the createUser model
// helper directly, not this HTTP route), so the route + its controller were
// deleted rather than admin-gated. An anonymous or authenticated
// POST /api/v1/users now finds no matching route and returns 404.

// PUT /:id (a second account-edit door, duplicating PUT /api/v1/auth/profile
// and PATCH /api/v1/auth/profile/preferences, which the game uses) was removed:
// owner ruling Q-DESK-511 A (2026-12-07, Equoria-xfzxz). It answers the app's 404.
// DELETE /api/v1/users/:id — CLOSED (owner ruling, Equoria-gfany: players
// cannot delete their accounts). It sits BEHIND `authenticateToken` and BEFORE
// `validateUserId` / `requireSelfAccess`, so the caller's own id, another
// player's id, a missing id and a malformed id share one 403 body (no oracle).
// See `refuseAccountDeletion` for the full ruling.
router.delete('/:id', mutationRateLimiter, authenticateToken, refuseAccountDeletion);

/**
 * GET /api/users/:userId/competition-stats
 *
 * Aggregated competition statistics across all horses owned by a user.
 * Powers the /my-stable page's career totals (Story 21S-4).
 */
router.get(
  '/:userId/competition-stats',
  queryRateLimiter,
  authenticateToken,
  [
    param('userId').isUUID().withMessage('User ID must be a valid UUID').notEmpty(),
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
  // CodeRabbit (2026-04-20): add self-access guard so authenticated users
  // cannot read another user's aggregated competition stats (IDOR).
  requireSelfAccess('userId'),
  getUserCompetitionStats,
);

/**
 * GET /api/users/:userId/prize-history
 * Retrieve paginated competition prize history for a user.
 * Returns competition results where a horse owned by the user placed.
 *
 * Query params: limit (default 20, max 100), offset (default 0), the filters
 * dateRange, horseId and discipline, and sortBy with sortDirection.
 * `summary` and `filterOptions` cover the whole career whatever the filters
 * (Equoria-qwq3t).
 * Security: User can only access their own prize history.
 */
router.get(
  '/:userId/prize-history',
  queryRateLimiter,
  [
    param('userId')
      .isUUID()
      .withMessage('User ID must be a valid UUID')
      .notEmpty()
      .withMessage('User ID is required'),
    // Equoria-0y450: one text each. A doubled value arrives as a list, which
    // the checks below would look at item by item.
    query(['dateRange', 'horseId', 'discipline', 'sortBy', 'sortDirection', 'limit', 'offset'])
      .optional()
      .custom(value => typeof value === 'string')
      .withMessage('each query value must be given once'),
    // An empty limit or offset means the default.
    query('limit')
      .optional({ values: 'falsy' })
      .isInt({ min: 1 })
      .withMessage('limit must be a whole number from 1'),
    query('offset')
      .optional({ values: 'falsy' })
      .isInt({ min: 0, max: 2147483647 })
      .withMessage('offset must be a whole number from 0'),
    query('dateRange')
      .optional()
      .isIn(prizeHistoryDateRanges)
      .withMessage(`dateRange must be one of ${prizeHistoryDateRanges.join(', ')}`),
    query('horseId')
      .optional()
      .isInt({ min: 1, max: 2147483647 })
      .withMessage('horseId must be a horse id'),
    query('discipline')
      .optional()
      .isLength({ max: 100 })
      .bail()
      .custom(isSavableText)
      .withMessage('discipline must be one discipline'),
    query('sortBy')
      .optional()
      .isIn(prizeHistorySortFields)
      .withMessage(`sortBy must be one of ${prizeHistorySortFields.join(', ')}`),
    query('sortDirection')
      .optional()
      .isIn(['asc', 'desc'])
      .withMessage('sortDirection must be asc or desc'),
    (req, res, next) => {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        logger.warn(
          `[userRoutes] Validation errors for /:userId/prize-history: ${JSON.stringify(errors.array())}`,
        );
        return res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array(),
        });
      }
      next();
    },
  ],
  authenticateToken,
  requireSelfAccess('userId'),
  async (req, res) => {
    try {
      const { userId } = req.params;
      const limit = Math.min(Number(req.query.limit || 20), 100);
      const offset = Number(req.query.offset || 0);

      const { dateRange, horseId, discipline, sortBy, sortDirection } = req.query;

      const { total, results, summary, filterOptions } = await getUserPrizeHistory(userId, {
        limit,
        offset,
        dateRange,
        horseId: horseId && Number(horseId),
        discipline,
        sortBy,
        sortDirection,
      });

      const formatted = results.map(r => ({
        competitionResultId: r.id,
        competitionName: r.showName,
        horseName: r.horse.name,
        horseId: r.horse.id,
        placement: r.placement,
        prizeMoney: Number(r.prizeWon) || 0,
        discipline: r.discipline,
        runDate: r.runDate,
      }));

      logger.info(
        `[userRoutes.GET /:userId/prize-history] Retrieved ${formatted.length} results for user ${userId}`,
      );

      return res.json({
        success: true,
        data: {
          prizeHistory: formatted,
          pagination: {
            total,
            limit,
            offset,
            hasMore: offset + limit < total,
          },
          summary,
          filterOptions,
        },
      });
    } catch (error) {
      logger.error(`[userRoutes.GET /:userId/prize-history] Error: ${error.message}`);
      return res.status(500).json({
        success: false,
        message: 'Internal server error',
      });
    }
  },
);

/**
 * POST /:id/add-xp — REMOVED (Equoria-bvddn.1, audit 2026-09-25, mirrors
 * Equoria-6p398.3's horse-XP closure).
 *
 * This was gated only by `requireSelfAccess()`. The `body('amount')
 * .isInt({ min: 1 })` rule never actually fired: the validation-result check
 * lives inside `validateUserId`, which runs BEFORE the `amount` rule is
 * appended to this array, so it ran against an empty error list every time.
 * `addXpController` forwarded `req.body.amount` straight to `addXpToUser`
 * with no bound, so any authenticated player could POST an arbitrary amount
 * (e.g. `{"amount":2000000000}`) against their own account and have it
 * applied verbatim — HTTP 200, `User.xp`/`level` raised on demand. User
 * level/XP feeds public leaderboards (leaderboardService.mjs) and the
 * trainer roster cap (trainerMarketplaceController.mjs), so this was a
 * self-serve progression faucet, the same shape as the horse-XP faucet
 * closed under Equoria-6p398.3.
 *
 * Resolution: remove the manual grant from the player API outright, same as
 * the horse precedent — nothing server-side calls `addXpController` (no
 * admin route, script, seed, or E2E spec) and the frontend never called this
 * route either. User XP is SERVER-AUTHORITATIVE: the only writers are
 * `addXpToUser`/`addXpToUserCore` (`userModelService.mjs`), called from
 * `trainingController.mjs` for training completion and
 * `competitionAwards.awardPlacementProgression` for competition placement —
 * both server-computed. Owners keep `GET /:id/progress` to read XP/level.
 *
 * 410 (not 404) mirrors the established hard-deprecation idiom (horse
 * award-xp, `/enter-show`). Unlike the horse router (which applies
 * `authenticateToken` at `router.use(...)` router-level), this file applies
 * it per-route, so `authenticateToken` is kept here — same as this file's
 * other closed route, `DELETE /:id` (refuseAccountDeletion) — so an
 * anonymous caller still gets 401. What's removed is `validateUserId`,
 * `requireSelfAccess()`, and the dead `body('amount')` rule: the refusal
 * runs before any of that validation, so a malformed id or cross-user id
 * gets the same closed answer without running UUID or self-access checks
 * first. `mutationRateLimiter` is kept so the response still carries
 * standard rate-limit headers.
 */
router.post('/:id/add-xp', mutationRateLimiter, authenticateToken, (req, res) => {
  logger.info(
    '[userRoutes.POST /:id/add-xp] 410 Gone — manual XP grants removed (Equoria-bvddn.1, audit 2026-09-25)',
  );
  return res.status(410).json({
    success: false,
    message:
      'Manual user XP awards have been removed. XP is awarded by the server from training and competition results; read progress at GET /api/v1/users/:id/progress.',
  });
});

export default router;
