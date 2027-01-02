/**
 * 📄 Pagination Helper Utilities
 *
 * Standardized pagination utilities for all list endpoints
 * Features:
 * - Parse and validate pagination query parameters
 * - Build paginated responses with metadata
 * - Enforce maximum limits to prevent over-fetching
 * - Calculate pagination metadata (total pages, has next/prev, etc.)
 *
 * Usage in controllers:
 * ```javascript
 * import { parsePaginationParams, buildPaginatedResponse } from '../utils/paginationHelper.mjs';
 *
 * const { page, limit, skip } = parsePaginationParams(req, { maxLimit: 100 });
 * const [horses, total] = await Promise.all([
 *   prisma.horse.findMany({ skip, take: limit }),
 *   prisma.horse.count()
 * ]);
 * return buildPaginatedResponse(res, horses, { page, limit, total });
 * ```
 */

import { maxPostgresInt } from '../constants/postgresInt.mjs';
import logger from './logger.mjs';

/**
 * Default pagination configuration
 */
export const paginationDefaults = {
  defaultPage: 1,
  defaultLimit: 20,
  maxLimit: 100,
  minLimit: 1,
};

/**
 * Parse pagination parameters from request query
 *
 * @param {Object} req - Express request object
 * @param {Object} options - Pagination options
 * @param {number} options.defaultPage - Default page number (default: 1)
 * @param {number} options.defaultLimit - Default page size (default: 20)
 * @param {number} options.maxLimit - Maximum page size (default: 100)
 * @param {number} options.minLimit - Minimum page size (default: 1)
 * @returns {Object} Parsed pagination params { page, limit, skip, offset }
 *
 * @example
 * // Request: GET /api/horses?page=2&limit=50
 * const { page, limit, skip } = parsePaginationParams(req);
 * // Returns: { page: 2, limit: 50, skip: 50, offset: 50 }
 */
export function parsePaginationParams(req, options = {}) {
  const {
    defaultPage = paginationDefaults.defaultPage,
    defaultLimit = paginationDefaults.defaultLimit,
    maxLimit = paginationDefaults.maxLimit,
    minLimit = paginationDefaults.minLimit,
  } = options;

  // Parse page parameter
  let page = parseInt(req.query.page, 10);
  if (isNaN(page) || page < 1) {
    page = defaultPage;
    if (req.query.page) {
      logger.debug(
        `[paginationHelper] Invalid page parameter "${req.query.page}", using default: ${defaultPage}`,
      );
    }
  }

  // Parse limit parameter
  let limit = parseInt(req.query.limit, 10);
  if (isNaN(limit) || limit < minLimit) {
    limit = defaultLimit;
    if (req.query.limit) {
      logger.debug(
        `[paginationHelper] Invalid limit parameter "${req.query.limit}", using default: ${defaultLimit}`,
      );
    }
  }

  // Enforce maximum limit to prevent over-fetching
  if (limit > maxLimit) {
    logger.debug(
      `[paginationHelper] Limit ${limit} exceeds maximum ${maxLimit}, capping to ${maxLimit}`,
    );
    limit = maxLimit;
  }

  // Calculate skip/offset
  const skip = (page - 1) * limit;

  return {
    page,
    limit,
    skip,
    offset: skip, // Alias for skip
  };
}

/**
 * Build pagination metadata
 *
 * @param {number} page - Current page number
 * @param {number} limit - Page size
 * @param {number} total - Total number of records
 * @returns {Object} Pagination metadata
 */
export function buildPaginationMetadata(page, limit, total) {
  const totalPages = Math.ceil(total / limit);
  const hasNextPage = page < totalPages;
  const hasPrevPage = page > 1;

  return {
    currentPage: page,
    pageSize: limit,
    totalRecords: total,
    totalPages,
    hasNextPage,
    hasPrevPage,
    nextPage: hasNextPage ? page + 1 : null,
    prevPage: hasPrevPage ? page - 1 : null,
    startRecord: total > 0 ? (page - 1) * limit + 1 : 0,
    endRecord: Math.min(page * limit, total),
  };
}

/**
 * Build paginated API response
 *
 * @param {Object} res - Express response object
 * @param {Array} data - Array of records for current page
 * @param {Object} params - Pagination parameters
 * @param {number} params.page - Current page number
 * @param {number} params.limit - Page size
 * @param {number} params.total - Total number of records
 * @param {Object} additionalMeta - Additional metadata to include in response
 * @param {Object} topLevel - Further top-level keys for the body (e.g. the keyset `pageInfo`)
 * @returns {Object} Express response
 *
 * @example
 * return buildPaginatedResponse(res, horses, {
 *   page: 1,
 *   limit: 20,
 *   total: 500
 * }, { cached: true });
 */
