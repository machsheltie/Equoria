/**
 * 🎯 USER CONTROLLER - Comprehensive User Progress & Dashboard Management
 *
 * This controller handles all user-related API endpoints with focus on progress tracking,
 * level progression, and dashboard functionality integration.
 *
 * 📋 FEATURES PROVIDED:
 * - Complete user progress tracking with XP, levels, and progress percentages
 * - Consistent XP calculation using userModel.getUserProgress() for accuracy
 * - Comprehensive dashboard data including horses, shows, and activity
 * - Proper error handling and validation for all endpoints
 * - Integration with training system and XP progression
 *
 * 🔧 TECHNICAL APPROACH:
 * - Uses userModel.getUserProgress() for consistent XP threshold calculations
 * - Calculates progress percentage within current level (0-100%)
 * - Provides detailed progress data for frontend progress bars and UI
 * - Integrates with authentication middleware for secure access
 * - Follows RESTful API patterns with proper HTTP status codes
 *
 * 🎮 BUSINESS LOGIC:
 * - Level progression: 100 XP per level (Level 1: 0 XP, Level 2: 100 XP, etc.)
 * - Progress percentage: (current level progress / XP needed for next level) * 100
 * - Dashboard aggregates: horse counts, training status, show participation
 * - Activity tracking: last training, last competition placement
 *
 * ✅ QUALITY STANDARDS:
 * - Comprehensive error handling with proper HTTP status codes
 * - Detailed logging for debugging and monitoring
 * - Input validation and sanitization
 * - Consistent response format across all endpoints
 */

import {
  getUserProgress,
  getUserById,
  levelProgress,
  updateUser,
} from '../services/userModelService.mjs';
import { getCachedQuery, invalidateCache } from '../../../utils/cacheHelper.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { updateUserSettingsPaths } from '../../../utils/userSettingsPaths.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { assertNoDirectEmailWrite } from '../../../utils/emailIdentityPolicy.mjs';
import AppError from '../../../errors/AppError.mjs';
import { validateSettingsPayload } from '../services/settingsValidation.mjs';
// Equoria-oey96.2: shared competition-stats aggregation + bred-foal count.
// Extracted from getUserCompetitionStats so /progress and /competition-stats
// compute identical numbers from one code path (no copy-paste drift).
import { computeUserCompetitionStats, countUserBredFoals } from '../services/userStatsService.mjs';
import { hiddenAuthorIdsFor } from '../../community/index.mjs';

// Safe field selection for user search results — id and username (social handle) only.
// firstName/lastName are real-name PII; they must NOT be returned from a search endpoint
// that any authenticated user can query (CWE-200/CWE-359, Equoria-o7c0x L3).
const userSearchSelect = { id: true, username: true };

/**
 * Get comprehensive user progress information
 * Returns detailed progress data including level, XP, progress percentage, and thresholds
 *
 * @route GET /user/:id/progress
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @param {Function} next - Express next middleware function
 */
export const getUserProgressAPI = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = id; // UUID string, no parsing needed

    if (!userId) {
      logger.warn(`[userController.getUserProgressAPI] Missing user ID: ${id}`);
      return next(new AppError('User ID is required', 400));
    }

    const cacheKey = `user:progress:${userId}`;
    const data = await getCachedQuery(
      cacheKey,
      async () => {
        logger.info(
          `[userController.getUserProgressAPI] Cache MISS - Getting comprehensive progress for user ${userId}`,
        );

        // Use userModel.getUserProgress for consistent XP calculations
        const progressData = await getUserProgress(userId);

        // Get additional user data for complete response
        const user = await prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, username: true, money: true },
        });

        if (!user) {
          return null;
        }

        // Progress inside the level, from the same curve the level-up uses (Equoria-smqn7).
        const display = levelProgress(progressData.xp);

        // Equoria-oey96.2: Game-Statistics fields the ProfilePage cards read.
        // Previously omitted, so the frontend resolved them undefined → 0 for
        // every player (Constitution §2 "Unknown/0 masquerading as real data").
        // One aggregate fetch per page load — totalHorses + competition stats
        // (shared helper, matches /competition-stats exactly) + bred-foal count.
        const [totalHorses, competitionStats, breedingCount] = await Promise.all([
          prisma.horse.count({ where: { userId } }),
          computeUserCompetitionStats(userId),
          countUserBredFoals(userId),
        ]);

        // Prepare comprehensive response data
        return {
          userId: user.id,
          username: user.username,
          level: progressData.level,
          xp: progressData.xp,
          xpToNextLevel: progressData.xpToNextLevel,
          xpForNextLevel: progressData.xpForNextLevel,
          xpForCurrentLevel: display.xpForCurrentLevel,
          progressPercentage: Math.max(0, Math.min(100, display.progressPercentage)),
          totalEarnings: user.money,
          // Equoria-oey96.2 additive Game-Statistics fields:
          totalHorses,
          totalCompetitions: competitionStats.totalCompetitions,
          winRate: competitionStats.winRate,
          breedingCount,
        };
      },
      60,
    );

    if (!data) {
      logger.warn(`[userController.getUserProgressAPI] User ${userId} not found`);
      return next(new AppError('User not found', 404));
    }

    res.json({
      success: true,
      message: 'User progress retrieved successfully',
      data,
    });
  } catch (error) {
    logger.error(
      `[userController.getUserProgressAPI] Error getting user progress: ${error.message}`,
    );
    next(error); // Pass to global error handler
  }
};

