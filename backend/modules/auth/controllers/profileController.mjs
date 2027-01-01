/**
 * profileController.mjs (Equoria-vhv3i — extracted from authController.mjs)
 *
 * Three user-profile endpoints:
 *
 *   GET   /api/v1/auth/profile                authenticated
 *   PUT   /api/v1/auth/profile                authenticated (notifications/display + identity)
 *   PATCH /api/v1/auth/profile/preferences    authenticated (Story 21S-5)
 *
 * Notable behaviors preserved (do NOT regress when editing):
 *   - getProfile sets `Cache-Control: no-store`. Auth state (onboarding,
 *     balance, role) must NEVER be served from browser HTTP cache — a
 *     stale cached response causes OnboardingGuard to redirect
 *     incorrectly on full-page navigations.
 *   - updateProfile merges notifications/display INTO existing
 *     settings JSON without clobbering server-owned keys (onboarding,
 *     milestones, inventory, economy).
 *   - updateUserPreferences gates keys by allowedPreferenceKeys (from
 *     the auth-constants module). Unknown keys → 400; non-boolean
 *     values → 400. Merge happens inside a prisma.$transaction for
 *     read-modify-write atomicity (CodeRabbit Major 2026-04-20).
 *   - Duplicate-conflict messages use the canonical phrasing the
 *     frontend isDuplicate check listens for ("already exists" /
 *     "already in use" / "taken"). 409 Conflict status.
 */

import { AppError, ValidationError } from '../../../errors/index.mjs';
import logger from '../../../utils/logger.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { updateUserSettingsPaths } from '../../../utils/userSettingsPaths.mjs';
import { allowedPreferenceKeys } from '../constants/authConstants.mjs';
import {
  normalizeStableName,
  stableNameLength,
  stableNameMaxLength,
  stableNameMinLength,
  stableNameRawMaxLength,
} from '../validators/stableName.mjs';
import { emailCheckAnswer } from '../rules/emailCheck.mjs';
import { isChampionshipSceneWaiting } from '../../competition/index.mjs';
import { isAvatarRoomOpen, readBio, storedBio, toPublicCrest } from '../../users/index.mjs';
import { assertNoDirectEmailWrite } from '../../../utils/emailIdentityPolicy.mjs';
import { readStoredText } from '../../../constants/storedText.mjs';

/**
 * Equoria-pnd1z (control-char hardening): bio is free text persisted in User.settings JSONB.
 * Control and zero-width characters are dropped first (keeps TAB/LF/CR): a raw NUL is illegal in
 * Postgres text/jsonb and would 500 the write; zero-width space / BOM are invisible-injection noise.
 * How it is then stored and read back is modules/users/rules/bioText.mjs (Equoria-usyx5).
 */
const stripControlChars = raw =>
  String(raw)
    .split('')
    .filter(ch => {
      const c = ch.charCodeAt(0);
      if (c === 0x09 || c === 0x0a || c === 0x0d) {
        return true;
      } // keep TAB/LF/CR
      if (c < 0x20) {
        return false;
      } // other C0 controls (incl. NUL)
      if (c >= 0x7f && c <= 0x9f) {
        return false;
      } // DEL + C1 controls
      if (c === 0x200b || c === 0xfeff) {
        return false;
      } // zero-width space, BOM
      return true;
    })
    .join('');

/**
 * Hard cap on the serialized size of the display and notification settings
 * (Equoria-bddjw unbounded-blob guard). The real surface is a handful of
 * toggles, well under 1 KB. The cap moved here from the removed duplicate door
 * PUT /users/:id (Equoria-xfzxz) with its test.
 *
 * It holds twice: for what one request sends, and (Equoria-7ffwn) for the
 * STORED settings after the request merges into them. Each request merges new
 * keys into the stored objects, so a cap on the request alone let repeated
 * small requests grow the stored settings without limit.
 */
const maxProfileSettingsBytes = 4096;

