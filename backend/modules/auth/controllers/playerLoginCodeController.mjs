/** Controllers for the optional player email sign-in code flow. */

import logger from '../../../utils/logger.mjs';
import { AppError, ValidationError } from '../../../errors/index.mjs';
import { resetAuthRateLimit } from '../../../middleware/authRateLimiter.mjs';
import { issueCsrfToken } from '../../../middleware/csrf.mjs';
import { cookieOptions } from '../../../utils/cookieConfig.mjs';
import { startSession } from '../../../utils/sessionFamilies.mjs';
import {
  PlayerLoginCodeError,
  requestPlayerLoginCode,
  setPlayerLoginCodeEnabled,
  verifyPlayerLoginCode as verifyCode,
} from '../services/playerLoginCodeService.mjs';

function publicLoginUser(user) {
  const settings = typeof user.settings === 'object' && user.settings !== null ? user.settings : {};
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    money: user.money,
    level: user.level,
    xp: user.xp,
    role: user.role,
    emailVerified: user.emailVerified === true,
    emailLoginCodeEnabled: user.emailLoginCodeEnabled === true,
    completedOnboarding: settings.completedOnboarding === true,
    onboardingStep: typeof settings.onboardingStep === 'number' ? settings.onboardingStep : 0,
  };
}

export async function requestPlayerLoginCodeController(userId) {
  return requestPlayerLoginCode(userId);
}

export async function verifyPlayerLoginCode(req, res, next) {
  try {
    const { challengeToken, code } = req.body ?? {};
    const user = await verifyCode(challengeToken, code);
    const tokenPair = await startSession(user.id, user.role, {
      presentedRefreshToken: req.cookies?.refreshToken,
    });
    res.cookie('accessToken', tokenPair.accessToken, cookieOptions.accessToken);
    res.cookie('refreshToken', tokenPair.refreshToken, cookieOptions.refreshToken);
    const csrfToken = issueCsrfToken(req, res, { userId: user.id });
    resetAuthRateLimit(req.ip || req.connection?.remoteAddress || null);
    return res.status(200).json({
      success: true,
      message: 'Login successful',
      data: { user: publicLoginUser(user), csrfToken },
    });
  } catch (error) {
    if (error instanceof PlayerLoginCodeError || error?.reason === 'codeInvalid') {
      return res.status(400).json({ success: false, message: error.message });
    }
    logger.error('[playerLoginCodeController.verify] Error verifying sign-in code:', error);
    return next(error);
  }
}

export async function updatePlayerLoginCodeSetting(req, res, next) {
  try {
    if (typeof req.body?.enabled !== 'boolean') {
      throw new ValidationError('enabled must be a boolean');
    }
    const enabled = await setPlayerLoginCodeEnabled(req.user.id, req.body.enabled);
    return res.status(200).json({ success: true, data: { emailLoginCodeEnabled: enabled } });
  } catch (error) {
    if (AppError.isAppError(error) || error instanceof ValidationError) {
      return next(error);
    }
    logger.error('[playerLoginCodeController.update] Error updating sign-in code setting:', error);
    return next(new AppError('Unable to update email sign-in codes.', 500));
  }
}