export function buildPaginatedResponse(res, data, params, additionalMeta = {}, topLevel = {}) {
  const { page, limit, total } = params;

  const pagination = buildPaginationMetadata(page, limit, total);

  return res.status(200).json({
    success: true,
    data,
    pagination,
    ...topLevel,
    meta: {
      ...additionalMeta,
      timestamp: new Date().toISOString(),
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Keyset (cursor) pagination: THE convention for list endpoints (Equoria-cmw85.19)
//
// The offset helpers above skip or repeat rows when rows are written between page
// fetches and degrade with depth; most of them also order by a non-unique column,
// so two rows tied on it can swap places between requests. New and migrated list
// endpoints use the contract below. The design note this implements was retired with docs/design;
// this comment is now its home.
//
//  1. ORDERING. Every paginated orderBy ends in the row's unique id:
//     [...domainSort, { id: dir }]. Ties on the domain sort are then broken the same
//     way on every request.
//  2. CURSOR. Opaque to clients: "c1:" + base64url(JSON array of the last row's
//     sort values, id last). Dates travel as ISO strings, BigInts as strings; the
//     sort spec says how to read each back. An undecodable cursor is a 400
//     (InvalidCursorError), never a silently restarted list.
//  3. QUERY. A keyset predicate (the OR-ladder of keysetWhere, which handles mixed
//     directions) and `take: limit + 1` to learn hasMore without a count.
//  4. PARAMS. ?cursor and ?limit; limit defaults to 20 and is capped at 100 by ONE
//     clamp, clampLimit. The older ?page / ?offset keep working during migration;
//     a cursor wins when both are sent.
//  5. ENVELOPE. { items, pageInfo: { nextCursor, hasMore } }. A total is optional
//     and separate: only numbered-page screens (leaderboards, marketplace, forum)
//     need it, and it belongs behind a cache. Endpoints migrated before the
//     envelope is wanted by their clients keep their existing keys and add `pageInfo`.
//  6. EXCEPTION. groupBy aggregate leaderboards cannot use a row cursor; they keep
//     skip/take but must order with a unique tiebreak, sit behind a cache, and use
//     bounded counts.
//
// Endpoints still on offset pagination are listed on Equoria-cmw85.19.
// ─────────────────────────────────────────────────────────────────────────────

export const cursorPrefix = 'c1:';

/** Thrown for a cursor that cannot be decoded; the message is safe to show a client. */
export class InvalidCursorError extends Error {
  constructor(message = 'Invalid cursor') {
    super(message);
    this.name = 'InvalidCursorError';
    this.status = 400;
  }
}

/**
 * The one page-size clamp (default 20, max 100): a missing, non-numeric or
 * non-positive limit becomes the default, a large one the maximum.
 *
 * @param {unknown} raw
 * @param {{ def?: number, max?: number }} [options]
 * @returns {number}
 */
export function clampLimit(raw, { def = 20, max = 100 } = {}) {
  const n = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(n) || n < 1) {
    return def;
  }
  return Math.min(n, max);
}

const minPostgresInt = -maxPostgresInt - 1;
const maxPostgresBigInt = 9223372036854775807n;

// Each reader answers undefined for a value its column cannot be compared with (Equoria-2wuce):
// the database would fail the query on it, and that is a forged cursor, not a server fault.
const cursorValueReaders = {
  bool: v => (typeof v === 'boolean' ? v : undefined),
  int: v => (Number.isInteger(v) && v >= minPostgresInt && v <= maxPostgresInt ? v : undefined),
  bigint: v => {
    const n = typeof v === 'string' && /^-?\d+$/.test(v) ? BigInt(v) : undefined;
    return n !== undefined && n >= -maxPostgresBigInt - 1n && n <= maxPostgresBigInt
      ? n
      : undefined;
  },
  // The database refuses any text with a NUL or half a character (a lone surrogate) in it.
  string: v => (typeof v === 'string' && v.isWellFormed() && !v.includes('\0') ? v : undefined),
  date: v => {
    const d = typeof v === 'string' ? new Date(v) : null;
    // An unreadable date has a NaN year, which fails both comparisons.
    const year = d?.getUTCFullYear();
    return year >= 0 && year <= 9999 ? d : undefined;
  },
};

/** One sort value in cursor form: Date -> ISO string, BigInt -> string. */
function toCursorValue(value) {
  if (value instanceof Date) {
    return value.toISOString();
  }
  return typeof value === 'bigint' ? value.toString() : value;
}

/**
 * @param {Array<Date|number|bigint|string>} values - the last row's sort values, id last
 * @returns {string}
 */
export function encodeCursor(values) {
  return (
    cursorPrefix + Buffer.from(JSON.stringify(values.map(toCursorValue))).toString('base64url')
  );
}

/**
 * @param {unknown} cursor
 * @param {Array<'bool'|'int'|'bigint'|'string'|'date'|'int?'|'bigint?'|'string?'|'date?'>} types - the type of each sort value, id last ('?' = the column may be null)
 * @returns {Array<Date|number|bigint|string>}
 * @throws {InvalidCursorError} on a wrong prefix, bad encoding, wrong length, wrong value type
 *   or a value the database cannot take
 */
export function decodeCursor(cursor, types) {
  if (typeof cursor !== 'string' || !cursor.startsWith(cursorPrefix)) {
    throw new InvalidCursorError();
  }
  let parsed;
  try {
    parsed = JSON.parse(
      Buffer.from(cursor.slice(cursorPrefix.length), 'base64url').toString('utf8'),
    );
  } catch {
    throw new InvalidCursorError();
  }
  if (!Array.isArray(parsed) || parsed.length !== types.length) {
    throw new InvalidCursorError();
  }
  return parsed.map((value, i) => {
    // A trailing '?' marks a nullable sort column: null is a legal value there.
    const nullable = types[i].endsWith('?');
    const read =
      nullable && value === null ? null : cursorValueReaders[types[i].replace(/\?$/, '')]?.(value);
    if (read === undefined) {
      throw new InvalidCursorError();
    }
    return read;
  });
}

/**
 * The condition "after `value`" on one sort key, or null when no row can follow it.
 * NULLs sort as Postgres puts them (last ascending, first descending) unless the entry
 * says `nulls: 'first' | 'last'`. Booleans have no lt/gt filter in Prisma: equality.
 */
function afterOnKey({ key, dir, nullable, nulls }, value) {
  const desc = dir === 'desc';
  const nullsFirst = nulls ? nulls === 'first' : desc;
  if (value === null) {
    return nullsFirst ? { [key]: { not: null } } : null;
  }
  const nullsFollow = nullable && !nullsFirst;
  if (typeof value === 'boolean' && desc !== value) {
    return nullsFollow ? { [key]: null } : null;
  }
  const beyond =
    typeof value === 'boolean' ? { [key]: !value } : { [key]: { [desc ? 'lt' : 'gt']: value } };
  return nullsFollow ? { OR: [beyond, { [key]: null }] } : beyond;
}

/**
 * The Prisma `where` fragment selecting the rows AFTER `values` in the sort
 * order (an OR-ladder: a later key only decides among rows equal on the earlier
 * ones), correct for mixed directions, nullable columns (`nullable: true` on the
 * sort entry, plus `nulls` when the query overrides where NULLs go) and boolean keys.
 *
 * @param {Array<{ key: string, dir: 'asc'|'desc', nullable?: boolean, nulls?: 'first'|'last' }>} sort
 * @param {Array<Date|number|bigint|string|boolean|null>} values - one per sort entry
 */
export function keysetWhere(sort, values) {
  const branches = [];
  sort.forEach((entry, i) => {
    const after = afterOnKey(entry, values[i]);
    if (after) {
      branches.push({
        ...Object.fromEntries(sort.slice(0, i).map((prev, j) => [prev.key, values[j]])),
        ...after,
      });
    }
  });
  return { OR: branches };
}

/**
 * The keyset parameters of a list request: `?limit` through the one clamp, `?cursor`
 * as sent (empty means none; a malformed one fails in the page query), and the legacy
 * offset (`?offset`, else `?page`) that applies only when no cursor is sent.
 * Returns `{ limit, cursor, skip }` for `req.query` and `{ def, max }` limits.
 */
export function readKeysetParams(query, limits = {}) {
  const limit = clampLimit(query.limit, limits);
  const offset = Number.parseInt(String(query.offset), 10);
  const page = Number.parseInt(String(query.page), 10);
  let skip = 0;
  if (Number.isSafeInteger(offset) && offset > 0) {
    skip = offset;
  } else if (Number.isSafeInteger(page) && page > 1) {
    skip = (page - 1) * limit;
  }
  return { limit, cursor: query.cursor === '' ? null : (query.cursor ?? null), skip };
}

/**
 * How to read one numbered page, with the row after it when there is one: from the nearer end,
 * so that no page skips more than half of the rows (Equoria-aqxv4.4). A page read from the end
 * is read in the reversed order and turned round. Without a `total` it is read from the start.
 *
 * @param {{ skip: number, limit: number, total?: number }} page - `total` counted in the same
 *   snapshot as the read: one row more or fewer would move every row of a page read from the end
 * @returns {{ skip: number, take: number, fromEnd: boolean }} `take` 0: the page is past the last
 */
export function pageWindow({ skip, limit, total = Infinity }) {
  if (skip >= total) {
    return { skip: 0, take: 0, fromEnd: false };
  }
  const take = Math.min(limit + 1, total - skip);
  const after = total - skip - take;
  return after < skip ? { skip: after, take, fromEnd: true } : { skip, take, fromEnd: false };
}

const otherEnd = { asc: 'desc', desc: 'asc', first: 'last', last: 'first' };

/** The same order from its other end. Postgres turns an unnamed place for NULLs round itself. */
const reversedSort = sort =>
  sort.map(entry => ({
    ...entry,
    dir: otherEnd[entry.dir],
    ...(entry.nulls ? { nulls: otherEnd[entry.nulls] } : {}),
  }));

/**
 * One keyset page. `sort` lists the order, id LAST (the unique tiebreak the
 * contract requires): `[{ key: 'createdAt', dir: 'desc', type: 'date' },
 * { key: 'id', dir: 'desc', type: 'int' }]`.
 *
 * `cursor` (when given) wins over `skip` (the legacy offset, kept while
 * endpoints migrate). With a `total`, a page past the middle is read from the end (pageWindow).
 * Returns `{ items, pageInfo: { nextCursor, hasMore } }`.
 *
 * @param {(args: object) => Promise<object[]>} findMany - e.g. `args => prisma.horse.findMany(args)`
 * @param {{ where?: object, sort: Array<{key:string,dir:'asc'|'desc',type:string,nullable?:boolean,nulls?:'first'|'last'}>, limit: number, cursor?: string|null, skip?: number, total?: number, extra?: object }} spec
 *   `extra` is spread into the findMany call (select / include).
 * @throws {InvalidCursorError}
 */
export async function findKeysetPage(
  findMany,
  { where = {}, sort, limit, cursor, skip = 0, total, extra = {} },
) {
  if (sort.at(-1)?.key !== 'id') {
    throw new Error('findKeysetPage: the sort must end with the unique id');
  }
  const after = cursor
    ? keysetWhere(
        sort,
        decodeCursor(
          cursor,
          sort.map(s => (s.nullable ? `${s.type}?` : s.type)),
        ),
      )
    : null;
  const window = pageWindow(after ? { skip: 0, limit } : { skip, limit, total });
  const order = window.fromEnd ? reversedSort(sort) : sort;
  const rows = window.take
    ? await findMany({
        ...extra,
        where: after ? { AND: [where, after] } : where,
        orderBy: order.map(({ key, dir, nulls }) => ({
          [key]: nulls ? { sort: dir, nulls } : dir,
        })),
        take: window.take,
        ...(window.skip === 0 ? {} : { skip: window.skip }),
      })
    : [];
  if (window.fromEnd) {
    rows.reverse();
  }
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items.at(-1);
  return {
    items,
    pageInfo: {
      nextCursor: hasMore && last ? encodeCursor(sort.map(({ key }) => last[key])) : null,
      hasMore,
    },
  };
}

/**
 * The rows at the front of a page that fit in it together, by the size of each; always the
 * first, so a page never comes back empty and its reader can always go on.
 *
 * @param {Array<{ id: number }>} rows in the page's order
 * @param {Map<number, number>} bytesById a row that has gone since it was found has no size
 * @param {number} maxBytes
 * @returns {Array<{ id: number }>}
 */
export function rowsThatFit(rows, bytesById, maxBytes) {
  let total = 0;
  const over = rows.findIndex((row, i) => {
    total += bytesById.get(row.id) ?? 0;
    return i > 0 && total > maxBytes;
  });
  return over === -1 ? rows : rows.slice(0, over);
}

// Default export
export default {
  paginationDefaults,
  parsePaginationParams,
  buildPaginationMetadata,
  buildPaginatedResponse,
  clampLimit,
  readKeysetParams,
  encodeCursor,
  decodeCursor,
  keysetWhere,
  findKeysetPage,
  rowsThatFit,
  InvalidCursorError,
};
