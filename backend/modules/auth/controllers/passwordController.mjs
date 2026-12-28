/**
 * passwordController.mjs (Equoria-vhv3i — extracted from authController.mjs)
 *
 * Three password-lifecycle endpoints:
 *
 *   POST /api/v1/auth/change-password   authenticated (CWE-613 session rotation)
 *   POST /api/v1/auth/forgot-password   public (Equoria-dv1lv timing-safe + Equoria-n62tl IP source)
 *   POST /api/v1/auth/reset-password    public (token-hash lookup, atomic commit)
 *
 * Security history preserved (do NOT regress when editing):
 *   - CWE-613: changePassword invalidates ALL refresh tokens, stamps
 *     passwordChangedAt so the JWT-verify middleware rejects access
 *     tokens issued before now, and evicts the per-user
 *     passwordChangedAt cache (Equoria-2bbf) so the rejection takes
 *     effect on the next request (not after the 30s TTL).
 *   - Equoria-ie4wc / Equoria-bvddn.5: ASVS L1 password floor (12 chars, 4
 *     classes) is enforced at the route validator layer via
 *     strongPasswordChain(); this controller enforces a matching 12-char
 *     minimum as a defense-in-depth check for direct controller
 *     invocations that bypass the route validator.
 *   - Equoria-dv1lv / Equoria-54sk7: forgotPassword has TWO timing-side-
 *     channel mitigations. (a) BOTH branches run a fixed-cost
 *     bcrypt.compare against fakeBcryptHash (Equoria-54sk7) so the
 *     dominant, deterministic CPU cost is identical whether or not the
 *     email is registered — the same constant-time anchor the login
 *     handler uses (authController fakeBcryptHash, Equoria-gm4fg). This
 *     replaced the prior SQL-sleep "delay padding", which was a literal
 *     no-op that did NOT mirror the user-branch UPDATE+INSERT cost. (b) the
 *     email send is fire-and-forget AFTER the response so the SMTP RTT does
 *     not encode registration-state. (c) Equoria-jeci6: both branches wait
 *     for forgotPasswordMinResponseMs from handler entry before
 *     answering, and a failed token save answers the same 200 (no 503
 *     status oracle).
 *   - Equoria-54sk7: the reset-token lookup compares a SHA-256 hash of the
 *     submitted token against the stored hash inside Postgres
 *     (WHERE "tokenHash" = ${hash}), NOT via a hand-rolled JS string/byte
 *     comparison. Hashing already flattens the raw-token timing surface, so
 *     there is no in-process secret comparison that needs
 *     crypto.timingSafeEqual here. Do NOT reintroduce a `===` comparison of
 *     a raw token/secret — if one is ever added, it MUST use
 *     crypto.timingSafeEqual on equal-length Buffers.
 *   - Equoria-n62tl: req.ip already honors Express's trust proxy. Do
 *     NOT add an `x-forwarded-for` header fallback — that re-enables
 *     attacker-controlled audit-IP injection. Fall back to null.
 *   - Migration 20260414001000_add_password_reset_tokens creates the
 *     table + indexes. Runtime DDL was removed (Equoria-v0yc); this
 *     controller assumes the migration has run.
 */

import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { AppError, ValidationError } from '../../../errors/index.mjs';
import logger from '../../../utils/logger.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import emailService from '../../../utils/emailService.mjs';
import { clearCookieOptions } from '../../../utils/cookieConfig.mjs';
import { csrfCookieName, clearCsrfCookieOptions } from '../../../middleware/csrf.mjs';
import { noteAuditedPlayer } from '../../../middleware/auditedPlayer.mjs';
import { evictPasswordChangedAtCache } from '../../../middleware/auth.mjs';
import { forgetSessionsOfUser } from '../../../utils/sessionFamilies.mjs';
import { revokePendingEmailChanges } from '../services/emailChangeService.mjs';
import { retirePlayerLoginCodesTx } from '../services/playerLoginCodeRetirement.mjs';
import { retireStaffCheckinCodesTx, revokeStaffTrustedDevicesTx } from '../../staff/index.mjs';
import {
  maskEmailAddress,
  maskEmailsInError,
  maskEmailsInText,
} from '../../../utils/emailIdentityPolicy.mjs';

const passwordResetTokenTtlMs = 60 * 60 * 1000;

