/** Controllers for the optional player email sign-in code flow. */

import logger from '../../../utils/logger.mjs';
import { AppError, ValidationError } from '../../../errors/index.mjs';
import { noteAuditedPlayer } from '../../../middleware/auditedPlayer.mjs';
import { resetAuthRateLimit } from '../../../middleware/authRateLimiter.mjs';
import { issueCsrfToken } from '../../../middleware/csrf.mjs';
import { cookieOptions } from '../../../utils/cookieConfig.mjs';
import { SignInRefusedError, recordLoginSighting, refuseSignIn } from '../../staff/index.mjs';
import {
  PlayerLoginCodeError,
  checkPlayerLoginCode,
  findPlayerLoginChallenge,
  setPlayerLoginCodeEnabled,
} from '../services/playerLoginCodeService.mjs';
import { finishCodeSignIn } from '../services/signInSession.mjs';
import { emailCheckAnswer } from '../rules/emailCheck.mjs';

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
    ...emailCheckAnswer(),
    emailLoginCodeEnabled: user.emailLoginCodeEnabled === true,
    completedOnboarding: settings.completedOnboarding === true,
    onboardingStep: typeof settings.onboardingStep === 'number' ? settings.onboardingStep : 0,
  };
}

export async function verifyPlayerLoginCode(req, res, next) {
  try {
    const { challengeToken, code } = req.body ?? {};
    const challenge = await findPlayerLoginChallenge(challengeToken);
    noteAuditedPlayer(req, challenge.userId);
    // The password step checked these minutes ago, perhaps in another browser:
    // a ban or freeze since then refuses the sign-in here exactly as it does there.
    if (await refuseSignIn(req, res, { userId: challenge.userId })) {
      return undefined;
    }
    const proof = await checkPlayerLoginCode(challenge, code);
    const { account: user, ...tokenPair } = await finishCodeSignIn(req, res, proof);
    await recordLoginSighting(req, res, user.id);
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
    if (error instanceof SignInRefusedError) {
      return res.status(error.refusal.status).json(error.refusal.body);
    }
    if (error instanceof PlayerLoginCodeError) {
      return res
        .status(error.statusCode)
        .json({ success: false, code: error.reason, message: error.message });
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
