/**
 * The scene of a horse's first Championship win (Equoria-km1aw; Q-DESK-1165 A, 1222 A, 1223 A).
 *
 * A horse's first Championship is its earliest `championship/...` title, whichever discipline
 * and whoever owned it. A Championship too small to give a title gives no scene, and neither
 * does any other kind of title. The scene is owed to the player who owned the horse on the night
 * of the show, also after a sale; when that player is not known, nobody sees it.
 *
 * A title is written while a show is still paying its placings, so the scene waits until every
 * placing is paid.
 *
 * Who has seen it is kept in the player's own settings, as horse id to true. Marking merges one
 * horse into that object in one statement, so two marks at once both stay.
 *
 * The answer to a mark names the scenes that remain, so a page goes on to the next horse without
 * trusting a list it read earlier: another computer may have shown those horses since.
 *
 * The page asks for the scenes only when the player's profile answer says that one is waiting, so
 * a page load without one costs no request of its own. A page that is open when the show settles
 * is told by announceChampionshipScenes to read the profile again.
 */

import logger from '../../../utils/logger.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { updateUserSettingsPaths } from '../../../utils/userSettingsPaths.mjs';
import { publishUserEvent } from '../../../services/eventBus.mjs';
import { lockUserRowsTx } from '../shows/showEscrowTx.mjs';
import { getSettledShowIds, settledShowIdsLimit } from '../shows/showSettlementRecovery.mjs';

export const championshipScenesSeenKey = 'championshipScenesSeen';

const championshipTitle = Object.freeze({
  kind: 'title',
  awardKey: { startsWith: 'championship/' },
});

/** The horse ids whose scene this player has seen, from settings of any shape. */
function seenHorseIds(settings) {
  const seen = settings?.[championshipScenesSeenKey];
  return new Set(
    seen !== null && typeof seen === 'object' && !Array.isArray(seen)
      ? Object.keys(seen).filter(horseId => seen[horseId] === true)
      : [],
  );
}

/**
 * The first Championship wins that belong to this player, earliest first.
 *
 * @param {string} userId
 * @param {{ onlyHorseId?: number, seen?: Set<string>, client?: object }} [options] - `seen`:
 *   horse ids to leave out; `client`: the transaction to read in
 * @returns {Promise<object[]>} award rows with the horse and the show
 */
