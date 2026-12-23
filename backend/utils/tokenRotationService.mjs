/**
 * 🔄 Token Rotation Service (TDD GREEN Implementation Phase)
 *
 * Implements refresh token rotation and reuse detection security measures.
 * This service provides comprehensive token family management with security
 * features to prevent token compromise and unauthorized access.
 *
 * Security Features:
 * - Refresh token rotation on every use
 * - Token family tracking and management
 * - Reuse detection with family invalidation
 * - Concurrent request handling
 * - Token compromise protection
 *
 * Phase 1, Day 4-5: Token Rotation with Reuse Detection
 */

import { verifyWithKeyRing } from './jwtKeyRing.mjs';
import { msPerWeek } from '../constants/time.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import logger from './logger.mjs';
import { maskEmailAddress } from './emailIdentityPolicy.mjs';
import { withRetryableTxMapping, RetryableTransactionError } from './retryableTransaction.mjs';
import {
  tokenConfig,
  hashRefreshToken,
  generateTokenFamily,
  buildSignedTokenPair,
  persistRefreshTokenWithRetry,
} from './tokenCryptoHelpers.mjs';
import {
  accessForConcurrentRotation,
  endNowAndUnderLock,
  forgetSessions,
  lockSessionOwnerTx,
} from './sessionFamilies.mjs';

// Re-export the token-crypto surface so existing consumers
// (authController, cron tokenCleanupJob, the auth/groom/
// health test suites that import hashRefreshToken / generateTokenFamily from
// this service path) are unaffected by the Equoria-urqic.7 file-size split.
// Public-export parity.
export { hashRefreshToken, generateTokenFamily } from './tokenCryptoHelpers.mjs';

/**
 * Create Token Pair (Access + Refresh)
 * Generates a new access/refresh token pair with family tracking
 *
 * Security Note: Includes unique JTI (JWT ID) claim for guaranteed uniqueness
 * even when multiple tokens are issued in the same millisecond.
 *
 * @param {string} userId
 * @param {string} [familyId] - Token family ID; generated if omitted.
 * @param {string} [role] - User role embedded in the access token so
 *   requireRole() can skip the per-request DB lookup (Equoria-ovp9).
 */
export async function createTokenPair(userId, familyId, role) {
  // Generate family ID if not provided
  if (!familyId) {
    familyId = generateTokenFamily();
  }

  let { accessToken, refreshToken } = buildSignedTokenPair(userId, familyId, role);
  const expiresAt = new Date(Date.now() + msPerWeek); // 7 days

  // Equoria-x243u: createTokenPair NEVER materialises the user. Every real
  // caller (authController register/login, refresh) passes an already-persisted
  // user id, so user creation is the caller's responsibility — not a token
  // utility's. A prior `ensureUserExists()` helper here inserted a minimal
  // `User` row (with `password: 'test-bypass'`) when `NODE_ENV === 'test'`;
  // that is a test-only backdoor in a production code path (CLAUDE.md §2/§4)
  // and has been removed. Tests that need a user create one explicitly via the
  // real fixtures before calling this function.
  // Equoria-6fm0e: refresh-token persistence is now FAIL-LOUD in EVERY env. The
  // prior `catch (err) { if (NODE_ENV === 'test') { warn + swallow } else throw }`
  // was a test-only soft-catch living in a production code path — the same
  // backdoor class as the ensureUserExists() removal (x243u): on a real
  // persistence failure it returned UNPERSISTED tokens and only logged a
  // warning under test, masking the failure (CLAUDE.md §3 fail-closed /
  // EDGE_CASE_FIX_DISCIPLINE §3). Now that refresh_tokens.userId enforces its FK
  // (the Equoria-3spgs FK-drift fix landed canonical-DB-wide), a persistence
  // failure — e.g. a token insert for a non-existent userId — MUST propagate so
  // callers and tests observe it. No env-conditional swallow.
  const finalPair = await persistRefreshTokenWithRetry({
    prismaClient: prisma,
    userId,
    familyId,
    expiresAt,
    initialPair: { accessToken, refreshToken },
    role,
  });
  accessToken = finalPair.accessToken;
  refreshToken = finalPair.refreshToken;

  logger.info('[TokenRotation] Created new token pair', {
    userId,
    familyId,
    accessTokenLength: accessToken.length,
    refreshTokenLength: refreshToken.length,
  });

  return {
    accessToken,
    refreshToken,
    familyId,
  };
}

/**
 * Validate Refresh Token
 * Verifies token signature and database state
 */
