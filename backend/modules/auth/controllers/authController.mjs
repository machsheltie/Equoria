import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { AppError, ValidationError } from '../../../errors/index.mjs';

// Equoria-gm4fg: Constant-time placeholder hash used when `email` does not
// match any user. We always run `bcrypt.compare(password, FAKE_HASH)` so the
// unknown-email path has the same wall-clock cost as the known-email/wrong-
// password path. Without this, an attacker can enumerate registered emails by
// measuring response time (no-user ~ instant, real-user ~ 80–150ms).
//
// The placeholder is a real bcrypt hash of a random ~32-byte secret. It is
// NEVER comparable to any real password (the passphrase is never persisted
// and only the hash is retained), so a successful compare here is
// structurally impossible. Cost is fixed to 12 to match the production
// `BCRYPT_SALT_ROUNDS` default — the env override is intentionally NOT read
// here, because the timing envelope must depend only on the static-cost-12
// path and not vary with per-deploy configuration changes that could
// re-introduce the oracle.
//
// Equoria-k09r9 (2026-09-14): generated on first use, not at import. A
// synchronous cost-12 hash at module load cost ~210ms in every one of the
// ~280 test files that import the app graph (~1 min of the gate) for a
// value only the login handler reads. The getter is awaited on BOTH
// branches before the compare, so even the first request pays the one-time
// generation equally whether or not the email is registered.
let fakeBcryptHash = null;
function getFakeBcryptHash() {
  fakeBcryptHash ??= bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);
  return fakeBcryptHash;
}
import logger from '../../../utils/logger.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { resetAuthRateLimit } from '../../../middleware/authRateLimiter.mjs';
import { noteAuditedPlayer } from '../../../middleware/auditedPlayer.mjs';
import {
  SignInRefusedError,
  accountLimitRefusal,
  accountStanding,
  createAccountWithinDeviceLimit,
  recordLoginSighting,
  refuseSignIn,
  standingRefusal,
} from '../../staff/index.mjs';
import { rotateRefreshToken } from '../../../utils/tokenRotationService.mjs';
import { endSession } from '../../../utils/sessionFamilies.mjs';
import { finishPasswordSignIn, finishSignUp } from '../services/signInSession.mjs';
import { emailCheckAnswer } from '../rules/emailCheck.mjs';
// Equoria-vhv3i: starter-horse creation extracted into
// services/onboardingService.mjs (AC item 2). register() now calls
// createStarterHorseForNewUser() instead of inlining the breed lookup +
// horse create + raw SQL color/temperament updates. The horse-color and
// temperament-generator imports moved with it. The MS_PER_GAME_YEAR /
// canonicalizeHorseSex / HORSE_STAT_VALUES / evictPasswordChangedAtCache
// imports moved to the sub-controllers that own them (onboardingController +
// passwordController).
import { createStarterHorseForNewUser } from '../services/onboardingService.mjs';
// Equoria-vhv3i: verifyEmailToken / resendVerificationEmail /
// checkVerificationStatus moved to emailVerificationController.mjs.
// Register sends the first verification link through signupVerificationEmail.
import { sendFirstVerificationEmail } from '../services/signupVerificationEmail.mjs';
import { maskEmailsInError } from '../../../utils/emailIdentityPolicy.mjs';
import { cookieOptions, clearCookieOptions } from '../../../utils/cookieConfig.mjs';
import {
  issueCsrfToken,
  csrfCookieName,
  clearCsrfCookieOptions,
} from '../../../middleware/csrf.mjs';
import { meetsCoppaMinimumAge, coppaMinAgeYears } from '../../../utils/humanAge.mjs';
// Equoria-vhv3i: shared constants moved to ../constants/authConstants.mjs so
// the crafting-backfill script can import the canonical lists without dragging the controller's prisma/bcrypt/jwt graph.
// Re-exported below for backward compatibility (existing tests still import
// from this controller module by path).
import {
  starterKitInventory,
  starterCraftingMaterials,
  starterBonusCoins,
  // Equoria-448du: server-authoritative starting economy. Registration
  // never reads money/level/xp from the request body — these constants are
  // the canonical start for every new account.
  starterMoney,
  starterLevel,
  starterXp,
} from '../constants/authConstants.mjs';

