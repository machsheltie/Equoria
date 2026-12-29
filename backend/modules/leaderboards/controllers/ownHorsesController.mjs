/**
 * GET /api/v1/leaderboards/boards/:board/myHorses?period&scope&discipline&skip&take
 * (Equoria-yaagy.2): where the signed-in player's own horses stand on a horse board.
 *
 * `{ horses, total, notRanked }`, each horse `{ horseId, horseName, rank, primaryStat,
 * secondaryStats, ahead }`, best place first. `ahead` is the horse one place higher,
 * `{ horseId, horseName, difference }`, null for first place; a difference of 0 is level.
 * `total` is how many of the player's horses are on the board, `notRanked` how many are not.
 * `take` is 3 when it is not given, 30 at most.
 *
 * `period`, `scope` and `discipline` are the board's own, with the same answers to a wrong
 * one. The Friends places count within the same group as the Friends board, so with no
 * friend no horse has a place.
 *
 * The player is always the one signed in. The answer is theirs alone: the key names them,
 * and digests of the horses they own and, for Friends, of their friend list and of the
 * horses that group owns. Every request reads these before the cache, so a sale by or to
 * any of them counts at once. The places are kept for 300 seconds like the board's.
 *
 * All of it is read in one snapshot: a sale that commits while a reply is being read does
 * not show in part of it, and what is kept under a key is what those owners had.
 */

import logger from '../../../utils/logger.mjs';
import { getCachedQuery } from '../../../utils/cacheHelper.mjs';
import { friendIdsOf } from '../../community/index.mjs';
import { digestOfGroupHorses, inOneSnapshot } from '../services/boardService.mjs';
import { isHorseBoard, loadOwnHorseStandings } from '../services/ownHorseStandings.mjs';
import { cacheTtl, digestOf, readBoardChoice, wholeNumber } from './boardsController.mjs';

const defaultTake = 3;
const maxTake = 30;

export async function ownHorsesHandler(req, res) {
  const refuse = (status, message) => res.status(status).json({ success: false, message });
  const choice = readBoardChoice(req);
  if (choice.refusal) {
    return refuse(...choice.refusal);
  }
  const { board, period, month, friendsOnly, discipline } = choice;
  if (!isHorseBoard(board)) {
    return refuse(400, 'This leaderboard does not rank horses');
  }
  const skip = wholeNumber(req.query.skip ?? '0', Number.MAX_SAFE_INTEGER, 0);
  const take = wholeNumber(req.query.take ?? String(defaultTake), maxTake);
  if (skip === null || take === null) {
    return refuse(400, `Skip must be a whole number, and take a number from 1 to ${maxTake}`);
  }

  try {
    const viewerId = req.user.id;
    const { horseIds, standings } = await inOneSnapshot(async tx => {
      const owned = await tx.horse.findMany({
        where: { userId: viewerId },
        select: { id: true },
        orderBy: { id: 'asc' },
      });
      const horseIds = owned.map(horse => horse.id);
      const friendIds = friendsOnly ? await friendIdsOf(tx, viewerId) : null;
      if (horseIds.length === 0 || friendIds?.length === 0) {
        return { horseIds, standings: [] };
      }
      const playerIds = friendIds ? [viewerId, ...friendIds] : undefined;
      // No owner is named in the list, so which friend owns a horse makes no difference.
      const group = friendIds
        ? `friends:${digestOf(friendIds)}:${await digestOfGroupHorses(tx, playerIds)}`
        : 'everyone';
      const standings = await getCachedQuery(
        `leaderboard:myHorses:${viewerId}:${choice.key}:${group}:${digestOf(horseIds)}`,
        () =>
          loadOwnHorseStandings(board, period, horseIds, {
            month,
            discipline,
            playerIds,
            client: tx,
          }),
        cacheTtl,
      );
      return { horseIds, standings };
    });
    return res.json({
      success: true,
      data: {
        horses: standings.slice(skip, skip + take),
        total: standings.length,
        notRanked: horseIds.length - standings.length,
      },
    });
  } catch (error) {
    logger.error(`[ownHorsesController.${board}] ${error.message}`);
    return refuse(500, 'Failed to retrieve your horses on the leaderboard');
  }
}
