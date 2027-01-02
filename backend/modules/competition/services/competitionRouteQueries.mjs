/**
 * Competition route data-access helpers
 *
 * Wraps the prisma calls used by competitionRoutes.mjs so the routes layer
 * no longer imports prisma directly (Equoria-becrm).
 *
 * `enterShowDeferredTx` is this route's name for the one show-entry
 * transaction, shows/showEntryTx.enterShowTx (consolidated in Equoria-mwjst).
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { withoutUnsettledStatGains } from '../../users/index.mjs';
import { enterShowTx } from '../shows/showEntryTx.mjs';
import { toShowListItem } from './showListView.mjs';
import {
  decodeCursor,
  findKeysetPage,
  InvalidCursorError,
} from '../../../utils/paginationHelper.mjs';
import { maxPostgresInt } from '../../../constants/postgresInt.mjs';

/**
 * One page of shows, soonest first, on the keyset convention (Equoria-cmw85.19):
 * ties on runDate are broken by id, so shows that run at the same moment keep
 * their places between requests. A `cursor` continues after the previous page's
 * last show; without one, `skip` is the legacy offset. `total` stays as it was,
 * for the numbered-page client. Each show is mapped to the fields the Arena cards
 * read, with its real entry count (Equoria-fyoca).
 *
 * `readMore(rows)` adds further fields to the page's shows (Equoria-r29zc): it gets the rows as read,
 * with the event class and key that are never sent, and resolves to a Map of fields by show id.
 *
 * @throws {InvalidCursorError} on a cursor that cannot be decoded
 */
export async function listShowsPaginated({ where, skip, limit, cursor, readMore }) {
  const [{ items: shows, pageInfo }, total] = await Promise.all([
    findKeysetPage(args => prisma.show.findMany(args), {
      where,
      sort: [
        { key: 'runDate', dir: 'asc', type: 'date' },
        { key: 'id', dir: 'asc', type: 'int' },
      ],
      limit,
      skip,
      cursor,
      extra: {
        include: {
          _count: { select: { entries: true } },
          registryBreed: { select: { name: true } },
        },
        // Read for toShowListItem, which words them and never sends them (Equoria-3siaj.6).
        omit: { prestigeEventClass: false, prestigeOccurrenceKey: false, registryBreedId: false },
      },
    }),
    prisma.show.count({ where }),
  ]);
  const more = await readMore(shows);
  return {
    shows: shows.map(show => ({ ...toShowListItem(show), ...more.get(show.id) })),
    total,
    pageInfo,
  };
}

/**
 * How many entries this player made on each of these shows (Equoria-r29zc). The entrant counts,
 * as in the major events' list: a horse sold after it entered stays its seller's entry (q256).
 *
 * @param {number[]} showIds
 * @param {string} userId
 * @returns {Promise<Map<number, number>>} no key for a show without one
 */
export async function countEntriesOfPlayer(showIds, userId) {
  const rows = await prisma.showEntry.groupBy({
    by: ['showId'],
    where: { showId: { in: showIds }, userId },
    _count: { _all: true },
  });
  return new Map(rows.map(({ showId, _count }) => [showId, _count._all]));
}

export function getShowMetadata(showId) {
  return prisma.show.findUnique({
    where: { id: showId },
    select: {
      id: true,
      name: true,
      discipline: true,
      entryFee: true,
      status: true,
      closeDate: true,
    },
  });
}

/**
 * A show's entered field with what the level and top stats are worked out from. Any player may
 * read it, so a stat point of a show still paying its placements is left out (Equoria-54vp8),
 * except on the viewer's own horses. Both reads share one snapshot.
 *
 * @param {number} showId
 * @param {string} viewerId
 * @param {{ client?: object }} [options] a Prisma client
 */
export function getShowEntriesWithHorseStats(showId, viewerId, { client = prisma } = {}) {
  return client.$transaction(async tx => {
    const entries = await tx.showEntry.findMany({
      where: { showId },
      // By time of entry; the pages go by entry id (fieldPageSort).
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: fieldEntrySelect,
    });
    return withSettledHorses(tx, entries, viewerId);
  }, fieldSnapshot);
}

/**
 * One page of that field by the same rule, in the order of fieldPageSort (Equoria-71g96).
 * `entryCount` is the whole field and `yourEntered` the entries in it this player made, in the
 * page's snapshot.
 *
 * @param {number} showId
 * @param {string} viewerId
 * @param {{ limit: number, cursor: string|null }} page `limit` and `cursor` of readKeysetParams
 * @param {{ client?: object }} [options] a Prisma client
 * @throws {InvalidCursorError} on a cursor that is not one of this show's
 */
