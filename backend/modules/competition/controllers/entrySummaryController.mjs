/**
 * GET /api/v1/competition/entry-summary (Equoria-r29zc): the signed-in player's own horses with
 * their open entries. Owner from req.user.id only.
 */

import logger from '../../../utils/logger.mjs';
import { getEntrySummary } from '../services/entrySummary.mjs';

export async function showEntrySummary(req, res) {
  try {
    const data = await getEntrySummary({ userId: req.user.id });
    return res.json({ success: true, data });
  } catch (error) {
    logger.error(`[competitionRoutes.GET /entry-summary] Error: ${error.message}`);
    return res.status(500).json({
      success: false,
      code: 'internalError',
      message: "Failed to load your horses' entries",
    });
  }
}
