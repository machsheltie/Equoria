/**
 * The past President votes of a club (Equoria-wy2jn).
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { InvalidCursorError, readKeysetParams } from '../../../utils/paginationHelper.mjs';
import { listPresidentVoteResults } from '../services/clubVoteResults.mjs';
import { positiveIdFrom } from '../validators/addressId.mjs';

/** GET /api/clubs/:id/vote-results: members only. */
export async function getPresidentVoteResults(req, res) {
  const clubId = positiveIdFrom(req.params.id);
  const userId = req.user.id;
  if (!clubId || clubId <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid club ID' });
  }
  try {
    const membership = await prisma.clubMembership.findUnique({
      where: { clubIdUserId: { clubId, userId } },
      select: { id: true },
    });
    if (!membership) {
      return res.status(403).json({ success: false, message: 'Not a club member' });
    }
    const page = readKeysetParams(req.query, { def: 12, max: 100 });
    const data = await listPresidentVoteResults(clubId, page);
    return res.json({ success: true, data });
  } catch (error) {
    if (error instanceof InvalidCursorError) {
      return res.status(400).json({ success: false, message: error.message });
    }
    logger.error(`[clubVoteResultsController] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to fetch past votes' });
  }
}
