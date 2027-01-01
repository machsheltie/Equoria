/**
 * One page of a thread's posts, limited by count and by the size of their texts, so that a
 * thread opens whatever players post (Equoria-1g867).
 *
 * The posts are found by id first, their texts measured in the database, and only the ones that
 * fit are loaded. Cursors hold the values of a post, not the post, so they still work once it
 * is removed.
 */

import { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { threadPageTextBytes } from '../../../constants/communityTextLimits.mjs';
import { encodeCursor, findKeysetPage, keysetWhere } from '../../../utils/paginationHelper.mjs';

const oldestFirst = [
  { key: 'createdAt', dir: 'asc', type: 'date' },
  { key: 'id', dir: 'asc', type: 'int' },
];
const newestFirst = oldestFirst.map(entry => ({ ...entry, dir: 'desc' }));
const select = { id: true, createdAt: true };
const cursorOf = ({ createdAt, id }) => encodeCursor([createdAt, id]);

/**
 * The posts at the front of `rows` whose texts fit in one page together; always the first.
 * The database keeps the length of a long text beside it, so measuring does not read the text.
 */
async function thoseThatFit(client, rows) {
  if (rows.length < 2) {
    return rows;
  }
  const measured = await client.$queryRaw`
    SELECT id, octet_length(content) AS bytes FROM "ForumPost"
    WHERE id IN (${Prisma.join(rows.map(row => row.id))})`;
  const bytesOf = new Map(measured.map(({ id, bytes }) => [id, bytes]));
  let total = 0;
  const over = rows.findIndex((row, i) => {
    // A post removed since it was found has no text.
    total += bytesOf.get(row.id) ?? 0;
    return i > 0 && total > threadPageTextBytes;
  });
  return over === -1 ? rows : rows.slice(0, over);
}

/** Where the page starts and which way it is read: the first of these that was asked for. */
async function startOf(client, { where, cursor, before, post, newest }) {
  if (cursor) {
    return { backward: false, cursor };
  }
  if (before) {
    return { backward: true, cursor: before };
  }
  if (post) {
    // The post itself, or the next one this viewer is shown.
    const first = await client.forumPost.findFirst({
      where: { AND: [where, { id: { gte: post } }] },
      orderBy: { id: 'asc' },
      select,
    });
    // A cursor is the place after a row: the id before this one puts the page's start at it.
    return first
      ? { backward: false, cursor: encodeCursor([first.createdAt, first.id - 1]) }
      : { backward: true };
  }
  return { backward: newest };
}

/**
 * @param {object} client prisma
 * @param {{ where: object, include: object, limit: number, cursor?: string|null,
 *   before?: string|null, post?: number|null, newest?: boolean }} spec
 *   `where` is the thread and everything this viewer may not see in it. The first asked for
 *   wins: the posts after `cursor`, those before `before`, those from `post` on, the `newest`.
 *   With none of them, the thread's first posts.
 * @returns {Promise<{ posts: object[], pageInfo: { nextCursor: string|null, hasMore: boolean,
 *   previousCursor: string|null, hasPrevious: boolean } }>} the posts oldest first
 * @throws {InvalidCursorError}
 */
export async function findThreadPostPage(client, { where, include, limit, ...asked }) {
  const { backward, cursor } = await startOf(client, { where, ...asked });
  const [ahead, behind] = backward ? [newestFirst, oldestFirst] : [oldestFirst, newestFirst];
  const found = await findKeysetPage(args => client.forumPost.findMany(args), {
    where,
    sort: ahead,
    limit,
    cursor,
    extra: { select },
  });
  const kept = await thoseThatFit(client, found.items);

  const last = kept.at(-1);
  const moreAhead = found.pageInfo.hasMore || kept.length < found.items.length;
  const aheadCursor = moreAhead ? cursorOf(last) : null;

  // The side not read: the nearest post behind the page. Behind an empty page is all of the
  // thread, and its cursor stands just past that nearest post, so that reading back starts at it.
  const [first] = kept;
  const nearest = await client.forumPost.findFirst({
    where: first ? { AND: [where, keysetWhere(behind, [first.createdAt, first.id])] } : where,
    orderBy: behind.map(({ key, dir }) => ({ [key]: dir })),
    select,
  });
  const edge = first ?? (nearest && { ...nearest, id: nearest.id + (backward ? -1 : 1) });
  const behindCursor = nearest ? cursorOf(edge) : null;

  const loaded = await client.forumPost.findMany({
    where: { id: { in: kept.map(row => row.id) } },
    include,
  });
  const byId = new Map(loaded.map(post => [post.id, post]));
  const inOrder = backward ? kept.toReversed() : kept;
  const [nextCursor, previousCursor] = backward
    ? [behindCursor, aheadCursor]
    : [aheadCursor, behindCursor];
  return {
    // A post removed between the two reads is simply left out.
    posts: inOrder.flatMap(row => byId.get(row.id) ?? []),
    pageInfo: {
      nextCursor,
      hasMore: nextCursor !== null,
      previousCursor,
      hasPrevious: previousCursor !== null,
    },
  };
}
