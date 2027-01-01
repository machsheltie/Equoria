/**
 * Horse-route data-access helpers
 *
 * Wraps the prisma calls used by `modules/horses/routes/horseRoutes.mjs`
 * so the routes layer no longer imports prisma directly (Equoria-becrm).
 *
 * Coordinated with Equoria-y8u2j (god-file split — sub-router extraction).
 * These helpers cover the inline prisma calls that remain in the parent
 * router (list, latest-event batch). Anything the
 * y8u2j agent moves into a sub-router takes its prisma calls with it via
 * follow-up commits; this service stays as the canonical place to add
 * future helpers for routes left in the parent.
 *
 * It is also the home of the module's by-id read, getHorseById (Equoria-q4uem.7
 * S2), the query half of the former horseModelService.
 */

import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { findKeysetPage } from '../../../utils/paginationHelper.mjs';
import { liveHorseSex } from '../../../utils/horseAge.mjs';
import { buildPedigreeTree, fetchPedigreeGraph } from './pedigreeWalker.mjs';
import { visibleWhitePattern } from './storedMarkings.mjs';
import { championshipTitleKeyPrefix } from '../rules/goldFrameRules.mjs';

/**
 * The horse-list select shape (Equoria-tkyx, Equoria-lvjy, Equoria-u7e6,
 * Equoria-55bo.5). Exported so the route handler can pass the cached
 * callback through `getCachedQuery()` without inlining the shape.
 *
 * Field selection EXCLUDES large JSONB (colorGenotype)
 * but INCLUDES phenotype (~500 bytes/row) because the stable page's cards
 * and list read `phenotype.colorName`, the coat color they write.
 */
export const horseListSelect = Object.freeze({
  id: true,
  name: true,
  age: true,
  dateOfBirth: true,
  sex: true,
  healthStatus: true,
  lastFedDate: true,
  hungerSince: true,
  lastVettedDate: true,
  forSale: true,
  salePrice: true,
  breedId: true,
  userId: true,
  createdAt: true,
  speed: true,
  stamina: true,
  agility: true,
  balance: true,
  precision: true,
  intelligence: true,
  flexibility: true,
  obedience: true,
  focus: true,
  strength: true,
  totalEarnings: true,
  temperament: true,
  titlePoints: true,
  currentTitle: true,
  breedingValueBoost: true,
  phenotype: true,
  // Equoria-9spb2 (owner ruling 2026-10-23): the stable list view's Shod chip,
  // Cooldown column and row portrait read these.
  lastShod: true,
  trainingCooldown: true,
  // Equoria-y9kdl (STA-01): the Home and side-panel Needs Care counts read the
  // groomed date; without it every listed horse counted as never groomed.
  lastGroomed: true,
  imageUrl: true,
  // Equoria-q4uem.9 slice 6: the player's stud listing and the breeding state
  // the list derives breedingCooldownEndsAt / inFoal from.
  studStatus: true,
  studFee: true,
  lastBredDate: true,
  inFoalSinceDate: true,
  breed: { select: { id: true, name: true } },
  user: { select: { id: true, username: true } },
});

/**
 * Paginated horse-list query for `GET /api/horses`, on the keyset convention
 * (Equoria-cmw85.19): newest first, ties broken by id so two horses created in
 * the same instant keep their places between requests. A `cursor` continues
 * after the last row of the previous page; without one, `skip` is the legacy offset.
 *
 * @param {object} where - prisma where filter (userId / breedId built by route)
 * @param {{ limit: number, skip: number, cursor?: string|null }} pagination
 * @returns {Promise<{ items: Array<object>, pageInfo: { nextCursor: string|null, hasMore: boolean } }>}
 * @throws {InvalidCursorError} on a cursor that cannot be decoded
 */
export function listHorses(where, { limit, skip, cursor }) {
  return findKeysetPage(args => prisma.horse.findMany(args), {
    where,
    sort: [
      { key: 'createdAt', dir: 'desc', type: 'date' },
      { key: 'id', dir: 'desc', type: 'int' },
    ],
    limit,
    skip,
    cursor,
    extra: { select: horseListSelect },
  });
}

