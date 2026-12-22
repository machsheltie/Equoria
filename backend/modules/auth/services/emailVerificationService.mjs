/**
 * 📧 Email Verification Service (TDD GREEN Implementation Phase)
 *
 * Implements secure email verification with cryptographic tokens, audit trail,
 * and comprehensive security features to prevent abuse and enumeration attacks.
 *
 * Security Features:
 * - 256-bit cryptographic token generation
 * - 24-hour token expiration
 * - One-time use enforcement with audit trail
 * - Rate limiting protection
 * - Email enumeration prevention (timing-safe)
 * - IP address and user agent tracking
 *
 * Phase 1, Day 6-7: Email Verification System
 */

import crypto from 'crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { AppError } from '../../../errors/index.mjs';
import {
  withRetryableTxMapping,
  RetryableTransactionError,
} from '../../../utils/retryableTransaction.mjs';
import {
  maskEmailAddress,
  maskEmailsInError,
  normalizeEmailAddress,
} from '../../../utils/emailIdentityPolicy.mjs';
import { retirePlayerLoginCodesTx } from './playerLoginCodeRetirement.mjs';
import { retireStaffCheckinCodesTx } from '../../staff/index.mjs';

// Email verification configuration
const emailConfig = {
  tokenLength: 32, // 32 bytes = 256 bits
  tokenExpiryHours: 24, // 24 hours
  maxPendingTokens: 5, // Maximum pending tokens per user
  resendCooldownMinutes: 5, // Minimum time between resend requests
};

/**
 * The two abuse controls `createVerificationToken` enforces, re-exported as
 * milliseconds/counts so the email-change flow can apply the SAME ceilings to
 * its own token rows without duplicating the numbers (Equoria-6p398.5 fix
 * round 1). Kept here because this module owns the token lifecycle.
 */
export const verificationResendCooldownMs = emailConfig.resendCooldownMinutes * 60 * 1000;
export const maxPendingVerificationTokens = emailConfig.maxPendingTokens;

/**
 * Purposes a verification token may serve (Equoria-6p398.5, Finding 5).
 *
 * `signup` proves control of the address ALREADY stored on the account.
 * `emailChange` proves control of a STAGED replacement recovery address.
 * The two must never be interchangeable: a signup-verification token must not
 * be able to move the recovery identity, and an email-change token must not be
 * redeemable at `GET /auth/verify-email`.
 */
export const verificationTokenPurpose = Object.freeze({
  SIGNUP: 'signup',
  emailChange: 'emailChange',
});

/**
 * Purpose tag carried INSIDE the raw token value.
 *
 * The purpose is part of the secret, so it is covered by the SHA-256 digest we
 * persist (ADR-006) and cannot be forged: an attacker holding a signup token
 * cannot produce an `ec1_`-prefixed string that hashes to that token's row.
 * This keeps purpose binding cryptographic WITHOUT a schema change, so every
 * `email_verification_tokens` row written before this change keeps working —
 * a bare hex token is, correctly, a signup token. URL-safe (unreserved
 * characters only) so it survives the emailed link unescaped.
 */
const emailChangeTokenPrefix = 'ec1_';

/**
 * Generate Cryptographically Secure Verification Token
 * Creates a URL-safe token with 256-bit entropy, tagged with its purpose.
 *
 * @param {string} [purpose] - One of verificationTokenPurpose. Defaults to
 *   SIGNUP so every existing call site keeps its current behavior.
 * @returns {string} Purpose-tagged, hex-encoded verification token
 */
export function generateVerificationToken(purpose = verificationTokenPurpose.SIGNUP) {
  const secret = crypto.randomBytes(emailConfig.tokenLength).toString('hex');
  return purpose === verificationTokenPurpose.emailChange
    ? `${emailChangeTokenPrefix}${secret}`
    : secret;
}

/**
 * Read the purpose a raw token was minted for. Untagged (legacy / signup)
 * tokens read as SIGNUP.
 *
 * @param {unknown} rawToken
 * @returns {string} A verificationTokenPurpose value
 */
export function readTokenPurpose(rawToken) {
  return typeof rawToken === 'string' && rawToken.startsWith(emailChangeTokenPrefix)
    ? verificationTokenPurpose.emailChange
    : verificationTokenPurpose.SIGNUP;
}

/**
 * Hash a verification token for at-rest storage.
 *
 * Equoria-uy73 (2026-04-23): raw verification tokens are emailed to the user
 * and never persisted. The DB stores only this SHA-256 hex digest, matching
 * the password-reset hashing pattern. A DB read leak yields hashes, not
 * forgeable verification links.
 */
