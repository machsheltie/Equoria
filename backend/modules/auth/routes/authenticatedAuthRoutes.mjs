/**
 * Authenticated auth routes.
 *
 * Mounted on `authRouter` in `app.mjs`, which applies `authenticateToken` +
 * `csrfProtection` globally. Every route here is a state-changing or
 * identity-scoped operation that MUST traverse both auth and CSRF.
 *
 * Do NOT mount this router on `publicRouter`. Do NOT add `authenticateToken`
 * per-route here; `authRouter` already enforces it.
 */

import express from 'express';
import { body } from 'express-validator';
import {
  bioMaxLength,
  usernameMaxLength,
  usernameMinLength,
} from '../../../constants/profileTextLimits.mjs';
import {
  handleValidationErrors,
  sanitizeRequestData,
} from '../../../middleware/validationErrorHandler.mjs';
import { authRateLimiter } from '../../../middleware/authRateLimiter.mjs';
import { profileRateLimiter } from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import { allowOnlyBodyFields } from '../../../middleware/bodyFieldAllowList.mjs';
import * as authController from '../controllers/authController.mjs';
import { updatePlayerLoginCodeSetting } from '../controllers/playerLoginCodeController.mjs';
import { strongPasswordChain } from '../validators/strongPasswordChain.mjs';

const router = express.Router();

// GET /auth/profile, /auth/me
router.get('/profile', profileRateLimiter, authController.getProfile);
router.get('/me', profileRateLimiter, authController.getProfile);

// PUT /auth/profile
router.put(
  '/profile',
  profileRateLimiter,
  [
    // isString comes first: trim would turn an object into text.
    body('firstName')
      .optional()
      .isString()
      .withMessage('First name must be between 1 and 50 characters')
      .trim()
      .isLength({ min: 1, max: 50 })
      .withMessage('First name must be between 1 and 50 characters')
      .escape(),
    // isString comes first: trim would turn an object into text.
    body('lastName')
      .optional()
      .isString()
      .withMessage('Last name must be between 1 and 50 characters')
      .trim()
      .isLength({ min: 1, max: 50 })
      .withMessage('Last name must be between 1 and 50 characters')
      .escape(),
    body('username')
      .optional()
      .isLength({ min: usernameMinLength, max: usernameMaxLength })
      .withMessage(
        `Username must be between ${usernameMinLength} and ${usernameMaxLength} characters`,
      )
      .matches(/^[a-zA-Z0-9_]+$/)
      .withMessage('Username can only contain letters, numbers, and underscores')
      .trim()
      .escape(),
    // Equoria-usyx5: counted as typed. It is escaped where it is stored
    // (modules/users/rules/bioText.mjs), after the checks.
    body('bio')
      .optional()
      .trim()
      .isLength({ max: bioMaxLength })
      .withMessage(`Bio must be ${bioMaxLength} characters or less`),
    // Equoria-kgush (owner ruling 2026-10-28, q250): the stable's own name,
    // separate from the username. Not escaped: it is kept as typed (Q-DESK-1265 A).
    // Equoria-e31ko.2 (CR-16): no trim and no length rule here. The controller normalizes
    // (normalizeStableName) and then checks 3 to 40 Unicode code points once.
    body('stableName').optional().isString().withMessage('Stable name must be text'),
    // Equoria-xfzxz: sanitizeRequestData keeps only the fields named in this
    // chain whenever any named field is sent. email, display and notifications
    // were unnamed, so a request that also carried a bio or username dropped
    // them silently: a changed email bundled with a bio answered 200 instead of
    // the 403 the controller's recovery-address policy gives, and display or
    // notification settings sent with a bio never saved. Naming them (no
    // transform; the controller validates them) lets the controller see the
    // whole request. This is the contract PUT /users/:id held before owner
    // ruling Q-DESK-511 A removed that duplicate door.
    body('email').optional(),
    body('display').optional(),
    body('notifications').optional(),
    handleValidationErrors,
    sanitizeRequestData,
  ],
  authController.updateProfile,
);

// POST /auth/logout
router.post('/logout', authController.logout);

// POST /auth/change-password
router.post(
  '/change-password',
  authRateLimiter,
  [
    body('oldPassword').notEmpty().withMessage('Current password is required'),
    // Equoria-bvddn.5: previously 8 chars / 3 classes / no max here, while
    // register and reset-password required 12 chars / 4 classes — a player
    // could downgrade below the ASVS L1 floor via change-password. Reuses
    // the exact register/reset chain instead of a third, weaker copy.
    strongPasswordChain('newPassword', 'New password'),
    handleValidationErrors,
  ],
  authController.changePassword,
);

// POST /auth/resend-verification
router.post('/resend-verification', authController.resendVerification);

// ── Recovery-address change (Equoria-6p398.5, Finding 5) ───────────────────
// The email address IS the account-recovery identity, so this route is gated on
// FRESH authentication (the current password) on top of the session + CSRF
// this router already enforces.
// It only STAGES the replacement; the confirmation link mailed to the new
// address commits it (GET /auth/email-change/confirm, in authRoutes.mjs).
// The email validator chain matches POST /auth/register exactly so a staged
// address is normalized the same way a signup address is.
router.post(
  '/email-change/request',
  authRateLimiter,
  [
    body('email').isEmail().withMessage('Valid email is required').normalizeEmail().trim(),
    body('password').notEmpty().withMessage('Your current password is required'),
    handleValidationErrors,
  ],
  authController.requestEmailChangeController,
);

// GET /auth/email-change/status — read-only companion to the route above
// (Equoria-6p398.11, Finding 9). The player-facing surface needs to know
// whether a replacement is already staged. Session + CSRF-free because it is a GET that
// changes nothing; authorization comes from `authenticateToken` on the router.
router.get('/email-change/status', authController.getEmailChangeStatusController);

// GET /auth/verification-status
router.get('/verification-status', authController.getVerificationStatus);

// POST /auth/complete-onboarding
router.post('/complete-onboarding', profileRateLimiter, authController.completeOnboarding);

// POST /auth/welcome-seen (Equoria-kd2dd): the one-time welcome note has been shown.
router.post('/welcome-seen', profileRateLimiter, authController.markWelcomeSeen);

// POST /auth/advance-onboarding
// Equoria-gu8jk: the body is allow-listed to the wizard's { horseName, breedId,
// gender } (the tour's own advances send {}). Any other field — a protected
// trait field such as `temperament` included — is refused with 400 (owner
// ruling 2026-10-20: players never write traits).
router.post(
  '/advance-onboarding',
  profileRateLimiter,
  allowOnlyBodyFields(['horseName', 'breedId', 'gender']),
  authController.advanceOnboarding,
);

// PATCH /auth/profile/preferences
router.patch('/profile/preferences', profileRateLimiter, authController.updateUserPreferences);

// PATCH /auth/security/email-login-code — authenticated + CSRF through the
// router mount; only the explicit boolean field is accepted.
router.patch(
  '/security/email-login-code',
  profileRateLimiter,
  allowOnlyBodyFields(['enabled']),
  body('enabled').custom(value => {
    if (typeof value !== 'boolean') {
      throw new Error('enabled must be a boolean');
    }
    return true;
  }),
  handleValidationErrors,
  sanitizeRequestData,
  updatePlayerLoginCodeSetting,
);

export default router;