/**
 * Get unified activity feed for a user
 * Combines XP events and other activities
 *
 * @route GET /api/users/:id/activity
 */
export const getUserActivity = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = id;

    if (!userId) {
      return next(new AppError('User ID is required', 400));
    }

    // Fetch recent XP events as activities
    const xpEvents = await prisma.xpEvent.findMany({
      where: { userId },
      orderBy: { timestamp: 'desc' },
      take: 20,
    });

    // Map to activity format expected by frontend
    const activities = xpEvents.map(event => ({
      id: event.id,
      userId: event.userId,
      type: 'xpGain',
      description: event.reason,
      timestamp: event.timestamp,
      metadata: { amount: event.amount },
    }));

    res.json({
      success: true,
      data: activities,
    });
  } catch (error) {
    logger.error(`[userController.getUserActivity] Error: ${error.message}`);
    next(error);
  }
};

/**
 * Get global community activity feed
 * Aggregates public events from across the game
 *
 * @route GET /api/users/community/activity
 */
export const getCommunityActivity = async (req, res, next) => {
  try {
    // 1. Get latest forum threads
    // Equoria-puj1e.3 (q376): a held thread is nobody else's news until it is accepted.
    // Equoria-10fyr: nor is a thread by a player this viewer blocked or muted (staff see all).
    const hiddenIds = await hiddenAuthorIdsFor(prisma, req.user);
    const threads = await prisma.forumThread.findMany({
      where: {
        status: 'published',
        ...(hiddenIds.length > 0 ? { authorId: { notIn: hiddenIds } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
      include: { author: { select: { username: true } } },
    });

    // 2. Get latest clubs
    const clubs = await prisma.club.findMany({
      orderBy: { createdAt: 'desc' },
      take: 5,
    });

    // 3. Get latest top competition wins (1st place). A win is credited to the
    // player who entered the show, whoever owns the horse now (owner ruling q256
    // / Equoria-r9q06; Equoria-snjio: this named the horse's current owner, so a
    // buyer was shown beside the seller's wins). A row with no recorded entrant
    // falls back to the horse's owner, as the leaderboards do.
    const wins = await prisma.competitionResult.findMany({
      where: { placement: 1 },
      omit: { scoreInputs: true }, // Equoria-4q02c: staff only, never a player surface
      orderBy: { runDate: 'desc' },
      take: 5,
      include: {
        entrant: { select: { username: true } },
        horse: { select: { name: true, user: { select: { username: true } } } },
      },
    });

    // Map all to common activity format
    const activities = [
      ...threads.map(t => ({
        id: `thread-${t.id}`,
        type: 'forumPost',
        description: `${t.author.username} started a new thread: "${t.title}"`,
        timestamp: t.createdAt,
        metadata: { threadId: t.id, section: t.section },
      })),
      ...clubs.map(c => ({
        id: `club-${c.id}`,
        type: 'clubCreated',
        description: `New club formed: ${c.name}`,
        timestamp: c.createdAt,
        metadata: { clubId: c.id, type: c.type },
      })),
      ...wins.map(w => ({
        id: `win-${w.id}`,
        type: 'competitionWin',
        description: `${(w.entrantUserId ? w.entrant?.username : w.horse.user?.username) || 'Someone'}'s horse ${w.horse.name} won the ${w.showName}!`,
        timestamp: w.runDate,
        metadata: { horseId: w.horseId, score: w.score },
      })),
    ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    res.json({
      success: true,
      data: activities.slice(0, 20),
    });
  } catch (error) {
    logger.error(`[userController.getCommunityActivity] Error: ${error.message}`);
    next(error);
  }
};

/**
 * Equoria-pt9dh (ACC-11): the player's own account as the API may show it.
 * The password hash and its change stamp never leave the server, not even to
 * the account's owner.
 */
function toOwnAccountView(user) {
  const { password: _password, passwordChangedAt: _passwordChangedAt, ...visible } = user;
  return visible;
}

/**
 * Get user by ID
 * @route GET /api/user/:id
 */
export const getUser = async (req, res, next) => {
  try {
    const { id } = req.params;

    logger.info(`[userController.getUser] Getting user ${id}`);

    const user = await getUserById(id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    // Get horse count for stable limit check
    const totalHorses = await prisma.horse.count({
      where: { userId: id },
    });

    const userData = {
      ...toOwnAccountView(user),
      currentHorses: totalHorses,
      stableLimit: 10 + user.level * 2, // Example formula for stable limit
    };

    res.status(200).json({
      success: true,
      message: 'User retrieved successfully',
      data: userData,
    });
  } catch (error) {
    logger.error(`[userController.getUser] Error: ${error.message}`);
    next(error);
  }
};

// SECURITY (Equoria-sfexv, P2): createUserController + its POST /api/v1/users
// route were REMOVED. That path duplicated account creation with a WEAKER
// policy (6-char password, no COPPA age gate) than the canonical
// authController.register (12-char + 4-class password, mandatory DOB +
// server-side under-13 rejection). The single front door for account
// creation is POST /api/v1/auth/register. The `createUser` model helper is
// still used directly by tests/scripts for fixture setup — only the HTTP
// surface was removed, not the model function. No other consumer imports
// createUserController (grep-verified), so its sole import (`createUser`)
// was also dropped from this controller.

/**
 * Fields a user is permitted to update on their own profile via
 * PUT /api/v1/users/:id.
 *
 * SECURITY (Equoria-qia4j, CWE-915 / CWE-269): This allowlist is the ONLY
 * fields that may pass through to Prisma. Everything else in req.body is
 * silently dropped at this boundary. Do NOT add privileged fields here
 * (role, money, level, xp, password, emailVerified*, etc.) — those
 * each have dedicated, properly-gated endpoints.
 */
const userUpdateAllowlist = ['username', 'email', 'firstName', 'lastName', 'settings'];

/**
 * Fields that are sensitive/privileged enough that their presence in a
 * self-update request body should be logged as a security warning.
 * (Still stripped — this list triggers the warning only.)
 */
const sensitiveBlockedFields = new Set([
  'role',
  'money',
  'level',
  'xp',
  'password',
  'emailVerified',
  'emailVerifiedAt',
  'passwordChangedAt',
]);

/**
 * Marker error for "the user row is gone", thrown INSIDE the Step 4
 * transaction so the settings-path write rolls back with it. Carries no HTTP
 * status of its own — the controller maps it to the endpoint's existing 404
 * envelope.
 */
function userMissingError() {
  const error = new Error('User not found');
  error.userMissing = true;
  return error;
}

/**
 * Update user
 * @route PUT /api/v1/users/:id
 *
 * SECURITY (Equoria-qia4j): Applies a strict server-side allowlist before
 * passing data to the model. Only userUpdateAllowlist fields may be set
 * via this endpoint. Any sensitive/privileged field in the request body
 * triggers a security warning log but the request is still processed
 * (strip-and-proceed for forward-compatibility).
 *
 * SECURITY (Equoria-6p398.5, Finding 5): `email` is accepted in the body only
 * so a no-op resubmission of the stored address still works. A CHANGED address
 * is refused with 403 by the shared recovery-identity policy — the earlier
 * "reset the verification flags and let the address move" rule was not a
 * sufficient defense. Moving the recovery identity requires
 * POST /auth/email-change/request plus confirmation of the new address.
 */
export const updateUserController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const rawBody = req.body || {};

    // ── Step 1: Detect any attempt to set protected/privileged fields ───────
    const presentSensitiveFields = Object.keys(rawBody).filter(k => sensitiveBlockedFields.has(k));
    if (presentSensitiveFields.length > 0) {
      logger.warn(
        `[userController.updateUser] SECURITY: user ${id} attempted to set protected field(s) via self-update: [${presentSensitiveFields.join(', ')}] — stripped before DB write`,
      );
    }

    // ── Step 2: Build the allowlisted update object ──────────────────────────
    const updates = {};
    // Populated in Step 2b, written in Step 4 inside the transaction.
    let settingsPaths;
    for (const key of userUpdateAllowlist) {
      if (Object.prototype.hasOwnProperty.call(rawBody, key)) {
        updates[key] = rawBody[key];
      }
    }

    // ── Step 2b: Shape-validate `settings` contents (Equoria-bddjw) ──────────
    // The top-level `settings` key is allow-listed, but its CONTENTS were
    // previously written verbatim — letting a client inject arbitrary nested
    // keys / oversized blobs and clobber server-owned state (economy,
    // onboarding, milestones, inventory). Constrain the client-writable
    // surface to the SAME known-key allowlist the sibling /auth/profile +
    // /auth/profile/preferences paths enforce (shared ALLOWED_PREFERENCE_KEYS),
    // then MERGE into the stored settings so server-owned keys are preserved.
    if (updates.settings !== undefined) {
      // Shallow-merge each validated top-level key into its existing value so
      // nested client preferences are additive.
      //
      // Finding 1 (Equoria-6p398.1): applied by PATH via updateUserSettingsPaths
      // and REMOVED from `updates`, so only the client-writable keys are
      // rewritten (a whole-document write erased a concurrent bank claim's
      // `lastWeeklyClaimDate`). Equoria-6p398.15: the merge itself runs inside
      // the UPDATE statement (`merge`), not from a pre-request read, so two
      // concurrent changes to different fields of one key both survive. A
      // missing user is the transaction's affected-row 404 below.
      settingsPaths = validateSettingsPayload(updates.settings);
      // The write itself happens in Step 4, in the SAME transaction as the
      // identity columns — see the note there.
      delete updates.settings;
    }

    // ── Step 3: the recovery identity is not writable here ───────────────────
    // Finding 5 (Equoria-6p398.5): this route previously accepted a changed
    // email and merely reset emailVerified/emailVerifiedAt. That does NOT close
    // session-to-recovery takeover — the recovery address has already moved, so
    // a stolen session can drive POST /auth/forgot-password to lasting access.
    // The SAME shared policy the /auth/profile route uses applies here, so this
    // sibling cannot be an alternate path around fresh authentication and
    // pending-address confirmation. A same-address PUT stays a no-op that does
    // not disturb verification state; a different address is refused (403) and
    // routed to POST /auth/email-change/request.
    if (Object.prototype.hasOwnProperty.call(updates, 'email')) {
      const currentUser = await prisma.user.findUnique({
        where: { id },
        select: { email: true },
      });
      if (!currentUser) {
        return res.status(404).json({
          success: false,
          message: 'User not found',
        });
      }
      assertNoDirectEmailWrite({ requestedEmail: updates.email, currentEmail: currentUser.email });
      delete updates.email;
    }

    logger.info(`[userController.updateUser] Updating user ${id}`);

    // ── Step 4: settings paths + identity columns, in ONE transaction ────────
    // Finding 1 review (Equoria-6p398.1): these were briefly two independent
    // statements. A PUT that then failed at the identity write (duplicate
    // email/username -> P2002, or a vanished row -> 404) had ALREADY committed
    // the settings change: the request reported failure while player state had
    // moved. `updateUser` runs on this transaction's client, so its P2002
    // rethrow now rolls the settings write back with it.
    let user;
    try {
      user = await withRetryableTxMapping(
        prisma.$transaction(async tx => {
          if (settingsPaths && Object.keys(settingsPaths).length > 0) {
            const affected = await updateUserSettingsPaths(tx, id, { merge: settingsPaths });
            if (affected !== 1) {
              throw userMissingError();
            }
          }

          const updated = await updateUser(id, updates, tx);
          if (!updated) {
            // P2025 -> null from the model. Throw so the settings write above
            // rolls back rather than surviving a 404 response.
            throw userMissingError();
          }
          return updated;
        }),
        { message: 'User service is busy right now, please retry in a moment.' },
      );
    } catch (error) {
      if (error?.userMissing === true) {
        return res.status(404).json({
          success: false,
          message: 'User not found',
        });
      }
      throw error;
    }

    // Invalidate user caches
    await invalidateCache(`user:progress:${id}`);

    res.status(200).json({
      success: true,
      message: 'User updated successfully',
      data: toOwnAccountView(user),
    });
  } catch (error) {
    logger.error(`[userController.updateUser] Error: ${error.message}`);
    next(error);
  }
};

/**
 * GET /api/users/:userId/competition-stats
 *
 * Aggregates competition results across all horses owned by :userId and
 * returns a `UserCompetitionStats` shape (see
 * frontend/src/lib/api/competitionResults.ts) for the /my-stable page.
 *
 * Story 21S-4: closes the missing backend endpoint that the
 * `useUserCompetitionStats` frontend hook has been 404-ing against.
 */
export const getUserCompetitionStats = async (req, res, next) => {
  try {
    const { userId } = req.params;

    // Equoria-oey96.2: aggregation extracted to userStatsService so the
    // /progress endpoint reuses the identical logic (no copy-paste drift).
    const stats = await computeUserCompetitionStats(userId);
    return res.json(stats);
  } catch (error) {
    logger.error(`[userController.getUserCompetitionStats] Error: ${error.message}`);
    return next(error);
  }
};

/**
 * `addXpController` — REMOVED (Equoria-bvddn.1, audit 2026-09-25).
 *
 * It forwarded `req.body.amount` straight to `addXpToUser` with no bound,
 * behind `requireSelfAccess()` only, which is ownership of an account, not
 * authority to manufacture progression on it. See
 * `backend/modules/users/routes/userRoutes.mjs` for the closed route (410
 * Gone) and its full history/reasoning — mirrors the horse-XP closure under
 * Equoria-6p398.3. `addXpToUser` itself is untouched and still used by
 * `trainingController.mjs` and `competitionAwards.mjs` for server-computed
 * awards; do not reintroduce a request-supplied `amount` path here.
 */

/**
 * Search users by username prefix (case-insensitive).
 * Accepts optional pagination params for route handlers to control result size.
 *
 * @param {string} q - Search query (username prefix)
 * @param {Object} options - Pagination options
 * @param {number} options.limit - Max results to return (default 10, max 50)
 * @param {number} options.skip - Number of results to skip (default 0)
 * @returns {Promise<{users: Array, total: number}>} Matching users with total count
 */
export async function searchUsers(q, { limit = 10, skip = 0 } = {}) {
  const safeLimit = Math.min(Math.max(1, limit), 50);
  const safeSkip = Math.max(0, skip);

  // Use startsWith (prefix) rather than contains (substring) to limit harvest
  // potential — a substring match over all usernames with a 2-char query would
  // allow an authenticated user to enumerate the full user table.
  // (CWE-200/CWE-359, Equoria-o7c0x L3)
  const where = { username: { startsWith: q, mode: 'insensitive' } };

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      take: safeLimit,
      skip: safeSkip,
      select: userSearchSelect,
      orderBy: { username: 'asc' },
    }),
    prisma.user.count({ where }),
  ]);

  return { users, total };
}

/**
 * GET /api/v1/users/me/game-notifications
 *
 * Returns the authenticated user's game notification array from the
 * Notification table plus an unreadCount.
 */
export async function getGameNotifications(req, res) {
  try {
    const userId = req.user.id;
    const notifications = await prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const unreadCount = notifications.filter(n => !n.isRead).length;
    return res.json({ success: true, data: { notifications, unreadCount } });
  } catch (error) {
    logger.error(`[userController.getGameNotifications] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to fetch game notifications' });
  }
}

/**
 * PATCH /api/v1/users/me/game-notifications/read-all
 *
 * Marks every unread Notification row for the user as read.
 */
export async function markGameNotificationsRead(req, res) {
  try {
    const userId = req.user.id;
    await prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    return res.json({ success: true });
  } catch (error) {
    logger.error(`[userController.markGameNotificationsRead] ${error.message}`);
    return res
      .status(500)
      .json({ success: false, message: 'Failed to mark game notifications as read' });
  }
}
