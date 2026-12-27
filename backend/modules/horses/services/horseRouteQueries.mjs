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

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { findKeysetPage } from '../../../utils/paginationHelper.mjs';
import { liveHorseSex } from '../../../utils/horseAge.mjs';
import { buildPedigreeTree, fetchPedigreeGraph } from './pedigreeWalker.mjs';
import { visibleWhitePattern } from './storedMarkings.mjs';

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
 * What the horse list shows of each listed horse's show history (Equoria-55bo.5/.6,
 * Equoria-90smo): the newest result and the number of first places. Two reads for the
 * whole page, each handing back at most one row per horse however long its history is.
 *
 * The newest result is a LATERAL LIMIT 1 per id, served by the [horseId, runDate desc]
 * index. Prisma's `distinct` would read every row and filter it afterwards. Results at
 * the same moment resolve to the higher result id.
 *
 * @param {number[]} horseIds
 * @param {object} [client] - a Prisma or transaction client
 * @returns {Promise<{
 *   newestByHorse: Map<number, { horseId: number, showName: string, discipline: string, placement: number|null, runDate: Date }>,
 *   winsByHorse: Map<number, number>
 * }>} a horse with no results is in neither map; one with no first place is not in winsByHorse
 */
export async function getResultSummariesForHorses(horseIds, client = prisma) {
  if (horseIds.length === 0) {
    return { newestByHorse: new Map(), winsByHorse: new Map() };
  }
  const [newest, wins] = await Promise.all([
    client.$queryRaw`
      SELECT newest.*
      FROM unnest(${horseIds}::int[]) AS listed("id")
      CROSS JOIN LATERAL (
        SELECT "horseId", "showName", "discipline", "placement", "runDate"
        FROM "competition_results"
        WHERE "horseId" = listed."id"
        ORDER BY "runDate" DESC, "id" DESC
        LIMIT 1
      ) AS newest`,
    client.competitionResult.groupBy({
      by: ['horseId'],
      where: { horseId: { in: horseIds }, placement: 1 },
      _count: { _all: true },
    }),
  ]);
  return {
    newestByHorse: new Map(newest.map(r => [r.horseId, r])),
    winsByHorse: new Map(wins.map(r => [r.horseId, r._count._all])),
  };
}

/**
 * A horse's offspring for the pedigree tab (Equoria-oey96.55, owner ruling
 * 2026-10-23): every horse whose sire or dam it is, oldest first, whoever owns
 * it now. One query, and only `id` and `name` leave it — offspring sold to other
 * players are listed by name and nothing else (no owner, stats, genetics or
 * traits, hidden or revealed).
 *
 * @param {number} horseId
 * @returns {Promise<Array<{ id: number, name: string }>>}
 */
export function listOffspring(horseId) {
  return prisma.horse.findMany({
    where: { OR: [{ sireId: horseId }, { damId: horseId }] },
    select: { id: true, name: true },
    orderBy: [{ dateOfBirth: 'asc' }, { id: 'asc' }],
  });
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