// Equoria-jeci6 (owner ruling J-1, 2026-10-19): forgot-password never answers
// sooner than this, on either branch. The registered branch does more work than
// the unknown branch (token transaction, email template), so without a floor
// its response time reveals whether an email is registered. Pinned in code,
// not read from env, for the same reason the anchor cost is pinned. Basis:
// measured p99 of the whole request is ~361 ms on the dev laptop (80 quiet
// samples, 2026-10-19), and the worst ever logged under contention was 612 ms.
// forgotPasswordResponseFloor.integration.test.mjs reads this export.
export const forgotPasswordMinResponseMs = 1000;

// Equoria-jeci6 fix round 1: the registered branch's token save is bounded so
// a contended save (row lock, slow statement, busy pool) fails well before the
// floor and the floor still covers it. Without a bound it could wait up to
// Prisma's default 5000 ms, and that long answer would mark a real account.
// Budget: pre-save work p99 ~355 ms + pool wait 100 ms + save 500 ms < 1000 ms.
// Prisma's interactive timeout alone does NOT interrupt a statement blocked on
// a lock (measured: it waited until the lock was released), so the save also
// sets a transaction-local Postgres statement_timeout.
const tokenSaveTimeoutMs = 500;
const tokenSaveMaxPoolWaitMs = 100;

/**
 * Wait until `startedAt + forgotPasswordMinResponseMs` (hrtime). Loops
 * because a Node timer can fire up to a millisecond early against hrtime. If
 * the work already took longer, return at once and log the overrun, so a
 * breach of the timing guarantee shows in the server log.
 */
async function waitForResponseFloor(startedAt) {
  const deadline = startedAt + BigInt(forgotPasswordMinResponseMs) * 1_000_000n;
  const overNs = process.hrtime.bigint() - deadline;
  if (overNs > 0n) {
    logger.warn('[forgotPassword] timing floor exceeded', { overMs: Number(overNs / 1_000_000n) });
    return;
  }
  for (let now = process.hrtime.bigint(); now < deadline; now = process.hrtime.bigint()) {
    await sleep(Math.ceil(Number(deadline - now) / 1e6));
  }
}

// Equoria-54sk7: constant-time CPU anchor for the forgotPassword timing
// mitigation. The no-user branch must perform work equivalent to the user
// branch so response latency does not reveal whether an email is registered.
// A fixed-cost bcrypt.compare against this placeholder hash (cost 12, ~tens of
// ms) is the dominant deterministic cost on BOTH branches — it swamps the
// small difference between the user-branch UPDATE+INSERT and the no-user
// branch, which the prior SQL-sleep no-op failed to mirror. This mirrors the
// login handler's fakeBcryptHash approach (authController.mjs, Equoria-gm4fg).
//
// The placeholder hashes a random ~32-byte secret; the passphrase is never
// persisted, so a successful compare here is structurally impossible. Cost is
// pinned to 12 (NOT read from BCRYPT_SALT_ROUNDS) so the timing envelope
// cannot drift with per-deploy config — identical rationale to the login
// handler.
//
// Equoria-k09r9 (2026-09-14): generated on first use, not at import. A
// synchronous cost-12 hash at module load cost ~210ms in every one of the
// ~280 test files that import the app graph (~1 min of the gate) for a
// value only the forgotPassword handler reads. The getter is awaited on
// BOTH branches before the compare, so even the first request pays the
// one-time generation equally regardless of registration state.
let fakeBcryptHash = null;
function getFakeBcryptHash() {
  fakeBcryptHash ??= bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);
  return fakeBcryptHash;
}
// Fixed input fed to the constant-time compare. Static so the compare cost is
// data-independent and identical on every request, on both branches.
const timingAnchorInput = 'forgot-password-timing-anchor';

/**
 * Run the fixed-cost bcrypt compare that anchors the forgotPassword timing
 * envelope. Always returns false (fakeBcryptHash is unmatchable); the return
 * value is intentionally ignored — only the wall-clock cost matters. Called on
 * BOTH the registered-email and unknown-email branches so the dominant CPU
 * cost is identical regardless of registration state (Equoria-54sk7).
 */
async function runTimingAnchorCompare() {
  return bcrypt.compare(timingAnchorInput, await getFakeBcryptHash());
}

/**
 * Hash a raw password reset token for storage (so a DB leak does NOT
 * expose actually-usable tokens). SHA-256 is sufficient here — the token
 * is high-entropy (32 random bytes from crypto.randomBytes), so the
 * preimage-attack surface is bounded by entropy, not by hash strength.
 */
function hashPasswordResetToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** The password a change checked was replaced before the change could write its own. */
class PasswordChangedMeanwhile extends Error {}

