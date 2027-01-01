/** The rider Hall of Fame's read (Equoria-75ypl.3). */

import { listRiderHallOfFame } from '../services/riderHallOfFameService.mjs';

/** GET /api/v1/riders/hall-of-fame */
export async function getRiderHallOfFameHandler(req, res, next) {
  try {
    const data = await listRiderHallOfFame();
    return res.json({ success: true, message: 'Rider Hall of Fame retrieved', data });
  } catch (error) {
    return next(error);
  }
}