export async function validateRefreshToken(token) {
  try {
    // Basic token format validation
    if (!token || typeof token !== 'string') {
      return {
        isValid: false,
        error: 'Invalid token format',
        decoded: null,
      };
    }

    // Verify JWT signature and expiration.
    // Equoria-gjdj: verify against the refresh key ring (current secret first,
    // then optional JWT_REFRESH_SECRET_PREVIOUS during a rotation overlap
    // window). Refresh tokens are still SIGNED with the current secret only.
    let decoded;
    try {
      decoded = verifyWithKeyRing(token, 'refresh');
    } catch (jwtError) {
      return {
        isValid: false,
        error: jwtError.message,
        decoded: null,
      };
    }

    // Check token type
    if (decoded.type !== 'refresh') {
      return {
        isValid: false,
        error: 'Invalid token type',
        decoded: null,
      };
    }

    // Check database for token status (look up by hash, not raw JWT — Equoria-uy73)
    const tokenRecord = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashRefreshToken(token) },
    });

    if (!tokenRecord) {
      // Distinguish "this user has zero tokens at all" (system-level purge —
      // typically a destructive migration that wiped refresh tokens) from
      // "this specific token is gone while others remain" (genuine reuse
      // signal). The former is a session upgrade and must NOT poison the
      // reuse-detection audit log. See `docs/migration-deploy-checklist.md`.
      //
      // Cost note: this branch fires only when (a) the JWT signature
      // verifies AND (b) the tokenHash row is missing. That combination is
      // already an exceptional path (forged token from a leaked secret,
      // post-migration session, or post-logout-all). The extra count() is
      // therefore O(rare-event), not a per-request 2x amplification on the
      // hot path. Caching is rejected: a stale cache would mis-classify a
      // new login during the rare-event window as a system purge.
      const userTokenCount = await prisma.refreshToken.count({
        where: { userId: decoded.userId },
      });
      return {
        isValid: false,
        error: userTokenCount === 0 ? 'sessionUpgradeRequired' : 'Token not found in database',
        decoded: null,
      };
    }

    if (!tokenRecord.isActive) {
      return {
        isValid: false,
        error: 'Token is inactive',
        decoded: null,
      };
    }

    if (tokenRecord.isInvalidated) {
      return {
        isValid: false,
        error: 'Token has been invalidated',
        decoded: null,
      };
    }

    // Check expiration in database (additional security layer)
    if (new Date() > tokenRecord.expiresAt) {
      return {
        isValid: false,
        error: 'Token has expired',
        decoded: null,
      };
    }

    return {
      isValid: true,
      error: null,
      decoded,
      tokenRecord,
    };
  } catch (error) {
    logger.error('[TokenRotation] Error validating refresh token:', error);
    return {
      isValid: false,
      error: 'Token validation failed',
      decoded: null,
    };
  }
}

/**
 * Detect Token Reuse
 * Identifies if a token has been used before (security violation)
 */
export async function detectTokenReuse(token) {
  try {
    // First validate token structure. If validateRefreshToken signals a
    // system-level session upgrade (zero tokens for this user — caused by
    // a destructive migration), propagate that as a non-reuse signal so the
    // audit log isn't poisoned with false reuse alerts.
    const validation = await validateRefreshToken(token);
    if (validation.error === 'sessionUpgradeRequired') {
      return {
        isReuse: false,
        familyId: null,
        shouldInvalidateFamily: false,
        reason: 'sessionUpgradeRequired',
      };
    }

    // If token is inactive, it might be reuse (look up by hash, not raw JWT)
    const tokenHash = hashRefreshToken(token);
    const tokenRecord = await prisma.refreshToken.findUnique({
      where: { tokenHash },
    });

    if (!tokenRecord) {
      return {
        isReuse: true,
        familyId: null,
        shouldInvalidateFamily: false,
        reason: 'Token not found',
      };
    }

    // If token is inactive but not invalidated, it's been used
    if (!tokenRecord.isActive && !tokenRecord.isInvalidated) {
      logger.warn('[TokenRotation] Token reuse detected', {
        userId: tokenRecord.userId,
        familyId: tokenRecord.familyId,
        // Log a hash prefix, never the raw token. Prior code logged 20 chars
        // of raw JWT — an attacker with log access could have exfiltrated
        // session material.
        tokenHashPrefix: tokenHash.substring(0, 12),
      });

      // Find all tokens in the same family for invalidation diagnostics.
      // Returns tokenHashes (never raw tokens — Equoria-uy73).
      const familyTokens = await prisma.refreshToken.findMany({
        where: { familyId: tokenRecord.familyId },
        select: { tokenHash: true },
      });

      return {
        isReuse: true,
        familyId: tokenRecord.familyId,
        shouldInvalidateFamily: true,
        reason: 'Token already used',
        affectedTokenHashes: familyTokens.map(t => t.tokenHash),
      };
    }

    return {
      isReuse: false,
      familyId: tokenRecord.familyId,
      shouldInvalidateFamily: false,
      reason: 'First use',
    };
  } catch (error) {
    logger.error('[TokenRotation] Error detecting token reuse:', error);
    return {
      isReuse: true,
      familyId: null,
      shouldInvalidateFamily: false,
      reason: 'Detection error',
    };
  }
}

