/**
 * All offers in one price order (Equoria-aqxv4.1, Q-DESK-1251 A): sale prices and stud fees
 * mixed, a horse offered both ways placed once at the lower of the two.
 *
 * The two prices are two columns, which one ORDER BY cannot mix. So every offer belongs to
 * exactly one of two lists, each already ordered by its own column, and the page is merged
 * from their heads. Ties go by id. A missing price or fee is a legacy 0: it stands just below 0.
 */
import { studStatuses } from '../../../constants/schema.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { decodeCursor, encodeCursor, keysetWhere } from '../../../utils/paginationHelper.mjs';
import { minBreedingAgeYears, maxBreedingAgeYears } from '../../horses/index.mjs';
import { horseSexFilterValues } from '../../../../packages/database/horseSexCanonical.mjs';

const liveStudStatuses = Object.freeze([studStatuses.public, studStatuses.private]);
// On his 3rd birthday a stallion may still be stored as a Colt (Equoria-wa1ze); the ages
// keep younger colts out.
const maleSexes = horseSexFilterValues('Stallion');
const cursorTypes = ['int?', 'int'];
const int4Limit = 2147483647;

/**
 * The horses standing at stud now, the `where` twin of marketTermsOf's rule: stallions
 * from 3 to 20. A younger or retired stallion is never offered, whatever his stored status.
 */
export function atStudWhere(statuses = liveStudStatuses) {
  return {
    studStatus: { in: statuses },
    sex: { in: maleSexes },
    AND: [
      { dateOfBirth: { lte: birthDateForAge(minBreedingAgeYears) } },
      { dateOfBirth: { gt: birthDateForAge(maxBreedingAgeYears + 1) } },
    ],
  };
}

/** The exact opposite of atStudWhere(), written out because a null status is neither in nor not in. */
function notAtStudWhere() {
  return {
    OR: [
      { studStatus: null },
      { studStatus: { notIn: liveStudStatuses } },
      { sex: { notIn: maleSexes } },
      { dateOfBirth: { gt: birthDateForAge(minBreedingAgeYears) } },
      { dateOfBirth: { lte: birthDateForAge(maxBreedingAgeYears + 1) } },
    ],
  };
}

/** The two lists: offers placed by their sale price, and offers placed by their stud fee. */
function offerLists(horseFields) {
  const salePrice = horseFields.salePrice;
  return [
    {
      column: 'salePrice',
      where: {
        forSale: true,
        OR: [
          notAtStudWhere(),
          { salePrice: null },
          { studFee: { gte: salePrice } },
          { studFee: null, salePrice: { lte: 0 } },
        ],
      },
    },
    {
      column: 'studFee',
      where: {
        AND: [
          atStudWhere(),
          {
            OR: [
              { forSale: null },
              { forSale: false },
              { studFee: { lt: salePrice } },
              { studFee: null, salePrice: { gt: 0 } },
            ],
          },
        ],
      },
    },
  ];
}

/** Lowest first with a missing price first, or the reverse; equal prices by id either way. */
function comparePlaces(dir) {
  const sign = dir === 'asc' ? 1 : -1;
  return (a, b) => {
    if (a.price === b.price) {
      return a.id - b.id;
    }
    if (a.price === null || b.price === null) {
      return a.price === null ? -sign : sign;
    }
    return sign * (a.price - b.price);
  };
}

/**
 * One page of offers in price order, the same answer shape as findKeysetPage.
 *
 * A numbered page reads the prices and ids of every offer before it, never their whole rows.
 *
 * @param {object} tx - a transaction client: every read must see one snapshot
 * @param {{ where: object, dir: 'asc'|'desc', limit: number, cursor?: string, skip?: number, include: object }} spec
 *   `where` must hold only horses for sale or at stud.
 * @returns {Promise<{ items: object[], pageInfo: { nextCursor: string|null, hasMore: boolean } }>}
 * @throws {InvalidCursorError}
 */
export async function findOfferPricePage(tx, { where, dir, limit, cursor, skip = 0, include }) {
  const after = cursor ? decodeCursor(cursor, cursorTypes) : null;
  const passed = after ? 0 : skip;
  const nulls = dir === 'asc' ? 'first' : 'last';

  const places = [];
  for (const list of offerLists(tx.horse.fields)) {
    const sort = [
      { key: list.column, dir, nullable: true, nulls },
      { key: 'id', dir: 'asc' },
    ];
    const rows = await tx.horse.findMany({
      where: { AND: [where, list.where, ...(after ? [keysetWhere(sort, after)] : [])] },
      orderBy: [{ [list.column]: { sort: dir, nulls } }, { id: 'asc' }],
      take: Math.min(passed + limit + 1, int4Limit),
      select: { id: true, [list.column]: true },
    });
    for (const row of rows) {
      places.push({ id: row.id, price: row[list.column] });
    }
  }
  places.sort(comparePlaces(dir));

  const page = places.slice(passed, passed + limit);
  const hasMore = places.length > passed + limit;
  const horses = await tx.horse.findMany({
    where: { id: { in: page.map(place => place.id) } },
    include,
  });
  const byId = new Map(horses.map(horse => [horse.id, horse]));
  const last = page.at(-1);
  return {
    items: page.map(place => byId.get(place.id)),
    pageInfo: {
      nextCursor: hasMore && last ? encodeCursor([last.price, last.id]) : null,
      hasMore,
    },
  };
}
