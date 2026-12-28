/**
 * GET /api/v1/leaderboards/boards/:board?period=overall|monthly&scope=everyone|friends
 * (Equoria-y3nia; scope: Equoria-korit.3, owner ruling Q-DESK-883).
 *
 * One handler serves every board of the redesign (owner rulings q10, q11, q40):
 * the page reads `{ entries, currentPage, totalPages, totalEntries }`, each
 * entry `{ rank, horseId?, horseName?, ownerId, ownerName, primaryStat,
 * secondaryStats, isCurrentUser }`. The ranking itself is boardService.
 *
 * The clubWins board's entries carry `clubId, clubName, clubCategory, memberCount`
 * and name no player. Its reply also holds `yourClubs`, the viewer's own clubs
 * `{ clubId, clubName, rank, wins }` with their places on the whole board; a club
 * the viewer is in is the entry marked `isCurrentUser`.
 *
 * Cached for 300 seconds like every leaderboard (cmw85.6). The key carries the
 * game month, so the monthly boards roll over at the first midnight Eastern
 * without waiting for an entry to expire. Only the page is shared: what belongs to
 * the viewer (`isCurrentUser`, `yourClubs`) is worked out on every request, so
 * a place in `yourClubs` may be newer than the page beside it.
 *
 * `scope=friends` ranks only the viewer and their friends (horse boards: the horses
 * those players own now) and adds `friendCount`; with no friend there is no entry, not
 * a board of one. The club board has no such view. A friends page is one viewer's own:
 * its cache key names the viewer and a digest of the friend list, which is read before
 * the cache on every request, so a removal or a block counts at once.
 */

import { createHash } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { getCachedQuery } from '../../../utils/cacheHelper.mjs';
import { parsePaginationParams } from '../../../utils/paginationHelper.mjs';
import { gameMonthKey } from '../../../utils/gameTime.mjs';
import { friendIdsOf } from '../../community/index.mjs';
import { isKnownDiscipline } from '../../competition/index.mjs';
import {
  boardPeriods,
  isBoardName,
  isClubBoard,
  loadBoard,
  loadYourClubs,
} from '../services/boardService.mjs';

const cacheTtl = 300; // 5 minutes, the leaderboard convention
const boardScopes = ['everyone', 'friends'];

const digestOf = ids => createHash('sha256').update(ids.join(',')).digest('hex');

export async function boardHandler(req, res) {
  const { board } = req.params;
  if (!isBoardName(board)) {
    return res.status(404).json({ success: false, message: 'Unknown leaderboard' });
  }
  const period = req.query.period ?? 'overall';
  if (!boardPeriods.includes(period)) {
    return res
      .status(400)
      .json({ success: false, message: `Period must be one of: ${boardPeriods.join(', ')}` });
  }
  const scope = req.query.scope ?? 'everyone';
  if (!boardScopes.includes(scope)) {
    return res
      .status(400)
      .json({ success: false, message: `Scope must be one of: ${boardScopes.join(', ')}` });
  }
  const friendsOnly = scope === 'friends';
  if (friendsOnly && isClubBoard(board)) {
    return res.status(400).json({ success: false, message: 'The club board has no friends view' });
  }
  const { discipline } = req.query;
  if (board === 'discipline' && !isKnownDiscipline(discipline)) {
    return res.status(400).json({ success: false, message: 'A known discipline is required' });
  }

  const { page, limit, skip } = parsePaginationParams(req, { defaultLimit: 50, maxLimit: 100 });
  const monthKey = period === 'monthly' ? gameMonthKey() : '-';
  const cacheKey = `leaderboard:board:${board}:${period}:${monthKey}:${
    board === 'discipline' ? discipline : '-'
  }:${limit}:${skip}`;
  const rank = (key, playerIds) =>
    getCachedQuery(
      key,
      () => loadBoard(board, period, { take: limit, skip }, { discipline, playerIds }),
      cacheTtl,
    );
  try {
    const friendIds = friendsOnly ? await friendIdsOf(prisma, req.user.id) : null;
    let ranked;
    if (!friendIds) {
      ranked = await rank(cacheKey);
    } else if (friendIds.length === 0) {
      ranked = { entries: [], total: 0 };
    } else {
      ranked = await rank(`${cacheKey}:friends:${req.user.id}:${digestOf(friendIds)}`, [
        req.user.id,
        ...friendIds,
      ]);
    }
    const yourClubs = isClubBoard(board) ? await loadYourClubs(req.user.id, period) : null;
    const yourClubIds = new Set(yourClubs?.map(club => club.clubId));
    return res.json({
      success: true,
      data: {
        entries: ranked.entries.map(entry => ({
          ...entry,
          isCurrentUser: yourClubs
            ? yourClubIds.has(entry.clubId)
            : entry.ownerId !== null && entry.ownerId === req.user?.id,
        })),
        ...(yourClubs && { yourClubs }),
        ...(friendIds && { friendCount: friendIds.length }),
        currentPage: page,
        totalPages: Math.ceil(ranked.total / limit),
        totalEntries: ranked.total,
      },
    });
  } catch (error) {
    logger.error(`[boardsController.${board}] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to retrieve the leaderboard' });
  }
}