export {
  starterKitInventory,
  starterCraftingMaterials,
  allowedPreferenceKeys,
} from '../constants/authConstants.mjs';

/**
 * Build the server-authoritative starter settings for a brand-new account.
 *
 * Equoria-aazk: the prior `settings || { ...starterDefaults }` form meant ANY
 * client-supplied `settings` body skipped the entire starter grant
 * (inventory + craftingMaterials), leaving the account unable to afford a
 * Tier 0 recipe. It also let a client attempt to self-seed economy fields
 * (craftingMaterials, workshopTier, inventory) at registration.
 *
 * This builder ALWAYS seeds the economy-sensitive starter fields from server
 * constants, regardless of any client input. Registration does not honor a
 * client-supplied `settings` blob: economy state is server-owned, and the
 * route validator never whitelisted `settings` so it has never actually been
 * persisted in practice (sanitizeRequestData strips non-validated fields).
 * Keeping the grant unconditional makes the behavior explicit and removes the
 * footgun, with default-registration output byte-identical to before.
 *
 * @returns {{ completedOnboarding: boolean, inventory: object[], craftingMaterials: object }}
 */
export function buildStarterSettings() {
  return {
    completedOnboarding: false,
    inventory: starterKitInventory,
    craftingMaterials: { ...starterCraftingMaterials },
  };
}

/**
 * Register a new user and create a corresponding user record.
 */