/**
 * The PENDING private stud request holding each of these mares (at most one
 * per mare: the partial unique index), keyed by dam id. Equoria-q4uem.9 slice 6.
 *
 * @param {number[]} damIds
 * @param {object} [client] - a Prisma or transaction client
 * @returns {Promise<Map<number, { id: number, damId: number, sireId: number|null, sireName: string }>>}
 */
export async function getPendingStudRequestsForDams(damIds, client = prisma) {
  if (damIds.length === 0) {
    return new Map();
  }
  const rows = await client.breedingRecord.findMany({
    where: { damId: { in: damIds }, status: 'PENDING' },
    select: { id: true, damId: true, sireId: true, sireName: true },
  });
  return new Map(rows.map(r => [r.damId, r]));
}

/**
 * How many shows each listed horse has won (Equoria-55bo.6, Equoria-90smo): one read for
 * the whole page, handing back at most one row per horse however long its history is.
 *
 * @param {number[]} horseIds
 * @param {object} [client] - a Prisma or transaction client
 * @returns {Promise<Map<number, number>>} a horse with no first place is not in it
 */
export async function getWinsByHorse(horseIds, client = prisma) {
  if (horseIds.length === 0) {
    return new Map();
  }
  const wins = await client.competitionResult.groupBy({
    by: ['horseId'],
    where: { horseId: { in: horseIds }, placement: 1 },
    _count: { _all: true },
  });
  return new Map(wins.map(r => [r.horseId, r._count._all]));
}

/**
 * Which of the listed horses wear the gold frame (Equoria-3siaj.9; the rule and its rulings
 * are in goldFrameRules.mjs). At most two reads for the whole page, none per horse: the
 * page's own titles, and, only when none of those is a Championship, whether the game has one.
 * A sold horse keeps its titles, whoever owned it when it won them. A title from a show still
 * paying its placings (it keeps its ranking until the last one is paid) counts for neither,
 * as results stay hidden until then (Q-DESK-1053).
 *
 * @param {number[]} horseIds
 * @param {Map<number, number>} winsByHorse - from getWinsByHorse
 * @param {object} [client] - a Prisma or transaction client
 * @returns {Promise<Set<number>>}
 */
export async function getGoldFrameHorses(horseIds, winsByHorse, client = prisma) {
  if (horseIds.length === 0) {
    return new Set();
  }
  const settledTitle = {
    kind: 'title',
    prestigeEvent: { show: { stagedOrdering: { equals: Prisma.DbNull } } },
  };
  const titles = await client.horsePrestigeAward.findMany({
    where: { ...settledTitle, horseId: { in: horseIds } },
    select: { horseId: true, awardKey: true },
  });
  const championshipWon =
    titles.some(title => title.awardKey.startsWith(championshipTitleKeyPrefix)) ||
    (await client.horsePrestigeAward.findFirst({
      where: { ...settledTitle, awardKey: { startsWith: championshipTitleKeyPrefix } },
      select: { id: true },
    })) !== null;
  return new Set(
    championshipWon
      ? titles.map(title => title.horseId)
      : horseIds.filter(id => (winsByHorse.get(id) ?? 0) > 0),
  );
}

/** As many foals as the Progeny tab shows at a time (Equoria-vdsgk.2). */
export const foalsPerPage = 24;

/** Oldest first, then id: the order the list is read in, and what its cursor holds. */
const foalOrder = [
  { key: 'dateOfBirth', dir: 'asc', type: 'date' },
  { key: 'id', dir: 'asc', type: 'int' },
];

/**
 * One page of a horse's foals for the Progeny tab (Equoria-oey96.55, owner ruling 2026-10-23;
 * 24 at a time since Equoria-vdsgk.2): every horse whose sire or dam it is, oldest first then id,
 * whoever owns it now, with the true total. Only `id` and `name` leave it: foals sold to other
 * players are listed by name and nothing else (no owner, stats, genetics or traits, hidden or
 * revealed). The page and the total are read from one snapshot.
 *
 * @param {number} horseId
 * @param {{ cursor?: string|null, client?: object|null }} [options] - client: the caller's
 *   snapshot transaction; without one the reader opens its own.
 * @returns {Promise<{ foals: Array<{ id: number, name: string }>, total: number,
 *   pageInfo: { nextCursor: string|null, hasMore: boolean } }>}
 * @throws {InvalidCursorError}
 */
