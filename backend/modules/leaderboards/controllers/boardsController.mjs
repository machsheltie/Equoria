/**
 * GET /api/v1/leaderboards/boards/:board?period=overall|monthly&scope=everyone|friends
 * (Equoria-y3nia; scope: Equoria-korit.3, owner ruling Q-DESK-883).
 *
 * One handler serves every board of the redesign (owner rulings q10, q11, q40):
 * the page reads `{ entries, currentPage, totalPages, totalEntries }`, each
 * entry `{ rank, horseId?, horseName?, imageUrl?, breedName?, ownerId, ownerName,
 * primaryStat, secondaryStats, isCurrentUser }`. The ranking itself is boardService.
 *
 * With `from=<place>&take=<1 to 50>` (Equoria-yaagy.1) the reply is a turn of the board,
 * `{ champions, from, entries, totalEntries }`: `entries` starts at that place and
 * `champions` is always places 1 to 3. `page` and `limit` then count for nothing. Turns are
 * cut from cached blocks of 100 places (boardTurns).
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
 * its cache key, and that of every block of a turn, names the viewer, a digest of the
 * friend list and one of the group's horses that this board depends on, both read before the
 * cache on every request, so a removal, a block or a sale counts at once (Equoria-yaagy.2),
 * and a sale that cannot change the board counts nothing again (Equoria-yaagy.6). The list,
 * the horses and whatever is not cached are read in one snapshot.
 *
 * Players who ask at once for the same uncached places of an Everyone board share one read
 * (sharedReads).
 */

import { createHash } from 'node:crypto';
import logger from '../../../utils/logger.mjs';
import { getCachedQuery } from '../../../utils/cacheHelper.mjs';
import { parsePaginationParams } from '../../../utils/paginationHelper.mjs';
import { gameMonthKey } from '../../../utils/gameTime.mjs';
import { friendIdsOf } from '../../community/index.mjs';
import { isKnownDiscipline } from '../../competition/index.mjs';
import {
  boardPeriods,
  digestOfGroupHorses,
  inOneSnapshot,
  isBoardName,
  isClubBoard,
  loadBoard,
  loadClubsOf,
} from '../services/boardService.mjs';
import { followsOwners } from '../services/boardRecords.mjs';
import { blockSize, maxTurn, readTurn } from '../services/boardTurns.mjs';
import { readTogether } from '../services/sharedReads.mjs';

export const cacheTtl = 300; // 5 minutes, the leaderboard convention
const boardScopes = ['everyone', 'friends'];

/** A query value that is a whole number from `min` to `max`, or null. */
export const wholeNumber = (value, max, min = 1) => {
  const number = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
  return number >= min && number <= max ? number : null;
};

export const digestOf = ids => createHash('sha256').update(ids.join(',')).digest('hex');

/**
 * Which board a request asks for, or the refusal `[status, message]` of a request that names
 * none. `key` is the board's part of a cache key: board, period, game month, discipline.
 */
export function readBoardChoice(req) {
  const { board } = req.params;
  if (!isBoardName(board)) {
    return { refusal: [404, 'Unknown leaderboard'] };
  }
  const period = req.query.period ?? 'overall';
  if (!boardPeriods.includes(period)) {
    return { refusal: [400, `Period must be one of: ${boardPeriods.join(', ')}`] };
  }
  const scope = req.query.scope ?? 'everyone';
  if (!boardScopes.includes(scope)) {
    return { refusal: [400, `Scope must be one of: ${boardScopes.join(', ')}`] };
  }
  const friendsOnly = scope === 'friends';
  if (friendsOnly && isClubBoard(board)) {
    return { refusal: [400, 'The club board has no friends view'] };
  }
  const { discipline } = req.query;
  if (board === 'discipline' && !isKnownDiscipline(discipline)) {
    return { refusal: [400, 'A known discipline is required'] };
  }
  const month = gameMonthKey();
  const key = `${board}:${period}:${period === 'monthly' ? month : '-'}:${
    board === 'discipline' ? discipline : '-'
  }`;
  return { board, period, month, friendsOnly, discipline, key };
}