/**
 * The answer to a current password that does not hold.
 * Equoria-9dtyj: a wrong current password is a refusal of this request, not an
 * ended session. A 401 here made the frontend client refresh the session and
 * re-send, so one mistyped password was checked (and counted by
 * authRateLimiter) twice. 400 is still a counted failure.
 */
function refuseCurrentPassword(res) {
  return res.status(400).json({
    success: false,
    message: 'Current password is incorrect',
    code: 'currentPasswordIncorrect',
  });
}

/**
 * Change Password
 * Validates old password, updates to new password, and invalidates all sessions
 * CWE-613: Forces logout from all devices for security
 */
export const changePassword = async (req, res, next) => {
  try {
    const { oldPassword, newPassword } = req.body;

    // Validate input
    if (!oldPassword || !newPassword) {
      throw new ValidationError('Old password and new password are required');
    }

    // Validate new password strength (Equoria-bvddn.5: floor raised 8 -> 12
    // to match the route validator / register / reset-password ASVS L1
    // policy; see file header note on this defense-in-depth check).
    if (newPassword.length < 12) {
      throw new ValidationError('New password must be at least 12 characters long');
    }

    // User must be authenticated
    if (!req.user || !req.user.id) {
      throw new AppError('Authentication required', 401);
    }

    // Get current user with password
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
    });

    if (!user) {
      throw new AppError('User not found', 404);
    }

    // Verify old password
    const isOldPasswordValid = await bcrypt.compare(oldPassword, user.password);

    if (!isOldPasswordValid) {
      return refuseCurrentPassword(res);
    }

    // Hash new password
    const saltRounds = parseInt(process.env.BCRYPT_SALT_ROUNDS || '12', 10);
    const hashedPassword = await bcrypt.hash(newPassword, saltRounds);

    // Rotate the credential and drop everything the OLD credential authorised,
    // in ONE transaction. Previously these were two independent statements; a
    // failure between them left the password rotated while the old sessions
    // and proofs survived — the exact opposite of what a rotation promises.
    //
    // - passwordChangedAt is stamped so the JWT-verify middleware (CWE-613)
    //   rejects access tokens issued before now, closing the residual
    //   ≤access-token-TTL window.
    // - CWE-613: ALL refresh tokens die, forcing re-login everywhere.
    // - Equoria-6p398.5 fix round 1: any PENDING recovery-address change dies
    //   too. Without this, someone who phished the password could stage an
    //   email change, and their 24-hour confirmation link would still commit
    //   AFTER the victim rescued the account by rotating the password — and
    //   confirmEmailChange would then revoke the victim's own reset proofs.
    //   Rotating the credential must invalidate what that credential bought.
    // Equoria-7x9po: transient P2028 tx-timeout -> retryable 503.
    //
    // LOCK ORDER — EmailVerificationToken rows BEFORE the User row. Every
    // UPDATE takes a row write-lock held until commit, so statement order IS
    // lock-acquisition order. `confirmEmailChange` and `verifyEmailToken` both
    // take token rows first and the User row after; if this path took the User
    // row first it would be their deadlock partner (T1: User(u) then token X;
    // T2: token X then User(u) -> Postgres 40P01, and one of the two requests
    // fails; since Equoria-l9bde the loser gets a retryable 503 rather than a
    // 500, but the right order avoids the failure). Do not move the revoke
    // below the user update.
    await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        await revokePendingEmailChanges(tx, req.user.id, user.email);
        // Equoria-9b1qy: only the password checked above may be replaced. A
        // reset that finished since then stands, and this change is refused.
        const { count } = await tx.user.updateMany({
          where: { id: req.user.id, password: user.password },
          data: { password: hashedPassword, passwordChangedAt: new Date() },
        });
        if (count !== 1) {
          throw new PasswordChangedMeanwhile();
        }
        // STAFF-CR-01: a staff check-in code issued under the old password
        // dies with it. After the User write — check-in locks User first.
        await retireStaffCheckinCodesTx(tx, req.user.id);
        // Equoria-7gsqq: a player's emailed sign-in code dies the same way.
        await retirePlayerLoginCodesTx(tx, req.user.id);
        // q261: and its checked-in staff browsers, durably.
        await revokeStaffTrustedDevicesTx(tx, req.user.id);
        await tx.refreshToken.deleteMany({
          where: { userId: req.user.id },
        });
      }),
      { message: 'Password change service is busy right now, please retry in a moment.' },
    );

    // Equoria-2bbf: evict the per-user passwordChangedAt cache so the next
    // authenticated request reads the fresh DB value immediately rather than
    // waiting up to ~30s for TTL expiry. After the commit — an aborted
    // transaction must not evict a cache entry that is still correct.
    evictPasswordChangedAtCache(req.user.id);
    // Equoria-4f8ul: and what is remembered about the sessions just ended.
    forgetSessionsOfUser(req.user.id);

    logger.info('[passwordController.changePassword] Password changed successfully', {
      userId: req.user.id,
      email: maskEmailAddress(user.email), // Equoria-5vyuh: never a raw address
    });

    // Clear cookies for current session
    res.clearCookie('accessToken', clearCookieOptions.accessToken);
    res.clearCookie('refreshToken', clearCookieOptions.refreshToken);
    // Equoria-uxh1l: also clear the CSRF cookie on session invalidation.
    res.clearCookie(csrfCookieName, clearCsrfCookieOptions);

    res.status(200).json({
      success: true,
      message: 'Password changed successfully. Please login again.',
      data: {
        sessionInvalidated: true,
      },
    });
  } catch (error) {
    if (error instanceof PasswordChangedMeanwhile) {
      return refuseCurrentPassword(res);
    }
    logger.error(
      '[passwordController.changePassword] Error changing password:',
      maskEmailsInError(error),
    );
    if (AppError.isAppError(error) || error instanceof ValidationError) {
      return next(error);
    }
    next(new AppError('Password change failed due to an unexpected error.', 500));
  }
};