export function hashVerificationToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Create Email Verification Token
 * Generates and stores a new verification token for a user
 *
 * @param {string} userId - User ID
 * @param {string} email - Email address to verify
 * @param {Object} metadata - Optional metadata (ipAddress, userAgent)
 * @returns {Promise<Object>} Created token record with token value
 */
export async function createVerificationToken(userId, email, metadata = {}) {
  // Fail-closed user-existence guard (Equoria-t1f5r). A verification token
  // for a non-existent user is meaningless and must be refused. We do NOT
  // rely on the DB foreign key to enforce this: the canonical DB has drifted
  // and `email_verification_tokens` currently has NO FK on `userId` (the
  // Prisma schema declares `onDelete: Cascade` but the constraint was never
  // materialized), so a bare `create()` with a ghost userId silently
  // succeeds and orphan rows leak. Validating up front makes the rejection
  // independent of schema/DB drift and surfaces the real failure (a
  // not-found user) instead of fabricating a token. EDGE_CASE_FIX_DISCIPLINE
  // §3 fail-closed: on a missing user the request is rejected, not allowed
  // through.
  const owner = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true },
  });
  if (!owner) {
    throw new AppError('User not found', 404);
  }

  // Check for existing pending tokens
  const pendingTokens = await prisma.emailVerificationToken.count({
    where: {
      userId,
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
  });

  if (pendingTokens >= emailConfig.maxPendingTokens) {
    throw new AppError(
      `Maximum pending verification tokens (${emailConfig.maxPendingTokens}) reached`,
      400,
    );
  }

  // Check rate limiting (last token created within cooldown period)
  const recentToken = await prisma.emailVerificationToken.findFirst({
    where: { userId },
    orderBy: { createdAt: 'desc' },
  });

  if (recentToken) {
    const cooldownMs = emailConfig.resendCooldownMinutes * 60 * 1000;
    const timeSinceLastToken = Date.now() - recentToken.createdAt.getTime();

    if (timeSinceLastToken < cooldownMs) {
      const remainingSeconds = Math.ceil((cooldownMs - timeSinceLastToken) / 1000);
      throw new AppError(
        `Please wait ${remainingSeconds} seconds before requesting another verification email`,
        429,
      );
    }
  }

  // Generate raw token — emailed to the user, never stored.
  const token = generateVerificationToken();

  // Calculate expiration
  const expiresAt = new Date(Date.now() + emailConfig.tokenExpiryHours * 60 * 60 * 1000);

  // Store only the hash (Equoria-uy73). The raw token leaves this process
  // in the return value and the outbound email; it is never persisted.
  const tokenRecord = await prisma.emailVerificationToken.create({
    data: {
      tokenHash: hashVerificationToken(token),
      userId,
      email,
      expiresAt,
      ipAddress: metadata.ipAddress || null,
      userAgent: metadata.userAgent || null,
    },
  });

  logger.info('[EmailVerification] Created verification token', {
    userId,
    email: maskEmailAddress(email), // Equoria-5vyuh: never a raw address
    tokenId: tokenRecord.id,
    expiresAt,
  });

  return {
    token,
    tokenId: tokenRecord.id,
    expiresAt,
  };
}

/**
 * Verify Email Token
 * Validates and uses a verification token to mark email as verified
 *
 * @param {string} token - Verification token
 * @param {Object} metadata - Optional metadata (ipAddress, userAgent)
 * @returns {Promise<Object>} Verification result
 */
