/**
 * What GET /api/v1/shows and the two create answers send a player about a show
 * (Equoria-54vp8). Every field is named here, in the select and in the answer, so a
 * column added to Show later stays private until it is added to this file.
 */

import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { getSettledShowIds } from '../shows/showSettlementRecovery.mjs';
import { withEntryCounts } from './showEntryCounts.mjs';

/** The statuses a player may ask the list for. */
export const browsableShowStatuses = Object.freeze(['open', 'closed', 'completed']);

/** Every status the schema knows, so a status added later is refused until it is listed above. */
const storedShowStatuses = new Set(
  Prisma.dmmf.datamodel.enums.find(e => e.name === 'ShowStatus').values.map(v => v.name),
);

/** The columns the list reads. No settlement column is among them. */
export const browseShowSelect = Object.freeze({
  id: true,
  name: true,
  description: true,
  discipline: true,
  showType: true,
  status: true,
  levelMin: true,
  levelMax: true,
  entryFee: true,
  prize: true,
  runDate: true,
  openDate: true,
  closeDate: true,
});

/**
 * The shows a player means by one status. A show counts as completed once every
 * placement is paid (completed, with no stagedOrdering left: the same rule as
 * getSettledShowIds). Until then it is closed, and so is a show that is running or
 * held back for the owner.
 */
const showsByStatus = Object.freeze({
  open: { status: 'open' },
  completed: { status: 'completed', stagedOrdering: { equals: Prisma.DbNull } },
  closed: {
    OR: [
      { status: { in: ['closed', 'executing', 'quarantined'] } },
      { status: 'completed', stagedOrdering: { not: Prisma.DbNull } },
    ],
  },
});

/**
 * A status filter the list answers 400 to: anything but a single word, and the
 * internal statuses, which a player only ever sees as closed. 'cancelled' lists
 * nothing instead.
 *
 * A word that is no show status at all is not refused here. It reaches the database
 * and fails there with 500 internalError, as it always has
 * (showControllerErrorCodes.integration.test.mjs).
 *
 * @param {unknown} status
 * @returns {boolean}
 */
export function isRefusedShowStatus(status) {
  if (typeof status !== 'string') {
    return true;
  }
  return (
    storedShowStatuses.has(status) &&
    status !== 'cancelled' &&
    !browsableShowStatuses.includes(status)
  );
}

/** One status word as a filter; an unknown word is passed on for the database to refuse. */
function whereStatus(status) {
  return Object.hasOwn(showsByStatus, status) ? showsByStatus[status] : { status };
}

/**
 * The list's filter. A cancelled show vanishes from every player list, whatever the
 * query asks (P-25m). An empty status means every other show.
 *
 * @param {{ status: string, discipline?: string }} filters status is one of
 *   browsableShowStatuses, or empty; any other word fails in the database
 * @returns {object} a Prisma where
 */
export function browseShowsWhere({ status, discipline }) {
  return {
    AND: [{ status: { not: 'cancelled' } }, ...(status ? [whereStatus(status)] : [])],
    ...(discipline ? { discipline } : {}),
  };
}

function toPlayerShow(show, status) {
  return {
    id: show.id,
    name: show.name,
    description: show.description,
    discipline: show.discipline,
    showType: show.showType,
    status,
    levelMin: show.levelMin,
    levelMax: show.levelMax,
    entryFee: show.entryFee,
    prize: show.prize,
    runDate: show.runDate,
    openDate: show.openDate,
    closeDate: show.closeDate,
  };
}

/** Closed, unless the show is open for entries or fully settled. */
function browseStatus(show, settledIds) {
  if (show.status === 'open') {
    return 'open';
  }
  return settledIds.has(show.id) ? 'completed' : 'closed';
}

/**
 * The list's word for one show already read, for an answer about that show alone.
 *
 * @param {{ id: number, status: string }} show
 * @param {{ client?: object }} [options] a Prisma client
 * @returns {Promise<'open'|'closed'|'completed'>}
 */
export async function playerShowStatus(show, { client = prisma } = {}) {
  const completedIds = show.status === 'completed' ? [show.id] : [];
  return browseStatus(show, new Set(await getSettledShowIds(completedIds, { client })));
}

/**
 * One show in the list.
 *
 * @param {object} show a row read with browseShowSelect and counted by withEntryCounts
 * @param {Set<number>} settledIds the listed shows getSettledShowIds calls settled
 * @returns {object}
 */
function toBrowseShow(show, settledIds) {
  return { ...toPlayerShow(show, browseStatus(show, settledIds)), entryCount: show._count.entries };
}

/**
 * One page of the shows list, soonest close first, and how many shows match.
 *
 * The reads share one snapshot: a show that finishes settling between them is
 * seen as settled by all of them or by none, so the shows listed, the status each is
 * given and the total always agree.
 *
 * @param {object} where from browseShowsWhere
 * @param {{ skip: number, take: number }} page
 * @param {{ client?: object }} [options] a Prisma client
 * @returns {Promise<{ shows: object[], total: number }>}
 */
export async function listBrowseShows(where, { skip, take }, { client = prisma } = {}) {
  return client.$transaction(
    async tx => {
      const rows = await tx.show.findMany({
        where,
        orderBy: { closeDate: 'asc' },
        skip,
        take,
        select: browseShowSelect,
      });
      const total = await tx.show.count({ where });
      const completedIds = rows.filter(row => row.status === 'completed').map(row => row.id);
      const settledIds = new Set(await getSettledShowIds(completedIds, { client: tx }));
      const counted = await withEntryCounts(rows, tx);
      return { shows: counted.map(row => toBrowseShow(row, settledIds)), total };
    },
    // Wait for a free connection as a plain read does; Prisma's own limit is 2 seconds.
    { isolationLevel: 'RepeatableRead', maxWait: 10_000 },
  );
}

/**
 * The show a host or a club president has just created, as the create answers send it:
 * the list's fields and who holds the show.
 *
 * @param {object} show the created Show row
 * @returns {object}
 */
export function toCreatedShow(show) {
  return {
    ...toPlayerShow(show, show.status),
    createdByUserId: show.createdByUserId,
    createdByClubId: show.createdByClubId,
  };
}