const settingsTooLargeMessage = `Display and notification settings are too large (max ${maxProfileSettingsBytes} bytes)`;

/** Serialized size of the display and notification settings, as the cap measures it. */
const profileSettingsBytes = (notifications, display) =>
  Buffer.byteLength(JSON.stringify({ notifications, display }), 'utf8');

/**
 * The stable's own name (Equoria-kgush, owner ruling 2026-10-28 q250): stored in
 * User.settings JSONB beside bio, never in User.username. Null until the player
 * names her stable.
 */
const readStableName = settings =>
  typeof settings.stableName === 'string' && settings.stableName.length > 0
    ? settings.stableName
    : null;

/**
 * Get current user profile.
 */
export const getProfile = async (req, res, next) => {
  try {
    if (!req.user || !req.user.id) {
      throw new AppError('Authentication error, user not found in request', 401);
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true,
        username: true,
        email: true,
        firstName: true,
        lastName: true,
        money: true,
        level: true,
        xp: true,
        role: true,
        emailVerified: true,
        emailLoginCodeEnabled: true,
        createdAt: true,
        updatedAt: true,
        settings: true,
        avatar: true,
        stableCrest: true,
      },
    });

    if (!user) {
      throw new AppError('User not found', 404);
    }

    // Extract completedOnboarding, onboardingStep, milestones, notifications, display from settings
    const settings =
      typeof user.settings === 'object' && user.settings !== null ? user.settings : {};
    const completedOnboarding = settings.completedOnboarding === true;
    const onboardingStep =
      typeof settings.onboardingStep === 'number' ? settings.onboardingStep : 0;
    // Equoria-kd2dd: always a boolean, so the client can tell "not yet shown" (false)
    // from a payload that predates the flag (absent).
    const welcomeSeen = settings.welcomeSeen === true;
    const milestones = settings.milestones ?? {};
    const notifications =
      typeof settings.notifications === 'object' && settings.notifications !== null
        ? settings.notifications
        : null;
    const display =
      typeof settings.display === 'object' && settings.display !== null ? settings.display : null;
    // Equoria-pnd1z: bio lives in settings JSONB (the User table has no bio
    // column — that field belongs to Groom/Rider). Stored/read here alongside
    // notifications + display, matching the existing profile-data pattern.
    const bio = readBio(settings);
    const stableName = readStableName(settings);

    // Story 21S-5: flatten user preferences for the /settings page
    const preferences =
      typeof settings.preferences === 'object' && settings.preferences !== null
        ? settings.preferences
        : {};

    // Equoria-km1aw: only then does the page ask for the scenes.
    const championshipSceneWaiting = await isChampionshipSceneWaiting(user.id, user.settings);

    // Auth state changes (onboarding, balance, role) must never be served from
    // browser HTTP cache — a stale cached response causes OnboardingGuard to
    // redirect incorrectly on full-page navigations (e.g. page.goto('/bank')).
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      success: true,
      data: {
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          firstName: readStoredText(user.firstName),
          lastName: readStoredText(user.lastName),
          // Equoria-pnd1z: bio (from settings JSONB); '' default so the
          // controlled profile input binds cleanly.
          bio,
          stableName,
          money: user.money,
          level: user.level,
          xp: user.xp,
          role: user.role,
          // Equoria-voasj: the client sends an unconfirmed player to /verify-email.
          emailVerified: user.emailVerified === true,
          ...emailCheckAnswer(),
          emailLoginCodeEnabled: user.emailLoginCodeEnabled === true,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
          completedOnboarding,
          onboardingStep,
          welcomeSeen,
          championshipSceneWaiting,
          milestones,
          notifications,
          display,
          preferences,
          // Equoria-e31ko.1 (R-02): her own saved avatar, stored document as-is (the
          // same read as GET /avatar), so the medallion needs no second call. Only
          // the signed-in player about herself; another player's view uses the
          // public projection, never this. null until she has saved one.
          avatar: user.avatar ?? null,
          // Equoria-gjkrh: so no page asks for the catalog to learn the room is shut.
          avatarRoomOpen: isAvatarRoomOpen(),
          // Equoria-e31ko.2 (CR-02): her own crest, the same public projection as
          // GET /crest (allow-listed keys: the seven opaque catalog option ids, plus
          // label and render data only for retired parts); null until she has one or
          // when the stored version is not one this server knows.
          crest: toPublicCrest(user.stableCrest),
        },
      },
    });
  } catch (error) {
    logger.error('[profileController.getProfile] Error retrieving profile:', error);
    if (AppError.isAppError(error)) {
      return next(error);
    }
    next(new AppError('Failed to retrieve profile due to an unexpected error.', 500));
  }
};

