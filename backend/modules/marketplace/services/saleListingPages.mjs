/**
 * The two books of the Sale Catalog: the player's own listings and own sales, kept out of
 * the controller so it stays under the file-size ratchet (Equoria-cmw85.22, Equoria-aqxv4.1).
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { findKeysetPage, readKeysetParams } from '../../../utils/paginationHelper.mjs';
import { liveHorseSex } from '../../../utils/horseAge.mjs';
import { marketTermsOf } from '../../horses/index.mjs';
import { boundedInt } from './listingQueryParams.mjs';
import { atStudWhere } from './offerPriceOrder.mjs';

const listingsPerPage = 30;
// Keeps the row offset of the last page inside a Postgres int.
const maxListingsPage = 1_000_000;

const listingSelect = {
  id: true,
  name: true,
  age: true,
  sex: true,
  dateOfBirth: true,
  imageUrl: true,
  forSale: true,
  salePrice: true,
  breed: { select: { name: true } },
};

const listingRow = (horse, now) => ({
  id: horse.id,
  name: horse.name,
  breed: horse.breed?.name ?? 'Unknown',
  age: horse.age,
  sex: liveHorseSex(horse, now),
  imageUrl: horse.imageUrl,
});

/** The asked page of My listings, or undefined when none is asked for. Throws BadQuery. */
export function parseListingsPage(query) {
  const page = boundedInt(query, 'page', maxListingsPage);
  return page === undefined ? undefined : Math.max(1, page);
}

/** Every horse the player has for sale, latest change first: the present page's list. */
export async function findSaleListings(userId) {
  const horses = await prisma.horse.findMany({
    where: { userId, forSale: true },
    select: listingSelect,
    orderBy: { updatedAt: 'desc' },
  });
  return horses.map(horse => ({ ...listingRow(horse), salePrice: horse.salePrice }));
}

/**
 * One page of the player's horses for sale and at stud together. Newest horse first: the
 * order must not move when care or a nightly job writes to a listed horse.
 *
 * @param {string} userId
 * @param {number} page - from parseListingsPage
 */
export async function findMyListingsPage(userId, page) {
  const now = new Date(); // one moment for the choice and the rows
  const where = { userId, OR: [{ forSale: true }, atStudWhere(now)] };
  const [horses, total] = await prisma.$transaction([
    prisma.horse.findMany({
      where,
      select: { ...listingSelect, studStatus: true, studFee: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * listingsPerPage,
      take: listingsPerPage,
    }),
    prisma.horse.count({ where }),
  ]);
  return {
    listings: horses.map(horse => ({ ...listingRow(horse, now), ...marketTermsOf(horse, now) })),
    pagination: {
      page,
      limit: listingsPerPage,
      total,
      totalPages: Math.ceil(total / listingsPerPage),
    },
  };
}

/**
 * One page of a player's buy and sell history: newest sale first, ties by id,
 * 100 per page (default and maximum).
 *
 * @param {string} userId
 * @param {Record<string, unknown>} query - req.query
 * @returns {Promise<{ sales: object[], pageInfo: object }>}
 * @throws {InvalidCursorError}
 */
export async function findSaleHistoryPage(userId, query) {
  const { limit, cursor, skip } = readKeysetParams(query, { def: 100, max: 100 });
  const { items: sales, pageInfo } = await findKeysetPage(args => prisma.horseSale.findMany(args), {
    where: { OR: [{ sellerId: userId }, { buyerId: userId }] },
    sort: [
      { key: 'soldAt', dir: 'desc', type: 'date' },
      { key: 'id', dir: 'desc', type: 'int' },
    ],
    limit,
    cursor,
    skip,
    extra: {
      include: {
        seller: { select: { username: true } },
        buyer: { select: { username: true } },
        horse: { select: { id: true, imageUrl: true, breed: { select: { name: true } } } },
      },
    },
  });
  return { sales, pageInfo };
}