export async function getShowEntriesPage(
  showId,
  viewerId,
  { limit, cursor },
  { client = prisma } = {},
) {
  const after = cursor ? readFieldCursor(cursor, showId) : null;
  return client.$transaction(async tx => {
    const { items, pageInfo } = await findKeysetPage(args => tx.showEntry.findMany(args), {
      where: { showId },
      sort: fieldPageSort,
      limit,
      cursor: after,
      extra: { select: fieldEntrySelect },
    });
    return {
      entries: await withSettledHorses(tx, items, viewerId),
      pageInfo: {
        ...pageInfo,
        nextCursor: pageInfo.nextCursor && fieldCursorPrefix + pageInfo.nextCursor,
      },
      entryCount: await tx.showEntry.count({ where: { showId } }),
      yourEntered: await tx.showEntry.count({ where: { showId, userId: viewerId } }),
    };
  }, fieldSnapshot);
}

// Wait for a free connection as a plain read does; Prisma's own limit is 2 seconds.
const fieldSnapshot = { isolationLevel: 'RepeatableRead', maxWait: 10_000 };

// First entered first, by the entry id: enterShowTx takes it while it holds the show's row, so
// within a show a later commit always has the higher id and no cursor can pass an entry still
// being made. `createdAt` promises less: it is a clock's reading, which can step back, and the
// column's own default is the start of the transaction, before the lock is waited for.
// The show is the same on every row: it ties a cursor to its own show.
const fieldPageSort = [
  { key: 'showId', dir: 'asc', type: 'int' },
  { key: 'id', dir: 'asc', type: 'int' },
];

// Names this list: another list's cursor can hold two whole numbers too, such as the sale
// list's price and horse id.
const fieldCursorPrefix = 'entrants:';

/**
 * The keyset cursor inside the one the client sent. One of another list or another show, or
 * with an id no column can hold, is refused.
 */
function readFieldCursor(cursor, showId) {
  if (typeof cursor !== 'string' || !cursor.startsWith(fieldCursorPrefix)) {
    throw new InvalidCursorError();
  }
  const keysetCursor = cursor.slice(fieldCursorPrefix.length);
  const [cursorShowId, entryId] = decodeCursor(
    keysetCursor,
    fieldPageSort.map(({ type }) => type),
  );
  if (cursorShowId !== showId || entryId < 1 || entryId > maxPostgresInt) {
    throw new InvalidCursorError();
  }
  return keysetCursor;
}

async function withSettledHorses(tx, entries, viewerId) {
  const horses = await withoutUnsettledStatGains(
    tx,
    entries.map(entry => entry.horse),
    { exceptOwnerId: viewerId },
  );
  return entries.map((entry, index) => ({ ...entry, horse: horses[index] }));
}

const fieldEntrySelect = {
  id: true,
  showId: true, // for the cursor
  createdAt: true,
  // The player who entered the horse: the show settles to them even if the
  // horse is sold mid-window (owner ruling q256, Equoria-bm9ag).
  user: { select: { id: true, username: true } },
  horse: {
    select: {
      id: true,
      userId: true, // for the unsettled-gain rule; never sent
      name: true,
      breed: { select: { name: true } },
      precision: true,
      strength: true,
      speed: true,
      agility: true,
      intelligence: true,
      stamina: true,
      balance: true,
      flexibility: true,
      obedience: true,
      focus: true,
      // The level reads the scorer's flat score: training and tack count
      // (Equoria-n56bt).
      disciplineScores: true,
      tack: true,
    },
  },
};

// A conformation entry needs a groom (validated only by the conformation entry
// route); a groomless entry would fail settlement for the whole show.
export const conformationEntryOnlyMessage =
  'Conformation shows take entries through the conformation entry, where a groom presents the horse.';

// A club team event is entered as one part of a team (Equoria-t6jpd), never horse by horse.
export const teamEntryOnlyMessage =
  'This is a club team event. Horses enter it with a club team, not one by one.';

export function getShowForEntry(showId) {
  return prisma.show.findUnique({
    where: { id: showId },
    select: {
      id: true,
      showType: true,
      // Equoria-576c0 B9: C12 (Gaited shows need gaiting).
      discipline: true,
      status: true,
      openDate: true,
      closeDate: true,
      entryFee: true,
      createdByUserId: true,
      // Equoria-g8qg0: the advertised level bracket, enforced at entry.
      levelMin: true,
      levelMax: true,
    },
  });
}

export async function hasExistingShowEntry(showId, horseId) {
  const row = await prisma.showEntry.findFirst({
    where: { showId, horseId },
    select: { id: true },
  });
  return row !== null;
}

/**
 * POST /api/v1/competition/enter's (and the conformation entry's) name for the
 * one show-entry transaction, showEntryTx.enterShowTx (Equoria-mwjst: both
 * entry routes run the same body, so wallet debit, escrow credit, feeEscrow,
 * feePaid, the ShowEntry and both ledger rows are identical on either path).
 *
 * `prepareEntry(tx)` is the conformation entry's in-transaction rules; it
 * returns the presenting groom (Equoria-mwjst).
 */
export function enterShowDeferredTx({ show, showId, horseId, userId, prepareEntry = null }) {
  return enterShowTx({ show, showId, horseId, userId, prepareEntry });
}