/**
 * Update user profile (identity fields + notifications/display preferences).
 */
export const updateProfile = async (req, res, next) => {
  try {
    const { username, email, bio, stableName, notifications, display } = req.body;
    // Equoria-h67fe: the route has already checked and escaped these two.
    const { firstName, lastName } = req.body;

    const hasPreferenceUpdate =
      (notifications !== undefined && notifications !== null) ||
      (display !== undefined && display !== null);
    // Equoria-pnd1z: bio is an editable identity field. `undefined` means "not
    // submitted" (leave unchanged); an empty string is a legitimate clear.
    const hasBioUpdate = bio !== undefined;
    // Equoria-kgush: the stable name is its own field; it never touches username.
    const hasStableNameUpdate = stableName !== undefined;

    const hasNameUpdate = firstName !== undefined || lastName !== undefined;

    // Validate input
    if (
      !username &&
      !email &&
      !hasNameUpdate &&
      !hasPreferenceUpdate &&
      !hasBioUpdate &&
      !hasStableNameUpdate
    ) {
      throw new ValidationError('At least one field is required');
    }

    let cleanStableName = null;
    if (hasStableNameUpdate) {
      if (typeof stableName !== 'string') {
        throw new ValidationError('stableName must be a string');
      }
      // Refuse oversize raw input before any cleaning (see stableNameRawMaxLength).
      if (stableName.length > stableNameRawMaxLength) {
        throw new ValidationError(
          `Stable name must be between ${stableNameMinLength} and ${stableNameMaxLength} characters`,
        );
      }
      // Equoria-e31ko.2 (CR-16): one normalizer, then one code-point length check.
      cleanStableName = normalizeStableName(stableName);
      const stableNameCount = stableNameLength(cleanStableName);
      if (stableNameCount < stableNameMinLength || stableNameCount > stableNameMaxLength) {
        throw new ValidationError(
          `Stable name must be between ${stableNameMinLength} and ${stableNameMaxLength} characters`,
        );
      }
    }

    // Equoria-pnd1z: server-authoritative bio validation. The length is checked by
    // the route, on what the player typed (Equoria-usyx5).
    let typedBio = '';
    if (hasBioUpdate) {
      if (typeof bio !== 'string') {
        throw new ValidationError('bio must be a string');
      }
      typedBio = stripControlChars(bio).trim();
    }

    // Finding 5 (Equoria-6p398.5): the recovery identity is read FIRST and the
    // shared policy is applied BEFORE any write is planned. `User.email` is the
    // account-recovery address — a session plus a CSRF token is not authority
    // to move it (the audit's reproduction changed it and kept
    // emailVerified/emailVerifiedAt). A same-address request is a no-op and
    // must not disturb verification; a different address is refused here and
    // routed to the staged request/confirm flow.
    const currentUser = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { email: true },
    });
    if (!currentUser) {
      throw new AppError('User not found', 404);
    }
    assertNoDirectEmailWrite({ requestedEmail: email, currentEmail: currentUser.email });

    // Check for an existing username (only if it is being changed). Email is no
    // longer writable here, so it is no longer part of this conflict probe.
    if (username) {
      const existingUser = await prisma.user.findFirst({
        where: {
          username,
          NOT: {
            id: req.user.id,
          },
        },
      });

      if (existingUser) {
        // Canonical phrasing so the frontend isDuplicate check
        // ("already exists" | "already in use" | "taken") fires reliably.
        throw new AppError('User with this username already exists', 409);
      }
    }

    // Validate preference payloads: must be plain objects of primitives
    const isPlainPrefs = value => {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return false;
      }
      return Object.values(value).every(
        v => typeof v === 'boolean' || typeof v === 'string' || typeof v === 'number',
      );
    };

    if (notifications !== undefined && notifications !== null && !isPlainPrefs(notifications)) {
      throw new ValidationError('notifications must be an object of primitive values');
    }
    if (display !== undefined && display !== null && !isPlainPrefs(display)) {
      throw new ValidationError('display must be an object of primitive values');
    }
    if (
      hasPreferenceUpdate &&
      profileSettingsBytes(notifications, display) > maxProfileSettingsBytes
    ) {
      throw new ValidationError(settingsTooLargeMessage);
    }

    // Merge preferences + bio into existing settings JSON without clobbering
    // onboarding state. bio lives in settings JSONB (the User table has no bio
    // column), alongside notifications + display (Equoria-pnd1z).
    //
    // Finding 1 (Equoria-6p398.1): the settings write holds ONLY the keys this
    // route owns, and they are written by PATH (jsonb_set). The prior form read
    // the whole settings document and wrote the whole document back, so a
    // POST /bank/claim that committed in between had its `lastWeeklyClaimDate`
    // marker erased — letting the player claim the weekly 5,000 coins twice.
    //
    // Equoria-6p398.15: notifications/display are MERGED inside the UPDATE
    // statement (`merge`), not from this request's earlier read, so two
    // concurrent changes to different fields of the same key both survive.
    const settingsSet = {};
    const settingsMerge = {};
    if (hasStableNameUpdate) {
      settingsSet.stableName = cleanStableName;
    }
    if (hasPreferenceUpdate || hasBioUpdate) {
      if (notifications !== undefined && notifications !== null) {
        settingsMerge.notifications = notifications;
      }
      if (display !== undefined && display !== null) {
        settingsMerge.display = display;
      }
      if (hasBioUpdate) {
        // Equoria-pnd1z: persist the ESCAPED bio, never the raw payload. '' clears it.
        Object.assign(settingsSet, storedBio(typedBio));
      }
    }
    const hasSettingsWrite =
      Object.keys(settingsSet).length > 0 || Object.keys(settingsMerge).length > 0;

    // Update user. The identity columns and the settings paths commit together.
    const updatedUser = await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        if (hasSettingsWrite) {
          const affected = await updateUserSettingsPaths(tx, req.user.id, {
            set: settingsSet,
            merge: settingsMerge,
          });
          if (affected !== 1) {
            throw new AppError('User not found', 404);
          }
        }
        // Equoria-7ffwn: the merge above added this request's keys to the stored
        // display and notification settings. Measure the merged result while
        // this transaction still holds the row's write lock, so a concurrent
        // merge is counted too; an oversized result rolls the whole write back.
        if (Object.keys(settingsMerge).length > 0) {
          const merged = await tx.user.findUnique({
            where: { id: req.user.id },
            select: { settings: true },
          });
          const stored =
            typeof merged?.settings === 'object' && merged.settings !== null ? merged.settings : {};
          if (
            profileSettingsBytes(stored.notifications, stored.display) > maxProfileSettingsBytes
          ) {
            throw new ValidationError(settingsTooLargeMessage);
          }
        }
        return tx.user.update({
          where: { id: req.user.id },
          data: {
            username: username || undefined,
            firstName,
            lastName,
            // Finding 5: `email` is deliberately absent. This route can never
            // write the recovery address — assertNoDirectEmailWrite above has
            // already refused a change and reduced a same-address request to a
            // no-op, so nothing here may touch email/emailVerified.
          },
          select: {
            id: true,
            username: true,
            email: true,
            firstName: true,
            lastName: true,
            createdAt: true,
            updatedAt: true,
            settings: true,
          },
        });
      }),
      { message: 'Profile service is busy right now, please retry in a moment.' },
    );

    const updatedSettings =
      typeof updatedUser.settings === 'object' && updatedUser.settings !== null
        ? updatedUser.settings
        : {};

    res.status(200).json({
      success: true,
      data: {
        user: {
          id: updatedUser.id,
          username: updatedUser.username,
          email: updatedUser.email,
          firstName: readStoredText(updatedUser.firstName),
          lastName: readStoredText(updatedUser.lastName),
          bio: readBio(updatedSettings),
          stableName: readStableName(updatedSettings),
          createdAt: updatedUser.createdAt,
          updatedAt: updatedUser.updatedAt,
          notifications: updatedSettings.notifications ?? null,
          display: updatedSettings.display ?? null,
        },
      },
    });
  } catch (error) {
    logger.error('[profileController.updateProfile] Error updating profile:', error);
    next(error);
  }
};