export const forgotPassword = async (req, res, next) => {
  // Equoria-jeci6: the response floor counts from handler entry.
  const startedAt = process.hrtime.bigint();
  try {
    const { email } = req.body;

    if (!email) {
      throw new ValidationError('Email is required');
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, username: true, firstName: true },
    });

    const responseMessage =
      'If an account exists for that email, password reset instructions have been sent.';

    // Equoria-54sk7: constant-time anchor — run the SAME fixed-cost
    // bcrypt.compare on BOTH branches (registered and unknown email) so the
    // dominant deterministic CPU cost is identical and response latency does
    // not encode registration state. Must run BEFORE the branch split so it is
    // unconditional. The return value is discarded; only the cost matters.
    await runTimingAnchorCompare();

    if (!user) {
      // Equoria-54sk7: the constant-time anchor (runTimingAnchorCompare) has
      // already run unconditionally above — its bcrypt cost dominates both
      // branches identically, so the unknown-email branch needs no additional
      // padding here (the prior SQL-sleep no-op is removed). Do NOT
      // short-circuit BEFORE the anchor above — that re-introduces the
      // enumeration oracle (same failure mode as authController login).
      // Owner ruling 2026-10-19: logs carry a masked address, never the raw one.
      logger.info(
        '[passwordController.forgotPassword] Password reset requested for unknown email',
        {
          email: maskEmailAddress(email),
        },
      );
      await waitForResponseFloor(startedAt);
      return res.status(200).json({
        success: true,
        message: responseMessage,
      });
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashPasswordResetToken(rawToken);
    // Equoria-n62tl: req.ip already honors Express's `trust proxy` setting
    // (the upstream-IP resolution lives there, not here). Dropping the
    // `req.headers['x-forwarded-for']` fallback closes a vector where a
    // misconfigured / disabled `trust proxy` makes req.ip undefined and
    // re-enables ATTACKER-CONTROLLED audit-IP injection. Fall back to null
    // instead of a forgeable header — an unknown IP is honest; a forged
    // one is a stealth-frame primitive. The 5 sibling sites in this file
    // and the rate-limit-key site in middleware/rateLimiting.mjs are
    // tracked separately per OPTIMAL_FIX §3 (do-not-bundle).
    const ipAddress = req.ip || req.connection?.remoteAddress || null;
    const userAgent = req.headers['user-agent'];
    const ttlSeconds = Math.floor(passwordResetTokenTtlMs / 1000);

    // Invalidate existing unused tokens and insert the new one atomically.
    // The password_reset_tokens table is created by migration
    // 20260414001000_add_password_reset_tokens — no runtime DDL needed.
    // expiresAt uses NOW() server-side to avoid client timezone serialization issues.
    // Equoria-nz94y: parameterized $executeRaw tagged templates replace the
    // $executeRawUnsafe form. Each ${interpolation} becomes a bound parameter
    // (never string-spliced into the SQL text), so the SQL-injection surface
    // is closed at the driver layer. SQL operators / casts (NOW(), ||,
    // ::interval) stay as literal template text outside the bindings.
    // Equoria-7x9po maps a transient P2028/deadlock failure to a retryable
    // 503 error. Equoria-jeci6 (owner ruling J-2 option a, 2026-10-19): this
    // handler must NOT surface it. Only this branch writes, so a 503 here would
    // tell a caller the email is registered. Any failure to save the token is
    // logged (never with the email address), no reset email is sent, and the
    // caller gets the same 200 as an unknown email. The player retries if no
    // email arrives, the same policy as a failed email send.
    let tokenSaved = true;
    try {
      await withRetryableTxMapping(
        prisma.$transaction(
          async tx => {
            // Transaction-local (is_local = true), so it ends with this save.
            await tx.$queryRaw`SELECT set_config('statement_timeout', ${`${tokenSaveTimeoutMs}ms`}, true)`;
            await tx.$executeRaw`
            UPDATE password_reset_tokens
            SET "usedAt" = NOW()
            WHERE "userId" = ${user.id} AND "usedAt" IS NULL`;
            await tx.$executeRaw`
            INSERT INTO password_reset_tokens
              ("tokenHash", "userId", email, "expiresAt", "ipAddress", "userAgent")
            VALUES (
              ${tokenHash},
              ${user.id},
              ${user.email},
              NOW() + (${String(ttlSeconds)} || ' seconds')::interval,
              ${ipAddress},
              ${userAgent}
            )`;
          },
          { timeout: tokenSaveTimeoutMs, maxWait: tokenSaveMaxPoolWaitMs },
        ),
        { message: 'Password reset service is busy right now, please retry in a moment.' },
      );
    } catch (saveError) {
      tokenSaved = false;
      logger.error('[forgotPassword] reset token not saved; answered 200 anyway', {
        userId: user.id,
        code: saveError?.code,
        name: saveError?.name,
        message: maskEmailsInText(saveError?.message ?? saveError),
      });
    }

    if (tokenSaved) {
      noteAuditedPlayer(req, user.id);
      // Equoria-dv1lv: the email-send was the dominant timing-side-channel
      // because the outbound SMTP/transactional-mail call adds tens to
      // hundreds of ms that the no-user branch never paid. Fire-and-forget
      // it so the response duration no longer encodes
      // registered-vs-unregistered. Errors are swallowed into the log; the
      // token row is already persisted so the user can retry from the UI if
      // delivery fails. The response floor (Equoria-jeci6) absorbs the
      // synchronous part of the send.
      emailService.sendPasswordResetEmail(user.email, rawToken, user).catch(err => {
        logger.error(
          `[passwordController.forgotPassword] Email send failed (token still persisted): ${maskEmailsInText(err?.message)}`,
        );
      });

      logger.info('[passwordController.forgotPassword] Password reset email queued', {
        userId: user.id,
        email: maskEmailAddress(user.email),
      });
    }

    await waitForResponseFloor(startedAt);
    return res.status(200).json({
      success: true,
      message: responseMessage,
    });
  } catch (error) {
    // A Prisma error here can echo the query arguments (the email), so only
    // masked text reaches the log.
    logger.error('[passwordController.forgotPassword] Error:', {
      name: error?.name,
      code: error?.code,
      message: maskEmailsInText(error?.message ?? error),
      stack: maskEmailsInText(error?.stack),
    });
    if (AppError.isAppError(error) || error instanceof ValidationError) {
      return next(error);
    }
    next(new AppError('Failed to request password reset.', 500));
  }
};

