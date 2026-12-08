/**
 * A page of forum threads as a player who hides some writers sees it (Equoria-qvwlv).
 *
 * The thread page leaves out the posts of everyone the viewer muted or blocked and of
 * everyone who blocked them (Equoria-10fyr, Q-DESK-490 B). The list agrees: a hidden
 * writer's reply in someone else's thread must not bump that thread up this viewer's
 * list or move its "last active" time. The stored `lastActivityAt` is bumped by every
 * published reply, so for a thread holding a published post by a hidden writer this
 * viewer's activity time is worked out from what they can see: the thread's opening
 * time or the newest published post by a writer they see, whichever is later. Any
 * other thread keeps its stored time (which also carries a moderator's acceptance of
 * a held reply).
 *
 * Order and cursors match the plain list (pinned first, then activity, then id, all
 * newest first), so a page boundary never shows a thread twice.
 */

import { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { decodeCursor, encodeCursor } from '../../../utils/paginationHelper.mjs';

const cursorTypes = ['bool', 'date', 'int'];

/** A JS Date as the database's UTC timestamp (the columns carry no time zone). */
const utc = date => Prisma.sql`(${date.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;

/**
 * @param {object} client prisma
 * @param {{ section?: string, viewerId: string, hiddenIds: string[], limit: number,
 *   cursor?: string|null, skip?: number, include: object }} spec
 *   `hiddenIds` must not be empty (with none, the stored order is already right).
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
        CASE WHEN EXISTS (
          SELECT 1 FROM "ForumPost" h
          WHERE h."threadId" = t.id AND h.status = 'published' AND h."authorId" = ANY(${hidden})
        ) THEN GREATEST(t."createdAt", (
          SELECT MAX(v."createdAt") FROM "ForumPost" v
          WHERE v."threadId" = t.id AND v.status = 'published' AND NOT (v."authorId" = ANY(${hidden}))
        )) ELSE t."lastActivityAt" END AS "activityAt"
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
