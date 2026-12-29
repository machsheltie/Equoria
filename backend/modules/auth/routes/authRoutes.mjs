/**
 * Public auth routes.
 *
 * Mounted on `publicRouter` in `app.mjs`. Every route here MUST be reachable
 * without a JWT (registration, login, password recovery, email verification,
 * CSRF token acquisition).
 *
 * Authenticated auth endpoints (profile, logout, change-password, onboarding,
 * preferences, etc.) live in `authenticatedAuthRoutes.mjs` and are mounted on
 * `authRouter` so they inherit the global authenticate + CSRF stack.
 */

import express from 'express';
import { body } from 'express-validator';
import { usernameMaxLength, usernameMinLength } from '../../../constants/profileTextLimits.mjs';
import {
  handleValidationErrors,
  sanitizeRequestData,
} from '../../../middleware/validationErrorHandler.mjs';
import { noteAuditedRoute } from '../../../middleware/auditedRoute.mjs';
import { authRateLimiter } from '../../../middleware/authRateLimiter.mjs';
import * as authController from '../controllers/authController.mjs';
import { getCsrfToken } from '../../../middleware/csrf.mjs';
import { strongPasswordChain } from '../validators/strongPasswordChain.mjs';
import { verifyPlayerLoginCode } from '../controllers/playerLoginCodeController.mjs';

const router = express.Router();

// GET /auth/csrf-token — public endpoint, issues the CSRF token + cookie pair.
router.get('/csrf-token', getCsrfToken);

// POST /auth/register
router.post(
  '/register',
  authRateLimiter,
  [
    body('email').isEmail().withMessage('Valid email is required').normalizeEmail().trim(),
    body('username')
      .isLength({ min: usernameMinLength, max: usernameMaxLength })
      .withMessage(
        `Username must be between ${usernameMinLength} and ${usernameMaxLength} characters`,
      )
      .matches(/^[a-zA-Z0-9_]+$/)
      .withMessage('Username can only contain letters, numbers, and underscores')
      .trim()
      .escape(),
    // Equoria-ie4wc: OWASP ASVS L1 — 12 char floor, 4 character classes.
    // Equoria-bvddn.5: this chain is shared with reset-password and
    // change-password via strongPasswordChain() so all three password-write
    // sites enforce the identical policy from one place.
    strongPasswordChain('password', 'Password'),
    body('firstName')
      .trim()
      .isLength({ min: 1, max: 50 })
      .withMessage('First name must be between 1 and 50 characters')
      .escape(),
    body('lastName')
      .trim()
      .isLength({ min: 1, max: 50 })
      .withMessage('Last name must be between 1 and 50 characters')
      .escape(),
    // COPPA age gate (Equoria-iqzn). DOB is mandatory and must be a real
    // date. The authoritative under-13 rejection lives in the controller
    // (server-side, fail-closed) — this validator only ensures the field is
    // present and parseable so the controller's age math has valid input.
    body('dateOfBirth')
      .notEmpty()
      .withMessage('Date of birth is required')
      .bail()
      .isISO8601()
      .withMessage('Date of birth must be a valid date (YYYY-MM-DD)'),
    handleValidationErrors,
    sanitizeRequestData,
  ],
  authController.register,
);

// POST /auth/login
router.post(
  '/login',
  authRateLimiter,
  [
    body('email').isEmail().withMessage('Valid email is required').normalizeEmail(),
    body('password').notEmpty().withMessage('Password is required'),
    handleValidationErrors,
  ],
  authController.login,
);

// POST /auth/login/verify-code — public because the password step intentionally
// opens no session. All invalid challenges share one response from the controller.
router.post('/login/verify-code', authRateLimiter, verifyPlayerLoginCode);

// POST /auth/refresh
router.post(
  '/refresh',
  authRateLimiter,
  [
    body('refreshToken').notEmpty().withMessage('Refresh token is required'),
    handleValidationErrors,
  ],
  authController.refreshToken,
);