export async function verifyEmailToken(token, metadata = {}) {
  try {
    // Finding 5 (Equoria-6p398.5) — PURPOSE BINDING. This endpoint verifies the
    // address ALREADY stored on the account. An email-change token proves
    // control of a *staged replacement* address and must never be redeemable
    // here; otherwise "proof of ownership of one address" would verify another.
    // Checked before the lookup, and folded into the same generic
    // invalid-token response (with the same timing pad) so it is not an oracle.
    if (readTokenPurpose(token) !== verificationTokenPurpose.SIGNUP) {
      await new Promise(resolve => setTimeout(resolve, 100));
      return {
        success: false,
        error: 'Invalid or expired verification token',
        code: 'invalidToken',
      };
    }

    // Look up by hash (Equoria-uy73). The raw token is never persisted.
    const tokenHash = hashVerificationToken(token);
    const tokenRecord = await prisma.emailVerificationToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    // Timing-safe check to prevent email enumeration
    if (!tokenRecord) {
      // Simulate database delay to prevent timing attacks
      await new Promise(resolve => setTimeout(resolve, 100));

      return {
        success: false,
        error: 'Invalid or expired verification token',
        code: 'invalidToken',
      };
    }

    // Finding 5 (Equoria-6p398.5) — ADDRESS BINDING. `verifyEmailToken`
    // historically marked the account verified by `tokenRecord.userId` alone,
    // so a token minted for a PREVIOUS address stayed usable after the stored
    // identity moved and would stamp `emailVerified` on an address its holder
    // never proved. Require the token's address to still BE the account's
    // address; anything else is a stale proof and is refused.
    if (
      normalizeEmailAddress(tokenRecord.email) !== normalizeEmailAddress(tokenRecord.user?.email)
    ) {
      logger.warn('[EmailVerification] Rejected token minted for a different address', {
        userId: tokenRecord.userId,
        tokenId: tokenRecord.id,
      });
      return {
        success: false,
        error: 'Invalid or expired verification token',
        code: 'invalidToken',
      };
    }

    // Check expiration (before transaction for performance)
    if (new Date() > tokenRecord.expiresAt) {
      return {
        success: false,
        error: 'Verification token has expired',
        code: 'tokenExpired',
      };
    }

    // Use transaction to ensure atomicity with race condition protection.
    // Equoria-2ksil: /verify-email is a user-facing mutation, so a transient
    // P2028 interactive-transaction timeout under contention should surface as
    // a retryable 503 (RetryableTransactionError, extends AppError) rather than
    // being mis-mapped to tokenAlreadyUsed (400) or the generic
    // verificationError (500) by the catch below. The catch re-throws that
    // 503 past the {success:false} folding so the controller's
    // `AppError.isAppError -> next(error)` carries 503 to the client.
    const result = await withRetryableTxMapping(
      prisma.$transaction(async prisma => {
        // Atomic update: only update if token hasn't been used yet. Key by
        // hash (raw token is never stored — Equoria-uy73). This preserves the
        // existing race-condition guard against simultaneous consumption.
        const updateResult = await prisma.emailVerificationToken.updateMany({
          where: {
            tokenHash,
            usedAt: null, // Only update if not already used
          },
          data: { usedAt: new Date() },
        });

        // If no rows were updated, token was already used by another request
        if (updateResult.count === 0) {
          throw new AppError('Verification token has already been used', 400);
        }

        // Mark user email as verified
        const updatedUser = await prisma.user.update({
          where: { id: tokenRecord.userId },
          data: {
            emailVerified: true,
            emailVerifiedAt: new Date(),
          },
          select: {
            id: true,
            email: true,
            emailVerified: true,
            emailVerifiedAt: true,
          },
        });

        // STAFF-CR-01: a new verification time voids earlier staff check-in
        // codes; retire them here too, after the User write.
        await retireStaffCheckinCodesTx(prisma, tokenRecord.userId);
        await retirePlayerLoginCodesTx(prisma, tokenRecord.userId);

        return updatedUser;
      }),
      { message: 'The server is busy verifying your email, please retry in a moment.' },
    );

    logger.info('[EmailVerification] Email verified successfully', {
      userId: tokenRecord.userId,
      email: maskEmailAddress(tokenRecord.email), // Equoria-5vyuh: never a raw address
      tokenId: tokenRecord.id,
      ipAddress: metadata.ipAddress,
    });

    return {
      success: true,
      user: result,
      code: 'emailVerified',
    };
  } catch (error) {
    logger.error('[EmailVerification] Error verifying email token:', maskEmailsInError(error));

    // Equoria-2ksil: a transient transaction-timeout (RetryableTransactionError,
    // 503) must NOT be folded into the {success:false} return shapes below —
    // those map to 400/500 at the controller and tell the client the wrong
    // thing ("token already used" / permanent failure) about a retryable busy
    // server. Re-throw it so the controller's `AppError.isAppError ->
    // next(error)` surfaces 503. Checked BEFORE the generic AppError branch
    // because RetryableTransactionError IS an AppError.
    if (error instanceof RetryableTransactionError) {
      throw error;
    }

    // If it's an AppError (like tokenAlreadyUsed), return its message.
    // Symbol-marker check survives module-cache duplication; see
    // errors/AppError.mjs.
    if (AppError.isAppError(error)) {
      return {
        success: false,
        error: error.message,
        code: 'tokenAlreadyUsed',
      };
    }

    return {
      success: false,
      error: 'Email verification failed due to an unexpected error',
      code: 'verificationError',
    };
  }
}

