/**
 * The Marketplace all-horses search query (Equoria-q4uem.9.1).
 *
 * Owner ruling 2026-10-27 (q104): the search covers all horses. The player ticks
 * "for sale", "at stud" or both. It is two searches merged: a horse qualifies when
 * it matches the for-sale side OR the at-stud side, and each price range narrows
 * only its own side. The shared filters (name, breed, gender, color, age) narrow
 * both. A horse that is both for sale and at stud appears once.
 *
 * Q-DESK-1251 A (Equoria-aqxv4.1): with both ticked ("All offers"), sale prices and stud
 * fees share one price order (offerPriceOrder.mjs).
 *
 * Owner ruling 2026-10-28 (q190, Equoria-merxy): color is a dropdown of every coat
 * color in the game, so it is one exact coat color (any case), never part of a name.
 *
 * Everything is validated here, before Prisma: a refusal throws BadQuery and the
 * controller answers with a 400 and the standard body.
 */
import prisma from '../../../../packages/database/prismaClient.mjs';
import { studStatuses } from '../../../constants/schema.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { clampLimit, findKeysetPage } from '../../../utils/paginationHelper.mjs';
import { canonicalCoatColorName } from '../../horses/index.mjs';
import { withoutUnsettledStatGains } from '../../users/index.mjs';
import { horseSexFilterValues } from '../../../../packages/database/horseSexCanonical.mjs';
import { BadQuery, boundedInt, escapeLike, ownValue, single } from './listingQueryParams.mjs';
import { atStudWhere, findOfferPricePage } from './offerPriceOrder.mjs';

const maxText = 100;
// Bounds that keep the query values valid for Prisma (int4) and for birthDateForAge.
const int4Limit = 2147483647;
const maxAgeLimit = 1000;
const studModes = Object.freeze({ public: studStatuses.public, private: studStatuses.private });

const idAsc = { key: 'id', dir: 'asc', type: 'int' };
const saleCol = dir => ({ key: 'salePrice', dir, type: 'int', nullable: true });
// A null studFee is a legacy 0, so it sorts with the cheapest.
const feeCol = dir => ({
  key: 'studFee',
  dir,
  type: 'int',
  nullable: true,
  nulls: dir === 'asc' ? 'first' : 'last',
});
// All horses: horses for sale come before the rest.
const saleFirst = { key: 'forSale', dir: 'desc', type: 'bool', nullable: true, nulls: 'last' };

/**
 * The order for a sort name given which sides are ticked: `sort` is a column order, and
 * `offerPriceDir` replaces it when sale prices and stud fees are mixed.
 */
function orderFor(name, { forSale, atStud }) {
  const price = dir => {
    if (forSale && atStud) {
      return { offerPriceDir: dir };
    }
    if (!forSale && !atStud) {
      return { sort: [saleFirst, saleCol(dir), feeCol(dir), idAsc] };
    }
    return { sort: [forSale ? saleCol(dir) : feeCol(dir), idAsc] };
  };
  const table = {
    newest: () => ({
      sort: [{ key: 'createdAt', dir: 'desc', type: 'date', nullable: true }, idAsc],
    }),
    // The birth date, as the age filter reads it: the stored age changes once a night.
    youngest: () => ({ sort: [{ key: 'dateOfBirth', dir: 'desc', type: 'date' }, idAsc] }),
    priceAsc: () => price('asc'),
    priceDesc: () => price('desc'),
  };
  return ownValue(table, name, 'sort')();
}

/** The chosen coat color in its own spelling, or undefined for any color. */
function coatColor(query) {
  const value = text(query, 'color');
  if (value === undefined) {
    return undefined;
  }
  const color = canonicalCoatColorName(value);
  if (!color) {
    throw new BadQuery('That color is not a coat color in the game');
  }
  return color;
}

function flag(query, key) {
  const value = single(query, key);
  if (value === undefined || value === '') {
    return false;
  }
  if (value !== 'true' && value !== 'false') {
    throw new BadQuery(`${key} must be true or false`);
  }
  return value === 'true';
}

