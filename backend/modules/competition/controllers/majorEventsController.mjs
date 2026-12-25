/**
 * GET /api/v1/competition/major-events (Equoria-3siaj.6): the Arena's program of Qualifiers,
 * Championships and Invitationals for the signed-in player. Owner from req.user.id only.
 */

import logger from '../../../utils/logger.mjs';
import { getMajorEvents } from '../services/majorEventsView.mjs';

export async function listMajorEvents(req, res) {
  try {
    const data = await getMajorEvents({ userId: req.user.id });
    return res.json({ success: true, data });
  } catch (error) {
    logger.error(`[competitionRoutes.GET /major-events] Error: ${error.message}`);
    return res.status(500).json({
      success: false,
      code: 'internalError',
      message: 'Failed to load the Qualifiers and Championships',
    });
  }
}
