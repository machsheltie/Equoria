/**
 * All offers in one price order (Equoria-aqxv4.1, Q-DESK-1251 A): sale prices and stud fees
 * mixed, a horse offered both ways placed once at the lower of the two.
 *
 * The two prices are two columns, which a Prisma orderBy cannot mix, so the database computes
 * the one price, sorts and pages. Node receives the places of one page (and one more, to know
 * whether another follows), however deep the page is.
 */
import { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { studStatuses } from '../../../constants/schema.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { decodeCursor, encodeCursor, pageWindow } from '../../../utils/paginationHelper.mjs';
import { minBreedingAgeYears, maxBreedingAgeYears } from '../../horses/index.mjs';
import { horseSexFilterValues } from '../../../../packages/database/horseSexCanonical.mjs';
import { escapeLike } from './listingQueryParams.mjs';

const liveStudStatuses = Object.freeze([studStatuses.public, studStatuses.private]);
// On his 3rd birthday a stallion may still be stored as a Colt (Equoria-wa1ze); the ages
// keep younger colts out.
const maleSexes = horseSexFilterValues('Stallion');

/**
 * The horses standing at stud at `now`, the `where` twin of marketTermsOf's rule: stallions
 * from 3 to 20. A younger or retired stallion is never offered, whatever his stored status.
 * One request hands the same `now` to every read and row, so Eastern midnight cannot split it.
 */
export function atStudWhere(now, statuses = liveStudStatuses) {
  return {
    studStatus: { in: statuses },
    sex: { in: maleSexes },
    AND: [
      { dateOfBirth: { lte: birthDateForAge(minBreedingAgeYears, now) } },
      { dateOfBirth: { gt: birthDateForAge(maxBreedingAgeYears + 1, now) } },
    ],
  };
}

const { sql } = Prisma;
/** A birth date for a date-only column, free of the connection's time zone. */
const bornFor = (ageYears, now) =>
  sql`${birthDateForAge(ageYears, now).toISOString().slice(0, 10)}::date`;
const containsName = value => sql`h."name" ILIKE ${`%${escapeLike(value)}%`}`;

/** atStudWhere() in SQL. */
const atStudSql = (statuses, now) => sql`(
  h."studStatus" IN (${Prisma.join(statuses)})
  AND h."sex" IN (${Prisma.join(maleSexes)})
  AND h."dateOfBirth" <= ${bornFor(minBreedingAgeYears, now)}
  AND h."dateOfBirth" > ${bornFor(maxBreedingAgeYears + 1, now)}
)`;

function within(column, min, max) {
  return [
    ...(min !== undefined ? [sql`${column} >= ${min}`] : []),
    ...(max !== undefined ? [sql`${column} <= ${max}`] : []),
  ];
}

/**
 * horseSearchWhere() in SQL, for a search with both sides ticked. The two must name the same
 * horses; horseSearch.integration compares them filter by filter.
 */
function offersWhereSql(p, viewerId, now) {
  const saleSide = [sql`h."forSale"`, ...within(sql`h."salePrice"`, p.minPrice, p.maxPrice)];
  const studSide = [
    atStudSql(p.studStatuses, now),
    ...within(sql`COALESCE(h."studFee", 0)`, p.minStudFee, p.maxStudFee),
  ];
  const and = [
    sql`h."userId" <> ${viewerId}`, // never an ownerless horse either: its owner is null
    sql`((${Prisma.join(saleSide, ' AND ')}) OR (${Prisma.join(studSide, ' AND ')}))`,
  ];
  if (p.horseId !== undefined) {
    and.push(sql`h."id" = ${p.horseId}`);
  }
  if (p.find) {
    const either = [
      ...(p.find.id !== undefined ? [sql`h."id" = ${p.find.id}`] : []),
      ...(p.find.name !== undefined ? [containsName(p.find.name)] : []),
    ];
    and.push(either.length ? sql`(${Prisma.join(either, ' OR ')})` : sql`FALSE`);
  }
  if (p.name) {
    and.push(containsName(p.name));
  }
  if (p.breedId !== undefined) {
    and.push(sql`h."breedId" = ${p.breedId}`);
  }
  if (p.color) {
    and.push(sql`h."phenotype"->>'colorName' = ${p.color}`);
  }
  if (p.sexValues) {
    and.push(sql`LOWER(h."sex") IN (${Prisma.join(p.sexValues.map(sex => sex.toLowerCase()))})`);
  }
  if (p.minAge !== undefined) {
    and.push(sql`h."dateOfBirth" <= ${bornFor(p.minAge, now)}`);
  }
  if (p.maxAge !== undefined) {
    and.push(sql`h."dateOfBirth" > ${bornFor(p.maxAge + 1, now)}`);
  }
  return Prisma.join(and, ' AND ');
}

/**
 * The price a horse is placed by: the lower of the offers it stands for now (LEAST skips the
 * null of an offer not made). A missing price or fee is a legacy 0, placed just below 0; a
 * missing fee beside a sale price of 0 leaves the horse at that 0.
 */
const placePriceSql = now => sql`LEAST(
  CASE WHEN h."forSale" THEN COALESCE(h."salePrice", -1) END,
  CASE WHEN ${atStudSql(liveStudStatuses, now)} THEN COALESCE(
    h."studFee",
    CASE WHEN h."forSale" AND h."salePrice" <= 0 THEN h."salePrice" ELSE -1 END
  ) END
)`;

/** The places after the cursor's: a later price, or the same price and a higher id. */
function afterSql(cursor, descending) {
  const [price, id] = decodeCursor(cursor, ['int', 'int']);
  const beyond = descending ? sql`o."price" < ${price}` : sql`o."price" > ${price}`;
  return sql`WHERE (${beyond} OR (o."price" = ${price} AND o."id" > ${id}))`;
}

/**
 * One page of offers in price order, equal prices by id, the same answer shape as
 * findKeysetPage. A cursor wins over `skip`. A page past the middle of `total` is read from
 * the end (pageWindow).
 *
 * @param {object} tx - a transaction client
 * @param {{ params: object, viewerId: string, now: Date, limit: number, skip?: number, total?: number }} spec
 *   `params` from parseHorseSearch with both sides ticked; `now` the moment `total` was counted at
 * @returns {Promise<{ items: { id: number, price: number }[], pageInfo: { nextCursor: string|null, hasMore: boolean } }>}
 * @throws {InvalidCursorError}
 */
export async function findOfferPricePage(tx, { params, viewerId, now, limit, skip = 0, total }) {
  const descending = params.offerPriceDir === 'desc';
  const window = pageWindow(params.cursor ? { skip: 0, limit } : { skip, limit, total });
  const after = params.cursor ? afterSql(params.cursor, descending) : Prisma.empty;
  const places = await tx.$queryRaw`
    SELECT o."id", o."price"
    FROM (
      SELECT h."id", ${placePriceSql(now)} AS "price"
      FROM "horses" h
      WHERE ${offersWhereSql(params, viewerId, now)}
    ) o
    ${after}
    ORDER BY o."price" ${descending === window.fromEnd ? sql`ASC` : sql`DESC`},
      o."id" ${window.fromEnd ? sql`DESC` : sql`ASC`}
    LIMIT ${window.take}
    OFFSET ${BigInt(window.skip)}`;
  if (window.fromEnd) {
    places.reverse();
  }

  const hasMore = places.length > limit;
  const page = places.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page,
    pageInfo: { nextCursor: hasMore ? encodeCursor([last.price, last.id]) : null, hasMore },
  };
}
