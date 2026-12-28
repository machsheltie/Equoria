/**
 * The Breeding Specialists and the reports they have written (Equoria-omqzc.5), read only.
 *
 * A report stays with the mare, and only her owner of today reads it (Q-DESK-637): anyone else is
 * answered as if it were not there. The specialist never learns who ordered or on which horses
 * (Q-DESK-633 B), so nothing here is for them. The shared client keeps the client, the horses and
 * the snapshot of a report back, so whoever needs one names it.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { jobHoldersWhere } from '../../economy/index.mjs';
import { pairingReportView, savedHorseIds } from './pairingReport.mjs';
import { BookingRefusal, mareNotFound } from './studBookingShared.mjs';

const reportNotFound = Object.freeze({
  success: false,
  message: 'Report not found',
  status: 'fail',
});

/** What `shownReport` needs of a saved report. */
export const reportColumns = Object.freeze({
  id: true,
  createdAt: true,
  snapshot: true,
  specialist: { select: { user: { select: { username: true } } } },
});

const pageOf = ({ page, limit }) => ({ skip: (page - 1) * limit, take: limit });
const paginationOf = ({ page, limit }, total) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
});

/** Saved reports as the mare's owner reads them, with the names of today (staff can rename). */
async function shownReports(client, rows) {
  const ids = [...new Set(rows.flatMap(({ snapshot }) => savedHorseIds(snapshot)))];
  const horses = await client.horse.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true },
  });
  const namesById = new Map(horses.map(({ id, name }) => [id, name]));
  return rows.map(({ id, createdAt, snapshot, specialist }) => ({
    id,
    createdAt,
    ...pairingReportView(snapshot, { specialistName: specialist?.user.username, namesById }),
  }));
}

/**
 * One saved report as the mare's owner reads it. The caller has checked who asks.
 * @param {object} client - Prisma, or the caller's open transaction
 * @param {object} row - `reportColumns` of it
 */
export async function shownReport(client, row) {
  return (await shownReports(client, [row]))[0];
}

/**
 * Who takes orders now, A to Z: a name and a price, nothing else about them (Q-DESK-636). A
 * specialist who is closed still finds themselves, because their own orders are free and work
 * while they are closed to others.
 * @param {string} viewerId
 * @param {{ page: number, limit: number }} paging
 */
export async function listSpecialists(viewerId, paging) {
  const where = {
    user: jobHoldersWhere('breeder', new Date()),
    OR: [{ isOpen: true }, { userId: viewerId }],
  };
  const [rows, total] = await Promise.all([
    prisma.breedingSpecialist.findMany({
      where,
      orderBy: { user: { username: 'asc' } },
      ...pageOf(paging),
      select: { id: true, userId: true, price: true, user: { select: { username: true } } },
    }),
    prisma.breedingSpecialist.count({ where }),
  ]);
  return {
    specialists: rows.map(({ id, userId, price, user }) => ({
      id,
      name: user.username,
      price,
      isYou: userId === viewerId,
    })),
    pagination: paginationOf(paging, total),
  };
}

/**
 * The reports on a mare, newest first, one line each.
 * @param {string} ownerId - the player who asks
 * @param {number} mareId
 * @param {{ page: number, limit: number }} paging
 * @throws {BookingRefusal} when she is not theirs
 */
export async function listMareReports(ownerId, mareId, paging) {
  const mare = await prisma.horse.findFirst({
    where: { id: mareId, userId: ownerId },
    select: { id: true },
  });
  if (!mare) {
    throw new BookingRefusal(404, mareNotFound);
  }
  const where = { mareId, mare: { userId: ownerId } };
  const [rows, total] = await Promise.all([
    prisma.specialistReport.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...pageOf(paging),
      select: reportColumns,
    }),
    prisma.specialistReport.count({ where }),
  ]);
  const reports = (await shownReports(prisma, rows)).map(
    ({ id, createdAt, preparedBy, stallion }) => ({
      id,
      createdAt,
      preparedBy,
      stallionName: stallion.name,
    }),
  );
  return { reports, pagination: paginationOf(paging, total) };
}

/**
 * One report, for the mare's owner.
 * @throws {BookingRefusal} when it is not there, or she is not theirs: the same answer
 */
export async function readReport(ownerId, reportId) {
  const row = await prisma.specialistReport.findFirst({
    where: { id: reportId, mare: { userId: ownerId } },
    select: reportColumns,
  });
  if (!row) {
    throw new BookingRefusal(404, reportNotFound);
  }
  return shownReport(prisma, row);
}
