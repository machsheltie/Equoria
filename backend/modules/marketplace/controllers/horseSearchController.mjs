/**
 * GET /api/v1/marketplace/search: the Marketplace all-horses search
 * (Equoria-q4uem.9.1, owner ruling 2026-10-27 q104).
 *
 * Every row goes through withoutUnrevealedTraits before the DTO is built, and the
 * DTO carries only public facts: no owner id, no money, no hidden trait. It replaced
 * the sale browse (GET /marketplace) and the stud browse (GET /marketplace/studs), which are removed.
 */
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { InvalidCursorError, clampLimit } from '../../../utils/paginationHelper.mjs';
import { liveHorseSex } from '../../../utils/horseAge.mjs';
import { getDisplayedHealth } from '../../../utils/horseHealth.mjs';
import { playerTraitLabels } from '../../traits/index.mjs';
import { withoutUnrevealedTraits } from '../../breeding/index.mjs';
import { coatColorNames, marketTermsOf } from '../../horses/index.mjs';
import { parseOr400 } from '../services/listingQueryParams.mjs';
import {
  horseSearchPage,
  horseSearchWhere,
  parseHorseSearch,
} from '../services/horseSearchQuery.mjs';
import { shortlistedAmong } from '../services/horseShortlist.mjs';

/** A parent as a search row names it. Horse pages and pedigrees are public (BF-05-06). */
const parentOf = parent => (parent ? { id: parent.id, name: parent.name } : null);

function toSearchRow(view, viewerId, isShortlisted) {
  const traits = view.epigeneticModifiers ?? {};
  return {
    id: view.id,
    name: view.name,
    breed: view.breed?.name ?? 'Unknown',
    age: view.age,
    sex: liveHorseSex(view),
    color: view.phenotype?.colorName ?? null,
    owner: { username: view.user?.username ?? 'Unknown' },
    sire: parentOf(view.sire),
    dam: parentOf(view.dam),
    isOwnHorse: view.userId === viewerId,
    isShortlisted,
    stats: {
      speed: view.speed ?? 0,
      stamina: view.stamina ?? 0,
      agility: view.agility ?? 0,
      precision: view.precision ?? 0,
      strength: view.strength ?? 0,
      intelligence: view.intelligence ?? 0,
    },
    // Revealed traits are public; the projection has already removed every unrevealed one.
    revealedTraits: { positive: traits.positive ?? [], negative: traits.negative ?? [] },
    // Equoria-no441: each revealed trait id with its authored name.
    traitLabels: playerTraitLabels([...(traits.positive ?? []), ...(traits.negative ?? [])]),
    displayedHealth: getDisplayedHealth(view),
    imageUrl: view.imageUrl,
    ...marketTermsOf(view),
  };
}

/**
 * The one way to a search row, which the shortlist answers with too (Equoria-aqxv4.3):
 * unrevealed traits are removed before anything is read.
 *
 * @param {object} horse - read with rowInclude (horseSearchQuery.mjs)
 * @param {string} viewerId - the signed-in player
 * @param {boolean} isShortlisted - whether that player has starred the horse
 */
export function searchRowOf(horse, viewerId, isShortlisted) {
  return toSearchRow(withoutUnrevealedTraits(horse), viewerId, isShortlisted);
}

export async function searchHorses(req, res) {
  try {
    const { params, sent } = parseOr400(res, parseHorseSearch, req.query);
    if (sent) {
      return undefined;
    }
    const pageNum = Math.max(1, params.page || 1);
    const pageSize = clampLimit(params.limit);
    const [{ items, pageInfo }, total] = await Promise.all([
      horseSearchPage(params, req.user.id),
      params.cursor
        ? Promise.resolve(undefined)
        : prisma.horse.count({ where: horseSearchWhere(params, req.user.id) }),
    ]);

    const starred = await shortlistedAmong(
      req.user.id,
      items.map(h => h.id),
    );

    return res.json({
      success: true,
      data: {
        horses: items.map(h => searchRowOf(h, req.user.id, starred.has(h.id))),
        pagination: {
          page: pageNum,
          limit: pageSize,
          total,
          totalPages: total === undefined ? undefined : Math.ceil(total / pageSize),
        },
        pageInfo,
      },
    });
  } catch (err) {
    if (err instanceof InvalidCursorError) {
      return res.status(400).json({ success: false, message: err.message });
    }
    logger.error(`[horseSearch] searchHorses failed: ${err.message}`);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

/** GET /api/v1/marketplace/colors: every coat color in the game, for the color dropdown. */
export function listCoatColors(_req, res) {
  return res.json({ success: true, data: coatColorNames });
}
