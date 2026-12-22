/**
 * POST /api/v1/shows/club: a club's president or an officer creates a club show or
 * a club Parade (Equoria-3s28k; Q-DESK-487, 526, 800, 802).
 *
 * The officer sets the name, discipline, level and entry fee, and chooses a show or
 * a Parade. The prize is the club show's automatic one, paid from the club's
 * treasury (clubShowService.createClubShow); a prize or a host sent by the client is
 * ignored. There is no edit and no cancel route for a created show (Q-DESK-801).
 * Auth and CSRF are applied at authRouter level in app.mjs.
 */

import logger from '../../../utils/logger.mjs';
import { ClubShowRefusal, createClubShow } from './clubShowService.mjs';
import { toCreatedShow } from '../services/playerShowView.mjs';

const refusalStatus = {
  clubNotFound: 404,
  notClubOfficer: 403,
  invalidClubShow: 400,
  clubWeeklyShowLimitReached: 409,
  clubShowcaseNotYet: 409,
  clubChampionshipNotYet: 409,
  clubTreasuryShort: 409,
};

export async function createClubShowRoute(req, res) {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }
    const { clubId, name, discipline, level, entryFee, kind, showType, description } =
      req.body ?? {};
    if (!Number.isInteger(clubId) || clubId < 1) {
      return res
        .status(400)
        .json({ success: false, code: 'invalidClubShow', message: 'Choose a club' });
    }
    const show = await createClubShow({
      clubId,
      userId,
      name,
      discipline,
      level,
      entryFee,
      kind,
      showType,
      description,
    });
    return res.status(201).json({ success: true, data: { show: toCreatedShow(show) } });
  } catch (error) {
    if (error instanceof ClubShowRefusal) {
      return res
        .status(refusalStatus[error.code] ?? 400)
        .json({ success: false, code: error.code, message: error.message });
    }
    if (error?.status === 503) {
      return res.status(503).json({ success: false, code: 'serviceBusy', message: error.message });
    }
    if (error?.code === 'P2002') {
      return res.status(409).json({
        success: false,
        code: 'showNameTaken',
        message: 'A show with that name already exists',
      });
    }
    logger.error('clubShowController.createClubShowRoute error:', error);
    return res
      .status(500)
      .json({ success: false, code: 'internalError', message: 'Failed to create the club show' });
  }
}