export const register = async (req, res, next) => {
  try {
    const { username, email, password, firstName, lastName, dateOfBirth } = req.body;
    // Equoria-448du: money / level / xp are NO LONGER read from req.body.
    // They are server-authoritative (starterMoney / starterLevel /
    // starterXp below) so a submitted economy field can never affect a new
    // account's balance/level/xp — this no longer depends on
    // sanitizeRequestData stripping the fields upstream.
    // (Earlier: 'name', 'role', and 'settings' were also removed —
    // Equoria-aazk: starter settings are server-authoritative.)

    // Validate input
    if (!username || !email || !password) {
      throw new ValidationError('Username, email, and password are required');
    }

    // Equoria-w47x7: a banned IP or device cannot create an account.
    if (await refuseSignIn(req, res)) {
      return undefined;
    }

    // COPPA age gate (Equoria-iqzn). Server-authoritative: enforced here,
    // BEFORE any user row (PII) is created, regardless of any client-side
    // check. meetsCoppaMinimumAge fails closed — a missing, invalid, or
    // future DOB returns false, so an unknown-age request is rejected, never
    // silently allowed. The codebase has no verifiable-parental-consent
    // flow, so the COPPA-compliant MVP is a hard age gate (rejection); a
    // consent flow is explicitly out of scope (documented in SECURITY.md
    // A07). The message is intentionally non-leaky: it does not echo the
    // submitted DOB or the computed age.
    if (!meetsCoppaMinimumAge(dateOfBirth)) {
      throw new ValidationError(`You must be ${coppaMinAgeYears} or older to create an account`);
    }

    // Check if user already exists (fast-path check; P2002 catch below handles the
    // race-condition window where two concurrent requests both pass this check)
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [{ email }, { username }],
      },
    });

    if (existingUser) {
      // Indicate which identifier conflicts so the frontend can route to the right field
      const emailConflict = existingUser.email === email;
      const conflictMsg = emailConflict
        ? 'User with this email already exists'
        : 'User with this username already exists';
      throw new AppError(conflictMsg, 409);
    }

    // Hash password with configurable salt rounds (default: 12 for 2025 security standards)
    const saltRounds = parseInt(process.env.BCRYPT_SALT_ROUNDS || '12', 10);
    const hashedPassword = await bcrypt.hash(password, saltRounds);

    // Name construction logic removed - was unused

    // Create user with starter kit in inventory and starter bonus coins.
    // Equoria-448du: starting balance is ALWAYS the server-authoritative
    // starterMoney + starterBonusCoins (10,000 per the 2026-07-07 economy
    // ruling), regardless of any client-supplied money field (no longer read).
    const startingMoney = starterMoney + starterBonusCoins;
    // Equoria-x5n89: at most four accounts per player. The device's count, the
    // new account and its sighting commit together under the device's signup lock.
    let user;
    try {
      user = await createAccountWithinDeviceLimit(req, res, tx =>
        tx.user.create({
          data: {
            username,
            email,
            password: hashedPassword,
            firstName: firstName || null,
            lastName: lastName || null,
            // Equoria-iqzn: persisted only after the COPPA age gate above
            // passed, so every stored row is >= 13. Treated as sensitive PII
            // (redacted from audit/request logs).
            dateOfBirth: new Date(dateOfBirth),
            // Equoria-448du: server-authoritative economy. NOT sourced from
            // req.body — a client cannot self-seed money/level/xp at signup.
            money: startingMoney,
            level: starterLevel,
            xp: starterXp,
            // Equoria-aazk: starter settings are ALWAYS server-seeded so a
            // client-supplied settings body can never skip the crafting grant.
            settings: buildStarterSettings(),
          },
        }),
      );
    } catch (createError) {
      // P2002 = unique constraint violation — race condition where two concurrent
      // registrations both passed the findFirst check above. Return the same
      // 409 + canonical message format so the frontend isDuplicate check fires.
      if (createError.code === 'P2002') {
        const target = Array.isArray(createError.meta?.target) ? createError.meta.target : [];
        const conflictMsg = target.includes('email')
          ? 'User with this email already exists'
          : 'User with this username already exists';
        throw new AppError(conflictMsg, 409);
      }
      throw createError;
    }
    if (!user) {
      res.status(accountLimitRefusal.status).json(accountLimitRefusal.body);
      return undefined;
    }

    noteAuditedPlayer(req, user.id);

    // Equoria-vhv3i: starter-horse creation extracted to
    // services/onboardingService.mjs (AC item 2). Non-fatal by contract —
    // the service catches and logs failures so registration always succeeds.
    await createStarterHorseForNewUser(user);

    // Equoria-nqky1 (ACC-09): from here on the account EXISTS. Failing to send
    // the link or to open the session must not answer "registration failed":
    // the player would retry and be told the account is taken. The link can be
    // sent again from the confirm-your-email screen and signing in opens a
    // session, so both steps fail soft and the answer says which happened.
    const verificationEmailSent = await sendFirstVerificationEmail(req, user);

    let tokenPair = null;
    try {
      // Equoria-jqoh6: the same way a sign-in opens its session.
      tokenPair = await finishSignUp(req, res, user.id);
    } catch (sessionError) {
      logger.error('[authController.register] Account created; session not opened:', {
        userId: user.id,
        error: maskEmailsInError(sessionError),
      });
      return res.status(201).json({
        success: true,
        message: 'Your account is ready. Please sign in.',
        data: {
          user: {
            id: user.id,
            username: user.username,
            emailVerified: user.emailVerified,
            ...emailCheckAnswer(),
          },
          sessionIssued: false,
          emailVerificationSent: verificationEmailSent,
        },
      });
    }

    // httpOnly cookies (no script can read them), from the one shared cookie configuration
    res.cookie('accessToken', tokenPair.accessToken, cookieOptions.accessToken);
    res.cookie('refreshToken', tokenPair.refreshToken, cookieOptions.refreshToken);

    // 21R-AUTH-3: seed CSRF cookie + return token in body so the very
    // first mutation after register skips the /csrf-token round-trip.
    // Equoria-plw0h: pass user.id so the issued token is bound to the
    // same identifier authenticateToken will resolve on the next mutation.
    // The account's login sighting was written with it (createAccountWithinDeviceLimit).
    const csrfToken = issueCsrfToken(req, res, { userId: user.id });

    res.status(201).json({
      success: true,
      message: 'User registered successfully. Please check your email to verify your account.',
      data: {
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          money: user.money,
          level: user.level,
          xp: user.xp,
          emailVerified: user.emailVerified,
          ...emailCheckAnswer(),
          isNewUser: true,
        },
        // Tokens now in httpOnly cookies, not in response body
        csrfToken,
        sessionIssued: true,
        emailVerificationSent: verificationEmailSent,
      },
    });
  } catch (error) {
    logger.error('[authController.register] Error registering user:', maskEmailsInError(error));
    next(error);
  }
};