function text(query, key) {
  const value = single(query, key)?.trim();
  if (value && value.length > maxText) {
    throw new BadQuery(`${key} is too long`);
  }
  // The database refuses any text with a NUL in it.
  if (value?.includes('\0')) {
    throw new BadQuery(`${key} holds a character no name can have`);
  }
  return value || undefined;
}

/**
 * The one search box: "#123" is that horse number, bare digits are the number or a part of
 * a name, anything else is a part of a name. A number past the column's range is no horse's.
 */
function parseFind(value) {
  if (value === undefined) {
    return undefined;
  }
  const [, hash, digits] = /^(#?)(\d+)$/.exec(value) ?? [];
  const id = digits !== undefined && Number(digits) <= int4Limit ? Number(digits) : undefined;
  return { id, name: hash ? undefined : value };
}

/** Validate the whole query up front. */
export function parseHorseSearch(query) {
  const forSale = flag(query, 'forSale');
  const atStud = flag(query, 'atStud');
  const horseId = boundedInt(query, 'horseId', int4Limit);
  if (horseId !== undefined && horseId < 1) {
    throw new BadQuery('horseId must be at least 1');
  }
  const studMode = single(query, 'studMode');
  const sex = text(query, 'sex');
  let sexValues;
  if (sex) {
    try {
      sexValues = horseSexFilterValues(sex);
    } catch {
      throw new BadQuery('That sex is not one the market offers');
    }
  }
  return {
    forSale,
    atStud,
    horseId,
    studStatuses: studMode
      ? [ownValue(studModes, studMode, 'stud mode')]
      : Object.values(studModes),
    find: parseFind(text(query, 'find')),
    name: text(query, 'name'),
    breedId: boundedInt(query, 'breedId', int4Limit),
    color: coatColor(query),
    sexValues,
    minAge: boundedInt(query, 'minAge', maxAgeLimit),
    maxAge: boundedInt(query, 'maxAge', maxAgeLimit),
    minPrice: boundedInt(query, 'minPrice', int4Limit),
    maxPrice: boundedInt(query, 'maxPrice', int4Limit),
    minStudFee: boundedInt(query, 'minStudFee', int4Limit),
    maxStudFee: boundedInt(query, 'maxStudFee', int4Limit),
    page: boundedInt(query, 'page', int4Limit),
    limit: boundedInt(query, 'limit', int4Limit),
    cursor: single(query, 'cursor'),
    ...orderFor(single(query, 'sort') ?? 'newest', { forSale, atStud }),
  };
}

const range = (min, max) => ({
  ...(min !== undefined ? { gte: min } : {}),
  ...(max !== undefined ? { lte: max } : {}),
});

/**
 * The Prisma `where` for a parsed search, as seen by `viewerId`. A filter added here is also
 * added to offersWhereSql (offerPriceOrder.mjs), which orders the same horses by price.
 *
 * Owner ruling 2026-12-04 (Equoria-h3b6u / BF-02): when neither `forSale` nor
 * `atStud` is ticked, the search spans ALL owned horses in Equoria (regardless
 * of sale/stud status or owner), supporting lookup by name, horseId, breed,
 * sex, color, and age. When `forSale` and/or `atStud` is ticked, marketplace
 * listing mode applies (other players' horses matching the ticked market sides).
 */
export function horseSearchWhere(p, viewerId, now) {
  const isMarketFilter = p.forSale || p.atStud;
  // Ownerless (erased) horses are never listed; marketplace listing mode hides
  // the viewer's own horses so players cannot buy their own listings.
  const and = [{ userId: { not: null } }];
  if (isMarketFilter) {
    and.push({ userId: { not: viewerId } });
  }
  if (p.horseId !== undefined) {
    and.push({ id: p.horseId });
  }
  if (p.find) {
    // An empty id list matches no horse; Prisma would drop an empty OR and match them all.
    and.push({
      OR: [
        { id: { in: p.find.id !== undefined ? [p.find.id] : [] } },
        ...(p.find.name !== undefined
          ? [{ name: { contains: escapeLike(p.find.name), mode: 'insensitive' } }]
          : []),
      ],
    });
  }
  if (p.name) {
    and.push({ name: { contains: escapeLike(p.name), mode: 'insensitive' } });
  }
  if (p.breedId !== undefined) {
    and.push({ breedId: p.breedId });
  }
  if (p.color) {
    and.push({ phenotype: { path: ['colorName'], equals: p.color } });
  }
  if (p.sexValues) {
    and.push({ OR: p.sexValues.map(value => ({ sex: { equals: value, mode: 'insensitive' } })) });
  }
  // Game-year age convention (birthDateForAge): at least minAge old means born on or
  // before that date; at most maxAge means born after the maxAge + 1 date.
  if (p.minAge !== undefined) {
    and.push({ dateOfBirth: { lte: birthDateForAge(p.minAge, now) } });
  }
  if (p.maxAge !== undefined) {
    and.push({ dateOfBirth: { gt: birthDateForAge(p.maxAge + 1, now) } });
  }

  if (isMarketFilter) {
    const sides = [];
    if (p.forSale) {
      const price = range(p.minPrice, p.maxPrice);
      sides.push({ forSale: true, ...(Object.keys(price).length ? { salePrice: price } : {}) });
    }
    if (p.atStud) {
      const stud = atStudWhere(now, p.studStatuses);
      const fee = range(p.minStudFee, p.maxStudFee);
      if (Object.keys(fee).length) {
        // A null studFee is a legacy 0.
        const zeroInRange = (fee.gte ?? 0) <= 0 && (fee.lte ?? 0) >= 0;
        stud.AND.push(
          zeroInRange ? { OR: [{ studFee: fee }, { studFee: null }] } : { studFee: fee },
        );
      }
      sides.push(stud);
    }
    and.push({ OR: sides });
  }
  return { AND: and };
}

// Of a parent, only what the row names: its number and its name.
const parentSelect = { select: { id: true, name: true } };
/** The relations a search row is made from; the shortlist reads them too. */
export const rowInclude = {
  breed: { select: { name: true } },
  user: { select: { username: true } },
  sire: parentSelect,
  dam: parentSelect,
};

/** The horses at these places of the order, whole. */
async function horsesAt(tx, places) {
  const horses = await tx.horse.findMany({
    where: { id: { in: places.map(place => place.id) } },
    include: rowInclude,
  });
  const byId = new Map(horses.map(horse => [horse.id, horse]));
  return places.map(place => byId.get(place.id));
}

/**
 * One page of the search. A stat point of a show still paying its placements is left out
 * (Equoria-54vp8), except on the viewer's own horses. All reads share one snapshot: a page past
 * the middle is read from the end (Equoria-aqxv4.4), which is right only for the exact total.
 * The order is read by its own columns first: whole horses are too wide to sort by the thousand.
 *
 * @param {object} params - from parseHorseSearch
 * @param {string} viewerId
 * @param {{ client?: object, now?: Date }} [options] a Prisma client, and the one moment
 *   every age in this search is read at
 * @returns {Promise<{ items: object[], total: number|undefined, pageInfo: { nextCursor: string|null, hasMore: boolean } }>}
 *   `total` is how many horses match; a cursor page has none
 */
export function horseSearchPage(params, viewerId, { client = prisma, now = new Date() } = {}) {
  const limit = clampLimit(params.limit);
  return client.$transaction(
    async tx => {
      const skip = (Math.max(1, params.page || 1) - 1) * limit;
      const where = horseSearchWhere(params, viewerId, now);
      const total = params.cursor ? undefined : await tx.horse.count({ where });
      const { items, pageInfo } = params.offerPriceDir
        ? await findOfferPricePage(tx, { params, viewerId, now, limit, skip, total })
        : await findKeysetPage(args => tx.horse.findMany(args), {
            where,
            sort: params.sort,
            limit,
            cursor: params.cursor,
            skip,
            total,
            extra: { select: Object.fromEntries(params.sort.map(({ key }) => [key, true])) },
          });
      const horses = await withoutUnsettledStatGains(tx, await horsesAt(tx, items), {
        exceptOwnerId: viewerId,
      });
      return { items: horses, total, pageInfo };
    },
    // Wait for a free connection as a plain read does; Prisma's own limit is 2 seconds.
    { isolationLevel: 'RepeatableRead', maxWait: 10_000 },
  );
}
