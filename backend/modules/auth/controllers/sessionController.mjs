/**
 * sessionController.mjs (Equoria-8lbew — extracted from authController.mjs)
 *
 * The session of a player who is already signed in: renewing it and ending it.
 * Opening one (register, login) stays in authController.mjs.
 */
import { AppError } from '../../../errors/index.mjs';
import logger from '../../../utils/logger.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { noteAuditedPlayer } from '../../../middleware/auditedPlayer.mjs';
import { SignInRefusedError, accountStanding, standingRefusal } from '../../staff/index.mjs';
import { rotateRefreshToken } from '../../../utils/tokenRotationService.mjs';
import { endSession } from '../../../utils/sessionFamilies.mjs';
import { maskEmailsInError } from '../../../utils/emailIdentityPolicy.mjs';
import { cookieOptions, clearCookieOptions } from '../../../utils/cookieConfig.mjs';
import {
  issueCsrfToken,
  csrfCookieName,
  clearCsrfCookieOptions,
} from '../../../middleware/csrf.mjs';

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