/**
 * Login user
 */
export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      throw new ValidationError('Email and password are required');
    }

    const proven = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, password: true },
    });

    // Equoria-gm4fg: timing-oracle fix. Always run bcrypt.compare regardless
    // of whether the user exists, so the wall-clock cost of "unknown email"
    // matches "known email + wrong password". The unknown-email branch runs
    // the compare against fakeBcryptHash (a hash of a random secret that
    // no submitted password can match) before returning the same 401. Do NOT
    // short-circuit on !proven — that re-introduces the enumeration oracle.
    const fakeBcryptHash = await getFakeBcryptHash();
    const hashToCompare = proven ? proven.password : fakeBcryptHash;
    const isPasswordValid = await bcrypt.compare(password, hashToCompare);

    if (!proven || !isPasswordValid) {
      throw new AppError('Invalid credentials', 401);
    }
    noteAuditedPlayer(req, proven.id);

    // Equoria-w47x7: a banned IP or device, a frozen or banned account. After the
    // password check so a refusal never confirms that an account exists.
    if (await refuseSignIn(req, res, { userId: proven.id })) {
      return undefined;
    }

    await recordLoginSighting(req, res, proven.id);

    // Equoria-7gsqq: whether the password, the account's standing and the emailed
    // code setting still allow a session is decided under the lock that creates
    // it, never from the reads above.
    const { session, challengeToken } = await finishPasswordSignIn(req, res, proven);
    if (!session) {
      return res.status(202).json({
        success: true,
        message: 'A sign-in code was sent to your email address.',
        data: { codeRequired: true, challengeToken },
      });
    }

    // Equoria-wj4bc (owner ruling q180): a new session of its own — a new
    // refresh-token family, never an earlier session id (CWE-384). It replaces
    // this browser's previous session; other devices stay signed in, up to five
    // sessions, the oldest dropping off. Equoria-ovp9: the role rides in the
    // access token so requireRole() can skip a DB lookup.
    const { account: user, ...tokenPair } = session;

    // Set httpOnly cookies for security (prevents XSS attacks)
    // Using centralized cookie configuration for consistency
    res.cookie('accessToken', tokenPair.accessToken, cookieOptions.accessToken);
    res.cookie('refreshToken', tokenPair.refreshToken, cookieOptions.refreshToken);

    // 21R-AUTH-3: seed CSRF cookie + return token in body so the very
    // first mutation after login skips the /csrf-token round-trip.
    // Equoria-plw0h: bind to user.id so next mutation's identifier matches.
    const csrfToken = issueCsrfToken(req, res, { userId: user.id });

    // Reset rate limit on successful login (brute force protection)
    const ip = req.ip || req.connection?.remoteAddress || null;
    resetAuthRateLimit(ip);

    // Extract onboarding state from settings
    const loginSettings =
      typeof user.settings === 'object' && user.settings !== null ? user.settings : {};
    const loginCompletedOnboarding = loginSettings.completedOnboarding === true;
    const loginOnboardingStep =
      typeof loginSettings.onboardingStep === 'number' ? loginSettings.onboardingStep : 0;

    res.status(200).json({
      success: true,
      message: 'Login successful',
      data: {
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          money: user.money,
          level: user.level,
          xp: user.xp,
          role: user.role,
          emailVerified: user.emailVerified === true,
          ...emailCheckAnswer(),
          emailLoginCodeEnabled: user.emailLoginCodeEnabled === true,
          completedOnboarding: loginCompletedOnboarding,
          onboardingStep: loginOnboardingStep,
        },
        // Tokens now in httpOnly cookies, not in response body
        csrfToken,
      },
    });
  } catch (error) {
    if (error instanceof SignInRefusedError) {
      return res.status(error.refusal.status).json(error.refusal.body);
    }
    logger.error('[authController.login] Error logging in user:', maskEmailsInError(error));
    if (AppError.isAppError(error) || error instanceof ValidationError) {
      return next(error);
    }
    next(new AppError('Login failed due to an unexpected error.', 500));
  }
};

