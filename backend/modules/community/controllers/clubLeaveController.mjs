/**
 * Club leave controller (Equoria-x7ty9). Re-exported by clubController.mjs.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import {
  leaveMembership,
  membershipIsPresident,
  membershipMissing,
} from '../services/clubLeadership.mjs';
import { positiveIdFrom } from '../validators/addressId.mjs';

/** DELETE /api/clubs/:id/leave */
export async function leaveClub(req, res) {
  const clubId = positiveIdFrom(req.params.id);
  const userId = req.user.id;
  if (!clubId || clubId <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid club ID' });
  }
  try {
    const membership = await prisma.clubMembership.findUnique({
      where: { clubIdUserId: { clubId, userId } },
    });
    if (!membership) {
      return res.status(404).json({ success: false, message: 'Not a member' });
    }
    if (membership.role === 'president') {
      return res
        .status(400)
        .json({ success: false, message: 'President cannot leave — transfer leadership first' });
    }
    // Equoria-x7ty9: the role above is only a fast path; it is re-checked under
    // the membership row lock inside the leave transaction.
    const outcome = await leaveMembership({ clubId, userId });
    if (outcome === membershipMissing) {
      return res.status(404).json({ success: false, message: 'Not a member' });
    }
    if (outcome === membershipIsPresident) {
      return res.status(409).json({
        success: false,
        message:
          'You were just made president of this club, so you cannot leave it. Hand leadership to another member first.',
      });
    }
    return res.json({ success: true });
  } catch (error) {
    if (error?.status === 503) {
      return res.status(503).json({ success: false, message: error.message });
    }
    logger.error(`[clubController.leaveClub] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to leave club' });
  }
}
