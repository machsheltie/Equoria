/** A player's own Premium (Equoria-hoawb.3). The player is the verified token subject. */

import { readOwnPremium } from '../services/premiumMembershipService.mjs';

export async function getOwnPremium(req, res, next) {
  try {
    const data = await readOwnPremium(req.user.id);
    return res.status(200).json({ success: true, message: 'Premium retrieved', data });
  } catch (error) {
    return next(error);
  }
}