/**
 * Refresh access token with token rotation
 * Phase 1, Day 4-5: Token Rotation with Reuse Detection
 */
export const refreshToken = async (req, res, next) => {
  try {
    // Read refresh token from body (for explicit refresh) or httpOnly cookie
    // Priority: body > cookie (allows explicit token refresh in tests)
    const providedRefreshToken = req.body.refreshToken || req.cookies.refreshToken;

    if (!providedRefreshToken) {
      throw new AppError('Refresh token is required', 400);
    }

    // Use token rotation service to handle the rotation. Equoria-w47x7: a frozen
    // or banned account cannot refresh a session. Conduct actions also delete the
    // account's refresh tokens, so this is the second lock. Equoria-eqpyu: read
    // inside the renewal, so a failed read leaves the player's cookie good.
    const rotationResult = await rotateRefreshToken(providedRefreshToken, {
      admitTx: async (tx, userId) => {
        noteAuditedPlayer(req, userId);
        const refusal = standingRefusal(await accountStanding(tx, userId));
        if (refusal) {
          throw new SignInRefusedError(refusal);
        }
      },
    });

    noteAuditedPlayer(req, rotationResult.userId);

    if (!rotationResult.success) {
      // Handle different types of failures
      if (rotationResult.familyInvalidated) {
        logger.warn(
          '[authController.refreshToken] Token family invalidated due to reuse detection',
        );
        throw new AppError('Token reuse detected - please login again', 401);
      }

      logger.warn('[authController.refreshToken] Token rotation failed:', rotationResult.error);
      throw new AppError('Invalid refresh token', 401);
    }

    const { newTokenPair } = rotationResult;

    // The slower of two tabs renewed nothing, so nothing checked its account yet.
    // Only for that tab: after a renewal has committed, a fault in a second read
    // would cost the player the new cookie (Equoria-eqpyu).
    if (!newTokenPair.refreshToken) {
      const standingRefused = standingRefusal(await accountStanding(prisma, rotationResult.userId));
      if (standingRefused) {
        return res.status(standingRefused.status).json(standingRefused.body);
      }
    }

    // Set new tokens in httpOnly cookies
    // Using centralized cookie configuration for consistency. Equoria-wj4bc:
    // the loser of a two-tab race gets an access token only; the winner's
    // response carries the rotated refresh token into the shared cookie jar.
    // Keep these before issueCsrfToken (Equoria-eqpyu): the old cookie is spent,
    // so a fault there must still deliver the new ones with its answer.
    res.cookie('accessToken', newTokenPair.accessToken, cookieOptions.accessToken);
    if (newTokenPair.refreshToken) {
      res.cookie('refreshToken', newTokenPair.refreshToken, cookieOptions.refreshToken);
    }

    // 21R-AUTH-3: rotate the CSRF cookie alongside the access/refresh
    // rotation and return the new token in the body so the next mutation
    // after a silent refresh does not have to re-fetch /csrf-token.
    // Equoria-plw0h: bind to the rotated session's userId.
    const csrfToken = issueCsrfToken(req, res, { userId: rotationResult.userId });

    logger.info('[authController.refreshToken] Token rotation successful');

    res.status(200).json({
      success: true,
      message: 'Token refreshed successfully',
      data: {
        // Tokens now in httpOnly cookies
        rotated: Boolean(newTokenPair.refreshToken),
        csrfToken,
      },
    });
  } catch (error) {
    if (error instanceof SignInRefusedError) {
      return res.status(error.refusal.status).json(error.refusal.body);
    }
    logger.error('[authController.refreshToken] Error refreshing token:', maskEmailsInError(error));
    if (AppError.isAppError(error)) {
      return next(error);
    }
    // Equoria-eqpyu: never 400, 401 or 403 — the browser signs the player out on
    // those. A fault here is the server's, and the same request may be repeated.
    next(
      new AppError(
        'The server could not renew your sign-in just now, please retry in a moment.',
        503,
      ),
    );
  }
};
// ─────────────────────────────────────────────────────────────────────────
// Equoria-vhv3i: getProfile + updateProfile + updateUserPreferences moved
// to profileController.mjs. Re-exported here so existing routes
// (authenticatedAuthRoutes) and tests that import { getProfile,
// updateProfile, updateUserPreferences } from this module keep working
// unchanged.
// ─────────────────────────────────────────────────────────────────────────
export { getProfile, updateProfile, updateUserPreferences } from './profileController.mjs';
export {
  verifyPlayerLoginCode,
  updatePlayerLoginCodeSetting,
} from './playerLoginCodeController.mjs';