export const resetPassword = async (req, res, next) => {
  try {
    const { token, newPassword, password } = req.body;
    const candidatePassword = newPassword || password;

    if (!token || !candidatePassword) {
      throw new ValidationError('Token and new password are required');
    }
    if (candidatePassword.length < 8) {
      throw new ValidationError('New password must be at least 8 characters long');
    }

    const tokenHash = hashPasswordResetToken(token);
    const saltRounds = parseInt(process.env.BCRYPT_SALT_ROUNDS || '12', 10);
    const hashedPassword = await bcrypt.hash(candidatePassword, saltRounds);

    // Look up a valid (non-expired, non-used) token — expiry checked server-side with
    // NOW() to avoid client timezone serialization issues with TIMESTAMP columns.
    // Equoria-nz94y: parameterized $queryRaw tagged template (tokenHash bound,
    // never string-spliced) replaces $queryRawUnsafe. Returns the same row
    // shape ([{ id, userId }]) the downstream code already consumes.
    const rows = await prisma.$queryRaw`
      SELECT id, "userId"
      FROM password_reset_tokens
      WHERE "tokenHash" = ${tokenHash}
        AND "usedAt" IS NULL
        AND "expiresAt" > NOW()`;
    const resetToken = rows[0];
    if (!resetToken) {
      throw new AppError('Password reset token is invalid or expired', 400);
    }
    noteAuditedPlayer(req, resetToken.userId);

    // Apply writes atomically: update password, mark token used, invalidate sessions.
    // passwordChangedAt is stamped so the JWT-verify middleware (CWE-613) rejects
    // any access tokens issued before this reset — closes the residual window.
    // Equoria-7x9po: transient P2028 tx-timeout -> retryable 503.
    //
    // LOCK ORDER — same rule as changePassword: EmailVerificationToken rows
    // before the User row, so this path can never be the deadlock partner of
    // `confirmEmailChange` / `verifyEmailToken`. The owner's address is READ
    // first (a plain SELECT takes no row lock, so it does not affect ordering)
    // rather than taken from the update's return value, which would force the
    // User write to come first.
    await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        const owner = await tx.user.findUnique({
          where: { id: resetToken.userId },
          select: { id: true, email: true },
        });
        // Equoria-6p398.5 fix round 1: a reset is how a victim rescues a
        // phished account, so it must also kill any pending recovery-address
        // change the attacker staged while they held the password. Same
        // transaction, same shared predicate as changePassword. A vanished
        // user is left to the update below, which still raises P2025 exactly
        // as it did before.
        if (owner) {
          await revokePendingEmailChanges(tx, owner.id, owner.email);
        }
        // Equoria-bvddn.9: the SELECT above (outside this transaction) only
        // proves the token was unused AT READ TIME — two concurrent resets
        // for the same token can both pass that check and both reach here.
        // The UPDATE is now CONDITIONAL on "still unused" (WHERE ... AND
        // "usedAt" IS NULL) so only the request that actually flips the row
        // wins the row lock; Postgres serializes the two concurrent UPDATEs
        // on the same row, and the loser's WHERE clause no longer matches
        // once the winner commits. $executeRaw returns the affected row
        // count directly — proceed only when it consumed exactly one row.
        // Equoria-nz94y: parameterized $executeRaw tagged template (resetToken.id
        // bound) replaces $executeRawUnsafe.
        const consumed =
          await tx.$executeRaw`UPDATE password_reset_tokens SET "usedAt" = NOW() WHERE id = ${resetToken.id} AND "usedAt" IS NULL`;
        if (consumed !== 1) {
          // Lost the race — some other request already consumed this token.
          // Same response as an invalid/expired token; do not reveal timing.
          throw new AppError('Password reset token is invalid or expired', 400);
        }
        await tx.user.update({
          where: { id: resetToken.userId },
          data: { password: hashedPassword, passwordChangedAt: new Date() },
        });
        // STAFF-CR-01: as changePassword — outstanding staff check-in codes
        // die with the old password, after the User write.
        await retireStaffCheckinCodesTx(tx, resetToken.userId);
        await retirePlayerLoginCodesTx(tx, resetToken.userId);
        await revokeStaffTrustedDevicesTx(tx, resetToken.userId);
        await tx.refreshToken.deleteMany({
          where: { userId: resetToken.userId },
        });
      }),
      { message: 'Password reset service is busy right now, please retry in a moment.' },
    );

    // Equoria-2bbf: evict the per-user passwordChangedAt cache so the next
    // authenticated request reads the fresh DB value immediately.
    evictPasswordChangedAtCache(resetToken.userId);
    // Equoria-4f8ul: and what is remembered about the sessions just ended.
    forgetSessionsOfUser(resetToken.userId);

    res.clearCookie('accessToken', clearCookieOptions.accessToken);
    res.clearCookie('refreshToken', clearCookieOptions.refreshToken);
    // Equoria-uxh1l: also clear the CSRF cookie on session invalidation.
    res.clearCookie(csrfCookieName, clearCsrfCookieOptions);

    logger.info('[passwordController.resetPassword] Password reset successfully', {
      userId: resetToken.userId,
    });

    return res.status(200).json({
      success: true,
      message: 'Password reset successfully. Please login again.',
    });
  } catch (error) {
    logger.error('[passwordController.resetPassword] Error:', maskEmailsInError(error));
    if (AppError.isAppError(error) || error instanceof ValidationError) {
      return next(error);
    }
    next(new AppError('Failed to reset password.', 500));
  }
};