/**
 * PATCH /api/v1/auth/profile/preferences
 *
 * Merges the request body into the authenticated user's stored preferences.
 * Only whitelisted keys are accepted and each value must be boolean. Returns
 * the full merged preferences object so the client can update its cache
 * without re-fetching.
 *
 * Story 21S-5: closes the /settings persistence gap.
 */
export const updateUserPreferences = async (req, res, next) => {
  try {
    if (!req.user || !req.user.id) {
      throw new AppError('Authentication required', 401);
    }
    const body = req.body || {};
    const submittedKeys = Object.keys(body);

    if (submittedKeys.length === 0) {
      throw new AppError('At least one preference must be provided', 400);
    }

    // Whitelist validation — reject unknown keys
    const unknownKeys = submittedKeys.filter(k => !allowedPreferenceKeys.includes(k));
    if (unknownKeys.length > 0) {
      throw new AppError(`Unknown preference key(s): ${unknownKeys.join(', ')}`, 400);
    }

    // Type validation — every allowed key must be boolean
    for (const k of submittedKeys) {
      if (typeof body[k] !== 'boolean') {
        throw new AppError(`Preference '${k}' must be a boolean`, 400);
      }
    }

    // Merge into settings.preferences INSIDE the UPDATE statement
    // (Equoria-6p398.15). The earlier form read preferences, merged in JS and
    // wrote the whole key back, so two concurrent toggles of different
    // preferences lost one of them; READ COMMITTED does not prevent that.
    // Equoria-7x9po: a transient P2028 tx-timeout maps to a retryable 503; the
    // RetryableTransactionError is an AppError subclass, so the isAppError-gated
    // `next(error)` below forwards it unchanged to the central handler (503).
    const mergedPreferences = await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        // Finding 1 (Equoria-6p398.1): write ONLY the `preferences` path so a
        // concurrent bank claim's `lastWeeklyClaimDate` (and inventory,
        // materials, onboarding state) survive this preference toggle.
        const affected = await updateUserSettingsPaths(tx, req.user.id, {
          merge: { preferences: body },
        });
        if (affected !== 1) {
          throw new AppError('User not found', 404);
        }

        // The merged preferences as committed by this write (row still locked).
        const user = await tx.user.findUnique({
          where: { id: req.user.id },
          select: { settings: true },
        });
        const preferences = user?.settings?.preferences;
        return preferences !== null && typeof preferences === 'object' ? preferences : {};
      }),
      { message: 'Preferences service is busy right now, please retry in a moment.' },
    );

    return res.status(200).json({
      success: true,
      data: { preferences: mergedPreferences },
    });
  } catch (error) {
    logger.error(`[profileController.updateUserPreferences] Error: ${error.message}`);
    if (AppError.isAppError(error)) {
      return next(error);
    }
    return next(new AppError('Failed to update preferences.', 500));
  }
};