export const logout = async (req, res, next) => {
  try {
    // Clear httpOnly cookies
    // Using centralized clear cookie options for consistency. Equoria-5mp0l:
    // before the session ends, because errorHandler answers on this same
    // response, so this browser is signed out even when ending it fails.
    res.clearCookie('accessToken', clearCookieOptions.accessToken);
    res.clearCookie('refreshToken', clearCookieOptions.refreshToken);
    // Equoria-uxh1l: also clear the CSRF cookie on session end. Uses the guarded
    // clear options so a `__Host-csrf` cookie is deleted with no Domain / Path=/.
    res.clearCookie(csrfCookieName, clearCsrfCookieOptions);

    // Equoria-wj4bc / Equoria-yrixa: end THIS session only — its refresh
    // family and, through authenticateToken's session check, its access
    // tokens. The player's other devices stay signed in.
    if (req.user && req.user.id) {
      await endSession(req.user.id, {
        accessFamilyId: req.user.familyId,
        presentedRefreshToken: req.cookies?.refreshToken,
      });
    }

    res.status(200).json({
      success: true,
      message: 'Logout successful',
    });
  } catch (error) {
    logger.error('[authController.logout] Error logging out user:', maskEmailsInError(error));
    if (AppError.isAppError(error)) {
      return next(error);
    }
    next(new AppError('Logout failed due to an unexpected error.', 500));
  }
};

// ─────────────────────────────────────────────────────────────────────────
// Equoria-vhv3i: password lifecycle endpoints moved to passwordController.mjs.
// changePassword, forgotPassword, and resetPassword are re-exported here so
// existing routes (authRoutes / authenticatedAuthRoutes) and tests that
// import { changePassword, forgotPassword, resetPassword } from this module
// keep working unchanged. The PASSWORD_RESET_TOKEN_TTL_MS constant and the
// hashPasswordResetToken helper also moved — they had no other consumers.
// ─────────────────────────────────────────────────────────────────────────
export { changePassword, forgotPassword, resetPassword } from './passwordController.mjs';

// Equoria-6p398.5 (Finding 5): staged recovery-address change.
// Equoria-6p398.11 (Finding 9): the session-gated status read the player-facing
// recovery-address surface needs.
export {
  requestEmailChangeController,
  confirmEmailChangeController,
  getEmailChangeStatusController,
} from './emailChangeController.mjs';

// ─────────────────────────────────────────────────────────────────────────
// Equoria-vhv3i: email-verification endpoints moved to
// emailVerificationController.mjs. verifyEmail, resendVerification, and
// getVerificationStatus are re-exported here so existing routes
// (authRoutes / authenticatedAuthRoutes) and tests keep working unchanged.
// ─────────────────────────────────────────────────────────────────────────
export {
  verifyEmail,
  resendVerification,
  getVerificationStatus,
} from './emailVerificationController.mjs';

// ─────────────────────────────────────────────────────────────────────────
// Equoria-vhv3i: onboarding endpoints moved to onboardingController.mjs.
// completeOnboarding and advanceOnboarding are re-exported here so existing
// routes (authenticatedAuthRoutes) and tests keep working unchanged.
// The starter-stat roll now lives in generateStoreStats (backend/modules/horses/services/horseStarterStats.mjs;
// one ten-stat generator for every starter and Horse Trader horse).
// ─────────────────────────────────────────────────────────────────────────
export { completeOnboarding, advanceOnboarding, markWelcomeSeen } from './onboardingController.mjs';