/**
 * Rotate Refresh Token
 * Creates new token and invalidates old one
 */
export async function rotateRefreshToken(oldToken) {
  let validation = null;
  try {
    // First check for reuse
    const reuseDetection = await detectTokenReuse(oldToken);

    if (reuseDetection.isReuse) {
      // Invalidate entire family
      if (reuseDetection.familyId) {
        await invalidateTokenFamily(reuseDetection.familyId);
      }

      logger.warn('[TokenRotation] Token reuse detected during rotation', {
        familyId: reuseDetection.familyId,
        reason: reuseDetection.reason,
      });

      return {
        success: false,
        error: 'Token reuse detected - family invalidated',
        newTokenPair: null,
        familyInvalidated: true,
      };
    }

    // Validate old token
    validation = await validateRefreshToken(oldToken);

    if (!validation.isValid) {
      return {
        success: false,
        error: validation.error,
        newTokenPair: null,
        familyInvalidated: false,
      };
    }

    // Use transaction to ensure atomicity. Two concurrent /api/v1/auth/refresh
    // calls with the same old token must not both succeed: validateRefreshToken
    // sees isActive:true for both before either tx starts, so we cannot rely
    // on the pre-transaction validation. Instead, atomically flip
    // isActive:true→false; if `count` is 0, another request already rotated
    // this token and we must abort to preserve the rotation/reuse contract.
    //
    // Equoria-5mp0l: the player's User row is locked before any token row, like
    // every change that ends sessions. Such a change either finds this renewal's
    // new token and ends it, or commits first and leaves no token to renew.
    //
    // Equoria-2ksil: /api/v1/auth/refresh is a user-facing mutation. A transient
    // P2028 interactive-transaction timeout under contention is retryable and
    // should reach the client as a 503 (RetryableTransactionError, extends
    // AppError), NOT be folded by the catch below into the generic
    // {success:false} shape that the controller maps to a flat 401
    // "Invalid refresh token" — that would tell a client whose token is FINE to
    // re-login over a momentary busy server. The catch re-throws the 503 past
    // the {success:false} fold. NB the wrap is INSIDE the function's own
    // try/catch, but only the retryable case re-throws; concurrentRotation and
    // genuine faults keep their existing {success:false} handling intact.
    const result = await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        await lockSessionOwnerTx(tx, validation.decoded.userId);
        const upd = await tx.refreshToken.updateMany({
          where: { tokenHash: hashRefreshToken(oldToken), isActive: true },
          data: { isActive: false },
        });
        if (upd.count === 0) {
          const concurrentError = new Error('Token already rotated by a concurrent request');
          concurrentError.code = 'concurrentRotation';
          throw concurrentError;
        }

        // Create new token pair with same family ID. Persist via the shared
        // retry helper so a tokenHash collision (P2002) — possible after a
        // partial migration leaves stale rows — regenerates the JWT pair
        // automatically rather than surfacing a 500 to the user.
        const userId = validation.decoded.userId;
        const familyId = validation.decoded.familyId;
        const expiresAt = new Date(Date.now() + msPerWeek); // 7 days
        // Equoria-ovp9: look up the user's role so the rotated access token
        // carries it. This avoids a requireRole() DB round-trip on every admin-
        // guarded request after a token rotation. The lookup is within the
        // transaction so the role is consistent with the user row at rotation time.
        const userRecord = await tx.user.findUnique({
          where: { id: userId },
          select: { role: true },
        });
        const rotationRole = userRecord?.role ?? undefined;
        const initialPair = buildSignedTokenPair(userId, familyId, rotationRole);
        const finalPair = await persistRefreshTokenWithRetry({
          prismaClient: tx,
          userId,
          familyId,
          expiresAt,
          role: rotationRole,
          initialPair,
        });

        return {
          accessToken: finalPair.accessToken,
          refreshToken: finalPair.refreshToken,
          familyId,
        };
      }),
      { message: 'The server is busy refreshing your session, please retry in a moment.' },
    );

    logger.info('[TokenRotation] Token rotation successful', {
      userId: validation.decoded.userId,
      familyId: validation.decoded.familyId,
    });

    return {
      success: true,
      error: null,
      newTokenPair: result,
      // Equoria-plw0h: expose userId so the caller can bind the rotated CSRF
      // token to the same identifier authenticateToken will resolve next.
      userId: validation.decoded.userId,
      familyInvalidated: false,
    };
  } catch (error) {
    // Equoria-2ksil: a transient transaction-timeout (RetryableTransactionError,
    // 503) must reach the client as a retryable busy-signal, not be folded into
    // the generic {success:false} 'Token rotation failed' shape below (which the
    // controller maps to a flat 401). Re-throw it so the refresh controller's
    // `AppError.isAppError -> next(error)` carries 503 through. Checked first so
    // it is never mistaken for a genuine rotation failure.
    if (error instanceof RetryableTransactionError) {
      throw error;
    }

    // Concurrent-rotation race: a parallel request beat us to flipping
    // isActive. The other request already issued a fresh pair to the legit
    // caller. Equoria-wj4bc: this request presented the token while it was
    // still live (two tabs, one cookie jar), so it keeps its session with a
    // new access token for the same family and no refresh token of its own.
    // Without a live successor it returns a clean 401-equivalent, without
    // poisoning the audit log or invalidating the family.
    if (error?.code === 'concurrentRotation') {
      const concurrent = await accessForConcurrentRotation(oldToken, validation?.decoded);
      if (concurrent) {
        logger.info('[TokenRotation] Concurrent rotation — the loser keeps its session', {
          familyId: concurrent.familyId,
        });
        return {
          success: true,
          error: null,
          newTokenPair: {
            accessToken: concurrent.accessToken,
            refreshToken: null,
            familyId: concurrent.familyId,
          },
          userId: concurrent.userId,
          familyInvalidated: false,
        };
      }
      logger.info('[TokenRotation] Concurrent rotation detected — losing request returns failure', {
        message: error.message,
      });
      return {
        success: false,
        error: 'Concurrent token rotation — please retry',
        newTokenPair: null,
        familyInvalidated: false,
      };
    }

    logger.error('[TokenRotation] Error rotating refresh token:', error);

    return {
      success: false,
      error: 'Token rotation failed',
      newTokenPair: null,
      familyInvalidated: false,
    };
  }
}

