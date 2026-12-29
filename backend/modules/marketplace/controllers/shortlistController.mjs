/**
 * The player's shortlist of horses (Equoria-aqxv4.3, Q-DESK-1251 A):
 *
 *   GET    /api/v1/marketplace/shortlist?page=N   newest star first, 30 a page
 *   PUT    /api/v1/marketplace/shortlist/:horseId  star a horse
 *   DELETE /api/v1/marketplace/shortlist/:horseId  remove the star
 *
 * The player is always the one signed in; nothing in the request names another.
 */

import logger from '../../../utils/logger.mjs';
import { BadQuery, boundedInt, parseOr400 } from '../services/listingQueryParams.mjs';
import { searchRowOf } from './horseSearchController.mjs';
import {
  ShortlistRefusal,
  addToShortlist,
  findShortlistPage,
  removeFromShortlist,
  shortlistPerPage,
} from '../services/horseShortlist.mjs';

const int4Limit = 2147483647;
// Keeps the row offset of the last page inside a Postgres int.
const maxPage = 1_000_000;

function parseHorseId(params) {
  const horseId = boundedInt(params, 'horseId', int4Limit);
  if (horseId === undefined || horseId < 1) {
    throw new BadQuery('horseId must be at least 1');
  }
  return horseId;
}

const parsePage = query => Math.max(1, boundedInt(query, 'page', maxPage) ?? 1);

function sendFailure(res, error, action) {
  if (error instanceof ShortlistRefusal) {
    return res
      .status(error.status)
      .json({ success: false, code: error.code, message: error.message });
  }
  if (error?.status === 503) {
    return res.status(503).json({ success: false, message: error.message });
  }
  logger.error(`[shortlist] ${action} failed: ${error.message}`);
  return res.status(500).json({ success: false, message: 'Internal server error' });
}

/** PUT and DELETE differ only in the write and in what the list then says of the horse. */
const changeShortlist = (write, isShortlisted) => async (req, res) => {
  try {
    const { params: horseId, sent } = parseOr400(res, parseHorseId, req.params);
    if (sent) {
      return undefined;
    }
    await write(req.user.id, horseId);
    return res.json({ success: true, data: { horseId, isShortlisted } });
  } catch (error) {
    return sendFailure(res, error, 'change');
  }
};

export const starHorse = changeShortlist(addToShortlist, true);
export const unstarHorse = changeShortlist(removeFromShortlist, false);

export async function listShortlist(req, res) {
  try {
    const { params: page, sent } = parseOr400(res, parsePage, req.query);
    if (sent) {
      return undefined;
    }
    const { horses, total } = await findShortlistPage(req.user.id, page);
    return res.json({
      success: true,
      data: {
        horses: horses.map(horse => searchRowOf(horse, req.user.id, true)),
        pagination: {
          page,
          limit: shortlistPerPage,
          total,
          totalPages: Math.ceil(total / shortlistPerPage),
        },
      },
    });
  } catch (error) {
    return sendFailure(res, error, 'list');
  }
}