async function firstChampionshipsOf(
  userId,
  { onlyHorseId, seen = new Set(), client = prisma } = {},
) {
  // The event class is the first part of a title's key: with it the index on the player's own
  // Championship results serves this read.
  const titles = await client.horsePrestigeAward.findMany({
    where: {
      ...championshipTitle,
      horseId: onlyHorseId,
      prestigeEvent: { runOwnerId: userId, eventClass: 'championship' },
    },
    select: { horseId: true },
    distinct: ['horseId'],
  });
  const won = titles.filter(({ horseId }) => !seen.has(String(horseId)));
  if (won.length === 0) {
    return [];
  }
  // Every owner's titles: a win under an earlier owner was the horse's first.
  const firsts = await client.horsePrestigeAward.findMany({
    where: { ...championshipTitle, horseId: { in: won.map(({ horseId }) => horseId) } },
    distinct: ['horseId'],
    orderBy: [{ awardedAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      horseId: true,
      horse: { select: { name: true, imageUrl: true, breed: { select: { name: true } } } },
      // runOwnerId is left out by the shared client; it is compared here and never sent.
      prestigeEvent: {
        select: { runOwnerId: true, showId: true, show: { select: { name: true } } },
      },
    },
  });
  const theirs = firsts.filter(({ prestigeEvent }) => prestigeEvent.runOwnerId === userId);
  const showIds = [...new Set(theirs.map(({ prestigeEvent }) => prestigeEvent.showId))];
  const settled = new Set();
  for (let i = 0; i < showIds.length; i += settledShowIdsLimit) {
    const page = showIds.slice(i, i + settledShowIdsLimit);
    for (const showId of await getSettledShowIds(page, { client })) {
      settled.add(showId);
    }
  }
  return theirs.filter(({ prestigeEvent }) => settled.has(prestigeEvent.showId));
}

/**
 * The scenes this player has still to see, earliest win first. The name and picture come with
 * it, because a sold horse's page is no longer the player's to read.
 *
 * @param {string} userId - the signed-in player
 * @param {{ client?: object }} [options] - `client`: the transaction to read in
 * @returns {Promise<Array<{ horseId: number, horseName: string, breed: string|null,
 *   imageUrl: string|null, championshipName: string }>>}
 */
export async function getChampionshipScenes(userId, { client = prisma } = {}) {
  const player = await client.user.findUnique({
    where: { id: userId },
    select: { settings: true },
  });
  const firsts = await firstChampionshipsOf(userId, {
    seen: seenHorseIds(player?.settings),
    client,
  });
  return firsts.map(({ horseId, horse, prestigeEvent }) => ({
    horseId,
    horseName: horse.name,
    breed: horse.breed?.name ?? null,
    imageUrl: horse.imageUrl ?? null,
    championshipName: prestigeEvent.show.name,
  }));
}

/**
 * Whether getChampionshipScenes would return a scene, for the player's own profile answer. A
 * player with no unseen Championship title costs one indexed read.
 *
 * A failed read says yes: the page then asks for the scenes themselves, and the profile, which
 * the whole game waits for, is still answered.
 *
 * @param {string} userId - the signed-in player
 * @param {unknown} settings - that player's stored settings
 * @returns {Promise<boolean>}
 */
export async function isChampionshipSceneWaiting(userId, settings) {
  try {
    const firsts = await firstChampionshipsOf(userId, { seen: seenHorseIds(settings) });
    return firsts.length > 0;
  } catch (error) {
    logger.error(`[championshipScene] could not tell whether a scene waits: ${error.message}`);
    return true;
  }
}

/**
 * Tell the open pages of a show's players that a first Championship win can be shown now.
 *
 * The notice of a placing goes out as soon as that placing is paid, while the show still owes the
 * others, so the profile read it causes says that nothing waits. Called once the whole show has
 * settled, this sends the same live event, competitionPlacement, once more to the player the scene
 * is for; the page then reads its profile again. It writes no second notice. It asks for the
 * committed, settled show itself, so a settlement that rolled back is never announced.
 *
 * Never throws: a show that is paid stays paid.
 *
 * @param {number} showId - a show whose settlement has just been committed
 */
export async function announceChampionshipScenes(showId) {
  try {
    const titles = await prisma.horsePrestigeAward.findMany({
      where: { ...championshipTitle, prestigeEvent: { showId, runOwnerId: { not: null } } },
      select: { horseId: true, prestigeEvent: { select: { runOwnerId: true } } },
    });
    for (const { horseId, prestigeEvent } of titles) {
      const { runOwnerId } = prestigeEvent;
      const [first] = await firstChampionshipsOf(runOwnerId, { onlyHorseId: horseId });
      if (first?.prestigeEvent.showId === showId) {
        publishUserEvent(runOwnerId, 'competitionPlacement', {
          horseName: first.horse.name,
          showName: first.prestigeEvent.show.name,
        });
      }
    }
  } catch (error) {
    logger.error(`[championshipScene] show ${showId}: could not announce a win: ${error.message}`);
  }
}

/**
 * Remember that this player has seen a horse's scene. Marking it again changes nothing.
 *
 * The check and the write are one transaction, and the title is held until it ends: a title being
 * taken back at that moment (its horse or its show deleted) is waited for and then not marked.
 * The player's row is locked first, as every payout does. The scenes that remain are read before
 * it is let go, so of two marks at once the later answer knows of the earlier mark.
 *
 * @param {string} userId - the signed-in player
 * @param {number} horseId
 * @returns {Promise<object[]|false>} the scenes still to see, as getChampionshipScenes gives them;
 *   false, and nothing written, when the scene is not this player's
 */
export async function markChampionshipSceneSeen(userId, horseId) {
  return prisma.$transaction(async tx => {
    await lockUserRowsTx(tx, [userId]);
    const [first] = await firstChampionshipsOf(userId, { onlyHorseId: horseId, client: tx });
    if (!first) {
      return false;
    }
    const held = await tx.$queryRaw`
      SELECT "id" FROM "horse_prestige_awards" WHERE "id" = ${first.id} FOR KEY SHARE`;
    if (held.length === 0) {
      return false;
    }
    const updated = await updateUserSettingsPaths(tx, userId, {
      merge: { [championshipScenesSeenKey]: { [String(horseId)]: true } },
    });
    return updated === 1 && getChampionshipScenes(userId, { client: tx });
  });
}
