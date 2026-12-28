/**
 * The Club Prestige endpoints (Equoria-1zgbx.2). The rules are in services/clubPrestigePiece.mjs;
 * this file gives each outcome its status and words.
 */

import { gameQuarterBounds, gameTimeZone } from '../../../utils/gameTime.mjs';
import logger from '../../../utils/logger.mjs';
import {
  latestPrestigeMonths,
  makeClubPrestigePiece,
  pennantAlreadyMade,
  pennantJoinedLater,
  pennantMade,
  pennantNotMember,
  pennantNotNamed,
  pennantWindowClosed,
  prestigeOfPlayer,
} from '../services/clubPrestigePiece.mjs';
import { positiveIdFrom } from '../validators/addressId.mjs';

const maxClubsAsked = 100;

const monthInWords = new Intl.DateTimeFormat('en-US', { timeZone: gameTimeZone, month: 'long' });
/** The last month of a quarter, "March". */
const lastMonthOf = quarter => monthInWords.format(gameQuarterBounds(quarter).end.getTime() - 1);

const answers = Object.freeze({
  [pennantMade]: [201, () => 'Your pennant is made.'],
  [pennantAlreadyMade]: [200, ({ pennant }) => `You have made your pennant for ${pennant.months}.`],
  [pennantNotMember]: [403, () => 'You are not a member of this club.'],
  [pennantNotNamed]: [404, () => 'This club has no such pennant to make.'],
  [pennantWindowClosed]: [409, () => 'The time to make this pennant has passed.'],
  [pennantJoinedLater]: [
    403,
    ({ quarter }) =>
      `These pennants are for members who were here when ${lastMonthOf(quarter)} ended.`,
  ],
});

/** POST /api/clubs/:id/prestige-piece  Body: { prestigeQuarterId }, an id GET /prestige gave. */
export async function makePrestigePiece(req, res) {
  const clubId = positiveIdFrom(req.params.id);
  if (!clubId) {
    return res.status(400).json({ success: false, message: 'Invalid club ID' });
  }
  try {
    const result = await makeClubPrestigePiece({
      clubId,
      userId: req.user.id,
      prestigeQuarterId: req.body.prestigeQuarterId,
    });
    const [status, words] = answers[result.outcome];
    const { pennant } = result;
    return res.status(status).json({
      success: Boolean(pennant),
      message: words(result),
      ...(pennant ? { data: { pennant } } : {}),
    });
  } catch (error) {
    if (error?.status === 503) {
      return res.status(503).json({ success: false, message: error.message });
    }
    logger.error(`[clubPrestigeController.makePrestigePiece] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to make the pennant' });
  }
}

/** GET /api/clubs/prestige: the Prestige quarters of the player's own clubs. */
export async function getMyClubPrestige(req, res) {
  try {
    const prestige = await prestigeOfPlayer(req.user.id);
    return res.json({ success: true, data: { prestige } });
  } catch (error) {
    logger.error(`[clubPrestigeController.getMyClubPrestige] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to fetch Prestige Clubs' });
  }
}

/** The clubs named in `?clubIds=1,2,3`, or null unless it is 1 to 100 ids. */
function clubIdsFrom(raw) {
  // The longest list is 100 ids of 10 digits; a longer text is not worth splitting.
  if (typeof raw !== 'string' || raw.length > maxClubsAsked * 11) {
    return null;
  }
  const ids = raw.split(',').map(positiveIdFrom);
  return ids.length <= maxClubsAsked && !ids.includes(null) ? ids : null;
}

/** GET /api/clubs/prestige/named?clubIds=1,2,3: which of them are named, and for which months. */
export async function getNamedClubs(req, res) {
  const clubIds = clubIdsFrom(req.query.clubIds);
  if (!clubIds) {
    return res
      .status(400)
      .json({ success: false, message: `Ask about 1 to ${maxClubsAsked} clubs at a time.` });
  }
  try {
    const named = await latestPrestigeMonths(clubIds);
    return res.json({ success: true, data: { named } });
  } catch (error) {
    logger.error(`[clubPrestigeController.getNamedClubs] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to fetch Prestige Clubs' });
  }
}