/**
 * Check Verification Status
 * Checks if a user's email is verified
 *
 * @param {string} userId - User ID
 * @returns {Promise<Object>} Verification status
 */
export async function checkVerificationStatus(userId) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        emailVerified: true,
        emailVerifiedAt: true,
      },
    });

    if (!user) {
      return {
        verified: false,
        error: 'User not found',
      };
    }

    // Explicitly handle emailVerifiedAt to ensure null not undefined
    const verifiedAt = user.emailVerifiedAt !== undefined ? user.emailVerifiedAt : null;

    logger.info('[EmailVerification] Verification status check', {
      userId,
      emailVerified: user.emailVerified,
      emailVerifiedAtType: typeof user.emailVerifiedAt,
      emailVerifiedAtValue: user.emailVerifiedAt,
      verifiedAtResult: verifiedAt,
    });

    return {
      verified: user.emailVerified,
      email: user.email,
      verifiedAt,
    };
  } catch (error) {
    logger.error(
      '[EmailVerification] Error checking verification status:',
      maskEmailsInError(error),
    );
    return {
      verified: false,
      error: 'Failed to check verification status',
    };
  }
}

/**
 * Resend Verification Email
 * Creates a new verification token and invalidates old ones
 *
 * @param {string} userId - User ID
 * @param {Object} metadata - Optional metadata (ipAddress, userAgent)
 * @returns {Promise<Object>} New token data
 */
export async function resendVerificationEmail(userId, metadata = {}) {
  // Get user data
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      emailVerified: true,
    },
  });

  if (!user) {
    throw new AppError('User not found', 404);
  }

  if (user.emailVerified) {
    throw new AppError('Email is already verified', 500);
  }

  // Invalidate old unused tokens (optional cleanup)
  await prisma.emailVerificationToken.deleteMany({
    where: {
      userId,
      usedAt: null,
      expiresAt: { lt: new Date() },
    },
  });

  // Create new token (rate limiting handled in createVerificationToken)
  const tokenData = await createVerificationToken(userId, user.email, metadata);

  logger.info('[EmailVerification] Resent verification email', {
    userId,
    email: maskEmailAddress(user.email), // Equoria-5vyuh: never a raw address
  });

  return {
    success: true,
    token: tokenData.token,
    expiresAt: tokenData.expiresAt,
  };
}

/**
 * Cleanup Expired Tokens
 * Removes expired and used tokens from database
 *
 * @param {Object} options - Cleanup options
 * @returns {Promise<Object>} Cleanup statistics
 */
export async function cleanupExpiredTokens(options = {}) {
  try {
    const { olderThanDays = 30 } = options;

    const cutoffDate = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000);

    // Delete expired tokens
    const expiredResult = await prisma.emailVerificationToken.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: new Date() } },
          {
            AND: [{ usedAt: { not: null } }, { createdAt: { lt: cutoffDate } }],
          },
        ],
      },
    });

    logger.info('[EmailVerification] Token cleanup completed', {
      removedCount: expiredResult.count,
      cutoffDate,
      olderThanDays,
    });

    return {
      removedCount: expiredResult.count,
      cutoffDate,
    };
  } catch (error) {
    logger.error('[EmailVerification] Error cleaning up tokens:', maskEmailsInError(error));
    return {
      removedCount: 0,
      error: error.message,
    };
  }
}

/**
 * Get Verification Token Info (for testing/debugging)
 * Retrieves token information without revealing sensitive data
 *
 * @param {string} token - Verification token
 * @returns {Promise<Object>} Token information
 */
export async function getTokenInfo(token) {
  try {
    // Look up by hash (Equoria-uy73).
    const tokenRecord = await prisma.emailVerificationToken.findUnique({
      where: { tokenHash: hashVerificationToken(token) },
      select: {
        id: true,
        email: true,
        expiresAt: true,
        createdAt: true,
        usedAt: true,
      },
    });

    if (!tokenRecord) {
      return null;
    }

    const isExpired = new Date() > tokenRecord.expiresAt;
    const isUsed = tokenRecord.usedAt !== null;

    return {
      id: tokenRecord.id,
      email: tokenRecord.email,
      expiresAt: tokenRecord.expiresAt,
      createdAt: tokenRecord.createdAt,
      usedAt: tokenRecord.usedAt,
      isExpired,
      isUsed,
      isValid: !isExpired && !isUsed,
    };
  } catch (error) {
    logger.error('[EmailVerification] Error getting token info:', maskEmailsInError(error));
    return null;
  }
}
