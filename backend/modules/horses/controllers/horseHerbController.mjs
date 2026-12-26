/**
 * The owner's herbs for one horse, and the Rosehip Treat (Equoria-t4ekc.3, .4). HTTP only: the
 * work is in horseHerbService.mjs. Giving an herb with a feeding is `POST /horses/:id/feed`.
 */

import logger from '../../../utils/logger.mjs';
import { giveRosehipTreat, herbsForHorse } from '../services/horseHerbService.mjs';

/** Refusals carry a status, their words and mostly a code; anything else is a fault of ours. */
function answerError(res, error, where, faultWords) {
  if (typeof error?.status === 'number') {
    const { status, message, code } = error;
    return res.status(status).json({ success: false, message, data: code ? { code } : null });
  }
  logger.error(`[horseHerbController.${where}] ${error.message}`);
  return res.status(500).json({ success: false, message: faultWords, data: null });
}

/** GET /horses/:id/herbs */
export async function getHorseHerbs(req, res) {
  try {
    const data = await herbsForHorse({ userId: req.user.id, horse: req.horse });
    return res.status(200).json({ success: true, message: 'Herbs and supplements', data });
  } catch (error) {
    return answerError(res, error, 'getHorseHerbs', 'Failed to load the herbs and supplements');
  }
}

/** POST /horses/:id/give-treat */
export async function giveTreat(req, res) {
  try {
    const { name, ...data } = await giveRosehipTreat({
      userId: req.user.id,
      horseId: req.horse.id,
    });
    return res
      .status(200)
      .json({ success: true, message: `${name} enjoyed the Rosehip Treat.`, data });
  } catch (error) {
    return answerError(res, error, 'giveTreat', 'Failed to give the treat');
  }
}