// POST /auth/refresh-token — INTENTIONAL, KEPT (Equoria-kph0s).
// This is the canonical cookie-based refresh path the frontend actually
// calls (frontend/src/lib/api-client.ts uses /api/v1/auth/refresh-token, not
// /refresh). It is NOT a "legacy alias removed in 21R-AUTH-7": 21R-AUTH-7
// (Equoria-grt) removed only the unversioned /api/auth backward-compat MOUNT
// — every auth route, including this one, was kept under /api/v1/auth. The
// handler reads the refresh token from req.cookies.refreshToken (no body
// validator needed); the sibling /refresh above is the body-driven variant
// used by explicit-token callers/tests. Both target authController.refreshToken.
router.post('/refresh-token', authRateLimiter, authController.refreshToken);

// POST /auth/forgot-password
router.post(
  '/forgot-password',
  authRateLimiter,
  [
    body('email').isEmail().withMessage('Valid email is required').normalizeEmail().trim(),
    handleValidationErrors,
  ],
  authController.forgotPassword,
);

// POST /auth/reset-password
router.post(
  '/reset-password',
  authRateLimiter,
  [
    body('token').isLength({ min: 32 }).withMessage('Reset token is required').trim(),
    // Equoria-ie4wc: reset-password previously only required 3 character
    // classes and min length 8 — below OWASP ASVS L1 and inconsistent with
    // the register endpoint (which has required 4 classes for a while).
    // This commit aligns both newPassword and password fields with the
    // register policy: min length 12, 4 character classes (lower/upper/
    // digit/special). Existing 8-char passwords still log in (bcrypt
    // compare doesn't re-validate); users only hit this on reset.
    strongPasswordChain('newPassword', 'New password', { optional: true }),
    strongPasswordChain('password', 'Password', { optional: true }),
    // Equoria-zued2: BOTH `newPassword` and `password` were `optional()`
    // above and a request missing both fell through to the controller's
    // "Token and new password are required" check. That's correct
    // behavior but it's defense-in-one-place — any future refactor that
    // drops the controller-side check (or treats `password === undefined`
    // as the empty string) would silently turn this into a "reset with
    // no new password" bug. This bare body().custom() enforces at the
    // validator layer that at least one of the two keys is present, so
    // the controller's check becomes pure belt-and-suspenders rather than
    // the only line of defense.
    //
    // Why this shape instead of `oneOf([body('newPassword')..., body('password')...])`:
    // `oneOf` short-circuits the per-field error messages — a request with
    // a too-short `newPassword` would yield the generic alternative-failure
    // message ("Either newPassword or password must be provided") instead
    // of the actual length / complexity error. Keeping the two `optional()`
    // chains above means weak-password requests get the specific length /
    // complexity error they need, while this custom check ONLY fires for
    // the missing-both case the AC actually targets.
    //
    // The controller's `newPassword || password` fallback continues to
    // handle the two-spelling compatibility (some older clients send the
    // shorter `password` key).
    body().custom((_value, { req }) => {
      const np = req.body?.newPassword;
      const pw = req.body?.password;
      const hasNewPassword = typeof np === 'string' && np.length > 0;
      const hasPassword = typeof pw === 'string' && pw.length > 0;
      if (!hasNewPassword && !hasPassword) {
        throw new Error('Either newPassword or password must be provided');
      }
      return true;
    }),
    handleValidationErrors,
  ],
  authController.resetPassword,
);

// GET /auth/verify-email
router.get('/verify-email', noteAuditedRoute, authController.verifyEmail);

// GET /auth/email-change/confirm (Equoria-6p398.5, Finding 5)
// Public for the same reason /verify-email is: the link is opened from the
// mailbox of the REPLACEMENT address, often in a different browser. All
// authority lives in the token — one-time, expiring, purpose-tagged, and bound
// to one account and one exact normalized destination.
router.get('/email-change/confirm', noteAuditedRoute, authController.confirmEmailChangeController);

export default router;