export function getHorseFoalsPage(horseId, { cursor = null, client = null } = {}) {
  const where = { OR: [{ sireId: horseId }, { damId: horseId }] };
  const read = async tx => {
    const { items, pageInfo } = await findKeysetPage(args => tx.horse.findMany(args), {
      where,
      sort: foalOrder,
      limit: foalsPerPage,
      cursor,
      extra: { select: { id: true, name: true, dateOfBirth: true } },
    });
    return {
      foals: items.map(({ id, name }) => ({ id, name })),
      total: await tx.horse.count({ where }),
      pageInfo,
    };
  };
  // Wait for a free connection as a plain read does; Prisma's own limit is 2 seconds.
  return client
    ? read(client)
    : prisma.$transaction(read, { isolationLevel: 'RepeatableRead', maxWait: 10_000 });
}

/** Ancestor generations in the Royal Studbook: parents to great-great-great-grandparents. */
export const studbookAncestorGenerations = 5;

/** A non-empty string, or null. */
const textOrNull = value => (typeof value === 'string' && value.length > 0 ? value : null);

/**
 * One horse in the studbook: public facts only (the same facts the visitor
 * page shows). The coat is the phenotype's colour name and shade and the word
 * for a white pattern that shows (Q-DESK-1088 A). The genotype is read for that
 * word and never sent (owner rulings q72/q278: genetics only by vet).
 */
export function studbookEntryOf(row) {
  const phenotype =
    row.phenotype && typeof row.phenotype === 'object' && !Array.isArray(row.phenotype)
      ? row.phenotype
      : {};
  return {
    id: row.id,
    name: row.name,
    sex: liveHorseSex(row) ?? null,
    breed: row.breed?.name ?? null,
    colorName: textOrNull(phenotype.colorName),
    shade: textOrNull(phenotype.shade),
    whitePattern: visibleWhitePattern(row),
    dateOfBirth: row.dateOfBirth ?? null,
    imageUrl: row.imageUrl ?? null,
    title: row.currentTitle ?? null,
    hallOfFame: Boolean(row.hallOfFameInduction),
  };
}

/**
 * A horse's five-generation pedigree for the horse page's Royal Studbook
 * (Equoria-kvaii, owner ruling BF-05-06: horse pages are public, the Pedigree
 * tab is a five-generation studbook). The horse and up to 62 ancestors as a
 * sire/dam tree, read in one query per generation through the shared pedigree
 * walker. An unrecorded parent is null.
 *
 * @param {number} horseId
 * @returns {Promise<object|null>} the tree, or null when there is no such horse
 */
export async function getHorsePedigree(horseId) {
  const graph = await fetchPedigreeGraph([horseId], studbookAncestorGenerations + 1, {
    sex: true,
    age: true,
    dateOfBirth: true,
    phenotype: true,
    colorGenotype: true,
    imageUrl: true,
    currentTitle: true,
    breed: { select: { name: true } },
    hallOfFameInduction: { select: { id: true } },
  });
  return buildPedigreeTree(graph, horseId, studbookAncestorGenerations, studbookEntryOf);
}

/**
 * The horses module's by-id read (Equoria-q4uem.7 S2: moved here from the former
 * horseModelService, the query half of its command/query split). Returns the horse
 * with its breed and stable, or null. The owner's user row (password hash, MFA
 * secret) is never loaded; no caller reads it.
 *
 * @param {number|string} id
 * @returns {Promise<object|null>}
 */
export async function getHorseById(id) {
  try {
    // Validate ID
    const numericId = parseInt(id, 10);
    if (isNaN(numericId) || numericId <= 0) {
      throw new Error('Invalid horse ID provided');
    } // Refactored to use Prisma client with relations
    const horse = await prisma.horse.findUnique({
      where: { id: numericId },
      include: {
        breed: true,
      },
    });

    if (horse) {
      logger.info(
        `[horseModel.getHorseById] Successfully found horse: ${horse.name} (ID: ${horse.id})`,
      );
    }

    return horse; // Returns null if not found, which is Prisma's default
  } catch (error) {
    logger.error('[horseModel.getHorseById] Database error: %o', error);
    throw new Error(`Database error in getHorseById: ${error.message}`, { cause: error });
  }
}