export async function boardHandler(req, res) {
  const choice = readBoardChoice(req);
  if (choice.refusal) {
    const [status, message] = choice.refusal;
    return res.status(status).json({ success: false, message });
  }
  const { board, period, friendsOnly, discipline } = choice;

  const byPlace = req.query.from !== undefined;
  const from = byPlace ? wholeNumber(req.query.from, Number.MAX_SAFE_INTEGER) : null;
  const take = wholeNumber(req.query.take ?? String(maxTurn), maxTurn);
  if (byPlace && (from === null || take === null)) {
    return res.status(400).json({
      success: false,
      message: `From must be a place on the board, and take a number from 1 to ${maxTurn}`,
    });
  }

  const boardKey = `leaderboard:board:${choice.key}`;
  try {
    const { page, limit, skip } = parsePaginationParams(req, { defaultLimit: 50, maxLimit: 100 });
    const load = (limit, skip, options) =>
      loadBoard(board, period, { take: limit, skip }, { discipline, ...options });
    /** Places skip + 1 to skip + limit of the whole board, cached. */
    const ofEveryone = (limit, skip) => {
      const key = `${boardKey}:${limit}:${skip}`;
      return getCachedQuery(
        key,
        () => readTogether(key, tx => load(limit, skip, { tx })),
        cacheTtl,
      );
    };
    /** The turn or the page asked for, from such a source. */
    const askedFrom = readPlaces =>
      byPlace
        ? readTurn(skip => readPlaces(blockSize, skip), { from, take })
        : readPlaces(limit, skip);
    const askedOfFriends = () =>
      inOneSnapshot(async tx => {
        const friendIds = await friendIdsOf(tx, req.user.id);
        if (friendIds.length === 0) {
          return { friendIds, ranked: await askedFrom(async () => ({ entries: [], total: 0 })) };
        }
        const playerIds = [req.user.id, ...friendIds];
        const horses = await digestOfGroupHorses(tx, playerIds, {
          withOwners: true,
          withoutEntrant: !followsOwners(board, period),
        });
        const viewKey = `:friends:${req.user.id}:${digestOf(friendIds)}:${horses}`;
        const ofFriends = (limit, skip) =>
          getCachedQuery(
            `${boardKey}:${limit}:${skip}${viewKey}`,
            () => load(limit, skip, { playerIds, tx }),
            cacheTtl,
          );
        return { friendIds, ranked: await askedFrom(ofFriends) };
      });
    const { friendIds, ranked } = friendsOnly
      ? await askedOfFriends()
      : { friendIds: null, ranked: await askedFrom(ofEveryone) };

    const clubsOf =
      isClubBoard(board) &&
      (await readTogether(
        `yourClubs:${choice.key}`,
        (tx, viewerIds) => loadClubsOf(viewerIds, period, { client: tx }),
        req.user.id,
      ));
    const yourClubs = clubsOf ? clubsOf.get(req.user.id) : null;
    const yourClubIds = new Set(yourClubs?.map(club => club.clubId));
    const forViewer = entries =>
      entries.map(entry => ({
        ...entry,
        isCurrentUser: yourClubs
          ? yourClubIds.has(entry.clubId)
          : entry.ownerId !== null && entry.ownerId === req.user?.id,
      }));
    return res.json({
      success: true,
      data: {
        ...(byPlace && { champions: forViewer(ranked.champions), from }),
        entries: forViewer(ranked.entries),
        ...(yourClubs && { yourClubs }),
        ...(friendIds && { friendCount: friendIds.length }),
        ...(!byPlace && { currentPage: page, totalPages: Math.ceil(ranked.total / limit) }),
        totalEntries: ranked.total,
      },
    });
  } catch (error) {
    logger.error(`[boardsController.${board}] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to retrieve the leaderboard' });
  }
}
