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
 * any of them counts at once. The places are kept for 300 seconds like the board's, in a
 * pool of their own, so the lists of many players push no board out of the cache.
 *
 * What is not kept yet is read in one snapshot: a sale that commits while a reply is being
 * read does not show in part of it, and what is kept under a key is what those owners had.
 * Players who ask at once about the whole game share one ranking (Equoria-yaagy.6).
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { createCachePool, getCachedQuery, readCached } from '../../../utils/cacheHelper.mjs';
import { friendIdsOf } from '../../community/index.mjs';
import { digestOfGroupHorses, inOneSnapshot } from '../services/boardService.mjs';
import { isHorseBoard, loadOwnHorseStandings } from '../services/ownHorseStandings.mjs';
import { readTogether } from '../services/sharedReads.mjs';
import { cacheTtl, digestOf, readBoardChoice, wholeNumber } from './boardsController.mjs';

const defaultTake = 3;
const maxTake = 30;
const keptLists = createCachePool(300);

const horsesOwnedBy = (db, playerIds) =>
  db.horse.findMany({
    where: { userId: { in: playerIds } },
    select: { id: true, userId: true },
    orderBy: { id: 'asc' },
  });
const idsOf = horses => horses.map(horse => horse.id);

const keyOf = (viewerId, choice, group, horseIds) =>
  `leaderboard:myHorses:${viewerId}:${choice.key}:${group}:${digestOf(horseIds)}`;

/** Ranks `horseIds` on the chosen board, best place first. */
const rank = (tx, { board, period, month, discipline }, horseIds, playerIds) =>
  loadOwnHorseStandings(board, period, horseIds, { month, discipline, playerIds, client: tx });

/** The lists of these players on the whole board, from one ranking: `{ horseIds, standings }` each. */
async function rankLists(tx, choice, viewerIds) {
  const horses = await horsesOwnedBy(tx, viewerIds);
  const standings = horses.length > 0 ? await rank(tx, choice, idsOf(horses)) : [];
  const lists = new Map(viewerIds.map(id => [id, { horseIds: [], standings: [] }]));
  const listOfHorse = new Map();
  for (const { id, userId } of horses) {
    const list = lists.get(userId);
    list.horseIds.push(id);
    listOfHorse.set(id, list);
  }
  for (const standing of standings) {
    listOfHorse.get(standing.horseId).standings.push(standing);
  }
  return lists;
}

async function everyoneList(viewerId, choice) {
  const horseIds = idsOf(await horsesOwnedBy(prisma, [viewerId]));
  if (horseIds.length === 0) {
    return { horseIds, standings: [] };
  }
  // One read gives who owns what, and a kept list is of exactly those horses: one moment.
  const kept = readCached(keyOf(viewerId, choice, 'everyone', horseIds), keptLists);
  if (kept) {
    return { horseIds, standings: kept };
  }
  const lists = await readTogether(
    `myHorses:${choice.key}`,
    (tx, viewerIds) => rankLists(tx, choice, viewerIds),
    viewerId,
  );
  const list = lists.get(viewerId);
  await getCachedQuery(
    keyOf(viewerId, choice, 'everyone', list.horseIds),
    async () => list.standings,
    cacheTtl,
    keptLists,
  );
  return list;
}

const friendsList = (viewerId, choice) =>
  inOneSnapshot(async tx => {
    const horseIds = idsOf(await horsesOwnedBy(tx, [viewerId]));
    const friendIds = await friendIdsOf(tx, viewerId);
    if (horseIds.length === 0 || friendIds.length === 0) {
      return { horseIds, standings: [] };
    }
    const playerIds = [viewerId, ...friendIds];
    // No owner is named in the list, so which friend owns a horse makes no difference.
    const group = `friends:${digestOf(friendIds)}:${await digestOfGroupHorses(tx, playerIds)}`;
    const standings = await getCachedQuery(
      keyOf(viewerId, choice, group, horseIds),
      () => rank(tx, choice, horseIds, playerIds),
      cacheTtl,
      keptLists,
    );
    return { horseIds, standings };
  });

export async function ownHorsesHandler(req, res) {
  const refuse = (status, message) => res.status(status).json({ success: false, message });
  const choice = readBoardChoice(req);
  if (choice.refusal) {
    return refuse(...choice.refusal);
  }
  const { board, friendsOnly } = choice;
  if (!isHorseBoard(board)) {
    return refuse(400, 'This leaderboard does not rank horses');
  }
  const skip = wholeNumber(req.query.skip ?? '0', Number.MAX_SAFE_INTEGER, 0);
  const take = wholeNumber(req.query.take ?? String(defaultTake), maxTake);
  if (skip === null || take === null) {
    return refuse(400, `Skip must be a whole number, and take a number from 1 to ${maxTake}`);
  }

  try {
    const list = friendsOnly ? friendsList : everyoneList;
    const { horseIds, standings } = await list(req.user.id, choice);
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
