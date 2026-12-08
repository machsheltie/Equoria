/**
 * Forum activity as a player who hides some writers sees it (Equoria-qvwlv).
 *
 * The thread page leaves out the posts of everyone the viewer muted or blocked and of
 * everyone who blocked them (Equoria-10fyr, Q-DESK-490 B). The list and the thread's
 * own "last active" time agree: nothing a hidden writer does may move them.
 *
 * The stored `lastActivityAt` cannot serve such a viewer. Every published reply bumps
 * it (a hidden writer's too), it is set a moment after the post is written, an
 * acceptance sets it later still, and a removal never lowers it. So for this viewer
 * every thread follows ONE rule, whatever it holds (review-1 F1): the later of the
 * thread's opening time and the writing time of the newest published post by a writer
 * they can see. A hidden writer's reply, its acceptance and its removal change none of
 * those inputs. The cost: for this viewer an accepted held reply counts from when it
 * was written, not when it was accepted (ForumPost keeps no publish time).
 *
 * The list's order and cursors match the plain list (pinned first, then activity, then
 * id, all newest first). Unlike the stored time, this one can fall: when a moderator
 * removes a visible post, or when the viewer starts or stops hiding someone (a cursor
 * from the plain list is then read against this order). Mid-paging, a thread can then
 * be shown twice or missed once; nothing a hidden writer does can cause that.
 */

import { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { decodeCursor, encodeCursor } from '../../../utils/paginationHelper.mjs';

const cursorTypes = ['bool', 'date', 'int'];

/** A JS Date as the database's UTC timestamp (the columns carry no time zone). */
const utc = date => Prisma.sql`(${date.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;

/**
 * The same rule for one thread whose posts are already loaded (the thread page).
 * @param {Date} createdAt the thread's opening time
 * @param {{ status: string, createdAt: Date }[]} posts the posts this viewer is shown
 *   (hidden writers already left out; the viewer's own held posts may be among them)
 * @returns {Date}
 */
export function activityAsSeen(createdAt, posts) {
  return posts.reduce(
    (latest, p) => (p.status === 'published' && p.createdAt > latest ? p.createdAt : latest),
    createdAt,
  );
}

/**
 * @param {object} client prisma
 * @param {{ section?: string, viewerId: string, hiddenIds: string[], limit: number,
 *   cursor?: string|null, skip?: number, include: object }} spec
 *   `hiddenIds` must not be empty (with none, the stored time is right).
 * @returns {Promise<{ items: object[], pageInfo: { nextCursor: string|null, hasMore: boolean } }>}
 *   Thread rows with `include`, each `lastActivityAt` as this viewer sees it.
 * @throws {InvalidCursorError}
 */
export async function findThreadPageHidingWriters(
  client,
  { section, viewerId, hiddenIds, limit, cursor, skip = 0, include },
) {
  const after = cursor ? decodeCursor(cursor, cursorTypes) : null;
  const hidden = Prisma.sql`${hiddenIds}::text[]`;
  const rows = await client.$queryRaw`
    SELECT id, "isPinned", "activityAt" FROM (
      SELECT t.id, t."isPinned",
        GREATEST(t."createdAt", (
          SELECT MAX(v."createdAt") FROM "ForumPost" v
          WHERE v."threadId" = t.id AND v.status = 'published' AND NOT (v."authorId" = ANY(${hidden}))
        )) AS "activityAt"
      FROM "ForumThread" t
      WHERE (t.status = 'published' OR t."authorId" = ${viewerId})
        AND NOT (t."authorId" = ANY(${hidden}))
        ${section ? Prisma.sql`AND t.section = ${section}::"BoardSection"` : Prisma.empty}
    ) shown
    ${
      after
        ? Prisma.sql`WHERE ("isPinned", "activityAt", id) < (${after[0]}, ${utc(after[1])}, ${after[2]})`
        : Prisma.empty
    }
    ORDER BY "isPinned" DESC, "activityAt" DESC, id DESC
    LIMIT ${limit + 1}
    ${after || skip === 0 ? Prisma.empty : Prisma.sql`OFFSET ${skip}`}
  `;

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const found = await client.forumThread.findMany({
    where: { id: { in: page.map(r => r.id) } },
    include,
  });
  const byId = new Map(found.map(t => [t.id, t]));
  // A thread deleted between the two reads is simply left out.
  const items = page
    .filter(r => byId.has(r.id))
    .map(r => ({ ...byId.get(r.id), lastActivityAt: r.activityAt }));
  const last = page.at(-1);
  return {
    items,
    pageInfo: {
      nextCursor: hasMore && last ? encodeCursor([last.isPinned, last.activityAt, last.id]) : null,
      hasMore,
    },
  };
}