/**
 * Invalidate Token Family
 * Marks all tokens in a family as invalid (security breach response): at once,
 * then again under the owner's lock for a renewal in flight (Equoria-5mp0l).
 */
export async function invalidateTokenFamily(familyId) {
  try {
    // The second pass matches every row of the family again, plus any a renewal
    // added in between, so its count is the family's.
    const { second: invalidatedCount } = await endNowAndUnderLock({
      end: client =>
        client.refreshToken.updateMany({
          where: { familyId },
          data: { isActive: false, isInvalidated: true },
        }),
      lockTx: async tx => {
        const row = await tx.refreshToken.findFirst({
          where: { familyId },
          select: { userId: true },
        });
        if (row) {
          await lockSessionOwnerTx(tx, row.userId);
        }
      },
      // Equoria-wj4bc: the family's access tokens are refused from the next request.
      forget: () => forgetSessions([familyId]),
      message: 'The server is busy refreshing your session, please retry in a moment.',
    });

    // Get user info for logging
    const tokenRecord = await prisma.refreshToken.findFirst({
      where: { familyId },
      include: { user: { select: { id: true, email: true } } },
    });

    logger.warn('[TokenRotation] Token family invalidated', {
      familyId,
      invalidatedCount,
      userId: tokenRecord?.user?.id,
      email: maskEmailAddress(tokenRecord?.user?.email), // Equoria-5vyuh
      reason: 'Security violation - token reuse detected',
    });

    return {
      success: true,
      invalidatedCount,
      familyId,
    };
  } catch (error) {
    // The first pass ended the family; the second could not get the row in time.
    if (error instanceof RetryableTransactionError) {
      throw error;
    }
    logger.error('[TokenRotation] Error invalidating token family:', error);
    return {
      success: false,
      invalidatedCount: 0,
      familyId,
      error: error.message,
    };
  }
}

/**
 * Cleanup Expired Tokens
 * Removes old and expired tokens from database
 */
export async function cleanupExpiredTokens(options = {}) {
  try {
    const { olderThanDays = tokenConfig.cleanupThresholdDays } = options;

    const cutoffDate = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000);

    // Delete expired tokens
    const expiredTokensResult = await prisma.refreshToken.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: new Date() } },
          {
            AND: [{ isInvalidated: true }, { createdAt: { lt: cutoffDate } }],
          },
        ],
      },
    });

    logger.info('[TokenRotation] Token cleanup completed', {
      removedCount: expiredTokensResult.count,
      cutoffDate,
      olderThanDays,
    });

    return {
      removedCount: expiredTokensResult.count,
      expiredCount: expiredTokensResult.count, // Simplified for now
      invalidatedCount: 0, // Could be tracked separately
      cutoffDate,
    };
  } catch (error) {
    logger.error('[TokenRotation] Error cleaning up tokens:', error);
    return {
      removedCount: 0,
      expiredCount: 0,
      invalidatedCount: 0,
      error: error.message,
    };
  }
}
